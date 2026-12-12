import type { Asteroid, MatchState, Pilot, Profile, Team, Upgrades } from './types'

export const TEAMS = ['Helion', 'Umbra'] as const
export const MATCH_TIME = 1800
export const CASH_LIMIT = 100_000_000
export const TEAM_SIZE = 20
export const RANGE = 320
export const BELT_RADIUS = 640
export const WORLD_RADIUS = 2150
export const MAX_LEVEL = 3
// All payouts are whole dollars. Only the final cut earns multipliers.
export const ASSIST_REWARD = 25_000
export const VICTORY_REWARD = 1_000_000
export const MINE_REWARD = 100_000
export const BIG_REWARD = 200_000
export const CHIP_REWARD = 60_000
export const BIG_RADIUS = 23
export const RARE_MULTIPLIER = 3
export const HOT_MULTIPLIER = 2

type Ore = Pick<Asteroid, 'radius' | 'parent' | 'rare'>

export function isBig(rock: Ore) {
  return rock.parent === undefined && rock.radius >= BIG_RADIUS
}

export function mineReward(rock: Ore, hot: boolean) {
  const base = rock.parent !== undefined ? CHIP_REWARD : isBig(rock) ? BIG_REWARD : MINE_REWARD
  return base * (rock.rare ? RARE_MULTIPLIER : 1) * (hot ? HOT_MULTIPLIER : 1)
}

export function bounty(p: Pick<Pilot, 'lifeMined'>) {
  return 10_000 * (1 + Math.min(4, p.lifeMined))
}

export function victoryReward(state: MatchState, p: Pilot) {
  const won = state.left === 0 && state.teamCash[p.team] > state.teamCash[1 - p.team]
  return won && !p.bot && p.earned > 0 ? VICTORY_REWARD : 0
}

// Apply the same wire rules to local and remote callsigns. Remove control
// characters, direction overrides and angle brackets. Reserve room for
// the seat suffix before clipping to 16 UTF-16 units. In Unicode mode
// the second pattern only matches unpaired surrogates.
export function sanitizeCallsign(raw: string, suffix = '') {
  const clean = raw.replace(/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/g, '').trim()
  const stem = clean.slice(0, 16 - suffix.length).replace(/[\ud800-\udfff]/gu, '').trim()
  return (stem || 'Pilot') + suffix
}

const classes = [
  { role: 'Vanguard',    hull: 110, shield: 60, speed:  90, turn: 2.8, mining: 1.00, combat: 1.00, length: 12 },
  { role: 'Interceptor', hull:  80, shield: 45, speed: 120, turn: 3.6, mining: 0.80, combat: 1.22, length: 12 },
  { role: 'Miner',       hull: 105, shield: 50, speed:  82, turn: 2.4, mining: 1.38, combat: 0.74, length: 13 },
  { role: 'Heavy',       hull: 145, shield: 85, speed:  68, turn: 2.1, mining: 0.92, combat: 1.12, length: 14 },
]

// The teams use identical performance figures. A model's index also selects its role.
export const FLEET = [
  'Kestrel', 'Swift', 'Mantis', 'Bastion',
  'Wraith', 'Talon', 'Reaver', 'Onyx',
].map((name, index) => ({
  id: name.toLowerCase(), name,
  team: (index < classes.length ? 0 : 1) as Team,
  ...classes[index % classes.length],
}))

export function sanitizeUpgrades(upgrades: unknown): Upgrades {
  const raw = upgrades && typeof upgrades === 'object' ? upgrades as Partial<Upgrades> : {}
  const level = (n: unknown) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(MAX_LEVEL, Math.max(0, Math.floor(n))) : 0
  return {
    hull: level(raw.hull),
    engine: level(raw.engine),
    cutter: level(raw.cutter),
    pulse: level(raw.pulse),
  }
}

export function effectiveStats(profile: Profile) {
  const base = FLEET[profile.ship]
  if (!profile.upgrades) return base
  const { hull, engine, cutter, pulse } = sanitizeUpgrades(profile.upgrades)
  return {
    ...base,
    hull: Math.round(base.hull * (1 + hull * 0.05)),
    shield: Math.round(base.shield * (1 + hull * 0.05)),
    speed: base.speed * (1 + engine * 0.05),
    turn: base.turn * (1 + engine * 0.05),
    mining: base.mining * (1 + cutter * 0.05),
    combat: base.combat * (1 + pulse * 0.05),
  }
}
