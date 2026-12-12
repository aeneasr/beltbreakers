import { Career, shipPrice, upgradePrice } from '../src/economy'
import { Session } from '../src/session'
import { Bot } from '../src/sim/ai'
import { distanceSq, isHot, miningDistance, seededRandom } from '../src/sim/field'
import type { FlightInput, Upgrades } from '../src/types'

// Both loopback tests use the same controls. Scripts can select a target from
// all visible state and aim precisely, but cannot bypass flight or weapon limits.
export function pilotControls(flight: Session, seed: number) {
  const random = seededRandom(seed)
  const bot = new Bot()
  let rock = -1
  return (combat: boolean): FlightInput | null => {
    const { state, pilot } = flight
    if (pilot.respawn) return null
    const input: FlightInput = {
      rot: { ...pilot.rot }, forward: 0, strafe: 0, lift: 0, fire: 1, boost: false,
    }
    // Drive the normal flight input. Alternate mining and combat and compare
    // boosted and unboosted trips from the team's approach. No state edits.
    if (state.time >= 3) {
      if (miningDistance(pilot, state) > 0) {
        input.forward = 1
        input.boost = pilot.deaths % 2 === 0
        input.fire = 0
        rock = -1
      } else if (combat) {
        const command = bot.fly(state, pilot, random)
        const { x, y, z, w } = command.rot
        Object.assign(input, command, { rot: { x, y, z, w } })
        rock = -1
      } else {
        if (rock < 0 || state.rocks[rock].respawn) {
          let closest = Infinity
          for (const candidate of state.rocks) {
            if (candidate.respawn) continue
            const d = distanceSq(pilot.pos, candidate.pos) * (isHot(candidate, state) ? 0.4 : 1)
            if (d < closest) {
              rock = candidate.id
              closest = d
            }
          }
        }
        if (rock >= 0) {
          const target = state.rocks[rock].pos
          const x = target.x - pilot.pos.x
          const y = target.y - pilot.pos.y
          const z = target.z - pilot.pos.z
          const length = Math.hypot(x, y, z)
          const w = length - z
          const magnitude = Math.hypot(y, x, w)
          input.rot = magnitude > 1e-6 ? { x: y / magnitude, y: -x / magnitude, z: 0, w: w / magnitude }
            : { x: 0, y: 1, z: 0, w: 0 }
          input.forward = length > 175 ? 0.6 : 0
          input.fire = pilot.target < -1 ? 2 : 1
        }
      }
    }
    return input
  }
}

type Purchase = {
  ship: number, part: keyof Upgrades, spent: number, time: number,
  earned: number, deaths: number, respawning: boolean,
}

async function purchase(flight: Session, wallet: Career, order: Purchase) {
  const { ship, part } = order
  const before = JSON.stringify(flight.pilot)
  if ((!wallet.owned(ship) && !await wallet.buy(ship)) || !await wallet.equip(ship)
    || !await wallet.upgrade(ship, part) || !flight.refit(wallet.profile(flight.pilot.name))) {
    throw new Error('Could not equip an affordable ship and upgrade')
  }
  if (before !== JSON.stringify(flight.pilot)) throw new Error('A purchase changed the current life')
}

// Each guest owns a separate session, wallet, two native channels and
// independent prediction. Only the browser timer is shared within a page.
export async function openCrew(code: string, start: number, size: number) {
  const closes: string[] = []
  const finalCash: number[][] = []
  const sessions = await Promise.all(Array.from({ length: size }, async (_, i) => {
    const number = start + i
    // Every pilot starts with zero cash. Five per team aim for each class.
    const starter = 4 * (number % 2)
    const target = starter + Math.floor(number / 2) % 4
    const part = (['engine', 'cutter', 'hull', 'pulse'] as const)[Math.floor(number / 8) % 4]
    const wallet = new Career(null)
    await wallet.equip(starter)
    const flight = await Session.open(code ? 'join' : 'host', wallet.profile('Wing ' + number), code,
      reason => closes.push(reason), new AbortController().signal,
      (state, id) => {
        wallet.settle(state.seed, id, state.pilots[id].earned)
        finalCash.push([id, state.pilots[id].earned])
      }, !code)
    return {
      flight, steer: pilotControls(flight, 79 + number), lastTime: 0, frozen: 0,
      wallet, target, part, price: shipPrice(target) + upgradePrice(0), order: undefined as Purchase | undefined,
      events: {} as Record<string, number>, mines: [] as [number, number, number, boolean, boolean][],
      kills: [] as [number, number, number][],
      pulses: flight.state.pilots.map(() => 0),
      timing: { maxFrozenMs: 0, clockReversals: 0, frames: 0 },
    }
  }))
  const primary = sessions[0].flight
  const beforeResult = { earned: primary.state.pilots.map(() => 0), mines: 0, kills: 0 }
  const trips: {
    gap: number, boost: boolean, flight?: number, id: number, time: number,
    deaths: number, ship: number, upgrades?: Upgrades,
  }[] = []
  const ore = primary.state.rocks.map(r => r.rare)
  let oreChanges = 0
  const returning = new Map<number, { start: number, trip: typeof trips[number] }>()
  const timing = { elapsed: 0, maxFrameGapMs: 0, framesOver100ms: 0 }
  let stopped = false
  let timer: number
  function run() {
    let then = performance.now()
    timer = window.setInterval(() => {
      const now = performance.now()
      const ms = now - then
      then = now
      timing.elapsed += ms / 1000
      timing.maxFrameGapMs = Math.max(timing.maxFrameGapMs, ms)
      if (ms > 100) timing.framesOver100ms++
      for (const seat of sessions) {
        const { flight, steer, events, pulses, mines, kills, wallet, target, part, price } = seat
        const { state, localId } = flight
        // Rotate the mining assignment through four seats per side every 13 seconds.
        const combat = (Math.floor(state.time / 13) + localId) % 5 !== 0
        for (const e of flight.advance(ms / 1000, steer(combat), false)) {
          events[e.kind] = (events[e.kind] ?? 0) + 1
          if (e.kind === 'mine') mines.push([e.actor, e.target, e.cash!, e.hot!, e.rare!])
          if (e.kind === 'kill') kills.push([e.actor, -e.target - 2, e.cash!])
          if (e.kind === 'pulse') pulses[e.actor]++
          if (!code && e.kind === 'spawn') {
            const p = state.pilots[e.actor]
            const trip = {
              gap: miningDistance(p, state), boost: p.deaths % 2 === 0,
              id: p.id, time: e.time, deaths: p.deaths, ship: p.ship, upgrades: p.upgrades,
            }
            trips.push(trip)
            returning.set(p.id, { start: e.time, trip })
          }
        }
        const p = flight.pilot
        wallet.settle(state.seed, localId, p.earned)
        if (state.left && !seat.order && wallet.credits >= price) {
          seat.order = {
            ship: target, part, spent: price, time: state.time, earned: p.earned,
            deaths: p.deaths, respawning: !!p.respawn,
          }
          void purchase(flight, wallet, seat.order).catch(e => closes.push(e.message))
        }
        if (!code && state.left) {
          for (const p of state.pilots) beforeResult.earned[p.id] = p.earned
          beforeResult.mines = mines.length
          beforeResult.kills = kills.length
        }
        for (const [id, entry] of returning) {
          const pilot = state.pilots[id]
          if (!pilot.respawn && miningDistance(pilot, state) > 0) continue
          if (!pilot.respawn) entry.trip.flight = state.time - entry.start
          returning.delete(id)
        }
        if (state.left && state.time + 0.001 < seat.lastTime) seat.timing.clockReversals++
        seat.frozen = state.left && state.time === seat.lastTime ? seat.frozen + ms : 0
        seat.timing.maxFrozenMs = Math.max(seat.timing.maxFrozenMs, seat.frozen)
        seat.lastTime = state.time
        seat.timing.frames++
      }
      for (const rock of primary.state.rocks) {
        if (rock.parent !== undefined || ore[rock.id] === rock.rare) continue
        ore[rock.id] = rock.rare
        oreChanges++
      }
      if (sessions.every(s => !s.flight.state.left)) {
        clearInterval(timer)
        stopped = true
      }
    }, code ? 33 : 16)
  }

  return {
    code: primary.code!, flights: sessions.map(s => s.flight), run,
    sample: () => ({
      stamp: performance.timeOrigin + performance.now(), stopped, closes,
      bots: primary.state.pilots.filter(p => p.bot).length,
      teamCash: primary.state.teamCash,
      miners: primary.state.pilots.filter(p => p.mined).length,
      shooters: sessions[0].pulses.filter(n => n).length,
      orders: sessions.filter(s => s.order).length, oreChanges,
      clocks: sessions.map(({ flight }) => flight.state.time),
    }),
    report: () => ({
      timing, finalCash, trips, beforeResult, rocks: primary.state.rocks, oreChanges,
      sessions: sessions.map(({ flight, events, pulses, mines, kills, timing, wallet, order }) => {
        const { seed, teamCash, fractures, left, pilots } = flight.state
        return {
          seed, teamCash, fractures, left, id: flight.localId, timing, events, pulses, mines, kills,
          balance: wallet.credits, order, ore: flight.state.rocks.map(r => r.rare),
          pilots: pilots.map(({ id, name, ship, team, bot, upgrades, mined, hotMined, lifeMined, earned, kills, deaths }) =>
            ({ id, name, ship, team, bot, upgrades, mined, hotMined, lifeMined, earned, kills, deaths })),
        }
      }),
    }),
    close() {
      clearInterval(timer)
      for (const seat of sessions) seat.flight.close()
    },
  }
}
