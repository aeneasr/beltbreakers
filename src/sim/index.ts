import { Matrix4, Quaternion, Vector3 } from 'three'
import {
  ASSIST_REWARD, bounty, CASH_LIMIT, effectiveStats, FLEET, MATCH_TIME, mineReward, RANGE,
  sanitizeCallsign, sanitizeUpgrades, TEAM_SIZE, victoryReward,
} from '../fleet'
import type { Asteroid, FlightInput, GameEvent, MatchState, Pilot, Profile, Vec3 } from '../types'
import { Bot, botProfile } from './ai'
import { aim, resolveAim, shipRadius } from './aim'
import {
  createField, distanceSq, isHot, openingPosition, returnPosition, seededRandom, updateZone, ZONE_RADIUS,
} from './field'
import { integrateFlight } from './flight'
import { OreRotation } from './ore'
import { fracture, updateChips } from './split'

const zero = () => ({ x: 0, y: 0, z: 0 })

function createPilot(id: number): Pilot {
  const profile = botProfile(id)
  const { team, hull, shield } = FLEET[profile.ship]
  return {
    ...profile, id, team, bot: true, pos: openingPosition(id), vel: zero(),
    rot: { x: 0, y: team, z: 0, w: 1 - team }, bank: 0, hull, shield, energy: 1,
    boost: false, respawn: 0, safe: 2, mined: 0, hotMined: 0, lifeMined: 0, kills: 0, deaths: 0, earned: 0,
    fire: 0, end: zero(), target: -1,
  }
}

export function idleInput(p: Pilot): FlightInput {
  return { rot: { ...p.rot }, forward: 0, strafe: 0, lift: 0, boost: false, fire: 0 }
}

// Check the return against current poses without changing the rock's timer.
// The normal assisted sight line lets a rock behind cover return.
export function canReturn(state: MatchState, rock: Asteroid) {
  return !state.pilots.some(p => {
    if (p.respawn) return false
    const d2 = distanceSq(rock.pos, p.pos)
    if (d2 < (rock.radius + 32) ** 2) return true
    return p.fire === 1 && d2 <= (rock.radius + RANGE) ** 2 && resolveAim(state, p, rock).target === rock.id
  })
}

function loadout({ ship, upgrades }: Profile) {
  return { ship, upgrades: upgrades ? sanitizeUpgrades(upgrades) : undefined }
}

export class Simulation {
  readonly state: MatchState
  private readonly random: () => number
  private readonly orderRandom: () => number
  private readonly fireOrder: Pilot[]
  private readonly contributors: Set<number>[]
  private readonly controls: FlightInput[]
  private readonly ore = new OreRotation()
  private readonly refits = new Map<number, Pick<Profile, 'ship' | 'upgrades'>>()
  private readonly bots: Bot[]
  private readonly cooldowns: { pulse: number; hit: number; repair: number }[]
  private events: GameEvent[] = []
  private leg = 0

  constructor(seed: number, private readonly mode: 'match' | 'practice' = 'match') {
    const pilots = Array.from({ length: TEAM_SIZE * 2 }, (_, i) => createPilot(i))
    this.random = seededRandom(seed ^ 0x7dc7ba21)
    this.orderRandom = seededRandom(seed ^ 0x942bd157)
    this.fireOrder = pilots.slice()
    this.state = {
      seed, time: 0, left: MATCH_TIME, teamCash: [0, 0], fractures: [0, 0],
      ...createField(seed, this.ore), pilots, hotZone: { pos: zero(), radius: ZONE_RADIUS, bonus: [0, 0] },
    }
    this.controls = pilots.map(idleInput)
    this.bots = pilots.map(() => new Bot())
    this.cooldowns = pilots.map(() => ({ pulse: 0, hit: 0, repair: 0 }))
    this.contributors = this.state.rocks.map(() => new Set())
    for (const p of pilots) aim(this.state, p)
  }

  join(profile: Profile) {
    const ship = FLEET[profile.ship]
    if (!ship || !this.state.left) return -1
    const pilot = this.state.pilots.find(p => p.bot && p.team === ship.team)
    if (!pilot) return -1
    this.replacePilot(pilot, profile, false)
    return pilot.id
  }

  leave(id: number) {
    const pilot = this.state.pilots[id]
    if (this.state.left && pilot && !pilot.bot) this.replacePilot(pilot, botProfile(id), true)
  }

  /** Queue equipment for the next life. Never change a live ship or its callsign. */
  queueRefit(id: number, profile: Profile): boolean {
    if (this.mode !== 'match' || !this.state.left || !Number.isInteger(id) || !Number.isInteger(profile?.ship)) return false
    const pilot = this.state.pilots[id]
    if (!pilot || pilot.bot || FLEET[profile.ship]?.team !== pilot.team) return false
    this.refits.set(id, loadout(profile))
    return true
  }

  // A handover preserves the slot's location, damage fraction and re-entry
  // timer. It cannot grant an instant return, a free repair or another
  // pilot's earnings, including assists for work done before the handover.
  private replacePilot(p: Pilot, profile: Profile, bot: boolean) {
    const previous = effectiveStats(p)
    // Both teams see uppercase names. Only the incoming pilot (human or AI)
    // gets a suffix, and the saved profile retains its original spelling.
    const key = (name: string) => name.replace(/\s+/g, ' ').toUpperCase().normalize()
    const taken = new Set(this.state.pilots.filter(q => q !== p).map(q => key(q.name)))
    let name = sanitizeCallsign(profile.name)
    const stem = name.replace(/ [1-9]\d?$/, '')
    for (let n = 2; taken.has(key(name)); n++) name = sanitizeCallsign(stem, ' ' + n)
    this.refits.delete(p.id)
    p.bot = bot
    p.name = name
    Object.assign(p, loadout(profile))
    const next = effectiveStats(p)
    p.hull *= next.hull / previous.hull
    p.shield *= next.shield / previous.shield
    p.mined = p.hotMined = p.lifeMined = p.kills = p.deaths = p.earned = 0
    p.fire = 0
    this.controls[p.id] = idleInput(p)
    this.bots[p.id] = new Bot()
    for (const set of this.contributors) set.delete(p.id)
  }

  input(id: number, input: FlightInput) {
    const pilot = this.state.pilots[id]
    if (pilot && !pilot.bot && !pilot.respawn) this.controls[id] = input
  }

  /** One host step. The game loop supplies a fixed timestep in seconds. */
  step(dt: number): GameEvent[] {
    const state = this.state
    if (!state.left || !(dt > 0)) return []
    this.events = []
    dt = Math.min(dt, state.left)
    state.time += dt
    if (this.mode === 'match') {
      state.left = Math.max(0, MATCH_TIME - state.time)
      if (state.left < 1e-8) state.left = 0
    }
    const leg = updateZone(state)
    if (leg !== this.leg) {
      state.hotZone.bonus.fill(0)
      this.leg = leg
    }

    for (const p of state.pilots) {
      if (p.respawn) {
        p.respawn = Math.max(0, p.respawn - dt)
        if (!p.respawn) this.relaunch(p)
        continue
      }
      p.safe = Math.max(0, p.safe - dt)
      if (this.cooldowns[p.id].repair <= state.time) {
        p.shield = Math.min(effectiveStats(p).shield, p.shield + 13 * dt)
      }
    }
    // Sample every aim decision before moving anyone. Updating the teams
    // in place would give the second wing one frame more tracking accuracy.
    for (const p of state.pilots) {
      if (p.bot && !p.respawn) this.controls[p.id] = this.bots[p.id].fly(state, p, this.random)
    }
    for (const p of state.pilots) {
      if (!p.respawn) integrateFlight(p, this.controls[p.id], dt)
    }
    this.collisions()
    if (this.mode === 'match') this.reformRocks(dt)

    // Draw without replacement using a Fisher–Yates shuffle. Rotating a
    // fixed roster would let neighboring slots resolve in the same order
    // on 39 of 40 ticks. Keep this draw separate from AI and rock timing.
    const order = this.fireOrder
    for (let i = order.length - 1; i >= 0; i--) {
      const pick = Math.floor(this.orderRandom() * (i + 1))
      const p = order[pick]
      order[pick] = order[i]
      order[i] = p
      if (p.respawn) continue
      aim(state, p)
      if (p.fire) this.fire(p, dt)
      // One cut can pay both teams. Settle every assist before checking
      // the finish, then stop before another pilot gets to fire.
      if (this.mode === 'match' && (state.teamCash[0] >= CASH_LIMIT || state.teamCash[1] >= CASH_LIMIT)) {
        state.left = 0
        break
      }
    }
    // Both the clock and the cash goal settle here. Personal win bonuses
    // stay outside the race. Later steps return before any further payout.
    if (!state.left) {
      this.refits.clear()
      for (const p of state.pilots) p.earned += victoryReward(state, p)
    }
    return this.events
  }

  private reformRocks(dt: number) {
    const state = this.state
    for (const rock of state.rocks) {
      if (rock.parent !== undefined || !rock.respawn) continue
      rock.respawn = Math.max(0, rock.respawn - dt)
      if (rock.respawn) continue
      if (!canReturn(state, rock)) rock.respawn = 1
      else {
        this.ore.returning(state, rock)
        rock.hp = rock.maxHp
      }
    }
    updateChips(state, this.contributors)
    this.ore.retry(state)
  }

  private relaunch(p: Pilot) {
    const refit = this.refits.get(p.id)
    if (refit) {
      Object.assign(p, refit)
      this.refits.delete(p.id)
    }
    p.pos = returnPosition(p.id)
    p.vel = zero()
    // The two fixed outer seams mark the team approaches. Aim at the lane,
    // leaving the elapsed travel time entirely in the player's hands.
    const gate = this.state.rocks[2 + p.team].pos
    const matrix = new Matrix4().lookAt(
      new Vector3().copy(p.pos), new Vector3().copy(gate), new Vector3(0, 1, 0),
    )
    const { x, y, z, w } = new Quaternion().setFromRotationMatrix(matrix)
    p.rot = { x, y, z, w }
    p.bank = 0
    const stats = effectiveStats(p)
    p.hull = stats.hull
    p.shield = stats.shield
    p.energy = 1
    p.safe = 2.5
    this.controls[p.id] = idleInput(p)
    this.bots[p.id] = new Bot()
    this.emit('spawn', p.id, -1, p.pos, shipRadius(p))
  }

  private emit(kind: GameEvent['kind'], actor: number, target: number, pos: Vec3, radius: number) {
    const event: GameEvent = { kind, actor, target, pos: { ...pos }, radius, time: this.state.time }
    this.events.push(event)
    return event
  }

  private fire(p: Pilot, dt: number) {
    const { target, id, end } = p
    const { time, rocks, pilots } = this.state
    const pulse = p.fire === 2
    const cooldown = this.cooldowns[id]
    if (pulse) {
      if (time < cooldown.pulse) return
      cooldown.pulse = time + 0.18
      this.emit('pulse', id, target, end, 1)
    }
    if (target === -1) return
    if (time >= cooldown.hit) {
      this.emit('hit', id, target, end, pulse ? 1.4 : 0.8)
      cooldown.hit = time + 0.19
    }
    if (target >= 0) {
      if (!pulse) this.mine(p, rocks[target], dt)
    } else {
      const victim = pilots[-target - 2]
      this.damage(victim, p, (pulse ? 19 : dt * 30) * effectiveStats(p).combat)
    }
  }

  private pay(p: Pilot, cash: number) {
    this.state.teamCash[p.team] += cash
    if (this.mode === 'match') p.earned += cash
  }

  private mine(p: Pilot, rock: Asteroid, dt: number) {
    const players = this.contributors[rock.id]
    players.add(p.id)
    rock.hp = Math.max(0, rock.hp - dt * 74 * effectiveStats(p).mining)
    if (rock.hp > 0) return
    const hot = isHot(rock, this.state)
    const cash = mineReward(rock, hot)
    this.state.fractures[p.team]++
    p.mined++
    p.lifeMined++
    if (hot) {
      p.hotMined++
      this.state.hotZone.bonus[p.team] += cash - mineReward(rock, false)
    }
    this.pay(p, cash)
    for (const id of players) if (id !== p.id) this.pay(this.state.pilots[id], ASSIST_REWARD)
    players.clear()
    const event = this.emit('mine', p.id, rock.id, rock.pos, rock.radius)
    event.cash = cash
    event.hot = hot
    event.rare = !!rock.rare
    fracture(this.state, rock, this.contributors, this.random)
  }

  private damage(victim: Pilot, source: Pilot, strength: number) {
    if (victim.safe || victim.respawn) return
    this.cooldowns[victim.id].repair = this.state.time + 4
    const shield = Math.min(victim.shield, strength)
    victim.shield -= shield
    const target = -(victim.id + 2)
    if (shield && !victim.shield) this.emit('shield', source.id, target, victim.pos, shipRadius(victim))
    victim.hull = Math.max(0, victim.hull - (strength - shield))
    if (victim.hull > 0) return

    const cash = source === victim ? 0 : bounty(victim)
    if (source !== victim) {
      source.kills++
      this.pay(source, cash)
    }
    victim.deaths++
    victim.lifeMined = 0
    victim.respawn = 2
    victim.fire = 0
    victim.boost = false
    victim.vel = zero()
    victim.target = -1
    this.emit('kill', source.id, target, victim.pos, shipRadius(victim)).cash = cash
  }

  private collisions() {
    const { pilots, rocks } = this.state
    const normal = new Vector3()
    for (const p of pilots) {
      if (p.respawn) continue
      const size = shipRadius(p)
      for (let i = p.id + 1; i < pilots.length; i++) {
        const q = pilots[i]
        if (q.respawn) continue
        const min = size + shipRadius(q)
        const d2 = distanceSq(p.pos, q.pos)
        if (d2 >= min * min) continue
        normal.subVectors(p.pos, q.pos).normalize()
        if (!d2) normal.set(1, 0, 0)
        const push = (min - Math.sqrt(d2)) / 2
        p.pos.x += normal.x * push
        p.pos.y += normal.y * push
        p.pos.z += normal.z * push
        q.pos.x -= normal.x * push
        q.pos.y -= normal.y * push
        q.pos.z -= normal.z * push
      }
      for (const rock of rocks) {
        const min = size + rock.radius
        if (rock.respawn || distanceSq(p.pos, rock.pos) >= min * min) continue
        normal.subVectors(p.pos, rock.pos).normalize()
        if (!normal.lengthSq()) normal.set(0, 1, 0)
        p.pos.x = rock.pos.x + normal.x * min
        p.pos.y = rock.pos.y + normal.y * min
        p.pos.z = rock.pos.z + normal.z * min
        const impact = -normal.dot(p.vel)
        if (impact <= 0) continue
        // Keep tangential speed for a glancing pass. The hull absorbs most
        // of a head-on impact, so sustained thrust does not cause a series
        // of smaller damaging rebounds.
        p.vel.x += normal.x * impact * 1.2
        p.vel.y += normal.y * impact * 1.2
        p.vel.z += normal.z * impact * 1.2
        if (impact > 28) {
          this.emit('collision', p.id, rock.id, p.pos, size)
          this.damage(p, p, (impact - 28) * 0.32)
        }
      }
    }
  }
}
