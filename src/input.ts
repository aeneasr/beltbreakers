import { Euler, Quaternion } from 'three'
import type { Fire, FlightInput, Pilot, Settings } from './types'

const flightKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ControlLeft', 'ControlRight', 'KeyC',
  'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE', 'KeyF', 'KeyR', 'KeyV', 'Tab', 'Escape',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
])

interface Contact {
  control: string
  node: HTMLElement
  x: number
  y: number
}

type TutorialAction = (action: 'skip' | 'reset') => void

// Permit full turns in embedded games that cannot capture the pointer.
function edgeSpeed(position: number, extent: number) {
  const margin = Math.min(32, extent / 12)
  if (position < margin) return position / margin - 1
  if (position > extent - margin) return 1 - (extent - position) / margin
  return 0
}

export class FlightControls {
  private readonly teardown = new AbortController()
  private active = false
  private locked = false
  private get usingTouch() { return document.documentElement.classList.contains('touch') }
  private readonly keys = new Set<string>()
  private readonly contacts = new Map<number, Contact>()
  private tutorial?: TutorialAction
  private stickX = 0
  private stickY = 0
  private dx = 0
  private dy = 0
  private previousMouse: { x: number; y: number } | null = null
  private buttons = 0
  private tap: Fire = 0
  private tapTime = 0
  private turnTime = 0
  private deaths = -1
  private readonly aim = new Quaternion()
  private readonly current = new Quaternion()
  private readonly delta = new Quaternion()
  private readonly angles = new Euler(0, 0, 0, 'YXZ')

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly settings: Settings,
    private readonly pause: () => void,
    private readonly switchView: () => void,
  ) {
    const { signal } = this.teardown
    const capture = { signal, capture: true }
    // The primary pointer sets only the initial hints. A hybrid device can
    // switch controls while a menu, lesson or match is open.
    this.setTouch(matchMedia('(hover: none) and (pointer: coarse)').matches)
    window.addEventListener('keydown', (event) => {
      if (event.metaKey || event.altKey || event.isComposing) return
      const lessonKey = this.tutorial && !event.ctrlKey && (event.code === 'KeyK' || event.code === 'KeyT')
      const flightKey = lessonKey || flightKeys.has(event.code)
      if (!event.repeat && !(event.target instanceof HTMLInputElement)
        && (flightKey || event.code === 'KeyH' || event.code === 'Enter')) this.setTouch(false)
      if (!this.active || !flightKey) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.repeat) return
      if (lessonKey) this.tutorial?.(event.code === 'KeyK' ? 'skip' : 'reset')
      else if (event.code === 'Escape') this.pause()
      else if (event.code === 'KeyV') this.switchView()
      else {
        this.keys.add(event.code)
        if (event.code === 'KeyF') this.trigger(1)
        if (event.code === 'KeyR') this.trigger(2)
      }
    }, capture)
    window.addEventListener('keyup', (event) => this.keys.delete(event.code), capture)
    window.addEventListener('blur', () => { if (this.active) this.pause() }, { signal })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active) this.pause()
    }, { signal })

    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.locked
      this.locked = document.pointerLockElement === this.canvas
      this.previousMouse = null
      // A pending mouse request can complete after the pilot switches to touch.
      if (this.locked && (!this.active || this.usingTouch)) return this.unlockPointer()
      if (this.active && wasLocked && !this.locked) this.pause()
    }, { signal })
    canvas.addEventListener('contextmenu', event => {
      if (this.active) event.preventDefault()
    }, { signal })
    canvas.addEventListener('mousedown', event => {
      if (!this.active || this.usingTouch) return
      event.preventDefault()
      this.buttons = event.buttons
      if (event.button === 0) this.trigger(1)
      if (event.button === 2) this.trigger(2)
      void this.lock()
    }, { signal })
    window.addEventListener('mouseup', event => { this.buttons &= event.buttons }, { signal })
    document.addEventListener('mouseleave', () => {
      if (this.locked) return
      this.previousMouse = null
      this.buttons = 0
    }, { signal })
    document.addEventListener('mousemove', event => {
      if (!this.active || this.usingTouch) return
      if (this.locked) {
        this.dx += event.movementX
        this.dy += event.movementY
      } else {
        // Relative pointing still works in browsers that deny pointer lock.
        if (this.previousMouse) {
          this.dx += event.clientX - this.previousMouse.x
          this.dy += event.clientY - this.previousMouse.y
        }
        this.previousMouse = { x: event.clientX, y: event.clientY }
      }
    }, { signal })

    document.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && this.contacts.size) return
      this.setTouch(event.pointerType !== 'mouse')
      if (!this.active || !(event.target instanceof Element)) return
      if (this.usingTouch && document.pointerLockElement === canvas) {
        this.buttons = this.dx = this.dy = 0
        this.unlockPointer()
      }
      const control = event.target.closest<HTMLElement>('[data-flight]')
      if (!control && (!this.usingTouch || event.target !== canvas)) return
      event.preventDefault()
      const action = control?.dataset.flight ?? 'aim'
      if (action === 'pause') return this.pause()
      if (action === 'view') return this.switchView()
      if (action === 'skip' || action === 'reset') return this.tutorial?.(action)
      if (action === 'cutter') this.trigger(1)
      if (action === 'pulse') this.trigger(2)
      const node = control ?? canvas
      this.contacts.set(event.pointerId, { control: action, node, x: event.clientX, y: event.clientY })
      // Touch already has implicit capture. Some browsers release mouse
      // lock asynchronously and reject explicit capture until then.
      if (!document.pointerLockElement) node.setPointerCapture(event.pointerId)
      node.dataset.pressed = ''
      if (action === 'move') this.moveStick(node, event)
    }, capture)
    document.addEventListener('pointermove', event => {
      // Compatibility mouse events after a tap must not switch the hints.
      if (event.pointerType === 'mouse' && (event.movementX || event.movementY)) this.setTouch(false)
      const contact = this.contacts.get(event.pointerId)
      if (!contact) return
      if (contact.control === 'move') this.moveStick(contact.node, event)
      if (contact.control === 'aim') {
        // Across half the shorter display edge, turn roughly a quarter circle.
        const scale = 1320 / Math.min(innerWidth, innerHeight)
        this.dx += (event.clientX - contact.x) * scale
        this.dy += (event.clientY - contact.y) * scale
        contact.x = event.clientX
        contact.y = event.clientY
      }
    }, capture)
    const release = (event: PointerEvent) => this.releaseContact(event.pointerId)
    document.addEventListener('pointerup', release, capture)
    document.addEventListener('pointercancel', release, capture)
    document.addEventListener('lostpointercapture', release, capture)
  }

  private setTouch(touch: boolean) {
    if (this.contacts.size || this.usingTouch === touch) return
    document.documentElement.classList.toggle('touch', touch)
    this.previousMouse = null
    this.buttons = 0
  }

  private moveStick(node: HTMLElement, event: PointerEvent) {
    const bounds = node.getBoundingClientRect()
    const max = bounds.width / 6
    const x = event.clientX - bounds.left - bounds.width / 2
    const y = event.clientY - bounds.top - bounds.height / 2
    const scale = Math.max(1, max, Math.hypot(x, y))
    this.stickX = x / scale
    this.stickY = y / scale
    node.style.setProperty('--move-x', this.stickX * max + 'px')
    node.style.setProperty('--move-y', this.stickY * max + 'px')
  }

  private releaseContact(id: number) {
    const contact = this.contacts.get(id)
    if (!contact) return
    this.contacts.delete(id)
    const { node, control } = contact
    if (node.hasPointerCapture(id)) node.releasePointerCapture(id)
    delete node.dataset.pressed
    if (control === 'move') {
      this.stickX = this.stickY = 0
      node.style.removeProperty('--move-x')
      node.style.removeProperty('--move-y')
    }
  }

  private held(control: string) {
    for (const contact of this.contacts.values()) if (contact.control === control) return true
    return false
  }

  private trigger(fire: Fire) {
    // A quick click can start and finish between two physics steps.
    this.tap = fire
    this.tapTime = 1 / 60
  }

  private async lock() {
    if (this.locked || this.usingTouch) return
    try {
      await this.canvas.requestPointerLock?.()
    } catch {
      // Sandboxed frames and Escape cooldowns can block capture. Relative
      // pointing stays live, and the next mouse press retries.
    }
  }

  private unlockPointer() {
    // Only an unexpected loss of pointer lock should pause the flight.
    this.locked = false
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }

  private clearInput() {
    this.keys.clear()
    this.previousMouse = null
    this.dx = this.dy = this.buttons = 0
    this.tap = this.tapTime = this.turnTime = 0
    for (const id of this.contacts.keys()) this.releaseContact(id)
  }

  /** Recenter after a practice step without releasing pointer lock. */
  reset(pilot: Pilot) {
    this.clearInput()
    this.deaths = pilot.respawn ? -1 : pilot.deaths
    this.aim.copy(pilot.rot)
  }

  resume(pilot: Pilot, tutorial?: TutorialAction) {
    this.reset(pilot)
    this.active = true
    this.tutorial = tutorial
    this.canvas.classList.add('in-flight')
    this.canvas.focus({ preventScroll: true })
    void this.lock()
  }

  stop() {
    this.active = false
    this.unlockPointer()
    this.tutorial = undefined
    this.clearInput()
    this.canvas.classList.remove('in-flight')
  }

  get scores() {
    return this.keys.has('Tab') || this.held('scores')
  }

  sample(pilot: Pilot, dt: number): FlightInput | null {
    if (!this.active) return null
    if (pilot.respawn > 0 || this.deaths !== pilot.deaths) {
      // A stalled guest can miss every snapshot during the countdown.
      // Start from the host's new heading even in that case.
      this.dx = this.dy = 0
      this.tap = this.turnTime = 0
      this.deaths = pilot.respawn ? -1 : pilot.deaths
      if (pilot.respawn) return null
      this.aim.copy(pilot.rot)
    }
    const key = (name: string) => Number(this.keys.has(name))
    const speed = 0.0024 * this.settings.sensitivity
    if (this.previousMouse && !this.usingTouch) {
      this.dx += edgeSpeed(this.previousMouse.x, innerWidth) * dt * 800
      this.dy += edgeSpeed(this.previousMouse.y, innerHeight) * dt * 800
    }
    const vertical = key('ArrowUp') - key('ArrowDown')
    const horizontal = key('ArrowLeft') - key('ArrowRight')
    // A short tap should move the reticle only a few degrees.
    this.turnTime = vertical || horizontal ? this.turnTime + dt : 0
    const turn = dt * (0.65 + 1.6 * Math.max(0, Math.min(1, (this.turnTime - 0.08) / 0.25)))
    const pitch = vertical * turn
      + this.dy * speed * (this.settings.invertY ? 1 : -1)
    const yaw = horizontal * turn - this.dx * speed
    const roll = (key('KeyQ') - key('KeyE')) * 2.4 * dt
    this.dx = this.dy = 0
    this.delta.setFromEuler(this.angles.set(pitch, yaw, roll))
    this.aim.multiply(this.delta).normalize()
    // Limit buffered turns so a fast mouse sweep cannot leave seconds of rotation queued.
    this.current.copy(pilot.rot)
    const gap = this.aim.angleTo(this.current)
    if (gap > 0.8) this.aim.rotateTowards(this.current, gap - 0.8)
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.held('boost')
    const down = this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC') || this.held('down')
    const up = this.keys.has('Space') || this.held('up')
    const pulse = this.tap === 2 || (this.buttons & 2) || this.keys.has('KeyR') || this.held('pulse')
    const cutter = this.tap === 1 || (this.buttons & 1) || this.keys.has('KeyF') || this.held('cutter')
    this.tapTime -= dt
    if (this.tapTime <= 0) this.tap = 0
    const { x, y, z, w } = this.aim
    return {
      rot: { x, y, z, w },
      forward: boost ? 1 : Math.max(-1, Math.min(1, key('KeyW') - key('KeyS') - this.stickY)),
      strafe: Math.max(-1, Math.min(1, key('KeyD') - key('KeyA') + this.stickX)),
      lift: Number(up) - Number(down),
      boost,
      fire: pulse ? 2 : cutter ? 1 : 0,
    }
  }

  dispose() {
    this.stop()
    this.teardown.abort()
  }
}
