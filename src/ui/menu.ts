import { BACKUP_MAX_BYTES, CAREER_KEY, compactCash, formatCash, type BackupPreview, type Career } from '../economy'
import {
  ASSIST_REWARD, BIG_REWARD, CASH_LIMIT, CHIP_REWARD, FLEET, MATCH_TIME, MINE_REWARD, RANGE, RARE_MULTIPLIER,
  TEAMS, TEAM_SIZE, VICTORY_REWARD, bounty, sanitizeCallsign,
} from '../fleet'
import { tracks, defaultTrack } from '../audio/tracks'
import { practiceCash } from '../tutorial/flight'
import { sameLoadout } from '../session'
import type { GameEvent, MatchState, Mode, Pilot, Profile, Settings, Team } from '../types'
import { finishingAction } from './finish'
import { mountHangar } from './hangar'
import { icon, type Icon, teamIcon, wordmark } from './icons'
import { LiveRace } from './race'
import { teamStandings } from './standings'
import './menu.css'

export interface MenuOptions {
  settings: Settings
  career: Career
  name: string
  firstFlight: boolean
  onName(name: string): void
  onSettings(settings: Settings): void
  onLaunch(mode: Mode, profile: Profile, code?: string): void
  onTutorial(profile: Profile): void
  onTutorialExit(): void
  onTutorialSeen(): void
  onRestartStep(): void
  onStart(): void
  onReady(ready: boolean): void
  onResume(): void
  onLeave(): void
  onRematch(): void
  sound(action: 'hover' | 'select' | 'back' | 'launch' | 'purchase'): void
}

type Actions = Record<string, () => void>
type Refit = {
  activeShip: number
  teamLock?: Team
  guest: boolean
  flight?: 'solo' | 'peer'
  onLoadout?(profile: Profile): void
}
type FlightRefit = {
  pilot: Pilot
  nextProfile: Profile
  state?: Pick<MatchState, 'left' | 'teamCash'>
  onLoadout(profile: Profile): void
}
type MatchRequest = { mode: Mode; profile: Profile; code: string }

function row(action: string, glyph: Icon, label: string) {
  return `<button data-go="${action}" class="deck-row">${icon(glyph)}${label}${icon('enter')}</button>`
}

function heading(title: string, eyebrow: string, back = true) {
  return `<header class="deck-head">
    ${back ? `<button data-go="back" class="deck-back">${icon('back')}Back</button>` : ''}
    <div class="deck-code">${eyebrow}</div>
    <h2>${title}</h2>
  </header>`
}

const statusLine = '<div role="alert" class="deck-error"></div>'
const goal = `Reach <strong>${compactCash(CASH_LIMIT)}</strong> first or lead after <strong>${MATCH_TIME / 60} minutes</strong>.`
const winPay = `If you earn cash and your team wins, you get a personal <strong>${compactCash(VICTORY_REWARD)}</strong> bonus.`
const hotMark = '<span class="deck-bonus" aria-hidden="true"></span>'
const tutorialDestinations = {
  solo: { skip: 'Skip to match', next: 'Start match', back: 'Main menu' },
  host: { skip: 'Skip and host', next: 'Host match', back: 'Multiplayer' },
  join: { skip: 'Skip and join', next: 'Join room', back: 'Multiplayer' },
  guide: { skip: 'Skip to guide', next: 'Start solo', back: 'Main menu' },
}

function flightKeys(basicsOnly = false) {
  const bindings = [
    ['Mouse / Arrows', 'Steer', true], ['W / S', 'Thrust / reverse'],
    ['Left mouse / F', 'Mine', true], ['A / D', 'Strafe'],
    ['Right mouse / R', 'Fire pulses', true], ['Space / Ctrl or C', 'Rise / dive'],
    ['Shift', 'Boost · release to brake', true], ['Q / E', 'Roll'],
    ['V', 'Change view'], ['Tab', 'Standings'],
    ['Esc', 'Flight menu'], ['Hold at edge to turn', 'Pointer visible?'],
  ] as const
  return bindings.filter(([, , basic]) => !basicsOnly || basic)
    .map(([keys, action]) => `<div><dt>${action}</dt><dd>${keys}</dd></div>`).join('')
}

function shipLabel(ship: number) {
  const { name, team, role } = FLEET[ship]
  return `<span class="deck-crest">${teamIcon(team)}</span>
    <span><strong>${name}</strong><small><b>${TEAMS[team]}</b> / ${role}</small></span>`
}

function range(setting: keyof Settings, label: string, value: number, min = 0, max = 100) {
  return `<label class="deck-range">
    ${label}<input type="range" name="${setting}" min="${min}" max="${max}" value="${value}" aria-label="${label}">
    <output></output>
  </label>`
}

function paintSlider(input: HTMLInputElement) {
  const min = Number(input.min)
  const filled = 100 * (input.valueAsNumber - min) / (Number(input.max) - min)
  input.style.setProperty('--filled', `${filled}%`)
  input.nextElementSibling!.textContent = `${input.value}%`
}

function toggle(setting: keyof Settings, label: string, active: boolean) {
  return `<label class="deck-toggle">${label}
    <input type="checkbox" name="${setting}" ${active ? 'checked' : ''}>
    <span aria-hidden="true"></span>
  </label>`
}

export class Menu {
  cockpitPreview = false
  private name: string
  private tutorial?: MatchRequest | 'guide'
  private actions: Actions = {}
  private mounted?: ReturnType<typeof mountHangar>
  private flight?: FlightRefit
  private race?: LiveRace
  private resultRefit?: Refit
  private preview?: number
  private hovered: HTMLButtonElement | null = null
  private inviteCode?: string
  private roster?: { localId: number; names: string[] }
  private restoring?: AbortController
  private listeners = new AbortController()

  constructor(private root: HTMLElement, private options: MenuOptions) {
    this.name = sanitizeCallsign(options.name)
    const signal = this.listeners.signal
    root.addEventListener('click', this.click, { signal })
    root.addEventListener('pointermove', this.highlight, { signal })
    root.addEventListener('focusin', this.highlight, { signal })
    window.addEventListener('keydown', this.keydown, { signal })
    window.addEventListener('storage', event => {
      if (this.inHangar || (event.key !== CAREER_KEY && event.key !== null)) return
      this.options.career.refresh()
      this.refreshPilot()
    }, { signal })
  }

  get inHangar() { return this.mounted !== undefined }
  get previewShip() { return this.preview ?? this.options.career.equipped }

  private clear(keepMatch = false) {
    this.root.querySelector<HTMLDialogElement>('.deck-board[open]')?.close()
    if (!keepMatch) {
      this.flight = undefined
      this.race = undefined
      this.resultRefit = undefined
    }
    this.restoring?.abort()
    this.restoring = undefined
    this.mounted?.close()
    this.mounted = undefined
    this.preview = undefined
    this.cockpitPreview = false
    this.hovered = null
    this.roster = undefined
    this.actions = {}
    this.root.removeAttribute('data-screen')
    this.root.replaceChildren()
  }

  dispose() {
    this.listeners.abort()
    this.hide()
  }

  hide() {
    this.clear()
    this.root.hidden = true
  }

  private show(screen: string, html: string, actions: Actions, error = '') {
    // Keep live refit updates flowing while a nested panel covers the flight menu.
    this.clear(screen === 'settings' || screen === 'guide' || screen === 'leave')
    this.actions = actions
    this.root.hidden = false
    this.root.dataset.screen = screen
    this.root.classList.toggle('deck-reduced', this.options.settings.reducedMotion)
    // Only UI-owned labels and numeric state enter templates. Pilot and peer text use DOM properties.
    this.root.innerHTML = `<main class="deck">${html}</main>`
    this.root.querySelector('.deck-row')?.classList.add('active')
    const name = this.root.querySelector('.deck-name')
    if (name) name.textContent = this.name
    if (error) this.error(error)
  }

  private error(message: string) {
    const line = this.root.querySelector('.deck-error')
    if (!line) return
    line.textContent = message
    if (message) line.scrollIntoView({ block: 'nearest' })
  }

  private highlight = (event: PointerEvent | FocusEvent) => {
    if (this.inHangar || !(event.target instanceof Element)) return
    const button = event.target.closest('button')
    if ('pointerType' in event) {
      // Merely opening a menu beneath the cursor must not change its default action.
      if (button === this.hovered || event.pointerType !== 'mouse') return
      this.hovered = button
    }
    if (!button) return
    if (button.classList.contains('deck-row')) this.selectRow(button)
    else if ('pointerType' in event || button.matches(':focus-visible')) this.options.sound('hover')
  }

  private selectRow(button: HTMLElement) {
    if (button.classList.contains('active')) return
    this.root.querySelector('.deck-row.active')?.classList.remove('active')
    button.classList.add('active')
    this.options.sound('hover')
  }

  private click = (event: MouseEvent) => {
    if (this.inHangar || !(event.target instanceof Element)) return
    const go = event.target.closest('button')?.dataset.go
    if (go) this.run(go)
  }

  private run(go: string) {
    const action = this.actions[go]
    if (!action) return
    if (!['solo', 'host', 'join', 'skip', 'continue'].includes(go)) {
      const launch = ['start', 'replay', 'resume', 'tutorial', 'restart'].includes(go)
      this.options.sound(go === 'back' ? 'back' : launch ? 'launch' : 'select')
    }
    action()
  }

  private keydown = (event: KeyboardEvent) => {
    if (this.root.hidden || this.inHangar || event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey) return
    const { key, target } = event
    // A held reverse or Tab key can outlast the final frame of a match.
    if (this.actions.standings && event.repeat && (key === 'Tab' || key.toLowerCase() === 's')) {
      event.preventDefault()
      return
    }
    if (this.root.querySelector('.deck-board[open]')) return
    if (event.repeat && key === 'Enter' && target instanceof HTMLButtonElement) {
      event.preventDefault()
      return
    }
    if (key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) this.run('back')
      return
    }
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
      if (key === 'Enter' && target instanceof HTMLInputElement && target.dataset.submit) {
        event.preventDefault()
        if (!event.repeat) this.run(target.dataset.submit)
      }
      return
    }
    if (key.toLowerCase() === 's' && this.actions.standings) {
      event.preventDefault()
      this.run('standings')
    } else if (key.toLowerCase() === 'h' && this.actions.guide) {
      event.preventDefault()
      if (!event.repeat) this.run('guide')
    } else if (target instanceof HTMLUListElement) {
      // Let the browser scroll a focused team roster.
      return
    } else if (['ArrowLeft', 'ArrowRight'].includes(key) && this.actions.prev) {
      event.preventDefault()
      this.run(key === 'ArrowLeft' ? 'prev' : 'next')
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const active = this.root.dataset.screen === 'name' ? null : this.root.querySelector('.deck-row.active')
      const selector = active ? '.deck-row' : 'input:not([hidden]), button:enabled, select'
      const items = Array.from(this.root.querySelectorAll<HTMLElement>(selector))
      if (!items.length) return
      event.preventDefault()
      const current = items.findIndex(el => el === (active ?? target))
      const delta = key === 'ArrowDown' ? 1 : -1
      const next = items[(current + delta + items.length) % items.length]
      this.hovered = null
      // Hover can move the selection away from the focused button.
      if (active && next === document.activeElement) this.selectRow(next)
      else next.focus()
    } else if (key === 'Enter' && (!(target instanceof HTMLButtonElement) || target.classList.contains('deck-row'))) {
      event.preventDefault()
      if (!event.repeat) this.root.querySelector<HTMLButtonElement>('.deck-row.active')?.click()
    }
  }

  private pilotBar() {
    return `<div class="deck-pilot">
      <button data-go="name" aria-label="Edit callsign">
        ${icon('pilot')}<span class="deck-name"></span>${icon('edit')}
      </button>
      <span class="deck-credit">${icon('credits')}<span>${formatCash(this.options.career.credits)}</span></span>
    </div>`
  }

  private shipPicker() {
    return `<div class="deck-picker" role="group" aria-label="Team and ship">
      <button data-go="prev" aria-label="Previous ship">${icon('back')}</button>
      <button data-go="hangar" class="deck-ship" data-team="${FLEET[this.previewShip].team}" aria-live="polite">
        ${shipLabel(this.previewShip)}
      </button>
      <button data-go="next" aria-label="Next ship">${icon('next')}</button>
    </div>`
  }

  private async cycle(direction: number) {
    const career = this.options.career
    const ships = FLEET.map((_, i) => i).filter(i => career.owned(i))
    const index = (ships.indexOf(career.equipped) + direction + ships.length) % ships.length
    await career.equip(ships[index])
    this.refreshPilot()
  }

  private refreshPilot() {
    const label = this.root.querySelector<HTMLElement>('.deck-ship')
    if (!label) return
    this.root.querySelector('.deck-credit span')!.textContent = formatCash(this.options.career.credits)
    // The flight loop already requested the next frame. Change the name with its preview.
    requestAnimationFrame(() => {
      if (!label.isConnected) return
      const ship = this.previewShip
      label.dataset.team = String(FLEET[ship].team)
      label.innerHTML = shipLabel(ship)
    })
  }

  private pilotActions(back: () => void): Actions {
    return {
      prev: () => this.cycle(-1),
      next: () => this.cycle(1),
      hangar: () => this.hangar(back),
      name: () => this.pilot(back),
    }
  }

  home(error = '') {
    const home = () => this.home()
    this.show('home', `
      ${this.pilotBar()}
      <div class="deck-title">
        <h1 aria-label="Beltbreakers">${wordmark}</h1>
        <nav class="deck-list" aria-label="Main menu">
          ${row('solo', 'single', 'Single Player')}
          ${row('online', 'multiplayer', 'Multiplayer')}
          ${row('hangar', 'hangar', 'Hangar')}
          ${row('settings', 'settings', 'Settings')}
        </nav>
        ${statusLine}
      </div>
      <div class="deck-help">
        <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
        <span><kbd>↵</kbd> Select</span>
        <button data-go="guide" aria-keyshortcuts="H"><kbd aria-hidden="true">H</kbd> Flight guide</button>
      </div>
      ${this.shipPicker()}`, {
      ...this.pilotActions(home),
      solo: () => this.launch('solo'),
      online: () => this.multiplayer(),
      settings: () => this.settings(home),
      guide: () => this.guide(home, true),
    }, error)
  }

  private play({ mode, profile, code }: MatchRequest) {
    this.options.sound('launch')
    this.options.onLaunch(mode, profile, code || undefined)
  }

  private launch(mode: Mode, code = '') {
    // Keep the requested ship and the typed room code through practice, even if another tab changes ships.
    const request = { mode, profile: this.options.career.profile(this.name), code }
    if (!this.options.firstFlight) return this.play(request)
    this.options.sound('select')
    this.show('first', `<div class="deck-page">
      <div>
        ${heading('First flight', 'Optional tutorial')}
        <p>Mine asteroids and collect bounties. The first team to <strong>${compactCash(CASH_LIMIT)}</strong> wins.</p>
        <p class="deck-practice">Practice cash is not saved.</p>
      </div>
      <div>
        <dl class="deck-basics" aria-label="Flight controls">${flightKeys(true)}</dl>
        <p class="deck-touch">Drag to steer. Hold Mine to break asteroids, Pulse to hit rivals or Boost to fly faster.</p>
        <nav class="deck-list">
          ${row('tutorial', 'single', 'Start tutorial')}
          ${row('skip', 'next', 'Skip tutorial')}
        </nav>
      </div>
    </div>`, {
      back: () => this.returnTo(request),
      tutorial: () => this.startTutorial(request),
      skip: () => {
        this.rememberTutorial()
        this.play(request)
      },
    })
    this.preview = request.profile.ship
  }

  private startTutorial(target: MatchRequest | 'guide') {
    this.tutorial = target
    this.options.onTutorial(target === 'guide' ? this.options.career.profile(this.name) : target.profile)
  }

  private rememberTutorial() {
    if (this.options.firstFlight) this.options.onTutorialSeen()
  }

  private returnTo(target: MatchRequest | 'guide', error = '') {
    if (target === 'guide') this.guide(() => this.home(), true, error)
    else if (target.mode === 'solo') this.home(error)
    else this.multiplayer(target.code, error)
  }

  private exitTutorial(destination: 'launch' | 'guide' | 'back', error = '') {
    const target = this.tutorial
    if (!target) return
    this.tutorial = undefined
    this.options.onTutorialExit()
    if (destination === 'launch') {
      // Guide practice has no pending match. Start with the current career selection.
      if (target === 'guide') this.launch('solo')
      else this.play(target)
    } else if (destination === 'back' && target === 'guide' && !error) this.home()
    else this.returnTo(target, error)
  }

  cancelTutorial(error = '') {
    this.exitTutorial('back', error)
  }

  skipTutorial() {
    if (!this.tutorial) return
    this.rememberTutorial()
    this.exitTutorial(this.tutorial === 'guide' ? 'guide' : 'launch')
  }

  pauseTutorial() {
    const target = this.tutorial
    if (!target) return
    const { skip, back } = tutorialDestinations[target === 'guide' ? 'guide' : target.mode]
    this.show('training-pause', `<div class="deck-page">
      ${heading('Paused', 'First flight', false)}
      <nav class="deck-list">
        ${row('resume', 'resume', 'Resume')}
        ${row('restart', 'replay', 'Recenter ship')}
        ${row('settings', 'settings', 'Settings')}
        ${row('skip', 'next', skip)}
        ${row('leave', 'leave', back)}
      </nav>
    </div>`, {
      resume: this.options.onResume,
      back: this.options.onResume,
      restart: this.options.onRestartStep,
      settings: () => this.settings(() => this.pauseTutorial()),
      skip: () => this.skipTutorial(),
      leave: () => this.cancelTutorial(),
    })
  }

  tutorialComplete() {
    const target = this.tutorial
    if (!target) return
    this.rememberTutorial()
    const { next, back } = tutorialDestinations[target === 'guide' ? 'guide' : target.mode]
    const total = Object.values(practiceCash).reduce((sum, cash) => sum + cash, 0)
    this.show('recap', `<div class="deck-page">
      <div>
        ${heading('Flight complete', `Practice  /  ${compactCash(total)} not saved`, false)}
        <dl class="deck-practice-cash" aria-label="Practice cash">
          <div><dt>${icon('ore')}Big asteroid</dt><dd>${compactCash(practiceCash.big)}</dd></div>
          <div><dt>${icon('ore')}Chip</dt><dd>${compactCash(practiceCash.chip)}</dd></div>
          <div><dt><span class="deck-diamond" aria-hidden="true"></span>Rival bounty</dt><dd>${compactCash(practiceCash.bounty)}</dd></div>
          <div><dt>${hotMark}Blue ore in hot zone</dt><dd>${compactCash(practiceCash.hot)}</dd></div>
        </dl>
        <p>${goal}</p>
      </div>
      <div>
        <p>Blue rocks pay <strong>×${RARE_MULTIPLIER}</strong> on the final hit. The hot zone doubles that to <strong>×6</strong>. Each helper gets <strong>${compactCash(ASSIST_REWARD)}</strong>.</p>
        <p>${winPay} During a match, open the flight menu to buy ships and upgrades in the <strong>Hangar</strong>.</p>
        <nav class="deck-list">
          ${row('continue', 'single', next)}
          ${target === 'guide' ? row('guide', 'controls', 'Flight guide') : row('back', 'back', back)}
        </nav>
      </div>
    </div>`, {
      continue: () => this.exitTutorial('launch'),
      ...(target === 'guide' ? { guide: () => this.exitTutorial('guide') } : {}),
      back: () => this.cancelTutorial(),
    })
  }

  private hangar(back: () => void, refit?: Refit) {
    this.clear(!!refit)
    this.root.hidden = false
    this.root.dataset.screen = 'hangar'
    this.mounted = mountHangar(this.root, {
      ...refit,
      race: this.race?.element,
      career: this.options.career,
      preview: ship => { this.preview = ship },
      cockpit: active => { this.cockpitPreview = active },
      sound: this.options.sound,
      onChange: ship => {
        if (!refit) return
        refit.activeShip = ship
        refit.onLoadout?.({ name: this.name, ship, upgrades: this.options.career.upgrades(ship) })
      },
      // A late save in this tab does not trigger a browser storage event.
      onSaved: () => {
        this.refreshPilot()
        const next = this.resultRefit
        this.mounted?.update(this.flight?.pilot, next ? { name: this.name, ship: next.activeShip } : this.flight?.nextProfile)
      },
      close: back,
    })
    if (this.flight) this.mounted.update(this.flight.pilot, this.flight.nextProfile)
  }

  private pilot(back: () => void, draft?: string, notice = '') {
    const { career } = this.options
    this.show('name', `<div class="deck-page">
      ${heading('Pilot', 'Flight profile')}
      <label class="deck-label" for="callsign">Callsign</label>
      <input id="callsign" type="text" maxlength="16" spellcheck="false" autocomplete="off" data-submit="save">
      ${statusLine}
      ${row('save', 'check', 'Save callsign')}
      <section class="deck-files" aria-label="Career files">
        <h3 class="deck-label">Career</h3>
        <p>${career.persistent
          ? 'This browser saves cash, ships and upgrades for this address. Export your career to use it on another device or server.'
          : 'Browser storage is off. Export your career before you reload or close this page.'}</p>
        <div>
          <button data-go="export">${icon('download')} Export career</button>
          <button data-go="import">${icon('upload')} Import career</button>
        </div>
        <input type="file" accept=".json,application/json" hidden>
        <p role="status"></p>
      </section>
    </div>`, {
      back,
      save: () => {
        const name = input.value.trim()
        if (!name) {
          this.error('Enter a callsign.')
          return
        }
        if (sanitizeCallsign(name) !== name) {
          this.error(/[<>]/.test(name) ? 'Remove the angle brackets from your callsign.' : 'Remove hidden characters from your callsign.')
          input.focus()
          return
        }
        this.options.onName(name)
        this.name = name
        back()
      },
      export: () => {
        try {
          const blob = new Blob([career.exportBackup()], { type: 'application/json' })
          const link = document.createElement('a')
          link.download = 'beltbreakers-career.json'
          link.href = URL.createObjectURL(blob)
          link.click()
          window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
          inform('Look for beltbreakers-career.json in your downloads.')
        } catch (error) {
          inform(error instanceof Error ? error.message : 'Could not export this career.')
        }
      },
      import: () => {
        inform('')
        picker.click()
      },
    })
    const input = this.root.querySelector<HTMLInputElement>('#callsign')!
    const picker = this.root.querySelector<HTMLInputElement>('input[type=file]')!
    const open = this.root.querySelector<HTMLButtonElement>('[data-go=import]')!
    const info = this.root.querySelector<HTMLElement>('.deck-files [role=status]')!
    const inform = (message: string) => {
      info.textContent = message
      if (message) info.scrollIntoView({ block: 'nearest' })
    }
    input.value = draft ?? this.name
    input.oninput = () => this.error('')
    if (draft !== undefined) open.focus()
    else if (!matchMedia('(pointer: coarse)').matches) input.select()
    inform(notice)
    picker.onchange = async () => {
      const file = picker.files?.[0]
      picker.value = ''
      if (!file || !picker.isConnected || open.disabled) return
      if (file.size > BACKUP_MAX_BYTES) {
        inform(`Choose a Beltbreakers backup of ${BACKUP_MAX_BYTES / 1024} KB or less.`)
        return
      }
      open.disabled = true
      try {
        const text = await file.text()
        if (!picker.isConnected) return
        const preview = career.previewBackup(text)
        if (preview.identical) inform('This file matches your current career.')
        else this.confirmCareer(preview, message => this.pilot(back, input.value, message))
      } catch (error) {
        if (picker.isConnected) inform(error instanceof Error ? error.message : 'Could not read the file.')
      } finally {
        open.disabled = false
      }
    }
  }

  private confirmCareer(preview: BackupPreview, back: (notice?: string) => void) {
    const { current, incoming } = preview
    const controller = new AbortController()
    const { signal } = controller
    // Use native buttons here. Hover must never redirect Enter from Cancel to Replace.
    this.show('restore', `<div class="deck-page">
      ${heading('Import career', 'Pilot', false)}
      <p>This file will replace your current career. Your callsign and settings stay the same.</p>
      <table class="deck-compare" aria-label="Career comparison">
        <thead><tr><th></th><th>Current</th><th>From file</th></tr></thead>
        <tbody>
          <tr><th>Cash</th><td>${formatCash(current.credits)}</td><td>${formatCash(incoming.credits)}</td></tr>
          <tr><th>Ships</th><td>${current.ships}</td><td>${incoming.ships}</td></tr>
          <tr><th>Upgrades</th><td>${current.upgrades}</td><td>${incoming.upgrades}</td></tr>
          <tr><th>Equipped</th><td>${FLEET[current.equipped].name}</td><td>${FLEET[incoming.equipped].name}</td></tr>
        </tbody>
      </table>
      <div class="deck-decision">
        <button data-go="back">${icon('back')} Cancel</button>
        <button data-go="replace">Replace career</button>
      </div>
    </div>`, {
      back: () => back(),
      replace: async () => {
        if (replace.disabled) return
        replace.disabled = true
        try {
          const restored = await preview.restore(signal)
          if (signal.aborted) return
          if (!restored) back('Your career changed. Import the file again to compare.')
          else back(this.options.career.persistent ? 'Career imported.' : 'Career imported until you reload or close this page.')
        } catch {
          if (!signal.aborted) back('Could not import this career.')
        }
      },
    })
    this.restoring = controller
    const replace = this.root.querySelector<HTMLButtonElement>('[data-go=replace]')!
    this.root.querySelector<HTMLButtonElement>('[data-go=back]')!.focus({ preventScroll: true })
  }

  multiplayer(code = '', error = '') {
    if (import.meta.env.MODE === 'pages') {
      this.show('multi', `
        <div class="deck-page">
          ${heading('Multiplayer', 'Server required')}
          <p>GitHub Pages supports single player. To play with friends, run the game server and share its address.</p>
          <p><a style="color:inherit" href="https://github.com/aeneasr/beltbreakers/tree/main/server" target="_blank" rel="noopener">Server setup instructions</a></p>
        </div>`, { back: () => this.home() })
      return
    }
    const back = () => this.multiplayer(input.value)
    this.show('multi', `
      ${this.pilotBar()}
      <div class="deck-page">
        ${heading('Multiplayer', `${TEAM_SIZE} vs ${TEAM_SIZE}  /  Peer to peer`)}
        <p>Your ship sets your team. Share the room code before launch. First team to <strong>${compactCash(CASH_LIMIT)}</strong> wins.</p>
        ${row('host', 'plus', 'Host match')}
        <label class="deck-label" for="room-code">Join a match</label>
        <div class="deck-join">
          <input id="room-code" data-submit="join" type="text" maxlength="6" autocomplete="off"
            autocapitalize="characters" spellcheck="false" aria-label="Room code" placeholder="Room code">
          <button data-go="join">Join ${icon('enter')}</button>
        </div>
        ${statusLine}
      </div>
      ${this.shipPicker()}`, {
      ...this.pilotActions(back),
      guide: () => this.guide(back),
      back: () => this.home(),
      host: () => this.launch('host', input.value),
      join: () => {
        if (!/^[A-Z0-9]{6}$/.test(input.value)) {
          this.options.sound('back')
          this.error('Enter the six characters of the room code.')
          input.focus()
          return
        }
        this.launch('join', input.value)
      },
    }, error)
    const input = this.root.querySelector<HTMLInputElement>('#room-code')!
    const updateCode = () => {
      input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
      input.closest('.deck-join')!.classList.toggle('ready', input.value.length === 6)
    }
    input.oninput = () => {
      updateCode()
      this.error('')
    }
    input.onpaste = event => {
      const invite = event.clipboardData?.getData('text/plain').match(/[?&]room=([A-Za-z0-9]{6})(?:&|#|$)/i)
      if (!invite) return
      event.preventDefault()
      input.value = invite[1]
      updateCode()
      this.error('')
    }
    input.value = code
    updateCode()
    if (code) input.focus()
  }

  pending(message: string) {
    if (this.root.dataset.screen !== 'pending') {
      this.show('pending', `<div class="deck-page">
        ${heading('Launching', 'Flight systems', false)}
        <p role="status" class="deck-wait"></p>
        ${row('back', 'close', 'Cancel')}
      </div>`, { back: () => this.options.onLeave() })
    }
    this.root.querySelector('p')!.textContent = message
  }

  waiting(state: MatchState, localId: number, mode: Mode, code?: string) {
    const host = mode === 'host'
    const ship = state.pilots[localId].ship
    const back = () => this.waiting(state, localId, mode, this.inviteCode)
    const leave = () => {
      if (!host) return this.options.onLeave()
      this.confirmLeave(back, true)
      this.preview = ship
    }
    this.show('waiting', `<div class="deck-page">
      <div>
        ${heading('Preflight', host ? 'Multiplayer  /  Room host' : 'Multiplayer  /  Guest', false)}
        <div class="deck-room" aria-live="polite"></div>
        ${statusLine}
      </div>
      <div>
        <div class="deck-roster">
          ${TEAMS.map((name, team) => `<section data-team="${team}">
            <h3>${teamIcon(team === 0 ? 0 : 1)}${name}<span aria-live="polite"></span></h3>
            <ul aria-label="${name} pilots"></ul>
          </section>`).join('')}
        </div>
        <p class="deck-fill">AI pilots fill open seats.</p>
        <nav class="deck-list">
          ${host ? row('start', 'single', 'Start match') : '<p class="deck-hold" role="status">Waiting for host</p>'}
          ${row('guide', 'controls', 'Flight guide')}
          ${row('leave', 'leave', 'Leave room')}
        </nav>
      </div>
    </div>`, {
      start: this.options.onStart,
      guide: () => { this.guide(back); this.preview = ship },
      leave, back: leave,
      copy: () => { if (this.inviteCode) void this.copyInvite(this.inviteCode) },
    })
    this.preview = ship
    this.inviteCode = undefined
    this.roster = { localId, names: [] }
    this.waitingUpdate(state, code)
  }

  waitingUpdate(state: MatchState, code?: string) {
    if (!this.roster) return
    this.roomCode(code ?? '')
    const { names, localId } = this.roster
    // The host can replace a bot in place. Compare seats, not frame identity.
    if (!state.pilots.some(p => names[p.id] !== (p.bot ? '' : p.name))) return
    for (const p of state.pilots) names[p.id] = p.bot ? '' : p.name
    this.root.querySelectorAll('.deck-roster section').forEach((section, team) => {
      const list = section.querySelector('ul')!
      const pilots = state.pilots.filter(p => p.team === team && !p.bot)
      // The local pilot is visible even when joining a full team in the last seat.
      pilots.sort((a, b) => Number(b.id === localId) - Number(a.id === localId))
      section.querySelector('h3 span')!.textContent = `${pilots.length} / ${TEAM_SIZE}`
      list.replaceChildren(...pilots.map(p => {
        const item = document.createElement('li')
        item.textContent = p.name
        if (p.id === localId) item.setAttribute('aria-current', 'true')
        return item
      }))
      list.tabIndex = list.scrollHeight > list.clientHeight ? 0 : -1
    })
  }

  private settings(back: () => void) {
    const { settings, onSettings, career } = this.options
    const percent = (n: number) => Math.round(n * 100)
    this.show('settings', `<div class="deck-page">
      ${heading('Settings', 'Flight systems')}
      <div class="deck-settings">
        ${range('volume', 'Master volume', percent(settings.volume))}
        ${range('music', 'Music', percent(settings.music))}
        <label>Soundtrack
          <select name="soundtrack">
            ${Object.keys(tracks).map(track => `<option>${track}</option>`).join('')}
          </select>
        </label>
        ${range('sensitivity', 'Sensitivity', percent(settings.sensitivity), 25, 250)}
        ${toggle('invertY', 'Invert vertical aim', settings.invertY)}
        ${toggle('cockpit', 'Cockpit view', settings.cockpit)}
        ${toggle('reducedMotion', 'Reduce motion', settings.reducedMotion)}
        <label>Graphics
          <select name="quality">
            <option value="auto">Auto</option>
            <option value="high">High</option>
            <option value="low">Low</option>
          </select>
        </label>
      </div>
      ${career.persistent ? '' : '<p>Browser storage is off. Your progress lasts until you reload or close this page.</p>'}
      <button class="deck-text" data-go="guide">${icon('controls')} Flight guide</button>
    </div>`, { back, guide: () => this.guide(() => this.settings(back)) })
    this.root.querySelector<HTMLSelectElement>('select[name=quality]')!.value = settings.quality
    this.root.querySelector<HTMLSelectElement>('select[name=soundtrack]')!.value = settings.soundtrack ?? defaultTrack
    this.root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach(input => {
      if (input instanceof HTMLInputElement && input.type === 'range') paintSlider(input)
      input.oninput = () => {
        let value: string | number | boolean = input.value
        if (input instanceof HTMLInputElement) {
          if (input.type === 'checkbox') value = input.checked
          else {
            paintSlider(input)
            value = Number(input.value) / 100
          }
        }
        onSettings({ ...settings, [input.name]: value })
        this.root.classList.toggle('deck-reduced', settings.reducedMotion)
      }
      input.onchange = () => this.options.sound('select')
    })
  }

  private guide(back: () => void, practice = false, error = '') {
    this.show('guide', `<div class="deck-page">
      ${heading('Flight guide', `${TEAM_SIZE} vs ${TEAM_SIZE}  /  ${MATCH_TIME / 60} min`)}
      ${practice ? `<button data-go="tutorial" class="deck-text">${icon('single')} Start tutorial</button>${statusLine}` : ''}
      <div class="deck-rules">
        <p>${goal} Spending never lowers your team total.</p>
        <p class="deck-touch">Drag to aim. Use the stick to fly. Release to brake. Hold Mine for the cutter or Pulse for ships. Tap the camera for cockpit radar.</p>
        <p>Mine within <strong>${RANGE} m</strong> from any zone. Final hits pay <strong>${compactCash(MINE_REWARD)}</strong>. Big rocks pay <strong>${compactCash(BIG_REWARD)}</strong> and split into <strong>${compactCash(CHIP_REWARD)}</strong> chips. Helpers get <strong>${compactCash(ASSIST_REWARD)}</strong>. Cutters damage ships. Pulses hit harder.</p>
        <p>Glowing <strong class="deck-rare">blue ore</strong> pays <strong>×${RARE_MULTIPLIER}</strong>. <strong>Hot zone rocks</strong>&nbsp;${hotMark} pay <strong>×2</strong>, even from outside. Together they pay <strong>×6</strong>. Blue ore returns on another rock in the same cluster.</p>
        <p class="deck-signal">
          <span aria-hidden="true">${icon('ore')}</span>
          <span>A gold cube by a diamond marks a miner.
            <svg aria-hidden="true" viewBox="0 -6 28 28" fill="none" stroke="#ff725e">
              <path d="M14 2l8 8-8 8-8-8Z M2 5v10M26 5v10"/>
            </svg> Red ticks mark your last attacker.</span>
        </p>
        <p>A rival’s bounty is <strong>${compactCash(bounty({ lifeMined: 0 }))}</strong> plus <strong>${compactCash(bounty({ lifeMined: 0 }))}</strong> per rock mined this life, up to <strong>${compactCash(bounty({ lifeMined: 4 }))}</strong>. They keep their cash.</p>
        <p>You relaunch in the No Man Zone. Follow the blue Combat zone marker.</p>
        <p class="deck-signal">
          <svg aria-hidden="true" viewBox="0 0 42 22" fill="#ff695b">
            <path d="M10 6v14M32 17V2" stroke="#ff695b" stroke-width="1.5" opacity=".65"/>
            <path d="M10 1l5 8H5ZM32 13l5 8H27Z"/>
          </svg>
          <span>On <strong>radar</strong>, up is forward. A ship above its line is higher. Below means lower.</span>
        </p>
        <p class="deck-signal">
          <svg aria-hidden="true" viewBox="0 0 42 22" fill="none" stroke="#ffb64b" stroke-width="2">
            <path d="M2 11h16" stroke-dasharray="2 3" opacity=".65"/>
            <circle cx="30" cy="11" r="9" stroke-dasharray="3.3 2.35"/>
          </svg>
          <span><strong>Hot bonus</strong> is extra cash here. <strong>Next</strong> and a dashed ring mark the stop 5s early.</span>
        </p>
        <p>${winPay} It stays out of the team total.</p>
        <p>Open the flight menu and select <strong>Hangar</strong>. Changes apply on your next launch.</p>
      </div>
      <dl class="deck-bindings">${flightKeys()}</dl>
    </div>`, { back, tutorial: () => this.startTutorial('guide') }, error)
  }

  pause(mode: Mode, code: string | undefined, flight: FlightRefit) {
    const solo = mode === 'solo'
    const back = () => this.pause(mode, this.inviteCode, flight)
    this.show('pause', `<div class="deck-page">
      ${heading(solo ? 'Paused' : 'Flight menu', solo ? 'Single player' : 'Multiplayer  /  Match in progress', false)}
      ${solo ? '' : '<div class="deck-room" aria-live="polite"></div>'}
      ${statusLine}
      <nav class="deck-list">
        ${row('resume', 'resume', 'Resume')}
        ${row('hangar', 'hangar', 'Hangar')}
        ${row('settings', 'settings', 'Settings')}
        ${row('guide', 'controls', 'Flight guide')}
        ${row('leave', 'leave', 'Leave match')}
        <div class="deck-refit" data-team="${flight.pilot.team}">
          <div class="deck-loadout" role="status">
            <span>Active <b class="deck-active"></b></span>
            <span hidden>Queued <b class="deck-queued"></b></span>
          </div>
          <p>Changes take effect on relaunch after a loss or in the next round.</p>
          <p>${this.options.career.persistent
            ? 'You keep your cash if you leave.'
            : 'You keep your cash until you reload or close this page.'}</p>
        </div>
      </nav>
    </div>`, {
      resume: this.options.onResume,
      back: this.options.onResume,
      hangar: () => this.hangar(back, {
        activeShip: flight.nextProfile.ship, teamLock: flight.pilot.team,
        flight: solo ? 'solo' : 'peer', guest: mode === 'join',
        onLoadout: profile => {
          flight.nextProfile = profile
          flight.onLoadout(profile)
        },
      }),
      settings: () => this.settings(back),
      guide: () => this.guide(back),
      leave: () => mode === 'host' ? this.confirmLeave(back) : this.options.onLeave(),
      copy: () => { if (this.inviteCode) void this.copyInvite(this.inviteCode) },
    })
    this.flight = flight
    if (!solo && flight.state) {
      this.race = new LiveRace()
      this.root.querySelector('.deck-head')!.append(this.race.element)
    }
    this.inviteCode = undefined
    this.flightUpdate(flight.pilot, flight.nextProfile, solo ? undefined : code ?? '', flight.state)
  }

  flightUpdate(pilot: Pilot, nextProfile: Profile, code?: string, state?: FlightRefit['state']) {
    const flight = this.flight
    if (!flight) return
    flight.pilot = pilot
    flight.nextProfile = nextProfile
    if (state) {
      flight.state = state
      this.race?.update(state)
    }
    this.roomCode(code)
    if (this.mounted) return this.mounted.update(pilot, nextProfile)
    if (this.root.dataset.screen !== 'pause') return
    const active = this.root.querySelector('.deck-active')!
    const queued = this.root.querySelector('.deck-queued')!
    const ship = FLEET[pilot.ship].name
    const next = pilot.ship !== nextProfile.ship ? FLEET[nextProfile.ship].name
      : sameLoadout(pilot, nextProfile) ? '' : 'Upgrades'
    if (active.textContent !== ship) active.textContent = ship
    if (queued.textContent !== next) {
      queued.textContent = next
      queued.parentElement!.hidden = !next
    }
  }

  private roomCode(code?: string) {
    if (this.inviteCode === code) return
    this.inviteCode = code
    const room = this.root.querySelector('.deck-room')
    if (!room) return
    this.error('')
    const host = location.hostname
    const loopback = host === '[::1]' || /^127(?:\.\d+){3}$/.test(host) || /(?:^|\.)localhost\.?$/.test(host)
    room.innerHTML = code ? `<section class="deck-invite">
      <span>Room <strong></strong></span>
      <button data-go="copy" class="deck-text">${icon('link')}<span>Copy invite</span></button>
    </section>
    ${loopback ? '<p class="deck-local"><strong>This link works only on this device.</strong> For LAN play, share the server’s LAN address and this room code.</p>' : ''}` : '<p>Invites unavailable</p>'
    if (code) room.querySelector('strong')!.textContent = code
  }

  private async copyInvite(code: string) {
    const url = new URL(location.pathname, location.origin)
    url.searchParams.set('room', code)
    const button = this.root.querySelector('.deck-invite button')!
    try {
      await navigator.clipboard.writeText(url.href)
      button.innerHTML = `${icon('check')}<span>Link copied</span>`
    } catch {
      if (!button.isConnected) return
      const input = document.createElement('input')
      input.type = 'text'
      input.readOnly = true
      input.value = url.href
      input.setAttribute('aria-label', 'Invite link')
      button.replaceWith(input)
      input.select()
      this.error('Copy the selected link or share the room code.')
    }
  }

  private confirmLeave(back: () => void, closeRoom = false) {
    this.show('leave', `<div class="deck-page">
      ${heading(closeRoom ? 'Close the room?' : 'End the match?', 'Room host', false)}
      <p>When the host leaves, all pilots disconnect.${closeRoom ? '' : ' Everyone keeps their cash.'}</p>
      ${row('back', 'back', 'Stay')}
      ${row('leave', 'leave', closeRoom ? 'Close room' : 'End match')}
    </div>`, { back, leave: () => this.options.onLeave() })
  }

  guests(count: number, ready: number) {
    const line = this.root.querySelector('.deck-guests')
    if (!line) return
    const summary = `${count} ${count === 1 ? 'guest' : 'guests'} · ${ready} ready`
    if (line.textContent !== summary) {
      line.textContent = summary
      const live = this.root.querySelector('.deck-board-status')
      if (live) live.textContent = summary
    }
  }

  // A purchase started during flight can finish after the final snapshot.
  nextFlight(ship: number) {
    if (!this.resultRefit) return
    this.resultRefit.activeShip = ship
    const label = this.root.querySelector<HTMLElement>('.deck-next')
    if (label) {
      const next = FLEET[ship]
      label.dataset.team = String(next.team)
      label.querySelector('strong')!.innerHTML = `${teamIcon(next.team)}${TEAMS[next.team]} / ${next.name}`
    }
    this.showReady(false)
  }

  private showReady(ready: boolean) {
    const toggle = this.root.querySelector('[data-go="ready"]')
    if (!toggle) return
    toggle.setAttribute('aria-pressed', String(ready))
    toggle.innerHTML = `${icon('check')}${ready ? 'Undo ready' : 'Ready'}${icon('enter')}`
  }

  // Keep the summary mounted underneath. Reading the standings must not
  // change Ready, the queued ship or the host's live count of connected guests.
  private showStandings(state: MatchState, localId: number, mode: Mode, teams: ReturnType<typeof teamStandings>[]) {
    const filter = state.pilots.some(p => !p.bot && p.id !== localId) && state.pilots.some(p => p.bot)
    const board = document.createElement('dialog')
    board.className = 'deck-board'
    board.setAttribute('aria-labelledby', 'deck-board-title')
    board.innerHTML = `
      <div class="deck-board-tools">
        <button class="deck-back">${icon('back')}Back</button>
        <span class="deck-board-status" role="status">${mode === 'join' ? 'The host can restart at any time.' : ''}</span>
        ${filter ? '<button class="deck-filter">Show AI</button>' : ''}
      </div>
      <h2 id="deck-board-title">Final standings</h2>
      <p>Team ranks include AI. Flight cash excludes personal win bonuses.</p>
      <div class="deck-ledger" tabindex="0" role="region" aria-label="Pilot standings"></div>`
    const ledger = board.querySelector<HTMLElement>('.deck-ledger')!
    for (const team of [0, 1] as const) {
      const table = document.createElement('table')
      table.dataset.team = String(team)
      table.ariaLabel = TEAMS[team] + ' standings'
      const rows = teams[team]
      table.innerHTML = `
        <thead>
          <tr><th colspan="7"><div>${teamIcon(team)}${TEAMS[team]}
            <span>${state.fractures[team]} mined</span>${formatCash(state.teamCash[team])}
          </div></th></tr>
          <tr><th>Pilot</th><th>Ship</th><th>Mined</th><th>Hot</th><th>Kills</th><th>Lost</th><th>Flight cash</th></tr>
        </thead>
        <tbody>${rows.map(({ pilot, rank, cash, bonus }) => {
          const role = pilot.id === localId ? 'You' : pilot.bot ? 'AI' : 'Peer'
          return `<tr data-role="${role}">
            <th scope="row"><div><b>#${rank}</b><bdi></bdi><small>${role}</small></div></th>
            <td data-label="Ship">${FLEET[pilot.ship].name}</td>
            <td data-label="Mined">${pilot.mined}</td><td data-label="Hot">${pilot.hotMined}</td>
            <td data-label="Kills">${pilot.kills}</td><td data-label="Lost">${pilot.deaths}</td>
            <td><strong>${formatCash(cash)}</strong>${bonus ? `<small>+${compactCash(bonus)} win</small>` : ''}</td>
          </tr>`
        }).join('')}
        ${rows.every(row => row.pilot.bot) ? '<tr class="deck-only-ai"><td colspan="7">All pilots on this team were AI.</td></tr>' : ''}
        </tbody>`
      // The final roster is authoritative. Never render remote callsigns as HTML.
      table.querySelectorAll('bdi').forEach((name, i) => { name.textContent = rows[i].pilot.name })
      ledger.append(table)
    }
    if (mode === 'host') board.querySelector('.deck-board-status')!.textContent = this.root.querySelector('.deck-guests')!.textContent
    const toggle = board.querySelector<HTMLButtonElement>('.deck-filter')
    ledger.classList.toggle('deck-humans', filter)
    if (toggle) toggle.onclick = () => {
      this.options.sound('select')
      toggle.textContent = ledger.classList.toggle('deck-humans') ? 'Show AI' : 'Hide AI'
      ledger.scrollTop = 0
    }
    board.querySelector<HTMLButtonElement>('.deck-back')!.onclick = () => board.close()
    board.onclose = () => {
      if (board.isConnected) this.options.sound('back')
      board.remove()
    }
    this.root.querySelector('.deck')!.append(board)
    board.showModal()
  }

  results(state: MatchState, localId: number, mode: Mode, nextShip = state.pilots[localId].ship,
    onLoadout?: Refit['onLoadout'], event?: GameEvent) {
    const pilot = state.pilots[localId]
    // Keep this round’s pilot and ship intact. Only the next round uses the refit.
    const refit = { activeShip: nextShip, teamLock: mode === 'solo' ? undefined : pilot.team, guest: mode === 'join', onLoadout }
    const back = () => this.results(state, localId, mode, refit.activeShip, onLoadout, event)
    const lead = state.teamCash[pilot.team] - state.teamCash[1 - pilot.team]
    const result = lead > 0 ? 'Victory' : lead < 0 ? 'Defeat' : 'Draw'
    // The final snapshot contains any personal win bonus in earned, never in teamCash.
    const standings = [teamStandings(state, 0), teamStandings(state, 1)]
    const { rank, bonus: victory } = standings[pilot.team].find(row => row.pilot.id === localId)!
    const finish = finishingAction(state, event)
    const teams = TEAMS.map((team, i) => `<tr data-team="${i}">
      <th scope="row"><span>${teamIcon(i === 0 ? 0 : 1)}${team}</span></th>
      <td>${state.fractures[i]}</td>
      <td>${formatCash(state.teamCash[i])}</td>
    </tr>`).join('')
    const complete = Math.max(...state.teamCash) >= CASH_LIMIT
    this.show('results', `<div class="deck-page">
      <div class="deck-outcome">
        ${heading(result, complete ? `${compactCash(CASH_LIMIT)} reached` : 'Time expired', false)}
        ${finish ? '<p class="deck-finish"></p>' : ''}
        <button class="deck-rank" data-team="${pilot.team}" data-go="standings" aria-label="Standings"
          aria-describedby="deck-rank" aria-haspopup="dialog" aria-keyshortcuts="S">
          <span id="deck-rank">Team rank #${rank}</span>
          <strong><kbd aria-hidden="true">S</kbd>Standings ${icon('next')}</strong>
        </button>
      </div>
      <table class="deck-final" aria-label="Team earnings">
        <thead><tr><th>Team</th><th>Mined</th><th>Cash</th></tr></thead>
        <tbody>${teams}</tbody>
      </table>
      <dl class="deck-stats" aria-label="Your flight">
        <div><dt>Mined</dt><dd>${pilot.mined}</dd></div>
        <div><dt>In hot zone</dt><dd>${pilot.hotMined}</dd></div>
        <div><dt>Kills</dt><dd>${pilot.kills}</dd></div>
        <div><dt>Lost</dt><dd>${pilot.deaths}</dd></div>
        <div><dt>You earned</dt><dd>+${formatCash(pilot.earned)}</dd></div>
      </dl>
      ${victory ? `<p class="deck-payout"><span class="deck-victory">Includes ${compactCash(victory)} personal win bonus</span></p>` : ''}
      <div class="deck-next">Next flight <strong></strong></div>
      <nav class="deck-list">
        ${mode === 'host' ? '<p class="deck-guests" role="status"></p>' : ''}
        ${mode === 'join' ? `<p class="deck-restart">The host can start the next round at any time.</p>
          ${row('ready', 'check', 'Ready')}` : row('replay', 'replay', 'Rematch')}
        ${row('hangar', 'hangar', 'Hangar')}
        ${row('home', 'leave', mode === 'solo' ? 'Main menu' : 'Leave room')}
      </nav>
    </div>`, {
      standings: () => this.showStandings(state, localId, mode, standings),
      replay: this.options.onRematch,
      ready: () => {
        if (!toggle) return
        const ready = toggle.getAttribute('aria-pressed') !== 'true'
        this.showReady(ready)
        this.options.onReady(ready)
      },
      hangar: () => {
        if (toggle?.getAttribute('aria-pressed') === 'true') this.options.onReady(false)
        if (toggle && !toggle.isConnected) return
        this.hangar(back, refit)
      },
      home: () => mode === 'host' ? this.confirmLeave(back, true) : this.options.onLeave(),
    })
    const toggle = this.root.querySelector('[data-go="ready"]')
    if (finish) {
      const line = this.root.querySelector<HTMLElement>('.deck-finish')!
      if (finish.kind === 'assist') {
        line.textContent = `${TEAMS[finish.team]} won on mining assists.`
      } else {
        const label = finish.kind === 'mine' ? 'Last cut' : 'Last bounty'
        const ore = finish.kind === 'mine' && finish.rare ? ' blue ore' : ''
        const mark = finish.kind === 'mine' && finish.hot ? ' ' + hotMark : ''
        line.innerHTML = `${label} · <bdi></bdi> · <strong>${compactCash(finish.cash)}${ore}${mark}</strong>`
        line.querySelector('bdi')!.textContent = finish.pilot.name
        line.dataset.team = String(finish.pilot.team)
      }
    }
    this.resultRefit = refit
    this.nextFlight(nextShip)
  }
}
