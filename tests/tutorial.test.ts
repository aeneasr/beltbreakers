import assert from 'node:assert/strict'
import test from 'node:test'
import { FLEET, isBig, MATCH_TIME, RANGE } from '../src/fleet'
import { idleInput } from '../src/sim'
import { distanceSq, isHot, returnPosition } from '../src/sim/field'
import { practiceCash, TutorialFlight } from '../src/tutorial/flight'
import type { FlightInput, GameEvent } from '../src/types'

// Use long frames to exercise transitions in the middle of a batch of ticks.
function hold(flight: TutorialFlight, seconds: number, input: Partial<FlightInput> = {}) {
  const events: GameEvent[] = []
  for (let frame = 0; frame < seconds * 4; frame++) {
    events.push(...flight.advance(0.25, { ...idleInput(flight.pilot), ...input }, false))
  }
  return events
}

function heading(flight: TutorialFlight, degreesRight: number) {
  const angle = flight.pilot.team * Math.PI - degreesRight * Math.PI / 180
  return { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) }
}

// The game clears held controls when it starts the next task.
function cut(flight: TutorialFlight) {
  const revision = flight.revision
  const events: GameEvent[] = []
  for (let frame = 0; frame < 32 && flight.revision === revision; frame++) {
    events.push(...hold(flight, 0.25, { fire: 1 }))
  }
  assert.equal(flight.revision, revision + 1)
  return events.filter(e => e.kind === 'mine')
}

test('all eight ships can split a rock, cut a chip, collect a bounty and mine rare hot ore', () => {
  for (const [ship, { team }] of FLEET.entries()) {
    const flight = new TutorialFlight({ name: 'Vesper', ship })
    const { state, pilot, progress } = flight
    assert.equal(pilot.ship, ship)
    assert.equal(pilot.team, team)
    assert.equal(pilot.target, progress.target)
    assert.equal(state.rocks.filter(r => !r.respawn).length, 1)
    assert.ok(isBig(state.rocks[progress.target]))
    assert.equal(isHot(state.rocks[progress.target], state), false)
    const first = cut(flight)
    assert.deepEqual(first.map(e => e.cash), [200_000])
    assert.equal(progress.lastCash, first[0].cash)
    assert.equal(state.teamCash[team], 200_000)
    assert.equal(progress.stage, 'chip')
    assert.equal(pilot.target, -1)
    const pieces = state.rocks.filter(rock => !rock.respawn)
    assert.equal(pieces.length, 2)
    hold(flight, 1, { fire: 1 })
    assert.ok(pieces.every(chip => chip.parent === first[0].target && chip.hp === chip.maxHp))

    // Choose opposite sides of the split on both teams.
    const side = ship % 2 ? 1 : -1
    hold(flight, 0.25, { rot: heading(flight, 9 * side) })
    const chosen = pieces.find(chip => (chip.pos.x - pilot.pos.x) * (team ? -1 : 1) * side > 0)!
    assert.equal(pilot.target, chosen.id)
    assert.equal(progress.target, chosen.id)
    const second = cut(flight)
    assert.deepEqual(second.map(e => e.cash), [60_000])
    assert.equal(second[0].target, chosen.id)
    assert.equal(progress.lastCash, second[0].cash)
    assert.equal(state.teamCash[team], 260_000)
    assert.equal(progress.stage, 'duel')
    assert.equal(pilot.target, -1)
    assert.equal(state.rocks.filter(r => !r.respawn).length, 0)
    const rival = state.pilots[-progress.target - 2]
    assert.notEqual(rival.team, team)
    assert.equal(rival.fire, 0)
    assert.equal(rival.lifeMined, 3)

    // Acquire the rival on the right, then follow it left while firing.
    hold(flight, 0.25, { rot: heading(flight, 10) })
    assert.equal(pilot.target, progress.target)
    const start = { ...rival.pos }
    const duel = hold(flight, 0.5, { fire: 2 })
    duel.push(...hold(flight, 0.5, { fire: 2, rot: heading(flight, 4) }))
    duel.push(...hold(flight, 0.25, { fire: 2, rot: heading(flight, -2) }))
    assert.ok((rival.pos.x - pilot.pos.x) * (team ? -1 : 1) < 0)
    assert.equal(rival.pos.y, start.y)
    assert.equal(rival.pos.z, start.z)
    assert.equal(rival.fire, 0)
    assert.equal(pilot.target, progress.target)
    duel.push(...hold(flight, 3.75, { fire: 2 }))
    assert.ok(duel.some(e => e.kind === 'shield' && e.actor === pilot.id))
    const kill = duel.find(e => e.kind === 'kill' && e.actor === pilot.id)
    assert.equal(kill?.cash, 40_000)
    const shots = duel.filter(e => e.kind === 'pulse' && e.time <= kill.time)
    assert.ok(shots.every(e => e.target === kill.target))
    assert.equal(progress.lastCash, kill.cash)
    assert.equal(rival.deaths, 1)
    assert.equal(pilot.kills, 1)
    assert.equal(state.teamCash[team], 300_000)
    assert.equal(progress.stage, 'return')
    assert.deepEqual(pilot.pos, returnPosition(pilot.id))
    assert.equal(pilot.target, -1)
    assert.ok(progress.distance > RANGE + 700)
    const blue = state.rocks[progress.target]
    assert.ok(blue.rare && !isBig(blue) && isHot(blue, state))
    hold(flight, 2, { fire: 1 })
    assert.equal(blue.hp, blue.maxHp)

    const revision = flight.revision
    // Both wings begin a short turn to the right of the return lane.
    // Steer back with the ordinary flight input. No recenter is needed.
    const right = (pilot.end.x - pilot.pos.x) * (team ? -1 : 1)
    assert.ok(right > RANGE * 0.15 && right < RANGE * 0.32)
    hold(flight, 0.25, { rot: heading(flight, 0) })
    assert.ok(Math.abs(pilot.end.x - blue.pos.x) < 0.001)
    assert.deepEqual(pilot.pos, returnPosition(pilot.id))
    // Keep boosting even after contact. A pilot who is slow to release
    // thrust must still have a clear shot and never restart the approach.
    hold(flight, 45, { forward: 1, boost: true })
    assert.equal(flight.revision, revision)
    assert.equal(progress.stage, 'hot')
    assert.ok(progress.distance <= RANGE)
    assert.equal(pilot.target, blue.id)
    assert.equal(pilot.deaths, 0)
    const final = hold(flight, 5, { fire: 1, forward: 1, boost: true }).filter(e => e.kind === 'mine')
    assert.deepEqual(final.map(e => e.cash), [600_000])
    assert.equal(final[0].hot, true)
    assert.equal(progress.lastCash, final[0].cash)
    assert.deepEqual(practiceCash, { big: first[0].cash, chip: second[0].cash, bounty: kill.cash, hot: final[0].cash })
    assert.equal(flight.done, true)
    assert.equal(pilot.mined, 3)
    assert.equal(pilot.hotMined, 1)
    assert.equal(pilot.earned, 0)
    assert.equal(state.fractures[team], 3)
    assert.equal(state.teamCash[team], 900_000)
    assert.equal(state.teamCash[1 - team], 0)
    assert.deepEqual(hold(flight, 2, { fire: 2 }), [])
  }
})

test('a centered first hit starts the pass, and losing aim lets the pilot catch up', () => {
  for (const ship of [0, 4]) {
    const flight = new TutorialFlight({ name: 'Rim', ship })
    cut(flight)
    flight.resetObjective()
    cut(flight)
    const { state, pilot, progress } = flight
    const rival = state.pilots[-progress.target - 2]
    const start = { ...rival.pos }
    hold(flight, 1, { fire: 2 })
    hold(flight, 3, { rot: heading(flight, 10) })
    assert.equal(pilot.target, progress.target)
    assert.deepEqual(rival.pos, start)
    const shots = hold(flight, 3, { fire: 2 }).filter(e => e.kind === 'pulse')
    assert.equal(shots[0].target, progress.target)
    assert.equal(shots.at(-1)?.target, -1)
    assert.ok(rival.hull > 0 && rival.shield < FLEET[rival.ship].shield)
    // The rival slows to a stop before completing the full pass.
    const drift = Math.abs(rival.pos.x - start.x)
    assert.ok(drift > 15 && drift < 22)
    assert.ok(Math.abs(rival.vel.x) < 0.01)
    assert.equal(state.teamCash[pilot.team], 260_000)
    const follow = hold(flight, 4, { rot: heading(flight, 0), fire: 2 })
    assert.equal(follow.find(e => e.kind === 'kill')?.cash, 40_000)
    assert.equal(state.teamCash[pilot.team], 300_000)
    assert.equal(pilot.earned, 0)
  }
})

test('recenter during the pass stops the rival without repairing it or replaying the pass', () => {
  const flight = new TutorialFlight({ name: 'Nova', ship: 4 })
  cut(flight)
  flight.resetObjective()
  cut(flight)
  const { state, pilot, progress } = flight
  const rival = state.pilots[-progress.target - 2]
  hold(flight, 0.25, { rot: heading(flight, 10) })
  hold(flight, 0.75, { fire: 2 })
  assert.ok(rival.vel.x > 0)
  const hull = rival.hull
  flight.resetObjective()
  assert.equal(pilot.target, progress.target)
  assert.equal(rival.vel.x, 0)
  assert.equal(rival.hull, hull)
  const position = { ...rival.pos }
  hold(flight, 0.5, { fire: 2 })
  assert.deepEqual(rival.pos, position)
  assert.ok(rival.hull < hull)
  hold(flight, 4, { fire: 2 })
  assert.equal(progress.stage, 'return')
})

test('the split moves, waits for input and accepts the other chip after a partial cut', () => {
  const flight = new TutorialFlight({ name: 'Ash', ship: 4 })
  const { state, pilot, progress } = flight
  const family = state.rocks.filter(rock => rock.parent === 0)
  for (let tick = 0; tick < 180 && !state.teamCash[1]; tick++) {
    flight.advance(1 / 60, { ...idleInput(pilot), fire: 1 }, false)
  }
  assert.equal(progress.target, -1)
  const gap = () => distanceSq(family[0].pos, family[1].pos)
  const start = gap()
  hold(flight, 1)
  assert.ok(gap() > start)
  hold(flight, 50)
  assert.equal(progress.stage, 'chip')
  assert.equal(pilot.target, -1)
  assert.ok(family.every(chip => !chip.respawn))
  const first = state.rocks[progress.target]
  const other = family.find(chip => chip !== first)!
  const angle = Math.atan2(pilot.pos.x - other.pos.x, pilot.pos.z - other.pos.z)
  hold(flight, 0.25, { rot: { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) } })
  assert.equal(pilot.target, other.id)
  hold(flight, 0.25, { fire: 1 })
  assert.ok(other.hp < other.maxHp)
  const hp = other.hp
  hold(flight, 1, { rot: heading(flight, 0) })
  assert.equal(pilot.target, -1)
  flight.resetObjective()
  assert.equal(pilot.target, other.id)
  assert.equal(other.hp, hp)
  assert.equal(cut(flight)[0].target, other.id)
  assert.equal(progress.stage, 'duel')
  assert.equal(state.teamCash[1], 260_000)
  assert.equal(first.hp, first.maxHp)
})

test('pause, stray pulses and a normal match deadline cannot end the lesson or advance a task', () => {
  const profile = { name: 'Nova', ship: 4, upgrades: { hull: 1, cutter: 2, pulse: 3, engine: 1 } }
  const lesson = new TutorialFlight(profile)
  const replay = new TutorialFlight(profile)
  const { state, pilot, progress } = lesson
  assert.notEqual(replay.state.seed, state.seed)
  assert.deepEqual(pilot.upgrades, profile.upgrades)
  assert.deepEqual(replay.progress, progress)
  const before = structuredClone({ state, progress })
  lesson.advance(0.25, { ...idleInput(pilot), fire: 1, boost: true }, true)
  assert.deepEqual({ state, progress }, before)
  state.time = MATCH_TIME - 0.1
  const pulses = hold(lesson, 8, { fire: 2 })
  assert.ok(pulses.some(e => e.kind === 'pulse' && e.target === progress.target))
  assert.equal(state.rocks[progress.target].hp, state.rocks[progress.target].maxHp)
  assert.ok(state.time > MATCH_TIME && state.left > 0)
  assert.equal(progress.stage, 'mine')
  assert.deepEqual(state.teamCash, [0, 0])
  assert.equal(state.pilots.filter(p => !p.respawn).length, 1)
  cut(lesson)
  assert.deepEqual(state.teamCash, [0, 200_000])
  assert.deepEqual(replay.state.teamCash, [0, 0])
})

test('automatic and manual recovery keep damage, practice cash and distance already flown', () => {
  const flight = new TutorialFlight({ name: 'Vesper', ship: 0 })
  const { state, pilot, progress } = flight
  hold(flight, 0.5, { fire: 1 })
  const rock = state.rocks[progress.target]
  const hp = rock.hp
  assert.ok(hp > 0 && hp < rock.maxHp)
  hold(flight, 1.5, { rot: { x: 0, y: 1, z: 0, w: 0 } })
  assert.equal(pilot.target, -1)
  hold(flight, 6)
  assert.equal(pilot.target, rock.id)
  assert.equal(rock.hp, hp)
  const recovered = flight.revision
  hold(flight, 11, { forward: -1 })
  assert.ok(flight.revision > recovered)
  assert.equal(pilot.target, rock.id)
  cut(flight)
  flight.resetObjective()
  assert.equal(pilot.target, progress.target)
  cut(flight)
  assert.equal(progress.stage, 'duel')
  flight.resetObjective()
  assert.equal(pilot.target, progress.target)
  const rival = state.pilots[-progress.target - 2]
  hold(flight, 0.75, { fire: 2 })
  const hull = rival.hull
  assert.ok(hull > 0 && hull < FLEET[rival.ship].hull)
  flight.resetObjective()
  assert.equal(rival.hull, hull)
  // The actual cutter can also destroy ships. Accept the kill in practice.
  hold(flight, 8, { fire: 1 })
  assert.equal(progress.stage, 'return')
  assert.equal(state.teamCash[0], 300_000)
  hold(flight, 4, { forward: 1 })
  assert.ok(pilot.pos.x > returnPosition(pilot.id).x + 20)
  const distance = progress.distance
  flight.resetObjective()
  assert.equal(progress.distance, distance)
  assert.ok(distance > RANGE)
  for (let tick = 0; tick < 20 * 60 && progress.distance > RANGE; tick++) {
    assert.equal(progress.stage, 'return')
    assert.equal(pilot.target, -1)
    flight.advance(1 / 60, { ...idleInput(pilot), forward: 1 }, false)
  }
  assert.ok(progress.distance <= RANGE)
  assert.equal(progress.stage, 'hot')
  assert.equal(pilot.target, progress.target)
  hold(flight, 1, { forward: -1 })
  assert.ok(progress.distance > RANGE)
  assert.equal(pilot.target, -1)
  assert.equal(progress.stage, 'hot')
  flight.resetObjective()
  assert.equal(pilot.target, progress.target)
  hold(flight, 5, { fire: 1 })
  assert.ok(flight.done)
  assert.deepEqual(state.teamCash, [900_000, 0])
})
