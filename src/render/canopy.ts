import { MathUtils, Mesh, PerspectiveCamera, Vector3, type Group } from 'three'
import type { GameFrame } from '../types'
import { SOLAR_DIAMETER } from './sky'
import { Silhouette } from './silhouette'

// Match the 0.6° diameter used by the orbital debris mask. Fixed, equal-area
// samples avoid flicker at grazing angles without delaying the moving edge.
const sunRadius = Math.tan(MathUtils.degToRad(SOLAR_DIAMETER / 2))
const samples = 24
const taps = Array.from({ length: samples }, (_, i) => {
  const r = sunRadius * Math.sqrt((i + .5) / samples)
  const angle = 2.39996323 * i
  return [r * Math.cos(angle), r * Math.sin(angle)]
})

export class Canopy {
  readonly eye = new PerspectiveCamera(64, 1, .015, 3)
  private readonly braces = new Silhouette()
  private readonly axes = [new Vector3(), new Vector3(), new Vector3()]

  constructor(readonly model: Group) {
    // All cockpit vertices share one model space.
    model.traverse(obj => {
      if (!(obj instanceof Mesh) || !obj.material.depthWrite || obj.material.name === 'LightSpill') return
      this.braces.add(obj.geometry)
    })
  }

  /** Advance the pilot eye and return the visible fraction of the camera-space sun. */
  visibility(sun: Vector3, camera: PerspectiveCamera, frame: GameFrame) {
    const { eye } = this
    const pilot = frame.state.pilots[frame.localId]
    if (eye.aspect !== camera.aspect) {
      eye.aspect = camera.aspect
      eye.updateProjectionMatrix()
    }
    // Let portrait crop the non-essential side displays, preserving the
    // proportions of the center gauges even on narrow phones.
    this.model.scale.x = Math.min(1, camera.aspect / .44)
    const moving = !frame.settings.reducedMotion
    const time = frame.state.time
    const sway = moving ? Math.sin(time * 1.15) * .0014 : 0
    const bank = moving ? pilot.bank : 0
    eye.position.x = MathUtils.damp(eye.position.x, bank * .021, 7, frame.dt)
    eye.position.y = sway
    eye.position.z = MathUtils.damp(eye.position.z, moving && pilot.boost ? .034 : 0, 6, frame.dt)
    eye.rotation.z = MathUtils.damp(eye.rotation.z, bank * .044, 8, frame.dt)
    if (sun.z >= -.05) return 1

    const scaleX = this.model.scale.x
    const ratio = camera.projectionMatrix.elements[5] / eye.projectionMatrix.elements[5]
    const { ray } = this.braces
    const [center, right, up] = this.axes
    center.copy(sun)
    right.set(-sun.z, 0, sun.x).normalize()
    up.crossVectors(right, sun)
    // Project the whole solar disc from the variable world FOV into the
    // cabin FOV. Undo the portrait scale after applying the pilot's roll.
    for (const v of this.axes) {
      v.x *= ratio
      v.y *= ratio
      v.applyQuaternion(eye.quaternion)
      v.x /= scaleX
    }
    ray.origin.copy(eye.position)
    ray.origin.x /= scaleX
    ray.direction.copy(center)
    // Each cockpit fits within the far distance. Expand each range by the
    // largest possible disc radius there before testing the individual rays.
    const margin = sunRadius * eye.far * Math.max(ratio, 1 / ratio) / scaleX
    if (!this.braces.overlaps(margin)) return 1
    let visible = 0
    for (const [x, y] of taps) {
      ray.direction.copy(center).addScaledVector(right, x).addScaledVector(up, y)
      if (!this.braces.blocked()) visible++
    }
    return visible / taps.length
  }
}
