import type { PerspectiveCamera } from 'three'
import { compactCash, formatCash } from '../economy'
import { ASSIST_REWARD, BELT_RADIUS, CASH_LIMIT, effectiveStats, FLEET, HOT_MULTIPLIER, isBig, RANGE, RARE_MULTIPLIER, TEAMS, TEAM_SIZE } from '../fleet'
import { ZONE_LEG, ZONE_TRANSIT, zoneLeg } from '../sim/field'
import { teach, tutorialStrip } from '../tutorial/strip'
import type { GameEvent, GameFrame, Pilot, Team } from '../types'
import { FlightScope, label } from './hud-scope'
import { icon, teamIcon } from './icons'
import { clock } from './race'
import { teamStandings } from './standings'
import './hud.css'

function symbol(path: string) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="${path}"/></svg>`
}

const shield = symbol('M12 2 21 5v6q0 7-9 11Q3 18 3 11V5Z M6 8l6 2 6-2')
const hull = symbol('m12 3 9 5-9 5-9-5Z M3 12l9 5 9-5M3 16l9 5 9-5')
const boost = symbol('m5 17 7-6 7 6M5 10l7-6 7 6M12 15v7')
const ore = icon('ore')
const pulse = symbol('M3 9l8-6 5 1-3 5-10 4Zm6 12 3-7 8-7 1 4-5 8Z')
const camera = symbol('M2 7h5l2-3h6l2 3h5v13H2Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0')
const pauseIcon = symbol('M8 3v18M10 3v18M14 3v18M16 3v18')
const menuIcon = symbol('M3 5h18M3 12h18M3 19h18')
const sides = [0, 1] as const
type Reward = {
  source: 'mine' | 'bounty' | 'assist'
  cash: number
  count: number
  detail: string
  bonus?: boolean
  earlier?: { cash: number; count: number }
  until: number
}

function teamWing(side: Team) {
  return `<div class="match-side side-${side}" data-hud="team${side}">
    ${teamIcon(side)}<span>${TEAMS[side]}</span><b data-hud="teamCash${side}"></b>
    <i><i data-hud="track${side}"></i></i>
  </div>`
}

function meter(name: string, mark: string) {
  return `<div class="flight-meter meter-${name}">
    ${mark}<span>${name}</span><i><i data-hud="${name}Bar"></i></i><b data-hud="${name}"></b>
  </div>`
}

function controls() {
  const button = (action: string, name: string, mark: string, text = '') =>
    `<button data-flight="${action}" type="button" aria-label="${name}">${mark}${text}</button>`
  return `<div class="flight-touch">
    ${button('pause', 'Pause', pauseIcon)}
    ${button('scores', 'Hold to view standings', symbol('M4 20V10h3v10Zm7 0V4h3v16Zm7 0v-7h3v7Z'))}
    ${button('view', 'Switch camera', camera)}
    <div class="flight-stick">
      ${button('move', 'Flight stick', '<i></i>')}
      ${button('boost', 'Boost', boost, 'Boost')}
      ${button('up', 'Ascend', symbol('M5 15l7-7 7 7'))}
      ${button('down', 'Descend', symbol('M5 9l7 7 7-7'))}
    </div>
    <div class="flight-triggers">
      ${button('cutter', 'Mine asteroid', ore, 'Mine')}
      ${button('pulse', 'Fire pulses', pulse, 'Pulse')}
    </div>
  </div>`
}

const sights = `
  <div class="sight">
    <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <defs><g id="aim-mark">
        <path d="M22 30a21 21 0 0 0 0 20M58 30a21 21 0 0 1 0 20M7 40h8m50 0h8M40 11v6"/>
        <circle cx="40" cy="40" r="2" fill="currentColor"/>
      </g></defs>
      <use href="#aim-mark" stroke="#010d1a" stroke-width="3.5" opacity=".8"/>
      <use href="#aim-mark"/>
      <path class="sight-burst" d="M28 28l7 7m10 10 7 7m-24 0 7-7m10-10 7-7"/>
    </svg>
    <span class="sight-hint" hidden><span></span><i class="bonus-mark" role="img" aria-label="the gold chevrons"></i></span>
  </div>
  <div class="sight-lock" hidden>
    <i></i><i></i><i></i><i></i>
    <div class="sight-info">
      <div>${ore}<b class="sight-value">Hot ${HOT_MULTIPLIER}×</b><b class="sight-rare">Rare ${RARE_MULTIPLIER}×</b><span class="sight-peer">Peer</span><span class="sight-label"></span><b class="sight-price"></b><span class="sight-range"></span><span class="sight-tip">Hold LMB / F</span></div>
      <div class="sight-life"></div>
    </div>
  </div>
  <div class="route" hidden>
    <i></i>
    <div><span class="route-action">Fly to</span><span class="route-name"></span><b class="route-distance"></b></div>
  </div>
  <div class="ore-guide" hidden><i>${symbol('m5 12 7-6 7 6M5 18l7-6 7 6')}</i><b></b></div>
  ${`<i class="flight-contact" hidden><span></span>${ore}</i>`.repeat(7)}
  <div class="incoming" hidden><i></i></div>
`

const radar = `
  <div class="flight-radar">
    <svg viewBox="0 0 152 152" aria-hidden="true" fill="none" stroke="currentColor">
      <circle cx="76" cy="76" r="71"/>
      <circle cx="76" cy="76" r="65" stroke-dasharray="1 7.5" stroke-width="3"/>
      <circle cx="76" cy="76" r="36" opacity=".42"/>
      <path d="M76 4v131M8 76h136" opacity=".36" stroke-dasharray="2 4"/>
      <path d="M33 21l43 55 43-55" opacity=".85"/>
      <path d="M68 4h16l-8 5Z" fill="white" stroke="none"/>
      <path d="M3 76h7m132 0h7M76 142v7" stroke-width="2"/>
    </svg>
    <canvas aria-label="Radar. Forward is up. Red triangles mark rivals and teal dots mark allies."></canvas>
    ${icon('single')}
  </div>
`

function standings(team: Team) {
  const row = `<li><b></b><span></span><i></i><small></small><span></span><span></span><span></span><strong></strong></li>`
  return `<div class="flight-team side-${team}">
    <h3>${teamIcon(team)}${TEAMS[team]}
      <span class="team-mined"><b data-hud="total${team}"></b> mined</span>
      <span class="team-total" data-hud="totalCash${team}"></span>
    </h3>
    <div><b></b><span>Pilot</span><i></i><small>Ship</small><span>Mined</span><span>Kills</span><span>Lost</span><span>Earned</span></div>
    <ol>${row.repeat(TEAM_SIZE)}</ol>
  </div>`
}

const template = `
  ${tutorialStrip}
  <div class="match-strip">
    ${teamWing(0)}
    <div class="match-center"><b data-hud="clock"></b><span><i>First to </i>${compactCash(CASH_LIMIT)}</span></div>
    ${teamWing(1)}
    <div class="match-account">Earned <b data-hud="earned"></b></div>
  </div>
  <div class="flight-action">
    ${sights}
    <div class="flight-vitals">
      <div class="flight-readout">
        <b data-hud="speed"></b><small>m/s</small>
        <span>${ore}<span data-hud="mined"></span></span>
      </div>
      ${meter('shield', shield)}${meter('hull', hull)}${meter('boost', boost)}
    </div>
    <div class="flight-nav">
      <div class="flight-location">
        <span data-hud="zone"></span><b data-hud="zoneInfo"></b>
        <b class="flight-bonus" data-hud="zoneBonus" hidden>Hot bonus <em class="side-0" data-hud="leg0"></em> / <em class="side-1" data-hud="leg1"></em></b>
        <b data-hud="nextZone" hidden></b>
      </div>
      ${radar}
    </div>
    <div class="flight-intro" data-hud="intro">
      <span><kbd>WASD</kbd> Fly</span>
      <span class="intro-mine"><kbd>LMB</kbd> Mine</span>
      <span><kbd>RMB</kbd> Attack</span>
      <span><kbd>V</kbd> View</span>
      <span><kbd>Tab</kbd> Standings</span>
      <span><kbd>Esc</kbd> <span data-hud="escape">Pause</span></span>
    </div>
    <div class="flight-prompt" data-hud="prompt" role="status"></div>
    <div class="flight-reward" data-hud="reward" role="status" hidden>
      <div><b data-hud="gain"></b><span data-hud="achievement"></span><strong data-hud="detail"></strong></div>
      ${'<div><b></b><span></span><strong></strong></div>'.repeat(2)}
      <small data-hud="earlier" hidden></small>
    </div>
    <div class="flight-warning" data-hud="warning" role="status"></div>
    <div class="flight-recap" data-hud="recap" hidden><span data-hud="lastLoss"></span><b data-hud="lastAssist"></b></div>
  </div>
  <div class="flight-loss">
    ${hull}<h2>Ship lost</h2><p data-hud="killer"></p>
    <div>Relaunch in <b data-hud="delay"></b></div>
  </div>
  ${controls()}
  <div class="flight-board" data-hud="standings" hidden>
    <h2>Standings<span data-hud="room"></span></h2>
    <div>${sides.map(standings).join('')}</div>
    <p data-hud="flightStatus">
      <span data-hud="rules">First to ${compactCash(CASH_LIMIT)} · Blue ore ${RARE_MULTIPLIER}× · Hot zone rocks ${HOT_MULTIPLIER}×</span>
      <span data-hud="statusMessage"></span><b data-hud="statusDetail"></b>
    </p>
  </div>
`

export class Hud {
  private readonly ui: Record<string, HTMLElement> = {}
  private readonly lines: HTMLElement[][]
  private readonly receiptRows: HTMLElement[]
  private readonly scope: FlightScope
  private seed?: number
  private start = 0
  // The host sends reliable final-cut and kill events separately from balances.
  private paid = 0
  private cuts = 0
  private kills = 0
  private attacker = -1
  private alertUntil = 0
  private bearingUntil = 0
  private brokeUntil = 0
  private impactUntil = 0
  private shotUntil = 0
  private lastPulse?: GameEvent
  // Undefined until a sustained cut on a rival, null once the tip has run.
  private pulseTip?: { target: number; at: number } | null
  private readonly rewards: Reward[] = []
  private lastGain = -1
  private losses = 0
  private lastLoss = -1
  private cause = ''
  private recapUntil?: number
  private lastAssist?: Reward
  private lossAssist = 0
  private nextTable = 0

  constructor(private readonly root: HTMLElement) {
    root.hidden = true
    root.innerHTML = template
    for (const node of root.querySelectorAll<HTMLElement>('[data-hud]')) {
      this.ui[node.dataset.hud!] = node
    }
    this.ui.pause = root.querySelector('[data-flight="pause"]')!
    this.receiptRows = Array.from(this.ui.reward.querySelectorAll('div'))
    this.lines = sides.map(team => Array.from(root.querySelectorAll(`.flight-team.side-${team} li`)))
    this.scope = new FlightScope(root)
  }

  /** A replacement pilot can enter the same room in the same round. */
  resetFlight() {
    this.seed = undefined
  }

  play(frame: GameFrame, camera: PerspectiveCamera, scoreboard: boolean, room?: string) {
    // The final balance includes the victory award. Only results show it.
    if (frame.state.left <= 0) { this.hide(); return }
    const { state, localId, settings, tutorial } = frame
    if (tutorial) scoreboard = false
    const me = state.pilots[localId]
    const { ui, root } = this
    if (this.seed !== state.seed || state.time < this.start - 1) {
      this.seed = state.seed
      this.start = state.time
      this.cuts = this.kills = this.paid = 0
      this.lastGain = -1
      this.losses = this.lossAssist = 0
      this.recapUntil = this.lastAssist = undefined
      this.cause = ''
      this.scope.reset()
      this.rewards.length = 0
      ui.reward.classList.remove('is-aside')
      this.alertUntil = this.bearingUntil = this.brokeUntil = this.impactUntil = 0
      this.shotUntil = this.nextTable = 0
      this.lastPulse = undefined
      this.pulseTip = undefined
      this.lastLoss = -1
      label(ui.killer, '')
    }

    this.feedback(frame, me)
    if (frame.paused) { this.hide(); return }
    root.hidden = false
    root.classList.toggle('is-tutorial', !!tutorial)
    ui.tutorial.hidden = !tutorial
    const touch = document.documentElement.classList.contains('touch')
    // A disconnected invite service leaves an empty code on a live peer match.
    const multiplayer = !tutorial && room !== undefined
    const buttonName = multiplayer ? 'Flight menu' : 'Pause'
    if (ui.pause.ariaLabel !== buttonName) {
      ui.pause.ariaLabel = buttonName
      ui.pause.innerHTML = multiplayer ? menuIcon : pauseIcon
      label(ui.escape, multiplayer ? 'Menu' : 'Pause')
    }
    root.classList.toggle('is-touch', touch)
    root.classList.toggle('is-quiet', settings.reducedMotion)
    root.classList.toggle('is-cockpit', settings.cockpit)
    root.classList.toggle('is-down', me.respawn > 0)
    root.classList.toggle('is-scores', scoreboard)

    label(ui.clock, clock(state.left))
    label(ui.earned, compactCash(me.earned))
    for (const team of sides) {
      const total = state.teamCash[team]
      ui['team' + team].classList.toggle('is-home', team === me.team)
      label(ui['teamCash' + team], compactCash(total))
      ui['track' + team].style.transform = `scaleX(${Math.min(1, total / CASH_LIMIT)})`
    }

    if (scoreboard && (ui.standings.hidden || state.time >= this.nextTable)) {
      label(ui.room, room === undefined ? 'Solo' : room ? 'Room ' + room : 'Invites unavailable')
      for (const team of sides) {
        label(ui['total' + team], state.fractures[team])
        label(ui['totalCash' + team], formatCash(state.teamCash[team]))
        teamStandings(state, team).forEach(({ pilot: p, rank, cash }) => {
          const line = this.lines[team][rank - 1]
          const local = p.id === localId
          line.classList.toggle('is-local', local)
          line.classList.toggle('is-peer', !local && !p.bot)
          line.classList.toggle('is-away', p.respawn > 0)
          const fields = [rank, p.name, p.bot ? 'AI' : local ? 'You' : 'Peer',
            FLEET[p.ship].name, p.mined, p.kills, p.deaths, compactCash(cash)]
          fields.forEach((v, i) => label(line.children[i], v))
        })
      }
      this.nextTable = state.time + 0.2
    }
    ui.standings.hidden = !scoreboard
    ui.recap.hidden = true
    if (scoreboard) {
      this.tableStatus(me, state.time, touch ? buttonName : 'Esc')
      return
    }
    if (me.respawn > 0) {
      label(ui.delay, me.respawn.toFixed(1) + ' s')
      return
    }

    const elapsed = state.time - this.start
    const first = !tutorial && !me.deaths && elapsed < 15 && (elapsed < 8 || !me.mined || !me.kills)
    const opening = first && !me.mined
    const attacker = state.time < this.bearingUntil ? state.pilots[this.attacker] : undefined
    const paidBonus = this.rewards.some(reward => reward.bonus)
    const { fromBelt, fromHot, turn, hotBearing, nextGap, nextBearing, engaged, danger, rivalMining } =
      this.scope.update(frame, camera, attacker, touch, opening, paidBonus)
    this.vitals(me, state.time)

    const outside = fromBelt > 0
    const hot = fromHot <= 0
    root.classList.toggle('over-bonus', hot)
    label(ui.zone, outside ? 'No Man Zone' : hot ? 'Hot zone' : 'Combat zone')
    ui.zoneInfo.classList.toggle('has-bearing', hotBearing !== undefined)
    ui.zoneBonus.hidden = !!tutorial || nextGap !== undefined
    ui.nextZone.hidden = !!tutorial || nextGap === undefined
    if (tutorial) {
      label(ui.zoneInfo, 'First flight')
      ui.intro.hidden = ui.prompt.hidden = ui.warning.hidden = true
      teach(ui, tutorial, me, state.teamCash[me.team], outside, turn, touch)
      return
    }

    const shiftIn = Math.ceil((zoneLeg(state.time) + 1) * ZONE_LEG - ZONE_TRANSIT - state.time - 1e-8)
    if (hotBearing !== undefined) ui.zoneInfo.style.setProperty('--bearing', hotBearing + 'rad')
    if (outside && hotBearing === undefined) label(ui.zoneInfo, shiftIn > 0 ? `Hot zone moves in ${shiftIn} s` : 'Hot zone moving')
    else if (hot || (!outside && nextGap !== undefined && shiftIn > 0)) label(ui.zoneInfo, shiftIn > 0 ? `${HOT_MULTIPLIER}× · Moves in ${shiftIn} s` : `${HOT_MULTIPLIER}× · Zone moving`)
    else label(ui.zoneInfo, `${HOT_MULTIPLIER}× ${shiftIn > 0 ? 'hot zone' : 'zone moving'} · ${Math.ceil(fromHot)} m`)
    if (nextGap === undefined) {
      for (const team of sides) label(ui['leg' + team], compactCash(state.hotZone.bonus[team]))
    } else {
      label(ui.nextZone, nextGap > 0 ? `Next ${Math.ceil(nextGap)} m` : 'Next stop here')
      ui.nextZone.classList.toggle('has-bearing', nextGap > 0)
      if (nextGap > 0) ui.nextZone.style.setProperty('--bearing', nextBearing + 'rad')
    }

    let prompt = ''
    const tip = this.pulseTip
    if (tip !== null) {
      const rival = state.pilots[-me.target - 2]
      const clear = rival && !rival.safe && !rival.respawn && !danger && ui.warning.hidden
      if (tip && state.time >= tip.at) {
        if (!clear || tip.target !== me.target || me.fire === 2 || state.time - tip.at >= 2.4) this.pulseTip = null
        else prompt = (rivalMining ? 'Miner · ' : '') + (touch ? 'Hold Pulse for stronger hits' : 'R / RMB · Pulses hit harder')
      } else if (!clear || me.fire !== 1) this.pulseTip = undefined
      else if (tip?.target !== me.target) this.pulseTip = { target: me.target, at: state.time + .35 }
    }
    if (me.target >= 0 && me.fire === 2) prompt = touch ? 'Release Pulse · Hold Mine' : 'Release R / RMB · Hold F / LMB'
    // Leave the blue marker in place while sweeping between targets near the belt.
    else if (outside && !engaged && (!me.fire || fromBelt > RANGE)) {
      if (turn) prompt = touch ? 'Drag to follow the blue arrow' : 'Mouse or arrows · Follow the blue arrow'
      else if (fromBelt <= RANGE) prompt = touch ? 'Push stick up to enter' : 'Hold W to enter combat zone'
      else prompt = touch ? 'Hold Boost to return' : 'Hold W to return  ·  Shift to boost'
    }
    else if (!outside && opening && touch && !me.fire && me.target >= -1) prompt = 'Drag to steer  ·  Hold Mine'
    ui.intro.hidden = !first || touch || !!prompt || !!danger
    label(ui.prompt, prompt)
    ui.prompt.hidden = !prompt || !!danger

    // Holding the standings can cover the entire loss and countdown. Give
    // the pilot a brief explanation on return without replaying a payment.
    if (this.losses && state.time - this.lastLoss < 8) {
      this.recapUntil ??= state.time + 2.4
      if (!outside || engaged || state.time < this.alertUntil || this.lastGain > this.lastLoss) this.recapUntil = 0
      if (state.time < this.recapUntil && ui.reward.hidden) {
        label(ui.lastLoss, 'Last loss · ' + (this.cause || 'Hull breached'))
        label(ui.lastAssist, this.lossAssist ? 'Assist ' + compactCash(this.lossAssist) : '')
        ui.recap.hidden = false
      }
    }
  }

  private tableStatus(me: Pilot, now: number, shortcut: string) {
    const { ui } = this
    let message = ''
    let detail = ''
    const danger = now < this.alertUntil || me.hull < effectiveStats(me).hull * .3
    if (me.respawn) {
      message = ui.killer.textContent || 'Ship lost'
      detail = 'Relaunch in ' + me.respawn.toFixed(1) + ' s'
    } else if (danger) {
      message = now < this.impactUntil ? 'Asteroid impact' : now < this.alertUntil ? 'Taking fire' : 'Hull critical'
      detail = 'Hull ' + Math.ceil(me.hull) + ' · Shield ' + Math.ceil(me.shield)
    } else if (this.losses && now - this.lastLoss < 8 && Math.hypot(me.pos.x, me.pos.y, me.pos.z) > BELT_RADIUS) {
      message = 'Relaunched · No Man Zone'
      detail = this.cause ? 'Last loss · ' + this.cause : ''
    }
    ui.rules.hidden = !!message
    ui.flightStatus.classList.toggle('is-alert', !!me.respawn || danger)
    label(ui.statusMessage, message || `${shortcut} → Hangar · Changes on next launch`)
    label(ui.statusDetail, detail)
  }

  private vitals(me: Pilot, now: number) {
    const { ui } = this
    const stats = effectiveStats(me)
    const speed = Math.hypot(me.vel.x, me.vel.y, me.vel.z)
    label(ui.speed, Math.round(speed))
    label(ui.mined, me.mined)
    label(ui.shield, Math.ceil(me.shield))
    label(ui.hull, Math.ceil(me.hull))
    label(ui.boost, Math.round(me.energy * 100) + '%')
    ui.hullBar.style.transform = `scaleX(${me.hull / stats.hull})`
    ui.shieldBar.style.transform = `scaleX(${me.shield / stats.shield})`
    ui.boostBar.style.transform = `scaleX(${me.energy})`
    this.root.classList.toggle('is-boosting', me.boost)
    const critical = me.hull < stats.hull * 0.3
    this.root.classList.toggle('is-critical', critical)
    const impact = now < this.impactUntil && !me.safe && !critical
    const vulnerable = now < this.alertUntil && speed < 10 && me.shield > 0 && me.shield <= stats.shield / 3
    const warning = me.safe > 0 ? 'Launch shield' : critical ? 'Hull critical'
      : impact ? (me.shield > 0 ? 'Asteroid impact' : 'Asteroid impact · Shield down')
        : now < this.brokeUntil ? 'Shield down' : vulnerable ? 'Shield low' : ''
    ui.warning.hidden = !warning
    ui.warning.classList.toggle('is-safe', me.safe > 0)
    ui.warning.classList.toggle('is-impact', impact)
    label(ui.warning, warning)
  }

  /** Count matching awards while the previous amount is still visible.
   * Never attach one cut's rate or modifiers to a different cut. */
  private reward(source: Reward['source'], cash: number, detail: string, now: number) {
    const index = this.rewards.findIndex(r => r.source === source)
    const previous = index < 0 ? undefined : this.rewards.splice(index, 1)[0]
    const count = source === 'assist' ? cash / ASSIST_REWARD : 1
    const lifetime = source === 'bounty' ? 2.4 : 1.65
    const receipt: Reward = { source, cash, count, detail, until: now + lifetime }
    if (previous && previous.until > now) {
      if (previous.detail === detail && previous.cash / previous.count === cash / count) {
        receipt.count += previous.count
        receipt.cash += previous.cash
        receipt.earlier = previous.earlier
      } else if (source === 'mine') {
        // Keep a previous price separate from the current multiplier.
        // A pause long enough to clear the receipt ends the whole series.
        receipt.earlier = {
          count: previous.count + (previous.earlier?.count ?? 0),
          cash: previous.cash + (previous.earlier?.cash ?? 0),
        }
      }
    }
    this.rewards.unshift(receipt)
    this.lastGain = now
    return receipt
  }

  private showRewards(now: number) {
    const { reward, earlier } = this.ui
    for (let i = this.rewards.length - 1; i >= 0; i--) {
      if (this.rewards[i].until <= now) this.rewards.splice(i, 1)
    }
    reward.hidden = !this.rewards.length
    if (reward.hidden) {
      reward.classList.remove('is-aside')
      return
    }
    const prior = this.rewards[0].earlier
    earlier.hidden = !prior || this.rewards.length > 1
    if (prior) label(earlier, `${prior.count} earlier ${prior.count === 1 ? 'cut' : 'cuts'} · ${compactCash(prior.cash)}`)
    for (let i = 0; i < this.receiptRows.length; i++) {
      const row = this.receiptRows[i]
      const item = this.rewards[i]
      row.hidden = !item
      if (!item) {
        if (row.dataset.source) delete row.dataset.source
        continue
      }
      const { source, cash, count, detail } = item
      const title = source === 'bounty' ? 'Bounty' : source === 'assist' ? 'Mining assist' : 'Last hit'
      const plural = source === 'bounty' ? 'Bounties' : title + 's'
      if (row.dataset.source !== source) row.dataset.source = source
      label(row.children[0], '+' + compactCash(cash))
      label(row.children[1], count === 1 ? title : count + ' ' + plural)
      label(row.children[2], detail)
    }
  }

  private feedback(frame: GameFrame, me: Pilot) {
    const { ui, root } = this
    const { state, events } = frame
    const now = state.time
    if (me.deaths > this.losses) {
      this.losses = me.deaths
      if (this.pulseTip) this.pulseTip = now >= this.pulseTip.at ? null : undefined
      this.lastLoss = now
      this.cause = ''
      this.recapUntil = undefined
      this.lossAssist = this.lastAssist && this.lastAssist.until > now - .8 ? this.lastAssist.cash : 0
      label(ui.killer, 'Hull breached')
      this.scope.reset()
    }
    if (me.respawn) this.lastLoss = now
    for (const event of events) {
      const local = event.actor === me.id
      const victim = event.target === -(me.id + 2)
      // The host emits a pulse before its damage in the same tick. The pilot
      // can switch triggers before that tick reaches a guest.
      if (local && event.kind === 'pulse') this.lastPulse = event
      if (local && event.kind === 'hit' && !(event.target >= 0 && me.fire === 2)) this.shotUntil = now + 0.12
      if (victim && event.kind === 'kill') {
        const killer = state.pilots[event.actor]
        this.cause = local ? 'Asteroid collision' : killer?.name || 'Hull breached'
        label(ui.killer, !local && killer ? 'Destroyed by ' + this.cause : this.cause)
      }
      if (!frame.tutorial && local && !victim && event.cash) {
        this.paid += event.cash
        if (event.kind === 'mine') {
          this.cuts++
          const rock = state.rocks[event.target]
          const size = rock.parent !== undefined ? 'Chip' : isBig(rock) ? 'Big' : 'Asteroid'
          const rare = event.rare ?? rock.rare
          const detail = size + (event.hot ? ` · Hot ${HOT_MULTIPLIER}×` : '') + (rare ? ` · Rare ${RARE_MULTIPLIER}×` : '')
          if (isBig(rock) && event.time > this.lastLoss) this.scope.split(rock.id, event.time)
          this.reward('mine', event.cash, detail, now).bonus = event.hot || rare
        } else if (event.kind === 'kill') {
          this.kills++
          const rival = state.pilots[-event.target - 2]
          const pulseHit = this.lastPulse?.time === event.time && this.lastPulse.target === event.target
          const detail = event.time > this.lastLoss ? (pulseHit ? 'Pulse' : 'Cutter') + ' · ' + rival.name : ''
          this.reward('bounty', event.cash, detail, now)
        }
      }
      if (victim && event.kind === 'shield') this.brokeUntil = now + 1.5
      // Keep tracking an attacker between bursts. A collision flashes the
      // edges of the screen but does not erase the last hostile bearing.
      if (victim && !local && (event.kind === 'hit' || event.kind === 'shield')) {
        if (!me.safe) this.alertUntil = now + 0.8
        this.attacker = event.actor
        this.bearingUntil = now + (now < this.brokeUntil ? 2.4 : 1.8)
      }
      if (local && event.kind === 'collision' && !me.safe) {
        this.alertUntil = now + 0.8
        this.impactUntil = now + 1.5
      }
      if (local && event.kind === 'spawn') {
        this.bearingUntil = this.impactUntil = 0
        this.lastLoss = now
      }
    }
    // A snapshot can precede its events. Only the remainder after every
    // observed final cut and bounty is accounted for can be an assist.
    if (!frame.tutorial && this.cuts === me.mined && this.kills === me.kills && me.earned > this.paid) {
      this.lastAssist = this.reward('assist', me.earned - this.paid, '', now)
      if (me.respawn) this.lossAssist = this.lastAssist.cash
      this.paid = me.earned
    }
    // Keep late cash visible through relaunch. A name from the last life
    // should not look like a fresh kill just after the pilot returns.
    if (now <= this.lastLoss) {
      for (const reward of this.rewards) if (reward.source === 'bounty') reward.detail = ''
      ui.reward.classList.remove('is-aside')
    }
    this.showRewards(now)
    root.classList.toggle('has-gain', now - this.lastGain < .12)
    root.classList.toggle('is-hitting', now < this.shotUntil)
    root.classList.toggle('is-hit', now < this.alertUntil)
  }

  hide() {
    this.root.hidden = true
    this.root.classList.remove('is-tutorial')
    this.ui.tutorial.hidden = this.ui.standings.hidden = true
  }

  dispose() {
    this.root.replaceChildren()
  }
}
