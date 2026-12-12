import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Career } from '../src/economy'
import { CASH_LIMIT, effectiveStats, MATCH_TIME, mineReward, RANGE, TEAM_SIZE, victoryReward } from '../src/fleet'
import {
  eventPacket, inputPacket, readEvents, readInput, readProfile, readSnapshot, readWorld, SLOTS,
  snapshot, worldPacket,
} from '../src/net/protocol'
import { Timeline } from '../src/net/timeline'
import { idleInput, Simulation } from '../src/sim'
import { distanceSq, MAX_ACTIVE_ROCKS, miningDistance, ROOT_ROCKS, updateZone, ZONE_LEG } from '../src/sim/field'
import { integrateFlight } from '../src/sim/flight'
import { CHIP_INACTIVE, reserveChips, SPLIT_COOLDOWN } from '../src/sim/split'
import type { GameEvent } from '../src/types'

const dt = 1 / 60

test('host only accepts a newer control for this match, with a bounded loadout and orientation', () => {
  const sim = new Simulation(123)
  const id = sim.join({ name: 'Test', ship: 0 })
  const input = idleInput(sim.state.pilots[id])
  input.forward = -1
  input.strafe = 0.3
  input.fire = 2
  input.boost = true
  const packet = inputPacket(input, sim.state.seed, 1)
  const accepted = readInput(packet, sim.state.seed, 65535)
  assert.ok(accepted)
  assert.equal(accepted.input.fire, 2)
  assert.ok(accepted.input.boost)
  assert.equal(accepted.input.forward, -1)
  assert.ok(Math.abs(accepted.input.strafe - 0.3) < 0.01)
  assert.equal(readInput(packet, sim.state.seed, 1), undefined)
  assert.equal(readInput(packet, sim.state.seed, 2), undefined)
  assert.equal(readInput(packet, 124, 0), undefined)
  assert.throws(() => readInput(packet.slice(0, -1), 123, 0))
  const bytes = new Uint8Array(packet)
  bytes[17] = 3
  assert.throws(() => readInput(packet, 123, 0))
  bytes.fill(0, 6)
  assert.throws(() => readInput(packet, 123, 0))
  const extra = {
    name: '<pilot>', id: 2, earned: 10000, ship: 4, team: 0,
    upgrades: { hull: 999, pulse: -1, cutter: NaN, engine: 2 },
  }
  assert.deepEqual(readProfile(extra), {
    name: 'pilot', ship: 4, upgrades: { hull: 3, pulse: 0, cutter: 0, engine: 2 },
  })
  assert.throws(() => readProfile({ name: 'Bad ship', ship: 8 }))
})

test('a guest rejects an initial layout with no clear launch state', () => {
  const sim = new Simulation(29)
  const id = sim.join({ name: 'Lead', ship: 4 })
  const layout = JSON.parse(worldPacket(sim.state, id, true))
  for (const waiting of [undefined, 'false', 0]) {
    assert.throws(() => readWorld({ ...layout, waiting }), /Invalid match layout/)
  }
})

test('a guest accepts only a complete nine-cluster route for the hot zone', () => {
  const sim = new Simulation(42)
  const id = sim.join({ name: 'Scout', ship: 4 })
  const packet = JSON.parse(worldPacket(sim.state, id))
  const guest = readWorld(packet)
  for (guest.time = 0; guest.time < MATCH_TIME; guest.time += ZONE_LEG) {
    updateZone(guest)
    assert.ok(Object.values(guest.hotZone.pos).every(Number.isFinite))
  }
  const valid = guest.clusters
  for (const clusters of [[], valid.slice(0, -1), [...valid, valid[0]], [...valid.slice(0, -1), null]]) {
    assert.throws(() => readWorld({ ...packet, clusters }), /Invalid match layout/)
  }
})

test('a guest accepts a full field of chips and rejects a layout beyond the renderer limits', () => {
  const sim = new Simulation(29)
  const id = sim.join({ name: 'Lead', ship: 4 })
  const { state } = sim
  state.rocks = state.rocks.filter(rock => rock.parent === undefined)
  assert.equal(state.rocks.length, ROOT_ROCKS)
  // Give every family the largest possible number of live chips.
  for (const root of state.rocks) {
    root.radius = 34
    root.hp = 0
    root.respawn = SPLIT_COOLDOWN
  }
  reserveChips(state.rocks, () => 0.5)
  for (const chip of state.rocks) if (chip.parent !== undefined) {
    chip.hp = chip.maxHp
    chip.respawn = 0
  }
  const layout = JSON.parse(worldPacket(state, id))
  const guest = readWorld(layout)
  const full = snapshot(state, new Uint16Array(SLOTS))
  assert.ok(full.byteLength < 4096)
  readSnapshot(full, guest, id)
  assert.equal(guest.rocks.filter(rock => !rock.respawn).length, MAX_ACTIVE_ROCKS)
  const roots = layout.rocks.slice(0, ROOT_ROCKS)
  assert.throws(() => readWorld({ ...layout, rocks: [...roots, roots[0]] }))
  const chip = layout.rocks[ROOT_ROCKS]
  assert.throws(() => readWorld({ ...layout, rocks: [...roots, chip, chip, chip, chip] }))
})

test('a snapshot cannot display an active chip alongside its intact parent', () => {
  const sim = new Simulation(17)
  const id = sim.join({ name: 'Lead', ship: 0 })
  const { state } = sim
  const guest = readWorld(JSON.parse(worldPacket(state, id)))
  const child = state.rocks.find(r => r.parent === 0)!
  child.respawn = 0
  child.hp = child.maxHp
  assert.throws(() => readSnapshot(snapshot(state, new Uint16Array(SLOTS)), guest, id))
})

test('a guest recovers all 40 relaunch loadouts without the first packet of the new life', () => {
  const sim = new Simulation(31)
  const { state } = sim
  for (const p of state.pilots) sim.join({ name: 'Crew ' + p.id, ship: p.team * 4 })
  const id = TEAM_SIZE
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(state, id))), id)
  const acks = new Uint16Array(SLOTS)
  for (const p of state.pilots) {
    p.earned = 100_000 * p.id
    p.deaths = 1
    p.respawn = 2 * dt
    const ship = 4 * p.team + p.id % 4
    const upgrades = { hull: p.id % 4, engine: 3 - p.id % 4, cutter: (p.id + 2) % 4, pulse: (p.id + 1) % 4 }
    assert.ok(sim.queueRefit(p.id, { name: 'Discarded', ship, upgrades }))
  }
  sim.step(dt)
  const old = snapshot(state, acks)
  guest.receive(old)
  assert.ok(guest.state.pilots.every(p => p.respawn && p.ship === p.team * 4 && !p.upgrades?.hull))
  assert.equal(sim.step(dt).filter(e => e.kind === 'spawn').length, SLOTS)
  // Skip the launch itself and try to overwrite the next update with an old one.
  sim.step(dt)
  guest.receive(snapshot(state, acks))
  guest.receive(old)
  for (const p of guest.state.pilots) {
    const source = state.pilots[p.id]
    assert.equal(p.ship, source.ship)
    assert.deepEqual(p.upgrades, source.upgrades)
    assert.equal(p.hull, effectiveStats(source).hull)
    assert.equal(p.shield, effectiveStats(source).shield)
    assert.equal(p.name, 'Crew ' + p.id)
    assert.equal(p.earned, 100_000 * p.id)
    assert.equal(p.deaths, 1)
    assert.equal(p.respawn, 0)
    assert.ok(miningDistance(p, guest.state) > RANGE)
  }
  sim.step(dt)
  state.pilots[id].ship = 0
  assert.throws(() => guest.receive(snapshot(state, acks)), /Invalid ship assignment/)
})

test('a late guest gets both hot zone bonuses even after a lost update and an old delivery', () => {
  const sim = new Simulation(123)
  const { state } = sim
  const host = sim.join({ name: 'Lead', ship: 0 })
  const rival = sim.join({ name: 'Rival', ship: 4 })
  const acks = new Uint16Array(SLOTS)

  // Place the two opening rocks one cut from breaking. The host earns cash
  // before the new pilot arrives, so the guest never gets that mine event.
  state.rocks[0].hp = 1
  sim.input(host, { ...idleInput(state.pilots[host]), fire: 1 })
  sim.step(dt)
  const id = sim.join({ name: 'Late', ship: 5 })
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(state, id))), id)
  guest.receive(snapshot(state, acks))
  const [a, b] = state.rocks
  assert.deepEqual(guest.state.hotZone.bonus, [mineReward(a, false), 0])
  assert.equal(guest.state.pilots[host].lifeMined, 1)
  sim.input(host, idleInput(state.pilots[host]))

  state.rocks[1].hp = 1
  sim.input(rival, { ...idleInput(state.pilots[rival]), fire: 1 })
  sim.step(dt)
  const delayed = snapshot(state, acks)
  sim.step(dt)
  guest.receive(snapshot(state, acks))
  assert.deepEqual(guest.state.hotZone.bonus, [mineReward(a, false), mineReward(b, false)])

  state.time = ZONE_LEG - dt
  sim.step(dt)
  guest.receive(snapshot(state, acks))
  guest.receive(delayed)
  assert.deepEqual(guest.state.hotZone.bonus, [0, 0])
  assert.deepEqual(guest.state.teamCash, [mineReward(a, true), mineReward(b, true)])
})

test('actual match snapshots survive loss, out-of-order delivery and a change of round', () => {
  const sim = new Simulation(123)
  const id = sim.join({ name: 'Miner', ship: 0 })
  const state = sim.state
  const guest = readWorld(JSON.parse(worldPacket(state, id)))
  const acks = new Uint16Array(SLOTS)
  acks[id] = 5
  const stale = snapshot(state, acks)
  const input = idleInput(state.pilots[id])
  input.fire = 1
  sim.input(id, input)
  const actions: GameEvent[] = []
  for (let i = 0; i < 145; i++) actions.push(...sim.step(dt))
  const data = snapshot(state, acks)
  assert.ok(data.byteLength < 2600)
  assert.equal(readSnapshot(data, guest, id), 5)
  assert.equal(readSnapshot(stale, guest, id), undefined)
  assert.equal(readSnapshot(data, guest, id), undefined)
  assert.equal(readSnapshot(snapshot(new Simulation(777).state, acks), guest, id), undefined)
  assert.deepEqual(guest.teamCash, state.teamCash)
  assert.deepEqual(guest.fractures, state.fractures)
  assert.ok(state.pilots[id].earned > 0)
  assert.equal(guest.pilots[id].earned, state.pilots[id].earned)
  assert.deepEqual(guest.clusters, state.clusters)
  assert.ok(Math.abs(guest.hotZone.pos.x - state.hotZone.pos.x) <= 0.063)
  for (const p of guest.pilots) {
    const source = state.pilots[p.id]
    assert.equal(p.ship, source.ship)
    assert.equal(p.bot, source.bot)
    assert.equal(p.hotMined, source.hotMined)
    assert.equal(p.lifeMined, source.lifeMined)
    assert.equal(p.target, source.target)
    assert.ok(Math.abs(p.pos.z - source.pos.z) <= 0.063)
    assert.ok(Math.abs(p.vel.y - source.vel.y) <= 0.008)
    assert.ok(Math.abs(p.rot.w - source.rot.w) < 0.00005)
    assert.ok(Math.abs(p.shield - source.shield) <= 0.006)
  }
  for (const rock of guest.rocks) {
    const source = state.rocks[rock.id]
    assert.equal(rock.parent, source.parent)
    assert.equal(!!rock.rare, !!source.rare)
    if (!rock.respawn) assert.ok(distanceSq(rock.pos, source.pos) < 0.01)
    assert.ok(Math.abs(rock.hp - source.hp) < 0.01)
    assert.ok(Math.abs(rock.respawn - source.respawn) < 0.0011)
  }
  const pending: GameEvent[] = []
  readEvents(eventPacket(actions, 777), guest, pending)
  assert.equal(pending.length, 0)
  readEvents(eventPacket(actions, state.seed), guest, pending)
  assert.equal(pending.length, actions.length)
  const mine = pending.find(event => event.kind === 'mine' && event.actor === id)
  assert.equal(mine?.target, 0)
  assert.equal(mine?.hot, true)
  assert.equal(mine?.rare, false)
  assert.equal(mine?.cash, mineReward(state.rocks[0], true))
})

test('a hot blue finish over $100M pays the cut, assist and eligible victory awards once', () => {
  const sim = new Simulation(123)
  const { state } = sim
  const [miner, helper, guard, idle, rival] = [0, 0, 0, 0, 4].map((ship, i) =>
    state.pilots[sim.join({ name: 'Crew ' + i, ship })])
  // A single payout crosses the limit. The final pilot total includes
  // victory cash but the team total must include only the cut and assist.
  state.teamCash.fill(CASH_LIMIT - 5_000)
  state.fractures.fill(499)
  miner.mined = rival.mined = 499
  miner.earned = 99_975_000
  rival.earned = 99_995_000
  guard.kills = 1
  guard.earned = 10_000
  const bot = state.pilots.find(p => p.bot && p.team === miner.team)!
  bot.kills = 1
  bot.earned = 10_000
  helper.pos = { x: -40, y: 18, z: 0 }
  helper.rot = { x: 0, y: 1, z: 0, w: 0 }
  state.rocks[0].hp = 2
  for (const rock of state.rocks) if (rock.id === 0 || rock.parent === 0) rock.rare = true
  sim.input(helper.id, { ...idleInput(helper), fire: 1 })
  sim.step(dt)

  const guest = new Timeline(readWorld(JSON.parse(worldPacket(state, miner.id))), miner.id)
  const wallet = new Career(null)
  const acks = new Uint16Array(SLOTS)
  function deliver(packet: ArrayBuffer) {
    guest.receive(packet)
    return wallet.settle(guest.state.seed, miner.id, guest.state.pilots[miner.id].earned)
  }
  const active = snapshot(state, acks)
  assert.equal(deliver(active), 99_975_000)
  assert.ok(guest.state.left > 0)
  assert.equal(guest.state.pilots[guard.id].earned, 10_000)

  sim.input(helper.id, idleInput(helper))
  sim.input(miner.id, { ...idleInput(miner), fire: 1 })
  const events: GameEvent[] = []
  readEvents(eventPacket(sim.step(dt), state.seed), guest.state, events)
  const mine = events.find(e => e.kind === 'mine')
  assert.equal(mine?.hot, true)
  assert.equal(mine?.rare, true)
  assert.equal(mine?.cash, 1_200_000)
  const final = snapshot(state, acks)
  assert.equal(deliver(final), 2_200_000)
  assert.equal(deliver(final), 0)
  assert.equal(deliver(active), 0)
  assert.equal(wallet.credits, 102_175_000)
  assert.equal(guest.state.left, 0)
  assert.deepEqual(guest.state.teamCash, [101_220_000, 99_995_000])
  assert.deepEqual(guest.state.hotZone.bonus, [600_000, 0])
  const totals = [miner, helper, guard, idle, rival, bot].map(p => guest.state.pilots[p.id].earned)
  assert.deepEqual(totals, [102_175_000, 1_025_000, 1_010_000, 0, 99_995_000, 10_000])
})

test('a guest catching up keeps both cuts in order when the second wins on the same tick', () => {
  const sim = new Simulation(31)
  const { state } = sim
  const first = state.pilots[sim.join({ name: 'First', ship: 0 })]
  const last = state.pilots[sim.join({ name: 'Finisher', ship: 0 })]
  for (const other of state.pilots.slice(2)) other.respawn = 5
  state.time = 16
  state.left = MATCH_TIME - state.time
  state.teamCash[0] = CASH_LIMIT - 800_000
  state.rocks[0].hp = state.rocks[1].hp = 1
  last.pos = { ...state.rocks[1].pos, z: state.rocks[1].pos.z + 75 }

  // The pulse puts the first pilot's hit effect on cooldown. The next
  // packet starts with a cut and has room for only that cut in the old queue.
  sim.input(first.id, { ...idleInput(first), fire: 2 })
  const pulse = sim.step(dt).find(e => e.kind === 'pulse')!
  const guest = readWorld(JSON.parse(worldPacket(state, last.id)))
  const pending: GameEvent[] = []
  const history = Array.from({ length: 2047 }, (_, i) => ({ ...pulse, actor: i % SLOTS, time: i / 128 }))
  for (let i = 0; i < history.length; i += 512) {
    readEvents(eventPacket(history.slice(i, i + 512), state.seed), guest, pending)
  }
  assert.equal(pending.length, 2047)
  sim.input(first.id, { ...idleInput(first), fire: 1 })
  sim.input(last.id, { ...idleInput(last), fire: 1 })
  const final = sim.step(dt)
  readEvents(eventPacket(final, state.seed), guest, pending)
  readSnapshot(snapshot(state, new Uint16Array(SLOTS)), guest, last.id)
  assert.equal(guest.left, 0)
  assert.equal(guest.teamCash[0], CASH_LIMIT)
  assert.equal(pending.length, 2048)
  assert.deepEqual(pending.slice(-3).map(e => [e.kind, guest.pilots[e.actor].name, e.target, e.cash]), [
    ['mine', 'First', 0, 400_000], ['hit', 'Finisher', 1, undefined], ['mine', 'Finisher', 1, 400_000],
  ])
  assert.equal(pending.at(-1)?.time, guest.time)
  assert.deepEqual(pending.slice(0, -3), history.slice(2))
})

test('a rejected event batch cannot append a partial receipt or displace earlier events', () => {
  const { state } = new Simulation(55)
  const kill: GameEvent = {
    kind: 'kill', actor: 0, target: -TEAM_SIZE - 2, cash: 20_000, time: 1, pos: { x: 0, y: 0, z: 0 }, radius: 5,
  }
  // With one free slot, a two-event packet would evict a valid receipt.
  const history = Array.from({ length: 2047 }, (_, i) => ({ ...kill, time: i / 2048 }))
  const pending = history.slice()
  const next = { ...kill, actor: 1, time: 2 }
  readEvents(eventPacket([next], state.seed + 1), state, pending)
  for (const bad of [
    eventPacket([next, { ...next, actor: SLOTS }], state.seed),
    eventPacket([next, { ...next, target: -1 }], state.seed),
    eventPacket([next, { ...next, time: NaN }], state.seed),
    eventPacket([next, next], state.seed).slice(0, -1),
    eventPacket(Array(819).fill(next), state.seed),
  ]) {
    assert.throws(() => readEvents(bad, state, pending))
    assert.deepEqual(pending, history)
  }
})

test('a mine event must identify a rock and pay the correct cash for its hot status', () => {
  const { state } = new Simulation(55)
  const pending: GameEvent[] = []
  for (const [target, cash] of [[-1, 1], [-2, 2], [state.rocks.length, 1], [0, 0], [0, mineReward(state.rocks[0], false)]]) {
    const data = eventPacket([{
      kind: 'mine', actor: 0, target, hot: true, cash, time: 1, pos: state.rocks[0].pos, radius: 5,
    }], state.seed)
    assert.throws(() => readEvents(data, state, pending))
  }
  assert.equal(pending.length, 0)
})

test('ore changes reach all chips after a lost update without changing earlier mining receipts', () => {
  const sim = new Simulation(44)
  const { state } = sim
  const id = sim.join({ name: 'Lead', ship: 0 })
  for (const p of state.pilots) if (p.bot) sim.join({ name: 'Crew ' + p.id, ship: p.ship })
  const family = state.rocks.filter(r => r.id === 0 || r.parent === 0)
  const guest = readWorld(JSON.parse(worldPacket(state, id)))
  const acks = new Uint16Array(SLOTS)
  const pilot = state.pilots[id]
  // The host updates the ore after the guest's layout, then breaks the
  // rock. Let the reliable receipt arrive before the first live update.
  for (const r of family) r.rare = true
  state.rocks[0].hp = 1
  sim.input(id, { ...idleInput(pilot), fire: 1 })
  const receipt = eventPacket(sim.step(dt), state.seed)
  const delivered: GameEvent[] = []
  readEvents(receipt, guest, delivered)
  const first = delivered.find(e => e.kind === 'mine')
  assert.equal(first?.rare, true)
  assert.equal(first?.cash, 1_200_000)
  const blue = snapshot(state, acks)
  readSnapshot(blue, guest, id)
  assert.ok(family.every(r => guest.rocks[r.id].rare))
  assert.ok(guest.rocks.some(r => r.parent === 0 && !r.respawn))

  // Skip all intervening updates. After reform, a delayed receipt must
  // still report the old blue payout next to the new ordinary asteroid.
  sim.input(id, idleInput(pilot))
  for (let i = 0; i < (SPLIT_COOLDOWN + 1) / dt; i++) sim.step(dt)
  assert.ok(family.every(r => !r.rare))
  readSnapshot(snapshot(state, acks), guest, id)
  readSnapshot(blue, guest, id)
  assert.ok(family.every(r => !guest.rocks[r.id].rare))
  assert.ok(guest.rocks.every(r => r.parent !== 0 || r.respawn === CHIP_INACTIVE))
  const delayed: GameEvent[] = []
  readEvents(receipt, guest, delayed)
  assert.deepEqual(delayed, delivered)
  assert.throws(() => readEvents(eventPacket([{ ...first!, rare: false }], state.seed), guest, []))
})

test('a late guest can track, cut and retire a moving blue fragment even if updates are lost', () => {
  const sim = new Simulation(123)
  const { state } = sim
  for (let id = 0; id < SLOTS; id++) sim.join({ name: 'Crew ' + id, ship: id < TEAM_SIZE ? 0 : 4 })
  const miner = state.pilots[0]
  const acks = new Uint16Array(SLOTS)
  const parent = state.rocks[0]
  parent.hp = 1
  parent.rare = true
  sim.input(0, { ...idleInput(miner), fire: 1 })
  sim.step(dt)
  sim.input(0, idleInput(miner))
  const children = state.rocks.filter(r => r.parent === 0)
  assert.ok(children.length >= 2 && children.every(r => !r.respawn && r.rare))
  const child = children[0]
  const data = worldPacket(state, 0)
  assert.ok(data.length < 65536)
  const packet = JSON.parse(data)
  const guest = new Timeline(readWorld(packet), 0)
  packet.rocks[child.id].parent = child.id
  assert.throws(() => readWorld(packet), /Invalid asteroid parent/)
  const split = snapshot(state, acks)
  guest.receive(split)
  const shown = guest.state.rocks[child.id]
  assert.equal(shown.parent, 0)
  assert.equal(shown.rare, true)
  assert.equal(shown.respawn, 0)
  assert.equal(shown.hp, child.maxHp)
  const from = { ...shown.pos }
  // Run a few frames without new snapshots. Deliver an update older than
  // the displayed motion, then a later one. The fragment must not jump back.
  const command = idleInput(guest.state.pilots[0])
  let distance = 0
  for (let i = 1; i <= 18; i++) {
    sim.step(dt)
    if (i === 5 || i === 17) guest.receive(snapshot(state, acks))
    guest.advance(command, dt, () => {})
    assert.ok(distanceSq(from, shown.pos) > distance)
    distance = distanceSq(from, shown.pos)
    assert.ok(distanceSq(child.pos, shown.pos) < 0.1)
  }
  assert.ok(distance > 1)
  const delayed = snapshot(state, acks)
  child.hp = 1
  miner.pos = { ...child.pos, z: child.pos.z + 80 }
  sim.input(0, { ...idleInput(miner), fire: 1 })
  const events: GameEvent[] = []
  readEvents(eventPacket(sim.step(dt), state.seed), guest.state, events)
  const cut = events.find(e => e.kind === 'mine')
  assert.equal(cut?.target, child.id)
  assert.equal(cut?.cash, mineReward(child, true))
  assert.equal(cut?.hot, true)
  guest.receive(snapshot(state, acks))
  guest.receive(delayed)
  assert.equal(shown.respawn, CHIP_INACTIVE)
  assert.equal(shown.hp, 0)
  assert.equal(guest.state.pilots[0].lifeMined, 2)
  assert.equal(guest.state.rocks[children[1].id].respawn, 0)

  // Skip every intervening packet until the parent returns.
  sim.input(0, idleInput(miner))
  for (let i = 0; i < (SPLIT_COOLDOWN + 1) / dt; i++) sim.step(dt)
  guest.receive(snapshot(state, acks))
  guest.receive(split)
  assert.equal(guest.state.rocks[0].respawn, 0)
  assert.equal(guest.state.rocks[0].hp, parent.maxHp)
  assert.ok(children.every(r => guest.state.rocks[r.id].respawn === CHIP_INACTIVE))
})

test('the guest sees the bounty at the time of the hit even after the victim lost the streak', () => {
  const sim = new Simulation(9)
  const { state } = sim
  const pilot = state.pilots[sim.join({ name: 'Hunter', ship: 0 })]
  const victim = state.pilots[sim.join({ name: 'Miner', ship: 4 })]
  pilot.pos = { x: 1000, y: 0, z: 100 }
  victim.pos = { x: 1000, y: 0, z: -100 }
  victim.safe = victim.shield = 0
  victim.hull = 1
  victim.mined = victim.lifeMined = 5
  const guest = readWorld(JSON.parse(worldPacket(state, pilot.id)))
  const acks = new Uint16Array(SLOTS)
  const stale = snapshot(state, acks)
  readSnapshot(stale, guest, pilot.id)
  assert.equal(guest.pilots[victim.id].lifeMined, 5)
  sim.input(pilot.id, { ...idleInput(pilot), fire: 2 })
  const hits = eventPacket(sim.step(dt), state.seed)
  readSnapshot(snapshot(state, acks), guest, pilot.id)
  readSnapshot(stale, guest, pilot.id)
  const pending: GameEvent[] = []
  readEvents(hits, guest, pending)
  assert.equal(pending.find(e => e.kind === 'kill')?.cash, 50_000)
  assert.equal(guest.pilots[victim.id].lifeMined, 0)
  assert.equal(guest.pilots[pilot.id].earned, 50_000)
  assert.deepEqual(guest.teamCash, [50_000, 0])
})

test('local prediction responds before the next snapshot and cannot erase the flight back after a loss', () => {
  const sim = new Simulation(73)
  const id = sim.join({ name: 'Visitor', ship: 4 })
  assert.equal(id, TEAM_SIZE)
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(sim.state, id))), id)
  const acks = new Uint16Array(SLOTS)
  guest.receive(snapshot(sim.state, acks))
  const commands: ArrayBuffer[] = []
  const input = idleInput(guest.state.pilots[id])
  input.forward = 1
  input.fire = 1
  guest.advance(input, dt, packet => commands.push(packet))
  assert.equal(commands.length, 1)
  assert.ok(guest.state.pilots[id].pos.z > sim.state.pilots[id].pos.z)
  assert.equal(guest.state.pilots[id].fire, 1)
  assert.equal(guest.state.pilots[id].earned, 0)
  // A stalled host cannot let a predicted ship fly indefinitely in a frozen world.
  for (let i = 0; i < 180; i++) guest.advance(input, dt, packet => commands.push(packet))
  assert.ok(guest.state.pilots[id].pos.z - sim.state.pilots[id].pos.z < 20)
  assert.ok(guest.state.time < 0.21)
  // Place the authority one tick before relaunch and drop the final death-state packet.
  const source = sim.state.pilots[id]
  source.deaths++
  source.respawn = dt
  sim.step(dt)
  guest.receive(snapshot(sim.state, acks))
  const ship = guest.state.pilots[id]
  assert.equal(ship.respawn, 0)
  assert.ok(miningDistance(ship, guest.state) > RANGE)
  assert.equal(ship.pos.z, source.pos.z)
  guest.advance(idleInput(ship), dt, packet => commands.push(packet))
  assert.equal(ship.target, -1)
  assert.equal(ship.pos.z, source.pos.z)
})

test('a guest awaiting results never predicts past the time limit', () => {
  const sim = new Simulation(21)
  const id = sim.join({ name: 'Late', ship: 4 })
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(sim.state, id))), id)
  const acks = new Uint16Array(SLOTS)
  sim.state.left = 0.02
  sim.state.time = MATCH_TIME - sim.state.left
  guest.receive(snapshot(sim.state, acks))
  guest.advance(idleInput(guest.state.pilots[id]), 0.1, () => {})
  assert.ok(guest.state.time <= MATCH_TIME)
  assert.ok(guest.state.left > 0)
  sim.step(dt)
  sim.step(dt)
  guest.receive(snapshot(sim.state, acks))
  assert.equal(guest.state.time, MATCH_TIME)
  assert.equal(guest.state.left, 0)
})

test('boost after a relaunch continues while the host is still receiving the first commands', t => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const sim = new Simulation(33)
  const id = sim.join({ name: 'Relaunch', ship: 4 })
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(sim.state, id))), id)
  const acks = new Uint16Array(SLOTS)
  const source = sim.state.pilots[id]
  source.respawn = dt
  source.deaths++
  guest.receive(snapshot(sim.state, acks))
  sim.step(dt)
  guest.receive(snapshot(sim.state, acks))
  const pilot = guest.state.pilots[id]
  const boost = { ...idleInput(pilot), boost: true }
  for (let frame = 1; frame <= 12; frame++) {
    now = frame * 1000 / 60
    sim.step(dt)
    if (!(frame % 4)) guest.receive(snapshot(sim.state, acks))
    guest.advance(boost, dt, () => {})
  }
  assert.ok(pilot.vel.z > 112 && pilot.pos.z - source.pos.z > 13)
})

test('the first boost after relaunch starts once when command delivery gets faster', t => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const sim = new Simulation(33)
  const id = sim.join({ name: 'Return', ship: 4 })
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(sim.state, id))), id)
  const acks = new Uint16Array(SLOTS)
  guest.receive(snapshot(sim.state, acks))
  const inputs: ArrayBuffer[] = []
  function applyFirst() {
    const received = readInput(inputs[0], sim.state.seed, acks[id])
    assert.ok(received)
    acks[id] = received.seq
    sim.input(id, received.input)
  }

  // The host acknowledges the previous life's first command eight ticks later.
  for (let frame = 1; frame <= 9; frame++) {
    now = frame * 1000 / 60
    if (frame === 9) applyFirst()
    sim.step(dt)
    if (frame === 9) guest.receive(snapshot(sim.state, acks))
    guest.advance(idleInput(guest.state.pilots[id]), dt, packet => inputs.push(packet))
  }
  const source = sim.state.pilots[id]
  source.deaths++
  source.respawn = dt
  sim.step(dt)
  guest.receive(snapshot(sim.state, acks))

  const ship = guest.state.pilots[id]
  const ideal = structuredClone(ship)
  const boost = { ...idleInput(ship), boost: true }
  inputs.length = 0
  const frames = new Map<number, ArrayBuffer>()
  for (let frame = 1; frame <= 16; frame++) {
    now = (frame + 10) * 1000 / 60
    // At relaunch, delivery takes five ticks. Snapshots at ticks 2 and
    // 6 arrive six ticks later, before and after the acknowledgement.
    if (frame === 6) applyFirst()
    sim.step(dt)
    if (frame === 2 || frame === 6) frames.set(frame + 6, snapshot(sim.state, acks))
    const data = frames.get(frame)
    if (data) guest.receive(data)
    guest.advance(boost, dt, packet => inputs.push(packet))
    integrateFlight(ideal, boost, dt)
    assert.ok(Math.abs(ship.pos.z - ideal.pos.z) < 0.1, 'launch position at frame ' + frame)
  }
})

test('uneven acknowledgements do not shake a ship cruising at constant speed', t => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const sim = new Simulation(42)
  const id = sim.join({ name: 'Cruise', ship: 4 })
  const origin = sim.state.pilots[id]
  origin.pos = { x: 1200, y: 0, z: -900 }
  const other = sim.state.pilots[sim.join({ name: 'Remote', ship: 0 })]
  other.pos = { x: 1400, y: 0, z: -200 }
  sim.input(other.id, { ...idleInput(other), forward: 1 })
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(sim.state, id))), id)
  const acks = new Uint16Array(SLOTS)
  guest.receive(snapshot(sim.state, acks))
  const pilot = guest.state.pilots[id]
  const command = { ...idleInput(pilot), forward: 1 }
  const controls = new Map<number, ArrayBuffer>()
  const poses = new Map<number, ArrayBuffer>()
  const jitter = [3, 4, 5, 3, 4, 4, 5]
  const deviations: number[] = []
  const remote: number[] = []
  for (let frame = 0; frame < 360; frame++) {
    now = frame * 1000 / 60
    const data = controls.get(frame)
    if (data) {
      const received = readInput(data, sim.state.seed, acks[id])
      if (received) {
        acks[id] = received.seq
        sim.input(id, received.input)
      }
    }
    // A real position correction must still reach the guest.
    if (frame === 300) origin.pos.x += 12
    sim.step(dt)
    if (!(frame % 4)) poses.set(frame + jitter[frame % jitter.length], snapshot(sim.state, acks))
    const update = poses.get(frame)
    if (update) guest.receive(update)
    const previous = pilot.pos.z
    const ship = guest.state.pilots[other.id]
    const previousRemote = ship.pos.z
    guest.advance(command, dt, packet => controls.set(frame + jitter[(frame + 1) % jitter.length], packet))
    if (!frame) assert.ok(pilot.pos.z > previous, 'forward thrust should respond before the first acknowledgement')
    if (frame > 120) {
      deviations.push(Math.abs(pilot.pos.z - previous - origin.vel.z * dt))
      remote.push(Math.abs(ship.pos.z - previousRemote - other.vel.z * dt))
    }
  }
  for (const values of [deviations, remote]) {
    const p95 = values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)]
    t.diagnostic('Cruise displacement error at the 95th percentile was ' + p95.toFixed(3) + ' m per frame.')
    assert.ok(p95 < 0.1, '95th percentile frame displacement error was ' + p95 + ' m')
  }
  assert.ok(Math.abs(pilot.pos.x - origin.pos.x) < 0.1)
})

test('all cash, streaks and fracture events agree over a full bot match', t => {
  const sim = new Simulation(899)
  const id = sim.join({ name: 'Observer', ship: 0 })
  const guest = readWorld(JSON.parse(worldPacket(sim.state, id)))
  const acks = new Uint16Array(SLOTS)
  const fractures = [0, 0]
  const hot = new Array(SLOTS).fill(0)
  const life = new Array(SLOTS).fill(0)
  let frames = 0, bytes = 0, maximum = 0, chips = 0, oreChanges = 0
  const batch: GameEvent[] = []
  for (let i = 0; i <= MATCH_TIME / dt && sim.state.left; i++) {
    batch.push(...sim.step(dt))
    if (i % 4 && sim.state.left) continue
    const delivered: GameEvent[] = []
    readEvents(eventPacket(batch, sim.state.seed), guest, delivered)
    assert.equal(delivered.length, batch.length)
    for (const [j, e] of delivered.entries()) {
      assert.equal(e.cash, batch[j].cash)
      assert.equal(e.hot, batch[j].hot)
      assert.equal(e.rare, batch[j].rare)
    }
    batch.length = 0
    const data = snapshot(sim.state, acks)
    frames++
    bytes += data.byteLength
    maximum = Math.max(maximum, data.byteLength)
    for (const rock of sim.state.rocks) {
      if (rock.parent === undefined && guest.rocks[rock.id].rare !== rock.rare) oreChanges++
    }
    readSnapshot(data, guest, id)
    for (const rock of sim.state.rocks) assert.equal(guest.rocks[rock.id].rare, rock.rare)
    for (const event of delivered) {
      if (event.kind === 'kill') life[-event.target - 2] = 0
      if (event.kind !== 'mine') continue
      const team = guest.pilots[event.actor].team
      fractures[team]++
      life[event.actor]++
      if (event.hot) hot[event.actor]++
      if (guest.rocks[event.target].parent !== undefined) chips++
    }
    const cash = [0, 0]
    for (const p of guest.pilots) {
      assert.equal(p.lifeMined, life[p.id])
      cash[p.team] += p.earned - victoryReward(guest, p)
    }
    assert.deepEqual(guest.teamCash, cash)
    assert.deepEqual(guest.teamCash, sim.state.teamCash)
    assert.deepEqual(guest.fractures, fractures)
    assert.deepEqual(guest.hotZone.bonus, sim.state.hotZone.bonus)
  }
  t.diagnostic('Snapshots averaged ' + Math.round(bytes / frames) + ' bytes. Largest ' + maximum +
    '. Chips mined ' + chips + '. Ore changes ' + oreChanges)
  assert.ok(bytes / frames < 2600)
  assert.ok(chips > 0)
  assert.ok(oreChanges > 0)
  assert.equal(guest.left, 0)
  assert.ok(guest.time >= MATCH_TIME || Math.max(...guest.teamCash) >= CASH_LIMIT)
  assert.deepEqual(guest.pilots.map(p => p.earned), sim.state.pilots.map(p => p.earned))
  assert.ok(hot.some(count => count > 0))
  assert.deepEqual(guest.pilots.map(p => p.hotMined), hot)
})
