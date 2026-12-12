import { ASSIST_REWARD, BIG_REWARD, CASH_LIMIT, CHIP_REWARD, effectiveStats, MINE_REWARD, victoryReward } from '../fleet'
import { rockLayer } from '../render/rocks/layers'
import { distanceSq, miningDistance } from '../sim/field'
import type { Asteroid, GameEvent, GameFrame, Pilot, Settings, Vec3 } from '../types'
import { Score } from './score'
import type { Soundstage } from './stage'

export type UiSound = 'hover' | 'select' | 'back' | 'launch' | 'purchase'

const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount
const clamp = (x: number) => Math.min(1, Math.max(0, x))

const layered = { contact: 'bite', break: 'fracture', debris: 'gravel', pitch: 1, grind: 1 } as const
const loose = { contact: 'scrape', break: 'collapse', debris: 'dust', pitch: 1.12, grind: 1.38 } as const
const blocky = { contact: 'strike', break: 'cleave', debris: 'chips', pitch: 0.87, grind: 0.71 } as const

// Keep the layer order from art/rocks/forms.py. The renderer selects
// the same layer for the mesh and the cutter contact point.
const rockSounds = [
  blocky, blocky, loose, layered,  // Rift, Escarpment, Saddle, Crag
  layered, blocky, loose, blocky,  // Scarp, Keel, Basin, Buttress
  loose, layered, loose, blocky,   // Talus, Slate, Gouge, Horn
  layered, blocky, loose, blocky,  // Splinter, Wedge, Caldera, Promontory
] as const

const rockSound = (id: number) => rockSounds[rockLayer(id)] ?? layered

/** Project the direction of a sound onto the pilot's rotated right vector. */
function pan(p: Pilot, point: Vec3) {
  const { x, y, z, w } = p.rot
  const dx = point.x - p.pos.x, dy = point.y - p.pos.y, dz = point.z - p.pos.z
  const lateral = dx * (1 - 2 * (y * y + z * z)) + dy * 2 * (x * y + z * w) + dz * 2 * (x * z - y * w)
  return 0.94 * lateral / Math.max(1, Math.hypot(dx, dy, dz))
}

export class FlightMix {
  private readonly score: Score
  private readonly drive
  private readonly port
  private readonly starboard
  private readonly cockpit
  private readonly cutter
  private readonly contact
  private readonly passingBeam
  private seed?: number
  private ended = false
  private paused = false
  private boosted = false
  private cutting = false
  private touching = false
  private lastContact = -Infinity
  private lowShield = false
  private warningAt = Infinity
  private earned = 0
  private lastCash = -Infinity
  private nextBell?: { at: number; source: AudioBufferSourceNode; level: number; pitch: number }
  private bellClear = 0
  private dead = false
  private returning = false
  private inZone = false
  private urgent = false
  private lastTick = Infinity
  private nextFlyby = 0
  private nextBlast = 0
  private nextPulse = 0
  private lastLocalPulse = -Infinity
  private missedPulses = 0
  private nextImpact = 0
  private nextHover = 0
  private nextZone = 0
  private lastLaunch = -Infinity
  private readonly lastZone = { x: 0, y: 0, z: 0 }
  private nextScan = 0
  private zoneMoving = false
  private alertUntil = 0
  private attackSide = 0

  constructor(private readonly s: Soundstage) {
    this.score = new Score(s)
    this.drive = s.loop('drive', s.flight)
    this.port = s.loop('jets', s.exterior)
    this.starboard = s.loop('jets', s.exterior, 0.39)
    this.cockpit = s.loop('cabin', s.flight)
    this.cutter = s.loop('cutter', s.mining)
    this.contact = s.loop('abrasion', s.exterior)
    this.passingBeam = s.loop('cutter', s.exterior, 0.65)
  }

  ui(action: UiSound) {
    const s = this.s
    const bus = s.instruments
    switch (action) {
      case 'hover':
        if (s.now < this.nextHover) return
        s.play('switchOn', bus, 0.109, 1.16 * vary(0.018))
        break
      case 'select':
        s.play('lock', bus, 0.22, 1.18)
        s.play('switchOn', bus, 0.22, 0.97, 0, 0.045)
        break
      case 'back':
        s.play('lock', bus, 0.19, 0.79)
        break
      case 'launch':
        this.lastLaunch = s.now
        s.play('launch', bus, 0.51)
        s.play('lock', bus, 0.26, 0.75)
        break
      case 'purchase':
        s.play('lock', bus, 0.32, 0.84)
        s.play('chime', bus, 0.23, 0.75, -0.21, 0.068)
        s.play('chime', bus, 0.18, 1, 0.21, 0.19)
        break
    }
    this.nextHover = s.now + 0.075
  }

  menu(settings: Settings) {
    if (this.seed !== undefined) this.cancelPayouts()
    this.seed = undefined
    this.s.master.gain.setTargetAtTime(settings.volume, this.s.now, 0.022)
    this.s.flight.gain.setTargetAtTime(0, this.s.now, 0.08)
    this.score.update(settings, 1)
  }

  play({ state, localId, events, settings, paused, tutorial }: GameFrame) {
    const s = this.s
    const p = state.pilots[localId]
    const ended = state.left <= 0
    const dead = p.respawn > 0
    const lead = Math.max(...state.teamCash)
    const urgent = lead >= CASH_LIMIT * 0.9 || state.left <= 60
    const zone = state.hotZone
    const inside = distanceSq(zone.pos, p.pos) < zone.radius ** 2
    const first = state.seed !== this.seed || (this.ended && !ended)
    if (first || (paused && !this.paused)) this.cancelPayouts()
    if (first) {
      this.ended = false
      this.earned = 0
      this.lowShield = false
    }
    if (first || (this.paused && !paused)) {
      if (first && !paused && s.now - this.lastLaunch > 2.5) this.ui('launch')
      this.seed = state.seed
      this.dead = dead
      this.warningAt = Infinity
      this.returning = p.deaths > 0 && miningDistance(p, state) > 0
      this.inZone = inside
      this.urgent = false
      this.cutting = this.boosted = false
      this.missedPulses = 0
      this.touching = false
      this.lastContact = -Infinity
      this.lastTick = Infinity
      this.alertUntil = 0
      this.nextScan = s.now + 1
      this.zoneMoving = false
      Object.assign(this.lastZone, zone.pos)
    }
    this.paused = paused
    s.master.gain.setTargetAtTime(settings.volume, s.now, 0.022)
    s.flight.gain.setTargetAtTime(paused || ended ? 0 : dead ? 0.21 : 1, s.now, paused ? 0.04 : 0.13)
    s.exterior.frequency.setTargetAtTime(settings.cockpit ? 2060 : 15700, s.now, 0.09)
    s.hullReflections.gain.setTargetAtTime(settings.cockpit ? 0.164 : 0, s.now, 0.065)
    this.score.update(settings, paused ? 0.42 : ended ? 0.68 : 0.78)
    if (paused) {
      // Peer matches continue behind the menu and in a hidden tab.
      // Consume changes silently so old payments do not replay on return.
      this.earned = p.earned
      return
    }
    const finish = ended && (!this.ended || first)
    if (ended && !finish) return
    // A guest can get the payment and its event on different frames. Listen
    // only to personal earnings, including assists. Practice pays no career
    // cash, so use the pilot's simulated awards there.
    const prize = finish && !tutorial ? victoryReward(state, p) : 0
    const cash = tutorial
      ? events.reduce((sum, e) => sum + (e.actor === localId ? e.cash ?? 0 : 0), 0)
      : p.earned - this.earned - prize
    this.earned = p.earned
    if (cash > 0) this.payout(cash)
    this.ended = ended
    this.events(events, p, state.pilots)
    this.engines(p, state.rocks[p.target], settings)
    if (finish) {
      const difference = state.teamCash[p.team] - state.teamCash[1 - p.team]
      if (prize) this.payout(prize, Math.max(0.08, this.lastCash + 0.45 - s.now))
      this.result(difference, Math.max(0, this.lastCash + 0.45 - s.now))
      return
    }
    if (dead) {
      if (!this.dead) {
        s.play('rupture', s.instruments, 0.61, 0.9)
        s.play('gravel', s.instruments, 0.27, 0.74, -0.57, 0.045, 0.7)
      }
      this.dead = true
      this.returning = true
      return
    }
    if (this.dead) {
      this.dead = false
      s.play('launch', s.instruments, 0.42, 1.08)
      s.play('lock', s.instruments, 0.24, 1.2)
    }
    this.nearby(p, state.pilots)
    if (this.returning && miningDistance(p, state) === 0) {
      this.returning = false
      s.play('lock', s.instruments, 0.22)
      s.play('chime', s.instruments, 0.144, 0.5, 0, 0.085)
    }
    if (inside !== this.inZone && s.now > this.nextZone) {
      this.inZone = inside
      this.nextZone = s.now + 2.4
      s.play('chime', s.instruments, 0.132, inside ? 0.5 : 0.75, -0.13)
      s.play('chime', s.instruments, 0.121, inside ? 0.75 : 0.5, 0.13, 0.146)
    }
    // Follow the moving zone itself. This stays in sync if the host changes
    // its route or a client joins partway through a leg.
    if (s.now > this.nextScan) {
      const moving = distanceSq(zone.pos, this.lastZone) > 4
      Object.assign(this.lastZone, zone.pos)
      this.nextScan = s.now + 0.5
      if (moving && !this.zoneMoving) {
        const side = pan(p, zone.pos)
        s.play('chime', s.instruments, 0.126, 0.375, side)
        s.play('switchOn', s.instruments, 0.086, 0.62, side, 0.19)
      }
      this.zoneMoving = moving
    }
    if (urgent && !this.urgent) {
      this.urgent = true
      s.play('swell', s.instruments, 0.29)
      s.play('drum', s.instruments, 0.41, 0.93, 0, 2.18)
    }
    const tick = Math.ceil(state.left)
    if (tick <= 10 && tick < this.lastTick) {
      this.lastTick = tick
      s.play('lock', s.instruments, 0.22, 1.38)
    }
  }

  cancelPayouts() {
    this.s.cancelPayouts()
    this.nextBell = undefined
    this.bellClear = 0
    this.lastCash = -Infinity
  }

  // Keep the ratchet and coins on time. Move only a bell that has yet to
  // start. If the shield breaks, give the crack its own short interval.
  private holdBell() {
    const s = this.s
    const bell = this.nextBell
    this.bellClear = s.now + 0.315
    if (bell && bell.at > s.now + 0.01 && bell.at < this.bellClear) {
      bell.source.stop()
      this.nextBell = undefined
      this.ring(bell.level, bell.pitch, this.bellClear - s.now)
    }
  }

  private ring(level: number, pitch: number, delay: number) {
    const s = this.s
    const due = s.now + delay
    const at = Math.max(due, this.bellClear, (this.nextBell?.at ?? -1) + 0.24)
    // Leave the coin audible but never build a backlog of late bells.
    if (at > due + 0.36) return
    const source = s.play('register', s.payout, level, pitch, 0, at - s.now)
    this.nextBell = { at, source, level, pitch }
  }

  private payout(cash: number, delay = 0.08) {
    const s = this.s
    const at = s.now + delay
    const gap = at - this.lastCash
    this.lastCash = at
    // A second payment during the count adds one coin and a quieter bell.
    // Separate its pitch from the first payment.
    if (gap < 0.24) {
      s.play('coin', s.payout, 0.316, 0.962 * vary(0.083), 0, delay + 0.153)
      const high = (this.nextBell?.pitch ?? 1) > 1.1
      this.ring(0.21, cash === ASSIST_REWARD ? 0.891 : high ? 1 : 1.1892, delay + 0.219)
      return
    }

    // Keep a follow-up payment short, including a win on the final cut.
    const follow = gap < 0.6
    let size = cash < MINE_REWARD ? 0 : 1
    if (!follow && cash >= BIG_REWARD) size = cash === BIG_REWARD ? 2 : 3
    const pitch = cash === ASSIST_REWARD ? 0.891 : follow ? 1 : [1, 1.05946, 1.1892, 1.33484][size]
    s.play('ratchet', s.payout, 0.32, 0.94 * vary(0.055), -0.07, delay)
    // Let a small receipt clear the target tracker or the sound of a boost.
    const tray = delay + (cash < CHIP_REWARD ? 0.234 : 0.09)
    for (let i = 0; i <= size; i++) {
      s.play('coin', s.payout, 0.326 - i * 0.024, [1.07, 0.89, 1.17, 0.975][i] * vary(0.038),
        i % 2 ? -0.22 : 0.22, tray + [0, 0.056, 0.12, 0.164][i])
    }
    this.ring(follow ? 0.234 : 0.258 + 0.009 * size, pitch, tray + 0.085 + size * 0.044)
  }

  private engines(p: Pilot, rock: Asteroid | undefined, settings: Settings) {
    const s = this.s
    const stats = effectiveStats(p)
    const moving = !p.respawn
    const boost = moving && p.boost
    const speed = Math.hypot(p.vel.x, p.vel.y, p.vel.z) / stats.speed
    const turn = Math.abs(p.bank)
    const tuning = [1, 1.17, 0.88, 0.79][p.ship % 4] * (p.team ? 0.954 : 1)
    const thrust = 0.044 + 0.073 * speed + 0.063 * turn
    const pitch = tuning * (0.85 + speed * 0.35 + (boost ? 0.22 : 0))
    this.drive(moving ? thrust + 0.029 : 0, pitch, -p.bank * 0.38, 0.109)
    this.port(moving ? thrust * (0.62 + p.bank * 0.41) : 0, pitch, -0.66)
    this.starboard(moving ? thrust * (0.62 - p.bank * 0.41) : 0, pitch * 1.036, 0.66)
    this.cockpit(settings.cockpit && moving ? 0.052 + 0.014 * speed : 0, 1 + speed * 0.071)
    if (boost && !this.boosted) s.play('burn', s.flight, 0.32 + p.energy * 0.25, tuning)
    if (!boost && this.boosted && moving) s.play('vent', s.flight, 0.31, 0.83 * tuning)
    this.boosted = boost

    const cutting = moving && p.fire === 1
    const contact = cutting && !!rock && !rock.respawn
    const surface = contact ? rockSound(rock.id) : undefined
    const heat = contact ? clamp(1 - rock.hp / rock.maxHp) : 0
    const pressure = heat * heat
    this.cutter(contact ? 0.207 + 0.084 * pressure : cutting ? 0.092 : 0,
      (p.team ? 0.91 : 1) * (surface ? surface.pitch * (1 + 0.42 * pressure) : 0.78), 0, 0.025)
    this.contact(contact ? 0.13 + 0.084 * heat : 0, (0.76 + heat * 0.61) * (surface?.grind ?? 1),
      Math.sin(s.now * 9) * 0.39, 0.019)
    if (cutting && !this.cutting) s.play('ignite', s.mining, contact ? 0.184 : 0.217, vary(0.048))
    // Acquiring a rock with a running beam needs the same cue as starting
    // on one. Limit rapid retriggers as the reticle skims an edge.
    if (contact && surface) {
      const gap = s.now - this.lastContact
      if (!this.touching && gap > 0.1) {
        s.play(surface.contact, s.mining, 0.436 * clamp((gap - 0.08) / 0.35),
          (1.161 - 0.007 * rock.radius) * vary(0.087))
      }
      this.lastContact = s.now
    }
    this.touching = contact
    if (!cutting && this.cutting && moving) s.play('vent', s.mining, 0.19, vary(0.046))
    this.cutting = cutting

    // A warning at critical hull would leave almost no time to evade.
    // Wait for substantial shield recovery before allowing another.
    if (!moving || p.shield > stats.shield * 0.67) {
      this.lowShield = false
      this.warningAt = Infinity
    } else if (p.shield <= 0) {
      this.lowShield = true
      this.warningAt = Infinity
    } else if (!this.lowShield && p.shield <= stats.shield * 0.4) {
      this.lowShield = true
      // Check the next frame before playing. Another hit can break the
      // shield during the impact sound and make the warning obsolete.
      this.warningAt = s.now + 0.025
      this.holdBell()
      for (const bus of [s.mining, s.payout]) {
        bus.gain.setTargetAtTime(0.42, s.now, 0.01)
        bus.gain.setTargetAtTime(1, s.now + 0.29, 0.074)
      }
    } else if (s.now >= this.warningAt) {
      this.warningAt = Infinity
      s.play('alarm', s.instruments, 0.296, 1.94, s.now < this.alertUntil ? this.attackSide * 0.62 : 0)
    }
  }

  private events(events: GameEvent[], p: Pilot, pilots: Pilot[]) {
    const s = this.s
    let localBreak = false
    let nearest: GameEvent | undefined
    let blastDistance = 265
    let pulseDistance = 168
    let pulse: Pilot | undefined
    // A delayed frame can contain several shot ticks. Count all the misses
    // but play only the latest local shot. Hits still have their own cues.
    let latestShot: GameEvent | undefined
    for (const e of events) if (e.kind === 'pulse' && e.actor === p.id) latestShot = e
    for (const e of events) {
      const own = p.id === e.actor
      const incoming = e.target === -p.id - 2
      const actor = pilots[e.actor]
      if (incoming && actor && !p.safe && (e.kind === 'hit' || e.kind === 'pulse' || e.kind === 'shield')) {
        this.attackSide = pan(p, actor.pos)
        this.alertUntil = s.now + 1.2
      }
      if (e.kind === 'pulse') {
        if (own) {
          // Pulses on asteroids do no damage. Treat them like empty shots.
          // Keep the first five at full volume, then fade over eight more.
          // Each ship hit restores one step to avoid a sudden volume jump.
          const rest = Math.max(0, e.time - this.lastLocalPulse - 0.27)
          this.lastLocalPulse = e.time
          const misses = Math.max(0, this.missedPulses - rest * 9)
          this.missedPulses = e.target >= -1 ? Math.min(13, misses + 1) : Math.max(0, misses - 1)
          if (e !== latestShot) continue
          const fade = clamp((this.missedPulses - 5) / 8)
          const side = Math.sin(e.time * 17) * (0.44 - 0.13 * fade)
          const pitch = vary(0.065 + 0.07 * fade) * (1 - 0.053 * fade) * (p.team ? 0.86 : 1)
          s.play('pulse', s.flight, 0.42 * 0.27 ** fade, pitch, side)
          s.play('arc', s.flight, 0.15 * 0.41 ** fade, vary(0.18 + 0.1 * fade), -side,
            0.013 + 0.008 * fade * Math.sin(e.time * 9.5))
        } else if (actor && s.now >= this.nextPulse) {
          const d = Math.sqrt(distanceSq(p.pos, actor.pos))
          if (d < pulseDistance) { pulse = actor; pulseDistance = d }
        }
      } else if (e.kind === 'mine' && own) {
        localBreak = true
        const surface = rockSound(e.target)
        const radius = Math.min(e.radius, 42)
        const pitch = 1.23 - radius * 0.01
        s.play(surface.break, s.mining, 0.54 + 0.005 * radius, pitch * vary(0.081))
        s.play(surface.debris, s.mining, 0.205, pitch * 1.17 * vary(0.15), -0.55, 0.053, -0.95)
        s.play(surface.debris, s.mining, 0.178, pitch * 1.36 * vary(0.15), 0.43, 0.096, 0.91)
      } else if (e.kind === 'kill' && own && !incoming) {
        s.play('rupture', s.flight, 0.43, 1.29 * vary(0.071), pan(p, e.pos) * 0.61)
        s.play('disengage', s.instruments, 0.46, 1, 0, 0.115)
      } else if ((e.kind === 'mine' || e.kind === 'kill') && !incoming && s.now >= this.nextBlast) {
        const d = Math.sqrt(distanceSq(p.pos, e.pos))
        if (d < blastDistance) { nearest = e; blastDistance = d }
      } else if (e.kind === 'shield' && (own || incoming)) {
        if (incoming) {
          this.holdBell()
          // Keep the first crack directional. Only our own shield powers down.
          const discharge = s.play('chime', s.flight, 0.23, 0.98, 0, 0.11)
          discharge.playbackRate.setTargetAtTime(0.25, s.now + 0.11, 0.06)
          this.lowShield = true
          this.warningAt = Infinity
        }
        s.play('shield', s.flight, incoming ? 0.63 : 0.32, incoming ? 0.83 : 1.17,
          incoming ? this.attackSide * 0.71 : 0)
      } else if (e.kind === 'hit') {
        if (incoming && !p.safe && actor && s.now >= this.nextImpact) {
          this.nextImpact = s.now + 0.065
          s.play(p.shield ? 'fieldHit' : 'hull', s.flight, 0.42, vary(0.11), this.attackSide * 0.78)
        } else if (own) {
          const target = pilots[-e.target - 2]
          if (!target && p.fire === 2) s.play('switchOn', s.exterior, 0.087, 0.68)
          else if (!target) s.play('crack', s.exterior, 0.081, vary(0.29), Math.random() - 0.5)
          else if (!target.safe) s.play(target.shield ? 'fieldHit' : 'hull', s.flight, 0.24, 1.3 * vary(0.13))
        }
      } else if (e.kind === 'collision' && own) {
        s.play('hull', s.flight, 0.64, 0.68 * vary(0.14))
        s.play('gravel', s.flight, 0.23, vary(0.25), 0.51, 0.039, -0.28)
      }
    }
    // Keep at most one foreground cue of each type. Forty pilots can generate
    // dozens of simultaneous distant shots, which would mask the local feedback.
    if (nearest && !localBreak) {
      this.nextBlast = s.now + 0.34
      s.play(nearest.kind === 'kill' ? 'rupture' : rockSound(nearest.target).break, s.exterior,
        0.205 * (1 - blastDistance / 265) ** 1.6, vary(0.09) * 0.81, pan(p, nearest.pos))
    }
    if (pulse) {
      this.nextPulse = s.now + 0.144
      s.play('pulse', s.exterior, 0.16 * (1 - pulseDistance / 168), 0.83 * vary(0.14), pan(p, pulse.pos))
    }
  }

  private nearby(p: Pilot, pilots: Pilot[]) {
    const s = this.s
    let nearest: Pilot | undefined
    let best = 119 ** 2
    for (const other of pilots) {
      if (other.respawn || other.id === p.id) continue
      const d2 = distanceSq(p.pos, other.pos)
      if (d2 < best && other.fire === 1) { nearest = other; best = d2 }
      if (s.now < this.nextFlyby || d2 > 67 ** 2) continue
      const vx = other.vel.x - p.vel.x, vy = other.vel.y - p.vel.y, vz = other.vel.z - p.vel.z
      const speed = Math.hypot(vx, vy, vz)
      if (speed < 81) continue
      const approach = vx * (p.pos.x - other.pos.x) + vy * (p.pos.y - other.pos.y) + vz * (p.pos.z - other.pos.z)
      if (approach <= 0 || approach / (speed * speed) > 0.43) continue
      const future = { x: other.pos.x + vx * 0.59, y: other.pos.y + vy * 0.59, z: other.pos.z + vz * 0.59 }
      s.play('flyby', s.exterior, 0.172 + clamp(speed / 270) * 0.13, vary(0.14), pan(p, other.pos), 0, pan(p, future))
      this.nextFlyby = s.now + 1.22
    }
    this.passingBeam(nearest ? (1 - Math.sqrt(best) / 119) * 0.056 : 0,
      nearest?.team ? 0.72 : 0.84, nearest ? pan(p, nearest.pos) : 0, 0.14)
  }

  private result(difference: number, delay: number) {
    const s = this.s
    const notes = difference > 0 ? [0.5, 0.75, 1, 1.5] : difference < 0 ? [0.75, 0.595, 0.5] : [0.5, 0.75]
    s.play('drum', s.instruments, 0.39, 0.94, 0, delay)
    for (const [i, pitch] of notes.entries()) {
      s.play('chime', s.instruments, 0.24, pitch, 0, delay + 0.17 * i + 0.112)
    }
  }
}
