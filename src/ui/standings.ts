import { victoryReward } from '../fleet'
import type { MatchState, Team } from '../types'

/** Rank the whole team on match earnings. The victory payment goes to
 * the wallet after the race and must not move pilots ahead of their AI. */
export function teamStandings(state: MatchState, team: Team) {
  const rows = state.pilots.filter(pilot => pilot.team === team).map(pilot => {
    const bonus = victoryReward(state, pilot)
    return { pilot, rank: 0, cash: pilot.earned - bonus, bonus }
  })
  rows.sort((a, b) => b.cash - a.cash || b.pilot.mined - a.pilot.mined
    || b.pilot.kills - a.pilot.kills || a.pilot.deaths - b.pilot.deaths || a.pilot.id - b.pilot.id)
  rows.forEach((row, i) => { row.rank = i + 1 })
  return rows
}
