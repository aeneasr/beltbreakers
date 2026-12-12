import { Quaternion } from 'three'
import { MATCH_TIME } from '../fleet'
import { aim } from '../sim/aim'
import { integrateFlight } from '../sim/flight'
import { positionChips } from '../sim/split'
import type { FlightInput, MatchState, Pilot, Vec3 } from '../types'
import { inputPacket, readSnapshot, type slotInfo } from './protocol'

const STEP = 1 / 60

function lerp(position: Vec3, goal: Vec3, amount: number, velocity?: Vec3, age = 0) {
  position.x += (goal.x + (velocity?.x ?? 0) * age - position.x) * amount
  position.y += (goal.y + (velocity?.y ?? 0) * age - position.y) * amount
  position.z += (goal.z + (velocity?.z ?? 0) * age - position.z) * amount
}

function integrate(pilot: Pilot, input: FlightInput, dt: number) {
  // Subdivide long frames like the authoritative fixed-step simulation.
  while (dt > 1e-6) {
    const step = Math.min(dt, STEP)
    integrateFlight(pilot, input, step)
    dt -= step
  }
}

/** Smooth motion on the guest. The host decides damage, respawns and cash. */
export class Timeline {
  readonly state: MatchState
  readonly localId: number
  private latest: MatchState
  private rotation = new Quaternion()
  private goal = new Quaternion()
  private seq = 0
  private elapsed = 0
  private lastFrame = 0
  private remoteTime = 0
  private inputOffset?: number
  private commands: { seq: number, input: FlightInput, start: number, sent: number }[] = []

  constructor(world: MatchState, localId: number) {
    this.localId = localId
    this.latest = world
    this.state = { ...world, pilots: structuredClone(world.pilots) }
  }

  // The rendered clock can be ahead of the latest confirmed rewards.
  get confirmedTime() { return this.latest.time }

  setSlot(id: number, entry: ReturnType<typeof slotInfo>, waiting: boolean) {
    Object.assign(this.latest.pilots[id], entry)
    // No new snapshot arrives while the lobby clock is stopped.
    if (waiting) Object.assign(this.state.pilots[id], entry)
  }

  receive(data: ArrayBuffer) {
    const ack = readSnapshot(data, this.latest, this.localId)
    if (ack === undefined) return
    this.elapsed = 0
    const { time, left } = this.state
    const first = time < 0
    // Keep motion continuous when consecutive updates arrive in a burst.
    const gap = this.latest.time - this.remoteTime
    if (first || Math.abs(gap) > 0.3) this.remoteTime = this.latest.time
    else this.remoteTime += gap * 0.1
    Object.assign(this.state, this.latest, { pilots: this.state.pilots })
    if (!first && this.latest.left) {
      // Jitter must not reverse the clock or repeat a timed cue.
      this.state.time = Math.max(time, this.latest.time)
      this.state.left = Math.min(left, this.latest.left)
    }
    for (const p of this.latest.pilots) {
      const shown = this.state.pilots[p.id]
      // Jump directly to a new life. Never fly through the field to get to the spawn point.
      if (first || !this.latest.left || p.respawn || shown.respawn || p.deaths !== shown.deaths
        || p.bot !== shown.bot || p.ship !== shown.ship) {
        this.state.pilots[p.id] = structuredClone(p)
        if (p.id === this.localId) this.commands.length = 0
        continue
      }
      const { pos, rot, vel, end, bank } = shown
      if (shown.target !== p.target) Object.assign(end, p.end)
      Object.assign(shown, p, { pos, rot, vel, end, bank })
    }
    const local = this.latest.pilots[this.localId]
    if (!this.commands.length) return
    const from = this.commands.findIndex(c => c.seq === ack)
    // Replay from launch until the first input of this life reaches the host.
    const stamp = this.latest.time * 1000
    const earliest = this.commands[0].start
    let start = earliest
    if (from >= 0) {
      this.commands.splice(0, from)
      // The host has applied at least one tick. Estimate its clock offset
      // from that tick's start, even when the guest draws at another rate.
      const tickStart = stamp - STEP * 1000
      const sample = this.commands[0].start - tickStart
      if (this.inputOffset === undefined || Math.abs(sample - this.inputOffset) > 400) this.inputOffset = sample
      else this.inputOffset += (sample - this.inputOffset) * 0.1
      // A faster first delivery must not replay time before launch.
      this.inputOffset = Math.max(this.inputOffset, earliest - tickStart)
      start = stamp + this.inputOffset
    } else if (this.inputOffset !== undefined) {
      // No retained command had reached the host at the snapshot time.
      this.inputOffset = Math.min(this.inputOffset, earliest - stamp)
    }
    // Stop at the last displayed frame. advance() handles the next one.
    start = Math.max(this.lastFrame - 300, start)
    for (let i = 0; i < this.commands.length; i++) {
      const cmd = this.commands[i]
      const until = this.commands[i + 1]?.start ?? this.lastFrame
      const since = i ? Math.max(start, cmd.start) : start
      if (until > since) integrate(local, cmd.input, (until - since) / 1000)
    }
  }

  advance(input: FlightInput, dt: number, send: (packet: ArrayBuffer) => void) {
    if (!this.latest.left) return
    const me = this.state.pilots[this.localId]
    // Briefly continue motion through a lost update. Limit prediction if
    // the host stops sending, but keep transmitting current controls.
    dt = Math.max(0, Math.min(dt, 0.1, 0.3 - this.elapsed))
    this.elapsed += dt
    this.remoteTime += dt
    const age = Math.min(this.elapsed, 0.2)
    this.state.time = Math.min(MATCH_TIME, Math.max(this.state.time, this.latest.time + age))
    // The host and guest use the same path. Advance only the visible position,
    // never the parent timer. A late packet must not rewind the fragments.
    positionChips(this.state.rocks, Math.max(0, this.state.time - this.latest.time))
    // Only the reliable final snapshot may end the round.
    this.state.left = Math.max(0.001, Math.min(this.state.left, this.latest.left - age))
    const now = performance.now()
    this.lastFrame = now
    const previous = this.commands.at(-1)
    if (!me.respawn && (!previous || now - previous.sent >= 32 || previous.input.fire !== input.fire
      || previous.input.boost !== input.boost)) {
      this.seq = this.seq % 65535 + 1
      // Predict from the start of this frame. Pace sends on the wall clock.
      this.commands.push({
        seq: this.seq, input: { ...input, rot: { ...input.rot } }, start: now - dt * 1000, sent: now,
      })
      if (this.commands.length > 16) this.commands.shift()
      send(inputPacket(input, this.state.seed, this.seq))
    }
    if (!dt) return

    for (const shown of this.state.pilots) {
      if (shown.respawn) continue
      const goal = this.latest.pilots[shown.id]
      const local = shown === me
      if (local) {
        integrate(goal, input, dt)
        integrate(shown, input, dt)
      }
      const alpha = 1 - Math.exp(-(local ? 12 : 23) * dt)
      lerp(shown.pos, goal.pos, alpha, goal.vel, local ? 0 : this.remoteTime - this.latest.time)
      lerp(shown.vel, goal.vel, alpha)
      lerp(shown.end, goal.end, alpha)
      shown.bank += (goal.bank - shown.bank) * alpha
      // A fresh turn already aims toward the local command. Correct drift
      // gently so an older network heading cannot pull the reticle back.
      const turn = local ? 1 - Math.exp(-4 * dt) : alpha
      const q = this.rotation.copy(shown.rot).slerp(this.goal.copy(goal.rot), turn)
      shown.rot.x = q.x
      shown.rot.y = q.y
      shown.rot.z = q.z
      shown.rot.w = q.w
    }
    if (!me.respawn) aim(this.state, me)
  }
}
