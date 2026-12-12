import { FLEET, isBig, mineReward, sanitizeCallsign, sanitizeUpgrades, TEAM_SIZE } from '../fleet'
import { MAX_ACTIVE_ROCKS, ROOT_ROCKS } from '../sim/field'
import { CHIP_INACTIVE, positionChips } from '../sim/split'
import type { Fire, FlightInput, GameEvent, MatchState, Pilot, Profile, Quat, Upgrades, Vec3 } from '../types'

// Negotiate before taking a slot. Version 6 updates equipment and ore in flight.
export const VERSION = 6
export const SLOTS = 2 * TEAM_SIZE
const events: GameEvent['kind'][] = ['mine', 'kill', 'hit', 'pulse', 'spawn', 'collision', 'shield']

export function readProfile(profile: Profile): Profile {
  if (typeof profile?.name !== 'string' || !Number.isInteger(profile.ship) || !FLEET[profile.ship]) {
    throw new Error('Invalid pilot profile.')
  }
  return { ship: profile.ship, name: sanitizeCallsign(profile.name), upgrades: sanitizeUpgrades(profile.upgrades) }
}

export function rosterEntry({ name, ship, upgrades, bot }: Pilot) {
  return { name, ship, upgrades, bot }
}

export function worldPacket(state: MatchState, localId: number, waiting = false) {
  return JSON.stringify({
    type: 'world', localId, waiting, seed: state.seed, clusters: state.clusters,
    rocks: state.rocks.map(({ pos, radius, maxHp, rare, parent }) => parent === undefined
      ? { pos, radius, maxHp, rare } : { parent, radius, maxHp }),
    roster: state.pilots.map(rosterEntry),
  })
}

function validPoint(v: Vec3) {
  return Math.abs(v?.x) < 4096 && Math.abs(v.y) < 4096 && Math.abs(v.z) < 4096
    && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)
}

export function slotInfo(entry: ReturnType<typeof rosterEntry>, id: number) {
  const profile = readProfile(entry)
  if (FLEET[profile.ship].team !== Number(id >= TEAM_SIZE) || typeof entry.bot !== 'boolean') {
    throw new Error('Invalid team assignment.')
  }
  return { ...profile, bot: entry.bot }
}

/** Static world data and pilot names arrive reliably once per round and on roster changes. */
export function readWorld(msg: {
  seed: number, localId: number, waiting: boolean, clusters: Vec3[],
  rocks: MatchState['rocks'], roster: ReturnType<typeof rosterEntry>[]
}): MatchState {
  if (!Number.isSafeInteger(msg.seed) || !Number.isInteger(msg.localId) || msg.localId < 0 || msg.localId >= SLOTS
    || typeof msg.waiting !== 'boolean'
    // The hot zone visits the center and all eight outer clusters.
    || !Array.isArray(msg.clusters) || msg.clusters.length !== 9 || !msg.clusters.every(validPoint)
    || !Array.isArray(msg.rocks) || !msg.rocks.length || msg.rocks.length > ROOT_ROCKS + MAX_ACTIVE_ROCKS
    || !Array.isArray(msg.roster) || msg.roster.length !== SLOTS || msg.roster[msg.localId]?.bot) {
    throw new Error('Invalid match layout.')
  }
  const zero = () => ({ x: 0, y: 0, z: 0 })
  const chips = new Uint8Array(msg.rocks.length)
  let roots = 0
  return {
    seed: msg.seed, clusters: msg.clusters, time: -1, left: 0, teamCash: [0, 0], fractures: [0, 0],
    hotZone: { pos: zero(), radius: 0, bonus: [0, 0] },
    rocks: msg.rocks.map(({ pos, radius, maxHp, parent, rare }, id) => {
      if (!Number.isFinite(radius) || !(radius > 0 && radius < 4096)
        || !Number.isFinite(maxHp) || !(maxHp > 0 && maxHp < 1e6)) throw new Error('Invalid asteroid.')
      if (parent !== undefined) {
        if (!Number.isInteger(parent) || parent < 0 || parent >= id || !isBig(msg.rocks[parent])) {
          throw new Error('Invalid asteroid parent.')
        }
        if (++chips[parent] > MAX_ACTIVE_ROCKS / ROOT_ROCKS) throw new Error('Too many asteroid fragments.')
        const source = msg.rocks[parent]
        return { id, parent, pos: { ...source.pos }, radius, rare: source.rare, maxHp, hp: 0, respawn: CHIP_INACTIVE }
      }
      if (++roots > ROOT_ROCKS) throw new Error('Too many asteroids.')
      if (!validPoint(pos) || (rare !== undefined && typeof rare !== 'boolean')) throw new Error('Invalid asteroid.')
      return { id, pos, radius, rare, maxHp, hp: maxHp, respawn: 0 }
    }),
    pilots: msg.roster.map((entry, id) => ({
      ...slotInfo(entry, id), id, team: id < TEAM_SIZE ? 0 : 1,
      pos: zero(), vel: zero(), rot: { ...zero(), w: 1 }, end: zero(),
      bank: 0, hull: 0, shield: 0, energy: 0, boost: false, respawn: 0, safe: 0, mined: 0, kills: 0,
      hotMined: 0, lifeMined: 0, deaths: 0, earned: 0, fire: 0, target: -1,
    })),
  }
}

function putVec(v: DataView, at: number, p: Vec3, scale = 8) {
  v.setInt16(at, Math.round(p.x * scale))
  v.setInt16(at + 2, Math.round(p.y * scale))
  v.setInt16(at + 4, Math.round(p.z * scale))
}

function getVec(v: DataView, at: number, p: Vec3, scale = 8) {
  p.x = v.getInt16(at) / scale
  p.y = v.getInt16(at + 2) / scale
  p.z = v.getInt16(at + 4) / scale
}

function putRot(v: DataView, at: number, rot: Quat) {
  putVec(v, at, rot, 32767)
  v.setInt16(at + 6, Math.round(rot.w * 32767))
}

function getRot(v: DataView, at: number, rot: Quat) {
  getVec(v, at, rot, 32767)
  rot.w = v.getInt16(at + 6) / 32767
  const length = Math.hypot(rot.x, rot.y, rot.z, rot.w)
  if (length < 0.99 || length > 1.01) throw new Error('Invalid orientation.')
  rot.x /= length
  rot.y /= length
  rot.z /= length
  rot.w /= length
}

function flags(input: FlightInput | Pilot) {
  return input.fire | (input.boost ? 4 : 0)
}

function fire(bits: number): Fire {
  if (bits > 6 || (bits & 3) === 3) throw new Error('Invalid controls.')
  return (bits & 3) as Fire
}

export function inputPacket(input: FlightInput, seed: number, seq: number) {
  const data = new ArrayBuffer(18)
  const v = new DataView(data)
  v.setUint32(0, seed)
  v.setUint16(4, seq)
  putRot(v, 6, input.rot)
  v.setInt8(14, Math.round(input.forward * 127))
  v.setInt8(15, Math.round(input.strafe * 127))
  v.setInt8(16, Math.round(input.lift * 127))
  v.setUint8(17, flags(input))
  return data
}

export function readInput(data: ArrayBuffer, seed: number, last: number) {
  if (data.byteLength !== 18) throw new Error('Invalid input size.')
  const v = new DataView(data)
  const seq = v.getUint16(4)
  // Half-range comparison also works when the 16-bit counter wraps around.
  if (v.getUint32(0) !== (seed >>> 0) || !seq || (last && ((seq - last - 1) & 65535) >= 32767)) return
  const rot = { x: 0, y: 0, z: 0, w: 1 }
  getRot(v, 6, rot)
  const axis = (at: number) => Math.max(-1, v.getInt8(at) / 127)
  const bits = v.getUint8(17)
  const input: FlightInput = {
    rot, forward: axis(14), strafe: axis(15), lift: axis(16), boost: !!(bits & 4), fire: fire(bits),
  }
  return { seq, input }
}

export const SNAPSHOT = 1
export const EVENTS = 2
const HEADER = 41
const PILOT = 56
const ORE = HEADER + PILOT * SLOTS
const ROCKS = ORE + Math.ceil(ROOT_ROCKS / 8)

// Each of the four upgrade levels is in the range 0–3.
function levels(u?: Upgrades) {
  return u ? u.hull | (u.engine << 2) | (u.cutter << 4) | (u.pulse << 6) : 0
}

// Every update stands alone. Signed positions cover ±4096 m, velocities ±512 m/s.
export function snapshot(state: MatchState, acks: Uint16Array) {
  // One bit per rock. The default is an intact original or an inactive chip.
  // Only exceptions need a health value or a timer. No prior packet is needed.
  const mask = new Uint8Array(Math.ceil(state.rocks.length / 8))
  let count = 0
  for (const rock of state.rocks) {
    if (rock.parent === undefined ? rock.respawn || rock.hp < rock.maxHp : !rock.respawn) {
      mask[rock.id >> 3] |= 1 << (rock.id & 7)
      count++
    }
  }
  const data = new ArrayBuffer(ROCKS + mask.length + 2 * count)
  const v = new DataView(data)
  v.setUint8(0, SNAPSHOT)
  v.setUint32(1, state.seed)
  v.setFloat32(5, state.time)
  v.setFloat32(9, state.left)
  v.setUint32(13, state.teamCash[0])
  v.setUint32(17, state.teamCash[1])
  putVec(v, 21, state.hotZone.pos)
  v.setUint16(27, Math.round(state.hotZone.radius * 8))
  v.setUint16(29, state.fractures[0])
  v.setUint16(31, state.fractures[1])
  v.setUint32(33, state.hotZone.bonus[0])
  v.setUint32(37, state.hotZone.bonus[1])
  let at = HEADER
  for (const p of state.pilots) {
    putVec(v, at, p.pos)
    putVec(v, at + 6, p.vel, 64)
    putRot(v, at + 12, p.rot)
    putVec(v, at + 20, p.end)
    v.setInt8(at + 26, Math.round(p.bank * 120))
    v.setUint8(at + 27, Math.round(p.energy * 255))
    v.setUint16(at + 28, Math.round(p.shield * 100))
    v.setUint16(at + 30, Math.round(p.hull * 100))
    v.setUint16(at + 32, Math.ceil(p.respawn * 1000))
    v.setUint16(at + 34, Math.ceil(p.safe * 1000))
    v.setUint16(at + 36, p.mined)
    v.setUint16(at + 38, p.kills)
    v.setUint16(at + 40, p.deaths)
    v.setUint32(at + 42, p.earned)
    v.setInt16(at + 46, p.target)
    // Loadout and flight data must advance together on a relaunch, even
    // when the first packet of the new life is lost.
    v.setUint8(at + 48, flags(p) | (p.ship << 3))
    v.setUint16(at + 49, acks[p.id])
    v.setUint16(at + 51, p.hotMined)
    v.setUint16(at + 53, p.lifeMined)
    v.setUint8(at + 55, levels(p.upgrades))
    at += PILOT
  }
  // A single rarity bit per original covers the entire family, including
  // dormant chips. Index by original count, independent of chip placement.
  const ore = new Uint8Array(data, ORE, ROCKS - ORE)
  let root = 0
  at = ROCKS
  new Uint8Array(data, at, mask.length).set(mask)
  at += mask.length
  for (const rock of state.rocks) {
    if (rock.parent === undefined) {
      if (rock.rare) ore[root >> 3] |= 1 << (root & 7)
      root++
    }
    if (!(mask[rock.id >> 3] & (1 << (rock.id & 7)))) continue
    // Depleted rocks are off the board. A negative value carries the return timer.
    v.setInt16(at, rock.respawn > 0 ? -Math.ceil(rock.respawn * 1000) : Math.round(rock.hp / rock.maxHp * 32767))
    at += 2
  }
  return data
}

export function readSnapshot(data: ArrayBuffer, state: MatchState, localId: number) {
  const v = new DataView(data)
  if (v.getUint8(0) !== SNAPSHOT || v.getUint32(1) !== (state.seed >>> 0)) return
  const time = v.getFloat32(5)
  if (time <= state.time) return
  const left = v.getFloat32(9)
  const maskSize = Math.ceil(state.rocks.length / 8)
  if (!Number.isFinite(time) || !Number.isFinite(left) || left < 0
    || data.byteLength < ROCKS + maskSize) throw new Error('Invalid snapshot.')
  state.time = time
  state.left = left
  state.teamCash[0] = v.getUint32(13)
  state.teamCash[1] = v.getUint32(17)
  getVec(v, 21, state.hotZone.pos)
  state.hotZone.radius = v.getUint16(27) / 8
  state.fractures[0] = v.getUint16(29)
  state.fractures[1] = v.getUint16(31)
  state.hotZone.bonus[0] = v.getUint32(33)
  state.hotZone.bonus[1] = v.getUint32(37)
  let at = HEADER
  for (const p of state.pilots) {
    getVec(v, at, p.pos)
    getVec(v, at + 6, p.vel, 64)
    getRot(v, at + 12, p.rot)
    getVec(v, at + 20, p.end)
    p.bank = v.getInt8(at + 26) / 120
    p.energy = v.getUint8(at + 27) / 255
    p.shield = v.getUint16(at + 28) / 100
    p.hull = v.getUint16(at + 30) / 100
    p.respawn = v.getUint16(at + 32) / 1000
    p.safe = v.getUint16(at + 34) / 1000
    p.mined = v.getUint16(at + 36)
    p.kills = v.getUint16(at + 38)
    p.deaths = v.getUint16(at + 40)
    p.earned = v.getUint32(at + 42)
    p.target = v.getInt16(at + 46)
    if (p.target < -SLOTS - 1 || p.target >= state.rocks.length) throw new Error('Invalid target.')
    const bits = v.getUint8(at + 48)
    const ship = bits >> 3
    if (FLEET[ship]?.team !== p.team) throw new Error('Invalid ship assignment.')
    p.ship = ship
    p.fire = fire(bits & 7)
    p.boost = !!(bits & 4)
    p.hotMined = v.getUint16(at + 51)
    p.lifeMined = v.getUint16(at + 53)
    const u = v.getUint8(at + 55)
    if (u !== levels(p.upgrades)) {
      p.upgrades = { hull: u & 3, engine: (u >> 2) & 3, cutter: (u >> 4) & 3, pulse: u >> 6 }
    }
    at += PILOT
  }
  const ore = new Uint8Array(data, ORE, ROCKS - ORE)
  let root = 0
  at = ROCKS
  const mask = new Uint8Array(data, at, maskSize)
  at += maskSize
  for (const rock of state.rocks) {
    if (rock.parent === undefined) {
      rock.rare = !!(ore[root >> 3] & (1 << (root & 7)))
      root++
    } else rock.rare = state.rocks[rock.parent].rare
    if (!(mask[rock.id >> 3] & (1 << (rock.id & 7)))) {
      rock.hp = rock.parent === undefined ? rock.maxHp : 0
      rock.respawn = rock.parent === undefined ? 0 : CHIP_INACTIVE
      continue
    }
    const value = v.getInt16(at)
    // The parent precedes its children. Each family can occupy only its
    // root or its chip slots in the renderer, never both at once.
    if (rock.parent !== undefined && (value < 0 || !state.rocks[rock.parent].respawn)) {
      throw new Error('Invalid active fragment.')
    }
    rock.hp = Math.max(0, value) / 32767 * rock.maxHp
    rock.respawn = Math.max(0, -value) / 1000
    at += 2
  }
  if (at !== data.byteLength) throw new Error('Invalid snapshot.')
  positionChips(state.rocks)
  return v.getUint16(HEADER + localId * PILOT + 49)
}

const EVENT = 20
const MAX_PENDING_EVENTS = 2048

export function eventPacket(batch: GameEvent[], seed: number) {
  const data = new ArrayBuffer(5 + EVENT * batch.length)
  const v = new DataView(data)
  v.setUint8(0, EVENTS)
  v.setUint32(1, seed)
  let at = 5
  for (const e of batch) {
    v.setUint8(at, events.indexOf(e.kind) | (e.hot ? 16 : 0) | (e.rare ? 32 : 0))
    v.setUint8(at + 1, e.actor)
    v.setInt16(at + 2, e.target)
    putVec(v, at + 4, e.pos)
    v.setUint16(at + 10, Math.round(e.radius * 64))
    v.setFloat32(at + 12, e.time)
    v.setUint32(at + 16, e.cash ?? 0)
    at += EVENT
  }
  return data
}

export function readEvents(data: ArrayBuffer, state: MatchState, pending: GameEvent[]) {
  const v = new DataView(data)
  if (v.getUint8(0) !== EVENTS || v.getUint32(1) !== (state.seed >>> 0)) return
  if ((data.byteLength - 5) % EVENT || data.byteLength > 16384) throw new Error('Invalid event batch.')
  const batch: GameEvent[] = []
  for (let at = 5; at < data.byteLength; at += EVENT) {
    const code = v.getUint8(at)
    const kind = events[code & 15]
    const actor = v.getUint8(at + 1)
    const target = v.getInt16(at + 2)
    const time = v.getFloat32(at + 12)
    if (!kind || actor >= SLOTS || target < -SLOTS - 1 || target >= state.rocks.length || !Number.isFinite(time)) {
      throw new Error('Invalid event.')
    }
    const pos = { x: 0, y: 0, z: 0 }
    getVec(v, at + 4, pos)
    const event: GameEvent = { kind, actor, target, time, pos, radius: v.getUint16(at + 10) / 64 }
    const cash = v.getUint32(at + 16)
    if (kind === 'mine') {
      event.hot = !!(code & 16)
      // The reliable receipt can arrive on either side of an ore change.
      event.rare = !!(code & 32)
      if (target < 0 || cash !== mineReward({ ...state.rocks[target], rare: event.rare }, event.hot)) {
        throw new Error('Invalid mining event.')
      }
      event.cash = cash
    } else if (kind === 'kill') {
      if (target > -2 || (actor === -target - 2) !== (cash === 0)) throw new Error('Invalid kill event.')
      event.cash = cash
    }
    batch.push(event)
  }
  // Validate the whole packet before evicting older effects. A hidden
  // guest needs the last payout even when two cuts share the final tick.
  const excess = pending.length + batch.length - MAX_PENDING_EVENTS
  if (excess > 0) pending.splice(0, excess)
  pending.push(...batch)
}
