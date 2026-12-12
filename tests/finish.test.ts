import assert from 'node:assert/strict'
import test from 'node:test'
import { CASH_LIMIT, MATCH_TIME, VICTORY_REWARD } from '../src/fleet'
import { eventPacket, readEvents, readWorld, snapshot, worldPacket } from '../src/net/protocol'
import { Timeline } from '../src/net/timeline'
import { Session } from '../src/session'
import { idleInput, Simulation } from '../src/sim'
import type { GameEvent } from '../src/types'
import { finishingAction } from '../src/ui/finish'

test('a guest and the local results identify the last blue cut without adding the win bonus', async () => {
  const round = await Session.open('solo', { ship: 0, name: 'Lyra' }, '', assert.fail, new AbortController().signal)
  const { state, pilot, localId } = round
  for (const p of state.pilots) if (p.bot) p.respawn = 5
  const rock = state.rocks[0]
  rock.pos = { x: 0, y: 330, z: 0 }
  rock.rare = true
  pilot.pos = { ...rock.pos, z: 120 }
  state.teamCash[0] = CASH_LIMIT - 400_000
  const guest = new Timeline(readWorld(JSON.parse(worldPacket(state, localId))), localId)
  const acks = new Uint16Array(state.pilots.length)
  const previous = snapshot(state, acks)
  guest.receive(previous)
  const events = round.advance(2, { ...idleInput(pilot), fire: 1 }, false)
  assert.equal(state.teamCash[0], CASH_LIMIT + 200_000)
  assert.equal(pilot.earned, 600_000 + VICTORY_REWARD)
  const expected = { kind: 'mine', pilot, cash: 600_000, hot: false, rare: true }
  assert.deepEqual(finishingAction(state, events.at(-1)), expected)

  const pending: GameEvent[] = []
  readEvents(eventPacket(events, state.seed), guest.state, pending)
  const last = pending.at(-1)!
  assert.equal(finishingAction(guest.state, last), undefined)
  guest.receive(snapshot(state, acks))
  guest.receive(previous)
  assert.equal(guest.state.pilots[localId].name, pilot.name)
  assert.deepEqual(finishingAction(guest.state, last), { ...expected, pilot: guest.state.pilots[localId] })
  assert.equal(finishingAction(guest.state), undefined)
  assert.equal(finishingAction(guest.state, { ...last, actor: -1 }), undefined)
  assert.equal(finishingAction(guest.state, { ...last, time: last.time - 1 / 60 }), undefined)
  assert.equal(finishingAction(guest.state, { ...last, kind: 'hit' }), undefined)
  round.close()
})

test('a final bounty uses the paid receipt after the streak resets and skips a below-goal timeout', () => {
  const dt = 1 / 60
  for (const reachesGoal of [true, false]) {
    const sim = new Simulation(43)
    const { state } = sim
    const pilot = state.pilots[sim.join({ name: 'Draco', ship: 4 })]
    const victim = state.pilots[sim.join({ name: 'Tess', ship: 0 })]
    for (const p of state.pilots) if (p.bot) p.respawn = 5
    pilot.pos = { x: 1000, y: 0, z: -100 }
    victim.pos = { x: 1000, y: 0, z: 0 }
    victim.safe = victim.shield = 0
    victim.hull = 1
    victim.lifeMined = 3
    state.time = MATCH_TIME - dt
    state.left = dt
    if (reachesGoal) state.teamCash[1] = CASH_LIMIT - 30_000
    sim.input(pilot.id, { ...idleInput(pilot), fire: 2 })
    const last = sim.step(dt).at(-1)!
    assert.equal(state.left, 0)
    assert.equal(last.kind, 'kill')
    assert.equal(last.cash, 40_000)
    assert.equal(victim.lifeMined, 0)
    assert.equal(pilot.earned, 40_000 + VICTORY_REWARD)
    assert.equal(state.teamCash[1], reachesGoal ? CASH_LIMIT + 10_000 : 40_000)
    assert.deepEqual(finishingAction(state, last), reachesGoal ? { kind: 'bounty', pilot, cash: 40_000 } : undefined)
    assert.equal(finishingAction(state, { ...last, cash: 0 }), undefined)
    assert.equal(finishingAction(state, { ...last, target: -pilot.id - 2 }), undefined)
  }
})
