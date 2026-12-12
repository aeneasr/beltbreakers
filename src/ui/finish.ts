import { CASH_LIMIT } from '../fleet'
import type { GameEvent, MatchState, Team } from '../types'

/** The host stops firing as soon as one action settles the race. Only
 * the last event of that step can identify the pilot and their payout. */
export function finishingAction(state: MatchState, event?: GameEvent) {
  if (state.left !== 0 || !event || event.time !== state.time) return
  const [helion, umbra] = state.teamCash
  if (helion === umbra || Math.max(helion, umbra) < CASH_LIMIT) return
  const team: Team = helion > umbra ? 0 : 1
  const pilot = state.pilots[event.actor]
  const { cash, target } = event
  if (!pilot?.name || pilot.id !== event.actor) return
  if (cash === undefined || cash <= 0 || !Number.isSafeInteger(cash)) return

  if (event.kind === 'mine') {
    const { hot, rare } = event
    if (!state.rocks[target] || hot === undefined || rare === undefined) return
    // A cut pays helpers on both sides. Only the winning team is known
    // when the other side made the last cut.
    if (pilot.team !== team) return { kind: 'assist', team } as const
    return { kind: 'mine', pilot, cash, hot, rare } as const
  }
  if (event.kind === 'kill' && pilot.team === team) {
    const victim = state.pilots[-target - 2]
    if (victim && victim.team !== team) return { kind: 'bounty', pilot, cash } as const
  }
}
