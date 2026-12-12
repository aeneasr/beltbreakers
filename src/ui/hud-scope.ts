import { Vector3, type PerspectiveCamera } from 'three'
import { compactCash } from '../economy'
import { BELT_RADIUS, bounty, effectiveStats, HOT_MULTIPLIER, isBig, mineReward, RANGE } from '../fleet'
import { shipRadius, traceSight } from '../sim/aim'
import { distanceSq, isHot } from '../sim/field'
import { CHIP_WARNING, chipSecondsLeft } from '../sim/split'
import type { Asteroid, GameFrame, MatchState, Pilot, Vec3 } from '../types'
import { drawRadar, nextZone } from './radar'

const origin = { x: 0, y: 0, z: 0 }
const approachCosine = Math.cos(12 * Math.PI / 180)
const routeNames = { combat: 'Combat zone', hot: `${HOT_MULTIPLIER}× Hot zone`, rival: 'Rival ship' }
const trainingCosine = Math.cos(5 * Math.PI / 180)
const approachRange = 500
const chipPriority = 2.8
const chipFollow = 8

function oreRoute(rock: Asteroid, state: MatchState) {
  const base = mineReward({ radius: rock.radius, parent: rock.parent }, false)
  const multiplier = mineReward(rock, isHot(rock, state)) / base
  const ore = rock.parent !== undefined ? 'Chip' : rock.rare ? 'Blue ore' : 'Asteroid'
  return { ore, multiplier }
}

function meters(distance: number) {
  return distance >= 1000 ? (distance / 1000).toFixed(1) + ' km' : Math.ceil(distance) + ' m'
}

function position(node: HTMLElement, x: number, y: number) {
  node.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`
}

function miningPriority(pilot: Pilot, state: MatchState) {
  const rock = state.rocks[pilot.target]
  if (pilot.fire !== 1 || !rock || rock.respawn) return 0
  return isHot(rock, state) ? 2 : 1
}

export function label(node: Element, value: string | number) {
  if (node.textContent !== String(value)) node.textContent = String(value)
}

/** Project with the actual flight camera, including bank, camera lag and recoil. */
export class FlightScope {
  private readonly point = new Vector3()
  private readonly aim = { x: 0, y: 0 }
  private readonly lock = { x: 0, y: 0, half: 0 }
  private readonly route = { x: 0, y: 0, half: 0 }
  private camera!: PerspectiveCamera
  private halfW = 0
  private halfH = 0
  private focal = 0
  private readonly reticle: HTMLElement
  private readonly hint: HTMLElement
  private readonly bracket: HTMLElement
  private readonly readout: HTMLElement
  private readonly reward: HTMLElement
  private readonly target: HTMLElement
  private readonly value: HTMLElement
  private readonly price: HTMLElement
  private readonly range: HTMLElement
  private readonly waypoint: HTMLElement
  private readonly destination: HTMLElement
  private readonly distance: HTMLElement
  private readonly contacts: HTMLElement[]
  private readonly guide: HTMLElement
  private readonly threat: HTMLElement
  private readonly radar: CanvasRenderingContext2D
  private nextScan = 0
  private lastContact = -1
  private searchStart?: number
  private readonly splits = new Map<number, number>()

  constructor(private readonly root: HTMLElement) {
    const find = (name: string) => root.querySelector<HTMLElement>('.' + name)!
    this.reticle = find('sight')
    this.hint = find('sight-hint')
    this.bracket = find('sight-lock')
    this.readout = find('sight-info')
    this.reward = find('flight-reward')
    this.target = find('sight-label')
    this.value = find('sight-value')
    this.price = find('sight-price')
    this.range = find('sight-range')
    this.waypoint = find('route')
    this.destination = find('route-name')
    this.distance = find('route-distance')
    this.contacts = Array.from(root.querySelectorAll('.flight-contact'))
    this.guide = find('ore-guide')
    this.threat = find('incoming')
    this.radar = root.querySelector('canvas')!.getContext('2d')!
  }

  reset() {
    this.splits.clear()
    this.waypoint.classList.remove('is-reference')
    this.lastContact = -1
    this.searchStart = undefined
  }

  split(parent: number, time: number) {
    this.splits.set(parent, time)
  }

  private fresh(rock: Asteroid, state: MatchState) {
    const split = rock.parent === undefined ? undefined : this.splits.get(rock.parent)
    return split !== undefined && state.time - split < chipPriority
  }

  update(frame: GameFrame, camera: PerspectiveCamera, attacker: Pilot | undefined, touch: boolean, opening: boolean, paidBonus: boolean) {
    const { state, localId, settings, tutorial } = frame
    const me = state.pilots[localId]
    this.camera = camera
    this.halfW = window.innerWidth / 2
    this.halfH = window.innerHeight / 2
    this.focal = camera.projectionMatrix.elements[5] * this.halfH

    // Use the surface point chosen by the simulation. It can differ from both
    // the center of the target and the center of the screen in chase view.
    const impact = this.project(me.end)
    this.aim.x = Math.max(12, Math.min(this.halfW * 2 - 12, impact.x))
    this.aim.y = Math.max(12, Math.min(this.halfH * 2 - 12, impact.y))
    position(this.reticle, this.aim.x, this.aim.y)
    const rivalMining = this.lockOn(me, state, !!tutorial)

    this.threat.hidden = !attacker || attacker.respawn > 0
    if (attacker && !this.threat.hidden) {
      const direction = this.bearing(me.pos, attacker.pos)
      this.threat.style.transform = `translate(${this.aim.x}px,${this.aim.y}px) rotate(${direction}rad)`
    }

    // Ships can reach an outer asteroid before crossing the boundary. Keep
    // the same destination until then, even when the cutter has a lock.
    const radius = Math.sqrt(distanceSq(me.pos, origin))
    const fromBelt = radius - BELT_RADIUS
    const fromHot = Math.sqrt(distanceSq(me.pos, state.hotZone.pos)) - state.hotZone.radius
    const outside = fromBelt > 0
    // Let a fracture register before reading the surface behind it. Keep
    // nearby rock distances available after the pilot releases the cutter.
    if (me.target !== -1) this.lastContact = state.time
    const sinceContact = state.time - this.lastContact
    const danger = !this.threat.hidden || this.root.classList.contains('is-hit')
    const trace = !tutorial && !danger && this.bracket.hidden && (sinceContact < 0 || sinceContact >= .24)
      && (me.fire || fromBelt <= approachRange) ? traceSight(state, me) : undefined
    const nearRock = trace && trace.target >= 0 && trace.distance > RANGE && trace.distance <= approachRange
      && me.fire !== 2
    this.hint.hidden = !trace || (!me.fire && !nearRock)
    this.root.classList.toggle('is-learning', opening && !danger && !outside && !touch && me.target >= 0 && !me.fire)
    if (tutorial) {
      // One lesson, one bearing. The normal zone, traffic and range prompts
      // would send a trainee away from the single active practice target.
      this.searchStart = undefined
      this.guide.hidden = this.waypoint.hidden = true
      for (const contact of this.contacts) contact.hidden = true
      const { stage, target, distance } = tutorial
      const goal = state.rocks[target] ?? state.pilots[-target - 2]
      let turn = false
      if (goal && this.bracket.hidden) {
        if (stage === 'chip' && target >= 0) {
          // Either piece is a valid choice. Only steer to a single piece
          // when there is no reachable fragment to mark on the screen.
          if (this.markContacts(frame, me, touch)) {
            return { fromBelt, fromHot, turn: true, hotBearing: undefined }
          }
        }
        const facing = this.point.set(0, 0, -1).applyQuaternion(me.rot)
        const along = facing.dot(goal.pos) - facing.dot(me.pos)
        turn = distance <= RANGE || along < trainingCosine * Math.sqrt(distanceSq(me.pos, goal.pos))
        // Keep the heading on the practice rock. The distance switches from
        // the combat boundary to the surface as the ship crosses the belt.
        const returning = stage === 'return' && fromBelt > 0
        const kind = returning ? 'combat' : stage === 'duel' ? 'rival' : oreRoute(state.rocks[target], state)
        this.steer(goal.pos, returning ? fromBelt : Math.max(1, distance), kind, touch, turn, true)
        const p = this.project(goal.pos)
        const bonus = typeof kind !== 'string' && kind.multiplier > 1
        if (bonus && p.z > 0) p.y -= state.rocks[target].radius * this.focal / p.z + 10
        if ((turn || bonus) && p.z > 0 && p.x > 12 && p.x < this.halfW * 2 - 12 && p.y > 112 && p.y < this.halfH * 1.65
          && (!bonus || Math.hypot(p.x - this.aim.x, p.y - this.aim.y) > 30)
          && (Math.abs(p.x - this.route.x) > this.route.half || Math.abs(p.y - this.route.y) > 25)
          && !this.covered(p.x, p.y, touch, settings.cockpit)) {
          const mark = this.contacts[0]
          mark.className = 'flight-contact is-' + (typeof kind === 'string' ? kind : bonus ? 'bonus' : 'normal')
          mark.hidden = false
          position(mark, p.x, p.y)
        }
      }
      return { fromBelt, fromHot, turn, hotBearing: undefined }
    }
    const turn = outside && -this.point.set(0, 0, -1).applyQuaternion(me.rot).dot(me.pos) < radius * approachCosine
    // At the outer seams the main marker still points to the combat zone.
    // Use the radar plane (forward is up) for the adjacent hot zone bearing.
    const hotBearing = outside && fromBelt <= RANGE ? this.radarBearing(me.pos, state.hotZone.pos) : undefined
    const next = nextZone(state)
    const nextGap = next && Math.sqrt(distanceSq(me.pos, next)) - state.hotZone.radius
    const nextBearing = next && this.radarBearing(me.pos, next)
    for (const [parent, time] of this.splits) if (state.time - time >= chipFollow) this.splits.delete(parent)
    if (outside) this.steer(origin, fromBelt, 'combat', touch, turn)
    else this.steer(state.hotZone.pos, fromHot, 'hot', touch)
    // The top edge of the lock carries its distance and health. A second
    // rock can come into view on the same frame as the first one's award.
    const rewardY = this.halfH * .32
    const highLock = !this.bracket.hidden && this.lock.y - this.lock.half < Math.max(rewardY + 92, 213)
    const nearRoute = !this.waypoint.hidden && Math.abs(this.route.x - this.halfW) < 225
      && Math.abs(this.route.y - rewardY) < 64
    // On desktop keep successive amounts in one place. Narrow layouts
    // move the receipt only if the sight or route needs the space.
    const desktop = this.halfW >= 480 && this.halfH > 270
    if (!this.reward.hidden && (desktop || highLock || nearRoute)) this.reward.classList.add('is-aside')
    const marked = this.markContacts(frame, me, touch, attacker)
    const parent = marked?.parent
    const premium = marked && (marked.rare || isHot(marked, state))
    const closeChip = marked && parent !== undefined && (!premium || this.fresh(marked, state))
    const approaching = !!nearRock && !closeChip
    if (!me.fire && !approaching) this.hint.hidden = true
    if (trace && !this.hint.hidden) {
      const { distance } = trace
      const distant = distance > RANGE && Number.isFinite(distance)
      const chip = parent !== undefined && me.fire === 1 && (closeChip || !distant)
      const bonus = !distant && (!outside || chip) && me.fire === 1 && !closeChip && !!premium
      this.hint.classList.toggle('has-bonus', bonus)
      this.hint.classList.toggle('has-rare', bonus && !!marked?.rare)
      this.hint.lastElementChild!.setAttribute('aria-label', marked?.rare ? 'the blue crystal' : 'the gold chevrons')
      label(this.hint.firstElementChild!, approaching ? `${meters(distance)} · Move within ${RANGE} m`
        : chip ? (bonus ? 'Aim at a chip under' : 'Aim at a chip') : distant ? 'Out of range · ' + meters(distance)
        : bonus ? 'Aim at a rock under' : `No target · ${RANGE} m max`)
    }
    // The target earns the multiplier. Crossing the sphere is optional.
    const mining = !!marked || approaching || paidBonus
    const cutting = me.fire === 1 && !this.bracket.hidden
    const waiting = nextGap !== undefined && nextGap <= 0
    this.waypoint.classList.toggle('is-reference', danger || mining || cutting || waiting || fromHot <= 20)
    const searching = !danger && !outside && (opening || fromHot <= 0) && !mining && this.bracket.hidden && me.fire !== 2
    if (searching) this.searchStart ??= state.time
    else this.searchStart = undefined
    if (this.searchStart !== undefined && state.time - this.searchStart >= 0.6) {
      this.guideToBonus(me, state, touch, settings.cockpit, opening)
    }
    else this.guide.hidden = true

    this.nextScan -= frame.dt
    if (!settings.cockpit && !touch && this.halfW > 285 && this.nextScan <= 0) {
      this.scan(me, state)
      this.nextScan = 1 / 30
    }
    const engaged = approaching || (mining && fromBelt <= RANGE) || !this.bracket.hidden || (sinceContact >= 0 && sinceContact < .35)
    return { fromBelt, fromHot, turn, hotBearing, nextGap, nextBearing, engaged, danger, rivalMining }
  }

  /** Reuse one point. Its z holds positive view depth for sizing the marks. */
  private project(pos: Vec3) {
    const p = this.point.copy(pos).applyMatrix4(this.camera.matrixWorldInverse)
    p.z = -p.z
    const scale = this.focal / Math.max(0.01, p.z)
    p.x = this.halfW + p.x * scale
    p.y = this.halfH - p.y * scale
    return p
  }

  private bearing(from: Vec3, pos: Vec3) {
    const v = this.point.copy(pos).sub(from).transformDirection(this.camera.matrixWorldInverse)
    return Math.hypot(v.x, v.y) < 0.01 && v.z > 0 ? Math.PI : Math.atan2(v.x, v.y)
  }

  private radarBearing(from: Vec3, pos: Vec3) {
    const v = this.point.subVectors(pos, from).transformDirection(this.camera.matrixWorldInverse)
    return Math.atan2(v.x, -v.z)
  }

  private lockOn(me: Pilot, state: MatchState, training: boolean) {
    const rock = state.rocks[me.target]
    const enemy = state.pilots[-me.target - 2]
    const target = rock ?? enemy
    this.bracket.hidden = !target || target.respawn > 0
    // A beam ends in empty space at maximum range. Only light the sight on
    // contact, and distinguish a distant surface from background scenery.
    const firing = me.fire !== 0
    this.reticle.classList.toggle('is-firing', firing && !this.bracket.hidden && !(rock && me.fire === 2))
    if (this.bracket.hidden) return

    const center = this.project(target.pos)
    const radius = (rock ? rock.radius : shipRadius(enemy)) * this.focal / Math.max(1, center.z)
    const limit = Math.min(this.halfH * 0.32, this.halfW * 0.48, 132)
    const half = Math.max(23, Math.min(radius * 1.08 + 5, limit))
    // At very close range the object can fill the screen. Keep the readout
    // attached to the impact point instead of losing it over the edge.
    const anchorAtImpact = radius > limit || center.y - half < 108
    const x = anchorAtImpact ? this.aim.x : center.x
    const y = anchorAtImpact ? this.aim.y : center.y
    this.lock.x = x
    this.lock.y = y
    this.lock.half = half
    position(this.bracket, x, y)
    this.bracket.style.width = Math.round(2 * half) + 'px'
    this.bracket.classList.toggle('is-hostile', !!enemy)
    const peer = !!enemy && !enemy.bot && !training
    this.bracket.classList.toggle('is-peer', peer)
    this.bracket.style.setProperty('--lock-x', x + 'px')
    const mining = !!enemy && miningPriority(enemy, state) > 0
    this.bracket.classList.toggle('is-mining', mining)
    this.bracket.classList.toggle('is-protected', !!enemy?.safe)
    const hot = !!rock && isHot(rock, state)
    const chip = rock && rock.parent !== undefined
    const big = !!rock && isBig(rock)
    this.value.hidden = !hot
    this.bracket.classList.toggle('is-hot', hot)
    this.bracket.classList.toggle('is-chip', !!chip)
    this.bracket.classList.toggle('is-big', big)
    this.bracket.classList.toggle('is-rare', !!rock?.rare)
    const name = chip ? 'Chip' : big ? 'Big asteroid' : 'Asteroid'
    label(this.target, rock ? name : training ? 'Rival · ' + enemy.name : enemy.name)
    label(this.price, enemy?.safe ? 'Protected' : compactCash(rock ? mineReward(rock, hot) : bounty(enemy)))
    label(this.range, meters(Math.sqrt(distanceSq(me.pos, me.end))))
    const stats = enemy && effectiveStats(enemy)
    const fraction = rock ? rock.hp / rock.maxHp : (enemy.hull + enemy.shield) / (stats.hull + stats.shield)
    this.bracket.style.setProperty('--remaining', String(Math.max(0, Math.min(1, fraction))))
    return mining
  }

  private covered(x: number, y: number, touch: boolean, cockpit: boolean) {
    // The physical dashboard, chase ship and touch controls can conceal targets.
    if (y > this.halfH * 1.26 && (cockpit || Math.abs(x - this.halfW) < this.halfH * 0.63)) return true
    // Narrow chase views stack the zone text above the dial. Touch and
    // cockpit views place it at the upper right, beside the gauges.
    const width = this.halfW * 2
    if (x > width - 190) {
      if ((touch || (cockpit && width <= 950)) && y < 124) return true
      if (!touch && !cockpit && width > 570 && width <= 950 && y > this.halfH * 2 - 178) return true
    }
    return touch && ((x < 170 && y > this.halfH * 2 - 200) || (x > width - 160 && y > this.halfH * 2 - 165))
  }

  private markContacts(frame: GameFrame, me: Pilot, touch: boolean, attacker?: Pilot) {
    const { state, settings: { cockpit }, tutorial } = frame
    const practiceParent = tutorial?.stage === 'chip' ? state.rocks[tutorial.target]?.parent : undefined
    // Reserve room beside the crosshair for the selected target. Show the
    // nearest few ships and valuable rocks, prioritizing active rival miners.
    let count = 0
    const positions: number[] = []
    // Measure both labels together, after the opening hint and reward
    // placement are set. A pilot name or the extra cutter hint changes the
    // width. Test lower labels first in case a raised mark meets another.
    const labels: DOMRect[] = []
    if (!this.bracket.hidden) labels.push(this.readout.getBoundingClientRect())
    if (!this.reward.hidden) labels.push(this.reward.getBoundingClientRect())
    if (labels.length === 2 && labels[0].top < labels[1].top) labels.reverse()
    const fresh = (rock: Asteroid) => (practiceParent !== undefined && rock.parent === practiceParent) || this.fresh(rock, state)
    const sightGap = (rock: Asteroid) => {
      const p = this.project(rock.pos)
      return p.z < 1 ? Infinity : Math.hypot(p.x - this.aim.x, p.y - this.aim.y) - rock.radius * this.focal / p.z
    }
    const valuable = state.rocks.filter(rock => !rock.respawn && rock.id !== me.target
      && distanceSq(me.pos, rock.pos) < (RANGE + rock.radius) ** 2 && (rock.rare || isHot(rock, state) || fresh(rock)
        || (rock.parent !== undefined && this.splits.has(rock.parent) && sightGap(rock) < this.halfH * .38)))
    const hintY = this.placeHint(valuable, me, state, labels)
    const mark = (pos: Vec3, radius: number, kind: string, mining = false, chip = false) => {
      const p = this.project(pos)
      // A fresh blue chip has one crystal. Only the hot version also
      // needs the space to its right for the pair of gold chevrons.
      const wide = mining || (kind.includes('is-rare') && (!chip || kind.includes('is-bonus')))
      const firing = kind.includes('is-attacker')
      const margin = firing ? 18 : 15
      const right = p.x + (wide ? (firing ? 44 : 38) : margin)
      if (p.z < 1 || p.x < margin || right > this.halfW * 2) return
      const top = p.y - radius * this.focal / p.z - 10
      let y = top
      for (const box of labels) {
        if (right < box.left || p.x - margin > box.right || y + 16 < box.top || y - 16 > box.bottom) continue
        y = box.top - 17
        if (top - y > 38) return
      }
      if (y < Math.max(100, 0.25 * this.halfH) || y > this.halfH * 1.6) return
      if (this.covered(p.x, y, touch, cockpit)) return
      // Distant fragments can fit inside the usual margin. Reserve the
      // sight's half width (4vmin, capped at 42px) plus the contact itself.
      const clearance = chip && !wide && this.threat.hidden ? Math.max(34, Math.min(42, Math.min(this.halfW, this.halfH) * .08) + 10) : 60
      if (Math.hypot(p.x - this.aim.x, y - this.aim.y) < clearance) return
      if (!this.bracket.hidden && right > this.lock.x - this.lock.half && p.x - margin < this.lock.x + this.lock.half
        && y > this.lock.y - this.lock.half - 15 && y < this.lock.y + this.lock.half + 15) return
      if (!this.waypoint.hidden && Math.abs(p.x - this.route.x) < this.route.half + (wide ? 24 : 0)
        && Math.abs(y - this.route.y) < (kind.includes('is-normal') ? 25 : 34)) return
      for (let i = 0; i < positions.length; i += 2) {
        if (Math.hypot(p.x - positions[i], y - positions[i + 1]) < 36) return
      }
      // Keep obscured contacts on radar only, so a marker over a foreground
      // rock cannot suggest that the pilot can fire through it.
      if (traceSight(state, me, pos).distance < Math.sqrt(distanceSq(pos, me.pos)) - radius - 0.1) return
      // On a very small screen prefer a real chip mark to a generic
      // "No target" message that would displace that last visible mark.
      if (!this.hint.hidden && Math.abs(p.x - this.aim.x) < (chip ? 64 : 108) && Math.abs(y - hintY) < 25) {
        if (!chip) return
        this.hint.hidden = true
      }
      positions.push(p.x, y)
      const node = this.contacts[count++]
      node.hidden = false
      node.className = 'flight-contact ' + kind + (mining ? ' is-mining' : '')
      position(node, p.x, y)
      return node
    }
    const close = state.pilots.filter(p => p !== me && !p.respawn && -(p.id + 2) !== me.target
      && distanceSq(me.pos, p.pos) <= RANGE * RANGE)
    const priority = (p: Pilot) => p === attacker ? 3 : p.team === me.team ? 0 : miningPriority(p, state)
    close.sort((a, b) => priority(b) - priority(a) || distanceSq(me.pos, a.pos) - distanceSq(me.pos, b.pos))
    for (const p of close) {
      if (count >= this.contacts.length - 2) break
      const kind = p.team === me.team ? 'is-ally' : p === attacker ? 'is-rival is-attacker' : 'is-rival'
      mark(p.pos, shipRadius(p), p.bot ? kind : kind + ' is-peer', p.team !== me.team && miningPriority(p, state) > 0)
    }
    const ships = count
    let marked: Asteroid | undefined
    let nearest = Infinity
    let followed = false
    valuable.sort((a, b) => Number(fresh(b)) - Number(fresh(a))
      || mineReward(b, isHot(b, state)) - mineReward(a, isHot(a, state))
      || sightGap(a) - sightGap(b))
    for (const rock of valuable) {
      if (count >= ships + 2) break
      const hot = isHot(rock, state)
      // After the initial split, keep at most one ordinary piece near
      // the sight. Give both marker slots to premium ore if available.
      const follow = !hot && !rock.rare && !fresh(rock)
      if (follow && followed) continue
      const kind = hot ? (rock.rare ? 'is-bonus is-rare' : 'is-bonus') : rock.rare ? 'is-rare' : 'is-normal'
      const node = mark(rock.pos, rock.radius, rock.parent !== undefined ? kind + ' is-chip' : kind, false, rock.parent !== undefined)
      if (!node) continue
      if (follow) followed = true
      if (!tutorial && rock.parent !== undefined) {
        const left = chipSecondsLeft(state.rocks, rock)
        // A live cutter can finish a chip after its normal expiry time.
        if (left > 0 && left <= CHIP_WARNING && !state.pilots.some(p => !p.respawn && p.fire === 1 && p.target === rock.id)) {
          node.classList.add('is-expiring')
          node.style.setProperty('--chip-sweep', (left / CHIP_WARNING).toFixed(3))
        }
      }
      // Describe the visible surface nearest the actual sight.
      const gap = sightGap(rock)
      if (gap < nearest) {
        marked = rock
        nearest = gap
      }
    }
    for (let i = count; i < this.contacts.length; i++) this.contacts[i].hidden = true
    return marked
  }

  /** A fragment can sit just below the cutter. Keep its silhouette clear
   * even when the crystal above it already clears the line of text. */
  private placeHint(rocks: Asteroid[], me: Pilot, state: MatchState, labels: DOMRect[]) {
    if (this.hint.hidden) return 0
    const offset = Math.min(40, Math.max(21, .068 * Math.min(this.halfW, this.halfH))) + 11
    const top = this.aim.y - offset
    const bottom = this.aim.y + offset
    let below = false
    let above = false
    for (const rock of rocks) {
      if (rock.parent === undefined) continue
      const p = this.project(rock.pos)
      if (p.z <= 0) continue
      const radius = rock.radius * this.focal / p.z
      // The short chip cue needs less room than the generic direction.
      const short = this.fresh(rock, state) || (!rock.rare && !isHot(rock, state))
      const half = short ? Math.min(64, Math.max(43, this.halfH * .12)) : 96
      const dx = Math.abs(p.x - this.aim.x)
      if (dx > half + Math.max(radius + 3, 12) || Math.abs(p.y - this.aim.y) > radius + offset + 26) continue
      if (traceSight(state, me, rock.pos).target !== rock.id) continue
      const overlaps = (y: number) => dx < half + radius + 3 && Math.abs(p.y - y) < radius + 13
        || dx < half + 12 && Math.abs(p.y - radius - 10 - y) < 24
      if (overlaps(bottom)) below = true
      if (overlaps(top)) above = true
    }
    this.hint.classList.toggle('is-above', below)
    if (!below) return bottom
    // If both sides are occupied, let the two visible marks do the work.
    this.hint.hidden = above || labels.some(box => box.top < top + 16 && box.bottom > top - 16
      && box.left < this.aim.x + 108 && box.right > this.aim.x - 108)
      || (!this.waypoint.hidden && Math.abs(this.route.x - this.aim.x) < this.route.half + 108 && Math.abs(this.route.y - top) < 36)
    return top
  }

  /** One bearing for an idle pilot. The ray from the pilot to the rock must
   * reach a live bonus surface before hitting a ship or another asteroid. */
  private guideToBonus(me: Pilot, state: MatchState, touch: boolean, cockpit: boolean, opening: boolean) {
    let nearest: Asteroid | undefined
    let best = RANGE
    for (const rock of state.rocks) {
      if (rock.respawn || !isHot(rock, state)) continue
      const gap = Math.sqrt(distanceSq(rock.pos, me.pos)) - rock.radius
      if (gap > RANGE) continue
      const center = this.project(rock.pos)
      const visible = center.z > 0 && center.x > 0 && center.x < this.halfW * 2
        && center.y > 0 && center.y < this.halfH * 2 && !this.covered(center.x, center.y, touch, cockpit)
      if ((!visible && gap > best) || traceSight(state, me, rock.pos).target !== rock.id) continue
      // The body can still be in sight when the chevrons above it would clip.
      if (visible) { this.guide.hidden = true; return }
      nearest = rock
      best = gap
    }
    this.guide.hidden = !nearest || opening
    if (!nearest) return
    const ore = oreRoute(nearest, state)
    if (opening) {
      // On the first approach, replace the zone bearing with a reachable rock.
      this.steer(nearest.pos, best, ore, touch)
      return
    }
    label(this.guide.lastElementChild!, ore.multiplier + '×')
    const angle = this.bearing(me.pos, nearest.pos)
    const radius = Math.max(90, Math.min(140, this.halfW * 0.5, this.halfH * 0.24))
    this.guide.style.setProperty('--bearing', angle + 'rad')
    position(this.guide, this.aim.x + radius * Math.sin(angle), this.aim.y - radius * Math.cos(angle))
  }

  private steer(goal: Vec3, gap: number, kind: keyof typeof routeNames | ReturnType<typeof oreRoute>,
    touch: boolean, turn = false, training = false) {
    this.waypoint.hidden = gap <= 0
    if (gap <= 0) return

    const returning = kind === 'combat'
    const zone = kind === 'hot'
    const p = this.project(goal)
    let x = p.x - this.halfW
    let y = p.y - this.halfH
    if (p.z <= 0 && Math.hypot(x, y) < 1) y = this.halfH
    // Keep an off-axis return arrow between the sticks on landscape phones.
    const compact = this.halfH < 270 && (touch || this.halfW <= 475)
    // Reserve room for the wider "Fly to" bearing as the flight text scales.
    const margin = Math.max(zone ? 108 : 96, Math.min(150, this.halfH * .27))
    const maxX = Math.max(48, this.halfW - (compact ? 218 : margin))
    const maxY = this.halfH * (y > 0 ? 0.2 : compact ? 0.37 : 0.52)
    const edge = Math.max(Math.abs(x) / maxX, Math.abs(y) / maxY)
    const clipped = edge > 1 || p.z <= 0
    if (clipped) { x /= edge; y /= edge }
    const angle = Math.atan2(x, -y)
    x += this.halfW
    y += this.halfH
    const narrow = touch && this.halfW <= 324 && this.halfH > 250
    if (narrow) y = Math.max(y, 181)
    const overlaps = !this.bracket.hidden && Math.abs(this.lock.x - x) < Math.max(this.lock.half + 98, 204)
      && Math.abs(this.lock.y - y) < this.lock.half + 68
    // A selected bonus asteroid already carries the 2× mark. Otherwise
    // retain the route even when a low-value target fills the sights.
    if (overlaps && !returning && !this.value.hidden) { this.waypoint.hidden = true; return }
    const nearAim = Math.hypot(x - this.aim.x, y - this.aim.y) < Math.min(turn ? 90 : 178, this.halfH * 0.55)
    // The lower edge is close to the sight. Leave the incoming damage arc
    // clear there, keeping the arrow pointed at the off-screen zone.
    const lowerZone = zone && !compact && !touch && y > this.aim.y
    const forward = training || overlaps || (returning && !turn) || ((!clipped || lowerZone) && nearAim)
      || (zone && Math.abs(x - this.aim.x) < margin + 24 && Math.abs(y - this.aim.y) < 40)
      || (!this.hint.hidden && Math.abs(x - this.aim.x) < 162 && Math.abs(y - this.aim.y - 36) < 48)
    if (forward) {
      x = this.halfW
      // Dropping the bearing on release would cover the split chevrons.
      // Keep space for the scores and for phone controls during a lock.
      const split = zone && this.splits.size > 0 && this.bracket.hidden
      y = this.halfH * (overlaps || split ? 0.49 : 0.58)
      if (narrow) y = Math.max(y, split ? 135 : 181)
    }
    const arrow = turn || (!returning && clipped)
    if (forward && !this.bracket.hidden) {
      // On phones leave the prompt above the sight. If the target label
      // reaches that gap too, keep the route below the sight.
      const above = this.lock.y - this.lock.half - (compact || this.halfW <= 324 ? 46 : 62)
      if (narrow && above < 181) y = Math.max(this.halfH * 1.16, this.aim.y + 46)
      else y = Math.min(y, above)
    }
    this.waypoint.classList.toggle('is-forward', forward && !arrow)
    this.waypoint.classList.toggle('is-edge', arrow)
    this.waypoint.classList.toggle('is-return', returning)
    this.waypoint.classList.toggle('is-zone', zone)
    this.waypoint.classList.toggle('is-hostile', kind === 'rival')
    this.waypoint.style.setProperty('--bearing', angle + 'rad')
    label(this.destination, typeof kind === 'string' ? routeNames[kind]
      : kind.multiplier > 1 ? `${kind.multiplier}× ${kind.ore}` : kind.ore)
    label(this.distance, returning ? Math.ceil(gap) + ' m' : meters(gap))
    this.route.x = x
    this.route.y = y
    this.route.half = margin
    position(this.waypoint, x, y)
  }

  private scan(me: Pilot, state: MatchState) {
    const c = this.radar
    const pixels = Math.round(152 * Math.min(2, window.devicePixelRatio || 1))
    if (c.canvas.width !== pixels) c.canvas.width = c.canvas.height = pixels
    c.setTransform(pixels / 152, 0, 0, pixels / 152, pixels / 2, pixels / 2)
    c.clearRect(-76, -76, 152, 152)
    drawRadar(c, this.camera, me, state)
  }
}
