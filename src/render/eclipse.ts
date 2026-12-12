import { Quaternion, Vector3, type PerspectiveCamera } from 'three'
import type { GameFrame, Vec3 } from '../types'
import { SOLAR_DIAMETER, SUN_DIR } from './sky'
import { rockLayer } from './rocks/layers'
import { insideRock, rockDetail, rotation } from './rocks/surface'
import { stationRocks } from './stations'
import type { Silhouette } from './silhouette'

// Each ray covers 1/32 of the disk. Check the outer ring and the central
// sample first. Spread the remaining points over the inner disk in a spiral.
const slope = Math.tan(SOLAR_DIAMETER * Math.PI / 360)
const right = new Vector3().crossVectors(SUN_DIR, new Vector3(0, 1, 0)).normalize()
const up = new Vector3().crossVectors(right, SUN_DIR)
const rays = Array.from({ length: 32 }, (_, i) => {
  const rim = i < 8
  const angle = rim ? (i + .5) * Math.PI / 4 : i * Math.PI * (3 - Math.sqrt(5))
  const spread = slope * Math.sqrt((rim ? 28 : i - 7.5) / 32)
  return SUN_DIR.clone().addScaledVector(right, spread * Math.cos(angle))
    .addScaledVector(up, spread * Math.sin(angle)).normalize()
})

const center = new Vector3()
const direction = new Vector3()
const point = new Vector3()
const q = new Quaternion()
const grid = { level: 0, blend: 0 }
const outer = 1.15

// In rock coordinates, start at closest approach and test both halves of
// the chord. A raised lip on the far side can still intercept the ray.
function cast(layer: number) {
  const depth = direction.dot(center)
  const offsetSq = center.lengthSq() - depth * depth
  if (offsetSq > outer * outer) return false
  if (offsetSq < .25) return true
  const extent = Math.sqrt(outer * outer - offsetSq)
  const steps = 8 + (1 << grid.level)
  for (let i = 0; i < steps; i++) {
    const z = i * extent / steps
    point.copy(direction).multiplyScalar(depth + z).sub(center)
    if (insideRock(layer, point, grid)) return true
    if (i && z < depth && insideRock(layer, point.addScaledVector(direction, -2 * z), grid)) return true
  }
  return false
}

function cover(mask: number, camera: PerspectiveCamera, frame: GameFrame, origin: Vec3,
  id: number, pos: Vec3, radius: number, fixed?: Quaternion) {
  center.subVectors(pos, origin)
  const depth = center.dot(SUN_DIR)
  if (depth <= 0) return mask
  const offsetSq = center.lengthSq() - depth * depth
  const width = (depth + outer * radius) * slope
  if (offsetSq > (radius * outer + width) ** 2) return mask
  if (Math.sqrt(Math.max(0, offsetSq)) + width < radius * .5) return -1

  const layer = rockLayer(id)
  const distance = Math.max(1, camera.position.distanceTo(pos))
  rockDetail(grid, radius * camera.projectionMatrix.elements[5] / distance, frame.settings.quality, false)
  if (fixed) q.copy(fixed)
  else rotation(q, id, frame.state.time)
  center.divideScalar(radius).applyQuaternion(q.invert())

  // Small or overlapping silhouettes can leave a narrow opening. Include
  // all samples in those cases, even when the first nine agree.
  const large = !mask && width < radius * .5
  for (let i = 0; i < rays.length; i++) {
    const bit = 1 << i
    if (mask & bit) continue
    direction.copy(rays[i]).applyQuaternion(q)
    if (cast(layer)) mask |= bit
    if (large && i === 8) {
      if (!mask) return 0
      if (mask === 0x1ff) return -1
    }
  }
  return mask
}

const bank = new Quaternion()
const roll = new Vector3(0, 0, 1)

// Test the opaque hull of the flight LOD in its own coordinates. A whole
// ship can pass close to the sun without a single wing crossing the disk.
function hullMask(frame: GameFrame, origin: Vec3, hulls: readonly Silhouette[], skipPilot: boolean, near: number) {
  let mask = 0
  for (const pilot of frame.state.pilots) {
    if (pilot.respawn || (skipPilot && pilot.id === frame.localId)) continue
    const hull = hulls[pilot.ship]
    if (!hull) continue
    center.subVectors(pilot.pos, origin)
    const depth = center.dot(SUN_DIR)
    const margin = (depth + hull.radius) * slope
    if (margin <= 0 || center.lengthSq() - depth * depth > (hull.radius + margin) ** 2) continue
    q.copy(pilot.rot).multiply(bank.setFromAxisAngle(roll, pilot.bank)).invert()
    const { ray } = hull
    ray.origin.copy(center).negate().applyQuaternion(q)
    ray.direction.copy(SUN_DIR).applyQuaternion(q)
    if (!hull.overlaps(margin)) continue
    for (let i = 0; i < rays.length; i++) {
      const bit = 1 << i
      if (mask & bit) continue
      ray.direction.copy(rays[i]).applyQuaternion(q)
      if (hull.blocked(near)) mask |= bit
    }
    if (mask === -1) return mask
  }
  return mask
}

/** One bit per direction avoids counting the same shadow twice. */
export function solarVisibility(camera: PerspectiveCamera, frame: GameFrame,
  hulls: readonly Silhouette[], hidden?: ReadonlySet<number>, canopy?: Vec3) {
  const origin = canopy ?? camera.position
  const skipPilot = frame.settings.cockpit || !!canopy
  let mask = hullMask(frame, origin, hulls, skipPilot, camera.near)
  if (mask === -1) return 0
  for (const rock of frame.state.rocks) {
    if (rock.respawn || hidden?.has(rock.id)) continue
    mask = cover(mask, camera, frame, origin, rock.id, rock.pos, rock.radius)
    if (mask === -1) return 0
  }
  for (const rock of stationRocks) mask = cover(mask, camera, frame, origin, rock.id, rock.pos, rock.radius, rock.q)
  let clear = rays.length
  while (mask) {
    mask &= mask - 1
    --clear
  }
  return clear / rays.length
}
