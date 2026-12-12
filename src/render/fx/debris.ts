import { BufferGeometry, Float32BufferAttribute, MathUtils, type IUniform, type Object3D, Quaternion, Vector3 } from 'three'
import type { Asteroid, GameEvent, Pilot, Vec3 } from '../../types'
import { isBig } from '../../fleet'
import { seededRandom } from '../../sim/field'
import { sunlight } from '../rocks'
import { rockLayer } from '../rocks/layers'
import { rotation } from '../rocks/surface'
import { SOLAR_LAYER, SUN_DIR } from '../sky'
import { Batch, type RGB } from './batch'
import { sparkShader } from './light'
import { cloudShader, fragmentShader } from './ejecta'
import { fractureGeometry, fractureShader } from './fracture'
import { wreckGeometry, wreckShader } from './wreck'
import slabs from './slabs.json'

export const COPPER: RGB = [1.55, .136, .008]
export const GOLD: RGB = [1.76, .35, .013]
export const FIRE: RGB = [1.85, .075, .004]
const SILT: RGB = [.65, .71, .84]
const ZERO = new Vector3()
const ROLL = new Vector3(0, 0, 1)
const SECTOR_HASH = new Vector3(19.752, 7.29, 3.54)

// These bounds only select meshes for the solar camera. The actual
// silhouettes decide how much of the sun reaches the lens.
function crossesSun(offset: Vector3, radius: number) {
  const depth = offset.dot(SUN_DIR)
  const limit = radius + Math.max(0, depth) * .008
  return depth + radius >= 0 && offset.lengthSq() - depth * depth < limit * limit
}

export class Debris {
  private rocks: Asteroid[] = []
  private readonly shards: Batch
  private readonly clouds: Batch
  private readonly sparks: Batch
  private readonly fractures: Batch
  private readonly hulls: Batch[] = []
  readonly batches: Batch[]
  private readonly orientation = new Quaternion()
  private readonly bank = new Quaternion()
  private readonly position = new Vector3()
  private readonly axis = new Vector3()
  private readonly grit = new Vector3()
  private readonly scatter = seededRandom(3571)
  private readonly ions = seededRandom(7396)
  private readonly velocity = new Vector3()

  constructor(private readonly parent: Object3D, private readonly uniforms: Record<string, IUniform>,
    private readonly random: () => number) {
    // The four Blender meshes have identical topology. Select the radius
    // and exposed face mask for each stone without extra draw calls.
    const fragments = new BufferGeometry()
    fragments.setAttribute('position', new Float32BufferAttribute(slabs.directions, 3))
    fragments.setAttribute('sector', new Float32BufferAttribute(slabs.radii, 4))
    fragments.setAttribute('pigment', new Float32BufferAttribute(slabs.cleavage, 4))
    fragments.setIndex(slabs.indices)
    this.shards = new Batch(parent, uniforms, {
      name: 'Slabs and plating', order: 0, shader: fragmentShader, capacity: 768,
      blend: 'opaque', geometry: fragments,
    })
    this.clouds = new Batch(parent, uniforms, {
      name: 'Expanding ejecta', order: 60, shader: cloudShader, capacity: 280, blend: 'dust',
    })
    this.sparks = new Batch(parent, uniforms, {
      name: 'Incandescent grains', order: 63, shader: sparkShader, capacity: 2400,
    })
    this.fractures = new Batch(parent, uniforms, {
      name: 'Fractured crust', order: 0, shader: fractureShader, capacity: 24,
      blend: 'opaque', geometry: fractureGeometry(),
    })
    this.batches = [this.shards, this.clouds, this.sparks, this.fractures]
  }

  prepareHull(id: number, source: BufferGeometry) {
    if (this.hulls[id]) return
    const hull = new Batch(this.parent, this.uniforms, {
      name: 'Wreck ' + id, order: 0, shader: wreckShader, capacity: 8,
      blend: 'opaque', geometry: wreckGeometry(source),
    })
    this.hulls[id] = hull
    this.batches.push(hull)
  }

  begin(now: number, rocks: Asteroid[]) {
    this.rocks = rocks
    for (const batch of this.batches) batch.expire(now)
  }

  solarCasters(eye: Vector3, time: number, warming: boolean) {
    let active = false
    for (const batch of this.batches) {
      const { mesh } = batch
      if (mesh.material.transparent) continue
      if (warming || (mesh.visible && this.crossing(batch, eye, time))) {
        mesh.layers.enable(SOLAR_LAYER)
        active = true
      } else mesh.layers.disable(SOLAR_LAYER)
    }
    return active
  }

  private crossing(batch: Batch, eye: Vector3, time: number) {
    const { geometry } = batch.mesh
    const { iCenter, iVector, iTint, sector } = geometry.attributes
    const { axis, position, orientation: q, velocity } = this
    for (let i = 0; i < geometry.instanceCount; i++) {
      const t = Math.max(0, time - iCenter.getW(i))
      const size = Math.abs(iTint.getW(i))
      position.fromBufferAttribute(iCenter, i).sub(eye)
      if (batch !== this.fractures) {
        // A wreck inherits the pilot velocity in iTint. Its panels then
        // spread at up to 33 m/s. A single slab carries its own velocity.
        const slab = batch === this.shards
        velocity.fromBufferAttribute(slab ? iVector : iTint, i)
        position.addScaledVector(velocity, t)
        if (crossesSun(position, slab ? 1.43 * size : 20 + 33 * t)) return true
        continue
      }

      // Match fractureShader's twelve moving pivots. A sphere around
      // each pivot contains the spinning piece even before camera fade.
      const travel = t * (11 + .93 * size)
      if (!crossesSun(position, 1.75 * size + 1.55 * travel)) continue
      q.set(iVector.getX(i), iVector.getY(i), iVector.getZ(i), 0)
      q.w = Math.sqrt(Math.max(0, 1 - q.lengthSq()))
      const duration = iVector.getW(i)
      const extent = 1.05 * size * (1 - MathUtils.smoothstep(t / duration, .41, 1))
      const fast = duration < 1
      const erosion = fast ? MathUtils.smoothstep(t, .006, .153) : MathUtils.smoothstep(t, .01, .24)
      for (let j = 0; j < sector.count; j += sector.count / 12) {
        axis.fromBufferAttribute(sector, j)
        const hash = axis.dot(SECTOR_HASH) + iTint.getZ(i)
        const seed = hash - Math.floor(hash)
        // Float precision can wrap the shader hash across zero.
        if (seed < .00002 || seed > .99998) return true
        const distance = .61 * size + travel * (.75 + .8 * seed)
        axis.applyQuaternion(q).multiplyScalar(distance).add(position)
        const loss = fast ? .8 + .12 * seed : .38 + .34 * seed
        if (crossesSun(axis, extent * (1 - loss * erosion))) return true
      }
    }
    return false
  }

  private direction(out: Vector3) {
    const theta = this.random() * Math.PI * 2
    const y = this.random() * 2 - 1
    const r = Math.sqrt(1 - y * y)
    return out.set(r * Math.cos(theta), y, r * Math.sin(theta))
  }

  // A fan of slower mineral grains follows the larger incandescent chips.
  // Keep the dust stream independent of the motion of the big blocks.
  private grains(p: Vec3, velocity: Vector3, time: number, power: number, light: number, count: number) {
    const { grit, scatter } = this
    for (let i = 0; i < count; ++i) {
      grit.set(scatter()-.5, scatter()-.5, scatter()-.5)
        .multiplyScalar(5 + power * 2.4).addScaledVector(velocity, .43 + .82 * scatter())
      const radius = power * (.012 + .048 * scatter() ** 3)
      this.sparks.add(p, time, grit, .25 + .47 * scatter(), SILT, -radius, light)
    }
  }

  // A glancing discharge sheds a few short-lived ions. Solid chips and
  // incandescent spray start only after a pulse reaches the plating.
  ricochet(p: Vec3, normal: Vector3, drift: Vec3, now: number, color: RGB, count: number, shielded: boolean) {
    const { velocity, axis, ions } = this
    axis.set(ions()-.5, ions()-.5, ions()-.5)
    axis.addScaledVector(normal, -axis.dot(normal)).normalize()
    for (let i = 0; i < count; ++i) {
      velocity.set(ions()-.5, ions()-.5, ions()-.5)
      velocity.addScaledVector(normal, .3 + (shielded ? .44 : 1.25) * ions())
      velocity.addScaledVector(axis, (i%3 ? 1 : -.85) * (.57 + .86 * ions()))
      velocity.normalize().multiplyScalar(15 + ions() * (shielded ? 28 : 39)).add(drift)
      const duration = .067 + ions() * (shielded ? .105 : .29)
      this.sparks.add(p, now, velocity, duration, color, (.036 + .084 * ions()) * (shielded ? .73 : 1))
    }
    if (!shielded && count >= 5) {
      velocity.sub(drift).multiplyScalar(.27).add(drift)
      this.shards.add(p, now, velocity, .53 + .44*ions(), color, -.09-.19*ions(), sunlight(p, .4, this.rocks))
    }
  }

  spray(p: Vec3, normal: Vec3, now: number, color: RGB, count: number, power: number) {
    const { velocity, random } = this
    // A broad cone and a narrower jet share the same outward normal.
    for (let i = 0; i < count; i++) {
      this.direction(velocity).addScaledVector(normal, i % 3 ? 1.1 : 2.8)
      velocity.normalize().multiplyScalar((12 + random() * 35) * power)
      this.sparks.add(p, now, velocity, .11 + random() * .34, color, .038 + .136 * random())
    }
    if (count > 2) this.grains(p, velocity, now, power, sunlight(p, .4, this.rocks), Math.min(20, count * 2))
    // Sample by grain count instead of frame count. A fast display still
    // sees the same number of dust puffs as a slower one.
    if (random() < count * .061) {
      this.direction(velocity).add(normal).normalize().multiplyScalar(5 * power)
      this.clouds.add(p, now, velocity, .35 + random() * .34, color, 3.8 * power, sunlight(p, 1, this.rocks))
    }
    if (random() < count * .038) {
      this.direction(velocity).add(normal).normalize().multiplyScalar(13 * power)
      this.shards.add(p, now, velocity, .6 + random() * .5, color, (.08 + random() * .41) * power,
        sunlight(p, .4, this.rocks))
    }
  }

  burst(event: GameEvent, now: number, detail: number, color: RGB, victim?: Pilot, inheritance = ZERO) {
    const { random, axis, velocity, position } = this
    const ship = event.kind === 'kill'
    const source = this.rocks[event.target]
    const parent = source && isBig(source)
    const chip = source?.parent !== undefined
    const fast = parent || chip
    const r = event.radius
    // Sample the penumbra once at release. The planet still fills the dark
    // faces and the short-lived incandescent grains produce their own light.
    const sun = sunlight(event.pos, r, this.rocks)
    const speed = ship ? 39 : 17 + r * .8
    const spines = Math.ceil((ship ? 8 : chip ? 7 : 14) * detail) + 2
    // The first jets vent from the lips of the split. Use the actual
    // visible bodies, including a guest's interpolated positions.
    let cursor = parent ? 0 : this.rocks.length
    for (let i = 0; i < spines; ++i) {
      this.direction(axis)
      let vent: Asteroid | undefined
      while (cursor < this.rocks.length) {
        const rock = this.rocks[cursor++]
        if (rock.parent === event.target && !rock.respawn) {
          vent = rock
          break
        }
      }
      // Ship loss vents along the wings and aft through the drive.
      if (victim) {
        axis.y *= .54
        axis.z *= .66
        if (i === 0) axis.z += 2.4
        axis.normalize().applyAxisAngle(ROLL, victim.bank).applyQuaternion(victim.rot)
      }
      const thrust = speed * (.68 + random())
      position.copy(event.pos).addScaledVector(axis, (.34 + .52 * random()) * r)
      if (vent) {
        velocity.subVectors(vent.pos, event.pos).normalize()
        axis.addScaledVector(velocity, -.7 * axis.dot(velocity)).normalize()
        position.copy(vent.pos).addScaledVector(axis, vent.radius).addScaledVector(velocity, -.18 * vent.radius)
        axis.addScaledVector(velocity, .43).normalize()
      }
      velocity.copy(axis).multiplyScalar(thrust * .69).add(inheritance)
      const powder = fast ? .5 + .37 * random() : .93 + .69 * random()
      this.clouds.add(position, now, velocity, powder, color, r * (ship ? -3.2 : fast ? .96 : 1.39), sun)
      if (!ship && detail > .28) this.grains(position, velocity, now, .16*r, sun, 4 + Math.ceil(detail*7))
      // Unequal spokes of luminous dust. Split grains continue on divergent
      // tangents after the compact flash has died away.
      for (let j = 0, n = 4 + random() * (3 + 14 * detail); j < n; ++j) {
        const cinder = j % 3 === 0
        this.direction(velocity).multiplyScalar(.08 + .62 * random()).add(axis)
        velocity.multiplyScalar(thrust * (1.25 + random() * 2.45) * (cinder ? .46 : 1)).add(inheritance)
        const duration = (.3 + random() * .66) * (fast ? .74 : 1)
        const size = (.082 + random() * .26) * (ship || chip ? .56 : 1)
        this.sparks.add(position, now, velocity, cinder ? duration * 1.4 : duration, color, cinder ? size * .42 : size)
      }
    }
    // At close range the original surface splits into twelve solid blocks.
    // Pack the equivalent quaternion with w >= 0 so it fits in three floats.
    const split = !ship && detail >= .28
    const wreck = victim && detail >= .22 && this.hulls[victim.ship]
    if (split) {
      const q = rotation(this.orientation, event.target, event.time)
      axis.set(q.x, q.y, q.z).multiplyScalar(q.w < 0 ? -1 : 1)
      // The signed heat distinguishes cobalt from heated iron without
      // adding a material or one more attribute to the whole batch.
      const heat = event.rare ? -color[1] : color[1]
      this.fractures.add(event.pos, now, axis, fast ? .78 : 2.45, [rockLayer(event.target), heat, random()], r, sun)
    } else if (wreck && victim) {
      const q = this.orientation.copy(victim.rot).multiply(this.bank.setFromAxisAngle(ROLL, victim.bank))
      axis.set(q.x, q.y, q.z).multiplyScalar(q.w < 0 ? -1 : 1)
      wreck.add(event.pos, now, axis, 1.62, [inheritance.x, inheritance.y, inheritance.z], random(), sun)
    }
    // Where real targets separate, even at long range, reserve the
    // large silhouettes for the pieces that the pilot can still mine.
    const large = split || wreck || fast ? 0 : 2 + Math.ceil(6 * detail)
    const turn = random() * Math.PI * 2
    const chips = (wreck ? 22 : chip ? 35 : 62) * detail
    for (let i = 0; i < large + chips; ++i) {
      if (i < large) {
        const y = 1 - (2 * i + 1) / large, a = turn + i * 2.39996
        const h = Math.sqrt(1 - y * y)
        axis.set(h * Math.cos(a), y, h * Math.sin(a))
      } else {
        this.direction(axis)
      }
      const scale = i < large ? .39 + .21 * random() : fast ? .012 + .076 * random() ** 3
        : .019 + (wreck ? .063 : .21) * random() ** 3
      position.copy(event.pos).addScaledVector(axis, r * (.58 + random() * .35 - .36 * scale))
      velocity.copy(axis).multiplyScalar(speed * (1.08 - scale) * (.65 + random())).add(inheritance)
      const duration = fast ? .47 + .46 * random() : 1.44 + 1.29 * random()
      this.shards.add(position, now, velocity, duration, color, scale * r * (ship ? -1 : 1), sun)
    }
  }

  finish() {
    for (const batch of this.batches) batch.commit()
  }

  reset() {
    for (const batch of this.batches) batch.clear()
  }

  dispose() {
    for (const batch of this.batches) batch.dispose()
  }
}
