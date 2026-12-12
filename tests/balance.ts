// node --import tsx tests/balance.ts 100 0 > ai-results.json
// node --import tsx tests/balance.ts 200 0 --sample > confirmation.json
// Complete host rounds with 40 AI pilots. Progress goes to standard error.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CASH_LIMIT, MATCH_TIME, TEAM_SIZE, TEAMS } from '../src/fleet'
import { Simulation } from '../src/sim'
import { hz, Ledger, measures, rates, round, total } from './tactics-ledger'

const count = Number(process.argv[2] ?? 100)
const first = Number(process.argv[3] ?? 0)
const mode = process.argv[4]
assert.ok(process.argv.length <= 5 && (!mode || mode === '--sample'), 'Expected count, first and optional --sample')
assert.ok(Number.isSafeInteger(count) && count > 0, 'Enter a positive round count')
assert.ok(Number.isSafeInteger(first) && first >= 0 && first + count <= 2 ** 32, 'Enter a valid seed range')

// In sample mode, first is an index into the published draw. A bad index
// must never fall back to a small consecutive map number.
const sample: { sampleSeed: string, seeds: number[] } | undefined = mode === '--sample'
  ? JSON.parse(readFileSync(new URL('../evidence/tests/ore-sample.json', import.meta.url), 'utf8'))
  : undefined
if (mode === '--sample') {
  assert.ok(sample && Array.isArray(sample.seeds) && typeof sample.sampleSeed === 'string')
  assert.ok(first + count <= sample.seeds.length, 'Requested rounds exceed the sample')
  assert.equal(new Set(sample.seeds).size, sample.seeds.length)
  assert.ok(sample.seeds.every(n => Number.isInteger(n) && n > 0 && n < 2 ** 32))
}

function play(seed: number) {
  const sim = new Simulation(seed)
  const { state } = sim
  const ledger = new Ledger(state)
  for (let tick = 0; tick <= MATCH_TIME * hz && state.left; tick++) {
    ledger.record(sim.step(1 / hz))
  }
  assert.equal(state.left, 0)
  const { teams, players, seconds, leadChanges, minReturnM, maxReturnM } = ledger.capture()
  assert.equal(players.length, 0)
  assert.ok(minReturnM !== null && maxReturnM !== null)
  return { seed, seconds, leadChanges, minReturnM, maxReturnM, teams }
}

// A decisive round is one observation. Kills and rocks in a round are correlated.
function wilson95(wins: number, games: number) {
  if (!games) return null
  const z = 1.96
  const p = wins / games
  const scale = 1 + z ** 2 / games
  const center = (p + z ** 2 / (2 * games)) / scale
  const half = z * Math.sqrt((p * (1 - p) + z ** 2 / (4 * games)) / games) / scale
  return [round(center - half), round(center + half)]
}

const setup = {
  ...measures, botsPerTeam: TEAM_SIZE,
  command: `node --import tsx tests/balance.ts ${count} ${first}${sample ? ' --sample' : ''}`,
  sampleSeed: sample?.sampleSeed,
}
console.log(`{\n  "setup": ${JSON.stringify(setup)},\n  "rounds": [`)
const rounds: ReturnType<typeof play>[] = []
for (let i = 0; i < count; i++) {
  const match = play(sample ? sample.seeds[first + i] : first + i)
  rounds.push(match)
  console.log(`    ${JSON.stringify(match)}${i + 1 === count ? '' : ','}`)
  console.error(`Round ${i + 1}/${count}, seed ${match.seed}, ${match.teams.map(t => t.cash).join('–')}, ${match.seconds} s`)
}
const margins = rounds.map(r => r.teams[0].cash - r.teams[1].cash)
const wins = [margins.filter(n => n > 0).length, margins.filter(n => n < 0).length]
const meanMargin = margins.reduce((a, b) => a + b) / count
const squaredError = margins.reduce((sum, n) => sum + (n - meanMargin) ** 2, 0)
const seconds = rounds.map(r => r.seconds)
const totalSeconds = seconds.reduce((a, b) => a + b)
const teams = TEAMS.map((_, team) => total(rounds.map(r => r.teams[team])))
const summary = {
  count, wins, draws: count - wins[0] - wins[1],
  cashFinishes: rounds.filter(r => r.teams.some(t => t.cash >= CASH_LIMIT)).length,
  helionDecisiveWinRateWilson95: wilson95(wins[0], wins[0] + wins[1]),
  meanHelionMargin: round(meanMargin),
  marginStandardError: count > 1 ? round(Math.sqrt(squaredError / (count * (count - 1)))) : null,
  scope: sample
    ? 'The interval estimates variation across the published random map sample. Human play can differ.'
    : 'Intervals estimate variation across AI rounds on consecutive seeds. Human play can differ.',
  matchHours: round(totalSeconds / 3600),
  pilotHours: round(totalSeconds * TEAM_SIZE * TEAMS.length / 3600),
  meanSeconds: round(totalSeconds / count), minSeconds: Math.min(...seconds), maxSeconds: Math.max(...seconds),
  meanLeadChanges: round(rounds.reduce((sum, r) => sum + r.leadChanges, 0) / count),
  minReturnM: Math.min(...rounds.map(r => r.minReturnM)), maxReturnM: Math.max(...rounds.map(r => r.maxReturnM)),
  teams, rates: teams.map(sum => rates(sum, totalSeconds)),
}
console.log(`  ],\n  "summary": ${JSON.stringify(summary, null, 2)}\n}`)
