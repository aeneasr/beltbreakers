import { MathUtils, Quaternion, Vector3, Vector4, type PerspectiveCamera, type ShaderMaterial } from 'three'
import { canReturn } from '../../sim'
import { ROOT_ROCKS, seededRandom } from '../../sim/field'
import { CHIP_WARNING } from '../../sim/split'
import type { Asteroid, GameFrame } from '../../types'
import { SUN_DIR } from '../sky'
import { SurfaceBatch } from './lod'
import { rockLayer } from './layers'
import { rotation, surfaceRadius } from './surface'

// Scatter small blocks over the relief. An odd stride through the spiral
// keeps them distributed over both hemispheres on the low setting.
const random = seededRandom(94761)
const pieces = 52
// Reserve one pass of fines and a second pass of larger flakes per chip.
const maxChips = 12
const fragments = Array.from({ length: pieces }, (_, i) => {
  const phi = 2.4 * i + .41 * random()
  const z = .98 - i * 1.96 / (pieces - 1)
  const xy = Math.sqrt(1 - z * z)
  const dir = new Vector3(xy * Math.cos(phi), xy * Math.sin(phi), z)
  const bend = new Vector3(.35, .91, -.21).cross(dir).normalize()
  return {
    dir, bend, size: .029 + .106 * random() ** 2, drift: .23 + .69 * random(),
    twist: .81 * random() - .32, start: .45 * random(),
  }
})

const center = new Vector3(), ray = new Vector3(), point = new Vector3(), parameters = new Vector3()
const spin = new Quaternion(), turn = new Quaternion()
const opening = new Vector4(), delta = new Vector3()

// Preserve a view through the gathering rubble to a live target. The
// opening stores a world direction and the angular radius at the camera.
function sight(camera: PerspectiveCamera, rock: Asteroid, frame: GameFrame, finish: number) {
  const { state, localId } = frame
  const pilot = state.pilots[localId]
  center.subVectors(rock.pos, camera.position)
  const distance = center.length()
  center.normalize()
  opening.set(0, 0, 0, 0)
  if (!pilot.respawn && (pilot.fire === 1 || pilot.target < -1)) {
    ray.subVectors(pilot.end, camera.position)
    if (ray.length() > distance - rock.radius) {
      ray.normalize()
      const width = rock.radius / distance
      if (center.distanceToSquared(ray) < (1.7 * width) ** 2) {
        opening.set(ray.x, ray.y, ray.z, (.91 - .58 * finish) * width)
        return
      }
    }
  }
  let priority = 0
  for (const other of state.rocks) {
    if (other.respawn) continue
    const weight = other.id === pilot.target ? 4 : other.rare ? 3 : other.parent !== undefined ? 2 : 0
    if (weight <= priority) continue
    ray.subVectors(other.pos, camera.position)
    const range = ray.length()
    if (range <= distance) continue
    ray.normalize()
    const margin = weight === 4 ? .88 - .55 * finish : .31 - .065 * finish
    const width = Math.max(other.radius / range, margin * rock.radius / distance)
    if (center.distanceToSquared(ray) > (1.25 * rock.radius / distance + 1.2 * width) ** 2) continue
    opening.set(ray.x, ray.y, ray.z, width)
    priority = weight
    if (weight === 4) break
  }
}

/** A cut on this root's own fragment holds its timer at four seconds.
 * A pilot or a beam aimed past the returning root can block the return.
 * The host retries once per second while the obstruction remains. */
export class Reforming {
  private chips = 0
  private readonly stamp = new Float64Array(ROOT_ROCKS)
  private readonly blocked = new Float64Array(ROOT_ROCKS)
  private readonly coverage = new Float32Array(ROOT_ROCKS)
  private readonly rubble: SurfaceBatch
  private readonly plates: SurfaceBatch
  readonly batches: SurfaceBatch[]

  constructor(material: ShaderMaterial) {
    this.rubble = new SurfaceBatch(8, (ROOT_ROCKS + 2 * maxChips) * pieces, material)
    this.plates = new SurfaceBatch(32, ROOT_ROCKS + maxChips, material)
    this.batches = [this.plates, this.rubble]
    for (const batch of this.batches) {
      batch.name = 'Settling material ' + batch.name
      batch.renderOrder = -700
    }
  }

  reset() {
    this.stamp.fill(0)
    this.blocked.fill(0)
  }

  begin() {
    this.chips = 0
  }

  // The cuttable surface stays opaque. Only loose grit moves before the
  // deadline. After it, uncovered islands of cold bedrock disintegrate.
  crumble(camera: PerspectiveCamera, rock: Asteroid, frame: GameFrame, left: number, caster?: Asteroid) {
    if (this.chips >= maxChips) return
    const { id, pos, radius } = rock
    const { state, settings } = frame
    const distance = camera.position.distanceTo(pos)
    const scaled = radius * camera.projectionMatrix.elements[5] / distance
    const opacity = MathUtils.smoothstep(scaled, .016, .043) * MathUtils.smoothstep(distance - radius, 2, 9)
    if (!opacity) return
    this.chips++
    const { time } = state
    const parent = rotation(spin, id, time)
    const layer = rockLayer(id)
    const expired = left <= 0
    opening.set(0, 0, 0, 0)
    if (expired) {
      sight(camera, rock, frame, 0)
      const crust = 1 - MathUtils.smoothstep(-left, 0, .32)
      if (crust) {
        parameters.set(.22 + .78 * crust, opacity, .73 * crust)
        this.plates.push(id, pos, radius, parent, 0, 0, -3, parameters, time, caster, opening)
      }
    }

    // Start fines at uneven points on the sculpt, with a higher release
    // rate near expiry. The last grains keep moving during the collapse.
    const count = settings.quality === 'low' || scaled < .054 ? 24 : pieces
    const motion = settings.reducedMotion ? .19 : 1
    for (let i = 0; i < (expired ? 2 * count : count); ++i) {
      const flake = i >= count
      const part = fragments[(i * 7 + id) % pieces]
      const release = flake ? .086 - .26 * part.start : CHIP_WARNING * (part.start / .45) ** 2
      const t = (release - left) / (flake ? .53 + part.drift * .39 : .67 + part.drift * .58)
      if (t <= 0 || t >= 1) continue
      const erosion = MathUtils.smoothstep(t, 0, flake ? .082 : .135) * (1 - MathUtils.smoothstep(t, .35, 1))
      const size = erosion * (flake ? .022 + 2.24 * part.size : .027 + .63 * part.size)
      if (size * scaled < .00024) continue
      const travel = motion * t
      const reach = surfaceRadius(layer, part.dir) * (flake ? .52 + .43 * part.drift : 1)
        + (.29 + part.drift) * travel * (flake ? .86 : 1.11)
      point.copy(part.dir).multiplyScalar(reach).addScaledVector(part.bend, travel * part.twist * .91)
        .applyQuaternion(parent).multiplyScalar(radius).add(pos)
      turn.setFromAxisAngle(part.bend, i + travel * (1.7 + part.twist * 3)).premultiply(parent)
      const occluder = !expired && !caster && delta.subVectors(pos, point).dot(SUN_DIR) > 0 ? rock : caster
      // Expose lighter fresh cuts on the fines. Their two fracture
      // planes taper each stone to a different thickness.
      parameters.set(.28 + .67 * part.drift, opacity, flake ? .48 : 1)
      this.rubble.push(id + i + 5, point, radius * size, turn, 0, 0, -5, parameters, time, occluder, opening)
    }
  }

  show(camera: PerspectiveCamera, rock: Asteroid, frame: GameFrame, caster?: Asteroid) {
    const { state, localId, settings } = frame
    const { id, pos, radius, respawn } = rock
    if (!(respawn > 0)) return
    const distance = camera.position.distanceTo(pos)
    const clearance = Math.min(distance, center.subVectors(pos, state.pilots[localId].pos).length()) - radius
    const near = MathUtils.smoothstep(clearance, 32, 62)
    if (!near) return
    const scaled = radius * camera.projectionMatrix.elements[5] / distance
    const phase = 1 - MathUtils.smoothstep(respawn, 1, 2.8)
    const time = state.time
    const parent = rotation(spin, id, time)

    // Keep an outer rim during a cut. Let the pilot tap without reopening
    // the whole rock between shots. A late release needs no extra delay.
    if (respawn < .89 && !canReturn(state, rock)) this.blocked[id] = time
    let target = 1 - MathUtils.smoothstep(respawn, .02, .89)
    const age = time - this.blocked[id]
    if (this.blocked[id] && age < .62) {
      const remaining = respawn + age
      const wait = .22 * MathUtils.smoothstep(remaining, .19, .60)
      const release = MathUtils.smoothstep(age, wait, Math.min(wait + .39, .76 * remaining))
      target = .40 + Math.max(0, target - .40) * release
    }
    const elapsed = time - this.stamp[id]
    const prev = this.coverage[id]
    const rate = Math.max(3, (1 - prev) / respawn)
    const finish = this.stamp[id] > 0 && elapsed >= 0 && elapsed < .25
      ? MathUtils.clamp(target, prev - 2.2 * elapsed, prev + rate * elapsed)
      : target
    this.stamp[id] = time
    this.coverage[id] = finish
    sight(camera, rock, frame, finish)
    parameters.set(phase, near, finish)
    this.plates.push(id, pos, radius, parent, 0, 0, -3, parameters, time, caster, opening)

    const loose = 1 - MathUtils.smoothstep(finish, .58, .998)
    if (scaled < .022 || !loose) return
    const layer = rockLayer(id)
    const count = settings.quality === 'low' ? 24 : pieces
    const opacity = near * loose * MathUtils.smoothstep(scaled, .022, .064)
    for (let i = 0; i < count; ++i) {
      const part = fragments[(i * 7 + id) % pieces]
      const visibility = MathUtils.smoothstep(phase, part.start, part.start + .18)
      if (!visibility) continue
      const settled = MathUtils.smoothstep(phase, part.start, 1)
      const travel = (1 - settled) * (settings.reducedMotion ? .15 : 1)
      const reach = surfaceRadius(layer, part.dir) - .70 * part.size + part.drift * travel
      point.copy(part.dir).multiplyScalar(reach).addScaledVector(part.bend, travel * part.twist)
        .applyQuaternion(parent).multiplyScalar(radius).add(pos)
      turn.setFromAxisAngle(part.bend, i + travel * part.twist * 3).premultiply(parent)
      parameters.set(phase, opacity * visibility, finish)
      const occluder = !caster && delta.subVectors(pos, point).dot(SUN_DIR) > 0 ? rock : caster
      this.rubble.push(id + i + 3, point, radius * part.size, turn, 0, 0, -4, parameters, time, occluder, opening)
    }
  }
}
