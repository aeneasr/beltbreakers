import { Vector3 } from 'three'
import { FLEET, RANGE } from '../fleet'
import type { Asteroid, MatchState, Pilot, Vec3 } from '../types'

export function shipRadius(pilot: Pilot) {
  return FLEET[pilot.ship].length * 0.42
}

const ray = new Vector3()
const corrected = new Vector3()

function cast(state: MatchState, pilot: Pilot, distance: number, incoming?: Asteroid, ships = 0, rocks = 0) {
  const { pos } = pilot
  let target = -1
  let best = 1

  function consider(center: Vec3, radius: number, id: number, cone: number) {
    const x = center.x - pos.x
    const y = center.y - pos.y
    const z = center.z - pos.z
    const along = x * ray.x + y * ray.y + z * ray.z
    if (along <= 0 || along - radius > distance) return
    const lateralSq = x * x + y * y + z * z - along * along
    if (lateralSq <= radius * radius) {
      const entry = Math.max(0, along - Math.sqrt(radius * radius - lateralSq))
      if (entry <= distance) {
        target = id
        distance = entry
      }
    } else if (cone && lateralSq < (radius + cone * along) ** 2) {
      const lateral = Math.sqrt(lateralSq)
      const error = (lateral - radius) / (along * cone)
      if (error < best) {
        // A broad nearby rock can fill half the view. Move the cutter
        // just inside its edge instead of jumping to the rock's center.
        const correction = id < 0 ? 1 :
          Math.min(1, (lateral - radius + 0.012 * along) / lateral)
        corrected.set(x, y, z).multiplyScalar(correction)
          .addScaledVector(ray, along * (1 - correction)).normalize()
        best = error
      }
    }
  }

  for (const rock of state.rocks) {
    if (rock.respawn === 0 || rock === incoming) consider(rock.pos, rock.radius, rock.id, rocks)
  }
  for (const p of state.pilots) {
    if (p.team !== pilot.team && !p.respawn) {
      consider(p.pos, shipRadius(p), -(p.id + 2), ships)
    }
  }
  return { target, distance, assist: best < 1 }
}

/**
 * Unassisted sight line for the HUD, including distant contacts. Trace
 * straight ahead or toward a world point. The distance is to the first
 * visible surface. A clear ray returns target -1 and distance Infinity.
 */
export function traceSight(state: MatchState, pilot: Pilot, toward?: Vec3) {
  if (toward) ray.subVectors(toward, pilot.pos).normalize()
  else ray.set(0, 0, -1).applyQuaternion(pilot.rot)
  const { target, distance } = cast(state, pilot, Infinity)
  return { target, distance }
}

/**
 * Select a surface under the reticle. If we correct a near miss, cast the
 * corrected ray again, so a moving ship behind a boulder stays in cover.
 * The host, remote prediction, HUD and beam effects all use this same result.
 * A return preview includes one dormant asteroid in both casts.
 */
export function resolveAim(state: MatchState, pilot: Pilot, incoming?: Asteroid) {
  ray.set(0, 0, -1).applyQuaternion(pilot.rot)
  const pulse = pilot.fire === 2
  let hit = cast(state, pilot, RANGE, incoming, pilot.bot ? 0.011 : pulse ? 0.092 : 0.052, pulse ? 0 : 0.032)
  // Pulses may track a ship against the face of a *more distant* rock.
  if (hit.assist && (hit.target === -1 || (pulse && hit.target >= 0))) {
    ray.copy(corrected)
    hit = cast(state, pilot, RANGE, incoming)
    if (hit.target === -1) ray.set(0, 0, -1).applyQuaternion(pilot.rot)
  }
  return hit
}

export function aim(state: MatchState, pilot: Pilot) {
  const { pos, end } = pilot
  const hit = resolveAim(state, pilot)
  pilot.target = hit.target
  end.x = pos.x + ray.x * hit.distance
  end.y = pos.y + ray.y * hit.distance
  end.z = pos.z + ray.z * hit.distance
}
