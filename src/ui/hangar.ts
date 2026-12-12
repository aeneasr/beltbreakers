import { CAREER_KEY, compactCash, formatCash, shipPrice, upgradePrice, type Career } from '../economy'
import { ASSIST_REWARD, FLEET, MAX_LEVEL, MINE_REWARD, TEAMS, VICTORY_REWARD, effectiveStats } from '../fleet'
import type { Pilot, Profile, Team, Upgrades } from '../types'
import { icon, teamIcon } from './icons'
import './hangar.css'

interface HangarOptions {
  career: Career
  teamLock?: Team
  activeShip?: number
  guest?: boolean
  flight?: 'solo' | 'peer'
  race?: HTMLElement
  onChange?(ship: number): void
  onSaved?(): void
  cockpit(active: boolean): void
  preview(ship: number): void
  close(): void
  sound(action: 'hover' | 'select' | 'back' | 'purchase'): void
}

// One half of each hull in plan view. Wide cuts keep the gaps between engines
// and the livery visible when the real silhouettes shrink to phone size.
const plans = {
  kestrel: ['M0 -21H3L4 -40 10 -21 17 -8 35 15 37 21 29 30 20 35 14 33 12 39H3V33H0Z', 'M10 -20L35 15 37 21 27 16 15 0Z'],
  swift: ['M0 -40L4 -17 14 -11 15 -16H21L23 -12 22 39H13L12 14 5 18 2 32H0ZM5 -6V3H13V-6Z', 'M14 -9H23V-3H14ZM13 19H22V25H13Z'],
  mantis: ['M0 -15L4 -20 4 -39H8V-24H12L13 -32H21L25 -21 24 31 22 39H8L7 29 0 32Z', 'M13 -32H21L24 -24H12ZM11 15H24V22H11Z'],
  bastion: ['M0 -40H6L10 -34 11 -18 18 -20 22 -13 23 -4 31 3 28 11 22 15 22 34 20 39H10V35H0Z', 'M0 -40H4V-16H0ZM11 -18L18 -20 22 -13H11ZM12 20H22V25H12Z'],
  wraith: ['M0 -39L8 -14 13 0 20 -4 28 2 34 3 33 -16 41 -1 39 18 34 26 17 27 15 37 5 39 3 32H0Z', 'M9 -9L17 2 20 0 35 9 25 7 15 9Z'],
  talon: ['M0 -30L8 -11 10 4Q38 -5 25 -40Q57 0 21 30L23 22 11 22 10 39H3V32H0Z', 'M12 5Q33 -3 30 -28Q39 -3 16 10Z'],
  reaver: ['M0 -11L6 -6 8 -23 13 -39 20 -23 22 -5 27 7 24 19 21 22 20 39H9L7 30 0 33Z', 'M9 -14L13 -29 20 -18 18 -7 9 1ZM10 10L20 2 20 11 10 17Z'],
  onyx: ['M0 -40H2L17 -26 28 -4 35 6 32 19 27 24 26 37H15L12 33H8L6 40H0Z', 'M9 -21L27 -5 32 4 17 -2 9 -10Z'],
}

const description: Record<string, string> = {
  Vanguard: 'Balanced thrust, armor and mining power.',
  Interceptor: 'Fast turns and strong pulses. Light armor.',
  Miner: 'Strongest cutter. Lowest pulse damage.',
  Heavy: 'Heavy armor and shields. Slow turns.',
}

function silhouette(id: string) {
  const [outline, trim] = plans[id as keyof typeof plans]
  const half = `<path d="${outline}" fill="currentColor"/><path d="${trim}" fill="var(--hg-paint)"/>`
  return `<svg class="hg-plan" viewBox="-45 -43 90 86" aria-hidden="true">
    ${half}<g transform="scale(-1 1)">${half}</g>
    <path d="M0 -11 3 -5V2H-3V-5ZM-1 6H1V15H-1Z" fill="var(--ink)"/>
  </svg>`
}

const lock = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
  <rect x="4" y="8" width="12" height="10" rx="1"/><path d="M6 8V6a4 4 0 0 1 8 0v2"/>
</svg>`

const systems = {
  hull: { name: 'Armor', stats: ['hull', 'shield'] },
  engine: { name: 'Engine', stats: ['speed', 'turn'] },
  cutter: { name: 'Cutter', stats: ['mining'] },
  pulse: { name: 'Pulse', stats: ['combat'] },
} as const
type Part = keyof Upgrades
type Stat = typeof systems[Part]['stats'][number]
const parts = Object.keys(systems) as Part[]
const labels = { hull: 'Hull', shield: 'Shield', speed: 'Speed', turn: 'Turn', mining: 'Mining', combat: 'Combat' }

const full = { hull: MAX_LEVEL, engine: MAX_LEVEL, cutter: MAX_LEVEL, pulse: MAX_LEVEL }
const peak = FLEET.map(({ name }, ship) => effectiveStats({ ship, name, upgrades: full }))
const units = { hull: '', shield: '', speed: ' m/s', turn: '°/s', mining: '%', combat: '%' }

function statValue(stat: Stat, value: number) {
  switch (stat) {
    case 'turn': return Math.round(value * 180 / Math.PI)
    case 'speed': return +value.toFixed(1)
    case 'mining':
    case 'combat': return Math.round(value * 100)
    default: return value
  }
}

function statMeters(ship: number, upgrades: Upgrades) {
  const current = effectiveStats({ ship, upgrades, name: FLEET[ship].name })
  return parts.flatMap(part => systems[part].stats.map(key => {
    const max = Math.max(...peak.map(model => model[key]))
    return `<div class="hg-meter">
      <span>${labels[key]}</span>
      <i aria-hidden="true" style="--base:${FLEET[ship][key] / max * 100}%;--level:${current[key] / max * 100}%"></i>
      <strong>${statValue(key, current[key])}${units[key]}</strong>
    </div>`
  })).join('')
}

function changes(ship: number, upgrades: Upgrades, part: Part) {
  const now = effectiveStats({ ship, name: FLEET[ship].name, upgrades })
  const next = effectiveStats({ ship, name: now.name, upgrades: { ...upgrades, [part]: upgrades[part] + 1 } })
  return systems[part].stats.map(key => {
    const label = key === 'combat' ? 'Ship damage' : labels[key]
    return `<span>${label} <b>${statValue(key, now[key])}</b> → <em>${statValue(key, next[key])}${units[key]}</em></span>`
  }).join('')
}

function workshop(ship: number, upgrades: Upgrades, balance: number) {
  return parts.map(part => {
    const level = upgrades[part]
    const price = upgradePrice(level)
    return `<button data-action="${part}" class="hg-part" ${price && price <= balance ? '' : 'disabled'}>
      <span>${systems[part].name}</span>
      <span class="hg-pips" role="img" aria-label="Level ${level} of ${MAX_LEVEL}">
        ${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < level ? 'filled' : ''}"></i>`).join('')}
      </span>
      <strong>${price ? compactCash(price) : 'Max'}</strong>
      <span class="hg-changes">${price ? changes(ship, upgrades, part) : 'Fully upgraded'}</span>
    </button>`
  }).join('')
}

function controls(ship: number, tuning: boolean, career: Career, equipped: boolean) {
  if (tuning) return `<button class="hg-action" data-action="details">${icon('back')} Ship details</button>`
  if (!career.owned(ship)) {
    const cost = shipPrice(ship)
    return `<button class="hg-action hg-primary" data-action="buy" ${cost <= career.credits ? '' : 'disabled'}>
      ${lock} Buy ${FLEET[ship].name}<strong>${compactCash(cost)}</strong>
    </button>`
  }
  return `${equipped ? '' : `<button class="hg-action hg-primary" data-action="equip">Equip ${icon('enter')}</button>`}
    <button class="hg-action ${equipped ? 'hg-primary' : ''}" data-action="upgrades">${icon('plus')} Upgrades</button>`
}

function teamSelector(team: Team, locked?: string) {
  if (locked) return `<div class="hg-locked">
    <span>${teamIcon(team)}${TEAMS[team]} ${lock}</span>
    <small>${locked}</small>
  </div>`
  return `<div class="hg-teams">
    ${TEAMS.map((title, i) => `<button data-action="team-${i}" aria-pressed="${team === i}">${teamIcon(i as Team)}${title}</button>`).join('')}
  </div>`
}

const formation = TEAMS.map((_, team) => FLEET.flatMap((model, i) => model.team === team ? [i] : []))
const fleetOrder = formation.flat()

function cockpitControls(ship: number, owned: boolean, warning: string) {
  const { team, name } = FLEET[ship]
  return `<header class="hg-cabin">
    <button data-action="view" aria-keyshortcuts="V Escape">${icon('back')} Hangar <kbd aria-hidden="true">V</kbd></button>
    <nav aria-label="Cockpits">
      <button data-action="prev" aria-label="Previous cockpit" aria-keyshortcuts="ArrowLeft">${icon('back')}</button>
      <div aria-live="polite">
        ${teamIcon(team)}
        <span><small>${TEAMS[team]}</small>${name}</span>
        ${owned ? '' : lock}
      </div>
      <button data-action="next" aria-label="Next cockpit" aria-keyshortcuts="ArrowRight">${icon('next')}</button>
    </nav>${warning}
  </header>`
}

export function mountHangar(root: HTMLElement, options: HangarOptions) {
  const { career, preview, sound, close, teamLock, flight, race } = options
  career.refresh()
  // Another tab can have a different team. A rematch keeps this room's seat.
  let equipped = options.activeShip ?? career.equipped
  if (teamLock !== undefined && FLEET[equipped]?.team !== teamLock) equipped = formation[teamLock][0]
  let current = equipped
  let lost = false
  let credits = career.credits
  let persistent = career.persistent
  let feedback = ''
  const mark = flight ? 'Next launch' : 'Equipped'
  let ship = equipped
  let tuning = false
  let inside = false
  let refreshQuote: (() => boolean) | undefined
  const life = new AbortController()
  const view = document.createElement('section')
  view.className = race ? 'hangar hg-live' : 'hangar'
  view.ariaLabel = 'Hangar'
  root.replaceChildren(view)

  function risk() {
    return lost ? 'Match live · Waiting to relaunch' : 'Match live · Your ship is vulnerable'
  }

  function warning() {
    return flight === 'peer' ? `<b class="hg-warning">${risk()}</b>` : ''
  }

  function exterior(notice: string) {
    const { name, team, role } = FLEET[ship]
    const locked = flight ? `${lost ? 'Lost' : 'Current'} · ${FLEET[current].name}`
      : options.guest ? 'The host can restart at any time.' : 'Team locked'
    if (!career.owned(ship)) tuning = false
    const levels = career.upgrades(ship)
    const needsCash = tuning && parts.some(k => upgradePrice(levels[k]) > career.credits)
      || !career.owned(ship) && shipPrice(ship) > career.credits
    let tip = ''
    if (needsCash) {
      tip = `Standard rock +${compactCash(MINE_REWARD)} · Assist +${compactCash(ASSIST_REWARD)}<br>
        Win bonus +${compactCash(VICTORY_REWARD)} if you earned cash.`
    } else if (!tuning && teamLock === undefined && FLEET[equipped].team !== team && career.owned(ship)) {
      tip = `Equip ${name} to fly for ${TEAMS[team]}.`
    }
    return `
      <header class="hg-top">
        <button data-action="back">${icon('back')} Back</button>
        <h1>Hangar</h1>
        <div class="hg-balance">${icon('credits')}<span>${formatCash(career.credits)}</span></div>
        <button data-action="view" aria-keyshortcuts="V">${icon('pilot')} Cockpit <kbd aria-hidden="true">V</kbd></button>
        ${flight ? `<div class="hg-flight">${warning()}Changes apply on relaunch or next round.</div>` : ''}
        ${career.persistent ? '' : '<small>Storage is off. Export your career before you reload or close this page.</small>'}
      </header>
      <div class="hg-dock">
        <section class="hg-models" aria-label="Ships">
          <div class="hg-rotate">
            <svg viewBox="0 0 30 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M18 12C24 11.6 29 10 29 7C29 0 1 0 1 7Q1 11 13 12M9 8L13 12 8 15"/>
            </svg>
            Drag to rotate <span>or</span> <kbd>A</kbd><kbd>D</kbd>
          </div>
          <div class="hg-rail">
            ${formation[team].map(i => `
              <button data-action="ship-${i}" class="${i === equipped ? 'hg-equipped' : ''}"
                aria-pressed="${ship === i}" aria-label="${FLEET[i].name}${i === equipped ? ', ' + mark.toLowerCase() : career.owned(i) ? '' : ', locked'}">
                ${silhouette(FLEET[i].id)}${FLEET[i].name}
                ${i === equipped ? icon('check') : career.owned(i) ? '' : lock}
              </button>`).join('')}
          </div>
        </section>
        <section class="hg-profile" aria-label="Ship details">
          ${teamSelector(team, teamLock === undefined ? undefined : locked)}
          <div class="hg-id" aria-live="polite">
            <div class="hg-class">${role}
              ${ship === equipped ? `<span>${icon('check')} ${mark}</span>` : ''}
            </div>
            <h2>${name}</h2>
            <p>${tuning ? 'Upgrades apply to this ship only.' : description[role]}</p>
          </div>
          <div class="${tuning ? 'hg-workshop' : 'hg-spec'}">
            ${tuning ? workshop(ship, levels, career.credits) : statMeters(ship, levels)}
          </div>
          <div class="hg-tools">
            <div class="hg-options">${controls(ship, tuning, career, ship === equipped)}</div>
            <p role="status">${notice || tip}</p>
          </div>
        </section>
      </div>`
  }

  function showRace() {
    if (race) view.querySelector('.hg-flight, .hg-cabin .hg-warning')?.before(race)
  }

  function draw(focus?: string, notice = '') {
    credits = career.credits
    persistent = career.persistent
    feedback = notice
    view.dataset.team = String(FLEET[ship].team)
    view.classList.toggle('hg-inside', inside)
    const model = FLEET[ship].name + (inside ? ' cockpit' : '')
    view.innerHTML = `<div class="hg-preview" role="status">
        <span>Loading ${model}…</span>
        <span>${model} preview unavailable</span>
      </div>${inside ? cockpitControls(ship, career.owned(ship), warning()) : exterior(notice)}`
    showRace()
    const selected = view.querySelector<HTMLButtonElement>(`[data-action="${focus}"]:enabled`)
      ?? view.querySelector<HTMLButtonElement>('.hg-cabin [data-action="view"], .hg-primary:enabled, .hg-part:enabled, .hg-action:enabled')
      ?? view.querySelector<HTMLButtonElement>('.hg-rail [aria-pressed=true]')
    selected?.focus({ preventScroll: true })
  }

  async function commit(change: Promise<boolean>, focus: string, notice: string, action: 'equip' | 'buy' | 'upgrade') {
    view.inert = true
    let ok = false
    try {
      ok = await change
      if (!ok) notice = 'Balance or inventory changed. Check the price again.'
    } catch {
      notice = 'Could not save the change. Try again.'
    } finally {
      view.inert = false
    }
    if (ok && action === 'equip') equipped = ship
    // The host may have launched while this purchase waited for storage.
    // Deliver the chosen loadout to its match even if the panel has closed.
    if (ok && action !== 'buy' && ship === equipped) options.onChange?.(equipped)
    if (life.signal.aborted) {
      if (ok) options.onSaved?.()
      return
    }
    sound(ok ? (action === 'equip' ? 'select' : 'purchase') : 'back')
    draw(focus, notice)
  }

  function ask(part?: Part) {
    const { name } = FLEET[ship]
    const levels = career.upgrades(ship)
    const price = part ? upgradePrice(levels[part]) : shipPrice(ship)
    const prompt = document.createElement('dialog')
    prompt.className = 'hg-quote'
    prompt.setAttribute('aria-labelledby', 'hg-title')
    const effect = part === 'pulse' ? 'The cutter and pulses do more damage to ships.'
      : !part && flight ? 'Equip after purchase to use this ship on the next launch.' : ''
    if (effect) prompt.setAttribute('aria-describedby', 'hg-effect')
    prompt.innerHTML = `<form method="dialog">
      <div class="hg-class">${part ? `${name} / Level ${levels[part] + 1}` : TEAMS[FLEET[ship].team]}</div>
      <h2 id="hg-title">${part ? `Upgrade ${systems[part].name}` : `Buy ${name}`}?</h2>
      ${part ? `<div class="hg-changes">${changes(ship, levels, part)}</div>` : ''}
      ${effect ? `<div id="hg-effect">${effect}</div>` : ''}
      ${warning()}
      <p aria-live="polite">Balance after purchase <strong>${formatCash(career.credits - price)}</strong></p>
      <div class="hg-options">
        <button class="hg-action" value="cancel" autofocus>Cancel</button>
        <button class="hg-action hg-primary" value="buy">Buy · ${formatCash(price)}</button>
      </div>
    </form>`
    view.append(prompt)
    if (race) prompt.querySelector('.hg-warning')?.before(race)
    prompt.showModal()
    // A mining assist or an open second tab can change the balance.
    // Keep this offer open while it still buys exactly what the player saw.
    let updated = false
    refreshQuote = () => {
      const available = part ? career.owned(ship) && career.upgrades(ship)[part] === levels[part] : !career.owned(ship)
      if (!available || career.credits < price) return false
      view.querySelector('.hg-balance span')!.textContent = formatCash(career.credits)
      view.querySelectorAll('.hg-warning').forEach(label => { label.textContent = risk() })
      prompt.querySelector('p strong')!.textContent = formatCash(career.credits - price)
      updated = true
      return true
    }
    prompt.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const choice = event.key === 'ArrowRight' ? 'buy' : 'cancel'
        prompt.querySelector<HTMLButtonElement>(`[value="${choice}"]`)?.focus()
      }
    })
    prompt.addEventListener('close', () => {
      if (life.signal.aborted || !view.contains(prompt)) return
      refreshQuote = undefined
      prompt.remove()
      showRace()
      if (prompt.returnValue !== 'buy') {
        if (updated) draw(part ?? 'buy')
        return sound('back')
      }
      if (part) {
        const level = levels[part] + 1
        const label = systems[part].name
        const notice = !flight ? `${label} upgraded to level ${level}.`
          : ship === equipped ? `${label} level ${level} ready for next launch.`
          : `${label} level ${level} installed. Equip ${name} to use it.`
        commit(career.upgrade(ship, part, levels[part]), part, notice, 'upgrade')
      } else {
        commit(career.buy(ship), 'equip', `${name} purchased. Equip ${flight ? 'for next launch' : 'to fly'}.`, 'buy')
      }
    }, { once: true })
  }

  function act(action: string, arrow = false) {
    if (view.inert || refreshQuote) return
    if (action === 'view') {
      inside = !inside
      options.cockpit(inside)
      sound(inside ? 'select' : 'back')
      return draw('view')
    }
    if (action === 'back') {
      sound('back')
      preview(equipped)
      return close()
    }
    if (action === 'equip') {
      commit(career.equip(ship), 'upgrades', `${FLEET[ship].name} ${flight ? 'ready for next launch' : 'equipped'}.`, 'equip')
      return
    }
    sound(action === 'details' ? 'back' : 'select')
    if (action === 'buy') return ask()
    if (parts.includes(action as Part)) return ask(action as Part)
    if (action === 'upgrades' || action === 'details') {
      tuning = action === 'upgrades'
      return draw()
    }
    const teamShips = formation[FLEET[ship].team]
    if (action === 'next' || action === 'prev') {
      // The full-screen viewer can cycle through unowned ships, too.
      const available = inside && teamLock === undefined ? fleetOrder : teamShips
      const i = available.indexOf(ship) + (action === 'prev' ? -1 : 1)
      ship = available[(i + available.length) % available.length]
    } else {
      const [kind, index] = action.split('-')
      ship = kind === 'team' ? formation[Number(index)][teamShips.indexOf(ship)] : Number(index)
    }
    tuning = false
    preview(ship)
    draw(arrow ? undefined : action)
  }

  view.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]:enabled')
    if (button) act(button.dataset.action!)
  })
  view.addEventListener('pointerover', event => {
    const button = (event.target as Element).closest('button:enabled')
    if (button && event.pointerType === 'mouse' && !(event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) sound('hover')
  })
  window.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || view.inert || refreshQuote) return
    const { key } = event
    if (event.code === 'KeyV' || (inside && key === 'Escape')) {
      event.preventDefault()
      if (!event.repeat) act('view')
    } else if (key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) act(tuning ? 'details' : 'back')
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault()
      act(key === 'ArrowLeft' ? 'prev' : 'next', !inside)
    } else if (teamLock === undefined && (key === 'ArrowUp' || key === 'ArrowDown')) {
      event.preventDefault()
      act(`team-${1 - FLEET[ship].team}`, true)
    }
  }, { signal: life.signal })
  // A live peer can earn an assist, lose a ship or relaunch while inspecting a hull.
  // Keep the preview and any valid purchase offer open through those changes.
  function update(pilot?: Pick<Pilot, 'ship' | 'respawn'>, nextProfile?: Profile) {
    if (life.signal.aborted || view.inert) return
    const active = flight && pilot ? pilot.ship : current
    const waiting = flight && pilot ? pilot.respawn > 0 : lost
    const next = nextProfile?.ship ?? (options.activeShip === undefined ? career.equipped : equipped)
    if (flight && pilot && active === current && waiting === lost && next === equipped
      && credits === career.credits && persistent === career.persistent) return
    if (active !== current || waiting !== lost || next !== equipped) feedback = ''
    current = active
    lost = waiting
    if (teamLock === undefined || FLEET[next]?.team === teamLock) equipped = next
    if (refreshQuote?.()) {
      credits = career.credits
      persistent = career.persistent
      return
    }
    const focus = (document.activeElement as HTMLElement)?.dataset.action
    const dock = view.querySelector('.hg-dock')?.scrollTop
    const profile = view.querySelector('.hg-profile')?.scrollTop
    const notice = refreshQuote ? 'Balance or inventory changed. Check the price again.' : feedback
    refreshQuote = undefined
    draw(focus, notice)
    if (dock) view.querySelector('.hg-dock')!.scrollTop = dock
    if (profile) view.querySelector('.hg-profile')!.scrollTop = profile
  }
  window.addEventListener('storage', event => {
    if (event.key !== CAREER_KEY && event.key !== null) return
    career.refresh()
    update()
  }, { signal: life.signal })
  preview(ship)
  draw()
  function unmount() {
    life.abort()
    view.querySelector('dialog')?.close()
    if (inside) options.cockpit(false)
    view.remove()
  }
  return { close: unmount, update }
}
