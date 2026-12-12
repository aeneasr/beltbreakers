import { tracks, defaultTrack } from './audio/tracks'
import type { Settings } from './types'

export const PREFERENCES_KEY = 'sunder.preferences'

interface Preferences {
  name: string
  settings: Settings
  tutorialSeen?: true
}

export function loadPreferences(): Preferences {
  let saved: Partial<Preferences> = {}
  try {
    saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? '{}') ?? {}
  } catch {
    // The game can run in a private tab with no browser storage.
  }
  const s = saved.settings
  const name = typeof saved.name === 'string' ? saved.name.trim().slice(0, 16) : ''
  const volume = (v: unknown, fallback: number) =>
    typeof v === 'number' && v >= 0 && v <= 1 ? v : fallback
  return {
    name: name || `Pilot ${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`,
    tutorialSeen: saved.tutorialSeen === true ? true : undefined,
    settings: {
      volume: volume(s?.volume, 0.85),
      soundtrack: typeof s?.soundtrack === 'string' && Object.hasOwn(tracks, s.soundtrack)
        ? s.soundtrack : defaultTrack,
      music: volume(s?.music, 0.5),
      sensitivity: s && s.sensitivity >= 0.25 && s.sensitivity <= 2.5 ? Number(s.sensitivity) : 1,
      quality: s?.quality === 'low' || s?.quality === 'high' ? s.quality : 'auto',
      reducedMotion: typeof s?.reducedMotion === 'boolean'
        ? s.reducedMotion
        : matchMedia('(prefers-reduced-motion: reduce)').matches,
      invertY: s?.invertY === true,
      cockpit: s?.cockpit === true,
    },
  }
}

export function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
  } catch {
    // The in-memory settings remain valid until the tab is closed.
  }
}
