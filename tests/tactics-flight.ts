import assert from 'node:assert/strict'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { BELT_RADIUS, bounty, isBig, MATCH_TIME, RANGE, TEAM_SIZE } from '../src/fleet'
import { Simulation } from '../src/sim'
import { aim } from '../src/sim/aim'
import { distanceSq, isHot, returnPosition, ZONE_RADIUS } from '../src/sim/field'
import type { MatchState, Pilot, Vec3 } from '../src/types'
import { hz, Ledger } from './tactics-ledger'

// These controllers have complete information. They only change the flight
// inputs of their own seats. Every other seat uses the regular AI.
export type Policy = 'hot' | 'local' | 'small' | 'chain' | 'blue' | 'sector' | 'intercept' | 'bounty'
  | 'mixed' | 'react' | 'escort' | 'screen'

type Sector = { anchor: number, roots: number, anchorBreaks: number, anchorBlue: number, outside: number }
type Controller = { pilot: Pilot, policy: Policy, lock: number, family: number, threats: Map<number, number>, sector?: Sector }
type Candidate = { tag: number, pos: Vec3, gap: number, cost: number }
const protectsAlly = (mode: Policy) => mode === 'escort' || mode === 'screen'
const eye = new Vector3()
const goal = new Vector3()
const up = new Vector3(0, 1, 0)
const gaze = new Vector3()
const ray = new Vector3()
const face = new Quaternion()
const matrix = new Matrix4()

// Pick a promising farm once on launch. Stay with the initial set of
// families even after a death or a change of ore.
function fixedSector(s: MatchState, pilot: Pilot) {
  const approach = returnPosition(pilot.id)
  const blue = s.rocks.filter(r => r.parent === undefined && r.rare)
  const nearest = blue.sort((a, b) => distanceSq(approach, a.pos) - distanceSq(approach, b.pos))
  const anchor = nearest.find(isBig) ?? nearest[0]
  assert.ok(anchor)
  const roots = s.rocks.filter(r => r.parent === undefined && distanceSq(r.pos, anchor.pos) <= ZONE_RADIUS ** 2).length
  return { anchor: anchor.id, roots, anchorBreaks: 0, anchorBlue: 0, outside: 0 }
}

function command(sim: Simulation, seat: Controller) {
  const { pilot: p, policy: mode, lock, threats } = seat
  if (p.respawn) {
    seat.lock = -1
    return
  }
  const s = sim.state
  const local = mode === 'local'
  const mixed = mode === 'mixed'
  const hunts = mode === 'intercept' || mode === 'bounty'
  const escort = protectsAlly(mode)
  const respond = escort || mode === 'react'
  const client = s.pilots[p.team * TEAM_SIZE]
  const here = escort && !client.respawn && Math.hypot(client.pos.x, client.pos.y, client.pos.z) <= BELT_RADIUS + RANGE
  const anchor = seat.sector ? s.rocks[seat.sector.anchor].pos : here ? client.pos : s.hotZone.pos
  const partial = p.target >= 0 && s.rocks[p.target].hp < 45
  const choices: Candidate[] = []
  eye.copy(p.pos)
  gaze.set(0, 0, -1).applyQuaternion(p.rot)
  const arc = () => Math.acos(Math.max(-1, Math.min(1, gaze.dot(ray.normalize()))))

  // Prefer low turn and travel costs. Mixed pilots finish a nearly broken
  // rock before fighting. Escorts react to hits on either partner.
  if (hunts || respond || (mixed && !partial)) {
    for (const q of s.pilots) {
      if (q.team === p.team || q.respawn || q.safe) continue
      if (Math.hypot(q.pos.x, q.pos.y, q.pos.z) > BELT_RADIUS + 60) continue
      const tag = -(q.id + 2)
      const cut = q.fire === 1 && q.target >= 0
      const gap = ray.subVectors(q.pos, p.pos).length()
      if (mixed && (gap > RANGE || (!cut && tag !== lock))) continue
      const approach = mode === 'screen' && here && q.kills >= 5 && distanceSq(q.pos, anchor) <= 220 ** 2
      if (respond && (gap > RANGE || (!approach && s.time - (threats.get(q.id) ?? -Infinity) > 2))) continue
      const priority = mode === 'bounty' ? bounty(q) / 100 : respond ? 1000 : cut ? 220 : 0
      const cost = arc() * 55 + gap * 0.22 + Math.max(0, gap - RANGE) * 0.5 + (q.shield + q.hull) * 0.15
        - priority - (tag === lock ? 200 : 0)
      const threat = mode === 'screen' ? 20 * Math.min(30, q.kills) : 0
      choices.push({ tag, pos: q.pos, gap, cost: mixed ? cost - 200 : cost - threat })
    }
  }
  if (!hunts) {
    for (const rock of s.rocks) {
      if (rock.respawn) continue
      if (seat.sector && distanceSq(s.rocks[rock.parent ?? rock.id].pos, anchor) > ZONE_RADIUS ** 2) continue
      if (escort && (distanceSq(p.pos, anchor) > 210 ** 2 || distanceSq(rock.pos, anchor) > 210 ** 2)) continue
      const gap = ray.subVectors(rock.pos, p.pos).length() - rock.radius
      let cost = arc() * 50 + gap * 0.15 + rock.hp * 0.5 + Math.max(0, gap - RANGE) * 1.45
        - (lock === rock.id ? 70 : 0) - (p.target === rock.id ? 60 : 0)
      if (mode === 'small') {
        if (rock.parent === undefined && !isBig(rock)) cost -= 240
      } else if (mode === 'chain') {
        if (rock.parent === seat.family) cost -= 650
        else if (isBig(rock)) cost -= 260
        if (rock.rare) cost -= 200
      } else if (mode === 'blue' || mode === 'sector') {
        if (rock.rare) cost -= 430
      } else if (!local) {
        if (isHot(rock, s)) cost -= 305
        cost += Math.sqrt(distanceSq(rock.pos, s.hotZone.pos)) * 0.15
      }
      choices.push({ tag: rock.id, pos: rock.pos, gap, cost })
    }
  }

  // Check visibility with the same aim query as the game. A far target
  // can be an approach waypoint even while it is behind another body.
  const heading = (pos: Vec3) => face.setFromRotationMatrix(matrix.lookAt(eye, goal.copy(pos), up))
  const target = choices.sort((a, b) => a.cost - b.cost).find(({ gap, pos, tag }) => {
    if (gap > RANGE) return true
    const probe: Pilot = { ...p, fire: tag < 0 ? 2 : 1, rot: heading(pos), end: { x: 0, y: 0, z: 0 } }
    aim(s, probe)
    return probe.target === tag
  }) ?? { tag: -1, pos: anchor, gap: Math.sqrt(distanceSq(p.pos, anchor)) }
  const { tag, pos, gap } = target
  seat.lock = tag
  const { x, y, z, w } = heading(pos)
  const alignment = gaze.dot(ray.subVectors(pos, p.pos).normalize())
  const thrust = local ? Number(gap > RANGE - 32) : Math.max(-0.35, Math.min(1, (gap - 110) / 130))
  const moving = !local && gap < 340
  const active = alignment > 0.94 && gap < RANGE + 12
  sim.input(p.id, {
    rot: { x, y, z, w }, forward: alignment > 0.46 ? thrust : 0, boost: gap > 380 && alignment > 0.9,
    strafe: moving ? 0.78 * Math.sin(s.time * 1.25) : 0, lift: moving ? 0.43 * Math.cos(s.time * 1.45) : 0,
    fire: !active || tag === -1 ? 0 : tag >= 0 ? 1 : 2,
  })
}

// Pilot order follows the seats in the roster. Each side has a lead and
// optionally a wing. Loadouts use matching base ratings on opposite teams.
export function play(seed: number, policies: Policy[][], classes: number[], full: boolean) {
  const sim = new Simulation(seed)
  const { state } = sim
  const ledger = new Ledger(state)
  const seats = new Map<number, Controller>()
  for (const [team, wing] of policies.entries()) {
    for (const [index, policy] of wing.entries()) {
      const ship = 4 * team + (index === 0 ? classes[team] : 0)
      const id = sim.join({ name: 'Pilot ' + seats.size, ship })
      assert.equal(id, team * TEAM_SIZE + index)
      const pilot = state.pilots[id]
      const sector = policy === 'sector' ? fixedSector(state, pilot) : undefined
      seats.set(id, { pilot, policy, sector, lock: -1, family: -1, threats: new Map() })
    }
  }

  const limit = full ? MATCH_TIME * hz + 1 : 240 * hz
  for (let tick = 0; tick < limit && state.left; tick++) {
    if (tick % (hz / 2) === 0) for (const seat of seats.values()) command(sim, seat)
    const events = sim.step(1 / hz)
    ledger.record(events)
    for (const e of events) {
      if (e.kind === 'mine') {
        const seat = seats.get(e.actor)
        if (seat && isBig(state.rocks[e.target])) seat.family = e.target
        if (seat?.sector) {
          const farm = seat.sector
          const rock = state.rocks[e.target]
          const root = state.rocks[rock.parent ?? rock.id]
          if (distanceSq(root.pos, state.rocks[farm.anchor].pos) > ZONE_RADIUS ** 2) farm.outside++
          if (rock.id === farm.anchor) {
            farm.anchorBreaks++
            if (e.rare) farm.anchorBlue++
          }
        }
      } else if (e.kind === 'hit') {
        const victim = seats.get(-e.target - 2)
        if (!victim || victim.pilot.safe) continue
        victim.threats.set(e.actor, state.time)
        const lead = victim.pilot.team * TEAM_SIZE
        const wing = seats.get(lead + 1)
        if (victim.pilot.id === lead && wing && protectsAlly(wing.policy)) wing.threats.set(e.actor, state.time)
      }
    }
  }
  if (full) assert.equal(state.left, 0)
  else assert.equal(Math.round(state.time * hz), limit, 'A sampled match ended before the comparison window')
  return { ...ledger.capture(), sector: [...seats.values()].find(c => c.sector)?.sector }
}
