import { MathUtils, Matrix4, Quaternion, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { Simulation } from '../sim'
import { aim } from '../sim/aim'
import type { GameFrame, Settings } from '../types'

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1)
const forward = new Vector3(0, 0, -1)
const aft = new Vector3(.5205, .42958, -.73793).normalize()
const right = new Vector3().crossVectors(Y, aft).normalize()
const up = new Vector3().crossVectors(aft, right)
const displayAngle = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, up, aft))

export class Showroom {
  readonly position = new Vector3()
  readonly rotation = new Quaternion()
  private readonly v = new Vector3()
  private readonly q = new Quaternion()
  private readonly mouse = new Vector2()
  private readonly cursor = new Vector2()
  private readonly keys = new Set<string>()
  private readonly controller = new AbortController()
  private hangar = false
  private pointer = -1
  private yaw = 0
  private pitch = 0
  private spin = 0
  private idle = 0
  private time = 0

  constructor(canvas: HTMLCanvasElement) {
    const { signal } = this.controller
    const anchor = new Vector2()
    window.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') {
        this.mouse.set(2 * e.clientX / innerWidth - 1, 2 * e.clientY / innerHeight - 1)
      }
      if (!this.hangar || this.pointer !== e.pointerId) return
      const dx = (e.clientX - anchor.x) * 7 / innerWidth
      this.yaw += dx
      this.spin = MathUtils.clamp(dx * 18, -2, 2)
      this.pitch = MathUtils.clamp(this.pitch + (e.clientY - anchor.y) * 4 / innerHeight, -1.35, 1.35)
      anchor.set(e.clientX, e.clientY)
      this.idle = 0
    }, { signal })
    canvas.addEventListener('pointerdown', e => {
      if (!this.hangar || e.button !== 0 || !e.isPrimary || document.querySelector('dialog[open]')) return
      this.pointer = e.pointerId
      canvas.setPointerCapture(e.pointerId)
      anchor.set(e.clientX, e.clientY)
      this.spin = this.idle = 0
    }, { signal })
    canvas.addEventListener('lostpointercapture', () => { this.pointer = -1 }, { signal })
    window.addEventListener('keydown', e => {
      if (this.hangar && (e.code === 'KeyA' || e.code === 'KeyD') && !document.querySelector('dialog[open]')) {
        this.keys.add(e.code)
      }
    }, { signal })
    window.addEventListener('keyup', e => this.keys.delete(e.code), { signal })
    window.addEventListener('blur', () => this.keys.clear(), { signal })
  }

  leave() {
    this.hangar = false
    this.keys.clear()
    this.pointer = -1
    this.idle = this.spin = this.pitch = this.yaw = 0
  }

  /** A snapshot of the real approach for preloading and the parked cockpit.
   * Never step the simulation. Remove traffic in the hangar, so the radar
   * shows only actual objects in the view through the glass. */
  approach(ship: number, settings: Settings, cockpit: boolean): GameFrame {
    // The preloader moves a rock into eclipse. Give it a separate seed so
    // its debris positions cannot persist in the parked cabin.
    const sim = new Simulation(cockpit ? 876 : 877)
    const { state } = sim
    const pilot = state.pilots[sim.join({ name: 'Hangar', ship })]
    if (cockpit) {
      state.pilots = [pilot]
      pilot.id = 0
      aim(state, pilot)
    } else {
      // Bring one of each hull into the preload camera. A shader compile
      // alone does not upload vertex buffers or initialize native draws.
      const seen = new Set([ship])
      const point = forward.clone().applyQuaternion(pilot.rot).multiplyScalar(24).add(pilot.pos)
      for (const other of state.pilots) {
        if (seen.has(other.ship)) continue
        seen.add(other.ship)
        other.pos = point.clone()
      }
    }
    return {
      state, localId: pilot.id, events: [], dt: 0,
      settings: { ...settings, cockpit }, paused: false,
    }
  }

  update(camera: PerspectiveCamera, hull: Vector3[], dt: number, settings: Settings, hangar: boolean) {
    if (this.hangar && !hangar) this.leave()
    this.hangar = hangar
    const motion = settings.reducedMotion ? 0 : 1
    this.time += dt * motion
    this.cursor.lerp(this.mouse, 1 - Math.exp(-4 * dt))
    const key = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'))
    if (hangar && this.pointer === -1) {
      this.idle = key ? 0 : this.idle + dt
      this.yaw += dt * (key * 2.1 + (this.idle > 2.5 ? .17 * motion : 0) + this.spin * motion)
    }
    this.spin *= Math.exp(-4 * dt)
    const portrait = camera.aspect <= (hangar ? 1.2 : 1)
    const x0 = portrait ? .055 : hangar ? .365 : .338
    const x1 = portrait ? .945 : hangar ? .936 : .956
    const y0 = portrait ? .11 : hangar ? .202 : .091
    const y1 = portrait ? .435 : hangar ? .754 : .815
    const tx = 1 / camera.projectionMatrix.elements[0]
    const ty = 1 / camera.projectionMatrix.elements[5]

    // Orient relative to the line of sight to the ship. The off-axis framing
    // then preserves a clear view of both wings on narrow and broad displays.
    const parallax = hangar ? 0 : motion
    const azimuth = this.yaw + .047 * Math.sin(.24 * this.time) + .058 * this.cursor.x * parallax
    const bank = .32 + .033 * Math.sin(.44 * this.time) + .034 * this.cursor.y * parallax
    this.v.set((x0 + x1 - 1) * tx, (1 - y0 - y1) * ty, -1).normalize()
    this.rotation.setFromUnitVectors(forward, this.v)
      .multiply(this.q.setFromAxisAngle(X, this.pitch))
      .multiply(displayAngle)
      .multiply(this.q.setFromAxisAngle(Z, bank))
      .multiply(this.q.setFromAxisAngle(Y, azimuth))

    // The four inequalities for the projected hull are linear in the camera
    // distance. Solve them once per turn, including the perspective at each tip.
    const l = (2 * x0 - 1) * tx, r = (2 * x1 - 1) * tx
    const b = (1 - 2 * y1) * ty, t = (1 - 2 * y0) * ty
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity
    for (const point of hull) {
      const v = this.v.copy(point).applyQuaternion(this.rotation)
      left = Math.min(left, v.x + v.z * l)
      right = Math.max(right, v.x + v.z * r)
      bottom = Math.min(bottom, v.y + v.z * b)
      top = Math.max(top, v.y + v.z * t)
    }
    const depth = Math.max((right - left) / (r - l), (top - bottom) / (t - b), 10)
    const bob = Math.sin(.72 * this.time) * .006
    this.position.set(
      ((l + r) * depth - left - right) / 2,
      ((b + t) * depth - top - bottom) / 2 + bob * depth,
      -depth,
    )
    if (!hangar && !portrait) {
      // Some scythe-shaped wings reach behind the wordmark even when the
      // nose clears all four controls. Slide away along the right frustum
      // plane to preserve the right edge while giving the logo clearance.
      let retreat = 0
      for (const point of hull) {
        const v = this.v.copy(point).applyQuaternion(this.rotation).add(this.position)
        const y = .5 + v.y / (2 * v.z * ty)
        const safe = .51 - .17 * MathUtils.smoothstep(y, .35, .50)
        const x = .5 - v.x / (2 * v.z * tx)
        retreat = Math.max(retreat, -v.z * (safe - x) / (x1 - safe))
      }
      this.position.x += retreat * r
      this.position.z -= retreat
    }
  }

  dispose() {
    this.controller.abort()
  }
}
