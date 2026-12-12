import { Quaternion } from 'three'
import { Career } from '../src/economy'
import { bounty, isBig, MATCH_TIME } from '../src/fleet'
import { FlightControls } from '../src/input'
import { loadPreferences } from '../src/preferences'
import { Session } from '../src/session'
import { distanceSq, miningDistance, seededRandom } from '../src/sim/field'
import { integrateFlight } from '../src/sim/flight'
import type { GameEvent, Pilot, Vec3 } from '../src/types'

export type Conditions = { delay: number, jitter: number, loss: number }

// Both peers use native RTC connections. Intercept incoming messages only
// after the browser receives them. Preserve the reliable channel's order.
export function conditionDelivery({ delay, jitter, loss }: Conditions, guest: boolean) {
  const network = { live: 0, control: 0, dropped: 0, delayMs: [] as number[], gapsMs: [] as number[] }
  const create = RTCPeerConnection.prototype.createDataChannel
  RTCPeerConnection.prototype.createDataChannel = function (label, options) {
    const channel = create.call(this, label, options)
    // Keep loss on the live channel independent of the number of AI hits.
    const random = seededRandom((guest ? 1984 : 987) + (channel.ordered ? 1 : 0))
    channel.addEventListener('open', () => {
      const receive = channel.onmessage!
      let previous = 0
      let prior = Promise.resolve()
      channel.onmessage = event => {
        const start = performance.now()
        if (channel.ordered) network.control++
        else {
          network.live++
          if (random() < loss) {
            network.dropped++
            return
          }
        }
        const deliver = () => {
          const now = performance.now()
          network.delayMs.push(now - start)
          if (!channel.ordered) {
            if (previous) network.gapsMs.push(now - previous)
            previous = now
          }
          receive.call(channel, event)
        }
        if (!delay) return deliver()
        const timer = new Promise<void>(resolve => setTimeout(resolve, delay + (random() * 2 - 1) * jitter))
        if (channel.ordered) prior = Promise.all([prior, timer]).then(deliver)
        else void timer.then(deliver)
      }
    }, { once: true })
    return channel
  }
  return network
}

function command(guest: boolean, t: number, flying: number) {
  if (t < 1.3) return ['KeyF']
  if (!guest && t >= 2.02 && t < 4.2) return ['KeyR']
  if (flying < 0 || flying >= 15) return []
  const keys = ['KeyW']
  if (flying < 6.8 || flying >= 8.6 && flying < 11.6) keys.push('ShiftLeft')
  if (flying >= 5.75 && flying < 7) keys.push(guest ? 'ArrowLeft' : 'ArrowRight')
  if (flying >= 7 && flying < 8) keys.push('KeyD')
  if (flying >= 8 && flying < 9.1) keys.push(guest ? 'ArrowRight' : 'ArrowLeft')
  if (flying >= 9.1 && flying < 9.7) keys.push('KeyQ')
  if (flying >= 9.7 && flying < 10.9) keys.push('ArrowUp')
  if (flying >= 11 && flying < 13) keys.push('KeyA')
  return keys
}

const distance = (a: Vec3, b: Vec3) => Math.sqrt(distanceSq(a, b))
const speed = (p: Pilot) => Math.hypot(p.vel.x, p.vel.y, p.vel.z)

type Frame = {
  t: number, dt: number, keys: string[], lag: number, speed: number,
  position: number, degrees: number, stalled: boolean, remoteRatio?: number,
}

export async function trial(conditions: Conditions, code: string) {
  const guest = !!code
  const network = conditionDelivery(conditions, guest)
  const career = new Career(null)
  await career.equip(guest ? 4 : 0)
  const errors: string[] = []
  const session = await Session.open(
    guest ? 'join' : 'host', career.profile(guest ? 'Guest' : 'Host'), code,
    reason => errors.push(reason), new AbortController().signal,
    (state, id) => career.settle(state.seed, id, state.pilots[id].earned),
  )
  const { state } = session
  const start = MATCH_TIME - 24
  // Use a rare non-splitting rock. A big rock would leave chips in the
  // line of fire and would not isolate control latency during the duel.
  const seam = state.rocks.find(r => r.rare && r.parent === undefined && !isBig(r))!
  if (!guest) {
    // Isolate the duel from the AI. Only initial positions and the clock
    // change. Damage, rewards, respawn and results use the game simulation.
    state.time = start
    state.left = MATCH_TIME - start
    seam.pos = { x: 1000, y: 0, z: 0 }
    state.pilots[0].pos = { x: 1000, y: 0, z: 110 }
    state.pilots[20].pos = { x: 1000, y: 0, z: -110 }
  }
  const canvas = document.body.appendChild(document.createElement('canvas'))
  const controls = new FlightControls(canvas, loadPreferences().settings, () => {}, () => {})
  controls.resume(session.pilot)
  const report = {
    errors, network, frames: [] as Frame[], events: {} as Record<string, number>,
    seam: { ...seam }, mines: [] as GameEvent[], kills: [] as GameEvent[], expectedBounty: 0,
    launchGap: 0, flightSeconds: 0, backwardsClock: 0, beforeResult: 0,
  }
  let stopped = false
  let keys: string[] = []
  let launch = 0
  let clock = start
  let timer: number
  function run(begin: number) {
    let previous = begin
    timer = window.setInterval(() => {
      const now = performance.timeOrigin + performance.now()
      if (now <= previous) return
      const dt = (now - previous) / 1000
      previous = now
      const t = state.time - start
      const pilot = session.pilot
      const visitor = state.pilots[20]
      if (!visitor.deaths) report.expectedBounty = bounty(visitor)
      if (!launch && visitor.deaths && !visitor.respawn) {
        launch = t
        report.launchGap = miningDistance(visitor, state)
      }
      if (launch && !report.flightSeconds && !miningDistance(visitor, state)) report.flightSeconds = t - launch
      const flying = guest ? launch ? t - launch : -1 : t - 5.5
      const next = command(guest, t, flying)
      for (const code of keys) if (!next.includes(code)) window.dispatchEvent(new KeyboardEvent('keyup', { code }))
      for (const code of next) if (!keys.includes(code)) window.dispatchEvent(new KeyboardEvent('keydown', { code }))
      keys = next
      const input = controls.sample(pilot, Math.min(0.1, dt))
      const moving = guest && input && flying >= 0 && flying < 15 && state.left
      const remote = state.pilots[0]
      const before = { ...pilot.pos }
      const other = { ...remote.pos }
      const expected = moving ? structuredClone(pilot) : null
      // Separate intended turns and acceleration from the correction applied
      // by the guest timeline. Use the same flight law with this frame's input.
      if (expected && input) {
        for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 60) {
          integrateFlight(expected, input, Math.min(1 / 60, left))
        }
      }
      for (const event of session.advance(dt, input, false)) {
        report.events[event.kind] = (report.events[event.kind] ?? 0) + 1
        if (event.kind === 'mine') report.mines.push(event)
        if (event.kind === 'kill') report.kills.push(event)
      }
      career.settle(state.seed, session.localId, session.pilot.earned)
      if (state.left) report.beforeResult = career.credits
      if (clock > state.time + 0.001) report.backwardsClock++
      clock = state.time
      if (expected) {
        const velocity = speed(remote)
        report.frames.push({
          t, dt, keys, lag: now - begin - 1000 * (state.time - start), speed: speed(pilot),
          position: distance(pilot.pos, expected.pos),
          degrees: new Quaternion().copy(pilot.rot).angleTo(new Quaternion().copy(expected.rot)) * 180 / Math.PI,
          stalled: speed(expected) > 40 && distance(before, pilot.pos) < 0.001,
          remoteRatio: velocity > 50 ? distance(other, remote.pos) / (dt * velocity) : undefined,
        })
      }
      if (!state.left || errors.length || now - begin > 30000) {
        clearInterval(timer)
        stopped = true
      }
    }, 16)
  }
  return {
    code: session.code!,
    run, get stopped() { return stopped },
    report: () => ({
      ...report, left: state.left, teamCash: state.teamCash, fractures: state.fractures,
      pilots: state.pilots.map(({ id, mined, hotMined, lifeMined, kills, deaths, earned }) =>
        ({ id, mined, hotMined, lifeMined, kills, deaths, earned })),
      balance: career.credits,
    }),
    close() {
      clearInterval(timer)
      controls.dispose()
      session.close()
    },
  }
}
