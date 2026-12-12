import { Matrix4, Quaternion, Vector3 } from 'three'
import { BIG_REWARD, bounty, CHIP_REWARD, mineReward, RANGE, WORLD_RADIUS } from '../fleet'
import { idleInput, Simulation } from '../sim'
import { aim, shipRadius } from '../sim/aim'
import { distanceSq, openingPosition, returnPosition, rockHealth, updateZone } from '../sim/field'
import { positionChips } from '../sim/split'
import type { FlightInput, GameEvent, Pilot, Profile, TutorialProgress, Vec3 } from '../types'

const STEP = 1 / 60
const FEEDBACK = 2
const blue = { radius: 18, rare: true }
export const rivalMined = 3

// The recap and the practice targets use the same match rules.
export const practiceCash = {
  big: BIG_REWARD,
  chip: CHIP_REWARD,
  bounty: bounty({ lifeMined: rivalMined }),
  hot: mineReward(blue, true),
}

// The HUD and effects use the seed to detect a new flight. Live matches
// use unsigned seeds. Practice always starts on the same asteroid.
let nextLesson = -2

function face(pilot: Pilot, point: Vec3) {
  const matrix = new Matrix4().lookAt(
    new Vector3().copy(pilot.pos), new Vector3().copy(point), new Vector3(0, 1, 0),
  )
  const { x, y, z, w } = new Quaternion().setFromRotationMatrix(matrix)
  pilot.rot = { x, y, z, w }
}

/** One local, untimed lesson. The regular simulation owns hits and payouts. */
export class TutorialFlight {
  private readonly sim = new Simulation(nextLesson--, 'practice')
  readonly state = this.sim.state
  readonly localId: number
  readonly pilot: Pilot
  private readonly rival: Pilot
  private readonly chips = this.state.rocks.filter(rock => rock.parent === 0)
  readonly progress: TutorialProgress = { stage: 'mine', target: 0, distance: 0, elapsed: 0, lastCash: 0 }
  revision = 0
  private remainder = 0
  private facingAway = 0
  // The first pulse hit starts one pass. A zero deadline ends it.
  private strafeUntil?: number

  constructor(profile: Profile) {
    this.localId = this.sim.join(profile)
    if (this.localId < 0) throw new Error('No pilot slot available.')
    const { pilots, rocks, clusters } = this.state
    this.pilot = pilots[this.localId]
    this.rival = pilots[this.sim.join({ name: 'Beacon', ship: this.pilot.team ? 0 : 4 })]
    this.rival.mined = this.rival.lifeMined = rivalMined
    // Keep the original indices for rendering and hit detection. Park the
    // unused ships and rocks indefinitely. Local debris stays in orbit.
    for (const p of pilots) if (p !== this.pilot) p.respawn = Infinity
    for (const rock of rocks) if (rock.id !== 0) rock.respawn = Infinity
    this.pilot.safe = Infinity
    const side = this.pilot.team ? -1 : 1
    const start = openingPosition(this.localId)
    rocks[0].pos = { ...start, z: side * 96 }
    rocks[0].rare = false
    for (const chip of this.chips) chip.rare = false
    // Keep a straight approach head-on even for pilots who hold boost
    // against the rock. A glancing impact can send a ship past the target.
    rocks[1].pos = { ...returnPosition(this.localId), z: -side * 340 }
    rocks[1].radius = blue.radius
    rocks[1].rare = blue.rare
    rocks[1].hp = rocks[1].maxHp = rockHealth(blue.radius)
    // Keep the bonus on the return target regardless of how long a pilot
    // takes. The normal zone and last-hit rules still determine the payout.
    clusters.fill(rocks[1].pos)
    updateZone(this.state)
    aim(this.state, this.pilot)
    this.measure()
  }

  get done() {
    return this.progress.stage === 'done' && this.progress.elapsed >= FEEDBACK
  }

  /** Restore a clear shot without rolling back earnings or repairing the target. */
  resetObjective() {
    if (this.progress.target === -1) return
    const { stage } = this.progress
    const { pilot, rival, state } = this
    if (stage === 'return') {
      // Recenter in place so the pilot still flies the approach.
      if (this.progress.distance > WORLD_RADIUS) pilot.pos = returnPosition(pilot.id)
    } else if (stage === 'hot') {
      const { x, y, z } = state.rocks[1].pos
      pilot.pos = { x, y, z: z + (pilot.team ? -180 : 180) }
    } else {
      pilot.pos = openingPosition(pilot.id)
      if (stage === 'duel') {
        this.strafeUntil = 0
        this.placeRival()
      }
    }
    this.recenter(stage === 'duel' ? rival.pos : state.rocks[this.progress.target].pos)
  }

  private placeRival() {
    const { pilot, rival } = this
    const side = pilot.team ? -1 : 1
    const { x, y, z } = pilot.pos
    rival.pos = { x: x + side * 17, y, z: z - side * 96 }
    rival.vel = { x: 0, y: 0, z: 0 }
    rival.bank = rival.safe = rival.respawn = 0
    this.sim.input(rival.id, idleInput(rival))
  }

  private steerRival(events: GameEvent[]) {
    const { pilot, rival, progress, state } = this
    if (this.strafeUntil === undefined) {
      if (!events.some(e => e.kind === 'pulse' && e.actor === pilot.id && e.target === progress.target)) return
      // Cross the pilot's starting heading once. A steady turn can keep
      // the lock. If the pilot falls behind, coast to a stop within sight.
      this.strafeUntil = state.time + 1.28
      this.sim.input(rival.id, { ...idleInput(rival), strafe: 0.32 })
    } else if (this.strafeUntil && (state.time >= this.strafeUntil || pilot.target !== progress.target)) {
      this.strafeUntil = 0
      this.sim.input(rival.id, idleInput(rival))
    }
  }

  private recenter(point: Vec3) {
    const { pilot } = this
    face(pilot, point)
    pilot.vel = { x: 0, y: 0, z: 0 }
    pilot.bank = pilot.fire = 0
    pilot.boost = false
    pilot.energy = 1
    aim(this.state, pilot)
    this.measure()
    this.facingAway = 0
    this.revision++
  }

  private launch() {
    const { progress, pilot, state } = this
    if (progress.stage === 'chip' || progress.stage === 'duel') {
      pilot.pos = openingPosition(pilot.id)
      if (progress.stage === 'chip') {
        // Keep the sight between the pieces. Either chip can be mined.
        progress.target = this.chips[0].id
      } else {
        this.placeRival()
        progress.target = -(this.rival.id + 2)
      }
      this.recenter(state.rocks[0].pos)
    } else {
      pilot.pos = returnPosition(pilot.id)
      progress.target = 1
      const rock = state.rocks[1]
      rock.respawn = 0
      // Start 14° right of the return lane on both teams. The normal
      // steering cue leads back to the same rock. Recenter still aims at it.
      const offset = (pilot.pos.z - rock.pos.z) * Math.tan(14 * Math.PI / 180)
      this.recenter({ ...rock.pos, x: rock.pos.x + offset })
    }
  }

  private measure() {
    const { progress, pilot } = this
    const rock = this.state.rocks[progress.target]
    const { pos } = rock ?? this.rival
    progress.distance = Math.sqrt(distanceSq(pos, pilot.pos)) - (rock?.radius ?? shipRadius(this.rival))
    return pos
  }

  private update(events: GameEvent[]) {
    const { progress, state, pilot } = this
    progress.elapsed += STEP
    if (progress.target === -1) {
      // Let the new pieces fly apart during the receipt. Hold them still
      // afterwards so a pilot can take as long as needed to find one.
      if (progress.stage === 'chip') positionChips(state.rocks, progress.elapsed)
      if (progress.elapsed >= FEEDBACK && !this.done) this.launch()
      return
    }
    // Either piece is a valid cut. Follow the pilot's choice, including
    // partial damage and a request to recenter on the second piece.
    if (progress.stage === 'chip' && state.rocks[pilot.target]?.parent === 0) progress.target = pilot.target
    const cash = events.find(e => e.actor === pilot.id && e.cash)?.cash
    if (cash) {
      progress.lastCash = cash
      if (progress.stage === 'mine') {
        progress.stage = 'chip'
      } else if (progress.stage === 'chip') {
        for (const chip of this.chips) chip.respawn = Infinity
        progress.stage = 'duel'
      } else if (progress.stage === 'duel') {
        this.rival.respawn = Infinity
        progress.stage = 'return'
      } else {
        progress.stage = 'done'
      }
      progress.elapsed = progress.distance = 0
      progress.target = -1
      return
    }
    if (progress.stage === 'duel') this.steerRival(events)
    const pos = this.measure()
    if (progress.stage === 'return' && progress.distance <= RANGE) {
      progress.stage = 'hot'
      progress.elapsed = 0
    }
    // Give the pilot time to turn back. Recover if they miss the approach
    // completely or drift far beyond the range of an active cutting task.
    const { x, y, z } = pilot.pos
    const ahead = (pos.x - x) * (pilot.end.x - x) + (pos.y - y) * (pilot.end.y - y)
      + (pos.z - z) * (pilot.end.z - z)
    this.facingAway = ahead < 0 ? this.facingAway + STEP : 0
    const limit = progress.stage === 'return' ? WORLD_RADIUS : RANGE * 2
    if (this.facingAway > 5 || progress.distance > limit) this.resetObjective()
  }

  advance(dt: number, input: FlightInput | null, paused: boolean): GameEvent[] {
    if (paused || this.done || !(dt > 0)) return []
    const events: GameEvent[] = []
    const revision = this.revision
    this.remainder += Math.min(dt, 0.25)
    while (this.remainder + 1e-9 >= STEP && !this.done) {
      this.remainder -= STEP
      const active = revision === this.revision && this.progress.target !== -1
      this.sim.input(this.localId, active && input ? input : idleInput(this.pilot))
      const step = this.sim.step(STEP)
      events.push(...step)
      this.update(step)
    }
    return events
  }
}
