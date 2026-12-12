import type { Settings } from '../types'

const budget = 2560 * 1440
const minimum = 1280 * 720
// Disable lens scatter first. Keep native resolution at that step.
const levels = [1, 1, .86, .75, 2 / 3, .58, .5]

/** Adjust only the 3D drawing buffer. The CSS viewport, HUD canvas and input
 * coordinates retain their original dimensions. Sample the wall clock, so
 * a pause or a change to the simulation speed never counts as a slow frame. */
export class Resolution {
  private last = 0
  private frames = 0
  private seconds = 0
  private ceiling = 0
  private startLevel = 0
  private level = 0
  private slow = 0
  private fast = 0
  private hold = 0
  private recovery = 15

  get scatter() {
    return this.level === 0
  }

  reset() {
    this.frames = this.seconds = 0
    this.level = this.startLevel
    this.last = this.slow = this.fast = this.hold = 0
    this.recovery = 15
  }

  private sample(now: number, floor: number) {
    const elapsed = (now - this.last) / 1000
    const first = !this.last
    this.last = now
    if (first || elapsed <= 0 || elapsed > .25) {
      this.seconds = this.frames = this.slow = this.fast = 0
      return
    }
    if (this.hold > 0) {
      this.hold -= elapsed
      return
    }

    // Three consecutive slow seconds distinguish sustained pressure from
    // one expensive upload. Back off if recovery causes another slowdown.
    this.seconds += elapsed
    this.frames++
    if (this.seconds < 1) return
    const fps = this.frames / this.seconds
    this.slow = fps < 43 ? this.slow + 1 : 0
    this.fast = fps > 54 ? this.fast + 1 : 0
    this.frames = this.seconds = 0
    if (this.slow >= 3 && (this.scatter || levels[this.level] > floor)) {
      this.level++
      if (fps < 27 && levels[this.level] > floor) this.level++
    } else if (this.fast >= this.recovery && this.level > this.startLevel) {
      this.level--
      this.recovery = Math.min(90, this.recovery * 2)
    } else {
      return
    }
    this.slow = this.fast = 0
    this.hold = 3
  }

  ratio(width: number, height: number, device: number, quality: Settings['quality'], now: number) {
    const pixels = width * height
    const full = Math.min(2, Math.max(1, device))
    if (quality === 'high') {
      this.startLevel = 0
      this.reset()
      return full
    }
    const low = quality === 'low'
    const ceiling = low ? Math.min(1, Math.sqrt(1920 * 1080 / pixels)) : Math.min(full, Math.sqrt(budget / pixels))
    const entry = low ? 1 : 0
    if (ceiling !== this.ceiling || entry !== this.startLevel) {
      this.startLevel = entry
      this.reset()
      this.ceiling = ceiling
    }
    // Keep at least native pixels on small screens. Larger viewports can
    // drop below native density, but retain at least a 720p pixel budget.
    const minimumRatio = Math.min(1, Math.sqrt(minimum / pixels))
    if (now) this.sample(now, Math.max(levels[levels.length - 1], minimumRatio / ceiling))
    else this.last = 0
    return Math.max(minimumRatio, ceiling * levels[this.level])
  }
}
