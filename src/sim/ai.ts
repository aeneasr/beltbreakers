import { Matrix4, Quaternion, Vector3 } from 'three'
import { BELT_RADIUS, bounty, FLEET, MINE_REWARD, mineReward, RANGE, TEAM_SIZE } from '../fleet'
import type { FlightInput, MatchState, Pilot, Vec3 } from '../types'
import { traceSight } from './aim'
import { distanceSq, isHot, ZONE_LEG } from './field'

const callsigns = [
  'Ibis', 'Cirrus', 'Argo', 'Vesta', 'Rigel', 'Titan', 'Vega', 'Mako', 'Sagan', 'Draco',
  'Mira', 'Orbit', 'Echo', 'Triton', 'Halo', 'Castor', 'Rhea', 'Lyra', 'Atlas', 'Kilo',
  'Oberon', 'Comet', 'Rook', 'Eris', 'Atlas II', 'Sol', 'Lumen', 'Atria', 'Orion', 'Nova',
  'Corvus', 'Altair', 'Phobos', 'Zenith', 'Dusk', 'Sable', 'Hydra', 'Kepler', 'Wisp', 'Gale',
]

export function botProfile(id: number) {
  return { name: callsigns[id], ship: (id < TEAM_SIZE ? 0 : 4) + id % 4 }
}

const matrix = new Matrix4()
const origin = new Vector3()
const up = new Vector3(0, 1, 0)
const heading = new Vector3()
const driftError = new Vector3()
const local = new Vector3()
const toRock = new Vector3()
const inverse = new Quaternion()
const OPENING_GRACE = 8

function allyCutting(state: MatchState, self: Pilot, rockId: number) {
  return state.pilots.some(p => p.team === self.team && p.id !== self.id &&
    p.fire === 1 && p.target === rockId)
}

// Two prospectors per full wing. Shift their escort duties as the bonus
// moves. If humans take those hulls, another bot can fill the vacancy.
function miningDuty(state: MatchState, self: Pilot) {
  const wing = state.pilots.filter(p => p.bot && p.team === self.team)
  const miners = wing.filter(p => p.ship % 4 === 2)
  const count = Math.ceil(wing.length / 10)
  const available = miners.length >= count ? miners : wing
  const index = available.indexOf(self)
  return index >= 0 && (index + Math.floor(state.time / ZONE_LEG)) % available.length < count
}

// Each pilot takes initiative at a different interval. Miners look for
// valuable seams, fighters pursue exposed miners and the escorts screen
// their approaches. No bot can apply damage without a real line of sight.
export class Bot {
  private objective = -1
  private quickCut = false
  private nextDecision = 0
  private lockAt = 0
  private burstEnd = 0
  private nextBurst = 0
  private dodge = 0
  private climb = 0
  private readonly controls: FlightInput & { rot: Quaternion } = {
    rot: new Quaternion(), boost: false, forward: 0, strafe: 0, lift: 0, fire: 0,
  }

  // Fighters can finish an abandoned cut during a lull. Keep the route
  // short and clear, and leave an ally's active cut to that pilot.
  private exposedSeam(state: MatchState, self: Pilot) {
    let best = Infinity
    let objective = -1
    for (const rock of state.rocks) {
      if (rock.respawn || rock.hp > rock.maxHp * 0.95) continue
      const gap = Math.sqrt(distanceSq(rock.pos, self.pos)) - rock.radius
      const hot = isHot(rock, state)
      if (gap > (hot ? 220 : 190)) continue
      const cost = gap + rock.hp * 0.5 - (hot ? 45 : 0) - (rock.id === this.objective ? 60 : 0)
      if (cost >= best) continue
      if (allyCutting(state, self, rock.id)) continue
      if (traceSight(state, self, rock.pos).target !== rock.id) continue
      best = cost
      objective = rock.id
    }
    return objective
  }

  private choose(state: MatchState, self: Pilot) {
    const miner = miningDuty(state, self)
    const raider = self.ship % 4 === 1
    const zone = state.hotZone
    let best = Infinity
    let objective = -1
    let threatened = false
    this.quickCut = false

    if (miner) {
      for (const rock of state.rocks) {
        if (rock.respawn) continue
        // Give the lead pilot time for both the first cut and its fragments.
        const root = rock.parent ?? rock.id
        if (root < 2 && state.time < OPENING_GRACE && !state.pilots[root * TEAM_SIZE].bot) continue
        const chip = rock.parent !== undefined
        const gap = Math.sqrt(distanceSq(rock.pos, self.pos)) - rock.radius
        if (chip && gap > 150) continue
        // The moving zone guides the route. Each doubling of the base
        // payout can justify a small detour, even outside the zone.
        let cost = gap * (isHot(rock, state) ? 0.3 : 1)
        cost += Math.sqrt(distanceSq(rock.pos, zone.pos)) * 0.17
        cost += rock.hp * 0.5 - 35 * Math.log2(mineReward(rock, false) / MINE_REWARD)
        if (chip) cost -= 35
        if (rock.id === this.objective) cost -= 100
        if (cost >= best || allyCutting(state, self, rock.id)) continue
        if (chip && traceSight(state, self, rock.pos).target !== rock.id) continue
        best = cost
        objective = rock.id
      }
    }

    for (const foe of state.pilots) {
      if (foe.team === self.team || foe.respawn) continue
      const gap = Math.sqrt(distanceSq(foe.pos, self.pos))
      if (gap < 105 || foe.target === -(self.id + 2)) threatened = true
      if (foe.safe || (!foe.bot && state.time < OPENING_GRACE)) continue
      if (miner && (gap > 120 || foe.target !== -(self.id + 2))) continue
      if (distanceSq(foe.pos, origin) > (BELT_RADIUS + 120) ** 2) continue
      const id = -(foe.id + 2)
      let cost = gap
      if (foe.fire === 1) cost *= raider ? 0.5 : 0.8
      if (distanceSq(foe.pos, zone.pos) < zone.radius ** 2) cost *= 0.7
      // Only a raider with a clear approach diverts for a bounty. Keep
      // this preference smaller than the cost of joining another hunter.
      if (raider && gap < RANGE && foe.lifeMined && traceSight(state, self, foe.pos).target === id) {
        cost -= 70 * bounty(foe) / MINE_REWARD
      }
      if (id === this.objective) cost -= 70
      if (foe.target === -(self.id + 2)) cost -= 85
      // Avoid piling an entire wing onto a single opponent.
      for (const ally of state.pilots) {
        if (ally.team === self.team && ally.id !== self.id && ally.target === id) cost += 160
      }
      if (cost < best) {
        objective = id
        best = cost
      }
    }
    if (!miner && !threatened && self.ship % 4 !== 2 && state.time >= OPENING_GRACE) {
      const seam = this.exposedSeam(state, self)
      if (seam >= 0) {
        this.quickCut = true
        return seam
      }
    }
    return objective
  }

  fly(state: MatchState, self: Pilot, random: () => number) {
    const { time } = state
    const input = this.controls
    if (time >= this.nextDecision) {
      const choice = this.choose(state, self)
      if (choice !== this.objective) {
        this.lockAt = time + 0.35 + random() * 0.6
        this.objective = choice
      }
      this.nextDecision = time + 0.48 + random() * 0.45
      this.dodge = random() * 2 - 1
      this.climb = random() * 2 - 1
    }

    const objective = this.objective
    const rock = objective >= 0 ? state.rocks[objective] : undefined
    const foe = objective < -1 ? state.pilots[-objective - 2] : undefined
    const target = rock || foe
    if (target?.respawn) this.nextDecision = 0
    const destination: Vec3 = target && !target.respawn ? target.pos : state.hotZone.pos
    heading.subVectors(destination, self.pos)
    const distance = heading.length()
    // Keep an open approach to the belt. Stagger turns at range and jink
    // under fire. A rock between a fighter and its prey prompts a side pass.
    const blocked = foe && self.target >= 0
    const far = distance > RANGE
    const hold = rock ? rock.radius + 53 : 97 + self.id % 5 * 13
    // Give lateral movement a real defensive benefit. A pilot in motion can
    // get beyond the line the bot was tracking a fraction of a second ago.
    if (foe) heading.addScaledVector(foe.vel, -0.08 - (self.id % 5) * 0.015)
    // Steering error is relative to each cockpit, independent of which
    // direction the wing is entering from.
    driftError.set(this.dodge, this.climb, 0).applyQuaternion(self.rot)
    heading.addScaledVector(driftError, foe ? 4.5 : 1)
    input.rot.setFromRotationMatrix(matrix.lookAt(origin, heading, up)).normalize()

    inverse.copy(self.rot).invert()
    local.copy(heading).applyQuaternion(inverse).normalize()
    input.forward = Math.max(-0.45, Math.min(1, (distance - hold) / 110)) * Math.max(0, -local.z)
    input.boost = distance > 460 && local.z < -0.94 && self.energy > 0.05
    const drift = far ? 0.14 : rock ? 0.23 : 0.8
    input.strafe = blocked ? (self.id % 2 ? 1 : -1) : this.dodge * drift
    input.lift = this.climb * drift * 0.8
    if (!input.boost || distance < 800) this.avoidRocks(state, self)

    input.fire = 0
    if (time < this.lockAt || target?.respawn) return input
    if (rock && self.target === objective && (this.quickCut || distance < hold + 18)) input.fire = 1
    if (foe && !blocked && local.z < -0.99 && distance < RANGE * 0.93) {
      if (time >= this.nextBurst) {
        this.burstEnd = time + 0.26 + random() * 0.29
        this.nextBurst = this.burstEnd + 1.95 + random() * 1.6
      }
      if (time < this.burstEnd) input.fire = 2
    }
    return input
  }

  private avoidRocks(state: MatchState, self: Pilot) {
    const input = this.controls
    const reach = 20 + FLEET[self.ship].speed * (input.boost ? 0.8 : 0.38)
    for (const rock of state.rocks) {
      if (rock.respawn || distanceSq(self.pos, rock.pos) > (rock.radius + reach) ** 2) continue
      toRock.subVectors(rock.pos, self.pos).applyQuaternion(inverse)
      if (toRock.z >= 0 || Math.hypot(toRock.x, toRock.y) > rock.radius + 13) continue
      input.boost = false
      input.forward = Math.min(input.forward, 0.28)
      if (Math.abs(toRock.x) > Math.abs(toRock.y)) input.strafe = toRock.x > 0 ? -1 : 1
      else input.lift = toRock.y > 0 ? -1 : 1
    }
  }
}
