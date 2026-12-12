import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { FLEET } from '../fleet'
import type { GameFrame } from '../types'
import type { Nozzle } from './engines'

const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1)

/** Estimate how wide a hull can appear in the image. At a wide field of
 * view the projected diameter at the edges exceeds the one on the axis. */
export function hullPixels(camera: PerspectiveCamera, height: number, pos: Vector3, length: number) {
  const view = camera.matrixWorldInverse.elements
  const depth = Math.max(1, -(view[2] * pos.x + view[6] * pos.y + view[10] * pos.z + view[14]))
  const stretch = Math.min(1.6, camera.position.distanceTo(pos) / depth)
  return .5 * camera.projectionMatrix.elements[5] * height * length * stretch / depth
}

/** Ship-relative camera. The pilot controls the optical axis directly; only
 * the suspension, field of view and recoil lag behind the pilot's actions. */
export class ChaseCamera {
  private readonly offset = new Vector3()
  private readonly lowerEdge = new Vector3()
  private boost = 0
  private roll = 0
  private impact = 0
  private wreckTime = 0

  reset() {
    this.boost = this.roll = this.impact = this.wreckTime = 0
  }

  update(camera: PerspectiveCamera, frame: GameFrame, span: number, nozzles?: readonly Nozzle[]) {
    const { state, localId, dt, settings, events } = frame
    const pilot = state.pilots[localId]
    const length = FLEET[pilot.ship].length
    const cockpit = settings.cockpit && !pilot.respawn
    const motion = settings.reducedMotion ? 0 : 1
    this.boost = MathUtils.damp(this.boost, pilot.boost && !pilot.respawn ? 1 : 0, 7, dt)
    this.roll = MathUtils.damp(this.roll, pilot.bank, 9, dt)
    this.impact *= Math.exp(-8 * dt)
    for (const event of events) {
      if (event.kind === 'collision' && event.actor === localId) this.impact = Math.max(.45, this.impact)
      if (event.target === -localId - 2) {
        if (event.kind === 'kill') this.impact = 1.5
        if (event.kind === 'shield') this.impact = Math.max(.75, this.impact)
        if (event.kind === 'hit') this.impact = Math.max(.26, this.impact)
      }
      if (event.kind === 'mine' || event.kind === 'kill') {
        const distance = this.offset.copy(event.pos).distanceTo(pilot.pos)
        this.impact = Math.max(this.impact, Math.min(.95, event.radius / Math.max(distance, 1)))
      }
    }

    camera.quaternion.copy(pilot.rot)
    camera.position.copy(pilot.pos)
    camera.fov = (cockpit ? 68 : 62) + this.boost * 8 * motion
    camera.updateProjectionMatrix()
    if (pilot.respawn > 0) {
      this.wreckTime += dt * motion
      camera.rotateY(this.wreckTime * .13)
      camera.rotateX(-.29)
      camera.translateZ(24 + this.wreckTime * 6)
    } else {
      this.wreckTime = 0
      if (cockpit) {
        camera.translateY(.67)
        camera.translateZ(-.86)
        camera.rotateZ(this.roll * .5 * motion)
      } else {
        // Fit the wing span. In portrait use more of the available width
        // and keep a comfortable margin around the aft thrusters.
        const fraction = Math.min(.62 * camera.aspect, MathUtils.clamp(.285 * camera.aspect, .29, .63))
        const distance = Math.max(length * 1.34, span / (1.2 * fraction) + length * .18)
        const boom = distance * (1 + .055 * this.boost * motion)
        const roll = this.roll * .21 * motion
        const lateral = MathUtils.smoothstep(camera.aspect, .46, 1)
        this.offset.set(this.roll * 1.25 * motion * lateral, .316 * boom, boom)
        if (nozzles) {
          // Map the line just above the control hints (91% of screen height)
          // into hull coordinates. Allow for the metal lip around each jet.
          const edge = this.lowerEdge.set(0, -1, .82 / camera.projectionMatrix.elements[5])
            .applyAxisAngle(Z, roll).applyAxisAngle(X, -Math.atan(this.offset.y / (boom + 134)))
          const eye = edge.dot(this.offset)
          // Reduced motion holds one framing through both bank extremes.
          edge.applyAxisAngle(Z, motion ? -pilot.bank : -.64)
          let excess = 0
          for (const { center, radius } of nozzles) {
            const x = edge.x * center.x
            const y = edge.y * center.y + edge.z * center.z
            excess = Math.max(excess, (motion ? x : Math.abs(x)) + y + 1.25 * radius - eye)
          }
          // Share the correction between height and range. The aiming point
          // stays on the optical axis and a short bank keeps its original size.
          this.offset.y -= .5 * excess
          this.offset.z += 1.2 * excess
        }
        camera.rotateX(-Math.atan(this.offset.y / (this.offset.z + 134)))
        camera.rotateZ(roll)
        camera.position.add(this.offset.applyQuaternion(pilot.rot))
      }
    }
    if (motion && this.impact > .003) {
      camera.rotateX(.009 * this.impact * Math.sin(97 * state.time))
      camera.rotateY(.007 * this.impact * Math.cos(72 * state.time))
    }
    camera.updateMatrixWorld()
  }
}
