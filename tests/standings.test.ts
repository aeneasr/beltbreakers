import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MATCH_TIME, TEAM_SIZE, VICTORY_REWARD } from '../src/fleet'
import { Simulation } from '../src/sim'
import { teamStandings } from '../src/ui/standings'

test('the victory payment leaves the final order and race contributions unchanged', () => {
  const sim = new Simulation(7)
  const { state } = sim
  const pilot = state.pilots[sim.join({ name: 'Solis', ship: 0 })]
  for (const p of state.pilots) if (p !== pilot) p.respawn = 60
  const input = { rot: pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false }
  sim.input(pilot.id, { ...input, fire: 1 })
  for (let i = 0; i < 180 && !pilot.mined; i++) sim.step(1 / 60)
  sim.input(pilot.id, { ...input, fire: 0 })
  const cash = pilot.earned
  assert.ok(cash > 0)
  // A teammate leads by less than the payment the human pilot will receive.
  const leader = state.pilots.find(p => p.team === pilot.team && p.bot)!
  leader.earned = cash + 25_000
  state.teamCash[pilot.team] += leader.earned
  const before = teamStandings(state, pilot.team)
  assert.equal(before[0].pilot, leader)
  assert.equal(before[1].pilot, pilot)
  assert.equal(before[1].bonus, 0)
  state.left = 1 / 60
  state.time = MATCH_TIME - state.left
  sim.step(state.left)
  assert.equal(pilot.earned, cash + VICTORY_REWARD)
  const after = teamStandings(state, pilot.team)
  assert.equal(after[0].pilot, leader)
  assert.equal(after[0].bonus, 0)
  assert.deepEqual(after.filter(row => !row.pilot.bot), [{ pilot, rank: 2, cash, bonus: VICTORY_REWARD }])
})

test('equal earnings favor more cuts, more kills, fewer losses and then lower pilot ID', () => {
  const { state } = new Simulation(1)
  const [a, b, c, d, e] = state.pilots.filter(p => p.team === 1)
  for (const p of [a, b, c, d, e]) p.earned = 400_000
  e.mined = 3
  d.kills = 2
  c.deaths = 1
  const rows = teamStandings({ ...state, pilots: state.pilots.slice().reverse() }, 1)
  assert.equal(rows.length, TEAM_SIZE)
  assert.deepEqual(rows.slice(0, 5).map(row => row.pilot.id), [e.id, d.id, a.id, b.id, c.id])
})
