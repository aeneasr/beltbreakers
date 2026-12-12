import { BELT_RADIUS, RANGE, TEAM_SIZE } from '../fleet'
import type { Asteroid, MatchState, Pilot, Vec3 } from '../types'
import type { OreRotation } from './ore'
import { reserveChips } from './split'

export const ZONE_RADIUS = 180
export const ZONE_LEG = 35
export const ZONE_TRANSIT = 10
// A family is either its root or up to three live pieces, never both.
export const ROOT_ROCKS = 144
export const MAX_ACTIVE_ROCKS = ROOT_ROCKS * 3
// Horizontal and vertical offsets per meter of depth along the -Z axis.
export const SUN_SLOPE = { x: 0.65, y: 0.44 } as const

export function distanceSq(a: Vec3, b: Vec3) {
  const x = a.x - b.x
  const y = a.y - b.y
  const z = a.z - b.z
  return x * x + y * y + z * z
}

export function isHot(rock: Asteroid, state: MatchState) {
  return distanceSq(rock.pos, state.hotZone.pos) <= state.hotZone.radius ** 2
}

export function miningDistance(pilot: Pilot, state: MatchState) {
  let nearest = Infinity
  for (const rock of state.rocks) {
    if (rock.respawn) continue
    const gap = Math.sqrt(distanceSq(pilot.pos, rock.pos)) - rock.radius - RANGE
    if (gap <= 0) return 0
    nearest = Math.min(nearest, gap)
  }
  return nearest
}

export function seededRandom(seed: number) {
  let n = seed >>> 0
  return () => {
    n = (n + 0x6d2b79f5) | 0
    let m = Math.imul(n ^ (n >>> 15), 1 | n)
    m ^= m + Math.imul(m ^ (m >>> 7), 61 | m)
    return ((m ^ (m >>> 14)) >>> 0) / 4294967296
  }
}

// Each side has a point ship and several loose wings. Reserve a flight lane
// through the near side of the central cluster for the opening approach.
const formation = [
  [-40, 18, 224], [-7, 27, 194], [-77, 11, 176], [-94, 39, 253],
  [87, -4, 201], [62, 18, 245], [131, -23, 229], [109, -43, 290],
  [-213, -30, 94], [-258, 3, 106], [-251, -59, 133], [-192, -23, 160],
  [212, 65, 98], [263, 49, 80], [229, 17, 114], [288, 70, 165],
  [-204, 39, 275], [-153, 85, 328], [224, -45, 296], [162, 34, 367],
]

export function openingPosition(id: number): Vec3 {
  const [x, y, z] = formation[id % TEAM_SIZE]
  return id < TEAM_SIZE ? { x, y, z } : { x: -x, y, z: -z }
}

export function returnPosition(id: number): Vec3 {
  // Keep the entire side outside cutter range, including for the fastest ship.
  const slot = id % TEAM_SIZE
  const side = id < TEAM_SIZE ? 1 : -1
  return { x: side * (slot % 5 - 2) * 47, y: (Math.floor(slot / 5) - 1.5) * 34, z: side * 1680 }
}

// Keep the low sun and the central dogfight visible past either point ship.
// The rear camera sits about 18 m behind and 6 m above the pilot.
function obscuresLaunch(p: Vec3, radius: number) {
  for (const side of [1, -1]) {
    const depth = 242 - side * p.z
    const x = side * p.x + 40
    const y = p.y - 24
    if (depth <= 0 || Math.abs(x) > depth * 1.1 + radius || Math.abs(y) > depth * 0.63 + radius) continue
    if (Math.hypot(x - SUN_SLOPE.x * depth, y - SUN_SLOPE.y * depth) < depth * 0.11 + radius * 1.15) return true
    if (radius > depth * 0.137) return true
    if (depth < 280 && Math.hypot(x, y) < 0.18 * depth + radius) return true
  }
  return false
}

export function rockHealth(radius: number) {
  return Math.round(54 + radius * 3.5)
}

export function createField(seed: number, rotation?: OreRotation) {
  const random = seededRandom(seed)
  const ore = seededRandom(seed ^ 0xc13fa9a9)
  const offset = (extent: number) => extent * (random() * 2 - 1)
  const starts = Array.from({ length: TEAM_SIZE * 2 }, (_, id) => openingPosition(id))
  const clusters: Vec3[] = [{ x: 0, y: 0, z: 0 }]
  // Vary the thickness, tilt and clearance of each arm of the belt. The
  // approach clusters stay near their lanes so both flights back are fair.
  for (let i = 0; i < 8; i++) {
    const gate = i % 4 === 0
    const a = i * Math.PI / 4 + offset(gate ? 0.1 : 0.22)
    const y = offset(gate ? 45 : 109)
    const reach = Math.sqrt((BELT_RADIUS - ZONE_RADIUS - 1) ** 2 - y * y)
    const r = Math.min(reach, gate ? 434 + offset(22) : 380 + offset(92))
    clusters.push({ x: Math.sin(a) * r, y, z: Math.cos(a) * r })
  }

  const rocks: Asteroid[] = []
  function add(pos: Vec3, radius: number, rare = false, cluster = 0) {
    const hp = rockHealth(radius)
    const root = { id: rocks.length, pos, radius, hp, maxHp: hp, respawn: 0, rare }
    rocks.push(root)
    rotation?.register(root, cluster)
  }
  add({ x: -40, y: 18, z: 96 }, 23)
  add({ x: 40, y: 18, z: -96 }, 23)
  add({ x: 0, y: 0, z: 555 }, 28, false, 1)
  add({ x: 0, y: 0, z: -555 }, 28, false, 5)

  // Both leads have a clear blue seam off the left wing. Vary the angle
  // and cut time by seed but give both teams the same opening choice.
  const blue = { x: 100 + ore() * 20, y: 42 + ore() * 12, z: ore() * 18 }
  const radius = 14 + ore() * 6
  add({ ...blue, x: -blue.x }, radius, true)
  add({ ...blue, z: -blue.z }, radius, true)
  const lanes = [starts[0], starts[TEAM_SIZE]].map((start, side) => {
    const end = rocks[4 + side].pos
    const dx = end.x - start.x, dy = end.y - start.y, dz = end.z - start.z
    const lengthSq = distanceSq(start, end)
    return (p: Vec3, radius: number) => {
      const x = p.x - start.x, y = p.y - start.y, z = p.z - start.z
      const along = (x * dx + y * dy + z * dz) / lengthSq
      return along > 0 && along < 1 &&
        (x - dx * along) ** 2 + (y - dy * along) ** 2 + (z - dz * along) ** 2 < (radius + 7) ** 2
    }
  })

  // Each outer cluster has one rare root. Four alternating sectors have
  // a second one. Choose from all sizes after placement, not by radius.
  const richParity = Math.floor(ore() * 2)
  for (const [index, center] of clusters.entries()) {
    // Keep a gap over the center and put the larger concentrations on
    // the diagonal flanks. The six seams above count toward their clusters.
    const count = index === 0 ? 8 : index % 2 === 0 ? 17 : index === 1 || index === 5 ? 15 : 16
    const first = rocks.length
    const heading = offset(Math.PI)
    const slope = offset(0.55)
    const narrow = 72 + random() * 72
    const c = Math.cos(heading)
    const s = Math.sin(heading)
    for (let i = 0; i < count; i++) {
      // Anchors first. Place smaller debris in the gaps. A finite widening
      // search keeps the seeded map generator bounded even for dense clusters.
      const size = index === 0
        ? 9 + random() ** 1.5 * 13
        : i === 0 ? 35 + random() * 7 : 9 + random() ** 1.8 * 25
      for (let tries = 0; tries < 200; tries++) {
        const radius = tries < 80 ? size : 10
        const u = offset(140 + tries * 0.4)
        const v = offset(narrow + tries * 0.4)
        const p = {
          x: center.x + u * c - v * s,
          y: center.y + offset(86) + slope * u,
          z: center.z + v * c + u * s,
        }
        if (Math.hypot(p.x, p.y, p.z) + radius > BELT_RADIUS) continue
        if (obscuresLaunch(p, radius)) continue
        if (lanes.some(blocks => blocks(p, radius))) continue
        if (starts.some(start => distanceSq(p, start) < (radius + 22) ** 2)) continue
        if (rocks.some(rock => distanceSq(p, rock.pos) < (radius + rock.radius + 13) ** 2)) continue
        add(p, radius, false, index)
        break
      }
    }
    const placed = rocks.length - first
    if (index && placed) {
      const rare = Math.floor(ore() * placed)
      rocks[first + rare].rare = true
      if (index % 2 === richParity && placed > 1) {
        const other = (rare + 1 + Math.floor(ore() * (placed - 1))) % placed
        rocks[first + other].rare = true
      }
    }
  }
  reserveChips(rocks, random)
  return { clusters, rocks }
}

// Start in the contested center. Visit paired outer sectors in alternation
// with the crossing lanes. The destination keeps changing while the rocks
// regenerate, so camping a single part of the map is a poor long-term plan.
const route = [0, 2, 4, 0, 6, 8, 0, 1, 3, 5, 7]

// Fixed 60 Hz steps can accumulate to a few nanoseconds short of arrival.
export function zoneLeg(time: number) {
  return Math.floor((time + 1e-8) / ZONE_LEG)
}

export function updateZone(state: MatchState) {
  const leg = zoneLeg(state.time)
  const untilArrival = (leg + 1) * ZONE_LEG - state.time
  const t = Math.max(0, 1 - untilArrival / ZONE_TRANSIT)
  const blend = t * t * (3 - 2 * t)
  // Both flanks see an early opportunity. The seed decides which leads.
  const cluster = (legNumber: number) => {
    const index = route[legNumber % route.length]
    return state.clusters[index && state.seed % 2 ? (index + 3) % 8 + 1 : index]
  }
  const start = cluster(leg)
  const end = cluster(leg + 1)
  const pos = state.hotZone.pos
  pos.x = start.x + (end.x - start.x) * blend
  pos.y = start.y + (end.y - start.y) * blend
  pos.z = start.z + (end.z - start.z) * blend
  return leg
}
