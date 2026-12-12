import { Matrix4, Quaternion, Vector3 } from 'three'
import { TEAM_SIZE } from '../fleet'
import { idleInput, Simulation } from '../sim'
import type { FlightInput, GameEvent, GameFrame, Settings } from '../types'

const cameras = ['hero', 'wide', 'ground', 'away', 'motion', 'approach', 'duel', 'rival']
const step = 1 / 60
const up = new Vector3(0, 1, 0)
const eye = new Vector3(), target = new Vector3()
const turn = new Matrix4()
const heading = new Quaternion()

interface WorldTaste {
  ready: Promise<void>
  cameras: string[]
  setCamera(name: string): Promise<void>
  setTimeScale(value: number): void
}

declare global {
  interface Window { __worldTaste?: WorldTaste }
}

/** Reproducible camera checks and film takes. Use the real opening formation,
 * damage, timing and controls in a private simulation. No match or account
 * state is touched. Only create this adapter for explicit recording URLs. */
export class Shots {
  name = 'hero'
  ship = 0
  scale = 1
  private flight?: { sim: Simulation; id: number; input: FlightInput }
  private carry = 0
  private revision = 0

  constructor(initial: string, private readonly load: (ship: number) => Promise<void>,
    private readonly reset: () => void) {
    window.__worldTaste = {
      cameras, ready: this.setCamera(cameras.includes(initial) ? initial : 'hero'),
      setCamera: name => this.setCamera(name),
      setTimeScale: value => { if (Number.isFinite(value)) this.scale = Math.max(0, Math.min(1, value)) },
    }
  }

  private async setCamera(name: string) {
    if (!cameras.includes(name)) return
    const revision = ++this.revision
    const ship = name === 'away' || name === 'rival' ? 4 : 0
    await this.load(ship)
    if (revision !== this.revision) return
    this.name = name
    this.ship = ship
    this.reset()
    this.flight = undefined
    this.carry = 0
    if (name !== 'hero' && name !== 'rival') {
      const sim = new Simulation(876)
      const id = sim.join({ ship, name: 'Beltbreakers' })
      const input = idleInput(sim.state.pilots[id])
      this.flight = { sim, id, input }
      // Start the quarter-speed strip just before the first fracture.
      if (name === 'motion') this.advance(93 * step)
      if (name === 'duel') this.advance(134 * step)
    }
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  }

  private advance(dt: number) {
    const { sim, id, input } = this.flight!
    const events: GameEvent[] = []
    this.carry += dt
    const ticks = Math.floor((this.carry + 1e-8) / step)
    this.carry -= ticks * step
    for (let i = 0; i < ticks; ++i) {
      const { pilots, time } = sim.state
      const pilot = pilots[id]
      const mined = pilot.mined > 0
      input.forward = mined ? 1 : .25
      input.fire = mined ? 0 : 1
      input.boost = mined && time < 2.8
      if (this.name === 'duel' && time > 2.35) {
        // Peel off the approach and follow the first opposing heavy.
        // Turn rate, sight lines, cover and fire cadence remain authoritative.
        const rival = pilots[TEAM_SIZE + 3]
        input.boost = false
        input.strafe = input.lift = 0
        if (!rival.respawn && !pilot.kills) {
          eye.copy(pilot.pos)
          target.copy(rival.pos)
          input.rot = heading.setFromRotationMatrix(turn.lookAt(eye, target, up))
          input.forward = Math.min(1, Math.max(0, (eye.distanceTo(target) - 36) / 95))
          input.strafe = -.44
          input.lift = .12
          input.fire = 2
        }
      }
      sim.input(id, input)
      events.push(...sim.step(step))
    }
    return events
  }

  frame(dt: number, settings: Settings): GameFrame | undefined {
    if (!this.flight) return
    const { sim, id } = this.flight
    return {
      localId: id, state: sim.state, events: this.advance(dt), dt,
      settings: { ...settings, cockpit: this.name === 'ground' }, paused: false,
    }
  }

  dispose() {
    this.revision++
    delete window.__worldTaste
  }
}
