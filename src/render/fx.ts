import { Group, MathUtils, PointLight, Vector3, Vector4, type BufferGeometry, type PerspectiveCamera, type Scene } from 'three'
import { FLEET, TEAM_SIZE } from '../fleet'
import { isHot, seededRandom } from '../sim/field'
import type { GameEvent, GameFrame, Pilot, Vec3 } from '../types'
import { coverage, type SurfaceMaps } from './rocks'
import { rockContact } from './rocks/surface'
import { PLANET_COS, PLANET_DIR, SUN_DIR } from './sky'
import { Batch, grainVolume, type RGB } from './fx/batch'
import { COPPER, Debris, FIRE, GOLD } from './fx/debris'
import { Shields } from './fx/shield'
import { beamShader, dustShader, flashShader } from './fx/light'

// In glTF hull coordinates, mirrored at x=0. The near ends follow the banked
// wings, both far ends converge on the point selected by the simulation.
const PORTS = [
  [1.76, .097, -1.989], [2.48, .02, -2.36], [2.27, .327, -5.32], [2.217, .282, -3.246],
  [2.92, -.05, -.36], [3.63, -.575, -6], [1.788, -.626, -6.5], [3.16, -.35, -3.45],
]
const PLASMA: RGB[] = [[.08, .42, .94], [1.22, .102, .049]]
const CUTTER: RGB[] = [[1.47, .128, .008], [1.75, .044, .003]]
const SHIELD: RGB = [.084, .49, .96]
const COBALT: RGB = [.145, .405, 1.9]
const BLUE_FLASH: RGB = [.45, .69, 1.85]
const EJECTA_LIGHT: RGB = [1.73, .69, .27]
const HULL_LIGHT: RGB = [1.82, .54, .16]
const RUPTURE: RGB = [.14, .92, .85]
const ICE: RGB = [.44, .75, .99]
const FLASH = new Vector3(.84, -.32, 2.45)
const GLOW = new Vector3(-.38, .68, 1.25)
const Z = new Vector3(0, 0, 1)
const MOTES = 950

interface Transient {
  event: GameEvent
  start: number
  duration: number
  strike?: Vector3
  shipHit?: { offset: Vector3; angle: number; shielded: boolean; broken: boolean }
}

export class Effects {
  private readonly root = new Group()
  private readonly random = seededRandom(9240)
  private readonly uniforms = {
    seconds: { value: 0 },
    sunlight: { value: SUN_DIR },
    planet: { value: PLANET_DIR },
    grain: { value: grainVolume(this.random) },
    drift: { value: new Vector3() },
    rush: { value: 0 },
    fieldGain: { value: 1 },
    planetCos: { value: PLANET_COS },
    source: { value: new Vector4() },
    flux: { value: new Vector3() },
  }
  private readonly debris: Debris
  private readonly shields = new Shields(this.root, this.uniforms)
  private readonly beams = new Batch(this.root, this.uniforms, {
    name: 'Cutters and pulses', order: 62, capacity: 192, shader: beamShader,
  })
  private readonly flashes = new Batch(this.root, this.uniforms, {
    name: 'Optical transients', order: 64, capacity: 320, shader: flashShader,
  })
  private readonly dust = new Batch(this.root, this.uniforms, {
    name: 'Belt dust', order: 65, capacity: MOTES, shader: dustShader,
  })
  private readonly transient: Transient[] = []
  private readonly launchedAt = new Float64Array(2 * TEAM_SIZE)
  private readonly previousVelocity = Array.from({ length: 2 * TEAM_SIZE }, () => new Vector3())
  private readonly lastCut = Array.from({ length: 2 * TEAM_SIZE }, () =>
    ({ target: -1, time: 0, point: new Vector3() }))
  private readonly socket = new Vector3()
  private readonly contact = new Vector3()
  private readonly normal = new Vector3()
  readonly impact = new PointLight(0xffffff, 0)
  private readonly primary = new PointLight(0xffffff, 0)
  private readonly muzzle = new PointLight(0xffffff, 0)
  // Only the two dominant lights enter the scene. The rock shader can
  // select nearby incident light from this small fixed set without
  // adding four extra light loops to every panel of every ship.
  private readonly secondary = Array.from({ length: 4 }, () => new PointLight(0xffffff, 0))
  readonly sources: readonly PointLight[] = [this.primary, this.muzzle, ...this.secondary]
  private readonly priorities = new Float32Array(this.secondary.length)
  private priority = 0
  private minePeak = 0
  private seed = -1

  constructor(scene: Scene, surfaceMaps: SurfaceMaps) {
    this.debris = new Debris(this.root, { ...this.uniforms, ...surfaceMaps }, this.random)
    // Keep the light count constant across the hangar, flight and menus.
    scene.add(this.root, this.impact, this.muzzle)
    for (let i = 0; i < MOTES; i++) {
      const { random } = this
      this.contact.set(random() * 128, random() * 128, random() * 128)
      this.normal.set(.4 + random(), 0, 0)
      this.dust.add(this.contact, .38 + random(), this.normal, 0, random() < .9 ? ICE : COPPER, .014 + random() * .02)
    }
    this.dust.commit()
    this.reset()
  }

  prepareHull(id: number, source: BufferGeometry) {
    // The distant silhouettes contain the original paint at each vertex.
    // A replacement asset without paint can still use the common plating.
    this.shields.prepareHull(id, source)
    if (source.index && source.hasAttribute('color')) this.debris.prepareHull(id, source)
  }

  /** Run only for the renderer's one-pixel loading frame. Drivers can
   * defer native pipeline creation until the first draw on the HDR target. */
  warmup() {
    for (const batch of [this.shields, this.beams, this.flashes, ...this.debris.batches]) batch.warmup()
  }

  solarCasters(eye: Vector3, warming: boolean) {
    if (this.root.visible && this.debris.solarCasters(eye, this.uniforms.seconds.value, warming)) return this.root
  }

  update(frame: GameFrame, camera: PerspectiveCamera, jumped = false) {
    const { state, settings, localId } = frame
    const now = state.time
    if (this.root.visible && (jumped || this.seed !== state.seed || now < this.uniforms.seconds.value - .4)) this.reset()
    const dt = Math.max(0, Math.min(.09, now - this.uniforms.seconds.value))
    this.seed = state.seed
    this.uniforms.seconds.value = now
    this.root.visible = true
    for (const light of this.sources) light.intensity = 0
    this.priorities.fill(0)
    this.priority = 0
    this.minePeak = 0
    this.uniforms.fieldGain.value = settings.reducedMotion ? .47 : 1
    this.beams.clear()
    this.shields.clear()
    this.flashes.clear()
    this.debris.begin(now, state.rocks)

    const me = state.pilots[localId]
    const vel = this.uniforms.drift.value.copy(me.vel)
    this.uniforms.rush.value = Math.min(1, vel.length() / 175) * (settings.reducedMotion ? .42 : 1)
    vel.multiplyScalar(settings.reducedMotion ? .001 : me.boost ? .023 : .007)

    // A guest can receive a hit, a loss and a refit before the next draw.
    // Discard contacts on the old hull without interrupting other pilots.
    for (const event of frame.events) {
      if (event.kind !== 'spawn') continue
      this.launchedAt[event.actor] = event.time
      this.previousVelocity[event.actor].setScalar(0)
      this.lastCut[event.actor].target = -1
    }
    // Resolve surface strikes before replacing the previous cutter points.
    for (const event of frame.events) {
      if (event.kind !== 'spawn' && !this.previousLife(event)) this.start(event, frame, camera)
    }
    for (const p of state.pilots) {
      if (p.fire === 1 && !p.respawn) this.cutter(p, frame, camera, dt)
    }
    for (let i = this.transient.length - 1; i >= 0; --i) {
      const fx = this.transient[i]
      const age = Math.max(0, (now - fx.start) / fx.duration)
      if (age >= 1 || this.previousLife(fx.event)) this.transient.splice(i, 1)
      else this.show(fx, age, frame, camera)
    }
    for (const p of state.pilots) this.previousVelocity[p.id].copy(p.vel)
    this.beams.commit()
    this.shields.commit()
    this.flashes.commit()
    const { color, position, intensity, distance } = this.primary
    this.impact.position.copy(position)
    this.impact.color.copy(color)
    this.impact.distance = distance
    this.impact.intensity = intensity * (intensity > 0 && distance > 16 ? this.transmission(me, frame) : 1)
    this.uniforms.source.value.set(position.x, position.y, position.z, intensity > 0 ? distance : 0)
    this.uniforms.flux.value.set(color.r, color.g, color.b).multiplyScalar(intensity)
    this.debris.finish()
  }

  private previousLife({ actor, target, time, kind }: GameEvent) {
    // A mine event belongs to the asteroid even after the miner relaunches.
    return kind !== 'mine' && (time < this.launchedAt[actor]
      || (target < -1 && time < this.launchedAt[-target - 2]))
  }

  // The hull and cockpit see only the exposed part of a distant blast.
  // Terrain and ejecta use the full source from their own locations.
  private transmission(pilot: Pilot, frame: GameFrame) {
    const { normal, contact, primary } = this
    const length = normal.subVectors(primary.position, pilot.pos).length()
    const hull = .31 * FLEET[pilot.ship].length
    // Compress the peak irradiance at the nearest panel, then keep the
    // original decay. The material still resolves each panel's incidence,
    // inverse square falloff and gloss. Ship loss and pulse hits bypass this.
    const reach = Math.max(.5, length - hull)
    const panel = 1 / (1 + this.minePeak / (.72 * reach * reach))
    // Inside the cockpit a separate, much dimmer reflection lights the
    // instrument bevels. The player's exterior is no longer visible.
    const exposure = frame.settings.cockpit ? .5 + .5 * panel : panel
    if (length <= 1 || length >= primary.distance) return exposure
    normal.multiplyScalar(1 / length)
    const emitter = .055 * primary.distance
    let visible = 1
    for (const rock of frame.state.rocks) {
      if (rock.respawn) continue
      contact.subVectors(rock.pos, pilot.pos)
      const depth = contact.dot(normal)
      if (depth <= 0 || depth >= length - .01) continue
      const spread = hull + (emitter - hull) * depth / length
      const r = .91 * rock.radius
      const d2 = contact.lengthSq() - depth * depth
      if (d2 >= (r + spread) ** 2) continue
      visible = Math.min(visible, 1 - coverage(spread, r, Math.sqrt(Math.max(0, d2))))
      if (!visible) break
    }
    return exposure * visible
  }

  private shoot(p: Pilot, end: Vec3, frame: GameFrame, camera: PerspectiveCamera, pulseAge = -1) {
    const local = p.id === frame.localId
    const cockpit = local && frame.settings.cockpit
    const pulse = pulseAge >= 0
    const missed = !pulse && p.target === -1
    const color = (pulse ? PLASMA : CUTTER)[p.team]
    const distance = camera.position.distanceTo(p.pos)
    const strength = (local ? 1 : .65 / (1 + distance / 350)) * (pulse ? 1 - pulseAge : 1)
    const [x, y, z] = PORTS[p.ship]
    const count = local || distance < 170 ? 2 : 1
    for (let i = 0; i < count; ++i) {
      const side = i ? -1 : 1
      const start = this.socket
      if (cockpit) {
        // The hull is hidden from the pilot. Continue the rays below the
        // instrument deck even at the widest boost field of view.
        start.set(1.72 * side, -1.88, -2.25).applyQuaternion(camera.quaternion).add(camera.position)
      } else {
        start.set(x * side, y, z).applyAxisAngle(Z, p.bank).applyQuaternion(p.rot).add(p.pos)
      }
      // Negative width flags a cutter passing through empty space.
      this.beams.add(start, pulse ? .56 : missed ? -.24 : .34, end, pulse ? pulseAge : -1, color, strength)
      if (!cockpit) this.flashes.add(start, pulse ? 1.89 : 1.42, GLOW, .33, color, strength)
    }
    if (local) {
      this.muzzle.position.set(0, y + 1.6, z).applyAxisAngle(Z, p.bank).applyQuaternion(p.rot).add(p.pos)
      this.muzzle.color.setRGB(...color)
      this.muzzle.intensity = strength * (pulse ? 33 : 12)
      this.muzzle.distance = 8
    }
  }

  private light(p: Vec3, color: RGB, power: number, reach: number, priority: number, minePeak = 0) {
    let selected = this.primary
    const ranks = this.priorities
    let i = 0
    for (let j = 1; j < ranks.length; ++j) if (ranks[j] < ranks[i]) i = j
    if (priority > this.priority) {
      // Preserve the displaced source if it was stronger than the others.
      if (this.priority > ranks[i]) {
        const old = this.secondary[i]
        ranks[i] = this.priority
        old.position.copy(selected.position)
        old.color.copy(selected.color)
        old.distance = selected.distance
        old.intensity = selected.intensity
      }
      this.priority = priority
      this.minePeak = minePeak
    } else {
      if (priority <= ranks[i]) return
      ranks[i] = priority
      selected = this.secondary[i]
    }
    selected.position.copy(p)
    selected.color.setRGB(...color)
    selected.intensity = power
    selected.distance = reach
  }

  private cutter(p: Pilot, frame: GameFrame, camera: PerspectiveCamera, dt: number) {
    const { state, settings } = frame
    const local = frame.localId === p.id
    const rock = state.rocks[p.target]
    const end = this.contact.copy(p.end)
    const victim = state.pilots[-p.target - 2]
    if (victim) {
      this.shields.strike(end, p, victim, p.end, !!(victim.safe || victim.shield),
        local || frame.localId === victim.id || camera.position.distanceTo(victim.pos) < 150)
      this.shields.contact(end, victim, end)
    } else if (rock) {
      rockContact(end, rock, p.pos, p.end, state.time, camera, settings.quality)
      const last = this.lastCut[p.id]
      last.point.copy(end)
      last.target = rock.id
      last.time = state.time
    }
    this.shoot(p, end, frame, camera)
    if (p.target === -1 || rock?.respawn) return
    const distance = camera.position.distanceTo(end)
    const normal = this.normal.subVectors(p.pos, end).normalize()
    const heat = rock ? 1 - rock.hp / rock.maxHp : .28
    const color = rock ? (rock.rare ? COBALT : isHot(rock, state) ? GOLD : COPPER)
      : victim?.shield || victim?.safe ? SHIELD : FIRE
    const flicker = settings.reducedMotion ? 1 : 1 + .065 * Math.sin(93 * state.time + p.id)
    const intensity = (local ? 1 : .59) * (1 + heat * .6) * flicker
    end.addScaledVector(normal, .34)
    this.flashes.add(end, (5.8 + heat * 3.9) * flicker, FLASH, .5, color, intensity)
    const rate = (local ? 217 : distance < 180 ? 50 : 8) * (settings.quality === 'low' ? .55 : 1)
    const count = Math.floor(rate * (1 + heat) * dt + this.random())
    if (!victim && count > 0) this.debris.spray(end, normal, state.time, color, count, .75 + heat * .7)
    end.addScaledVector(normal, 1.64)
    this.light(end, rock?.rare ? BLUE_FLASH : color, 91 * intensity, 15, local ? 2 : 1 / (1 + distance))
  }

  private start(event: GameEvent, frame: GameFrame, camera: PerspectiveCamera) {
    const { state, localId, settings } = frame
    const start = state.time
    const { actor, target, kind, pos } = event
    const pilot = state.pilots[actor]
    const victim = state.pilots[-target - 2]
    const local = actor === localId || victim?.id === localId
    const distance = camera.position.distanceTo(pos)
    // Scale remote ejecta with projected area. Keep the local event detailed
    // even when a group of miners breaks its targets in the same frame.
    const detail = (local ? 1 : 1 / (1 + (distance / 148) ** 2)) * (settings.quality === 'low' ? .56 : 1)
    let duration = 0
    let strike: Vector3 | undefined
    if (victim && !victim.respawn && (kind === 'pulse' || kind === 'hit' || kind === 'shield')) {
      // Pulses can arrive faster than the separate audio hit notification.
      // Merge the notifications for one tick into one physical contact.
      const linked = (type: GameEvent['kind']) => frame.events.some(e =>
        e.kind === type && e.target === target && e.actor === actor && e.time === event.time)
      if ((kind !== 'pulse' && linked('pulse')) || (kind === 'shield' && linked('hit'))) return
      const broken = kind === 'shield' || linked('shield')
      const shielded = !!(broken || victim.shield || victim.safe)
      const point = kind === 'shield' && pilot.target === target ? pilot.end : pos
      const offset = new Vector3()
      const angle = this.shields.strike(offset, pilot, victim, point, shielded, local || distance < 150)
      this.shields.contact(this.contact, victim, offset)
      this.normal.subVectors(pilot.pos, this.contact).normalize()
      this.debris.ricochet(this.contact, this.normal, victim.vel, start, broken ? RUPTURE : shielded ? SHIELD : FIRE,
        Math.ceil((broken ? 25 : shielded ? 8 : 18) * detail), shielded)
      duration = broken ? .43 : shielded ? .225 : .158
      this.transient.push({ event, start, duration, shipHit: { offset, angle, broken, shielded } })
      return
    }
    if (kind === 'mine' || kind === 'kill') {
      const rock = state.rocks[target]
      if (rock) {
        // A reliable receipt can follow the next ore snapshot. Capture
        // the fallback once for local events without a recorded deposit.
        if (event.rare === undefined) event = { ...event, rare: !!rock.rare }
        const last = this.lastCut[actor]
        if (event.time >= this.launchedAt[actor] && pilot.target === target) {
          strike = rockContact(new Vector3(), rock, pilot.pos, pilot.end, event.time, camera, settings.quality)
        } else if (last.target === target && start - last.time < .25) strike = last.point.clone()
      }
      const color = victim ? FIRE : event.rare ? COBALT : event.hot ? GOLD : COPPER
      this.debris.burst(event, start, detail, color, victim, victim && this.previousVelocity[victim.id])
      duration = victim ? .46 : .34
    } else if (kind === 'pulse') {
      duration = .117
      const rock = state.rocks[target]
      if (rock && !rock.respawn) {
        rockContact(this.contact, rock, pilot.pos, pos, start, camera, settings.quality)
        this.normal.subVectors(pilot.pos, this.contact).normalize()
        this.debris.spray(this.contact, this.normal, start, rock.rare ? COBALT : COPPER, Math.ceil(8 * detail), .67)
      }
    } else if (kind === 'collision' && state.rocks[target]) {
      this.normal.subVectors(pos, state.rocks[target].pos).normalize()
      this.debris.spray(pos, this.normal, start, state.rocks[target].rare ? COBALT : COPPER, Math.ceil(20 * detail), 1.8)
    }
    if (duration) this.transient.push({ event, start, duration, strike })
  }

  private show({ event, strike, duration, shipHit }: Transient, age: number, frame: GameFrame, camera: PerspectiveCamera) {
    const { state, localId, settings } = frame
    const { actor, kind, target, pos, radius } = event
    const pilot = state.pilots[actor]
    const victim = state.pilots[-target - 2]
    const power = (1 - age) ** 2 * (settings.reducedMotion ? .46 : 1)
    if (shipHit) {
      if (victim.respawn) return
      const { offset, angle, shielded, broken } = shipHit
      this.shields.contact(this.contact, victim, offset)
      const pulseAge = age * duration / .117
      if (kind === 'pulse' && pulseAge < 1 && !pilot.respawn) {
        this.shoot(pilot, this.contact, frame, camera, pulseAge)
      }
      const color = broken ? RUPTURE : shielded ? SHIELD : HULL_LIGHT
      const own = victim.id === localId
      const local = actor === localId || own
      const size = broken ? 5.2 : shielded ? 2.85 : 3.4
      const flare = broken ? .82 * (1.-MathUtils.smoothstep(age,.03,.35)) : shielded ? .61 : .91
      this.flashes.add(this.contact, size, FLASH, .29, color, power * flare)
      if (shielded && !(own && settings.cockpit)) {
        this.shields.discharge(victim, offset, angle, age, broken)
      }
      if (shielded) this.shields.reflection(this.contact, victim, offset, angle, age, broken)
      else this.contact.addScaledVector(this.normal.subVectors(pilot.pos, this.contact).normalize(), .52)
      const priority = local ? (own ? 3.8 : 3) : 1 / (1 + camera.position.distanceTo(this.contact))
      this.light(this.contact, color, (broken ? 109 : shielded ? 83 : 29) * power, 14, priority * power)
    } else if (kind === 'pulse') {
      if (pilot.respawn) return
      const rock = state.rocks[target]
      this.contact.copy(pos)
      if (rock && !rock.respawn) rockContact(this.contact, rock, pilot.pos, pos, state.time, camera, settings.quality)
      this.shoot(pilot, this.contact, frame, camera, age)
      if (target !== -1) this.flashes.add(this.contact, 4.9, FLASH, .48, PLASMA[pilot.team], power)
    } else {
      const ship = kind === 'kill'
      const rare = event.rare
      const color = ship ? FIRE : rare ? BLUE_FLASH : event.hot ? GOLD : COPPER
      // The first flash belongs to the last cut, including glancing hits.
      // The core becomes visible through the gaps as the blocks separate.
      const opening = strike ? MathUtils.smoothstep(age, 0, .14) : 1
      if (strike && age < .30) {
        const offset = this.normal.subVectors(camera.position, strike).length()
        this.contact.copy(strike).addScaledVector(this.normal.normalize(), Math.min(offset * .28, radius * (.08 + age)))
        const size = Math.min(12, 4 + .44 * radius)
        this.flashes.add(this.contact, size, FLASH, .66, color, 2.1 * power * (1 - age / .30))
      }
      const distance = this.normal.subVectors(camera.position, pos).length()
      this.normal.normalize()
      // The first incandescent dust crosses the near rim as the shell opens.
      const front = ship ? .9 : 1.12 + .66 * age
      this.contact.copy(pos).addScaledVector(this.normal, Math.min(.69 * distance, front * radius))
      const size = radius * (ship ? 4.46 : 1.75) * (.82 + age)
      // When the strike has its own white core, only scatter light from the
      // opening shell. A second sharp point would read as a separate hit.
      this.flashes.add(this.contact, size, FLASH, strike ? -.38 : .53, color, (ship ? 1.43 : 1.14) * power * opening)
      const significance = actor === localId || victim?.id === localId ? 5 : size / (1 + distance)
      // The visible disc is small, but its flash reaches even a stationary
      // miner. Cap the energy at point-blank range to preserve hull detail.
      const energy = Math.min((ship ? 172 : 74) * radius * radius, 6 * distance * distance)
      this.light(pos, ship ? HULL_LIGHT : rare ? BLUE_FLASH : EJECTA_LIGHT, energy * power,
        radius * (ship ? 15 : 8.6), significance * power, ship ? 0 : energy)
    }
  }

  reset() {
    this.uniforms.seconds.value = 0
    this.root.visible = false
    this.impact.intensity = 0
    for (const light of this.sources) light.intensity = 0
    this.transient.length = 0
    this.launchedAt.fill(0)
    this.debris.reset()
    for (const v of this.previousVelocity) v.set(0, 0, 0)
    for (const cut of this.lastCut) cut.target = -1
  }

  dispose() {
    this.root.removeFromParent()
    this.debris.dispose()
    for (const batch of [this.shields, this.beams, this.flashes, this.dust]) batch.dispose()
    for (const light of [this.impact, ...this.sources]) {
      light.removeFromParent()
      light.dispose()
    }
    this.uniforms.grain.value.dispose()
  }
}
