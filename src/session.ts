import { Quaternion } from 'three'
import { FLEET, sanitizeUpgrades } from './fleet'
import { hostRoom, joinRoom, type GuestRoom, type HostRoom } from './net'
import { idleInput, Simulation } from './sim'
import type { FlightInput, GameEvent, MatchState, Mode, Pilot, Profile, Vec3 } from './types'

const STEP = 1 / 60

function startRound(profile: Profile) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1
  const sim = new Simulation(seed)
  const id = sim.join(profile)
  if (id < 0) throw new Error('No pilot slot available.')
  return { sim, id }
}

type Local = { sim: Simulation; id: number; host?: HostRoom }
type Remote = { guest: GuestRoom }

export function sameLoadout(a: Profile, b: Profile) {
  const left = sanitizeUpgrades(a.upgrades)
  const right = sanitizeUpgrades(b.upgrades)
  return a.ship === b.ship && left.hull === right.hull && left.engine === right.engine
    && left.cutter === right.cutter && left.pulse === right.pulse
}

function poseBuffer(p: Pilot) {
  return { ...p, pos: { ...p.pos }, end: { ...p.end }, rot: { ...p.rot } }
}

function lerp(out: Vec3, from: Vec3, to: Vec3, t: number): Vec3 {
  if (t === 1) return Object.assign(out, to)
  out.x = from.x + (to.x - from.x) * t
  out.y = from.y + (to.y - from.y) * t
  out.z = from.z + (to.z - from.z) * t
  return out
}

/** A local match advances in fixed steps. Guests use the network's interpolated view. */
export class Session {
  private remainder = 0
  private lastResult?: number
  private guestFlight?: number
  private readonly previous: Pilot[] = []
  private readonly displayed: Pilot[] = []
  private readonly rotation = new Quaternion()
  private readonly next = new Quaternion()

  private constructor(
    readonly mode: Mode,
    private profile: Profile,
    private readonly source: Local | Remote,
  ) {}

  static async open(
    mode: Mode,
    profile: Profile,
    code: string,
    onClose: (reason: string) => void,
    signal: AbortSignal,
    onRoundEnd?: (state: MatchState, localId: number) => void,
    preflight = false,
  ): Promise<Session> {
    signal.throwIfAborted()
    if (mode === 'join') {
      let session: Session | undefined
      const guest = await joinRoom(code, profile, onClose, signal, (state, id) => {
        // Sending a refit can close a failed link synchronously. Settle the
        // final cash first, while this seat still belongs to the guest.
        onRoundEnd?.(state, id)
        // A hidden guest can miss a whole match between frames. Repeat an
        // unapplied choice before any Ready message on the same channel.
        if (session && !signal.aborted) {
          session.lastResult = state.seed
          if (!sameLoadout(state.pilots[id], session.profile)) session.refit(session.profile)
        }
      })
      session = new Session(mode, profile, { guest })
      return session
    }
    const local: Local = startRound(profile)
    if (mode === 'host') local.host = await hostRoom(local.sim, onClose, signal, preflight)
    return new Session(mode, profile, local)
  }

  get code() {
    return 'guest' in this.source ? this.source.guest.code : this.source.host?.code
  }

  get waiting() {
    return 'guest' in this.source ? this.source.guest.waiting : !!this.source.host?.waiting
  }

  start() {
    if ('host' in this.source) this.source.host?.start()
  }

  get guestCount() {
    return 'host' in this.source ? this.source.host?.guestCount ?? 0 : 0
  }

  get readyCount() {
    return 'host' in this.source ? this.source.host?.readyCount ?? 0 : 0
  }

  setReady(ready: boolean) {
    if ('guest' in this.source && !this.state.left) this.source.guest.setReady(ready)
  }

  get state(): MatchState {
    return 'guest' in this.source ? this.source.guest.state : this.source.sim.state
  }

  get localId() {
    return 'guest' in this.source ? this.source.guest.localId : this.source.id
  }

  get pilot() {
    return this.state.pilots[this.localId]
  }

  advance(dt: number, input: FlightInput | null, paused: boolean): GameEvent[] {
    if (this.waiting) return []
    if ('guest' in this.source) {
      const { guest } = this.source
      if (this.state.left && this.guestFlight !== this.state.seed) {
        // A quick rematch can beat the reliable refit message. Submit it
        // with the new seed so it takes effect on the next natural return.
        this.guestFlight = this.state.seed
        if (this.lastResult !== undefined && !sameLoadout(this.pilot, this.profile)) {
          guest.setProfile(this.profile)
        }
      }
      return guest.update(paused ? null : input, dt)
    }
    const { sim, id, host } = this.source
    if ((!host && paused) || sim.state.left <= 0) return []

    // Hidden host tabs receive infrequent timer callbacks. Bound catch-up to avoid
    // spending minutes replaying a laptop sleep when the page becomes visible.
    this.remainder += Math.min(dt, 2)
    const count = Math.floor((this.remainder + 1e-9) / STEP)
    this.remainder = Math.max(0, this.remainder - count * STEP)
    const events: GameEvent[] = []
    for (let i = 0; i < count && sim.state.left > 0; i++) {
      if (i === count - 1) {
        for (const p of sim.state.pilots) {
          const prev = this.previous[p.id] ??= poseBuffer(p)
          Object.assign(prev.pos, p.pos)
          Object.assign(prev.end, p.end)
          Object.assign(prev.rot, p.rot)
          prev.bank = p.bank
          prev.target = p.target
          prev.respawn = p.respawn
          prev.bot = p.bot
        }
      }
      sim.input(id, paused || !input ? idleInput(this.pilot) : input)
      const batch = sim.step(STEP)
      host?.publish(batch)
      events.push(...batch)
    }
    return events
  }

  /** Reuse the two pose buffers. The returned view is valid for this frame only. */
  view(): MatchState {
    const state = this.state
    if (!this.previous.length || state.left <= 0) return state
    const alpha = this.remainder / STEP
    for (const p of state.pilots) {
      const prev = this.previous[p.id]
      const shown = this.displayed[p.id] ??= poseBuffer(p)
      const { pos, end, rot } = shown
      Object.assign(shown, p)
      // Do not blend different lives or different occupants of one seat.
      const t = p.respawn || prev.respawn || p.bot !== prev.bot ? 1 : alpha
      shown.pos = lerp(pos, prev.pos, p.pos, t)
      shown.end = lerp(end, prev.end, p.end, p.target === prev.target ? t : 1)
      shown.bank = prev.bank + (p.bank - prev.bank) * t
      const q = this.rotation.copy(prev.rot).slerp(this.next.copy(p.rot), t)
      rot.x = q.x
      rot.y = q.y
      rot.z = q.z
      rot.w = q.w
      shown.rot = rot
    }
    return { ...state, pilots: this.displayed }
  }

  get nextShip() {
    return this.profile.ship
  }

  get nextProfile() {
    return this.profile
  }

  refit(profile: Profile, seed = this.state.seed) {
    const active = this.state.left > 0
    const ship = FLEET[profile.ship]
    if (this.waiting || !Number.isInteger(profile.ship) || !ship) return false
    if ((active || this.mode !== 'solo') && ship.team !== this.pilot.team) return false
    // A storage lock can release after a rematch. Accept the previous
    // round's purchase until the pilot makes a newer choice in this one.
    if (seed !== this.state.seed && !(active && seed === this.lastResult)) return false
    const next = { name: this.profile.name, ship: profile.ship, upgrades: sanitizeUpgrades(profile.upgrades) }
    if (active && 'sim' in this.source && !this.source.sim.queueRefit(this.localId, next)) return false
    if (active && seed === this.state.seed) this.lastResult = undefined
    this.profile = next
    if ('guest' in this.source) {
      this.guestFlight = this.state.seed
      this.source.guest.setProfile(next)
    }
    return true
  }

  rematch() {
    if ('guest' in this.source || this.state.left) return
    const round = startRound(this.profile)
    this.lastResult = this.state.seed
    this.source.sim = round.sim
    this.source.id = round.id
    this.remainder = 0
    this.previous.length = this.displayed.length = 0
    this.source.host?.restart(round.sim)
  }

  close() {
    if ('guest' in this.source) this.source.guest.close()
    else this.source.host?.close()
  }
}
