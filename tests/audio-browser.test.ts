import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { ASSIST_REWARD, bounty, MINE_REWARD, VICTORY_REWARD } from '../src/fleet'

const options = {
  timeout: 30_000,
  skip: !process.env.SUNDER_AUDIO_TEST,
}

async function audioPage(t: TestContext) {
  const vite = await createServer({
    configFile: false,
    cacheDir: '.local/audio-test-vite',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    optimizeDeps: { include: ['three'] },
    logLevel: 'error',
  })
  t.after(() => vite.close())
  await vite.listen()
  const browser = await chromium.launch({ args: ['--disable-gpu', '--disable-webgl'] })
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.route('**/audio.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>',
  }))
  await page.goto(vite.resolvedUrls!.local[0] + 'tests/audio.html')
  return page
}

test('sustained pulses get quieter on a rock and recover on a rival ship', options, async t => {
  const page = await audioPage(t)
  const { levels, rocks, ships } = await page.evaluate(async () => {
    const { Simulation, idleInput } = await import('../src/sim/index.ts')
    const { FlightMix } = await import('../src/audio/flight.ts')
    const { Soundstage, splitBank } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const settings = { ...loadPreferences().settings, cockpit: true, music: 0 }
    const rate = 32000
    const context = new OfflineAudioContext(2, 8 * rate, rate)
    const bytes = await (await fetch('/src/audio/orbit.flac')).arrayBuffer()
    const clips = splitBank(context, await context.decodeAudioData(bytes))
    const mix = new FlightMix(new Soundstage(context, clips))
    const sim = new Simulation(6214)
    const { state } = sim
    const localId = sim.join({ name: 'Pilot', ship: 0 })
    const rivalId = sim.join({ name: 'Rival', ship: 7 })
    const pilot = state.pilots[localId]
    for (const other of state.pilots) if (other.bot) other.respawn = 20
    for (const rock of state.rocks) if (rock.id !== 0) rock.respawn = 20
    state.pilots[rivalId].pos = { ...pilot.pos, x: pilot.pos.x - 60, z: pilot.pos.z - 100 }

    // Let the launch sound finish. Hold the trigger through the turn.
    let rocks = 0, ships = 0
    let render: Promise<AudioBuffer> | undefined
    const dt = 1 / 60
    for (let frame = 0; frame < 8 * 60; frame++) {
      const input = idleInput(pilot)
      if (frame >= 2.5 * 60) input.fire = 2
      if (frame >= 5.8 * 60) {
        const half = Math.atan2(60, 100) / 2
        input.rot = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }
      }
      sim.input(localId, input)
      const events = sim.step(dt)
      for (const e of events) {
        if (e.kind !== 'pulse' || e.actor !== localId) continue
        if (e.target === 0) rocks++
        if (e.target === -rivalId - 2) ships++
      }
      mix.play({ state, localId, events, dt, settings, paused: false })
      const hold = frame + 1 < 8 * 60 ? context.suspend((frame + 1) * dt) : null
      if (!render) render = context.startRendering()
      else await context.resume()
      if (hold) await hold
    }

    const audio = await render!
    const levels = [2.5, 4.9, 7.1].map(start => {
      let sum = 0
      for (let ch = 0; ch < 2; ch++) {
        const samples = audio.getChannelData(ch)
        for (let i = 0; i < 0.9 * rate; i++) sum += samples[Math.round(start * rate) + i] ** 2
      }
      return 10 * Math.log10(sum / (2 * 0.9 * rate))
    })
    return { levels, rocks, ships }
  })

  assert.ok(rocks >= 15 && ships >= 9, `Unexpected pulse targets: ${rocks} rock, ${ships} ship`)
  const [opening, sustained, combat] = levels
  assert.ok(levels.every(Number.isFinite), 'Expected audible output in all three windows')
  assert.ok(opening - sustained > 4, `Rock pulses did not fade enough. Levels in dBFS: ${levels}`)
  assert.ok(combat - sustained > 4, `Ship hits did not recover. Levels in dBFS: ${levels}`)
})

test('a late packet plays only its latest pulse and keeps the sustained-fire fade', options, async t => {
  const page = await audioPage(t)
  const result = await page.evaluate(async () => {
    const { Simulation, idleInput } = await import('../src/sim/index.ts')
    const { seededRandom } = await import('../src/sim/field.ts')
    const { FlightMix } = await import('../src/audio/flight.ts')
    const { Soundstage, splitBank } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const settings = { ...loadPreferences().settings, music: 0 }
    const sim = new Simulation(6214)
    const localId = sim.join({ name: 'Pilot', ship: 0 })
    const { state } = sim
    for (const p of state.pilots) if (p.bot) p.respawn = 20
    for (const rock of state.rocks) rock.respawn = 20
    const dt = 1 / 60
    const shots: import('../src/types').GameEvent[] = []
    sim.input(localId, { ...idleInput(state.pilots[localId]), fire: 2 })
    for (let i = 0; i < 145; i++) shots.push(...sim.step(dt).filter(e => e.kind === 'pulse'))

    const decoder = new OfflineAudioContext(1, 1, 32000)
    const bytes = await (await fetch('/src/audio/orbit.flac')).arrayBuffer()
    const clips = splitBank(decoder, await decoder.decodeAudioData(bytes))
    const renders = []
    // The fourth shot is still at full volume. Check both channels so a
    // stale shot from the other side cannot pass by matching the loudness.
    for (const events of [shots.slice(0, 4), [shots[3]], shots, shots.slice(-1)]) {
      Math.random = seededRandom(42)
      const context = new OfflineAudioContext(2, 9600, 32000)
      const stage = new Soundstage(context, clips)
      stage.master.disconnect()
      stage.flight.connect(context.destination)
      stage.flight.gain.value = 1
      new FlightMix(stage).play({ state, localId, dt, settings, events, paused: false })
      const audio = await context.startRendering()
      renders.push([...audio.getChannelData(0), ...audio.getChannelData(1)])
    }
    const [batch, fourth, long, single] = renders
    return {
      count: shots.length,
      same: batch.every((v, i) => Math.abs(v - fourth[i]) < 0.00001),
      energy: [long, single].map(samples => samples.reduce((sum, v) => sum + v * v, 0)),
    }
  })
  assert.ok(result.count >= 13)
  assert.ok(result.same, 'Four delayed pulses should sound like the fourth alone')
  assert.ok(result.energy[0] < result.energy[1] / 2, 'The fade must count all missed pulses in the batch')
})

// Measure a single pitch in a short section of the 32 kHz sound bank.
function toneLevel(samples: number[], hz: number) {
  let x = 0, y = 0
  for (let i = 0; i < samples.length; i++) {
    const angle = 2 * Math.PI * hz * i / 32000
    x += samples[i] * Math.cos(angle)
    y += samples[i] * Math.sin(angle)
  }
  return Math.hypot(x, y) / samples.length
}

test('a personal cash increase sounds once, even when the award event arrives later', options, async t => {
  const page = await audioPage(t)
  const { earned, levels } = await page.evaluate(async () => {
    const { CASH_LIMIT, isBig } = await import('../src/fleet.ts')
    const { Simulation, idleInput } = await import('../src/sim/index.ts')
    const { FlightMix } = await import('../src/audio/flight.ts')
    const { Soundstage, splitBank } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const settings = { ...loadPreferences().settings, music: 0 }
    const rate = 32000
    const context = new OfflineAudioContext(1, 10 * rate, rate)
    const bytes = await (await fetch('/src/audio/orbit.flac')).arrayBuffer()
    const stage = new Soundstage(context, splitBank(context, await context.decodeAudioData(bytes)))
    // Measure the actual receipt signal without music, debris or engine noise.
    stage.master.disconnect()
    stage.payout.connect(context.destination)
    const mix = new FlightMix(stage)
    const sim = new Simulation(6214)
    const localId = sim.join({ name: 'Pilot', ship: 0 })
    const mateId = sim.join({ name: 'Crew', ship: 0 })
    const rivalId = sim.join({ name: 'Rival', ship: 4 })
    const { state } = sim
    for (const p of state.pilots) if (p.bot) p.respawn = 20
    for (const r of state.rocks) r.respawn = 20
    const pilot = state.pilots[localId], mate = state.pilots[mateId], rival = state.pilots[rivalId]
    const rock = state.rocks.find(r => r.parent === undefined && !isBig(r))!
    rock.pos = { x: 0, y: 0, z: 0 }
    rock.rare = false
    state.clusters.fill({ x: 420, y: 0, z: 0 })
    pilot.pos = { ...rock.pos, z: 120 }
    mate.pos = { ...rock.pos, z: -120 }
    mate.rot = { x: 0, y: 1, z: 0, w: 0 }
    rival.pos = { ...rock.pos, x: 200 }
    const dt = 1 / 30
    let render: Promise<AudioBuffer> | undefined
    let late: import('../src/types').GameEvent[] = []
    for (let tick = 0; tick < 300; tick++) {
      const mine = idleInput(pilot), other = idleInput(mate)
      // Tick 117 schedules a bell just before pause. Even a quick resume
      // must clear it as well as the assist earned inside the menu.
      if ([6, 42, 84, 117, 120, 198].includes(tick)) {
        rock.respawn = 0
        rock.hp = tick === 84 || tick === 120 ? 3 : 1
        if (tick !== 6) mine.fire = 1
      }
      // A teammate gets a solo last hit, then two last hits after our cut.
      if ([6, 85, 121].includes(tick)) other.fire = 1
      if (tick === 156) {
        rival.pos = { ...rock.pos }
        rival.hull = 1
        rival.shield = 0
        mine.fire = 2
      }
      if (tick === 198) state.teamCash[pilot.team] = CASH_LIMIT - 1
      sim.input(localId, mine)
      sim.input(mateId, other)
      const events = sim.step(dt)
      if (tick === 42) late = events.splice(0)
      if (tick === 61) events.push(...late)
      const paused = tick >= 118 && tick <= 124
      mix.play({ state, localId, dt, settings, events, paused })
      if (tick === 255) {
        // Rejoin a winning team with no personal contribution. The result
        // melody still plays, but the new seat earns no cash.
        mix.menu(settings)
        const idle = new Simulation(state.seed)
        const id = idle.join({ name: 'New pilot', ship: 0 })
        idle.state.teamCash[pilot.team] = CASH_LIMIT
        idle.step(dt)
        mix.play({ state: idle.state, localId: id, dt, settings, events: [], paused: false })
      }
      const hold = tick < 299 ? context.suspend((tick + 1) * dt) : null
      if (!render) render = context.startRendering()
      else await context.resume()
      if (hold) await hold
    }
    const samples = (await render!).getChannelData(0)
    // The final cut and the personal win bonus should each make a sound.
    const windows = [[0, 1.25], [1.4, 1.95], [2.12, 2.73], [2.84, 3.48],
      [3.95, 5.15], [5.2, 5.98], [6.6, 7.07], [7.13, 7.67], [8.5, 9.95]]
    const levels = windows.map(([from, to]) => {
      let peak = 0
      for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) peak = Math.max(peak, Math.abs(samples[i]))
      return peak
    })
    return { earned: pilot.earned, levels }
  })
  assert.equal(earned, 3 * MINE_REWARD + 2 * ASSIST_REWARD + bounty({ lifeMined: 0 }) + VICTORY_REWARD)
  const [team, mine, late, assist, paused, kill, finalCut, win, idle] = levels
  assert.ok([mine, assist, kill, finalCut, win].every(peak => peak > 0.06), `Missing payout: ${levels}`)
  assert.ok([team, late, paused, idle].every(peak => peak < 0.009), `Unexpected payout: ${levels}`)
})

test('rapid peer payments ring separately and shield warnings take priority', options, async t => {
  const page = await audioPage(t)
  const windows = await page.evaluate(async () => {
    const { Simulation } = await import('../src/sim/index.ts')
    const { MINE_REWARD } = await import('../src/fleet.ts')
    const { FlightMix } = await import('../src/audio/flight.ts')
    const { Soundstage, splitBank } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const settings = { ...loadPreferences().settings, music: 0 }
    const rate = 32000
    const context = new OfflineAudioContext(1, 5 * rate, rate)
    const bytes = await (await fetch('/src/audio/orbit.flac')).arrayBuffer()
    const stage = new Soundstage(context, splitBank(context, await context.decodeAudioData(bytes)))
    stage.master.disconnect()
    stage.payout.connect(context.destination)
    const mix = new FlightMix(stage)
    const sim = new Simulation(6214)
    const localId = sim.join({ name: 'Pilot', ship: 0 })
    const rivalId = sim.join({ name: 'Rival', ship: 4 })
    const { state } = sim
    const pilot = state.pilots[localId]
    const dt = 1 / 30
    let render: Promise<AudioBuffer> | undefined
    for (let tick = 0; tick <= 128; tick++) {
      // Guest snapshots can supply two payments before the first bell.
      if ([6, 11, 45, 84, 120].includes(tick)) pilot.earned += MINE_REWARD
      if ([50, 89, 125].includes(tick)) pilot.shield = 14
      if ([75, 110].includes(tick)) pilot.shield = 60
      const events: import('../src/types').GameEvent[] = []
      if (tick === 56) {
        pilot.shield = 0
        events.push({ kind: 'shield', actor: rivalId, target: -localId - 2, pos: pilot.pos, radius: 1, time: tick * dt })
      }
      if (tick === 128) mix.menu(settings)
      else mix.play({ state, localId, dt, settings, events, paused: false })
      const hold = tick < 128 ? context.suspend((tick + 1) * dt) : null
      if (!render) render = context.startRendering()
      else await context.resume()
      if (hold) await hold
    }
    const signal = (await render!).getChannelData(0)
    return [0.51, 0.76, 1.82, 2, 2.2, 3.3, 4.5].map(t => Array.from(signal.subarray(t * rate, (t + 0.06) * rate)))
  })
  // The second rapid payment uses F. The other strikes use E flat.
  const levels = windows.map((x, i) => toneLevel(x, i === 1 ? 1397 : 1245))
  const [first, second, warning, crack, afterBreak, escaped, exit] = levels
  assert.ok([first, second, afterBreak, escaped].every(x => x > 0.01), `Missing register tone: ${levels}`)
  assert.ok([warning, crack, exit].every(x => x < 0.003), `Unexpected register tone: ${levels}`)
})

test('practice pays all four simulated rewards audibly without adding career earnings', options, async t => {
  const page = await audioPage(t)
  const result = await page.evaluate(async () => {
    const { TutorialFlight } = await import('../src/tutorial/flight.ts')
    const { idleInput } = await import('../src/sim/index.ts')
    const { FlightMix } = await import('../src/audio/flight.ts')
    const { Soundstage, splitBank } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const settings = { ...loadPreferences().settings, music: 0 }
    const rate = 32000
    const context = new OfflineAudioContext(1, 55 * rate, rate)
    const bytes = await (await fetch('/src/audio/orbit.flac')).arrayBuffer()
    const stage = new Soundstage(context, splitBank(context, await context.decodeAudioData(bytes)))
    stage.master.disconnect()
    stage.payout.connect(context.destination)
    const mix = new FlightMix(stage)
    const lesson = new TutorialFlight({ name: 'Pilot', ship: 0 })
    const { pilot, state, localId, progress } = lesson
    const dt = 0.1
    const awards: number[] = []
    let revision = lesson.revision
    let render: Promise<AudioBuffer> | undefined
    for (let frame = 0; frame < 550; frame++) {
      if (lesson.revision !== revision) {
        lesson.resetObjective()
        revision = lesson.revision
      }
      const input = idleInput(pilot)
      if (progress.stage === 'return') {
        input.boost = true
        input.forward = 1
      } else input.fire = progress.stage === 'duel' ? 2 : 1
      const events = lesson.advance(dt, input, false)
      if (events.some(e => e.cash && e.actor === localId)) awards.push(stage.now)
      mix.play({ state, localId, settings, dt, paused: false, events, tutorial: progress })
      const last = frame === 549 || lesson.done
      const hold = last ? null : context.suspend((frame + 1) * dt)
      if (!render) render = context.startRendering()
      else await context.resume()
      if (hold) await hold
      if (last) break
    }
    const samples = (await render!).getChannelData(0)
    const levels = awards.map(start => {
      let peak = 0
      for (let i = Math.round(start * rate); i < (start + 0.8) * rate; i++) peak = Math.max(peak, Math.abs(samples[i]))
      return peak
    })
    return { done: lesson.done, earned: pilot.earned, levels }
  })
  assert.ok(result.done)
  assert.equal(result.earned, 0)
  assert.equal(result.levels.length, 4)
  assert.ok(result.levels.every(peak => peak > 0.06), `Missing practice payment: ${result.levels}`)
})

test('only the pilot who loses a shield hears the falling tone', options, async t => {
  const page = await audioPage(t)
  const { victims, localId, rivalId, tails } = await page.evaluate(async () => {
    const { Simulation, idleInput } = await import('../src/sim/index.ts')
    const { FlightMix } = await import('../src/audio/flight.ts')
    const { Soundstage, splitBank } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const { settings } = loadPreferences()
    const rate = 32000
    const context = new OfflineAudioContext(1, 3 * rate, rate)
    const bytes = await (await fetch('/src/audio/orbit.flac')).arrayBuffer()
    const stage = new Soundstage(context, splitBank(context, await context.decodeAudioData(bytes)))
    stage.master.disconnect()
    stage.flight.connect(context.destination)
    const mix = new FlightMix(stage)
    const sim = new Simulation(6214)
    const localId = sim.join({ name: 'Pilot', ship: 0 })
    const rivalId = sim.join({ name: 'Rival', ship: 4 })
    const { state } = sim
    const pilot = state.pilots[localId], rival = state.pilots[rivalId]
    for (const p of state.pilots) if (p.bot) p.respawn = 20
    for (const rock of state.rocks) rock.respawn = 20
    rival.pos = { ...pilot.pos, z: pilot.pos.z - 120 }
    rival.safe = pilot.safe = 0
    const victims: number[] = []
    let render: Promise<AudioBuffer> | undefined
    const dt = 1 / 30
    for (let tick = 0; tick < 90; tick++) {
      const mine = idleInput(pilot), other = idleInput(rival)
      if (tick === 15) { rival.shield = 1; mine.fire = 2 }
      if (tick === 60) { pilot.shield = 1; other.fire = 2 }
      sim.input(localId, mine)
      sim.input(rivalId, other)
      const events = sim.step(dt)
      for (const e of events) if (e.kind === 'shield') victims.push(-e.target - 2)
      mix.play({ state, localId, events, settings, dt, paused: false })
      const hold = tick < 89 ? context.suspend((tick + 1) * dt) : null
      if (!render) render = context.startRendering()
      else await context.resume()
      if (hold) await hold
    }
    const samples = (await render!).getChannelData(0)
    // Let the crack fade. The local tone settles at D3.
    const tails = [1, 2.5].map(s => Array.from(samples.subarray(s * rate, (s + 0.14) * rate)))
    return { victims, localId, rivalId, tails }
  })
  assert.deepEqual(victims, [rivalId, localId])
  const [rival, own] = tails.map(samples => toneLevel(samples, 147))
  assert.ok(own > 0.005 && own > rival * 4, `Shield tones for pilot and rival: ${own}, ${rival}`)
})

test('soundtrack selections play stereo loops and respect mute', options, async t => {
  const page = await audioPage(t)
  const results = await page.evaluate(async () => {
    const { Score } = await import('../src/audio/score.ts')
    const { Soundstage } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const { settings } = loadPreferences()
    const rate = 32000
    const context = new OfflineAudioContext(2, 20 * rate, rate)
    const stage = new Soundstage(context, {} as ConstructorParameters<typeof Soundstage>[1])
    stage.master.gain.value = 1
    const score = new Score(stage)
    const choices = ['First Light', 'Solar Sail', 'Ion Run', 'Nysa'] as const
    let render: Promise<AudioBuffer> | undefined
    for (const [i, soundtrack] of choices.entries()) {
      await score.update({ ...settings, soundtrack }, 1)
      const hold = context.suspend((i + 1) * 4)
      if (!render) render = context.startRendering()
      else await context.resume()
      await hold
    }
    score.update({ ...settings, soundtrack: 'Nysa', music: 0 }, 1)
    await context.resume()
    const output = await render!
    const left = output.getChannelData(0), right = output.getChannelData(1)
    return [3, 7, 11, 15, 19].map(start => {
      let power = 0, stereo = 0
      for (let i = start * rate; i < (start + 1) * rate; i++) {
        power += left[i] ** 2
        stereo += (left[i] - right[i]) ** 2
      }
      return { rms: Math.sqrt(power / rate), width: Math.sqrt(stereo / rate) }
    })
  })
  for (const sample of results.slice(0, 4)) {
    assert.ok(sample.rms > 0.005 && sample.rms < 0.1)
    assert.ok(sample.width > 0.001)
  }
  assert.ok(results[4].rms < 0.00001)
})

test('rapid soundtrack changes reuse fading cues and skip superseded downloads', options, async t => {
  const page = await audioPage(t)
  const downloads: string[] = []
  page.on('request', request => {
    const file = new URL(request.url()).pathname.split('/').at(-1)
    if (file?.endsWith('.mp3')) downloads.push(file)
  })
  const correlation = await page.evaluate(async () => {
    const { Score } = await import('../src/audio/score.ts')
    const { Soundstage } = await import('../src/audio/stage.ts')
    const { settings } = (await import('../src/preferences.ts')).loadPreferences()
    const rate = 32000
    const context = new OfflineAudioContext(1, 8 * rate, rate)
    const stage = new Soundstage(context, {} as ConstructorParameters<typeof Soundstage>[1])
    stage.master.gain.value = 1
    const score = new Score(stage)
    await score.update({ ...settings, soundtrack: 'First Light' }, 1)
    let render: Promise<AudioBuffer> | undefined
    // At 4.6 s the first fade has ended but the second is still audible.
    // At 7.2 s Solar Sail has finished fading and needs a fresh download.
    for (const [at, soundtrack] of [
      [2, 'Solar Sail'], [2.4, 'First Light'], [2.8, 'Solar Sail'],
      [4.6, 'First Light'], [7.2, 'Solar Sail'],
    ] as const) {
      const hold = context.suspend(at)
      if (!render) render = context.startRendering()
      else await context.resume()
      await hold
      if (at === 2) score.update({ ...settings, soundtrack: 'Ion Run' }, 1)
      await score.update({ ...settings, soundtrack }, 1)
    }
    await context.resume()
    const samples = (await render!).getChannelData(0)
    // Check that the selected music actually restarted at the first bar.
    let xx = 0, yy = 0, xy = 0
    for (let i = 1.5 * rate; i < 1.95 * rate; i++) {
      const x = samples[i], y = samples[i + 4.6 * rate]
      xx += x * x
      yy += y * y
      xy += x * y
    }
    return xy / Math.sqrt(xx * yy)
  })
  assert.deepEqual(downloads, ['first-light.mp3', 'solar-sail.mp3', 'solar-sail.mp3'])
  assert.ok(correlation > 0.99, `First Light did not restart cleanly: ${correlation}`)
})

test('each cue returns to its first bar on time', options, async t => {
  const page = await audioPage(t)
  const errors = await page.evaluate(async () => {
    const { Score } = await import('../src/audio/score.ts')
    const { Soundstage } = await import('../src/audio/stage.ts')
    const { loadPreferences } = await import('../src/preferences.ts')
    const { settings } = loadPreferences()
    const rate = 8000
    const errors = []
    for (const [soundtrack, seconds] of [['First Light',120], ['Solar Sail',144], ['Ion Run',90], ['Nysa',160]] as const) {
      const context = new OfflineAudioContext(1, (seconds + 3) * rate, rate)
      const stage = new Soundstage(context, {} as ConstructorParameters<typeof Soundstage>[1])
      stage.master.gain.value = 1
      await new Score(stage).update({ ...settings, soundtrack }, 1)
      const samples = (await context.startRendering()).getChannelData(0)
      let delta = 0, power = 0
      for (let i = 2 * rate; i < 3 * rate; i++) {
        power += samples[i] ** 2
        delta += (samples[i] - samples[i + seconds * rate]) ** 2
      }
      errors.push(Math.sqrt(delta / power))
    }
    return errors
  })
  assert.ok(errors.every(error => error < 0.01), JSON.stringify(errors))
})
