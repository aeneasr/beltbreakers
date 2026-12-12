import { BELT_RADIUS, isBig } from '../fleet'
import type { Asteroid, MatchState } from '../types'
import { resolveAim } from './aim'

// All children have permanent IDs. A dormant slot has no return timer of
// its own. Only the next break of its parent can put it back in play.
export const CHIP_INACTIVE = 30
export const SPLIT_COOLDOWN = 20
const RETURN_GAP = 4
const TRAVEL = 1.2

/** Seconds of visible warning on the chip and its HUD marker. */
export const CHIP_WARNING = 4

/** Match time before an unclaimed chip expires. A held cut can continue at
 * zero. Intact rocks and dormant slots have no expiry. Practice freezes
 * the parent clock and shows no countdown. */
export function chipSecondsLeft(rocks: readonly Asteroid[], chip: Asteroid) {
  if (chip.parent === undefined || chip.respawn) return Infinity
  return Math.max(0, rocks[chip.parent].respawn - RETURN_GAP)
}

function pieces(parent: Asteroid) {
  return parent.radius >= 32 ? 3 : 2
}

export function reserveChips(rocks: Asteroid[], random: () => number) {
  const roots = rocks.length
  for (let i = 0; i < roots; i++) {
    const parent = rocks[i]
    if (!isBig(parent)) continue
    for (let j = 0; j < pieces(parent); j++) {
      const radius = parent.radius * (0.26 + random() * 0.06)
      rocks.push({
        id: rocks.length, pos: { ...parent.pos }, parent: parent.id, rare: parent.rare,
        radius, hp: 0, maxHp: Math.round(32 + radius * 2), respawn: CHIP_INACTIVE,
      })
    }
  }
}

// Siblings occupy consecutive IDs, so their angles differ by 180 or 120
// degrees. Keep the two opening seams nearly broadside to both pilots.
function place(chip: Asteroid, parent: Asteroid, elapsed: number) {
  const opening = parent.id < 2
  const tilt = opening ? 0.18 : parent.id * 2.4
  const yaw = opening ? 0.12 : 1.12 * Math.sin(parent.id * 7.3)
  const angle = tilt + chip.id % pieces(parent) * 2 * Math.PI / pieces(parent)
  const t = Math.max(0, Math.min(1, elapsed / TRAVEL))
  const { x, y, z } = parent.pos
  // The field reserves a 13 m gap. Expanding by at most 6 m per family
  // leaves room between neighboring splits, even at the edge of the belt.
  const reach = Math.min(parent.radius + 6, BELT_RADIUS - Math.hypot(x, y, z))
  // A cutter can also bend toward a more distant target between the
  // pieces. Keep the two opening seams clear of that corrected ray.
  const start = parent.radius * (opening ? 0.58 : 0.53)
  const end = Math.min(parent.radius * 0.92, reach - chip.radius)
  const distance = start + (end - start) * t * (2 - t)
  const across = Math.cos(angle) * distance
  chip.pos.x = x + across * Math.cos(yaw)
  chip.pos.y = y + distance * Math.sin(angle)
  chip.pos.z = z + across * Math.sin(yaw)
}

// Host and guest reconstruct a trajectory from the same parent timer.
// The guest can advance by the age of its snapshot without changing HP.
export function positionChips(rocks: Asteroid[], age = 0) {
  for (const chip of rocks) {
    if (chip.parent === undefined || chip.respawn) continue
    const parent = rocks[chip.parent]
    place(chip, parent, SPLIT_COOLDOWN - parent.respawn + age)
  }
}

export function fracture(state: MatchState, rock: Asteroid, contributors: Set<number>[], random: () => number) {
  if (rock.parent !== undefined) {
    rock.respawn = CHIP_INACTIVE
    return
  }
  if (!isBig(rock)) {
    rock.respawn = 13 + random() * 9
    return
  }
  rock.respawn = SPLIT_COOLDOWN
  for (const chip of state.rocks) {
    if (chip.parent !== rock.id) continue
    contributors[chip.id].clear()
    chip.rare = rock.rare
    chip.hp = chip.maxHp
    chip.respawn = 0
    place(chip, rock, 0)
  }
}

export function updateChips(state: MatchState, contributors: Set<number>[]) {
  positionChips(state.rocks)
  for (const chip of state.rocks) {
    if (chip.parent === undefined || chipSecondsLeft(state.rocks, chip) > 0) continue
    const parent = state.rocks[chip.parent]
    // Let an active pilot finish the cut, including on the expiry tick.
    if (parent.respawn && state.pilots.some(p =>
      !p.respawn && p.fire === 1 && resolveAim(state, p).target === chip.id)) {
      parent.respawn = RETURN_GAP
      continue
    }
    contributors[chip.id].clear()
    chip.hp = 0
    chip.respawn = CHIP_INACTIVE
  }
}
