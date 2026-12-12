import {
  Frustum, MathUtils, Matrix4, Quaternion, RepeatWrapping, ShaderMaterial,
  Sphere, TextureLoader, Vector3, Vector4, type DataArrayTexture, type PerspectiveCamera, type PointLight, type Scene, type Texture,
} from 'three'
import { isHot, MAX_ACTIVE_ROCKS } from '../sim/field'
import { CHIP_WARNING, chipSecondsLeft, SPLIT_COOLDOWN } from '../sim/split'
import type { Asteroid, GameFrame, Settings, Vec3 } from '../types'
import { PLANET_COS, PLANET_DIR, SUN_DIR } from './sky'
import { stationRocks } from './stations'
import type { DriveLight } from './illumination'
import { IncidentLight } from './rocks/incident'
import { Reforming } from './rocks/reform'
import { Belt } from './rocks/belt'
import { SurfaceBatch } from './rocks/lod'
import { rockVertex, rockFragment } from './rocks/shaders'
import { loadSurfaces, rockContact, rockDetail, rotation } from './rocks/surface'

// Projected center, radius as a fraction of viewport height, distance, body.
// The near rock crops at the bottom right, outside the ship's silhouette.
const showcase = [
  [1.06, 1.125, .402, 10, 4], [.058, .948, .055, 49, 6], [.164, .899, .027, 80, 2],
  [.267, .783, .041, 93, 0], [.354, .557, .022, 177, 7], [.408, .944, .031, 126, 3],
  [.679, .847, .027, 120, 1], [.758, .821, .016, 220, 4], [.993, .487, .018, 180, 8],
  [.312, .645, .011, 226, 9], [.253, .674, .009, 241, 6], [.163, .803, .012, 269, 1],
  [.089, .74, .008, 325, 6], [.024, .895, .009, 224, 5], [.221, .85, .015, 130, 0],
]

// Do not replay an old collapse when a hidden tab or peer catches up.
const chipWindow = .4
const noContact = new Vector3(3, 3, 3)
const delta = new Vector3()

/** Shared uniforms keep the exposed fracture faces and intact rock continuous. */
export interface SurfaceMaps {
  terrain: { value: DataArrayTexture | null }
  slate: { value: Texture | null }
  regolith: { value: Texture | null }
}

interface Shadow {
  caster?: Asteroid
}

// Area of overlap between two projected discs, as a fraction of the
// receiving disc. Small particles see the finite disc of the star.
export function coverage(r: number, b: number, d: number) {
  if (d <= Math.abs(r - b)) return Math.min(1, (b * b) / (r * r))
  const x = (d * d + r * r - b * b) / (2 * d)
  const y = Math.sqrt(Math.max(0, r * r - x * x))
  const a = r * r * Math.atan2(y, x) + b * b * Math.atan2(y, d - x)
  return MathUtils.clamp((a - d * y) / (Math.PI * r * r), 0, 1)
}

/** Fragments use the average. Intact surfaces project the strongest
 * occluder's actual silhouette instead, in the fragment shader. */
export function sunlight(position: Vec3, radius: number, rocks: readonly Asteroid[], shadow?: Shadow) {
  let visibility = 1
  if (shadow) shadow.caster = undefined
  for (const other of rocks) {
    if (other.respawn) continue
    delta.subVectors(other.pos, position)
    const along = delta.dot(SUN_DIR)
    if (along <= 0) continue
    const lateralSq = delta.lengthSq() - along * along
    const r = Math.max(.001, radius, .00465 * along)
    const edge = r + other.radius
    if (lateralSq >= edge * edge) continue
    const transmitted = 1 - coverage(r, other.radius, Math.sqrt(Math.max(0, lateralSq)))
    if (transmitted < visibility) {
      visibility = transmitted
      if (shadow) shadow.caster = other
    }
  }
  return visibility
}

export class Rocks {
  /** Bodies between the pilot and chase camera cannot eclipse the lens. */
  readonly hidden = new Set<number>()
  readonly surfaceMaps: SurfaceMaps = {
    terrain: { value: null }, slate: { value: null }, regolith: { value: null },
  }
  private time = 0
  private seed = -1
  private lastFractures = 0
  // A negative entry marks the last live frames. A time marks the first inactive one.
  private readonly expiring = new Map<number, number>()
  private readonly spots = new Map<number, { point: Vector3; time: number }>()
  private readonly incident = new IncidentLight()
  private menuTime = 0
  private readonly belt = new Belt()
  private readonly materials: ShaderMaterial[]
  private readonly reform: Reforming
  private readonly levels: SurfaceBatch[]
  private readonly frustum = new Frustum()
  private readonly matrix = new Matrix4()
  private readonly sphere = new Sphere()
  private readonly position = new Vector3()
  private readonly view = new Vector3()
  private readonly orientation = new Quaternion()
  private readonly inverse = new Quaternion()
  private readonly splitFace = new Vector4()
  private readonly activeBeams = new Map<number, number>()
  private readonly shadow: Shadow = {}
  private loaded = false
  private readonly detail = { level: 0, blend: 0 }
  private quality: Settings['quality'] = 'auto'
  readonly ready: Promise<void>

  constructor(private readonly scene: Scene) {
    const uniforms = {
      ...this.surfaceMaps,
      sunlight: { value: SUN_DIR }, planet: { value: PLANET_DIR },
      planetCos: { value: PLANET_COS }, sourceCount: this.incident.count,
      origins: this.incident.centers, flux: this.incident.flux,
    }
    this.materials = [false, true].map(close => new ShaderMaterial({
      uniforms, vertexShader: rockVertex, fragmentShader: rockFragment,
      defines: close ? { CLOSE: 1 } : {},
    }))
    const settling = new ShaderMaterial({
      uniforms, vertexShader: rockVertex, fragmentShader: rockFragment,
      defines: { SETTLING: 1, CLOSE: 1 }, transparent: true, depthWrite: false,
    })
    this.materials.push(settling)
    this.reform = new Reforming(settling)
    // Each family contributes either its parent or its live pieces. The
    // three coarse grids can also hold the entire non-playable belt.
    const bodies = Math.max(MAX_ACTIVE_ROCKS + stationRocks.length, showcase.length)
    this.levels = [4, 8, 16, 32, 64, 128, 256].map(n =>
      new SurfaceBatch(n, bodies + (n <= 16 ? this.belt.capacity : 0), this.materials[n >= 64 ? 1 : 0]))
    this.levels.push(...this.reform.batches)
    const loader = new TextureLoader()
    this.ready = Promise.all([
      loadSurfaces(),
      loader.loadAsync('./rocks/slate.jpg'),
      loader.loadAsync('./rocks/regolith.jpg'),
    ]).then(([terrain, slate, regolith]) => {
      for (const scan of [slate, regolith]) {
        scan.wrapS = scan.wrapT = RepeatWrapping
        scan.anisotropy = 2
      }
      this.surfaceMaps.terrain.value = terrain
      this.surfaceMaps.slate.value = slate
      this.surfaceMaps.regolith.value = regolith
      this.loaded = true
    })
    scene.add(this.belt, ...this.levels)
  }

  private visible(pos: Vec3, radius: number) {
    this.sphere.center.copy(pos)
    this.sphere.radius = radius * 1.15
    return this.frustum.intersectsSphere(this.sphere)
  }

  private submit(camera: PerspectiveCamera, id: number, pos: Vec3, radius: number, q: Quaternion,
    heat = 0, kind = -1, spot = noContact, caster?: Asteroid, split?: Vector4) {
    const distance = Math.max(1, camera.position.distanceTo(pos))
    const inert = kind === -1
    if (inert && distance < 30) {
      radius *= MathUtils.smoothstep(distance, 5, 30)
      if (radius < .001) return
    }
    rockDetail(this.detail, radius * camera.projectionMatrix.elements[5] / distance, this.quality, inert)
    const { level, blend } = this.detail
    this.levels[level].push(id, pos, radius, q, blend, heat, kind, spot, this.time, caster, split)
  }

  private begin(camera: PerspectiveCamera, settings: Settings, time: number, frame?: GameFrame) {
    this.time = time
    this.incident.count.value = 0
    const low = settings.quality === 'low'
    this.belt.update(low, frame?.state)
    this.quality = settings.quality
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const level of this.levels) level.count = 0
    for (const [i, body] of this.belt.boulders.entries()) {
      if (!this.visible(body.pos, body.radius)) continue
      this.submit(camera, i, body.pos, body.radius, rotation(this.orientation, i, time * .11))
    }
    for (const chips of frame ? [this.belt.distant, this.belt.near] : [this.belt.distant]) {
      for (let i = 0; i < chips.length; i++) {
        const chip = chips[i]
        if (this.visible(chip.pos, chip.radius)) this.submit(camera, i, chip.pos, chip.radius, chip.q)
      }
    }
  }

  private clearFlight() {
    this.spots.clear()
    this.expiring.clear()
    this.reform.reset()
  }

  menu(camera: PerspectiveCamera, dt: number, settings: Settings) {
    if (!this.loaded) return
    if (!settings.reducedMotion) this.menuTime += dt
    this.clearFlight()
    const t = this.menuTime
    this.begin(camera, settings, t)
    const width = 2 / camera.projectionMatrix.elements[0]
    const height = 2 / camera.projectionMatrix.elements[5]
    for (const [x, y, size, depth, id] of showcase) {
      if (camera.aspect < 1 && depth < 50) continue
      const drift = Math.sin(.16 * t + id)
      const z = depth * (1 + .021 * drift)
      this.position.set(
        (x - .5) * width * z + .185 * drift,
        (.5 - y) * height * z + .083 * Math.sin(.28 * t + id),
        -z,
      )
      const radius = depth * height * size
      if (this.position.dot(SUN_DIR) / this.position.length() + .5 * size * size > .989) continue
      this.submit(camera, id, this.position, radius, rotation(this.orientation, id, t * .43), 0, -2)
    }
    for (const level of this.levels) level.flush()
  }

  // A dormant slot alone cannot tell a paid cut from an unclaimed chip.
  // Watch only the last live frames. A peer can receive the fracture
  // counter before the mine event, so skip uncertain collapses.
  private trackChipExpiry(frame: GameFrame) {
    const { state, localId, events } = frame
    const fractures = state.fractures[0] + state.fractures[1]
    let unknown = fractures - this.lastFractures
    this.lastFractures = fractures
    if (!this.expiring.size) return
    if (frame.tutorial || state.pilots[localId].respawn || state.time - this.time > chipWindow) {
      this.expiring.clear()
      return
    }
    for (const event of events) {
      if (event.kind !== 'mine') continue
      this.expiring.delete(event.target)
      if (event.time > this.time) unknown--
    }
    for (const [id, start] of this.expiring) {
      // Each visible live chip renews its entry below.
      const stale = start < 0 ? unknown > 0 : state.time - start > .9
      if (!state.rocks[id]?.respawn || stale) this.expiring.delete(id)
      else if (start < 0) this.expiring.set(id, state.time)
    }
  }

  play(camera: PerspectiveCamera, frame: GameFrame, jumped = false) {
    this.hidden.clear()
    if (!this.loaded) return
    const { state, localId, settings } = frame
    const pilot = state.pilots[localId]
    if (jumped || this.seed !== state.seed || state.time < this.time) this.clearFlight()
    this.trackChipExpiry(frame)
    this.reform.begin()
    this.seed = state.seed
    this.incident.aft.set(0,0,1).applyQuaternion(pilot.rot)
    this.begin(camera, settings, state.time, frame)
    for (const { id, pos, radius, q } of stationRocks) {
      if (this.visible(pos, radius)) this.submit(camera, id, pos, radius, q, 0, -2)
    }
    this.activeBeams.clear()
    for (const p of state.pilots) {
      if (p.fire === 1 && p.target >= 0 && !p.respawn && (!this.activeBeams.has(p.target) || p.id === localId)) {
        this.activeBeams.set(p.target, p.id)
      }
    }
    const chase = this.view.subVectors(camera.position, pilot.pos)
    const distance = chase.length()
    chase.normalize()
    for (const rock of state.rocks) {
      if (rock.respawn) {
        this.spots.delete(rock.id)
        if (!frame.tutorial && rock.parent === undefined && !rock.hp && rock.respawn < 2.8 &&
          this.visible(rock.pos, rock.radius * 1.6)) {
          sunlight(rock.pos, rock.radius, state.rocks, this.shadow)
          this.reform.show(camera, rock, frame, this.shadow.caster)
        } else if (rock.parent !== undefined) {
          const start = this.expiring.get(rock.id)
          if (start !== undefined && this.visible(rock.pos, rock.radius * 1.8)) {
            sunlight(rock.pos, rock.radius, state.rocks, this.shadow)
            this.reform.crumble(camera, rock, frame, start - state.time, this.shadow.caster)
          }
        }
        continue
      }
      if (!this.visible(rock.pos, rock.radius)) continue
      // Suppress only the object that would lie between pilot and chase lens.
      // A forward impact should still fill the frame.
      if (!settings.cockpit && !pilot.respawn) {
        delta.subVectors(rock.pos, pilot.pos)
        const depth = delta.dot(chase)
        if (depth > 0 && delta.addScaledVector(chase, -Math.min(distance, depth)).lengthSq() <
          (1.15 * rock.radius + 1) ** 2) {
          this.hidden.add(rock.id)
          continue
        }
      }
      const q = rotation(this.orientation, rock.id, state.time)
      const beam = this.activeBeams.get(rock.id)
      let spot = this.spots.get(rock.id)
      if (beam !== undefined) {
        const p = state.pilots[beam]
        if (!spot) {
          spot = { point: new Vector3(), time: 0 }
          this.spots.set(rock.id, spot)
        }
        rockContact(spot.point, rock, p.pos, p.end, state.time, camera, settings.quality)
          .sub(rock.pos).divideScalar(rock.radius).applyQuaternion(this.inverse.copy(q).invert())
        spot.time = state.time
      }
      // A hot cut rotates with its parent. The white core cools first,
      // leaving a dull ember which halves in brightness every 50 ms.
      const age = spot ? state.time - spot.time : 1
      const heat = age < .30 ? (2 - rock.hp / rock.maxHp) * Math.pow(2, -20*age) : 0
      // The fresh cut faces the parent at ejection. Keep that direction
      // fixed in the turning chip. Practice freezes the parent's timer.
      if (rock.parent !== undefined) {
        const parent = state.rocks[rock.parent]
        const elapsed = frame.tutorial?.stage === 'chip' ? frame.tutorial.elapsed : SPLIT_COOLDOWN - parent.respawn
        const spin = rotation(this.inverse, rock.id, state.time - elapsed)
        delta.subVectors(parent.pos, rock.pos).normalize().applyQuaternion(spin.invert())
        this.splitFace.set(delta.x, delta.y, delta.z, 1 - MathUtils.smoothstep(elapsed, 0, .66))
      }
      sunlight(rock.pos, rock.radius, state.rocks, this.shadow)
      if (rock.parent !== undefined && !frame.tutorial && !pilot.respawn) {
        const left = chipSecondsLeft(state.rocks, rock)
        if (left < chipWindow) this.expiring.set(rock.id, -1)
        if (left > 0 && left <= CHIP_WARNING && beam === undefined) {
          this.reform.crumble(camera, rock, frame, left, this.shadow.caster)
        }
      }
      const kind = Number(isHot(rock, state)) + (rock.rare ? 2 : 0)
      this.submit(camera, rock.id, rock.pos, rock.radius, q, heat, kind,
        spot?.point ?? noContact, this.shadow.caster, rock.parent === undefined ? undefined : this.splitFace)
    }
    for (const level of this.levels) level.flush()
  }

  illuminate(camera: PerspectiveCamera, drive: DriveLight, sources: readonly PointLight[]) {
    this.incident.update(camera, drive, sources)
  }

  dispose() {
    this.scene.remove(this.belt, ...this.levels)
    this.clearFlight()
    this.belt.dispose()
    for (const level of this.levels) level.dispose()
    for (const material of this.materials) material.dispose()
    for (const map of Object.values(this.surfaceMaps)) map.value?.dispose()
  }
}
