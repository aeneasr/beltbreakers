import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CASH_LIMIT, effectiveStats, MATCH_TIME, TEAM_SIZE } from '../src/fleet'
import { sameLoadout, Session } from '../src/session'
import { idleInput } from '../src/sim'

const local = (ship: number) => Session.open(
  'solo', { ship, name: 'Test' }, '', assert.fail, new AbortController().signal,
)

test('solo flight advances at 60 Hz and interpolates drawing without writing back', async () => {
  const match = await local(0)
  const input = idleInput(match.pilot)
  input.forward = 1
  const origin = match.pilot.pos.z
  match.advance(1 / 120, input, false)
  assert.equal(match.state.time, 0)
  match.advance(1 / 60, input, false)
  assert.equal(match.state.time, 1 / 60)
  const simulated = match.pilot.pos.z
  const displayed = match.view().pilots[match.localId].pos.z
  assert.ok(simulated < displayed && displayed < origin)
  assert.equal(match.pilot.pos.z, simulated)

  assert.deepEqual(match.advance(1, input, true), [])
  assert.equal(match.state.time, 1 / 60)
  assert.equal(match.view().pilots[match.localId].pos.z, displayed)
  match.advance(1 / 120, input, false)
  assert.equal(match.state.time, 2 / 60)
  match.close()
})

test('one shot event crosses a multi-step frame and pause cannot replay it', async () => {
  const match = await local(4)
  const input = idleInput(match.pilot)
  input.fire = 2
  const events = match.advance(0.1, input, false)
  const pulses = events.filter(e => e.actor === match.localId && e.kind === 'pulse')
  assert.equal(pulses.length, 1)
  assert.deepEqual(match.advance(0, input, false), [])
  assert.deepEqual(match.advance(1, input, true), [])
  match.close()
})

test('a bounty reaches the displayed balance on the same step as the kill', async () => {
  const match = await local(0)
  const victim = match.state.pilots[TEAM_SIZE]
  victim.pos = { ...match.pilot.pos, z: match.pilot.pos.z - 50 }
  victim.safe = victim.shield = 0
  victim.hull = 1
  victim.lifeMined = 4
  const input = idleInput(match.pilot)
  input.fire = 2
  const events = match.advance(1.5 / 60, input, false)
  assert.equal(events.find(e => e.kind === 'kill')?.cash, 50_000)
  const view = match.view()
  assert.equal(view.pilots[match.localId].earned, 50_000)
  assert.equal(view.pilots[victim.id].lifeMined, 0)
  assert.deepEqual(view.teamCash, [50_000, 0])
  assert.deepEqual(match.advance(0.5 / 60, null, true), [])
  assert.equal(match.view().pilots[match.localId].earned, 50_000)
  match.close()
})

test('a rare hot cut can cross the goal in one frame without adding the win bonus to the team', async () => {
  const match = await local(0)
  // Leave the opening seam to the player and force the largest possible payout.
  for (const p of match.state.pilots) if (p.bot) p.respawn = 5
  match.state.rocks[0].rare = true
  match.state.teamCash.fill(CASH_LIMIT - 5_000)
  const input = idleInput(match.pilot)
  input.fire = 1
  match.advance(1, input, false)
  assert.equal(match.view().pilots[match.localId].earned, 0)
  const events = match.advance(1, input, false)
  const mines = events.filter(e => e.kind === 'mine')
  assert.equal(mines.length, 1)
  assert.equal(mines[0].cash, 1_200_000)
  assert.equal(mines[0].hot, true)
  const result = match.view()
  assert.equal(result.left, 0)
  assert.deepEqual(result.teamCash, [101_195_000, 99_995_000])
  const pilot = result.pilots[match.localId]
  assert.equal(pilot.earned, 2_200_000)
  assert.deepEqual(match.advance(1, input, false), [])
  assert.equal(match.view().pilots[match.localId].earned, 2_200_000)
  match.rematch()
  assert.equal(match.view().pilots[match.localId].earned, 0)
  assert.equal(pilot.earned, 2_200_000)
  match.close()
})

test('a relaunch jumps directly to the new pose, then resumes smooth flight', async () => {
  const match = await local(0)
  const origin = match.pilot.pos.z
  match.advance(1 / 60, idleInput(match.pilot), false)
  match.view()
  match.pilot.deaths++
  match.pilot.respawn = 1 / 60
  match.advance(1 / 60, null, false)
  const launch = match.view().pilots[match.localId]
  assert.equal(launch.respawn, 0)
  assert.ok(Math.abs(launch.pos.z - origin) > 500)
  assert.deepEqual(launch.pos, match.pilot.pos)
  assert.deepEqual(launch.rot, match.pilot.rot)
  const z = launch.pos.z
  const input = idleInput(match.pilot)
  input.forward = 1
  match.advance(1 / 40, input, false)
  const displayed = match.view().pilots[match.localId].pos.z
  assert.ok(match.pilot.pos.z < displayed && displayed < z)
  match.close()
})

test('a rematch resets cash, input, view and timers and keeps the selected pilot', async () => {
  const match = await local(4)
  assert.equal(match.localId, TEAM_SIZE)
  const input = idleInput(match.pilot)
  input.fire = 1
  input.forward = 1
  match.advance(0.25, input, false)
  assert.equal(match.pilot.fire, 1)
  const state = match.state
  state.time = MATCH_TIME - 1 / 60
  state.left = 1 / 60
  match.advance(1 / 60, input, false)
  match.rematch()
  assert.notStrictEqual(state, match.state)
  assert.equal(match.state.left, MATCH_TIME)
  assert.deepEqual(match.state.teamCash, [0, 0])
  assert.equal(match.pilot.name, 'Test')
  assert.equal(match.pilot.ship, 4)
  assert.equal(match.pilot.fire, 0)
  assert.equal(match.view().pilots[match.localId].pos.z, match.pilot.pos.z)
  match.close()
})

test('solo pilots can refit between rounds without changing the completed scoreboard', async () => {
  const match = await local(0)
  const profile = { name: 'Test', ship: 4, upgrades: { hull: 1, cutter: 2, engine: 0, pulse: 0 } }
  assert.equal(match.refit(profile), false)
  assert.equal(match.nextShip, 0)
  match.rematch()
  assert.equal(match.pilot.ship, 0)
  match.state.time = MATCH_TIME - 1 / 60
  match.state.left = 1 / 60
  match.advance(1 / 60, idleInput(match.pilot), false)
  const result = match.pilot
  match.refit(profile)
  match.rematch()
  assert.equal(result.ship, 0)
  assert.equal(match.pilot.ship, 4)
  assert.equal(match.pilot.team, 1)
  assert.equal(match.pilot.upgrades?.cutter, 2)
  assert.ok(match.pilot.hull > result.hull)
  match.close()
})

test('a same-team refit waits for a real loss, preserves earnings and never shortens the return', async () => {
  const match = await local(0)
  const { pilot, state } = match
  for (const p of state.pilots) if (p.bot) p.respawn = 10
  state.rocks[0].hp = 1
  match.advance(1 / 60, { ...idleInput(pilot), fire: 1 }, false)
  assert.equal(pilot.earned, 400_000)
  pilot.hull = 1
  pilot.shield = pilot.safe = 0
  const before = structuredClone(pilot)
  const next = { name: 'Test', ship: 2, upgrades: { hull: 1, engine: 0, pulse: 0, cutter: 0 } }
  assert.ok(match.refit(next))
  assert.equal(match.refit({ name: 'Test', ship: 7 }), false)
  assert.equal(match.nextShip, 2)
  assert.deepEqual(match.advance(1, null, true), [])
  assert.equal(state.time, 1 / 60)
  assert.deepEqual(pilot, before)

  // Use a real collision and countdown. The Hangar cannot trigger a return.
  const rock = state.rocks[2]
  rock.pos = { ...pilot.pos, z: pilot.pos.z - rock.radius }
  pilot.vel.z = -80
  const loss = match.advance(1 / 60, null, false)
  assert.ok(loss.some(e => e.kind === 'kill' && e.actor === pilot.id))
  assert.equal(pilot.respawn, 2)
  assert.equal(pilot.ship, 0)
  next.upgrades.cutter = 1
  assert.equal(match.nextProfile.upgrades?.cutter, 0)
  assert.ok(match.refit(next))
  match.advance(1, null, true)
  assert.equal(pilot.respawn, 2)
  match.advance(1.9, null, false)
  assert.equal(pilot.ship, 0)
  assert.ok(pilot.respawn > 0)
  const launch = match.advance(0.15, null, false)
  assert.equal(launch.filter(e => e.kind === 'spawn' && e.actor === pilot.id).length, 1)
  const flown = match.view().pilots[match.localId]
  assert.ok(sameLoadout(flown, next))
  assert.equal(flown.hull, effectiveStats(next).hull)
  assert.equal(flown.earned, 400_000)
  assert.equal(flown.deaths, 1)
  assert.deepEqual(state.teamCash, [400_000, 0])
  match.close()
})

test('a surviving pilot takes a queued upgrade into a rematch and a newer choice supersedes a late save', async () => {
  const match = await local(0)
  const { state, pilot } = match
  const upgrade = { name: 'Test', ship: 0, upgrades: { hull: 0, engine: 0, pulse: 0, cutter: 2 } }
  assert.ok(match.refit(upgrade))
  assert.ok(!sameLoadout(pilot, match.nextProfile))
  state.rocks[0].hp = 1
  state.teamCash[0] = CASH_LIMIT - 100_000
  match.advance(1 / 60, { ...idleInput(pilot), fire: 1 }, false)
  assert.equal(state.left, 0)
  assert.equal(pilot.earned, 1_400_000)
  assert.equal(state.teamCash[0], CASH_LIMIT + 300_000)
  match.rematch()
  assert.ok(sameLoadout(match.pilot, upgrade))
  assert.equal(match.pilot.earned, 0)
  assert.equal(pilot.earned, 1_400_000)
  // A purchase started before the quick rematch finishes after launch.
  assert.ok(match.refit({ name: 'Test', ship: 2 }, state.seed))
  assert.equal(match.nextShip, 2)
  assert.equal(match.pilot.ship, 0)
  assert.ok(match.refit({ name: 'Test', ship: 1 }))
  assert.equal(match.refit({ name: 'Test', ship: 3 }, state.seed), false)
  assert.equal(match.nextShip, 1)
  assert.equal(match.pilot.ship, 0)
  match.close()
})
