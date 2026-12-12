import { compactCash } from '../economy'
import { TEAMS } from '../fleet'
import type { MatchState, Team } from '../types'
import { teamIcon } from './icons'
import './race.css'

export function clock(seconds: number) {
  const count = Math.max(0, Math.ceil(seconds))
  return String(Math.floor(count / 60)).padStart(2, '0') + ':' + String(count % 60).padStart(2, '0')
}

function side(team: Team) {
  return `<span>${teamIcon(team)}<i>${TEAMS[team]}</i><b></b></span>`
}

/** One peer match display follows the pilot through the flight menu and Hangar. */
export class LiveRace {
  readonly element = document.createElement('section')
  private readonly time: HTMLTimeElement
  private readonly totals: NodeListOf<HTMLElement>
  private readonly cash = [-1, -1]
  private seconds = -1

  constructor() {
    this.element.className = 'live-race'
    this.element.ariaLabel = 'Team totals and time remaining'
    this.element.innerHTML = `${side(0)}<time role="timer" aria-label="Time remaining"></time>${side(1)}`
    this.time = this.element.querySelector('time')!
    this.totals = this.element.querySelectorAll('b')
  }

  update({ left, teamCash }: Pick<MatchState, 'left' | 'teamCash'>) {
    // Both the host and guest can update their totals in place.
    for (let i = 0; i < teamCash.length; i++) {
      if (this.cash[i] === teamCash[i]) continue
      this.cash[i] = teamCash[i]
      this.totals[i].textContent = compactCash(teamCash[i])
    }
    const seconds = Math.max(0, Math.ceil(left))
    if (seconds === this.seconds) return
    this.seconds = seconds
    this.time.dateTime = `PT${seconds}S`
    this.time.textContent = clock(seconds)
  }
}
