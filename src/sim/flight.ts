import { Quaternion, Vector3 } from 'three'
import { effectiveStats, WORLD_RADIUS } from '../fleet'
import type { FlightInput, Pilot } from '../types'

const current = new Quaternion()
const desired = new Quaternion()
const right = new Vector3()
const velocity = new Vector3()
const thrust = new Vector3()
const radial = new Vector3()

// Each guest predicts the same turn, inertia and boost as the host. Collisions
// and damage are resolved on the host only.
export function integrateFlight(pilot: Pilot, input: FlightInput, dt: number) {
  const { pos, vel, rot } = pilot
  const stats = effectiveStats(pilot)

  current.copy(rot)
  right.set(1, 0, 0).applyQuaternion(current)
  desired.copy(input.rot).normalize()
  current.rotateTowards(desired, stats.turn * dt)
  rot.x = current.x
  rot.y = current.y
  rot.z = current.z
  rot.w = current.w

  // Measure yaw in the previous local frame. Bank never tips the aim ray.
  const swing = thrust.set(0, 0, -1).applyQuaternion(current).dot(right)
  const yaw = Math.max(-1, Math.min(1, swing / (stats.turn * dt)))
  const bank = -0.46 * yaw - 0.18 * input.strafe
  pilot.bank += (bank - pilot.bank) * (1 - Math.exp(-7 * dt))

  // After draining the capacitor it must recover enough for a useful burn.
  pilot.boost = input.boost && pilot.energy > 0 && (pilot.boost || pilot.energy >= 0.32)
  pilot.energy = Math.max(0, Math.min(1,
    pilot.energy + (pilot.boost ? -dt / 2.8 : dt / 5)))

  const forward = pilot.boost ? 1 : input.forward
  thrust.set(input.strafe, input.lift, -forward).clampLength(0, 1)
  thrust.x *= 0.75
  thrust.y *= 0.75
  if (forward < 0) thrust.z *= 0.65
  thrust.applyQuaternion(current).multiplyScalar(stats.speed * (pilot.boost ? 2 : 1))

  // Close the outer flight envelope gradually. Pilots can always turn or
  // fly back freely, including in the approach lanes outside the asteroid belt.
  radial.copy(pos)
  const distance = radial.length()
  if (distance > WORLD_RADIUS - 160) {
    radial.multiplyScalar(1 / distance)
    const outward = thrust.dot(radial)
    const limit = 2 * (WORLD_RADIUS - distance) - 25
    if (outward > limit) thrust.addScaledVector(radial, limit - outward)
  }
  const response = pilot.boost ? 6.8 : thrust.lengthSq() > 0 ? 4.8 : 3.8
  velocity.copy(vel).lerp(thrust, 1 - Math.exp(-response * dt))
  vel.x = velocity.x
  vel.y = velocity.y
  vel.z = velocity.z
  pos.x += vel.x * dt
  pos.y += vel.y * dt
  pos.z += vel.z * dt
  pilot.fire = input.fire
}
