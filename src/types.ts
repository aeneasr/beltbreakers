/** World units are meters. Local forward is -Z, starboard +X and up +Y. */
export interface Vec3 { x: number; y: number; z: number }
export interface Quat extends Vec3 { w: number }
export type Team = 0 | 1
export type Fire = 0 | 1 | 2
export type Mode = 'solo' | 'host' | 'join'

export interface Upgrades {
  hull: number
  engine: number
  cutter: number
  pulse: number
}

export interface Profile {
  name: string
  ship: number
  upgrades?: Upgrades
}

export interface FlightInput {
  /** Desired orientation. The simulation enforces each ship's turn limit. */
  rot: Quat
  forward: number
  strafe: number
  lift: number
  boost: boolean
  fire: Fire
}

export interface Pilot extends Profile {
  id: number
  team: Team
  bot: boolean
  pos: Vec3
  vel: Vec3
  rot: Quat
  /** Cosmetic roll, in radians. */
  bank: number
  hull: number
  shield: number
  /** Boost reserve, from 0 to 1. */
  energy: number
  boost: boolean
  /** Seconds until return to play. Zero means alive. */
  respawn: number
  safe: number
  mined: number
  /** Fractures inside the moving hot zone. Included in mined. */
  hotMined: number
  /** Final cuts on this life. A new seat or a ship loss resets this count. */
  lifeMined: number
  kills: number
  deaths: number
  /** Dollars earned by the current occupant, including any final win bonus. */
  earned: number
  fire: Fire
  end: Vec3
  /** Rock index, -1 for no target or -(pilot index + 2). */
  target: number
}

export interface Asteroid {
  id: number
  /** A blue asteroid. Its value multiplier is independent of size and location. */
  rare?: boolean
  /** Only a mineable fragment has a parent. Rock zero is a valid parent. */
  parent?: number
  pos: Vec3
  radius: number
  hp: number
  maxHp: number
  respawn: number
}

export interface MatchState {
  seed: number
  time: number
  left: number
  /** Round earnings by team in dollars. Personal win bonuses are separate. */
  teamCash: [number, number]
  /** Number of rocks broken by each team, including fragments. */
  fractures: [number, number]
  hotZone: {
    pos: Vec3
    radius: number
    /** Extra dollars earned since the zone last arrived, in team order. */
    bonus: [number, number]
  }
  clusters: Vec3[]
  pilots: Pilot[]
  rocks: Asteroid[]
}

export interface GameEvent {
  kind: 'mine' | 'kill' | 'hit' | 'pulse' | 'spawn' | 'collision' | 'shield'
  actor: number
  /** Dollars awarded to the actor for a fracture or a kill. */
  cash?: number
  /** Whether the asteroid was in the hot zone when it broke. */
  hot?: boolean
  /** Blue ore at fracture. A later rock in this slot may have different ore. */
  rare?: boolean
  /** Uses the same addressing as Pilot.target. */
  target: number
  pos: Vec3
  radius: number
  time: number
}

export interface Settings {
  volume: number
  music: number
  soundtrack?: import('./audio/tracks').Track
  sensitivity: number
  invertY: boolean
  reducedMotion: boolean
  quality: 'low' | 'high' | 'auto'
  cockpit: boolean
}

/** Local practice only. Targets use the same numbering as Pilot.target. */
export interface TutorialProgress {
  stage: 'mine' | 'chip' | 'duel' | 'return' | 'hot' | 'done'
  lastCash: number
  target: number
  /** Distance in metres to the target surface. */
  distance: number
  elapsed: number
}

/** Read-only view for render, HUD and audio. Events belong to this frame only. */
export interface GameFrame {
  state: MatchState
  localId: number
  events: GameEvent[]
  dt: number
  settings: Settings
  paused: boolean
  tutorial?: TutorialProgress
}
