// Run each suite from the repository root. Set the first seed and layout count
// after the suite name. Compare standard output with the matching evidence file.
//   node --import tsx tests/tactics.ts tactics 0 8
//   node --import tsx tests/tactics.ts counterplay 0 8
//   node --import tsx tests/tactics.ts classes 0 8
//   node --import tsx tests/tactics.ts routes 0 8
import assert from 'node:assert/strict'
import { CASH_LIMIT, FLEET, TEAMS } from '../src/fleet'
import { play, type Policy } from './tactics-flight'
import { measures, rates, round, total } from './tactics-ledger'

const [suite, start = '0', count = '8'] = process.argv.slice(2)
assert.ok(['tactics', 'counterplay', 'classes', 'routes'].includes(suite), 'Select tactics, counterplay, classes or routes')
const first = Number(start)
const end = first + Number(count)
assert.ok(Number.isSafeInteger(first) && first >= 0 && end > first && Number.isSafeInteger(end) && end <= 2 ** 32)

type Choice = { lead: Policy, wing?: Policy, hunter?: 'intercept' | 'bounty', ship: number }
const choices: Choice[] = []
const full = suite === 'classes' || suite === 'routes'
const baseline: Policy = suite === 'counterplay' ? 'intercept' : suite === 'routes' ? 'blue' : 'hot'
const roles: Policy[] = ['chain', 'blue', 'hot', 'intercept', 'bounty', 'mixed']
if (suite === 'tactics') {
  for (const lead of ['local', 'small', 'sector', ...roles] as const) choices.push({ lead, ship: 0 })
} else if (suite === 'routes') {
  choices.push({ lead: 'sector', ship: 0 })
} else if (suite === 'counterplay') {
  for (const lead of ['hot', 'chain', 'blue', 'react'] as const) {
    for (const hunter of ['intercept', 'bounty'] as const) choices.push({ lead, hunter, ship: 0 })
  }
  for (const wing of ['hot', 'escort', 'screen', 'mixed'] as const) choices.push({ lead: 'hot', wing, ship: 0 })
} else {
  for (const lead of roles) for (let ship = 0; ship < 4; ship++) choices.push({ lead, ship })
}

function trial(seed: number, choice: Choice, side: number) {
  const { lead, wing, ship } = choice
  const tested: Policy[] = wing ? [lead, wing] : [lead]
  const opponent: Policy[] = wing ? ['hot', 'intercept'] : [choice.hunter ?? baseline]
  const field = side ? [opponent, tested] : [tested, opponent]
  const match = play(seed, field, side ? [0, ship] : [ship, 0], full)
  const { seconds, teams, players, leadChanges, minReturnM, maxReturnM } = match
  const slot = tested.length * side
  return {
    seed, side, seconds, leadChanges, minReturnM, maxReturnM, sector: match.sector,
    own: teams[side].cash, other: teams[1 - side].cash,
    pilot: players[slot], partner: wing ? players[slot + 1] : undefined,
    rival: players[opponent.length * (1 - side)],
  }
}

function report(choice: Choice, samples: ReturnType<typeof trial>[]) {
  const seconds = samples.reduce((sum, s) => sum + s.seconds, 0)
  const mean = (values: number[]) => round(values.reduce((sum, v) => sum + v, 0) / values.length)
  const pilots = total(samples.map(s => s.pilot))
  const partners = total(samples.flatMap(s => s.partner ? [s.partner] : []))
  const leaders = samples.filter(s => s.own > s.other).length
  return {
    lead: choice.lead, wing: choice.wing, hunter: choice.hunter, class: FLEET[choice.ship].role, assignments: samples.length,
    meanSeconds: mean(samples.map(s => s.seconds)), meanLeadChanges: mean(samples.map(s => s.leadChanges)),
    wins: full ? leaders : undefined, leadsAtFourMinutes: full ? undefined : leaders,
    ties: samples.filter(s => s.own === s.other).length,
    cashFinishes: full ? samples.filter(s => Math.max(s.own, s.other) >= CASH_LIMIT).length : undefined,
    meanMargin: mean(samples.map(s => s.own - s.other)),
    teamDollarsPerMinute: round(60 * samples.reduce((sum, s) => sum + s.own, 0) / seconds),
    opposingDollarsPerMinute: round(60 * samples.reduce((sum, s) => sum + s.other, 0) / seconds),
    leadTotals: pilots, leadRates: rates(pilots, seconds),
    wingRates: choice.wing ? rates(partners, seconds) : undefined,
    rivalRates: rates(total(samples.map(s => s.rival)), seconds),
    samples,
  }
}

const setup = {
  ...measures, command: `node --import tsx tests/tactics.ts ${suite} ${first} ${end - first}`,
  scope: full ? 'Complete matches.' : 'First four minutes only. A lead at this checkpoint is not a win.',
  participants: 'Scripts issue flight commands twice per second using exact positions and no network delay. Remaining pilots use game AI. Human performance can differ.',
  pairing: 'Swap the tested side and its opponent on each map. Each identical matchup runs once and reports both sides. Count maps for independent comparisons. Base equipment only.',
  opponent: suite === 'counterplay'
    ? 'A Vanguard targets active miners or seeks higher bounties. For pairs a hot-zone miner leads and a pilot targeting miners joins as wing.'
    : suite === 'routes' ? 'A Vanguard seeks blue ore across the whole field.' : 'A Vanguard follows hot rocks and never returns fire.',
  sector: suite === 'routes' || suite === 'tactics'
    ? 'Pick the large blue root nearest the return point at launch, or the nearest blue root if none are large. Use the same priorities as the roaming blue pilot but target only families within one hot zone radius of the initial root.'
    : undefined,
  samples: 'Side is 0 for Helion or 1 for Umbra. Own and other are team dollars. Pilot, partner and rival are the lead, its optional wing and opposing lead.',
  rates: 'Rates divide combined dollars by elapsed minutes. Both teams play the same duration in each paired round.',
}
console.log(`{\n  "setup": ${JSON.stringify(setup)},\n  "choices": [`)
let runs = 0
let seconds = 0
for (const [index, choice] of choices.entries()) {
  const samples = []
  const symmetric = choice.lead === baseline && !choice.wing && !choice.ship
  for (let seed = first; seed < end; seed++) {
    for (let side = 0; side < (symmetric ? 1 : 2); side++) {
      const row = trial(seed, choice, side)
      samples.push(row)
      if (symmetric) samples.push({ ...row, side: 1, own: row.other, other: row.own, pilot: row.rival, rival: row.pilot })
      seconds += row.seconds
      console.error(++runs, seed, TEAMS[side], FLEET[choice.ship].role, choice.lead, choice.wing ?? choice.hunter ?? '', row.own, row.other)
    }
  }
  console.log(`    ${JSON.stringify(report(choice, samples))}${index + 1 === choices.length ? '' : ','}`)
}
console.log(`  ],\n  "runs": ${runs},\n  "matchHours": ${round(seconds / 3600)}\n}`)
