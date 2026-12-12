import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { Duplex } from 'node:stream'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { WebSocket } from 'ws'
import { gameServer } from '../server/http.ts'
import type { GuestRoom, HostRoom } from '../src/net'
import type { Simulation } from '../src/sim'
import type { GameEvent } from '../src/types'
import type { Career } from '../src/economy'
import type { Session } from '../src/session'
import { shipPrice, upgradePrice } from '../src/economy'
import {
  ASSIST_REWARD, CASH_LIMIT, MATCH_TIME, mineReward, sanitizeUpgrades, TEAM_SIZE, VICTORY_REWARD,
} from '../src/fleet'
import { distanceSq } from '../src/sim/field'
import { VERSION } from '../src/net/protocol'
import type { openCrew } from './net-crew'
import type { Conditions, conditionDelivery, trial } from './net-conditions'

declare global {
  interface Window {
    sim: Simulation
    host: HostRoom
    guests: GuestRoom[]
    closes: string[]
    events: GameEvent[]
    finalCash: number[]
    timer: number
    flight: Session
    career: Career
    started: boolean
    networkTrial: Awaited<ReturnType<typeof trial>>
    inbound: ReturnType<typeof conditionDelivery>
    crew: Awaited<ReturnType<typeof openCrew>>
    report: {
      events: Record<string, number>
      fractures: number[]
      payouts: number[]
      complete: boolean
      elapsed: number
      retreat: { slot: number, time: number, gap: number, boost: boolean, flight?: number }[]
      frames: number
      clockReversals: number
    }
  }
}

test('standalone server serves invite links and assets, and relays only connection messages', {
  timeout: 10000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'sunder-server-'))
  const html = join(root, 'index.html')
  const ship = join(root, 'ship.glb')
  const script = join(root, 'bundle.js')
  await writeFile(html, '<title>Sunder</title>')
  await writeFile(ship, 'glTF')
  const payload = '/* Sunder */'.repeat(250)
  await writeFile(script, payload)
  const server = await gameServer(root)
  const sockets: WebSocket[] = []
  t.after(async () => {
    for (const ws of sockets) ws.terminate()
    server.close()
    await unlink(html)
    await unlink(ship)
    await unlink(script)
    await rmdir(root)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  const endpoint = 'ws://127.0.0.1:' + address.port + '/signal'
  const asset = await fetch(origin + '/ship.glb', { method: 'HEAD' })
  assert.equal(asset.headers.get('content-type'), 'model/gltf-binary')
  assert.equal((await fetch(origin + '/ship.glb', { headers: { 'If-None-Match': asset.headers.get('etag')! } })).status, 304)
  assert.equal((await fetch(origin + '/missing.glb')).status, 404)
  const bundle = origin + '/bundle.js'
  const compressed = await fetch(bundle, { headers: { 'Accept-Encoding': 'gzip' } })
  assert.equal(compressed.headers.get('content-encoding'), 'gzip')
  assert.equal(compressed.headers.get('vary'), 'Accept-Encoding')
  assert.ok(Number(compressed.headers.get('content-length')) < payload.length)
  assert.equal(await compressed.text(), payload)
  const head = await fetch(bundle, { method: 'HEAD', headers: { 'Accept-Encoding': 'gzip' } })
  assert.equal(head.headers.get('content-length'), compressed.headers.get('content-length'))
  const plain = await fetch(bundle, {
    headers: { 'Accept-Encoding': 'gzip;q=0, *', 'If-None-Match': compressed.headers.get('etag')! },
  })
  assert.equal(plain.status, 200)
  assert.equal(plain.headers.get('content-encoding'), null)
  assert.equal(plain.headers.get('content-length'), String(payload.length))
  assert.equal(await plain.text(), payload)

  async function connect() {
    const ws = new WebSocket(endpoint, { origin })
    sockets.push(ws)
    await once(ws, 'open')
    return ws
  }
  const host = await connect()
  host.send(JSON.stringify({ type: 'host' }))
  const { code, token } = JSON.parse((await once(host, 'message'))[0].toString())
  assert.ok(code && token)
  assert.equal(await (await fetch(origin + '/?room=' + code)).text(), '<title>Sunder</title>')
  const guest = await connect()
  guest.send(JSON.stringify({ type: 'join', code }))
  const ready = JSON.parse((await once(guest, 'message'))[0].toString())
  assert.equal(ready.code, code)
  assert.equal(ready.token, undefined)
  guest.send(JSON.stringify({ type: 'snapshot', teamCash: [CASH_LIMIT, 0] }))
  assert.equal((await once(guest, 'close'))[0], 4000)
})

async function browserPair(t: TestContext) {
  const vite = await createServer({
    cacheDir: '.local/net-vite',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    optimizeDeps: { entries: ['src/net/index.ts', 'src/sim/index.ts'] },
    logLevel: 'error',
    plugins: [{
      name: 'network-test',
      configureServer(server) {
        server.middlewares.use('/test.html', (_req, res) => {
          res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html>')
        })
      },
    }],
  })
  t.after(() => vite.httpServer?.listening ? vite.close() : undefined)
  const sockets: Duplex[] = []
  vite.httpServer!.on('upgrade', (req, stream) => {
    if (req.url === '/signal') sockets.push(stream)
  })
  await vite.listen()
  const url = vite.resolvedUrls!.local[0] + 'test.html'
  const browser = await chromium.launch({ args: ['--disable-gpu'] })
  t.after(() => browser.close())
  const errors: string[] = []
  async function newPage() {
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    return page
  }

  return { vite, sockets, host: await newPage(), client: await newPage(), newPage, errors }
}

// A real Chromium host and a separate guest context. No WebGL allocation or app hooks.
// Run with npm run test:webrtc on a machine with Playwright's Chromium installed.
test('WebRTC room admits 39 guests, handles loss and rematch, and returns vacated seats to AI', {
  timeout: 90000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const { vite, sockets, host, client, errors } = await browserPair(t)
  const code = await host.evaluate(async () => {
    const simPath = '/src/sim/index.ts'
    const netPath = '/src/net/index.ts'
    const { Simulation } = await import(simPath) as typeof import('../src/sim')
    const { hostRoom } = await import(netPath) as typeof import('../src/net')
    window.closes = []
    window.sim = new Simulation(123)
    window.sim.join({ name: 'Host', ship: 0 })
    window.host = await hostRoom(window.sim, reason => window.closes.push(reason))
    return window.host.code
  })
  assert.match(code, /^[A-Z0-9]{6}$/)

  const joined = await client.evaluate(async code => {
    const netPath = '/src/net/index.ts'
    const { joinRoom } = await import(netPath) as typeof import('../src/net')
    window.closes = []
    window.events = []
    window.finalCash = []
    const guest = await joinRoom(code.toLowerCase(), {
      name: 'Guest', ship: 4, upgrades: { engine: 2, cutter: 2, hull: 1, pulse: 0 },
    }, reason => window.closes.push(reason), undefined,
    (state, id) => window.finalCash.push(state.pilots[id].earned))
    window.guests = [guest]
    const me = guest.state.pilots[guest.localId]
    window.timer = window.setInterval(() => {
      if (guest.state.time >= 10) return clearInterval(window.timer)
      window.events.push(...guest.update({
        rot: me.rot, fire: 1, boost: false, forward: 0, lift: 0, strafe: 0,
      }, 1 / 30))
    }, 33)
    return { slot: guest.localId, seed: guest.state.seed, player: me.name, time: guest.state.time }
  }, code)
  assert.deepEqual(joined, { slot: 20, seed: 123, player: 'Guest', time: 0 })
  await host.evaluate(() => {
    window.timer = window.setInterval(() => {
      if (window.sim.state.time >= 10) return clearInterval(window.timer)
      window.host.publish(window.sim.step(1 / 60))
    }, 16)
  })
  await client.waitForFunction(() => window.guests[0].state.pilots[20].earned > 0
    && window.events.some(e => e.actor === 20 && e.kind === 'mine'))
  await client.evaluate(() => clearInterval(window.timer))
  await host.evaluate(() => clearInterval(window.timer))
  const reward = await host.evaluate(() => window.sim.state.pilots[20].earned)
  assert.equal(reward, 400_000, 'the opening big hot rock pays before the result')
  assert.equal(await client.evaluate(() => window.guests[0].state.pilots[20].earned), reward)
  assert.deepEqual(await client.evaluate(() => window.events.filter(e => e.actor === 20 && e.kind === 'mine')
    .map(e => [e.target, e.cash, e.hot])), [[1, reward, true]])
  t.diagnostic('A guest broke the opening rock on the host. The hot event and payout match.')

  // The guest stopped sending while holding the cutter. Let its last input expire.
  assert.equal(await host.evaluate(() => window.sim.state.pilots[20].fire), 1)
  await new Promise(resolve => setTimeout(resolve, 650))
  // Cut only the signalling socket. The data channels must keep working, and
  // a new guest must be able to join the same room code after the retry.
  sockets[0].destroy()
  await host.evaluate(() => {
    for (let i = 0; i < 15; i++) window.host.publish(window.sim.step(1 / 60))
  })
  const time = await host.evaluate(() => window.sim.state.time)
  assert.equal(await host.evaluate(() => window.sim.state.pilots[20].fire), 0)
  await client.waitForFunction(time => Math.abs(window.guests[0].state.time - time) < 0.1, time)
  await client.waitForFunction(() => window.guests[0].code === '')
  await client.waitForFunction(code => window.guests[0].code === code, code)
  assert.ok(sockets.length >= 3, 'host did not reconnect')
  const ids = await client.evaluate(async code => {
    const path = '/src/net/index.ts'
    const { joinRoom } = await import(path) as typeof import('../src/net')
    for (const team of [0, 1]) {
      const newcomers = await Promise.all(Array.from({ length: 19 }, (_, i) =>
        joinRoom(code, { name: 'Peer ' + team + '-' + i, ship: team * 4 + i % 4 }, reason => window.closes.push(reason)),
      ))
      window.guests.push(...newcomers)
      try {
        const extra = await joinRoom(code, { name: 'Extra', ship: 0 }, () => {})
        extra.close()
        throw new Error('Unexpected admission')
      } catch (error) {
        window.events.push(...window.guests[0].update(null, 0))
        const reason = (error as Error).message
        if (!reason.includes(team ? 'Room full' : 'Helion is full')) throw error
      }
    }
    return window.guests.map(g => g.localId)
  }, code)
  assert.equal(new Set(ids).size, 39)
  assert.equal(await host.evaluate(() => window.sim.state.pilots.filter(p => p.bot).length), 0)
  // The new pilots did not receive the first guest's opening mine event.
  const bonus = await host.evaluate(() => window.sim.state.hotZone.bonus)
  assert.ok(bonus[1] > 0)
  assert.ok(await client.evaluate(bonus => window.guests.every(g =>
    g.state.hotZone.bonus[0] === bonus[0] && g.state.hotZone.bonus[1] === bonus[1]), bonus))
  const chips = await host.evaluate(() => window.sim.state.rocks.filter(r => r.parent === 1 && !r.respawn))
  assert.ok(chips.length > 0)
  // Each late join loaded the active pieces from a snapshot alone.
  assert.ok(await client.evaluate(chips => window.guests.slice(1).every(g => {
    const { rocks, pilots } = g.state
    return pilots[20].lifeMined === 1 && rocks.some(r => r.rare) && chips.every(chip => {
      const { pos, parent, respawn } = rocks[chip.id]
      return !respawn && parent === 1 && Math.hypot(pos.x - chip.pos.x, pos.y - chip.pos.y, pos.z - chip.pos.z) < 0.1
    })
  }), chips))
  await client.evaluate(() => window.guests[0].setProfile({ name: 'Guest', ship: 5 }))
  assert.equal(await host.evaluate(() => window.sim.state.pilots[20].ship), 4)
  t.diagnostic('Room recovered its code. Both teams reached 20 humans. Additional players were rejected.')

  // Exercise an actual last step and the reliable results packet. The protocol
  // suite separately runs every host tick of an unshortened match.
  await host.evaluate(async () => {
    const path = '/src/fleet.ts'
    const { MATCH_TIME } = await import(path)
    window.sim.state.time = MATCH_TIME - 1 / 60
    window.sim.state.left = 1 / 60
    window.host.publish(window.sim.step(1 / 60))
  })
  await client.waitForFunction(() => window.guests.every(g => g.state.left === 0))
  const teamCash = await host.evaluate(() => window.sim.state.teamCash)
  const earned = reward + (teamCash[1] > teamCash[0] ? VICTORY_REWARD : 0)
  assert.ok(await client.evaluate(teamCash => window.guests.every(g => g.state.teamCash[0] === teamCash[0]
    && g.state.teamCash[1] === teamCash[1] && g.state.pilots.every(p => !p.bot)), teamCash))
  assert.ok(await client.evaluate(total => window.guests.every(g => g.state.pilots[20].earned === total), earned))
  assert.deepEqual(await client.evaluate(() => window.finalCash), [earned])
  await client.evaluate(() => {
    window.guests[0].setProfile({
      name: 'Guest', ship: 6, upgrades: { engine: 3, cutter: 2, hull: 1, pulse: 0 },
    })
    window.guests[0].setProfile({ name: 'Guest', ship: 1 }) // Host refuses the cross-team request.
  })
  await new Promise(resolve => setTimeout(resolve, 200))
  await host.evaluate(async () => {
    const path = '/src/sim/index.ts'
    const { Simulation } = await import(path)
    window.sim = new Simulation(6321)
    window.sim.join({ name: 'Host', ship: 2 })
    window.host.restart(window.sim)
  })
  await client.waitForFunction(() => window.guests.every(g => g.state.seed === 6321 && g.state.time === 0))
  assert.ok(await client.evaluate(() => window.guests.every(g => g.state.pilots.every(p => !p.bot && !p.earned && !p.lifeMined)
    && g.state.teamCash.every(cash => !cash) && g.state.rocks.every(r => r.parent === undefined || r.respawn))))
  assert.ok(await client.evaluate(() => window.guests.every(g => g.state.pilots[0].ship === 2
    && g.state.pilots[20].ship === 6 && g.state.pilots[20].upgrades?.engine === 3)))
  await host.evaluate(async () => {
    const path = '/src/sim/index.ts'
    const { idleInput } = await import(path) as typeof import('../src/sim')
    for (let i = 0; i < 29; i++) window.host.publish(window.sim.step(1 / 60))
    // Fire between snapshots, just before a player leaves and another joins.
    const idle = idleInput(window.sim.state.pilots[0])
    window.sim.input(0, { ...idle, fire: 2 })
    window.host.publish(window.sim.step(1 / 60))
    window.sim.input(0, idle)
  })
  await client.waitForFunction(() => window.guests.every(g => g.state.time > 0))
  t.diagnostic('39 guests received the same results, rematch loadouts and live updates.')

  await client.evaluate(() => window.guests[0].close())
  await host.waitForFunction(() => window.sim.state.pilots[20].bot)
  await client.evaluate(async code => {
    const path = '/src/net/index.ts'
    const { joinRoom } = await import(path)
    window.guests[0] = await joinRoom(code, { name: 'Return', ship: 6 }, (reason: string) => window.closes.push(reason))
  }, code)
  assert.equal(await host.evaluate(() => window.sim.state.pilots[20].name), 'Return')
  assert.deepEqual(await client.evaluate(() => window.closes), [])
  assert.deepEqual(await host.evaluate(() => window.closes), [])
  await host.evaluate(() => {
    for (let i = 0; i < 4; i++) window.host.publish(window.sim.step(1 / 60))
  })
  // Stop the actual server for longer than all signalling retries. Direct
  // links still carry an active round in both directions.
  await vite.close()
  await client.waitForFunction(() => window.guests.every(g => g.code === ''))
  const counts = await client.evaluate(() => window.guests.slice(0, 2).map(guest =>
    guest.update(null, 0).filter(e => e.kind === 'pulse' && e.actor === 0).length,
  ))
  assert.deepEqual(counts, [0, 1], 'Only an existing guest may receive events from before the handover.')
  await client.evaluate(() => {
    window.timer = window.setInterval(() => {
      if (window.guests[0].state.time >= 14) return clearInterval(window.timer)
      for (const guest of window.guests) guest.update(null, 1 / 30)
    }, 33)
  })
  await host.evaluate(() => {
    window.timer = window.setInterval(() => {
      if (window.sim.state.time >= 14) return clearInterval(window.timer)
      window.host.publish(window.sim.step(1 / 60))
    }, 16)
  })
  await client.waitForFunction(() => window.guests.every(g => g.state.time > 13.7), null, { timeout: 35000 })
  assert.deepEqual(await host.evaluate(() => window.closes), [])
  assert.deepEqual(await client.evaluate(() => window.closes), [])
  t.diagnostic('39 active guests kept playing after the signalling server went offline.')
  await host.evaluate(() => window.host.close())
  await client.waitForFunction(() => window.closes.length === 39)
  assert.ok(await client.evaluate(() => window.closes.every(reason => reason === 'The host ended the match.')))
  assert.deepEqual(errors, [])
})

function openPreflight(page: Page, invite = '') {
  return page.evaluate(async code => {
    const path = '/src/session.ts'
    const { Session } = await import(path) as typeof import('../src/session')
    window.closes = []
    window.flight = await Session.open(code ? 'join' : 'host',
      { name: code ? 'Lead' : '<Lead>', ship: code ? 4 : 0 }, code,
      reason => window.closes.push(reason), new AbortController().signal, undefined, !code)
    return window.flight.code!
  }, invite)
}

// Use the last real simulation step to test results. SUNDER_RTC_FULL
// separately exercises every step to a natural finish.
async function finishSessionRound(host: Page, client: Page, wing?: Page) {
  await host.evaluate(limit => {
    window.flight.state.time = limit - 1 / 60
    window.flight.state.left = 1 / 60
    window.flight.advance(1 / 60, null, false)
  }, MATCH_TIME)
  await client.waitForFunction(() => !window.flight.state.left)
  if (wing) await wing.waitForFunction(() => window.guests.every(g => !g.state.left))
}

function openMiningGuest(client: Page, code: string) {
  return client.evaluate(async code => {
    const sessions = '/src/session.ts'
    const careers = '/src/economy/index.ts'
    const { Session } = await import(sessions) as typeof import('../src/session')
    const { Career } = await import(careers) as typeof import('../src/economy')
    const career = window.career = new Career()
    window.closes = []
    window.events = []
    window.finalCash = []
    const s = window.flight = await Session.open('join', { name: 'Guest', ship: 4 }, code, reason => {
      // The app settles the current authoritative total before releasing the slot.
      clearInterval(window.timer)
      window.closes.push(reason)
      career.settle(s.state.seed, s.localId, s.pilot.earned)
      s.close()
      career.endFlight()
    }, new AbortController().signal, (state, id) => {
      window.finalCash.push(state.pilots[id].earned)
      career.settle(state.seed, id, state.pilots[id].earned)
    })
    window.timer = window.setInterval(() => {
      window.events.push(...s.advance(1 / 60, {
        rot: s.pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: 1,
      }, false))
      career.settle(s.state.seed, s.localId, s.pilot.earned)
    }, 16)
    return s.localId
  }, code)
}

test('ending a match between live snapshots pays the guest for the last cut exactly once', {
  timeout: 30000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const { host, client, errors } = await browserPair(t)
  const code = await openPreflight(host)
  const slot = await openMiningGuest(client, code)
  await traffic(host)
  await host.evaluate(() => window.flight.start())
  await client.waitForFunction(() => window.flight.pilot.fire === 1)
  // Let the first command arrive before tick one. The opening rock breaks on
  // tick 110, after the update on 109 and before the next one on 113.
  let active = await traffic(host)
  for (let i = 0; i < 10 && !active.some(c => c.label === 'live' && c.messagesReceived); i++) {
    await new Promise(resolve => setTimeout(resolve, 50))
    active = await traffic(host)
  }
  assert.ok(active.some(c => c.label === 'live' && c.messagesReceived > 0))
  const result = await host.evaluate(async id => {
    const s = window.flight
    for (let tick = 1; tick <= 180; tick++) {
      await new Promise(resolve => setTimeout(resolve, 16))
      const events = s.advance(1 / 60, null, false)
      if (!events.some(e => e.kind === 'mine' && e.actor === id)) continue
      s.close()
      return { tick, earned: s.state.pilots[id].earned, teamCash: s.state.teamCash }
    }
  }, slot)
  assert.ok(result)
  assert.equal(result.tick, 110)
  assert.equal(result.earned, 400_000, 'closing during play pays the hot cut without a victory award')
  await client.waitForFunction(() => window.closes.length > 0)
  const settled = await client.evaluate(() => {
    const s = window.flight
    // The ordered end message may arrive before the next animation frame.
    const events = [...window.events, ...s.advance(0, null, false), ...s.advance(0, null, false)]
    return {
      balance: window.career.credits, earned: s.pilot.earned, teamCash: s.state.teamCash,
      cuts: events.filter(e => e.kind === 'mine' && e.actor === s.localId).length,
      closes: window.closes, results: window.finalCash,
    }
  })
  assert.equal(settled.balance, result.earned)
  assert.equal(settled.earned, result.earned)
  assert.deepEqual(settled.teamCash, result.teamCash)
  assert.equal(settled.cuts, 1)
  assert.deepEqual(settled.closes, ['The host ended the match.'])
  assert.deepEqual(settled.results, [])
  assert.deepEqual(errors, [])
})

test('a guest waits for the matching cash and fragment state when live updates are lost', {
  timeout: 30000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const { host, client, errors } = await browserPair(t)
  await client.evaluate(async () => {
    const path = '/tests/net-conditions.ts'
    const { conditionDelivery } = await import(path) as typeof import('./net-conditions')
    window.inbound = conditionDelivery({ delay: 0, jitter: 0, loss: 1 }, true)
  })
  await openPreflight(client, await openPreflight(host))
  await host.evaluate(() => window.flight.start())
  await client.waitForFunction(() => !window.flight.waiting)
  const baseline = await client.evaluate(() => window.inbound.control)
  await host.evaluate(() => {
    const s = window.flight
    s.state.rocks[0].hp = 1
    s.advance(1 / 60, { rot: s.pilot.rot, forward: 0, lift: 0, strafe: 0, fire: 1, boost: false }, false)
  })
  await client.waitForFunction(n => window.inbound.control > n && window.inbound.dropped > 0, baseline)
  const sampleCut = () => client.evaluate(() => {
    const s = window.flight
    const cuts = s.advance(0.1, null, false).filter(e => e.kind === 'mine').map(e => e.cash)
    const pieces = s.state.rocks.filter(r => r.parent === 0 && !r.respawn).length
    return { cuts, pieces, cash: s.state.teamCash[0] }
  })
  assert.deepEqual(await sampleCut(), { cuts: [], pieces: 0, cash: 0 })
  // Closing a live room sends a reliable snapshot before the exit message.
  await host.evaluate(() => window.flight.close())
  await client.waitForFunction(() => window.closes.length === 1)
  assert.deepEqual(await sampleCut(), { cuts: [400_000], pieces: 2, cash: 400_000 })
  assert.deepEqual((await sampleCut()).cuts, [])
  assert.deepEqual(errors, [])
})

test('a guest spends a cut in flight, cancels a ship change and refits on the next lives', {
  timeout: 30000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const { host, client, newPage, errors } = await browserPair(t)
  const observer = await newPage()
  await host.evaluate(async () => {
    const path = '/tests/net-conditions.ts'
    const { conditionDelivery } = await import(path) as typeof import('./net-conditions')
    window.inbound = conditionDelivery({ delay: 150, jitter: 0, loss: 0 }, false)
  })
  const code = await openPreflight(host)
  await openPreflight(client, code)
  await openPreflight(observer, code)
  await host.evaluate(() => window.flight.start())
  await client.waitForFunction(() => !window.flight.waiting)
  // Only the guest sends commands. Count actual deliveries at the host.
  const sent = () => host.evaluate(() => window.inbound.delayMs.length)
  const delivered = (n: number) => host.waitForFunction(n => window.inbound.delayMs.length >= n, n)
  const before = await sent()
  await client.evaluate(() => {
    const s = window.flight
    s.advance(1 / 60, { rot: s.pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: 1 }, false)
  })
  await delivered(before + 1)
  const initial = await host.evaluate(() => {
    const s = window.flight
    s.state.rocks[1].hp = 1
    s.advance(0.1, null, false)
    return s.state.pilots[20]
  })
  assert.equal(initial.earned, 400_000)
  await client.waitForFunction(cash => window.flight.pilot.earned === cash, initial.earned)
  const next = await sent()
  const balance = await client.evaluate(async () => {
    const path = '/src/economy/index.ts'
    const { Career } = await import(path) as typeof import('../src/economy')
    const s = window.flight
    const wallet = new Career(null)
    wallet.settle(s.state.seed, s.localId, s.pilot.earned)
    await wallet.equip(4)
    await wallet.upgrade(4, 'engine')
    s.refit({ name: 'Lead', ship: 6 })
    s.refit(wallet.profile('Lead'))
    return wallet.credits
  })
  assert.equal(balance, 100_000)
  await delivered(next + 2)
  assert.deepEqual(await host.evaluate(() => window.flight.state.pilots[20]), initial)
  const loss = () => host.evaluate(() => {
    const s = window.flight
    // Let a real pulse finish a damaged rival outside the belt.
    const guest = s.state.pilots[20]
    s.pilot.pos = { x: 1000, y: 0, z: 90 }
    guest.pos = { x: 1000, y: 0, z: -90 }
    guest.shield = guest.safe = 0
    guest.hull = 1
    const events = s.advance(0.1, { rot: s.pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: 2 }, false)
    return events.some(e => e.kind === 'kill' && e.actor === 0 && e.target === -22)
  })
  const launch = async (ship: number, engine: number, deaths: number) => {
    await host.evaluate(() => window.flight.advance(2, null, false))
    for (const page of [client, observer]) {
      await page.waitForFunction(n => {
        const p = window.flight.state.pilots[20]
        return p.deaths === n && !p.respawn
      }, deaths)
    }
    for (const page of [host, client, observer]) {
      const p = await page.evaluate(() => window.flight.state.pilots[20])
      assert.equal(p.ship, ship)
      assert.equal(p.upgrades?.engine, engine)
      assert.equal(p.earned, initial.earned)
      assert.equal(p.name, initial.name)
      assert.equal(p.deaths, deaths)
      assert.ok(p.pos.z < -1500)
    }
  }
  assert.ok(await loss())
  await launch(4, 1, 1)
  assert.ok(await loss())
  await client.waitForFunction(() => window.flight.pilot.respawn > 0)
  const second = await sent()
  await client.evaluate(() => window.flight.refit({ name: 'Lead', ship: 6 }))
  await delivered(second + 1)
  assert.equal(await host.evaluate(() => window.flight.state.pilots[20].ship), 4)
  await launch(6, 0, 2)

  // A choice made in the last second carries to rematch even if the ship
  // survives. A refit request cannot rename the seat or change its team.
  await host.evaluate(limit => {
    const s = window.flight
    s.state.time = limit - 1
    s.state.left = 1
    s.advance(0.1, null, false)
  }, MATCH_TIME)
  await client.waitForFunction(() => window.flight.state.left < 1)
  const last = await sent()
  await client.evaluate(() => window.flight.refit({ name: 'Other', ship: 5 }))
  await delivered(last + 1)
  await finishSessionRound(host, client)
  assert.equal(await client.evaluate(() => window.flight.pilot.ship), 6)
  const seed = await host.evaluate(() => {
    window.flight.rematch()
    return window.flight.state.seed
  })
  await client.waitForFunction(seed => window.flight.state.seed === seed, seed)
  assert.equal(await client.evaluate(() => window.flight.pilot.ship), 5)
  assert.equal(await client.evaluate(() => window.flight.pilot.name), initial.name)
  for (const page of [host, client, observer]) assert.deepEqual(await page.evaluate(() => window.closes), [])
  assert.deepEqual(errors, [])
  await client.evaluate(() => window.flight.close())
  await observer.evaluate(() => window.flight.close())
  await host.evaluate(() => window.flight.close())
})

test('a failed automatic refit after a late purchase cannot pay the guest result twice', {
  timeout: 30000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const { host, client, errors } = await browserPair(t)
  const slot = await openMiningGuest(client, await openPreflight(host))
  await host.evaluate(() => window.flight.start())
  await finishSessionRound(host, client)
  const oldSeed = await client.evaluate(() => window.flight.state.seed)
  await host.evaluate(() => window.flight.rematch())
  await client.waitForFunction(seed => window.flight.state.seed !== seed, oldSeed)
  await client.evaluate(seed => {
    // The hangar purchase completed after the next launch. The session
    // retries it on the next result. Only that native send will fail.
    window.flight.refit({ name: 'Guest', ship: 5 }, seed)
    RTCDataChannel.prototype.send = new Proxy(RTCDataChannel.prototype.send, {
      apply(send, link, args) {
        if (typeof args[0] === 'string' && JSON.parse(args[0]).type === 'refit') {
          throw new Error('Channel closed during refit')
        }
        return Reflect.apply(send, link, args)
      },
    })
  }, oldSeed)
  assert.equal(await client.evaluate(() => window.flight.nextShip), 5)
  const earned = await host.evaluate(async ({ slot, limit }) => {
    const s = window.flight
    s.state.rocks[1].hp = 1
    s.state.teamCash[1] = limit - 5_000
    for (let i = 0; i < 60 && s.state.left; i++) {
      await new Promise(resolve => setTimeout(resolve, 16))
      s.advance(1 / 60, null, false)
    }
    return s.state.pilots[slot].earned
  }, { slot, limit: CASH_LIMIT })
  assert.equal(earned, 1_400_000)
  await client.waitForFunction(() => window.closes.length > 0)
  assert.deepEqual(await client.evaluate(() => ({
    balance: window.career.credits, results: window.finalCash, reasons: window.closes,
  })), { balance: earned, results: [0, earned], reasons: ['Lost the peer connection.'] })
  assert.deepEqual(errors, [])
  await host.evaluate(() => window.flight.close())
})

test('a late refit retries on the first new frame or at results if the guest missed every frame', {
  timeout: 30000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const { host, client, errors } = await browserPair(t)
  await host.evaluate(async () => {
    const path = '/tests/net-conditions.ts'
    const { conditionDelivery } = await import(path) as typeof import('./net-conditions')
    window.inbound = conditionDelivery({ delay: 500, jitter: 0, loss: 0 }, false)
  })
  const code = await openPreflight(host)
  await openPreflight(client, code)
  await host.evaluate(() => window.flight.start())
  await client.waitForFunction(() => !window.flight.waiting)
  assert.equal(await client.evaluate(() => window.flight.pilot.name), 'Lead 2')
  const rematch = async () => {
    const seed = await host.evaluate(() => {
      window.flight.rematch()
      return window.flight.state.seed
    })
    await client.waitForFunction(seed => window.flight.state.seed === seed, seed)
    return client.evaluate(() => {
      const p = window.flight.pilot
      return { ship: p.ship, cutter: p.upgrades?.cutter }
    })
  }
  let assigned = { ship: 4, cutter: 0 }
  for (const selection of [{ ship: 4, cutter: 2 }, { ship: 5, cutter: 1 }]) {
    await finishSessionRound(host, client)
    const delivered = await host.evaluate(() => window.inbound.delayMs.length)
    await client.evaluate(({ ship, cutter }) => {
      const s = window.flight
      s.refit({ name: 'Lead', ship, upgrades: { hull: 0, engine: 0, cutter, pulse: 0 } })
      s.setReady(true)
    }, selection)
    // Both ordered requests are already on the native channel when the host
    // starts. They arrive with the old seed and cannot queue a new loadout.
    assert.deepEqual(await rematch(), assigned)
    assert.equal(await client.evaluate(() => window.flight.nextShip), selection.ship)
    await host.waitForFunction(n => window.inbound.delayMs.length >= n + 2, delivered)
    assert.equal(await host.evaluate(() => window.flight.readyCount), 0)
    assert.deepEqual(await host.evaluate(() => {
      const p = window.flight.state.pilots[20]
      return { ship: p.ship, cutter: p.upgrades?.cutter }
    }), assigned)
    if (selection.ship !== assigned.ship) {
      // Even a relaunch cannot apply a stale request. The guest then
      // renders its first frame and retries with the current seed.
      const relaunch = () => host.evaluate(() => {
        const s = window.flight
        const p = s.state.pilots[20]
        p.deaths++
        p.respawn = 1 / 60
        s.advance(0.1, null, false)
        return { ship: p.ship, cutter: p.upgrades?.cutter }
      })
      assert.deepEqual(await relaunch(), assigned)
      const baseline = await host.evaluate(() => window.inbound.delayMs.length)
      await client.evaluate(() => window.flight.advance(1 / 60, null, false))
      // The guest sends a refit on the control channel and one live input.
      await host.waitForFunction(n => window.inbound.delayMs.length >= n + 2, baseline)
      assert.deepEqual(await relaunch(), selection)
      await client.waitForFunction(ship => window.flight.pilot.ship === ship, selection.ship)
    }
    await finishSessionRound(host, client)
    // The upgrade case deliberately missed every frame. Results must
    // retry that choice without requiring a second visit to the hangar.
    await client.evaluate(() => window.flight.setReady(true))
    await host.waitForFunction(() => window.flight.readyCount === 1)
    assert.deepEqual(await rematch(), selection)
    assigned = selection
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(await client.evaluate(() => window.closes), [])
  await client.evaluate(() => window.flight.close())
  await host.evaluate(() => window.flight.close())
})

test('preflight holds 40 seats until launch and readiness never blocks a rematch', {
  timeout: 90000,
  skip: !process.env.SUNDER_RTC_TEST,
}, async t => {
  const { host, client, newPage, errors, vite, sockets } = await browserPair(t)
  const wing = await newPage()
  const frozen = (page: Page) => page.evaluate(() => {
    const s = window.flight
    const before = JSON.stringify(s.state)
    const controls = { rot: s.pilot.rot, forward: 1, strafe: 0, lift: 0, boost: true, fire: 1 as const }
    for (let i = 0; i < 4; i++) if (s.advance(1, controls, false).length) return false
    return s.waiting && s.state.time === 0 && before === JSON.stringify(s.state)
  })
  await openPreflight(host)
  assert.ok(await frozen(host))
  assert.equal(await host.evaluate(() => window.flight.guestCount), 0)
  await host.evaluate(() => {
    window.flight.start()
    window.flight.advance(1 / 60, null, false)
  })
  assert.equal(await host.evaluate(() => window.flight.state.time), 1 / 60)
  await host.evaluate(() => window.flight.close())

  // Hold a real guest's signalling answer in transit. The host has sent
  // an offer but cannot count the guest until the data channel is open.
  const opening = await openPreflight(host)
  const offer = once(sockets.at(-1)!, 'data')
  const pending = new Promise<Duplex>(resolve => {
    vite.httpServer!.once('upgrade', (_req, stream) => {
      stream.once('data', () => resolve(stream.pause()))
    })
  })
  const joining = openPreflight(client, opening)
  const stream = await pending
  try {
    await offer
    assert.equal(await host.evaluate(() => window.flight.guestCount), 0)
    await host.evaluate(() => window.flight.start())
  } finally { stream.resume() }
  assert.equal(await joining, opening)
  assert.equal(await host.evaluate(() => window.flight.guestCount), 1)
  assert.equal(await client.evaluate(() => window.flight.waiting), false)
  await host.evaluate(() => window.flight.close())
  await client.waitForFunction(() => window.closes.length === 1)

  await host.evaluate(async () => {
    const path = '/tests/net-conditions.ts'
    const { conditionDelivery } = await import(path) as typeof import('./net-conditions')
    window.inbound = conditionDelivery({ delay: 0, jitter: 0, loss: 0 }, false)
  })
  const code = await openPreflight(host)
  assert.equal(await openPreflight(client, code), code)
  await client.evaluate(() => {
    window.flight.start() // Only the host can release the room.
    window.flight.setReady(true)
  })
  const joinWing = (count: number, offset = 0) => wing.evaluate(async ({ count, offset, code }) => {
    const path = '/src/net/index.ts'
    const { joinRoom } = await import(path) as typeof import('../src/net')
    window.guests ??= []
    window.closes ??= []
    const sessions = await Promise.all(Array.from({ length: count }, (_, i) =>
      joinRoom(code, { name: 'Crew ' + (offset + i), ship: offset + i < 19 ? 1 : 5 },
        reason => window.closes.push(reason))))
    window.guests.push(...sessions)
    return sessions[0].localId
  }, { count, offset, code })
  await joinWing(19)
  await joinWing(19, 19)
  assert.equal(await host.evaluate(() => window.flight.guestCount), 39)
  const roster = await host.evaluate(() => window.flight.state.pilots.map(p => [p.name, p.team, p.ship]))
  assert.deepEqual(roster[0], ['Lead', 0, 0])
  assert.deepEqual(roster[20], ['Lead 2', 1, 4])
  await client.waitForFunction(() => window.flight.state.pilots.every(p => !p.bot))
  assert.deepEqual(await client.evaluate(() => window.flight.state.pilots.map(p => [p.name, p.team, p.ship])), roster)
  await wing.waitForFunction(() => window.guests.every(g => g.state.pilots.every(p => !p.bot)))
  assert.ok(await wing.evaluate(roster => window.guests.every(g => {
    const pilot = g.state.pilots[g.localId]
    g.setReady(true)
    g.update({ rot: pilot.rot, fire: 1, boost: true, forward: 1, strafe: 0, lift: 0 }, 1)
    return g.waiting && g.state.time === 0 && g.state.pilots.every(p => p.name === roster[p.id][0])
  }), roster))
  const leave = () => wing.evaluate(() => {
    const guest = window.guests.pop()!
    guest.close()
    return guest.localId
  })
  const freed = await leave()
  await client.waitForFunction(id => window.flight.state.pilots[id].bot, freed)
  assert.equal(await host.evaluate(() => window.flight.guestCount), 38)
  assert.equal(await joinWing(1, 38), freed)
  await client.waitForFunction(id => window.flight.state.pilots[id].name === 'Crew 38', freed)
  assert.ok(await frozen(client))
  assert.ok(await frozen(host))
  assert.equal(await host.evaluate(() => window.flight.readyCount), 0)
  await host.evaluate(() => {
    window.flight.start()
    window.flight.start()
  })
  // The reliable start releases every guest before there is a new live snapshot.
  await client.waitForFunction(() => !window.flight.waiting)
  await wing.waitForFunction(() => window.guests.every(g => !g.waiting))
  assert.equal(await client.evaluate(() => window.flight.state.time), 0)
  assert.ok(await host.evaluate(() => {
    window.flight.advance(1 / 60, null, false)
    return window.flight.state.pilots.every(p => !p.fire && !p.boost)
  }))
  const first = await host.evaluate(() => window.inbound.control)
  await wing.evaluate(() => window.guests.at(-1)!.setProfile({ name: 'Old', ship: 6 }))
  await host.waitForFunction(n => window.inbound.control > n, first)
  const late = await leave()
  await host.waitForFunction(() => window.flight.guestCount === 38)
  assert.equal(await joinWing(1, 39), late)
  assert.ok(await wing.evaluate(() => !window.guests.at(-1)!.waiting && window.guests.at(-1)!.state.time > 0))
  // The departed pilot's queued Reaver must not transfer to the new seat.
  assert.equal(await host.evaluate(id => {
    const s = window.flight
    const pilot = s.state.pilots[id]
    pilot.deaths++
    pilot.respawn = 1 / 60
    s.advance(0.1, null, false)
    return pilot.ship
  }, late), 5)
  t.diagnostic('39 guests entered at zero, saw both rosters and launched. A late arrival entered flight directly.')

  // Repeat the same choice on the replacement seat. Every pilot should
  // see every other ship change on the same relaunch, with no renames.
  const count = await host.evaluate(() => {
    window.flight.refit({ name: 'Lead', ship: 2 })
    return window.inbound.control
  })
  await client.evaluate(() => window.flight.refit({ name: 'Lead', ship: 6 }))
  await wing.evaluate(() => window.guests.forEach(g => {
    const pilot = g.state.pilots[g.localId]
    g.setProfile({ name: 'Discarded', ship: pilot.team === 0 ? 2 : 6,
      upgrades: { hull: 1, cutter: 2, engine: 3, pulse: 0 } })
  }))
  await host.waitForFunction(n => window.inbound.control >= n + 39, count)
  const refitted = await host.evaluate(() => {
    const s = window.flight
    const names = s.state.pilots.map(p => p.name)
    const unchanged = s.state.pilots.every(p => p.ship !== 2 && p.ship !== 6)
    for (const p of s.state.pilots) {
      p.deaths++
      p.respawn = 1 / 60
    }
    const launches = s.advance(0.1, null, false).filter(e => e.kind === 'spawn')
    return { names, unchanged, launches: launches.length, pilots: s.state.pilots }
  })
  assert.ok(refitted.unchanged)
  assert.equal(refitted.launches, 40)
  for (const p of refitted.pilots) {
    assert.equal(p.ship, p.team === 0 ? 2 : 6)
    assert.equal(p.name, refitted.names[p.id])
    assert.equal(p.upgrades?.cutter, p.id % TEAM_SIZE ? 2 : 0)
  }
  await client.waitForFunction(expected => window.flight.state.pilots.every(p =>
    p.ship === expected[p.id].ship && p.upgrades?.cutter === expected[p.id].upgrades?.cutter), refitted.pilots)
  await wing.waitForFunction(expected => window.guests.every(g => g.state.pilots.every(p =>
    p.name === expected[p.id].name && p.ship === expected[p.id].ship
      && p.upgrades?.cutter === expected[p.id].upgrades?.cutter)), refitted.pilots)
  t.diagnostic('All 40 relaunches applied the latest choice to the correct pilot on every guest.')

  await finishSessionRound(host, client, wing)
  await client.evaluate(() => window.flight.setReady(true))
  await wing.evaluate(() => window.guests.forEach(g => g.setReady(true)))
  await host.waitForFunction(() => window.flight.readyCount === 39)
  await client.evaluate(() => window.flight.setReady(false))
  await host.waitForFunction(() => window.flight.readyCount === 38)
  await client.evaluate(() => window.flight.setReady(true))
  await host.waitForFunction(() => window.flight.readyCount === 39)
  await client.evaluate(() => window.flight.refit({ name: 'Scout', ship: 5 }))
  await host.waitForFunction(() => window.flight.readyCount === 38)
  const seed = await host.evaluate(() => {
    window.flight.rematch()
    return window.flight.state.seed
  })
  await client.waitForFunction(seed => window.flight.state.seed === seed, seed)
  await wing.waitForFunction(seed => window.guests.every(g => g.state.seed === seed && !g.waiting), seed)
  assert.equal(await client.evaluate(() => window.flight.pilot.ship), 5)
  assert.equal(await host.evaluate(() => window.flight.readyCount), 0)
  assert.equal(await host.evaluate(() => window.flight.guestCount), 39)
  await finishSessionRound(host, client, wing)
  await client.evaluate(() => window.flight.setReady(true))
  await host.waitForFunction(() => window.flight.readyCount === 1)
  await client.evaluate(() => window.flight.close())
  await host.waitForFunction(() => window.flight.guestCount === 38 && !window.flight.readyCount)
  assert.equal(await host.evaluate(() => window.flight.state.pilots.filter(p => !p.bot).length), 40)
  assert.deepEqual(errors, [])
  for (const page of [host, client, wing]) assert.deepEqual(await page.evaluate(() => window.closes), [])
  await host.evaluate(() => window.flight.close())
  await wing.waitForFunction(() => window.closes.length === 38)
})

// Inspect the native WebRTC counters. No overrides of the networking API or game code.
async function traffic(page: Page, peers = 1) {
  const cdp = await page.context().newCDPSession(page)
  try {
    const proto = await cdp.send('Runtime.evaluate', { expression: 'RTCPeerConnection.prototype' })
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId! })
    const stats = await cdp.send('Runtime.callFunctionOn', {
      objectId: objects.objectId,
      functionDeclaration: `async function () {
        const connected = Array.from(this).filter(p => p.connectionState === 'connected')
        const stats = await Promise.all(connected.map(p => p.getStats()))
        return stats.flatMap(report => [...report.values()]).filter(s => s.type === 'data-channel').map(s => ({
          label: s.label, sent: s.bytesSent, received: s.bytesReceived,
          messagesSent: s.messagesSent, messagesReceived: s.messagesReceived,
        }))
      }`,
      awaitPromise: true,
      returnByValue: true,
    })
    if (stats.exceptionDetails) throw new Error(stats.exceptionDetails.exception?.description ?? 'Missing WebRTC stats')
    const channels = stats.result.value as {
      label: string, sent: number, received: number, messagesSent: number, messagesReceived: number
    }[]
    assert.equal(channels.length, 2 * peers)
    return channels
  } finally { await cdp.detach() }
}

async function setupFlight(page: Page, invite = '') {
  return page.evaluate(async code => {
    const sessions = '/src/session.ts'
    const careers = '/src/economy/index.ts'
    const controls = '/tests/net-crew.ts'
    const field = '/src/sim/field.ts'
    const { Session } = await import(sessions) as typeof import('../src/session')
    const { Career } = await import(careers) as typeof import('../src/economy')
    const { pilotControls } = await import(controls) as typeof import('./net-crew')
    const { miningDistance } = await import(field) as typeof import('../src/sim/field')
    const career = window.career = new Career()
    await career.equip(code ? 4 : 0)
    window.closes = []
    const flight = window.flight = await Session.open(
      code ? 'join' : 'host', career.profile(code ? 'Dawn' : 'Dusk'), code,
      reason => window.closes.push(reason), new AbortController().signal,
      (state, id) => career.settle(state.seed, id, state.pilots[id].earned),
    )
    window.report = { events: {}, fractures: [0, 0], payouts: [0, 0], complete: false,
      elapsed: 0, retreat: [], frames: 0, clockReversals: 0 }
    const report = window.report
    let previous = performance.now()
    let lastClock = 0
    const steer = pilotControls(flight, code ? 13 : 42)
    window.timer = window.setInterval(() => {
      const now = performance.now()
      const dt = (now - previous) / 1000
      previous = now
      if (!window.started) return
      const { state } = flight
      const events = flight.advance(dt, steer(Math.floor(state.time / 17) % 3 === 2), false)
      report.frames++
      report.elapsed += dt
      if (state.time + 0.001 < lastClock && state.left) report.clockReversals++
      lastClock = state.time
      for (const event of events) {
        report.events[event.kind] = (report.events[event.kind] ?? 0) + 1
        if (event.kind === 'mine') report.fractures[state.pilots[event.actor].team]++
        if (event.cash) report.payouts[state.pilots[event.actor].team] += event.cash
        if (event.kind === 'spawn' && (event.actor === 0 || event.actor === 20)) {
          const p = state.pilots[event.actor]
          report.retreat.push({
            slot: p.id, time: event.time, gap: Math.round(miningDistance(p, state)), boost: p.deaths % 2 === 0,
          })
        }
      }
      if (!code) {
        for (const launch of report.retreat) {
          if (launch.flight == null && !miningDistance(state.pilots[launch.slot], state)) {
            launch.flight = Math.round((state.time - launch.time) * 100) / 100
          }
        }
      }
      career.settle(state.seed, flight.localId, flight.pilot.earned)
      report.complete = !state.left
      if (!state.left || window.closes.length || report.elapsed > 1860) clearInterval(window.timer)
    }, 16)
    return flight.code!
  }, invite)
}

function sample(page: Page) {
  return page.evaluate(() => {
    const { state, pilot } = window.flight
    const peers = state.pilots.filter(p => !p.bot)
    return {
      stamp: performance.timeOrigin + performance.now(),
      time: state.time, left: state.left, teamCash: state.teamCash, seed: state.seed, fractures: state.fractures,
      balance: window.career.credits, earned: pilot.earned, closes: window.closes,
      peers: peers.map(({ id, name, ship, earned, kills, mined, hotMined, lifeMined, deaths }) =>
        ({ id, name, ship, earned, kills, mined, hotMined, lifeMined, deaths })),
      allEarnings: state.pilots.map(p => p.earned),
    }
  })
}

test('normal-speed WebRTC round, reward settlement, return flights and same-room refit', {
  timeout: (MATCH_TIME + 150) * 1000,
  skip: !process.env.SUNDER_RTC_SOAK,
}, async t => {
  const { host, client, errors } = await browserPair(t)
  const code = await setupFlight(host)
  assert.equal(await setupFlight(client, code), code)
  await traffic(host)
  const pair = [host, client]
  const clocks: number[] = []
  const snapshots = []
  const start = Date.now()
  await mkdir('test-results', { recursive: true })
  const log = 'test-results/webrtc-' + start + '.json'
  await Promise.all(pair.map(page => page.evaluate(() => { window.started = true })))
  for (let i = 0; i < MATCH_TIME + 90; i++) {
    await new Promise(resolve => setTimeout(resolve, 1000))
    const [a, b] = await Promise.all(pair.map(sample))
    assert.deepEqual(errors, [])
    assert.deepEqual(a.closes, [])
    assert.deepEqual(b.closes, [])
    assert.equal(a.seed, b.seed)
    assert.equal(a.peers.length, 2)
    if (a.left && b.left) clocks.push(Math.abs((a.time - b.time) * 1000 - (a.stamp - b.stamp)))
    if (i % 15 === 0 || !a.left) {
      snapshots.push({ time: a.time, teamCash: a.teamCash, pilots: a.peers, clockMs: clocks.at(-1) })
      await writeFile(log, JSON.stringify({ seed: a.seed, snapshots }, null, 2))
    }
    if (!a.left && !b.left) break
  }
  // The result packet can arrive just before the guest's last animation tick.
  // Let the game consume the final events before comparing the two counters.
  await client.waitForFunction(() => window.report.complete)
  const [authority, guest] = await Promise.all(pair.map(sample))
  assert.equal(authority.left, 0)
  assert.equal(guest.left, 0)
  assert.deepEqual(guest.teamCash, authority.teamCash)
  assert.deepEqual(guest.fractures, authority.fractures)
  assert.deepEqual(guest.peers, authority.peers)
  assert.deepEqual(guest.allEarnings, authority.allEarnings)
  assert.ok(Math.max(...guest.teamCash) >= CASH_LIMIT || guest.time >= MATCH_TIME)
  assert.equal(authority.earned, authority.balance)
  assert.equal(guest.earned, guest.balance)
  const [a, b] = await Promise.all(pair.map(page => page.evaluate(() => window.report)))
  assert.deepEqual(a.events, b.events)
  assert.deepEqual(a.fractures, authority.fractures)
  assert.deepEqual(b.fractures, authority.fractures)
  assert.deepEqual(a.payouts, b.payouts)
  for (const [team, cash] of authority.teamCash.entries()) {
    const total = authority.allEarnings.slice(team * TEAM_SIZE, (team + 1) * TEAM_SIZE).reduce((a, b) => a + b, 0)
    // Both human pilots participated, one per team. Only the winning pilot
    // receives a personal award outside the team race.
    assert.equal(total, cash + (cash > authority.teamCash[1 - team] ? VICTORY_REWARD : 0))
    assert.ok(cash >= a.payouts[team])
    assert.equal((cash - a.payouts[team]) % ASSIST_REWARD, 0)
  }
  assert.equal(b.clockReversals, 0)
  for (const pilot of authority.peers) {
    assert.ok(pilot.mined > 0 && pilot.earned > 0)
    assert.ok(a.retreat.some(launch => launch.slot === pilot.id && launch.flight))
  }
  assert.ok(a.retreat.every(launch => launch.gap > 0 && (launch.flight == null || launch.flight > 2)))
  const channels = await traffic(host)
  const bytesPerSecond = Math.round(channels.reduce((n, c) => n + c.sent, 0) / a.elapsed)
  const inputBytesPerSecond = Math.round(channels.reduce((n, c) => n + c.received, 0) / a.elapsed)
  clocks.sort((a, b) => a - b)
  const drift = { medianMs: clocks[Math.floor(clocks.length / 2)], p95Ms: clocks[Math.floor(clocks.length * 0.95)], maxMs: clocks.at(-1) }
  assert.ok(drift.p95Ms < 350)
  assert.ok(Math.abs(a.elapsed - authority.time) < 3)
  const receipts = await Promise.all(pair.map((page, team) => page.evaluate(async team => {
    const { career, flight } = window
    const ship = 4 * team + 1
    const bought = await career.buy(ship)
    const equipped = await career.equip(ship)
    const upgraded = await career.upgrade(ship, 'engine')
    flight.refit(career.profile(flight.pilot.name))
    return { bought, equipped, upgraded, balance: career.credits }
  }, team)))
  assert.ok(receipts.every(r => r.bought && r.equipped && r.upgraded))
  await new Promise(resolve => setTimeout(resolve, 300))
  await host.evaluate(() => window.flight.rematch())
  await client.waitForFunction(seed => window.flight.state.seed !== seed, guest.seed)
  for (const page of pair) {
    const fresh = await page.evaluate(() => window.flight.state.pilots.filter(p => !p.bot))
    assert.deepEqual(fresh.map(p => p.ship), [1, 5])
    assert.ok(fresh.every(p => p.upgrades?.engine === 1 && p.earned === 0))
  }
  const result = { authority, guest, a, b, channels, drift, bytesPerSecond, inputBytesPerSecond, receipts, snapshots }
  await writeFile(log, JSON.stringify(result, null, 2))
  t.diagnostic(log + ' ' + JSON.stringify({ seconds: a.elapsed, teamCash: authority.teamCash, drift, bytesPerSecond, inputBytesPerSecond }))
  await client.evaluate(() => window.flight.close())
  await host.evaluate(() => window.flight.close())
})

function distribution(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b)
  const at = (fraction: number) => Number(sorted[Math.floor((sorted.length - 1) * fraction)]?.toFixed(3))
  return { p05: at(.05), median: at(.5), p95: at(.95), p99: at(.99), max: at(1) }
}

test('40 active WebRTC seats finish a normal round with matching cash, rewards and events', {
  timeout: (MATCH_TIME + 150) * 1000,
  skip: !process.env.SUNDER_RTC_FULL,
}, async t => {
  const { host, client, newPage, errors } = await browserPair(t)
  const pages = [host, client, await newPage(), await newPage()]
  const guests = TEAM_SIZE * 2 - 1
  const group = guests / (pages.length - 1)
  const join = (page: Page, code: string, start: number, size: number) =>
    page.evaluate(async ({ code, start, size }) => {
      const path = '/tests/net-crew.ts'
      const { openCrew } = await import(path) as typeof import('./net-crew')
      window.crew = await openCrew(code, start, size)
      return window.crew.code
    }, { code, start, size })
  const sampleRoom = (page: Page) => page.evaluate(() => window.crew.sample())
  const code = await join(host, '', 0, 1)
  const botSeats = [(await sampleRoom(host)).bots]
  for (const [i, page] of pages.slice(1).entries()) {
    assert.equal(await join(page, code, 1 + i * group, group), code)
    botSeats.push((await sampleRoom(host)).bots)
  }
  assert.deepEqual(botSeats, [39, 26, 13, 0])
  await Promise.all(pages.map(page => page.waitForFunction(() =>
    window.crew.flights.every(s => s.waiting && s.state.pilots.every(p => !p.bot)))))
  await traffic(host, guests)
  const preflight = await Promise.all(pages.map(page => page.evaluate(() =>
    window.crew.flights.map(s => ({ name: s.pilot.name, ship: s.pilot.ship, time: s.state.time, waiting: s.waiting })))))
  assert.ok(preflight.flat().every(s => s.waiting && s.time === 0))
  assert.ok(preflight.flat().every(s => s.ship === 0 || s.ship === 4))
  const joined = await host.evaluate(() => window.crew.flights[0].guestCount)
  assert.equal(joined, guests)
  const clocks: number[] = []
  const snapshots = []
  const log = 'test-results/webrtc-full-room-' + Date.now() + '.json'
  await mkdir('test-results', { recursive: true })
  await host.evaluate(() => window.crew.flights[0].start())
  await Promise.all(pages.map(page => page.evaluate(() => window.crew.run())))
  for (let i = 0; i < MATCH_TIME + 90; i++) {
    await new Promise(resolve => setTimeout(resolve, 1000))
    const [main, ...others] = await Promise.all(pages.map(sampleRoom))
    assert.deepEqual(errors, [])
    assert.deepEqual([main, ...others].flatMap(p => p.closes), [])
    assert.equal(main.bots, 0)
    const time = main.clocks[0]
    if (!main.stopped) {
      for (const page of others) for (const clock of page.clocks) {
        clocks.push(Math.abs((time - clock) * 1000 - (main.stamp - page.stamp)))
      }
    }
    if (i % 15 === 0 || main.stopped) {
      snapshots.push({ time, teamCash: main.teamCash, miners: main.miners, shooters: main.shooters,
        orders: [main, ...others].reduce((n, p) => n + p.orders, 0), oreChanges: main.oreChanges,
        clockMs: distribution(clocks.slice(-guests)) })
      await writeFile(log, JSON.stringify({ botSeats, snapshots }, null, 2))
    }
    if (main.stopped && others.every(p => p.stopped)) break
  }
  const reports = await Promise.all(pages.map(page => page.evaluate(() => window.crew.report())))
  const channels = await traffic(host, guests)
  await writeFile(log, JSON.stringify({ botSeats, snapshots, reports, channels }))
  const seats = reports.flatMap(report => report.sessions).sort((a, b) => a.id - b.id)
  const { seed, teamCash, fractures, pilots, mines, kills, pulses, events } = seats[0]
  const elapsed = reports[0].timing.elapsed
  const time = snapshots.at(-1)!.time
  const driftMs = distribution(clocks)
  assert.deepEqual(errors, [])
  assert.equal(seats.length, TEAM_SIZE * 2)
  assert.ok(Math.max(...teamCash) >= CASH_LIMIT || time >= MATCH_TIME)
  assert.ok(Math.abs(time - elapsed) < 3)
  assert.ok(driftMs.p95 < 350)
  for (const [id, seat] of seats.entries()) {
    assert.equal(seat.id, id)
    assert.equal(seat.seed, seed)
    assert.equal(seat.left, 0)
    assert.equal(seat.timing.clockReversals, 0)
    assert.deepEqual(seat.teamCash, teamCash)
    assert.deepEqual(seat.fractures, fractures)
    assert.deepEqual(seat.events, events)
    assert.deepEqual(seat.pulses, pulses)
    assert.deepEqual(seat.mines, mines)
    assert.deepEqual(seat.kills, kills)
    assert.deepEqual(seat.pilots, pilots)
    assert.deepEqual(seat.ore, seats[0].ore)
  }
  const settled = reports.flatMap(r => r.finalCash).sort((a, b) => a[0] - b[0])
  assert.deepEqual(settled, pilots.slice(1).map(p => [p.id, p.earned]))
  const { rocks, beforeResult, trips, oreChanges } = reports[0]
  assert.ok(oreChanges > 0)
  for (const guest of reports.slice(1)) {
    assert.equal(guest.rocks.length, rocks.length)
    for (const rock of rocks) {
      const copy = guest.rocks[rock.id]
      assert.equal(copy.rare, rock.rare)
      assert.equal(copy.parent, rock.parent)
      assert.equal(!!copy.respawn, !!rock.respawn)
      if (!rock.respawn) assert.ok(distanceSq(copy.pos, rock.pos) < 0.01)
    }
  }
  // An asteroid can return with different ore before the end of the round.
  for (const [, target, value, hot, rare] of mines) {
    assert.equal(typeof rare, 'boolean')
    assert.equal(value, mineReward({ ...rocks[target], rare }, hot))
  }
  const minedBeforeRotation = mines.filter(([, target, , , rare]) => rare !== rocks[target].rare).length
  assert.ok(minedBeforeRotation > 0)
  assert.equal(mines.length, events.mine)
  assert.equal(kills.length, events.kill)
  assert.equal(new Set(pilots.map(p => p.name)).size, pilots.length)
  for (const team of [0, 1]) {
    const wing = pilots.filter(p => p.team === team)
    assert.equal(wing.length, TEAM_SIZE)
    assert.equal(wing.reduce((sum, p) => sum + p.mined, 0), fractures[team])
  }
  const lastMines = mines.slice(beforeResult.mines)
  const lastKills = kills.slice(beforeResult.kills)
  const results = pilots.map(p => {
    assert.equal(p.bot, false)
    const cuts = mines.filter(([id]) => id === p.id)
    assert.equal(cuts.length, p.mined)
    assert.equal(cuts.filter(c => c[3]).length, p.hotMined)
    assert.ok(pulses[p.id] > 0 && p.mined > 0)
    // Every pilot participated. Isolate the last frame so a missed victory
    // payment cannot pass as 40 fewer assists over the whole match.
    const victory = teamCash[p.team] > teamCash[1 - p.team] ? VICTORY_REWARD : 0
    const finalCuts = lastMines.filter(([id]) => id === p.id)
    const finalMining = finalCuts.reduce((sum, cut) => sum + cut[2], 0)
    const finalBounty = lastKills.reduce((sum, k) => sum + (k[0] === p.id ? k[2] : 0), 0)
    const lastAssists = (p.earned - beforeResult.earned[p.id] - victory - finalMining - finalBounty) / ASSIST_REWARD
    assert.ok(Number.isInteger(lastAssists) && lastAssists >= 0 && lastAssists <= lastMines.length - finalCuts.length)
    const mining = cuts.reduce((sum, cut) => sum + cut[2], 0)
    const rare = cuts.filter(c => c[4]).length
    const chips = cuts.filter(c => rocks[c[1]].parent !== undefined).length
    const targets = kills.filter(([id, victim]) => id === p.id && id !== victim)
    assert.equal(targets.length, p.kills)
    const bounties = targets.reduce((sum, k) => sum + k[2], 0)
    const assists = (p.earned - mining - victory - bounties) / ASSIST_REWARD
    assert.ok(Number.isInteger(assists) && assists >= 0 && assists <= mines.length - p.mined)
    // A wallet spends real earnings. Neither a purchase nor a later
    // relaunch may change the pilot's earnings or the team total.
    const { order, balance, timing } = seats[p.id]
    const starter = 4 * p.team
    const base = sanitizeUpgrades(undefined)
    const upgraded = order ? { ...base, [order.part]: 1 } : base
    assert.equal(balance + (order?.spent ?? 0), p.earned)
    if (order) {
      assert.equal(order.spent, shipPrice(order.ship) + upgradePrice(0))
      assert.ok(order.earned >= order.spent && order.earned <= p.earned - victory)
    }
    let refittedAt = 0
    for (const trip of trips) {
      if (trip.id !== p.id) continue
      if (order && !refittedAt && trip.upgrades?.[order.part]) {
        assert.ok(trip.deaths > order.deaths || (trip.deaths === order.deaths && order.respawning))
        refittedAt = trip.time
      }
      assert.equal(trip.ship, refittedAt ? order!.ship : starter)
      assert.deepEqual(trip.upgrades, refittedAt ? upgraded : base)
    }
    assert.equal(p.ship, refittedAt ? order!.ship : starter)
    assert.deepEqual(p.upgrades, refittedAt ? upgraded : base)
    return { ...p, mining, rare, chips, bounties, assists, victory, pulses: pulses[p.id], ...timing,
      order, balance, refittedAt }
  })
  for (const [team, cash] of teamCash.entries()) {
    assert.equal(results.filter(p => p.team === team).reduce((sum, p) => sum + p.earned - p.victory, 0), cash)
  }
  assert.ok(results.some(p => p.rare) && results.some(p => p.chips) && results.some(p => p.bounties))
  const orders = results.filter(p => p.order).length
  const refits = results.filter(p => p.refittedAt).length
  assert.ok(refits > 0 && results.some(p => p.refittedAt && shipPrice(p.ship) > 0))
  assert.equal(trips.length, events.spawn)
  assert.ok(trips.every(r => r.gap > 0 && (r.flight == null || r.flight > 2)))
  const live = channels.filter(s => s.label === 'live')
  assert.equal(live.length, guests)
  assert.ok(live.every(s => s.messagesSent > time * 10 && s.messagesReceived > time * 8))
  const sent = channels.reduce((n, c) => n + c.sent, 0)
  const received = channels.reduce((n, c) => n + c.received, 0)
  // Keep the original data channel counters and round reports separate from
  // the readiness exchange and the first live frames of the next round.
  await Promise.all(pages.slice(1).map(page =>
    page.evaluate(() => window.crew.flights.forEach(s => s.setReady(true)))))
  await host.waitForFunction(n => window.crew.flights[0].readyCount === n, guests)
  const rematch = await host.evaluate(() => {
    const [session] = window.crew.flights
    const readyBefore = session.readyCount
    session.rematch()
    let then = performance.now()
    window.timer = window.setInterval(() => {
      const now = performance.now()
      session.advance((now - then) / 1000, null, false)
      then = now
    }, 16)
    return { seed: session.state.seed, guests: session.guestCount, readyBefore, readyAfter: session.readyCount }
  })
  assert.notEqual(rematch.seed, seed)
  assert.equal(rematch.guests, guests)
  assert.equal(rematch.readyAfter, 0)
  await Promise.all(pages.map(page => page.waitForFunction(seed => window.crew.flights.every(s =>
    s.state.seed === seed && s.state.time > 0 && !s.waiting), rematch.seed)))
  await host.evaluate(() => clearInterval(window.timer))
  for (const [i, page] of pages.entries()) {
    const next = reports[i].sessions.map(({ order }, j) => {
      const { name, ship } = preflight[i][j]
      return { name, ship: order?.ship ?? ship, part: order?.part }
    })
    assert.ok(await page.evaluate(({ next, code }) => window.crew.flights.every((s, j) => {
      const { name, ship, part } = next[j]
      return s.code === code && s.pilot.name === name && s.pilot.ship === ship &&
        (!part || s.pilot.upgrades?.[part] === 1) && s.state.pilots.every(p => !p.bot && !p.earned && !p.lifeMined) &&
        s.state.teamCash.every(n => n === 0)
    }), { next, code }))
    assert.deepEqual((await sampleRoom(page)).closes, [])
  }
  assert.deepEqual(errors, [])
  const result = {
    protocolVersion: VERSION, seed, botSeats, teamCash, fractures, time, elapsed, driftMs,
    preflight: { joined, waitingAtZero: preflight.flat().length }, rematch,
    clockSamples: clocks.length, pages: reports.map(r => ({ seats: r.sessions.length, ...r.timing })),
    events, results, confirmedGuestRewards: settled.length,
    oreChanges, minedBeforeRotation, orders, refits,
    returns: {
      gapMeters: distribution(trips.map(t => t.gap)), unfinished: trips.filter(t => t.flight == null).length,
      boostSeconds: distribution(trips.filter(t => t.flight && t.boost).map(t => t.flight!)),
      thrustSeconds: distribution(trips.filter(t => t.flight && !t.boost).map(t => t.flight!)),
    },
    traffic: {
      sent, received, hostBytesPerSecondOut: Math.round(sent / elapsed),
      hostBytesPerSecondIn: Math.round(received / elapsed),
      snapshotsPerGuest: distribution(live.map(s => s.messagesSent)),
      inputsFromGuest: distribution(live.map(s => s.messagesReceived)),
    },
    snapshots,
  }
  await writeFile(log, JSON.stringify(result, null, 2))
  t.diagnostic(log + ' ' + JSON.stringify({ teamCash, time, driftMs, events, traffic: result.traffic }))
  for (const page of pages.slice(1)) await page.evaluate(() => window.crew.close())
  await host.evaluate(() => window.crew.close())
})

test('real WebRTC controls and payouts under delayed, jittered and dropped deliveries', {
  skip: !process.env.SUNDER_RTC_LATENCY,
  timeout: 200000,
}, async t => {
  const { host, client, errors } = await browserPair(t)
  const peers = [host, client]
  const results = '.local/webrtc-conditions-' + Date.now()
  await mkdir(results, { recursive: true })
  const profiles: Conditions[] = [
    { delay: 0, jitter: 0, loss: 0 },
    { delay: 25, jitter: 5, loss: .01 },
    { delay: 60, jitter: 15, loss: .03 },
    { delay: 110, jitter: 35, loss: .1 },
  ]
  for (const profile of profiles) {
    const open = (page: Page, code = '') => page.evaluate(async ({ profile, code }) => {
      const path = '/tests/net-conditions.ts'
      const { trial } = await import(path) as typeof import('./net-conditions')
      window.networkTrial = await trial(profile, code)
      return window.networkTrial.code
    }, { profile, code })
    const code = await open(host)
    assert.equal(await open(client, code), code)
    const start = Date.now() + 300
    await Promise.all(peers.map(page => page.evaluate(time => window.networkTrial.run(time), start)))
    await Promise.all(peers.map(page => page.waitForFunction(() => window.networkTrial.stopped, null, { timeout: 35000 })))
    const [a, b] = await Promise.all(peers.map(page => page.evaluate(() => window.networkTrial.report())))
    const channels = await traffic(host)
    const { frames } = b
    let stall = 0, maxStall = 0
    for (const f of frames) {
      stall = f.stalled ? stall + f.dt * 1000 : 0
      maxStall = Math.max(maxStall, stall)
    }
    const contested = a.mines.filter(e => e.target === a.seam.id)
    const summary = {
      profile, channels, teamCash: a.teamCash, balances: [a.balance, b.balance], finisher: contested[0]?.actor,
      mining: contested[0]?.cash, bounty: a.kills.find(e => e.actor === 0 && e.target === -22)?.cash,
      winner: a.teamCash[0] === a.teamCash[1] ? null : a.teamCash[0] > a.teamCash[1] ? 0 : 1,
      delayToHost: distribution(a.network.delayMs), delayToGuest: distribution(b.network.delayMs),
      drops: [a.network.dropped, b.network.dropped], sent: [a.network.live, b.network.live],
      gaps: distribution(b.network.gapsMs), clockLagMs: distribution(frames.map(f => f.lag)),
      dtMs: distribution(frames.map(f => f.dt * 1000)), frameCount: frames.length, maxStall,
      stalled: frames.filter(f => f.stalled).length, position: distribution(frames.map(f => f.position)),
      angle: distribution(frames.map(f => f.degrees)),
      firstBoostSpeed: frames[0]?.speed,
      duringTurn: distribution(frames.filter(f => f.keys.some(key => key.startsWith('Arrow'))).map(f => f.degrees)),
      remoteRatio: distribution(frames.flatMap(f => f.remoteRatio === undefined ? [] : [f.remoteRatio])),
      launchGap: [a.launchGap, b.launchGap], returnSeconds: [a.flightSeconds, b.flightSeconds],
    }
    await writeFile(results + '/' + profile.delay + '.json', JSON.stringify({ summary, host: a, guest: b }))
    t.diagnostic(results + '/' + profile.delay + '.json ' + JSON.stringify({
      position95: summary.position.p95, angle95: summary.angle.p95, maxStall, balances: summary.balances,
    }))
    assert.deepEqual(errors, [])
    assert.deepEqual(a.errors, [])
    assert.deepEqual(b.errors, [])
    assert.equal(a.left, 0)
    assert.equal(b.left, 0)
    assert.equal(b.backwardsClock, 0)
    assert.deepEqual(a.events, b.events)
    assert.deepEqual(a.teamCash, b.teamCash)
    assert.deepEqual(a.fractures, b.fractures)
    assert.deepEqual(a.pilots, b.pilots)
    const award = (e: GameEvent) => [e.actor, e.target, e.hot, e.rare, e.cash]
    assert.deepEqual(a.mines.map(award), b.mines.map(award))
    assert.deepEqual(a.kills.map(award), b.kills.map(award))
    assert.equal(contested.length, 1)
    assert.equal(contested[0].hot, false)
    assert.equal(contested[0].rare, true)
    assert.equal(b.seam.rare, true)
    assert.equal(summary.mining, mineReward(b.seam, false))
    assert.equal(summary.bounty, a.expectedBounty)
    assert.ok(summary.finisher === 0 || summary.finisher === TEAM_SIZE)
    const totals = summary.finisher === 0 ? [summary.mining, ASSIST_REWARD] : [ASSIST_REWARD, summary.mining]
    totals[0] += a.expectedBounty
    assert.deepEqual([a.beforeResult, b.beforeResult], totals)
    const expected = totals.map((cash, team) => cash + (team === summary.winner ? VICTORY_REWARD : 0))
    assert.deepEqual(summary.balances, expected)
    assert.deepEqual([a.pilots[0].earned, a.pilots[TEAM_SIZE].earned], expected)
    assert.equal(a.pilots[0].kills, 1)
    assert.equal(a.pilots[20].deaths, 1)
    assert.ok(a.launchGap > 0 && b.launchGap > 0 && a.flightSeconds > 4 && b.flightSeconds > 4)
    assert.ok(frames.length > 300 && frames.some(f => f.speed > 150))
    assert.ok(frames[0].speed > 0, 'boost should respond on the first frame after relaunch')
    if (profile.delay) {
      assert.ok(summary.delayToGuest.median > profile.delay - profile.jitter - 1)
      assert.ok(summary.delayToHost.median > profile.delay - profile.jitter - 1)
      assert.ok(summary.drops.every(count => count > 0))
    }
    await client.evaluate(() => window.networkTrial.close())
    await host.evaluate(() => window.networkTrial.close())
    if (profile !== profiles.at(-1)) await Promise.all(peers.map(page => page.goto(page.url())))
  }
})
