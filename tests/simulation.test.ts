import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ASSIST_REWARD, BELT_RADIUS, BIG_RADIUS, BIG_REWARD, bounty, CASH_LIMIT, CHIP_REWARD,
  effectiveStats, FLEET, isBig, MATCH_TIME, MAX_LEVEL, MINE_REWARD, mineReward,
  RANGE, RARE_MULTIPLIER, TEAM_SIZE, VICTORY_REWARD, victoryReward, WORLD_RADIUS,
} from '../src/fleet'
import { readWorld, worldPacket } from '../src/net/protocol'
import { canReturn, idleInput, Simulation } from '../src/sim'
import { shipRadius, traceSight } from '../src/sim/aim'
import { distanceSq, isHot, miningDistance, updateZone, ZONE_LEG } from '../src/sim/field'
import { integrateFlight } from '../src/sim/flight'
import type { GameEvent, Pilot } from '../src/types'
import { finishingAction } from '../src/ui/finish'

const dt = 1 / 60

function advance(sim: Simulation, seconds: number) {
  const events: GameEvent[] = []
  for (let i = 0; i < Math.round(seconds * 60); i++) events.push(...sim.step(dt))
  return events
}

// Use a fully human match for controlled engagements. The normal host
// simulation still runs the complete roster, collisions and scoring rules.
function crewed(seed = 123, mode: 'match' | 'practice' = 'match') {
  const sim = new Simulation(seed, mode)
  for (let i = 0; i < TEAM_SIZE * 2; i++) {
    const id = sim.join({ name: `Pilot ${i}`, ship: i < TEAM_SIZE ? 0 : 4 })
    assert.equal(id, i)
  }
  return sim
}

// Keep one real family of asteroids and up to three pilots in view.
function miningCrew(mode: 'match' | 'practice' = 'match') {
  const sim = crewed(123, mode)
  const { pilots, rocks } = sim.state
  for (const p of pilots.slice(1)) p.respawn = Infinity
  for (const r of rocks.slice(1)) if (r.parent === undefined) r.respawn = Infinity
  return { sim, rock: rocks[0], lead: pilots[0], helper: pilots[1], rival: pilots[TEAM_SIZE] }
}

test('a human can take each of 20 slots per team, with an AI flying every vacancy', () => {
  const sim = new Simulation(11)
  const { pilots } = sim.state
  assert.equal(pilots.length, 40)
  assert.ok(pilots.every(p => p.bot))
  for (const team of [0, 1]) {
    const profile = { name: 'Rhea', ship: team * 4 + 2 }
    for (let i = 0; i < 20; i++) {
      const id = sim.join(profile)
      assert.equal(pilots[id].team, team)
      assert.equal(pilots[id].ship, profile.ship)
      assert.equal(pilots[id].bot, false)
    }
    assert.equal(sim.join(profile), -1)
  }
  sim.leave(3)
  assert.equal(pilots[3].bot, true)
  const start = { ...pilots[3].pos }
  advance(sim, 0.25)
  assert.notDeepEqual(pilots[3].pos, start)
  const id = sim.join({ name: 'New pilot', ship: 1, upgrades: { hull: 99, engine: -5, pulse: 0, cutter: 2 } })
  assert.equal(id, 3)
  assert.equal(pilots[id].upgrades?.hull, MAX_LEVEL)
  assert.equal(pilots[id].upgrades?.engine, 0)
  assert.equal(pilots[id].hull, effectiveStats(pilots[id]).hull)
})

test('a live refit preserves combat, pay and identity until the next natural relaunch', () => {
  const { sim, lead, rival } = miningCrew()
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  advance(sim, 2.1)
  assert.equal(lead.earned, 400_000)
  rival.respawn = 0
  rival.pos = { ...lead.pos, z: lead.pos.z - 65 }
  sim.input(rival.id, { ...idleInput(rival), fire: 2 })
  advance(sim, 0.7)
  assert.equal(lead.shield, 0)
  assert.ok(lead.hull > 0 && lead.hull < FLEET[lead.ship].hull)
  assert.equal(lead.fire, 1)

  const request = { name: 'Different', ship: 2, upgrades: { hull: 2, engine: 1, cutter: 3, pulse: 0 } }
  const before = structuredClone(sim.state)
  assert.ok(sim.queueRefit(lead.id, request))
  request.ship = 3
  request.upgrades.hull = 0
  assert.deepEqual(sim.state, before)
  const events = advance(sim, 1.1)
  const loss = events.find(e => e.kind === 'kill' && e.target === -(lead.id + 2))
  assert.ok(loss)
  assert.equal(loss.cash, 20_000)
  assert.equal(lead.ship, 0)
  assert.equal(lead.upgrades, undefined)
  assert.ok(lead.respawn > 1)
  const cash = [...sim.state.teamCash]
  const spawn = advance(sim, 2).find(e => e.kind === 'spawn' && e.actor === lead.id)
  assert.ok(spawn)
  assert.ok(Math.abs(spawn.time - loss.time - 2) <= dt + 1e-8)
  assert.equal(lead.ship, 2)
  assert.deepEqual(lead.upgrades, { hull: 2, engine: 1, cutter: 3, pulse: 0 })
  assert.equal(spawn.radius, shipRadius(lead))
  assert.equal(lead.hull, effectiveStats(lead).hull)
  assert.equal(lead.shield, effectiveStats(lead).shield)
  assert.ok(miningDistance(lead, sim.state) > 650)
  assert.equal(lead.name, before.pilots[lead.id].name)
  assert.equal(lead.earned, 400_000)
  assert.deepEqual(sim.state.teamCash, cash)
  assert.deepEqual([lead.mined, lead.hotMined, lead.lifeMined, lead.deaths], [1, 1, 0, 1])
})

// Two occupied seats face each other above the belt. The shooter fires
// until a normal ship loss starts the countdown.
function refitCountdown() {
  const sim = crewed()
  const shooter = sim.state.pilots[0]
  const pilot = sim.state.pilots[TEAM_SIZE]
  shooter.pos = { x: 0, y: 460, z: 50 }
  pilot.pos = { x: 0, y: 460, z: -50 }
  advance(sim, 2.1)
  sim.input(shooter.id, { ...idleInput(shooter), fire: 2 })
  advance(sim, 2)
  sim.input(shooter.id, idleInput(shooter))
  assert.ok(pilot.respawn > 1)
  assert.equal(pilot.deaths, 1)
  return { sim, pilot }
}

test('the last valid request wins during countdown, including upgrades on the same ship', () => {
  const { sim, pilot } = refitCountdown()
  const before = structuredClone(sim.state)
  assert.ok(sim.queueRefit(pilot.id, { name: 'First', ship: 7 }))
  const request = { name: 'Second', ship: 4, upgrades: { hull: 9, engine: -5, cutter: 1.8, pulse: NaN } }
  assert.ok(sim.queueRefit(pilot.id, request))
  for (const ship of [0, 3, 5.5, 8, -1, NaN]) {
    assert.equal(sim.queueRefit(pilot.id, { name: 'Invalid', ship }), false)
  }
  for (const id of [-1, 0.5, 40, NaN]) assert.equal(sim.queueRefit(id, request), false)
  assert.deepEqual(sim.state, before)
  const launch = advance(sim, pilot.respawn + dt).filter(e => e.kind === 'spawn')
  assert.equal(launch.length, 1)
  assert.equal(launch[0].actor, pilot.id)
  assert.ok(Math.abs(launch[0].time - before.time - before.pilots[pilot.id].respawn) <= dt + 1e-8)
  assert.equal(pilot.ship, 4)
  assert.deepEqual(pilot.upgrades, { hull: 3, engine: 0, cutter: 1, pulse: 0 })
  assert.equal(pilot.name, before.pilots[pilot.id].name)
  assert.equal(pilot.hull, effectiveStats(pilot).hull)
  assert.ok(pilot.pos.z < -BELT_RADIUS - RANGE)
})

test('a refit cannot follow a seat through a bot handover, practice or a match result', () => {
  const { sim, pilot } = refitCountdown()
  const request = { name: 'Old pilot', ship: 7 }
  assert.ok(sim.queueRefit(pilot.id, request))
  const remaining = pilot.respawn
  sim.leave(pilot.id)
  assert.equal(sim.queueRefit(pilot.id, request), false)
  assert.equal(sim.join({ name: 'Relief', ship: 5 }), pilot.id)
  assert.equal(pilot.respawn, remaining)
  advance(sim, remaining + dt)
  assert.equal(pilot.ship, 5)
  assert.equal(pilot.name, 'Relief')
  assert.equal(pilot.respawn, 0)
  assert.ok(miningDistance(pilot, sim.state) > 650)

  assert.ok(sim.queueRefit(pilot.id, request))
  sim.state.teamCash[0] = CASH_LIMIT - 400_000
  const winner = sim.state.pilots[1]
  winner.pos = { ...sim.state.rocks[0].pos, z: 220 }
  sim.input(winner.id, { ...idleInput(winner), fire: 1 })
  advance(sim, 2)
  assert.equal(sim.state.left, 0)
  assert.equal(sim.queueRefit(pilot.id, request), false)
  assert.equal(pilot.ship, 5)
  const next = refitCountdown()
  advance(next.sim, 2)
  assert.equal(next.pilot.ship, 4)
  const practice = crewed(123, 'practice')
  assert.equal(practice.queueRefit(pilot.id, request), false)
})

test('match callsigns stay distinct on both peers without changing a profile or an occupied seat', () => {
  const sim = new Simulation(11)
  const { pilots } = sim.state
  const rook = pilots.find(p => p.name === 'Rook')!
  const profile = Object.freeze({ name: 'Rook', ship: 4 })
  const guest = sim.join(profile)
  assert.equal(pilots[guest].name, 'Rook 2')
  assert.equal(profile.name, 'Rook')
  assert.equal(rook.name, 'Rook')
  const reserved = sim.join({ name: 'ROOK 3', ship: 0 })
  const repeated = sim.join({ name: 'Rook 2', ship: 0 })
  assert.equal(pilots[reserved].name, 'ROOK 3')
  assert.equal(pilots[repeated].name, 'Rook 4')
  const cleaned = sim.join({ name: '<rOoK>', ship: 0 })
  assert.equal(pilots[cleaned].name, 'rOoK 5')
  const peer = readWorld(JSON.parse(worldPacket(sim.state, guest)))
  assert.deepEqual(peer.pilots.map(p => p.name), pilots.map(p => p.name))
  sim.leave(guest)
  assert.equal(sim.join(profile), guest)
  assert.equal(pilots[guest].name, 'Rook 2')
  assert.equal(pilots[repeated].name, 'Rook 4')
})

test('a returning bot uses a free callsign and does not displace a human', () => {
  const sim = new Simulation(12)
  const { pilots } = sim.state
  const host = sim.join({ name: 'N7', ship: 0 })
  const first = sim.join({ name: 'Ibis', ship: 4 })
  const second = sim.join({ name: 'IBIS 2', ship: 4 })
  assert.equal(pilots[host].name, 'N7')
  sim.leave(host)
  assert.equal(pilots[host].name, 'Ibis 3')
  assert.equal(pilots[first].name, 'Ibis')
  assert.equal(pilots[second].name, 'IBIS 2')
  assert.equal(sim.join({ name: 'Ibis 3', ship: 0 }), host)
  assert.equal(pilots[host].name, 'Ibis 3')
})

test('40 matching callsigns fit the wire limit without truncating a surrogate pair', () => {
  const sim = new Simulation(13)
  const name = '1234567890123🚀Z'
  for (let i = 0; i < TEAM_SIZE * 2; i++) {
    assert.equal(sim.join({ name, ship: i < TEAM_SIZE ? 0 : 4 }), i)
  }
  const names = sim.state.pilots.map(p => p.name)
  assert.equal(names[0], name)
  assert.equal(names[1], '1234567890123 2')
  assert.equal(names[39], '1234567890123 40')
  assert.equal(new Set(names.map(s => s.toUpperCase())).size, 40)
  const peer = readWorld(JSON.parse(worldPacket(sim.state, 0)))
  assert.deepEqual(peer.pilots.map(p => p.name), names)
})

test('seeded layouts keep a clear opening and a complete moving hot zone inside the belt', () => {
  const clusterLayouts = new Set<string>()
  for (let seed = 0; seed < 24; seed++) {
    const { state } = new Simulation(seed)
    clusterLayouts.add(JSON.stringify(state.clusters))
    assert.equal(state.clusters.length, 9)
    const roots = state.rocks.filter(r => r.parent === undefined)
    assert.equal(roots.length, 144)
    assert.ok(state.rocks.length > roots.length)
    assert.equal(state.pilots[0].target, 0)
    assert.equal(state.pilots[TEAM_SIZE].target, 1)
    for (const rock of roots) {
      const p = rock.pos
      assert.ok(Math.hypot(p.x, p.y, p.z) + rock.radius <= BELT_RADIUS)
      for (let i = 0; i < rock.id; i++) {
        const other = state.rocks[i]
        assert.ok(distanceSq(p, other.pos) > (rock.radius + other.radius) ** 2)
      }
    }
    const visited = new Set<number>()
    for (let second = 0; second < MATCH_TIME; second += 3) {
      state.time = second
      updateZone(state)
      const { pos, radius } = state.hotZone
      assert.ok(Math.hypot(pos.x, pos.y, pos.z) + radius <= BELT_RADIUS)
      const at = state.clusters.findIndex(cluster => distanceSq(cluster, pos) < 1)
      if (at >= 0) visited.add(at)
    }
    assert.equal(visited.size, state.clusters.length)
  }
  assert.equal(clusterLayouts.size, 24)
})

test('zone bonuses survive a late join and reset before a cut on the arrival tick', () => {
  const sim = crewed()
  const { state } = sim
  const { pilots, rocks, hotZone } = state
  const leads = [pilots[0], pilots[TEAM_SIZE]]
  for (const p of pilots) if (!leads.includes(p)) p.respawn = 60
  for (const rock of rocks.slice(2)) rock.respawn = 60
  assert.deepEqual(hotZone.bonus, [0, 0])
  for (const p of leads) sim.input(p.id, { ...idleInput(p), fire: 1 })
  advance(sim, 2)
  for (const p of leads) sim.input(p.id, idleInput(p))
  assert.deepEqual(hotZone.bonus, [BIG_REWARD, BIG_REWARD])
  sim.leave(0)
  assert.equal(sim.join({ name: 'Relief', ship: 0 }), 0)
  assert.equal(pilots[0].hotMined, 0)
  assert.deepEqual(hotZone.bonus, [BIG_REWARD, BIG_REWARD])

  // Accumulate real ticks through transit. Start two final cuts near the
  // approaching zone center. One takes a single tick and the other takes two.
  advance(sim, ZONE_LEG - 2 - 2 * dt)
  for (const [i, p] of leads.entries()) {
    const rock = rocks[i]
    rock.pos = { ...hotZone.pos, x: hotZone.pos.x + (i ? 50 : -50) }
    rock.hp = i + 1
    p.pos = { ...rock.pos, z: rock.pos.z + (i ? -100 : 100) }
    sim.input(p.id, { ...idleInput(p), fire: 1 })
  }
  sim.step(dt)
  assert.deepEqual(hotZone.bonus, [2 * BIG_REWARD, BIG_REWARD])
  const arrival = sim.step(dt)
  assert.ok(Math.abs(state.time - ZONE_LEG) < 1e-8)
  assert.ok(arrival.some(e => e.kind === 'mine' && e.actor === TEAM_SIZE && e.hot && e.cash === 400_000))
  assert.deepEqual(hotZone.bonus, [0, BIG_REWARD])
  assert.deepEqual(state.teamCash, [800_000, 800_000])
  assert.deepEqual(state.fractures, [2, 2])
  sim.step(dt)
  assert.deepEqual(hotZone.bonus, [0, BIG_REWARD])
})

test('size, blue ore and hot zone factors apply independently to the actual final cut', () => {
  assert.equal(CASH_LIMIT, 100_000_000)
  assert.equal(BIG_RADIUS, 23)
  assert.equal(RARE_MULTIPLIER, 3)
  assert.equal(CHIP_REWARD, 60_000)
  assert.equal(MINE_REWARD, 100_000)
  assert.equal(BIG_REWARD, 200_000)
  for (const [rare, hot, small, big, chip] of [
    [false, false, 100_000, 200_000, 60_000],
    [false, true,  200_000, 400_000, 120_000],
    [true, false,  300_000, 600_000, 180_000],
    [true, true,   600_000, 1_200_000, 360_000],
  ] as const) {
    for (const [radius, expected] of [[22.99, small], [23, big]]) {
      const { sim, lead, rock } = miningCrew()
      rock.rare = rare
      rock.radius = radius
      if (!hot) sim.state.time = ZONE_LEG
      sim.input(lead.id, { ...idleInput(lead), fire: 1 })
      const first = advance(sim, 2).filter(e => e.kind === 'mine')
      assert.equal(first.length, 1)
      assert.equal(first[0].target, rock.id)
      assert.equal(first[0].hot, hot)
      assert.equal(first[0].rare, rare)
      assert.equal(first[0].cash, expected)
      assert.equal(lead.earned, expected)
      assert.deepEqual(sim.state.teamCash, [expected, 0])
      assert.deepEqual(sim.state.hotZone.bonus, [hot ? expected / 2 : 0, 0])
      const children = sim.state.rocks.filter(r => r.parent === 0 && !r.respawn)
      if (radius < 23) {
        assert.equal(children.length, 0)
        continue
      }
      assert.equal(children.length, 2)
      sim.input(lead.id, idleInput(lead))
      advance(sim, 2)
      const chosen = children[0]
      assert.equal(isBig(chosen), false)
      assert.equal(chosen.rare, rare)
      assert.equal(mineReward(chosen, hot), chip)
      lead.pos = { ...chosen.pos, z: chosen.pos.z + 100 }
      sim.input(lead.id, { ...idleInput(lead), fire: 1 })
      const next = advance(sim, 1).filter(e => e.kind === 'mine')
      assert.equal(next.length, 1)
      assert.equal(next[0].target, chosen.id)
      assert.equal(next[0].cash, chip)
      assert.equal(next[0].hot, hot)
      assert.equal(next[0].rare, rare)
      assert.equal(lead.earned, big + chip)
      assert.equal(lead.lifeMined, 2)
      assert.equal(lead.hotMined, hot ? 2 : 0)
      assert.deepEqual(sim.state.teamCash, [big + chip, 0])
      assert.deepEqual(sim.state.fractures, [2, 0])
      assert.deepEqual(sim.state.hotZone.bonus, [hot ? (big + chip) / 2 : 0, 0])
    }
  }
})

test('an unfinished chip pays no assist on expiry or when its slot is reused', () => {
  const { sim, lead, helper, rock } = miningCrew()
  rock.hp = 1
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  sim.step(dt)
  sim.input(lead.id, idleInput(lead))
  advance(sim, 2)
  const chip = sim.state.rocks.find(r => r.parent === rock.id)!
  helper.respawn = 0
  helper.pos = { ...chip.pos, z: chip.pos.z + 100 }
  sim.input(helper.id, { ...idleInput(helper), fire: 1 })
  advance(sim, 0.1)
  assert.ok(chip.hp > 0 && chip.hp < chip.maxHp)
  sim.input(helper.id, idleInput(helper))
  helper.pos.x += 120
  advance(sim, 19)
  assert.ok(chip.respawn > 0)
  assert.equal(helper.earned, 0)
  assert.equal(rock.respawn, 0)

  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  advance(sim, 2)
  sim.input(lead.id, idleInput(lead))
  advance(sim, 1.5)
  assert.equal(chip.respawn, 0)
  assert.equal(chip.hp, chip.maxHp)
  lead.pos = { ...chip.pos, z: chip.pos.z + 100 }
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  const mine = advance(sim, 1).find(e => e.kind === 'mine')
  assert.equal(mine?.target, chip.id)
  assert.equal(helper.earned, 0)
  assert.equal(lead.earned, 920_000)
  assert.deepEqual(sim.state.teamCash, [lead.earned, 0])
})

test('one final cut pays both teams once and the rock blocks pulses', () => {
  const sim = crewed()
  const { pilots, rocks, teamCash } = sim.state
  const lead = pilots[0]
  const rival = pilots[TEAM_SIZE]
  const rock = rocks[0]
  rival.pos = { ...rock.pos, z: 2 }
  lead.safe = rival.safe = 0
  sim.input(lead.id, { ...idleInput(lead), fire: 2 })
  const shots = advance(sim, 0.6)
  assert.ok(shots.some(e => e.kind === 'pulse' && e.target === rock.id))
  assert.equal(rival.shield, FLEET[rival.ship].shield)
  assert.equal(rock.hp, rock.maxHp)

  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  advance(sim, 1)
  assert.ok(rock.hp > 0 && rock.hp < rock.maxHp)
  assert.equal(lead.earned, 0)
  sim.input(lead.id, idleInput(lead))
  sim.input(rival.id, { ...idleInput(rival), fire: 1 })
  const hits = advance(sim, 1).filter(e => e.kind === 'mine')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].actor, rival.id)
  assert.equal(hits[0].hot, true)
  assert.equal(hits[0].cash, 400_000)
  assert.deepEqual(teamCash, [ASSIST_REWARD, 400_000])
  assert.equal(lead.earned, ASSIST_REWARD)
  assert.equal(rival.earned, 400_000)
  assert.equal(lead.lifeMined, 0)
  assert.equal(rival.lifeMined, 1)
  assert.equal(lead.mined, 0)
  assert.equal(rival.mined, 1)
  assert.equal(lead.hotMined, 0)
  assert.equal(rival.hotMined, 1)
  assert.deepEqual(sim.state.fractures, [0, 1])
  assert.ok(rock.respawn > 0)

  // The replacement starts a personal tally. The wing keeps the original
  // fracture and its bonus, even when the scoring pilot left the match.
  sim.leave(rival.id)
  assert.equal(sim.join({ name: 'Relief', ship: 4 }), rival.id)
  assert.equal(rival.mined, 0)
  assert.equal(rival.hotMined, 0)
  assert.equal(rival.lifeMined, 0)
  assert.equal(rival.earned, 0)
  assert.deepEqual(sim.state.fractures, [0, 1])
  assert.deepEqual(teamCash, [ASSIST_REWARD, 400_000])
})

function contestedCuts(seed: number, slots: number[], hp: 1 | 2) {
  const sim = crewed(seed)
  const { pilots, rocks, teamCash, fractures } = sim.state
  const rock = rocks[0]
  rock.pos = { x: 0, y: 460, z: 0 }
  rock.radius = BIG_RADIUS - 1
  const cutters = slots.map(id => pilots[id])
  for (const p of cutters) {
    p.pos = { x: p.id % 2 ? 14 : -14, y: 460, z: p.team ? -100 : 100 }
    sim.input(p.id, { ...idleInput(p), fire: 1 })
  }

  // Repeat the same last chip on consecutive host ticks. A rock with 1 HP
  // takes one hit. With 2 HP a second pilot must also contribute.
  const winners: number[] = []
  for (let tick = 0; tick < 80; tick++) {
    rock.hp = hp
    rock.respawn = 0
    const before = cutters.map(p => p.earned)
    const mines = sim.step(dt).filter(e => e.kind === 'mine')
    assert.equal(mines.length, 1)
    assert.equal(mines[0].target, rock.id)
    winners.push(mines[0].actor)
    let assists = 0
    for (const [i, p] of cutters.entries()) {
      const payout = p.earned - before[i]
      if (p.id === mines[0].actor) assert.equal(payout, MINE_REWARD)
      else if (payout) {
        assert.equal(payout, ASSIST_REWARD)
        assists++
      }
    }
    assert.equal(assists, hp - 1)
  }
  const expected = [0, 0]
  const cash = [0, 0]
  for (const p of cutters) {
    const wins = winners.filter(id => id === p.id).length
    assert.equal(p.mined, wins)
    assert.equal(p.lifeMined, wins)
    expected[p.team] += wins
    cash[p.team] += p.earned
  }
  assert.deepEqual(teamCash, cash)
  assert.deepEqual(fractures, expected)
  return winners
}

test('simultaneous cuts award one fracture without favoring adjacent slots or a team', () => {
  for (const slots of [[19, 20], [0, 39], [0, 20], [18, 19, 20, 21]]) {
    for (const hp of [1, 2] as const) {
      const results: number[] = []
      for (let seed = 0; seed < 16; seed++) {
        const winners = contestedCuts(seed, slots, hp)
        assert.equal(new Set(winners).size, slots.length)
        results.push(...winners)
      }
      for (const id of slots) {
        const share = results.filter(actor => actor === id).length / results.length
        assert.ok(Math.abs(share - 1 / slots.length) < 0.08, `slot ${id} won ${share} at ${hp} HP`)
      }
    }
  }
})

test('cut order is repeatable and idle ticks do not change the next rock regeneration delay', () => {
  assert.deepEqual(contestedCuts(0, [19, 20], 1), contestedCuts(0, [19, 20], 1))
  const delays = [0, 1].map(wait => {
    const sim = crewed()
    const lead = sim.state.pilots[0]
    advance(sim, wait)
    sim.state.rocks[0].radius = BIG_RADIUS - 1
    sim.state.rocks[0].hp = 1
    sim.input(lead.id, { ...idleInput(lead), fire: 1 })
    sim.step(dt)
    assert.equal(lead.mined, 1)
    return sim.state.rocks[0].respawn
  })
  assert.equal(delays[0], delays[1])
})

test('pulse tracking can correct a near miss but cannot curve around cover', () => {
  const sim = crewed()
  const { pilots, rocks } = sim.state
  const lead = pilots[0]
  const rival = pilots[TEAM_SIZE]
  lead.pos = { x: 0, y: 460, z: 0 }
  rival.pos = { x: 11, y: 460, z: -100 }
  rival.safe = 0
  // Both are off the center line. Only the corrected shot would hit this rock.
  rocks[0].pos = { x: 11, y: 460, z: -50 }
  rocks[0].radius = 9
  sim.input(lead.id, { ...idleInput(lead), fire: 2 })
  sim.step(dt)
  assert.equal(lead.target, 0)
  assert.equal(rival.shield, FLEET[rival.ship].shield)
  rocks[0].pos.x = 50
  advance(sim, 0.25)
  assert.equal(lead.target, -(rival.id + 2))
  assert.ok(rival.shield < FLEET[rival.ship].shield)
})

test('a distant sighting gives a surface range without granting the cutter a hit', () => {
  const sim = crewed()
  const p = sim.state.pilots[0]
  const rival = sim.state.pilots[TEAM_SIZE]
  const rock = sim.state.rocks[0]
  p.pos = { x: 0, y: 460, z: 0 }
  rock.pos = { x: 0, y: 460, z: -480 }
  rock.radius = 32
  rival.pos = { x: 0, y: 460, z: -610 }
  sim.input(p.id, { ...idleInput(p), fire: 1 })
  sim.step(dt)
  assert.deepEqual(traceSight(sim.state, p), { target: rock.id, distance: 448 })
  assert.equal(traceSight(sim.state, p, rival.pos).target, rock.id)
  assert.equal(p.target, -1)
  assert.equal(rock.hp, rock.maxHp)
  assert.equal(p.end.z, -RANGE)
  rival.pos.x = 100
  assert.equal(traceSight(sim.state, p, rival.pos).target, -(rival.id + 2))
  rock.respawn = 3
  assert.deepEqual(traceSight(sim.state, p), { target: -1, distance: Infinity })
})

test('a close grazing cutter hit stays near the reticle', () => {
  const sim = crewed()
  const p = sim.state.pilots[0]
  const rock = sim.state.rocks[0]
  p.pos = { x: 0, y: 460, z: 0 }
  rock.pos = { x: 41, y: 460, z: -70 }
  rock.radius = 40
  sim.input(p.id, { ...idleInput(p), fire: 1 })
  sim.step(dt)
  assert.equal(p.target, rock.id)
  assert.ok(rock.hp < rock.maxHp)
  assert.ok(Math.abs(Math.atan2(p.end.x, -p.end.z)) < 0.06)
})

test('flight has a bounded turn rate, thrust inertia and a rechargeable boost reserve', () => {
  const sim = crewed()
  const p = sim.state.pilots[0]
  const stats = FLEET[p.ship]
  p.pos = { x: 0, y: 550, z: 0 }
  sim.input(0, { ...idleInput(p), rot: { x: 0, y: 1, z: 0, w: 0 }, forward: 1, boost: true })
  sim.step(dt)
  assert.ok(p.rot.y > 0)
  assert.ok(2 * Math.acos(p.rot.w) <= stats.turn * dt + 1e-8)
  assert.ok(p.bank > 0)
  assert.ok(p.vel.z < 0 && p.vel.z > -stats.speed)
  advance(sim, 1.5)
  assert.ok(p.vel.z > stats.speed)
  assert.ok(p.energy > 0 && p.energy < 0.6)
  const speed = p.vel.z
  const reserve = p.energy
  sim.input(p.id, idleInput(p))
  sim.step(dt)
  assert.ok(p.vel.z > 0 && p.vel.z < speed)
  assert.ok(p.energy > reserve)
  advance(sim, 3)
  assert.equal(p.energy, 1)
  assert.ok(Math.abs(p.vel.z) < 0.01)
})

test('an impact deflects a ship and damages its shield without scoring or mining', () => {
  const sim = crewed()
  const { pilots, rocks, teamCash } = sim.state
  const p = pilots[0]
  p.safe = 0
  sim.input(p.id, { ...idleInput(p), forward: 1 })
  const impacts = advance(sim, 1.5).filter(e => e.kind === 'collision')
  assert.equal(impacts.length, 1)
  assert.equal(impacts[0].target, 0)
  assert.ok(p.pos.z > rocks[0].pos.z + rocks[0].radius)
  assert.ok(p.shield < FLEET[p.ship].shield)
  assert.equal(rocks[0].hp, rocks[0].maxHp)
  assert.deepEqual(teamCash, [0, 0])
})

test('bonus is decided at fracture, without paying departed pilots or their replacements', () => {
  const sim = crewed()
  const { pilots, rocks } = sim.state
  const lead = pilots[0]
  assert.ok(isHot(rocks[0], sim.state))
  sim.input(0, { ...idleInput(lead), fire: 1 })
  advance(sim, 1)
  sim.leave(0)
  assert.equal(sim.join({ name: 'Other pilot', ship: 0 }), 0)
  sim.state.time = 35
  const other = pilots[1]
  other.pos = { ...rocks[0].pos, z: 157 }
  sim.input(1, { ...idleInput(other), fire: 1 })
  const mine = advance(sim, 1).find(e => e.kind === 'mine')
  assert.ok(mine)
  assert.equal(mine.hot, false)
  assert.equal(mine.cash, BIG_REWARD)
  assert.deepEqual(sim.state.teamCash, [BIG_REWARD, 0])
  assert.deepEqual(sim.state.fractures, [1, 0])
  assert.equal(other.hotMined, 0)
  assert.deepEqual(sim.state.hotZone.bonus, [0, 0])
  assert.equal(other.earned, BIG_REWARD)
  assert.equal(lead.earned, 0)
})

function cuttingLane() {
  const sim = crewed()
  const { pilots, rocks } = sim.state
  for (const p of pilots.slice(1)) p.respawn = Infinity
  for (const rock of rocks.slice(2)) rock.respawn = Infinity
  const lead = pilots[0]
  lead.pos = { x: 0, y: 0, z: BELT_RADIUS + 11 }
  const [near, far] = rocks
  // Two ordinary bodies isolate the original reformation paths from the
  // separate test of a large asteroid and its moving fragments.
  near.radius = far.radius = BIG_RADIUS - 1
  near.pos = { ...lead.pos, z: lead.pos.z - near.radius - 223 }
  far.pos = { ...lead.pos, z: lead.pos.z - far.radius - 293 }
  return { sim, lead, near, far }
}

test('a held cutter can reach the next rock but cannot farm returning rocks without steering', () => {
  const { sim, lead, near, far } = cuttingLane()
  const side = sim.state.rocks[2]
  side.pos = { x: 130, y: 0, z: lead.pos.z - 130 }
  side.respawn = 0
  const cut = { ...idleInput(lead), fire: 1 as const }
  sim.input(lead.id, cut)
  const hits = advance(sim, 60).filter(e => e.kind === 'mine')
  assert.deepEqual(hits.map(e => e.target), [near.id, far.id])
  assert.equal(lead.earned, 2 * MINE_REWARD)
  assert.equal(near.hp + far.hp, 0)
  assert.ok(near.respawn > 0 && far.respawn > 0)

  // Sweep to a third body without releasing the cutter, then look back.
  sim.input(lead.id, { ...cut, rot: { x: 0, y: -Math.sin(Math.PI / 8), z: 0, w: Math.cos(Math.PI / 8) } })
  advance(sim, 3.5)
  assert.equal(lead.mined, 3)
  assert.equal(near.hp, near.maxHp)
  assert.equal(far.hp, far.maxHp)
  sim.input(lead.id, cut)
  advance(sim, 5)
  assert.equal(lead.mined, 5)
})

test('reformation checks aim assist and a wingmate who starts cutting just before the retry', () => {
  const { sim, lead, near, far } = cuttingLane()
  near.pos.x = near.radius + 4
  far.respawn = Infinity
  assert.equal(traceSight(sim.state, lead).target, -1)
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  advance(sim, 2)
  assert.equal(lead.mined, 1)
  // The lens checks the same assisted shot before the timer expires.
  // Freeze the candidate so even a temporary activation fails the test.
  const view = structuredClone(sim.state)
  assert.equal(canReturn(view, Object.freeze(view.rocks[near.id])), false)
  assert.deepEqual(view, sim.state)
  near.respawn = dt
  sim.step(dt)
  assert.equal(near.hp, 0)
  assert.ok(near.respawn > 0)

  const wing = sim.state.pilots[1]
  wing.pos = { ...lead.pos, x: near.pos.x }
  wing.respawn = 0
  sim.input(lead.id, idleInput(lead))
  sim.input(wing.id, { ...idleInput(wing), fire: 1 })
  near.respawn = dt
  sim.step(dt)
  assert.equal(near.hp, 0)
  assert.ok(near.respawn > 0)
  sim.input(wing.id, idleInput(wing))
  sim.step(dt)
  assert.equal(canReturn(sim.state, near), true)
  assert.ok(near.respawn > 0)
  advance(sim, 1.1)
  assert.equal(near.respawn, 0)
  assert.equal(near.hp, near.maxHp)
})

test('cover, range and pulse fire still permit normal reformation', () => {
  const { sim, lead, near, far } = cuttingLane()
  const cut = { ...idleInput(lead), fire: 1 as const }
  sim.input(lead.id, cut)
  far.hp = 0
  far.respawn = dt
  sim.step(dt)
  assert.equal(lead.target, near.id)
  assert.equal(far.hp, far.maxHp)
  near.respawn = Infinity
  const start = { ...lead.pos }
  lead.pos.z += 50
  far.hp = 0
  far.respawn = dt
  sim.step(dt)
  assert.equal(lead.target, -1)
  assert.equal(far.hp, far.maxHp)
  lead.pos = start
  sim.input(lead.id, { ...cut, fire: 2 })
  far.hp = 0
  far.respawn = dt
  sim.step(dt)
  assert.equal(lead.target, far.id)
  assert.equal(far.hp, far.maxHp)
})

test('an active AI cutter also prevents a rock from returning into the beam', () => {
  const { sim, lead, near, far } = cuttingLane()
  lead.respawn = Infinity
  sim.state.time = 10
  sim.leave(2)
  const miner = sim.state.pilots[2]
  miner.respawn = 0
  miner.pos = { ...far.pos, z: far.pos.z + 125 }
  near.respawn = Infinity
  for (let tick = 0; tick < 180 && !miner.fire; tick++) sim.step(dt)
  assert.equal(miner.fire, 1)
  assert.equal(miner.target, far.id)
  near.radius = 9
  near.pos = { ...miner.pos, z: miner.pos.z - 50 }
  near.hp = 0
  near.respawn = dt
  const hp = far.hp
  sim.step(dt)
  assert.ok(distanceSq(miner.pos, near.pos) > (near.radius + 32) ** 2)
  assert.ok(far.hp < hp)
  assert.ok(near.respawn > 0)
  assert.equal(near.hp, 0)
})

test('asteroids wait for passing pilots before reforming and can be mined again', () => {
  const sim = crewed()
  const rock = sim.state.rocks[0]
  const lead = sim.state.pilots[0]
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  advance(sim, 2)
  assert.ok(rock.respawn > 0)
  const start = lead.pos
  lead.pos = { ...rock.pos }
  rock.respawn = dt
  sim.input(lead.id, idleInput(lead))
  sim.step(dt)
  assert.ok(rock.respawn > 0)
  assert.equal(rock.hp, 0)
  lead.pos = start
  advance(sim, 1.1)
  assert.equal(rock.respawn, 0)
  assert.equal(rock.hp, rock.maxHp)
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  advance(sim, 2)
  assert.equal(lead.mined, 2)
})

function flightTime(ship: number, pilot: Pilot, sim: Simulation, boost: boolean) {
  const p = structuredClone(pilot)
  p.ship = ship
  const controls = { ...idleInput(p), forward: 1, boost }
  for (let tick = 0; tick < 60 * 15; tick++) {
    if (miningDistance(p, sim.state) === 0) return tick * dt
    integrateFlight(p, controls, dt)
  }
  return Infinity
}

test('a rival kill pays a bounty and each return takes a real flight, faster with boost', () => {
  const sim = crewed()
  const { pilots, teamCash } = sim.state
  const pair = [pilots[0], pilots[TEAM_SIZE]]
  for (const pilot of pair) {
    pilot.pos = { x: pilot.team ? 50 : -50, y: 460, z: pilot.team === 0 ? 80 : -80 }
    pilot.safe = 0
  }
  for (const shooter of [pilots[1], pilots[TEAM_SIZE + 1]]) {
    shooter.pos = { x: shooter.team ? -50 : 50, y: 460, z: shooter.team === 0 ? 10 : -10 }
    sim.input(shooter.id, { ...idleInput(shooter), fire: 2 })
  }
  pilots[2].pos = { x: 50, y: 460, z: -30 }
  pilots[2].safe = 0
  const results = advance(sim, 2)
  assert.equal(pilots[2].shield, FLEET[pilots[2].ship].shield)
  assert.deepEqual(teamCash, [10_000, 10_000])
  assert.equal(results.filter(e => e.kind === 'kill').length, 2)
  assert.ok(results.filter(e => e.kind === 'kill').every(e => e.cash === 10_000))
  assert.equal(results.filter(e => e.kind === 'shield').length, 2)
  for (const p of pair) {
    assert.equal(p.deaths, 1)
    assert.ok(p.respawn > 0)
  }
  const spawns = advance(sim, 2).filter(e => e.kind === 'spawn')
  assert.equal(spawns.length, 2)
  for (const p of pair) {
    assert.ok(spawns.some(e => e.actor === p.id))
    assert.ok(Math.abs(p.pos.z) > BELT_RADIUS + RANGE)
    assert.ok(Math.abs(p.pos.z) < WORLD_RADIUS)
    assert.equal(Math.sign(p.pos.z), p.team ? -1 : 1)
    assert.ok(miningDistance(p, sim.state) > 650)
    assert.equal(p.target, -1)
    assert.equal(p.hull, FLEET[p.ship].hull)
    assert.equal(p.shield, FLEET[p.ship].shield)
    for (let i = 0; i < 4; i++) {
      const ship = 4 * p.team + i
      const cruise = flightTime(ship, p, sim, false)
      const boosted = flightTime(ship, p, sim, true)
      assert.ok(cruise > 6 && cruise < 13, `${FLEET[ship].name} cruise ${cruise}`)
      assert.ok(boosted > 2.5 && boosted < cruise - 2)
    }
  }
  const launch = { ...pair[0].pos }
  advance(sim, 0.5)
  assert.deepEqual(pair[0].pos, launch)
  sim.leave(pair[0].id)
  assert.equal(sim.join({ name: 'Return', ship: 0 }), pair[0].id)
  assert.deepEqual(pair[0].pos, launch)

  // Follow the same two pilots through the host loop as they fly back. The
  // boosted ship should reach the first seam while the other is still inbound.
  for (const p of pair) {
    sim.input(p.id, { ...idleInput(p), forward: 1, fire: 1, boost: p.team === 1 })
  }
  advance(sim, 6)
  assert.ok(miningDistance(pair[0], sim.state) > 0)
  assert.equal(pair[0].target, -1)
  assert.equal(miningDistance(pair[1], sim.state), 0)
  const firstSeam = sim.state.rocks[pair[1].target]
  assert.ok(firstSeam.hp < firstSeam.maxHp)
})

test('a miner builds a capped bounty per life and keeps all earnings after destruction', () => {
  const amounts = [10_000, 20_000, 30_000, 40_000, 50_000, 50_000]
  for (const [cuts, expected] of amounts.entries()) {
    const { sim, lead, rival, rock } = miningCrew()
    sim.state.time = ZONE_LEG
    // Let the host resolve each last chip without waiting for regeneration.
    rock.radius = BIG_RADIUS - 1
    sim.input(lead.id, { ...idleInput(lead), fire: 1 })
    for (let i = 0; i < cuts; i++) {
      rock.respawn = 0
      rock.hp = 1
      sim.step(dt)
    }
    assert.equal(lead.lifeMined, cuts)
    assert.equal(bounty(lead), expected)
    assert.ok(expected < CHIP_REWARD)
    sim.input(lead.id, idleInput(lead))
    rival.pos = { ...lead.pos, z: lead.pos.z - 55 }
    rival.respawn = 0
    lead.hull = 1
    lead.shield = lead.safe = 0
    const finish = cuts === 5
    if (finish) sim.state.teamCash[1] = CASH_LIMIT - expected
    sim.input(rival.id, { ...idleInput(rival), fire: 2 })
    const kill = sim.step(dt).find(e => e.kind === 'kill')
    assert.equal(kill?.cash, expected)
    assert.equal(kill?.actor, rival.id)
    assert.equal(kill?.target, -(lead.id + 2))
    assert.equal(rival.kills, 1)
    assert.equal(rival.earned, expected + (finish ? VICTORY_REWARD : 0))
    assert.equal(lead.earned, cuts * MINE_REWARD)
    assert.equal(lead.lifeMined, 0)
    assert.deepEqual(sim.state.teamCash, [lead.earned, finish ? CASH_LIMIT : expected])
    assert.equal(sim.state.left === 0, finish)
    if (finish) {
      assert.deepEqual(sim.step(dt), [])
      assert.equal(rival.earned, expected + VICTORY_REWARD)
    } else {
      assert.ok(advance(sim, 2.1).some(e => e.kind === 'spawn' && e.actor === lead.id))
      assert.equal(lead.lifeMined, 0)
      assert.equal(bounty(lead), 10_000)
      assert.equal(lead.mined, cuts)
    }
  }
})

test('a fatal impact clears the bounty without paying the pilot or either team', () => {
  const { sim, lead, rock } = miningCrew()
  rock.hp = 1
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  sim.step(dt)
  assert.equal(lead.lifeMined, 1)
  const other = sim.state.rocks[1]
  other.respawn = 0
  other.pos = { ...lead.pos, z: lead.pos.z - other.radius - 5 }
  lead.hull = 1
  lead.shield = lead.safe = 0
  lead.vel.z = -95
  sim.input(lead.id, idleInput(lead))
  const kill = sim.step(dt).find(e => e.kind === 'kill')
  assert.equal(kill?.actor, lead.id)
  assert.equal(kill?.target, -(lead.id + 2))
  assert.equal(kill?.cash, 0)
  assert.equal(lead.lifeMined, 0)
  assert.equal(lead.kills, 0)
  assert.equal(lead.earned, 400_000)
  assert.deepEqual(sim.state.teamCash, [400_000, 0])
})

test('the first team reaching the limit ends the simulation before the next shot', () => {
  const sim = crewed()
  const { pilots, rocks, teamCash } = sim.state
  teamCash[0] = teamCash[1] = CASH_LIMIT - 400_000
  rocks[0].hp = rocks[1].hp = 1
  for (const p of [pilots[0], pilots[TEAM_SIZE]]) sim.input(p.id, { ...idleInput(p), fire: 1 })
  const events = sim.step(dt)
  assert.equal(events.filter(e => e.kind === 'mine').length, 1)
  assert.equal(Math.max(...teamCash), CASH_LIMIT)
  assert.equal(Math.min(...teamCash), CASH_LIMIT - 400_000)
  const winner = pilots[events.find(e => e.kind === 'mine')!.actor]
  assert.equal(winner.earned, 400_000 + VICTORY_REWARD)
  assert.equal(pilots.reduce((sum, p) => sum + p.earned, 0), winner.earned)
  assert.equal(sim.state.left, 0)
  const finished = structuredClone(sim.state)
  sim.leave(winner.id)
  assert.equal(sim.join({ name: 'Late', ship: winner.ship }), -1)
  assert.deepEqual(sim.step(dt), [])
  assert.deepEqual(sim.state, finished)
})

test('one cut can finish either team or both, and all assists settle before a winner is chosen', () => {
  // The last hit and a friendly assist pay $425,000 together. The opposing
  // cutter gets a single $25,000 assist after working for multiple ticks.
  for (const [ownGap, rivalGap, winner] of [
    [425_000, 30_000, 0],   // The friendly assist reaches the goal.
    [430_000, 25_000, 1],   // Only the opposing helper reaches it.
    [425_000, 25_000, -1],  // Exact draw.
    [420_000, 10_000, 1],   // Both cross. The opposing team finishes ahead.
    [405_000, 20_000, 0],   // Both cross. The last cutter's team finishes ahead.
  ]) {
    const { sim, lead, helper, rival, rock } = miningCrew()
    helper.pos = { ...lead.pos, x: lead.pos.x + 14 }
    rival.pos = { ...rock.pos, z: rock.pos.z - 100 }
    for (const p of [helper, rival]) {
      p.respawn = 0
      sim.input(p.id, { ...idleInput(p), fire: 1 })
    }
    advance(sim, 0.1)
    for (const p of [helper, rival]) {
      assert.equal(p.target, rock.id)
      sim.input(p.id, idleInput(p))
    }
    assert.deepEqual(sim.state.teamCash, [0, 0])
    sim.state.teamCash = [CASH_LIMIT - ownGap, CASH_LIMIT - rivalGap]
    rock.hp = 1
    sim.input(lead.id, { ...idleInput(lead), fire: 1 })
    const final = sim.step(dt)
    assert.equal(final.find(e => e.kind === 'mine')?.cash, 400_000)
    assert.equal(sim.state.left, 0)
    assert.deepEqual(sim.state.teamCash, [100_425_000 - ownGap, 100_025_000 - rivalGap])
    assert.deepEqual(sim.state.fractures, [1, 0])
    assert.deepEqual(sim.state.hotZone.bonus, [200_000, 0])
    const action = finishingAction(sim.state, final.at(-1))
    if (winner === -1) assert.equal(action, undefined)
    else if (winner === 1) assert.deepEqual(action, { kind: 'assist', team: 1 })
    else assert.deepEqual(action, { kind: 'mine', pilot: lead, cash: 400_000, hot: true, rare: false })
    for (const p of [lead, helper, rival]) {
      const bonus = p.team === winner ? VICTORY_REWARD : 0
      assert.equal(victoryReward(sim.state, p), bonus)
      assert.equal(p.earned, (p === lead ? 400_000 : 25_000) + bonus)
    }
    const result = structuredClone(sim.state)
    assert.deepEqual(sim.step(dt), [])
    assert.deepEqual(sim.state, result)
  }
})

test('a finish above the goal pays one personal win bonus to each eligible occupant', () => {
  const sim = crewed()
  const { pilots, teamCash, rocks } = sim.state
  const [lead, helper, hunter, idle, replaced] = pilots
  const rival = pilots[TEAM_SIZE]
  const victim = pilots[TEAM_SIZE + 1]
  for (const p of pilots) if (![lead, helper, hunter, idle, replaced, rival, victim].includes(p)) p.respawn = 60
  for (const rock of rocks.slice(1)) rock.respawn = 60
  rocks[0].pos = { x: 0, y: 0, z: 0 }
  lead.pos = { x: 0, y: 0, z: 120 }
  helper.pos = { ...lead.pos, x: -15 }
  replaced.pos = { ...lead.pos, x: 15 }
  rival.pos = { ...lead.pos, z: -120 }
  hunter.pos = { x: 400, y: 0, z: 120 }
  victim.pos = { ...hunter.pos, z: 0 }
  victim.safe = 0
  const cutters = [helper, replaced, rival]
  for (const p of cutters) sim.input(p.id, { ...idleInput(p), fire: 1 })
  advance(sim, 0.25)
  for (const p of cutters) {
    assert.equal(p.target, 0)
    sim.input(p.id, idleInput(p))
  }
  sim.leave(replaced.id)
  assert.equal(sim.join({ name: 'Relief', ship: 0 }), replaced.id)
  teamCash[0] = CASH_LIMIT - 15_000
  sim.input(hunter.id, { ...idleInput(hunter), fire: 2 })
  advance(sim, 2)
  assert.equal(hunter.kills, 1)
  assert.equal(hunter.earned, 10_000)
  assert.equal(victoryReward(sim.state, hunter), 0)
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  advance(sim, 2)
  assert.deepEqual(teamCash, [CASH_LIMIT + 420_000, 25_000])
  assert.equal(lead.earned, 1_400_000)
  assert.equal(helper.earned, 1_025_000)
  assert.equal(hunter.earned, 1_010_000)
  assert.equal(rival.earned, 25_000)
  assert.equal(replaced.earned, 0)
  assert.equal(idle.earned, 0)
  for (const p of [lead, helper, hunter]) assert.equal(victoryReward(sim.state, p), VICTORY_REWARD)
  for (const p of [rival, replaced, idle]) assert.equal(victoryReward(sim.state, p), 0)
})

test('timeout settles the winner once, excludes a departed pilot and pays no victory award on a tie', () => {
  for (const tie of [false, true]) {
    const sim = crewed()
    const { pilots, teamCash, rocks } = sim.state
    const [lead, departing] = pilots
    sim.input(lead.id, { ...idleInput(lead), fire: 1 })
    advance(sim, 2)
    sim.input(lead.id, idleInput(lead))
    assert.equal(lead.earned, 400_000)
    rocks[0].respawn = 0
    rocks[0].hp = rocks[0].maxHp
    departing.pos = { ...lead.pos, x: lead.pos.x + 15 }
    sim.input(departing.id, { ...idleInput(departing), fire: 1 })
    advance(sim, 2)
    assert.equal(departing.earned, 400_000)
    sim.leave(departing.id)
    assert.equal(sim.join({ name: 'New seat', ship: 0 }), departing.id)
    if (tie) teamCash[1] = teamCash[0]
    sim.state.time = MATCH_TIME - dt
    sim.step(dt)
    assert.equal(lead.earned, tie ? 400_000 : 1_400_000)
    assert.equal(departing.earned, 0)
    sim.step(dt)
    assert.equal(lead.earned, tie ? 400_000 : 1_400_000)
  }
})

test('a timed round ends after 30 minutes even when no asteroid was destroyed', () => {
  const sim = new Simulation(2)
  assert.equal(sim.state.left, 1800)
  sim.state.time = MATCH_TIME - dt
  sim.state.left = dt
  sim.step(dt)
  assert.equal(sim.state.left, 0)
  assert.equal(sim.state.time, 1800)
  assert.deepEqual(sim.state.teamCash, [0, 0])
})

test('practice shows real mining and kill rewards without a cash limit, timeout or career payment', () => {
  const { sim, lead, rival, rock } = miningCrew('practice')
  sim.state.teamCash[0] = CASH_LIMIT - 5_000
  rock.hp = 1
  sim.input(lead.id, { ...idleInput(lead), fire: 1 })
  const mine = sim.step(dt).find(e => e.kind === 'mine')
  assert.equal(mine?.cash, 400_000)
  assert.equal(mine?.hot, true)
  assert.equal(sim.state.rocks.filter(r => r.parent === 0 && !r.respawn).length, 2)
  sim.state.time = MATCH_TIME
  rival.pos = { ...lead.pos, z: lead.pos.z - 60 }
  rival.hull = 1
  rival.respawn = rival.safe = rival.shield = 0
  sim.input(lead.id, { ...idleInput(lead), fire: 2 })
  const kill = sim.step(dt).find(e => e.kind === 'kill')
  assert.equal(kill?.cash, 10_000)
  assert.ok(sim.state.left > 0)
  assert.deepEqual(sim.state.teamCash, [100_405_000, 0])
  assert.equal(lead.earned, 0)
  assert.equal(victoryReward(sim.state, lead), 0)
})

test('both human leads can leave the opening rock unfinished for eight seconds', () => {
  const sim = new Simulation(876)
  const leads = [0, 4].map(ship => sim.state.pilots[sim.join({ name: 'Lead', ship })])
  const rocks = sim.state.rocks.slice(0, 2)
  for (const p of leads) sim.input(p.id, { ...idleInput(p), fire: 1 })
  advance(sim, 1.5)
  for (const p of leads) sim.input(p.id, idleInput(p))
  const remaining = rocks.map(rock => rock.hp)
  assert.ok(remaining.every(hp => hp > 0 && hp < 30))
  advance(sim, 6.5)
  assert.deepEqual(rocks.map(rock => rock.hp), remaining)
})

test('AI fighters finish exposed cuts but protect the opening and engage nearby threats first', () => {
  function patrol(time: number, threat: boolean) {
    const sim = crewed()
    // Keep a prospector on duty so the second bot is a fighter.
    sim.leave(2)
    sim.leave(4)
    const { pilots, rocks } = sim.state
    const fighter = pilots[4]
    const rock = rocks[0]
    sim.state.time = time
    sim.state.teamCash[0] = CASH_LIMIT - BIG_REWARD
    fighter.pos = { x: 0, y: 460, z: 0 }
    rock.pos = { x: 0, y: 460, z: -165 }
    rock.hp = 12
    if (threat) {
      const enemy = pilots[TEAM_SIZE]
      enemy.pos = { x: 42, y: 460, z: -70 }
      enemy.safe = 0
    }
    const events = advance(sim, 1.8).filter(e => e.actor === fighter.id)
    return { events, fighter, rock, state: sim.state }
  }
  assert.equal(patrol(6, false).rock.hp, 12)
  const defended = patrol(10, true)
  assert.equal(defended.rock.hp, 12)
  assert.ok(defended.events.some(e => e.kind === 'pulse' && e.target === -(TEAM_SIZE + 2)))
  const open = patrol(10, false)
  assert.ok(open.events.some(e => e.kind === 'mine' && e.target === open.rock.id))
  assert.equal(open.fighter.earned, BIG_REWARD)
  assert.equal(open.state.left, 0)
  assert.equal(victoryReward(open.state, open.fighter), 0)
  assert.deepEqual(finishingAction(open.state, open.events.at(-1)), {
    kind: 'mine', pilot: open.fighter, cash: BIG_REWARD, hot: false, rare: false,
  })
})

test('in solo play the opening cutter reaches a rock and both AI wings contest the belt', () => {
  const sim = new Simulation(123)
  const id = sim.join({ name: 'Pilot', ship: 0 })
  const lead = sim.state.pilots[id]
  sim.input(id, { ...idleInput(lead), fire: 1 })
  const events = advance(sim, 20)
  assert.ok(events.some(e => e.kind === 'mine' && e.actor === id && e.time < 2))
  for (const team of [0, 1]) {
    const wing = sim.state.pilots.filter(p => p.bot && p.team === team)
    assert.ok(wing.some(p => p.mined > 0))
    assert.ok(wing.some(p => p.kills > 0))
    const launch = events.find(e => e.kind === 'spawn' && wing.some(p => p.id === e.actor))
    assert.ok(launch)
    assert.ok(Math.abs(launch.pos.z) > BELT_RADIUS + RANGE)
  }
})
