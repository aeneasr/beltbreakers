import {
  BIG_RADIUS, CASH_LIMIT, FLEET, MAX_LEVEL, TEAM_SIZE, VICTORY_REWARD, mineReward, sanitizeUpgrades,
} from '../fleet'
import type { Profile, Upgrades } from '../types'

export const CAREER_KEY = 'beltbreakers.career.v2'
const legacyKey = 'sunder.career.v1'
export const BACKUP_MAX_BYTES = 4096

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

export function formatCash(amount: number): string {
  return dollars.format(amount)
}

/** Preserve every dollar in a race. Rounding $99.995M to $100M would show a false win. */
export function compactCash(amount: number): string {
  if (amount < 0) return '-' + compactCash(-amount)
  if (amount >= 1_000_000_000) return `$${amount / 1_000_000_000}B`
  if (amount >= 1_000_000) return `$${amount / 1_000_000}M`
  if (amount >= 1_000) return `$${amount / 1_000}K`
  return `$${amount}`
}

const prices: Record<string, number> = {
  Vanguard: 0,
  Interceptor: 1_000_000,
  Miner: 1_800_000,
  Heavy: 2_800_000,
}
const upgrades = [300_000, 700_000, 1_400_000]

// One pilot could earn the entire team balance, then break a rare, large
// hot-zone rock just below the target. The win bonus follows the race.
const maxEarnings = CASH_LIMIT - 1 + mineReward({ radius: BIG_RADIUS, rare: true }, true) + VICTORY_REWARD

export function shipPrice(ship: number): number {
  return prices[FLEET[ship]?.role] ?? 0
}

export function upgradePrice(currentLevel: number): number {
  return upgrades[currentLevel] ?? 0
}

interface Save {
  /** Whole dollars in version 2. Version 1 stored one credit per $1,000. */
  credits: number
  equipped: number
  /** One slot per hull. A null slot is a ship the player has not bought. */
  ships: (Upgrades | null)[]
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

function browserStore(): Store | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function readSave(data?: Partial<Save> | null): Save {
  const { credits = 0, equipped = 0, ships = [] } = data ?? {}
  const hangar = FLEET.map((_, i) => {
    const levels = Array.isArray(ships) ? ships[i] : null
    const owned = levels && typeof levels === 'object' && !Array.isArray(levels)
    return owned || shipPrice(i) === 0 ? sanitizeUpgrades(levels) : null
  })
  return {
    credits: Number.isSafeInteger(credits) && credits >= 0 ? credits : 0,
    equipped: Number.isInteger(equipped) && hangar[equipped] ? equipped : 0,
    ships: hangar,
  }
}

function convertLegacy(save: Save): Save {
  return { ...save, credits: Math.min(Number.MAX_SAFE_INTEGER, save.credits * 1_000) }
}

function summary(save: Save) {
  let ships = 0
  let upgrades = 0
  for (const levels of save.ships) {
    if (!levels) continue
    ships++
    for (const level of Object.values(levels)) upgrades += level
  }
  return { credits: save.credits, equipped: save.equipped, ships, upgrades }
}

export interface BackupPreview {
  current: ReturnType<typeof summary>
  incoming: ReturnType<typeof summary>
  identical: boolean
  restore(signal?: AbortSignal): Promise<boolean>
}

function backupText(save: Save, version: 1 | 2 = 2): string {
  const file = { format: version === 1 ? 'sunder.career' : 'beltbreakers.career', version, save }
  // FNV-1a detects accidental changes. Local files carry no proof of ownership.
  let hash = 0x811c9dc5
  for (const c of JSON.stringify(file)) hash = Math.imul(hash ^ c.charCodeAt(0), 0x01000193)
  return JSON.stringify({ ...file, checksum: (hash >>> 0).toString(16).padStart(8, '0') })
}

function parseBackup(text: string): Save {
  if (typeof text !== 'string' || text.length > BACKUP_MAX_BYTES ||
      new TextEncoder().encode(text).length > BACKUP_MAX_BYTES) {
    throw new Error('Choose a Beltbreakers backup of 4 KB or less.')
  }
  let file
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error('Choose a valid Beltbreakers backup file.')
  }
  const save = readSave(file?.save)
  // Verify the exact original format and checksum before converting credits.
  const version = file?.version === 1 ? 1 : 2
  if (text.trim() !== backupText(save, version)) throw new Error('This backup is damaged or incompatible.')
  return version === 1 ? convertLegacy(save) : save
}

/** One local hangar for solo and peer play. Only the host awards match cash. */
export class Career {
  private save = readSave()
  private readonly paid = new Map<string, number>()
  private pending = 0
  private queued = 0

  constructor(private store: Store | null = browserStore()) {
    this.refresh()
  }

  get persistent() { return this.store !== null }
  get credits() { return Math.min(Number.MAX_SAFE_INTEGER, this.save.credits + this.pending) }
  get equipped() { return this.save.equipped }

  /** Use the latest balance and owned ships before spending in another tab. */
  refresh(): void {
    if (!this.store) return
    try {
      const raw = this.store.getItem(CAREER_KEY)
      if (raw !== null) {
        this.save = readSave(JSON.parse(raw))
        return
      }
      // The first successful update writes dollars under the new key while
      // holding the same lock as other tabs. Leave the old save untouched.
      const legacy = this.store.getItem(legacyKey)
      this.save = legacy === null ? readSave() : convertLegacy(readSave(JSON.parse(legacy)))
    } catch (error) {
      // Retain a good in-memory save. The next update can replace malformed JSON.
      if (!(error instanceof SyntaxError)) this.store = null
    }
  }

  private async update(change: (save: Save) => boolean): Promise<boolean> {
    const commit = () => {
      this.refresh()
      if (!change(this.save)) return false
      try {
        this.store?.setItem(CAREER_KEY, JSON.stringify(this.save))
      } catch {
        // Storage can be full or denied. Continue the current session in memory.
        this.store = null
      }
      return true
    }

    // Two tabs may finish mining at the same instant. Serialize the entire
    // read, change and write when the browser supports cross-tab locks.
    if (this.store && typeof window !== 'undefined') {
      this.queued++
      try {
        if (navigator.locks) return await navigator.locks.request(CAREER_KEY, commit)
      } catch (error) {
        if (!(error instanceof DOMException)) throw error
      } finally {
        this.queued--
      }
    }
    return commit()
  }

  owned(ship: number): boolean {
    return Number.isInteger(ship) && !!this.save.ships[ship]
  }

  upgrades(ship: number): Upgrades {
    return sanitizeUpgrades(this.save.ships[ship])
  }

  profile(name: string): Profile {
    return { name, ship: this.equipped, upgrades: this.upgrades(this.equipped) }
  }

  exportBackup(): string {
    if (this.queued || this.pending) throw new Error('Wait for your progress to save and try again.')
    this.refresh()
    return backupText(this.save)
  }

  previewBackup(text: string): BackupPreview {
    const incoming = parseBackup(text)
    const expected = this.exportBackup()
    const identical = expected === backupText(incoming)
    let used = false
    return {
      current: summary(this.save),
      incoming: summary(incoming),
      identical,
      restore: async signal => {
        if (used || identical) return false
        used = true
        if (signal?.aborted || this.queued || this.pending) return false
        return this.update(save => {
          if (signal?.aborted || this.pending || backupText(save) !== expected) return false
          Object.assign(save, incoming)
          return true
        })
      },
    }
  }

  buy(ship: number) {
    return this.update(save => {
      const price = shipPrice(ship)
      if (!Number.isInteger(ship) || !price || this.owned(ship) || price > save.credits) return false
      save.credits -= price
      save.ships[ship] = sanitizeUpgrades(null)
      return true
    })
  }

  equip(ship: number) {
    return this.update(save => {
      if (!this.owned(ship)) return false
      save.equipped = ship
      return true
    })
  }

  upgrade(ship: number, part: keyof Upgrades, quotedLevel = this.save.ships[ship]?.[part]) {
    return this.update(save => {
      const levels = save.ships[ship]
      if (!levels || !Object.hasOwn(levels, part)) return false
      const level = levels[part]
      // Another tab may have bought the quoted upgrade since the pilot saw its price.
      if (level !== quotedLevel || level >= MAX_LEVEL) return false
      const price = upgradePrice(level)
      if (!price || price > save.credits) return false
      save.credits -= price
      levels[part]++
      return true
    })
  }

  /**
   * Match snapshots carry a cumulative total. Pay only the increase, so missed
   * snapshots catch up without paying twice on a late or duplicate packet.
   */
  settle(seed: number, localId: number, earned: number): number {
    if (!Number.isSafeInteger(seed) || !Number.isInteger(localId) || localId < 0 ||
      localId >= 2 * TEAM_SIZE || !Number.isSafeInteger(earned) || earned > maxEarnings) return 0
    const seat = `${seed}/${localId}`
    const delta = earned - (this.paid.get(seat) ?? 0)
    if (delta <= 0) return 0
    this.paid.set(seat, earned)
    // Make the reward visible on this frame even if another tab holds the lock.
    this.pending += delta
    void this.update(save => {
      this.pending -= delta
      save.credits = Math.min(Number.MAX_SAFE_INTEGER, save.credits + delta)
      return true
    })
    return delta
  }

  /** A full departure releases the seat. A fresh join starts its total at zero. */
  endFlight(): void {
    this.paid.clear()
  }
}
