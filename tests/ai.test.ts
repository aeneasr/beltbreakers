import assert from 'node:assert/strict'
import test from 'node:test'
import { TEAM_SIZE } from '../src/fleet'
import { idleInput, Simulation } from '../src/sim'
import { ZONE_RADIUS } from '../src/sim/field'
import type { GameEvent, Vec3 } from '../src/types'

// Keep the full roster so the usual mining and escort duties still apply.
// Only the selected pilot and contacts fly in the test area.
function encounter(slot: number) {
  const sim = new Simulation(876)
  sim.state.time = 10
  for (const p of sim.state.pilots) p.respawn = Infinity
  for (const rock of sim.state.rocks) rock.respawn = Infinity
  const bot = sim.state.pilots[slot]
  bot.pos = { x: 0, y: 0, z: 0 }
  bot.respawn = bot.safe = 0
  bot.target = -1
  return { sim, bot }
}

function contact(sim: Simulation, ship: number, pos: Vec3) {
  const p = sim.state.pilots[sim.join({ name: 'Pilot', ship })]
  p.pos = pos
  p.respawn = p.safe = 0
  p.target = -1
  return p
}

function nextAction(sim: Simulation, actor: number, kind: GameEvent['kind']) {
  for (let tick = 0; tick < 240; tick++) {
    const event = sim.step(1 / 60).find(e => e.actor === actor && e.kind === kind)
    if (event) return event
  }
  assert.fail(`Pilot ${actor} did not ${kind} in four seconds`)
}

test('both lead pilots have time to aim at the pieces of the opening rocks', () => {
  const sim = new Simulation(876)
  const leads = [0, 4].map(ship => sim.state.pilots[sim.join({ name: 'Pilot', ship })])
  for (const p of leads) sim.input(p.id, { ...idleInput(p), fire: 1 })
  for (let tick = 0; tick < 8 * 60; tick++) {
    for (const event of sim.step(1 / 60)) {
      const p = sim.state.pilots[event.actor]
      if (event.kind === 'mine' && leads.includes(p)) sim.input(p.id, idleInput(p))
    }
  }
  for (const p of leads) {
    assert.equal(p.mined, 1)
    const pieces = sim.state.rocks.filter(r => r.parent === p.team)
    assert.ok(pieces.length >= 2)
    assert.ok(pieces.every(r => !r.respawn && r.hp === r.maxHp))
  }
})

test('a miner follows both pieces of a fresh split before changing rocks', () => {
  const { sim, bot } = encounter(2)
  const parent = sim.state.rocks[0]
  parent.respawn = 0
  parent.pos = { x: 0, y: 0, z: -75 }
  const other = sim.state.rocks[4]
  other.respawn = 0
  other.rare = false
  other.pos = { x: 65, y: 0, z: -40 }
  const order = Array.from({ length: 4 }, () => nextAction(sim, bot.id, 'mine').target)
  assert.equal(order[0], parent.id)
  assert.equal(sim.state.rocks[order[1]].parent, parent.id)
  assert.equal(sim.state.rocks[order[2]].parent, parent.id)
  assert.notEqual(order[1], order[2])
  assert.equal(order[3], other.id)
})

test('miners divert for visible blue ore or the hot zone and leave active allied cuts alone', () => {
  function firstCut(slot: number, choice: 'equal' | 'blue' | 'hot' | 'claimed blue') {
    const { sim, bot } = encounter(slot)
    const x = choice === 'hot' ? -ZONE_RADIUS : 0
    bot.pos.x = x
    const [near, far] = sim.state.rocks.slice(4, 6)
    near.respawn = far.respawn = 0
    near.rare = false
    far.rare = choice === 'blue' || choice === 'claimed blue'
    near.pos = { x: x - 23, y: 0, z: -54 }
    far.pos = { x: x + 32, y: 0, z: -61 }
    if (choice === 'claimed blue') {
      const ally = contact(sim, bot.team * 4, { x: far.pos.x, y: 0, z: bot.team ? -136 : 21 })
      sim.input(ally.id, { ...idleInput(ally), fire: 1 })
      bot.respawn = 1
      sim.step(1 / 60)
      assert.equal(ally.target, far.id)
      bot.respawn = 0
    }
    return nextAction(sim, bot.id, 'mine').target
  }
  for (const miner of [2, TEAM_SIZE + 2]) {
    assert.equal(firstCut(miner, 'equal'), 4)
    assert.equal(firstCut(miner, 'blue'), 5)
    assert.equal(firstCut(miner, 'hot'), 5)
    assert.equal(firstCut(miner, 'claimed blue'), 4)
  }
})

test('a higher bounty can draw an interceptor away from a closer rival within sight', () => {
  function firstShot(lifeMined: number, distance: number, covered = false) {
    const { sim, bot } = encounter(1)
    const near = contact(sim, 4, { x: -35, y: 0, z: -90 })
    const far = contact(sim, 4, { x: 35, y: 0, z: -distance })
    far.lifeMined = lifeMined
    if (covered) {
      const cover = sim.state.rocks[4]
      cover.pos = { x: 17.5, y: 0, z: -distance / 2 }
      cover.respawn = 0
    }
    const shot = nextAction(sim, bot.id, 'pulse')
    assert.ok(shot.target === -(near.id + 2) || shot.target === -(far.id + 2))
    return shot.target === -(far.id + 2)
  }
  assert.equal(firstShot(1, 127), false)
  assert.equal(firstShot(4, 127), true)
  assert.equal(firstShot(4, 185), false)
  assert.equal(firstShot(4, 127, true), false)
})
