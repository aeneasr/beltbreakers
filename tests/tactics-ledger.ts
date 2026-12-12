import assert from 'node:assert/strict'
import {
  ASSIST_REWARD, BELT_RADIUS, bounty, CASH_LIMIT, CHIP_REWARD, isBig, MATCH_TIME, mineReward,
  RANGE, TEAMS, victoryReward,
} from '../src/fleet'
import { distanceSq, isHot, miningDistance } from '../src/sim/field'
import type { GameEvent, MatchState, Pilot } from '../src/types'

export const hz = 60
export const round = (n: number) => Number(n.toFixed(3))

function counters() {
  return {
    cash: 0, base: 0, rareBonus: 0, hotBonus: 0, assistCash: 0, bountyCash: 0, winCash: 0,
    breaks: 0, rare: 0, blueRoots: 0, repeatBlueRoots: 0, hot: 0, remoteHot: 0, hotRare: 0, big: 0, chips: 0,
    bigCash: 0, chipCash: 0, chipsCreated: 0, ownChips: 0, allyChips: 0, rivalChips: 0,
    kills: 0, boostedBounties: 0, deaths: 0, crashes: 0, launches: 0, returns: 0,
    travelSeconds: 0, lostSeconds: 0,
  }
}

export type Counts = ReturnType<typeof counters>
const keys = Object.keys(counters()) as (keyof Counts)[]

export function total(records: Counts[]) {
  const result = counters()
  for (const record of records) for (const key of keys) result[key] += record[key]
  result.travelSeconds = round(result.travelSeconds)
  result.lostSeconds = round(result.lostSeconds)
  return result
}

export function rates(sum: Counts, seconds: number) {
  const share = (value: number) => sum.cash ? round(100 * value / sum.cash) : 0
  return {
    dollarsPerMinute: round(60 * sum.cash / seconds),
    lastHitPercent: share(sum.base + sum.rareBonus + sum.hotBonus),
    basePercent: share(sum.base), rarePremiumPercent: share(sum.rareBonus), hotPremiumPercent: share(sum.hotBonus),
    assistPercent: share(sum.assistCash), bountyPercent: share(sum.bountyCash),
    chipPercent: share(sum.chipCash), bigPercent: share(sum.bigCash),
    meanBounty: sum.kills ? round(sum.bountyCash / sum.kills) : null,
    meanTravelSeconds: sum.returns ? round(sum.travelSeconds / sum.returns) : null,
  }
}

export const measures = {
  teams: TEAMS, hz, cashGoal: CASH_LIMIT, timeLimitSeconds: MATCH_TIME,
  cash: 'Dollars earned before victory. Win payments go only to pilots and are separate.',
  lastHits: 'Base by size plus the blue premium outside a zone plus the hot premium on that full value.',
  breakdown: 'Cash = base + rareBonus + hotBonus + assistCash + bountyCash. Big and chip totals include both premiums.',
  chips: 'The miner who claims each piece broke its parent, helped the same team or opposed the breaker. Unclaimed pieces may still be in play.',
  blueRoots: 'Blue breaks excluding pieces. A repeat is a later blue break by the same pilot in a root slot where that pilot already broke a blue rock.',
  remoteHot: 'The rock was in the hot zone when it broke. The pilot was outside it.',
  returns: 'Travel from relaunch to the first rock in cutter range. Lost time also includes the countdown and incomplete trips.',
  leadChanges: 'A new leader at the end of a 60 Hz step. Ties and the first lead do not count.',
}

// The observer reads production events and balances only. It never writes to the simulation.
export class Ledger {
  private readonly rows: Counts[]
  private readonly breaker: number[]
  private readonly familySize: number[]
  private readonly blueSlots: Set<number>[]
  private readonly trips: { death: number, launch: number, lifeMined: number }[]
  private leader = 0
  leadChanges = 0
  minReturnM = Infinity
  maxReturnM = 0

  constructor(private readonly state: MatchState) {
    this.rows = state.pilots.map(counters)
    this.blueSlots = state.pilots.map(() => new Set())
    this.trips = state.pilots.map(() => ({ death: 0, launch: 0, lifeMined: 0 }))
    this.breaker = state.rocks.map(() => -1)
    this.familySize = state.rocks.map(() => 0)
    for (const rock of state.rocks) if (rock.parent !== undefined) this.familySize[rock.parent]++
  }

  record(events: GameEvent[]) {
    const state = this.state
    const { pilots, time, rocks, teamCash } = state
    for (const e of events) {
      const row = this.rows[e.actor]
      if (e.kind === 'mine') {
        const rock = rocks[e.target]
        // Ore at the instant of fracture determines the payout. A later
        // reformation can put different ore in this slot.
        const ore = { radius: rock.radius, parent: rock.parent, rare: e.rare }
        assert.equal(e.hot, isHot(rock, state))
        assert.equal(e.cash, mineReward(ore, e.hot))
        const base = mineReward({ radius: rock.radius, parent: rock.parent }, false)
        const cold = mineReward(ore, false)
        row.base += base
        row.rareBonus += cold - base
        row.hotBonus += e.cash - cold
        row.breaks++
        this.trips[e.actor].lifeMined++
        if (e.rare) {
          row.rare++
          if (rock.parent === undefined) {
            row.blueRoots++
            const slots = this.blueSlots[e.actor]
            if (slots.has(rock.id)) row.repeatBlueRoots++
            slots.add(rock.id)
          }
        }
        if (e.hot) {
          row.hot++
          if (e.rare) row.hotRare++
          if (distanceSq(pilots[e.actor].pos, state.hotZone.pos) > state.hotZone.radius ** 2) row.remoteHot++
        }
        if (isBig(rock)) {
          this.breaker[rock.id] = e.actor
          row.big++
          row.bigCash += e.cash
          row.chipsCreated += this.familySize[rock.id]
        } else if (rock.parent !== undefined) {
          row.chips++
          row.chipCash += e.cash
          const owner = this.breaker[rock.parent]
          assert.ok(owner >= 0, 'Mined a piece before its parent broke')
          if (owner === e.actor) row.ownChips++
          else if (pilots[owner].team === pilots[e.actor].team) row.allyChips++
          else row.rivalChips++
        }
      } else if (e.kind === 'kill') {
        const victim = -e.target - 2
        const trip = this.trips[victim]
        const lost = this.rows[victim]
        lost.deaths++
        if (victim === e.actor) {
          assert.equal(e.cash, 0)
          lost.crashes++
        } else {
          assert.notEqual(pilots[victim].team, pilots[e.actor].team)
          assert.equal(e.cash, bounty(trip))
          assert.ok(e.cash > 0 && e.cash < CHIP_REWARD)
          row.bountyCash += e.cash
          row.kills++
          if (trip.lifeMined) row.boostedBounties++
        }
        trip.lifeMined = 0
        if (trip.death) lost.lostSeconds += time - trip.death
        trip.death = time
        trip.launch = 0
      } else if (e.kind === 'spawn') {
        const gap = miningDistance(pilots[e.actor], state)
        assert.ok(Number.isFinite(gap) && gap > 0, `Invalid return distance in seed ${state.seed}`)
        this.minReturnM = Math.min(this.minReturnM, gap)
        this.maxReturnM = Math.max(this.maxReturnM, gap)
        row.launches++
        this.trips[e.actor].launch = time
      }
    }

    for (const pilot of pilots) {
      const trip = this.trips[pilot.id]
      if (!trip.launch) continue
      const { x, y, z } = pilot.pos
      if (x * x + y * y + z * z > (BELT_RADIUS + RANGE) ** 2 || miningDistance(pilot, state) > 0) continue
      const row = this.rows[pilot.id]
      row.returns++
      row.travelSeconds += time - trip.launch
      row.lostSeconds += time - trip.death
      trip.death = trip.launch = 0
    }

    const leader = Math.sign(teamCash[0] - teamCash[1])
    if (leader && this.leader && this.leader !== leader) this.leadChanges++
    if (leader) this.leader = leader
    assert.ok(!state.left || Math.max(...teamCash) < CASH_LIMIT, 'Continued after the winning payout')
  }

  private snapshot(p: Pilot) {
    const row = { ...this.rows[p.id] }
    const trip = this.trips[p.id]
    if (trip.death) row.lostSeconds += this.state.time - trip.death
    row.travelSeconds = round(row.travelSeconds)
    row.lostSeconds = round(row.lostSeconds)
    assert.equal(row.breaks, p.mined)
    assert.equal(row.hot, p.hotMined)
    assert.equal(row.deaths, p.deaths)
    assert.equal(row.kills, p.kills)
    assert.equal(trip.lifeMined, p.lifeMined)
    row.winCash = victoryReward(this.state, p)
    row.cash = p.earned - row.winCash
    row.assistCash = row.cash - row.base - row.rareBonus - row.hotBonus - row.bountyCash
    assert.ok(Number.isSafeInteger(row.cash) && row.assistCash >= 0 && row.assistCash % ASSIST_REWARD === 0)
    return row
  }

  capture() {
    const { pilots, teamCash, fractures, time, left } = this.state
    if (!left) assert.ok(Math.max(...teamCash) >= CASH_LIMIT || Math.round(time * hz) === MATCH_TIME * hz)
    const rows = pilots.map(p => this.snapshot(p))
    const teams = TEAMS.map((_, team) => total(rows.filter((_, id) => pilots[id].team === team)))
    assert.deepEqual(teams.map(t => t.cash), teamCash)
    assert.deepEqual(teams.map(t => t.breaks), fractures)
    const all = total(teams)
    assert.equal(all.kills + all.crashes, all.deaths)
    assert.ok(all.chips <= all.chipsCreated)
    return {
      seconds: round(time), teams, leadChanges: this.leadChanges,
      minReturnM: all.launches ? round(this.minReturnM) : null,
      maxReturnM: all.launches ? round(this.maxReturnM) : null,
      players: rows.filter((_, id) => !pilots[id].bot),
    }
  }
}
