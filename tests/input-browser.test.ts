import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { compactCash } from '../src/economy'
import { BELT_RADIUS } from '../src/fleet'
import type { FlightControls } from '../src/input'
import type { Simulation } from '../src/sim'
import type { TutorialFlight } from '../src/tutorial/flight'
import type { FlightInput, GameEvent, MatchState, Pilot } from '../src/types'
import type { Hud } from '../src/ui/hud'

declare global {
  interface Window {
    flightTest: {
      controls: FlightControls
      state: MatchState
      sim: Simulation
      hud: Hud
      lesson: TutorialFlight
      draw(events?: GameEvent[], room?: string, practice?: boolean, paused?: boolean): void
      sample(): FlightInput | null
      step(input?: FlightInput | null): void
      pilot: Pilot
    }
  }
}

test('mouse lock, fallback, paused input and simultaneous touch controls', {
  timeout: 45_000,
  skip: !process.env.SUNDER_INPUT_TEST,
}, async t => {
  const vite = await createServer({
    configFile: false,
    cacheDir: '.local/input-vite',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    optimizeDeps: { entries: ['tests/browser/controls.html'] },
    logLevel: 'error',
  })
  t.after(() => vite.close())
  await vite.listen()
  const url = vite.resolvedUrls!.local[0] + 'tests/browser/controls.html'
  // Chromium's headless shell does not implement pointer lock.
  const browser = await chromium.launch({ channel: 'chromium', args: ['--disable-gpu'] })
  t.after(() => browser.close())
  const desktop = await browser.newPage()
  const errors: string[] = []
  desktop.on('pageerror', e => errors.push(e.message))
  desktop.setDefaultTimeout(5000)
  await desktop.goto(url)
  const fly = desktop.getByRole('button', { name: 'Fly' })
  const sample = () => desktop.evaluate(() => window.flightTest.sample())
  await fly.click()
  await desktop.waitForFunction(() => !!document.pointerLockElement)
  await desktop.mouse.down()
  const pilot = await desktop.evaluate(() => {
    for (let i = 0; i < 127; i++) window.flightTest.step()
    return window.flightTest.pilot
  })
  assert.equal(pilot.mined, 1)
  assert.equal(pilot.earned, 400_000)
  assert.equal(await desktop.locator('[data-hud=earned]').innerText(), '$400K')
  assert.match(await desktop.locator('.match-account').innerText(), /^EARNED\s+\$400K$/)
  assert.equal(await desktop.locator('[data-hud=gain]').innerText(), '+$400K')
  assert.equal(await desktop.locator('[data-hud=achievement]').innerText(), 'LAST HIT')
  assert.equal(await desktop.locator('[data-hud=detail]').innerText(), 'BIG · HOT 2×')
  await desktop.mouse.up()
  await desktop.keyboard.down('Shift')
  assert.equal((await sample())?.boost, true)
  await desktop.evaluate(() => document.exitPointerLock())
  await fly.waitFor()
  assert.equal(await sample(), null)
  await fly.click()
  assert.equal((await sample())?.boost, false)
  await desktop.keyboard.up('Shift')

  await t.test('recenter clears held input without losing the locked pointer', async () => {
    await desktop.waitForFunction(() => !!document.pointerLockElement)
    await desktop.keyboard.down('w')
    await desktop.mouse.down()
    await desktop.mouse.down({ button: 'right' })
    const held = await sample()
    assert.equal(held?.forward, 1)
    assert.equal(held?.fire, 2)
    await desktop.evaluate(() => {
      const { controls, pilot } = window.flightTest
      controls.reset(pilot)
    })
    assert.equal(await desktop.evaluate(() => !!document.pointerLockElement), true)
    assert.equal((await sample())?.forward, 0)
    assert.equal((await sample())?.fire, 0)
    // Releasing one mouse button must not reactivate the other.
    await desktop.mouse.up({ button: 'right' })
    assert.equal((await sample())?.fire, 0)
    await desktop.mouse.up()
    await desktop.keyboard.up('w')
    await desktop.mouse.down()
    assert.equal((await sample())?.fire, 1)
    await desktop.mouse.up()
  })

  // Skip every control sample during the countdown, as a lagging guest can.
  await desktop.keyboard.down('q')
  const rolled = await sample()
  await desktop.keyboard.up('q')
  const heading = await desktop.evaluate(() => {
    const flight = window.flightTest
    flight.pilot.deaths++
    flight.pilot.respawn = 1 / 60
    flight.step(null)
    return flight.pilot.rot
  })
  assert.ok(rolled && Math.abs(rolled.rot.z - heading.z) > .01)
  const relaunched = await sample()
  assert.ok(relaunched)
  for (const axis of ['x', 'y', 'z', 'w'] as const) {
    assert.ok(Math.abs(relaunched.rot[axis] - heading[axis]) < 1e-8)
  }

  await t.test('return guidance follows heading and the actual combat boundary', async () => {
    const prompt = desktop.locator('.flight-prompt')
    const route = desktop.locator('.route-name')
    const tick = (count: number) => desktop.evaluate(n => {
      for (let i = 0; i < n; i++) window.flightTest.step()
    }, count)
    const flyTo = (gap: number) => desktop.evaluate(radius => {
      const { pilot } = window.flightTest
      for (let i = 0; i < 900; i++) {
        window.flightTest.step()
        if (Math.hypot(pilot.pos.x, pilot.pos.y, pilot.pos.z) <= radius) return
      }
      throw new Error('Did not reach the approach checkpoint')
    }, BELT_RADIUS + gap)
    const turn = async (direction: string, ticks = 22) => {
      await desktop.keyboard.down(direction)
      await tick(ticks)
      await desktop.keyboard.up(direction)
      await tick(1)
    }

    await desktop.keyboard.press('v')
    await turn('ArrowLeft')
    const marker = await route.boundingBox()
    const width = desktop.viewportSize()!.width
    assert.ok(marker && marker.x > width * .62 && marker.x + marker.width < width)
    await desktop.keyboard.down('f')
    await tick(1)
    assert.equal(await prompt.innerText(), 'MOUSE OR ARROWS · FOLLOW THE BLUE ARROW')
    await desktop.keyboard.up('f')
    await turn('ArrowRight')
    assert.match(await prompt.innerText(), /SHIFT TO BOOST/)

    await desktop.keyboard.down('Shift')
    await flyTo(220)
    await desktop.keyboard.up('Shift')
    assert.equal(await route.innerText(), 'COMBAT ZONE')
    assert.match(await desktop.locator('.sight-label').innerText(), /ASTEROID$/)
    const price = await desktop.locator('.sight-price').innerText()
    assert.ok(await desktop.locator('.sight-life').isVisible())
    assert.ok(await prompt.isHidden(), 'A reachable target takes priority over steering instructions')

    // Let inertia carry us to a stop just outside. The marker must persist
    // here, even if an asteroid is in range but no longer in the sights.
    await desktop.keyboard.down('w')
    await flyTo(37)
    await desktop.keyboard.up('w')
    await tick(90)
    await turn('ArrowUp', 43)
    assert.equal(await desktop.evaluate(() => window.flightTest.pilot.target), -1)
    assert.equal(await route.innerText(), 'COMBAT ZONE')
    assert.match(await desktop.locator('.route-distance').innerText(), /^1\d M$/)
    // At the edge, a held cutter can sweep between rocks without a repeated
    // instruction to turn. The blue marker remains available for navigation.
    await desktop.keyboard.down('f')
    await tick(1)
    assert.ok(await prompt.isHidden())
    assert.equal(await route.innerText(), 'COMBAT ZONE')
    await desktop.keyboard.up('f')
    await tick(1)
    assert.match(await prompt.innerText(), /FOLLOW THE BLUE ARROW/)
    await turn('ArrowDown', 43)
    assert.ok(await desktop.locator('.sight-lock').isVisible())
    assert.ok(await prompt.isHidden())
    assert.equal(await route.innerText(), 'COMBAT ZONE')
    await desktop.keyboard.down('f')
    await tick(135)
    assert.equal(await desktop.locator('[data-hud=gain]').innerText(), '+' + price)
    assert.equal(await desktop.locator('[data-hud=achievement]').innerText(), 'LAST HIT')
    assert.doesNotMatch(await desktop.locator('[data-hud=detail]').innerText(), /HOT/)
    assert.ok(await prompt.isHidden())
    await desktop.keyboard.up('f')
    await desktop.keyboard.down('w')
    await flyTo(0)
    await desktop.keyboard.up('w')
    assert.equal(await desktop.locator('[data-hud=zone]').innerText(), 'COMBAT ZONE')
    assert.equal(await route.innerText(), '2× HOT ZONE')
    assert.ok(await prompt.isHidden())
  })

  // An embedded game can lack permission to capture the mouse. Exercise the
  // real browser refusal and verify that flight remains responsive.
  await desktop.setContent(`<iframe width="800" height="500" sandbox="allow-scripts allow-same-origin" src="${url}"></iframe>`)
  const embedded = desktop.frameLocator('iframe')
  await embedded.getByRole('button', { name: 'Fly' }).click()
  const fallback = () => embedded.locator('#flight').evaluate(() => window.flightTest.sample())
  assert.equal(await embedded.locator('#flight').evaluate(() => !!document.pointerLockElement), false)
  await desktop.mouse.move(350, 240)
  await desktop.mouse.move(410, 260)
  const moved = await fallback()
  assert.ok(moved && moved.rot.x < 0 && moved.rot.y < 0)
  await desktop.mouse.click(410, 260, { button: 'right' })
  assert.equal((await fallback())?.fire, 2)
  assert.equal((await fallback())?.fire, 0)
  const viewport = await embedded.locator('#flight').boundingBox()
  assert.ok(viewport)
  await desktop.mouse.move(viewport.x + viewport.width - 3, viewport.y + viewport.height / 2)
  const turn = await embedded.locator('#flight').evaluate(() => {
    for (let i = 0; i < 60; i++) window.flightTest.step()
    return window.flightTest.pilot.rot
  })
  assert.ok(turn.y < -0.75, 'holding the cursor at the edge should turn through at least 90°')

  const touch = await browser.newPage({ viewport: { width: 900, height: 480 }, hasTouch: true })
  touch.on('pageerror', e => errors.push(e.message))
  touch.setDefaultTimeout(5000)
  await touch.goto(url)
  await touch.getByRole('button', { name: 'Fly' }).tap()
  const stick = await touch.locator('[data-flight=move]').boundingBox()
  const cutter = await touch.locator('[data-flight=cutter]').boundingBox()
  assert.ok(stick && cutter)
  const move = { id: 1, x: stick.x + stick.width / 2, y: stick.y + stick.height / 4 }
  const fire = { id: 2, x: cutter.x + cutter.width / 2, y: cutter.y + cutter.height / 2 }
  const aim = { id: 3, x: 410, y: 240 }
  const cdp = await touch.context().newCDPSession(touch)
  await t.test('both triggers explain how to release Pulse, then the cutter takes over', async () => {
    const pulse = await touch.locator('[data-flight=pulse]').boundingBox()
    assert.ok(pulse)
    const attack = { id: 4, x: pulse.x + pulse.width / 2, y: pulse.y + pulse.height / 2 }
    const step = () => touch.evaluate(() => {
      window.flightTest.step()
      return window.flightTest.pilot.fire
    })
    const prompt = touch.locator('.flight-prompt')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fire, attack] })
    assert.equal(await step(), 2)
    assert.equal(await prompt.innerText(), 'RELEASE PULSE · HOLD MINE')
    await touch.keyboard.press('w')
    await touch.mouse.move(400, 200)
    assert.equal(await step(), 2)
    assert.ok(await touch.locator('[data-flight=cutter]').isVisible(), 'fingers still touch the controls')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await touch.keyboard.down('r')
    await touch.keyboard.down('f')
    assert.equal(await step(), 2)
    assert.equal(await prompt.innerText(), 'RELEASE R / RMB · HOLD F / LMB')
    assert.ok(await touch.locator('[data-flight=cutter]').isHidden())
    await touch.keyboard.up('r')
    assert.equal(await step(), 1)
    assert.ok(await prompt.isHidden())
    await touch.keyboard.up('f')
    await touch.locator('#flight').tap()
    await step()
    assert.ok(await touch.locator('[data-flight=cutter]').isVisible())
  })

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [move, fire, aim] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [move, fire, { ...aim, x: 455 }] })
  const action = await touch.evaluate(() => window.flightTest.sample())
  assert.ok(action && action.rot.y < 0)
  assert.equal(action.forward, 1)
  assert.equal(action.fire, 1)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const released = await touch.evaluate(() => window.flightTest.sample())
  assert.equal(released?.forward, 0)
  assert.equal(released?.fire, 0)

  await t.test('a locked mouse can hand off to touch and back during flight', async () => {
    await touch.keyboard.press('Escape')
    await touch.getByRole('button', { name: 'Fly' }).click()
    await touch.waitForFunction(() => !!document.pointerLockElement)
    // The mouse hides all touch controls. Touching the sky unlocks it,
    // then the pilot can hold the visible Mine control with a second finger.
    assert.ok(await touch.locator('[data-flight=cutter]').isHidden())
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [aim] })
    await touch.evaluate(() => window.flightTest.draw())
    assert.ok(await touch.locator('[data-flight=cutter]').isVisible())
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [aim, fire] })
    assert.equal(await touch.evaluate(() => window.flightTest.sample()?.fire), 1)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.deepEqual(errors, [])
    await touch.waitForFunction(() => !document.pointerLockElement)
    const idle = await touch.evaluate(() => window.flightTest.sample())
    assert.equal(idle?.fire, 0)
    await touch.keyboard.down('w')
    assert.equal(await touch.evaluate(() => window.flightTest.sample()?.forward), 1)
    await touch.keyboard.up('w')
    await touch.mouse.move(400, 220)
    await touch.mouse.move(430, 220)
    const steered = await touch.evaluate(() => window.flightTest.sample())
    assert.ok(steered && steered.rot.y < idle.rot.y)
    await touch.mouse.down()
    await touch.waitForFunction(() => !!document.pointerLockElement)
    assert.equal(await touch.evaluate(() => window.flightTest.sample()?.fire), 1)
    await touch.mouse.up()
    assert.equal(await touch.evaluate(() => window.flightTest.sample()?.fire), 0)
  })

  await t.test('hybrid controls restore lesson shortcuts and distinguish the peer menu from solo pause', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    const renderLesson = () => page.evaluate(() => window.flightTest.draw([], undefined, true))
    const mine = page.getByRole('button', { name: 'Mine asteroid' })
    const shortcuts = page.locator('.lesson-tools kbd:visible')
    await renderLesson()
    assert.ok(await mine.isVisible())
    assert.equal(await shortcuts.count(), 0)
    await page.mouse.move(500, 300)
    await page.mouse.move(520, 300)
    await renderLesson()
    assert.ok(await mine.isHidden())
    assert.deepEqual(await shortcuts.allTextContents(), ['T', 'K'])
    await page.locator('#flight').tap()
    await renderLesson()
    assert.equal(await shortcuts.count(), 0)
    await page.keyboard.press('w')
    await renderLesson()
    assert.deepEqual(await shortcuts.allTextContents(), ['T', 'K'])

    for (const room of ['AA1234', '', undefined, 'XY9876', undefined]) {
      await page.evaluate(code => window.flightTest.draw([], code), room)
      const peer = room !== undefined
      assert.equal(await page.locator('[data-hud=escape]').innerText(), peer ? 'MENU' : 'PAUSE')
      await page.locator('#flight').tap()
      await page.evaluate(code => window.flightTest.draw([], code), room)
      assert.ok(await page.getByRole('button', { name: peer ? 'Flight menu' : 'Pause' }).isVisible())
      await page.keyboard.press('w')
    }
    await page.close()
  })

  await t.test('Flight guide follows touch, keyboard and deliberate mouse movement', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true })
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url.replace('controls.html', 'menu.html'))
    // In the game the input controller is active even when the menu is open.
    await page.evaluate(async () => {
      const { FlightControls } = await import(new URL('/src/input.ts', location.href).href)
      const { loadPreferences } = await import(new URL('/src/preferences.ts', location.href).href)
      new FlightControls(document.createElement('canvas'), loadPreferences().settings, () => {}, () => {})
    })
    await page.getByRole('button', { name: 'Flight guide', exact: true }).tap()
    const bindings = page.locator('.deck-bindings')
    const touchHints = page.locator('.deck-touch')
    await touchHints.waitFor()
    assert.ok(await bindings.isHidden())
    await page.keyboard.press('Tab')
    assert.ok(await touchHints.isHidden())
    assert.ok(await bindings.isVisible())
    await page.locator('.deck-rules p').first().tap()
    assert.ok(await touchHints.isVisible())
    await page.mouse.move(400, 200)
    await page.mouse.move(425, 200)
    assert.ok(await bindings.isVisible())
    assert.ok(await touchHints.isHidden())
    await page.close()
  })

  await t.test('a hot rock pays from outside the zone without telling the pilot to enter it', async () => {
    for (const touch of [false, true]) {
      const viewport = touch ? { width: 900, height: 480 } : { width: 1280, height: 720 }
      const page = await browser.newPage({ viewport, hasTouch: touch })
      page.setDefaultTimeout(5000)
      page.on('pageerror', e => errors.push(e.message))
      await page.goto(url)
      const start = page.getByRole('button', { name: 'Fly' })
      if (touch) await start.tap()
      else await start.click()
      const action = page.locator('.route-action')
      const zone = page.locator('.route-name')
      const distance = page.locator('.route-distance')
      const price = page.locator('.sight-price')
      // The pilot is 47 m outside the sphere. The near target is inside,
      // and the zone center is off to the right of the cutting beam.
      for (const target of ['rare', 'empty', 'ordinary', 'outside']) {
        await page.evaluate(target => {
          const { state, pilot } = window.flightTest
          for (const p of state.pilots) if (p !== pilot) p.respawn = 60
          for (const rock of state.rocks) rock.respawn = 60
          pilot.pos = { x: -154, y: 0, z: 166 }
          const rock = state.rocks[0]
          rock.pos = { ...pilot.pos, z: target === 'outside' ? -121 : -3 }
          rock.rare = target === 'rare'
          if (target !== 'empty') rock.respawn = 0
          window.flightTest.step({ rot: pilot.rot, fire: 1, forward: 0, lift: 0, strafe: 0, boost: false })
        }, target)
        assert.ok(await zone.isVisible())
        assert.equal(await zone.innerText(), '2× HOT ZONE')
        assert.equal(await distance.innerText(), '47 M')
        const marker = await zone.boundingBox()
        assert.ok(marker && marker.x > viewport.width / 2)
        assert.equal(await action.isVisible(), target === 'empty')
        if (target === 'empty') assert.ok(await price.isHidden())
        else assert.equal(await price.innerText(), target === 'rare' ? '$1.2M' : target === 'ordinary' ? '$400K' : '$200K')
      }
      await page.close()
    }
  })

  await t.test('a moving zone reaches the blue rock before it reaches the pilot', async () => {
    const page = await browser.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).click()
    await page.keyboard.press('v')
    // Place an intact blue rock across the first transit path. The ship
    // waits at the next cluster with the rock 196 m ahead of the sight.
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      for (const rock of state.rocks) if (rock.id !== 4) rock.respawn = 60
      const rock = state.rocks[4]
      state.time = 28.4
      pilot.pos = { x: -232.32, y: -6.28, z: -290.32 }
      rock.pos = { x: -18.84, y: pilot.pos.y, z: -279.38 }
      const yaw = Math.atan2(pilot.pos.x - rock.pos.x, pilot.pos.z - rock.pos.z)
      pilot.rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
    })
    const step = (frames: number, fire: 0 | 1) => page.evaluate(([count, trigger]) => {
      const { sim, pilot } = window.flightTest
      sim.input(pilot.id, { rot: pilot.rot, fire: trigger, forward: 0, lift: 0, strafe: 0, boost: false })
      for (let i = 0; i < count; i++) window.flightTest.step(null)
    }, [frames, fire] as const)
    await step(1, 0)
    const instruction = page.locator('.route-action')
    const price = page.locator('.sight-price')
    assert.ok(await instruction.isHidden(), 'The ship is already at the next stop')
    await step(8, 1)
    assert.equal(await page.locator('[data-hud=nextZone]').innerText(), 'NEXT STOP HERE')
    assert.equal(await page.locator('[data-hud=zoneInfo]').innerText(), '2× ZONE MOVING · 93 M')
    assert.equal(await page.locator('.sight-range').innerText(), '196 M')
    assert.equal(await price.innerText(), '$300K')
    assert.ok(await instruction.isHidden())
    await step(60, 1)
    assert.equal(await price.innerText(), '$600K')
    assert.equal(await page.locator('[data-hud=zone]').innerText(), 'COMBAT ZONE')
    await step(27, 1)
    assert.equal(await page.locator('.route-distance').innerText(), '20 M')
    assert.equal(await page.locator('[data-hud=gain]').innerText(), '+$600K')
    assert.equal(await page.locator('[data-hud=detail]').innerText(), 'ASTEROID · HOT 2× · RARE 3×')
    await page.close()
  })

  await t.test('a sustained cutter hit gives one pulse tip with the live miner mark', async () => {
    for (const [width, height] of [[1280, 720], [568, 320], [320, 568]]) {
      const touch = width < 600
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch })
      page.on('pageerror', e => errors.push(e.message))
      await page.goto(url)
      const fly = page.getByRole('button', { name: 'Fly' })
      if (touch) await fly.tap()
      else await fly.click()
      await page.evaluate(() => {
        const { state, sim, pilot } = window.flightTest
        const miner = state.pilots[sim.join({ name: 'MMMMMMMMMMMMMMMM', ship: 4 })]
        for (const p of state.pilots) if (p !== pilot && p !== miner) p.respawn = 60
        for (const rock of state.rocks) if (rock.id) rock.respawn = 60
        pilot.safe = miner.safe = 0
        miner.rot = { ...pilot.rot }
        miner.pos = { ...pilot.pos, z: pilot.pos.z - 63 }
        const stick = { rot: pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false }
        sim.input(miner.id, { ...stick, fire: 1 })
        sim.input(pilot.id, { ...stick, fire: 1 })
      })
      const tick = (frames: number) => page.evaluate(count => {
        for (let i = 0; i < count; i++) window.flightTest.step(null)
      }, frames)
      const prompt = page.locator('.flight-prompt')
      await tick(8)
      assert.ok(await prompt.isHidden(), 'A passing hit must not show a tip')
      await tick(18)
      const tip = touch ? 'HOLD PULSE FOR STRONGER HITS' : 'R / RMB · PULSES HIT HARDER'
      assert.equal(await prompt.innerText(), 'MINER · ' + tip)
      const cube = page.locator('.sight-info svg')
      assert.ok(await cube.isVisible())
      const box = await prompt.boundingBox()
      assert.ok(box && box.x >= 0 && box.x + box.width <= width)
      await page.evaluate(() => {
        const { sim, state, pilot } = window.flightTest
        const rival = state.pilots[-pilot.target - 2]
        sim.input(rival.id, { rot: rival.rot, fire: 0, forward: 0, strafe: 0, lift: 0, boost: false })
        window.flightTest.step(null)
      })
      assert.ok(await cube.isHidden())
      assert.equal(await prompt.innerText(), tip)
      await page.keyboard.down('r')
      await page.evaluate(() => window.flightTest.step())
      assert.ok(await prompt.isHidden())
      await page.keyboard.up('r')
      await page.keyboard.down('f')
      await page.evaluate(() => window.flightTest.step())
      await tick(35)
      assert.ok(await prompt.isHidden(), 'Switching back must not repeat the reminder')
      await page.close()
    }
  })

  await t.test('a near rock shows its approach distance before, during and after cutting', async () => {
    const page = await browser.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).click()
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      for (const r of state.rocks) if (r.id !== 0) r.respawn = 60
      pilot.pos = { x: 0, y: 0, z: 400 }
      const rock = state.rocks[0]
      rock.pos = { x: 0, y: 0, z: pilot.pos.z - 419 - rock.radius }
      rock.rare = true
      for (let i = 0; i < 18; i++) window.flightTest.step()
    })
    const hint = page.locator('.sight-hint')
    for (const firing of [false, true, false]) {
      if (firing) await page.keyboard.down('f')
      else await page.keyboard.up('f')
      await page.evaluate(() => window.flightTest.step())
      assert.equal(await hint.innerText(), '419 M · MOVE WITHIN 320 M')
      assert.ok(await page.locator('.sight-lock').isHidden())
      assert.ok(await page.locator('.route-action').isHidden())
    }
    // A passing, reachable asteroid blocks the farther blue rock.
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      const closer = state.rocks[1]
      closer.respawn = 0
      closer.pos = { ...pilot.pos, z: pilot.pos.z - 109 - closer.radius }
      window.flightTest.step()
    })
    assert.ok(await hint.isHidden())
    assert.equal(await page.locator('.sight-range').innerText(), '109 M')
    await page.evaluate(() => {
      const { state } = window.flightTest
      state.rocks[1].respawn = 60
      state.rocks[0].pos.z -= 160
      for (let i = 0; i < 30; i++) window.flightTest.step()
    })
    assert.ok(await hint.isHidden(), 'A distant speck must not give a passive approach instruction')
    await page.evaluate(() => {
      const { state, pilot, sim } = window.flightTest
      state.rocks[0].pos.z += 160
      const attacker = state.pilots[sim.join({ name: 'Meridian', ship: 4 })]
      attacker.respawn = pilot.safe = 0
      pilot.shield = 32
      attacker.pos = { ...pilot.pos, z: pilot.pos.z - 36 }
      sim.input(attacker.id, { rot: attacker.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: 2 })
      window.flightTest.step()
      attacker.pos.x += 16
      // Allow the previous ship lock to expire. Only the damage bearing
      // should interrupt the approach to the unobstructed rock now.
      for (let i = 0; i < 20; i++) window.flightTest.step()
    })
    assert.ok(await page.locator('.incoming i').isVisible())
    assert.ok(await hint.isHidden())
    assert.ok(await page.locator('.route-action').isHidden())
    assert.equal(await page.locator('.flight-warning').innerText(), 'SHIELD LOW')
    const attacker = page.locator('.flight-contact.is-attacker.is-peer:visible')
    assert.equal(await attacker.count(), 1)
    assert.equal(await attacker.locator('span').evaluate(n => getComputedStyle(n).borderLeftWidth), '2px')
    assert.ok(await attacker.locator('svg').isHidden(), 'Firing at the pilot is not mining')
    await page.keyboard.down('f')
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      const cover = state.rocks[1]
      cover.pos = { x: 8, y: 0, z: pilot.pos.z - 18 }
      cover.radius = 4
      cover.respawn = 0
      window.flightTest.step()
    })
    assert.ok(await hint.isHidden(), 'Incoming fire takes priority over an empty cutter')
    assert.equal(await attacker.count(), 0, 'An asteroid must hide the attacker marker')
    assert.ok(await page.locator('.incoming i').isVisible())
    await page.keyboard.up('f')
    await page.evaluate(() => {
      const { state, sim, pilot } = window.flightTest
      const rival = state.pilots.find(p => p.name === 'Meridian')!
      state.rocks[1].pos = { ...rival.pos, z: pilot.pos.z + 60 }
      sim.input(rival.id, { rot: rival.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: 1 })
      window.flightTest.step()
    })
    assert.equal(await attacker.count(), 1)
    const ticks = await attacker.locator('span').boundingBox()
    const cube = await attacker.locator('svg').boundingBox()
    assert.ok(ticks && cube && cube.x > ticks.x + ticks.width + 2, 'The recent attacker can also be a miner')
    await page.evaluate(() => {
      for (let i = 0; i < 100; i++) window.flightTest.step()
    })
    assert.equal(await attacker.count(), 0)
    assert.ok(await page.locator('.flight-contact.is-rival.is-peer:visible').isVisible())
    assert.ok(await page.locator('.flight-warning').isHidden())
    assert.equal(await hint.innerText(), '419 M · MOVE WITHIN 320 M')
    await page.close()
  })

  await t.test('the hot zone stays a bearing while a bonus is visible, paid or within a few metres', async () => {
    const page = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    const action = page.locator('.route-action')
    const gap = page.locator('.route-distance')
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      for (const r of state.rocks) if (r.id !== 4) r.respawn = 60
      pilot.pos = { x: 0, y: 0, z: state.hotZone.radius + 100 }
      state.rocks[4].pos = { x: -70, y: -16, z: 85 }
      window.flightTest.step(null)
    })
    assert.equal(await gap.innerText(), '100 M')
    assert.ok(await page.locator('.flight-contact.is-bonus').first().isVisible())
    assert.ok(await action.isHidden())
    await page.evaluate(() => {
      const { state, pilot, sim } = window.flightTest
      state.rocks[4].pos.x = 0
      state.rocks[4].pos.y = 0
      const idle = { rot: pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false }
      sim.input(pilot.id, { ...idle, fire: 1 })
      for (let i = 0; i < 160 && !pilot.mined; i++) window.flightTest.step(null)
      sim.input(pilot.id, { ...idle, fire: 0 })
      for (let i = 0; i < 48; i++) window.flightTest.step(null)
    })
    assert.equal(await page.locator('[data-hud=gain]').innerText(), '+$600K')
    assert.equal(await gap.innerText(), '100 M')
    assert.ok(await action.isHidden())
    await page.evaluate(() => {
      for (let i = 0; i < 62; i++) window.flightTest.step(null)
    })
    assert.ok(await action.isVisible())
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      pilot.pos.z = state.hotZone.radius + 3
      window.flightTest.step(null)
    })
    assert.equal(await gap.innerText(), '3 M')
    assert.ok(await action.isHidden())
    await page.close()
  })

  await t.test('the rock bearing and lock agree on both hot and rare rewards', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    // At the first split the pilot can choose either piece.
    await page.evaluate(() => {
      const { lesson } = window.flightTest
      for (let i = 0; i < 180 && lesson.progress.stage === 'mine'; i++) {
        lesson.advance(1 / 60, {
          rot: lesson.pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: 1,
        }, false)
      }
      for (let i = 0; i < 180 && lesson.progress.target === -1; i++) lesson.advance(1 / 60, null, false)
      window.flightTest.draw([], undefined, true)
    })
    assert.equal(await page.locator('.flight-contact.is-chip:visible').count(), 2)
    assert.ok(await page.locator('.flight-contact.is-expiring').isHidden())
    assert.ok(await page.locator('.route').isHidden())
    // Reach the practice return leg with the usual cutter and pulse hits.
    await page.evaluate(() => {
      const { lesson } = window.flightTest
      for (const stage of ['chip', 'duel']) {
        lesson.resetObjective()
        for (let i = 0; i < 360 && lesson.progress.stage === stage; i++) {
          lesson.advance(1 / 60, {
            rot: lesson.pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: stage === 'duel' ? 2 : 1,
          }, false)
        }
        for (let i = 0; i < 180 && lesson.progress.target === -1; i++) lesson.advance(1 / 60, null, false)
      }
      lesson.resetObjective() // Face the blue rock for the distance checks.
    })
    for (const gap of [800, 319]) {
      for (const rare of [false, true]) {
        await page.evaluate(([distance, blue]) => {
          const { lesson, draw } = window.flightTest
          const target = lesson.state.rocks[lesson.progress.target]
          target.rare = blue
          lesson.pilot.pos = { ...target.pos, z: target.pos.z + target.radius + distance }
          lesson.advance(1 / 60, null, false)
          draw([], undefined, true)
        }, [gap, rare] as const)
        if (gap > 320) {
          assert.equal(await page.locator('.route-name').innerText(), rare ? '6× BLUE ORE' : '2× ASTEROID')
          assert.equal(await page.locator('.route-distance').innerText(), '800 M')
        } else {
          assert.ok(await page.locator('.route').isHidden())
          assert.equal(await page.locator('.sight-range').innerText(), '319 M')
          assert.equal(await page.locator('.sight-price').innerText(), rare ? '$600K' : '$200K')
        }
      }
    }
    await page.close()
  })

  await t.test('delayed final cuts and a paused bounty leave only the true assist in the balance', async () => {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    const receipt = page.locator('[data-hud=reward]')
    const account = page.locator('[data-hud=earned]')
    assert.equal(await page.locator('.sight-lock.is-big.is-hot .sight-price').innerText(), '$400K')
    const cut = await page.evaluate(() => {
      const { sim, pilot, state, draw } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      sim.input(pilot.id, { rot: pilot.rot, fire: 1, forward: 0, strafe: 0, lift: 0, boost: false })
      const events: GameEvent[] = []
      for (let i = 0; i < 180 && !pilot.mined; i++) events.push(...sim.step(1 / 60))
      // The next deposit can be blue by the time an earlier cut arrives.
      state.rocks[0].rare = true
      draw([], 'AA1234') // The new balance reached the guest first.
      return events.filter(e => e.kind === 'mine')
    })
    assert.equal(await account.innerText(), '$400K')
    assert.ok(await receipt.isHidden(), 'A pending cut must not appear as an assist')
    await page.evaluate(events => window.flightTest.draw(events, 'AA1234'), cut)
    assert.equal(await receipt.locator('[data-source=mine] b').innerText(), '+$400K')
    assert.equal(await receipt.locator('[data-source=mine] strong').innerText(), 'BIG · HOT 2×')
    // Both pilots cut the opposite starting rock. The rival takes the final
    // cut and is now worth more. Deliver this group while the menu is open.
    const earned = await page.evaluate(() => {
      const { sim, pilot, state, draw } = window.flightTest
      const rival = state.pilots[sim.join({ name: 'Indigo', ship: 4 })]
      rival.respawn = rival.safe = 0
      const rock = state.rocks[1]
      pilot.pos = { ...rock.pos, z: rock.pos.z + 75 }
      const idle = { forward: 0, strafe: 0, lift: 0, boost: false }
      sim.step(1 / 60)
      sim.input(pilot.id, { ...idle, rot: pilot.rot, fire: 0 })
      sim.input(rival.id, { ...idle, rot: rival.rot, fire: 1 })
      const events: GameEvent[] = []
      for (let i = 0; i < 180 && !rival.mined; i++) events.push(...sim.step(1 / 60))
      sim.input(rival.id, { ...idle, rot: rival.rot, fire: 0 })
      rival.pos = { ...pilot.pos, z: pilot.pos.z - 25 }
      rival.shield = 0
      rival.hull = 1
      sim.input(pilot.id, { ...idle, rot: pilot.rot, fire: 2 })
      events.push(...sim.step(1 / 60))
      // Switch to the cutter before the guest receives the pulse. Even a
      // batch boundary between the pulse and kill must preserve the cause.
      sim.input(pilot.id, { ...idle, rot: pilot.rot, fire: 1 })
      sim.step(1 / 60)
      const split = events.findIndex(e => e.actor === pilot.id && e.kind === 'pulse') + 1
      draw(events.slice(0, split), 'AA1234')
      const pending = document.querySelectorAll('[data-hud=reward] > [data-source=assist]:not([hidden])').length
      draw(events.slice(split), 'AA1234', false, true)
      return { cuts: rival.mined, kills: pilot.kills, pending, trigger: pilot.fire }
    })
    assert.deepEqual(earned, { cuts: 1, kills: 1, pending: 0, trigger: 1 })
    assert.ok(await account.isHidden())
    await page.evaluate(() => window.flightTest.draw([], 'AA1234'))
    assert.equal(await account.innerText(), '$445K')
    assert.equal(await receipt.locator('[data-source=bounty] b').innerText(), '+$20K')
    assert.equal(await receipt.locator('[data-source=bounty] strong').innerText(), 'PULSE · INDIGO')
    assert.equal(await receipt.locator('[data-source=assist] b').innerText(), '+$25K')
    await page.evaluate(() => {
      const { sim, pilot, hud, draw } = window.flightTest
      sim.leave(pilot.id)
      sim.join({ name: 'New pilot', ship: 0 })
      hud.resetFlight()
      draw([], 'AA1234')
    })
    assert.ok(await receipt.isHidden())
    assert.equal(await account.innerText(), '$0')
    assert.equal(await page.locator('[data-hud=teamCash0]').innerText(), '$445K')
    await page.close()
  })

  await t.test('a pulse on an earlier tick does not take credit for a cutter bounty', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    const result = await page.evaluate(async () => {
      const { eventPacket, readEvents } = await import(new URL('/src/net/protocol.ts', location.href).href)
      const { sim, pilot, state, draw } = window.flightTest
      const rival = state.pilots[sim.join({ name: 'Vega Peak', ship: 4 })]
      for (const p of state.pilots) if (p !== pilot && p !== rival) p.respawn = 60
      rival.pos = { ...pilot.pos, z: pilot.pos.z - 29 }
      rival.safe = rival.shield = 0
      rival.hull = 19
      const idle = { rot: pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false }
      const events: GameEvent[] = []
      for (const fire of [2, 1, 2] as const) {
        sim.input(pilot.id, { ...idle, fire })
        events.push(...sim.step(1 / 60))
      }
      const received: GameEvent[] = []
      readEvents(eventPacket(events, state.seed), state, received)
      draw(received, 'AA1234')
      return { trigger: pilot.fire, kills: pilot.kills, pulses: received.filter(e => e.kind === 'pulse').length }
    })
    assert.deepEqual(result, { trigger: 2, kills: 1, pulses: 1 })
    const row = page.locator('[data-source=bounty]')
    assert.ok(await row.isVisible())
    assert.equal(await row.locator('strong').innerText(), 'CUTTER · VEGA PEAK')
    assert.equal(await row.locator('b').innerText(), '+$10K')
    await page.close()
  })

  await t.test('fresh chips outrank a distant rock and two equal cuts show a count and total', async () => {
    const page = await browser.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).click()
    await page.keyboard.down('f')
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      for (const rock of state.rocks) if (rock.id > 1) rock.respawn = 60
      // Same approach as the opening, outside the hot zone. Keep a second
      // rock directly behind the seam, out of range once the family splits.
      state.rocks[0].pos.z = 440
      pilot.pos.z = 568
      state.rocks[1].pos = { ...pilot.pos, z: -91 }
      for (let i = 0; i < 180 && !pilot.mined; i++) window.flightTest.step()
      for (let i = 0; i < 72; i++) window.flightTest.step()
    })
    const chips = page.locator('.flight-contact.is-chip:visible')
    const hint = page.locator('.sight-hint')
    assert.equal(await chips.count(), 2)
    assert.equal(await hint.innerText(), 'AIM AT A CHIP')
    assert.equal(await page.locator('[data-hud=gain]').innerText(), '+$200K')
    await page.evaluate(() => {
      for (let i = 0; i < 100; i++) window.flightTest.step()
    })
    assert.equal(await chips.count(), 1)
    await page.evaluate(() => {
      for (let i = 0; i < 190; i++) window.flightTest.step()
    })
    assert.equal(await chips.count(), 1)
    assert.equal(await hint.innerText(), 'AIM AT A CHIP')
    assert.ok(await hint.locator('.bonus-mark').isHidden())
    assert.ok(await page.locator('.route-action').isHidden())
    await page.evaluate(() => {
      for (let i = 0; i < 120; i++) window.flightTest.step()
    })
    assert.equal(await chips.count(), 0)
    assert.match(await hint.innerText(), /OUT OF RANGE/)
    for (const count of [1, 2]) {
      await page.evaluate(goal => {
        const { pilot, state } = window.flightTest
        const chip = state.rocks.find(rock => rock.parent === 0 && !rock.respawn)!
        pilot.pos = { ...chip.pos, z: chip.pos.z + 60 }
        for (let i = 0; i < 90 && pilot.mined < goal; i++) window.flightTest.step()
      }, count + 1)
      assert.equal(await page.locator('[data-hud=gain]').innerText(), count === 1 ? '+$60K' : '+$120K')
      assert.equal(await page.locator('[data-hud=achievement]').innerText(), count === 1 ? 'LAST HIT' : '2 LAST HITS')
      assert.equal(await page.locator('[data-hud=detail]').innerText(), 'CHIP')
      assert.ok(await page.locator('#hud.has-gain').isVisible())
      await page.evaluate(() => {
        for (let i = 0; i < 18; i++) window.flightTest.step()
      })
      assert.equal(await page.locator('#hud.has-gain').count(), 0)
    }
    assert.equal(await page.locator('[data-hud=earned]').innerText(), '$320K')
    const block = page.locator('[data-hud=reward]')
    const before = await block.boundingBox()
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      const small = state.rocks.find(r => !r.rare && r.parent === undefined && r.radius <= 11)!
      small.respawn = 0
      small.pos = { x: 0, y: 0, z: 0 }
      pilot.pos = { ...small.pos, z: 90 }
      for (let i = 0; i < 90 && pilot.mined < 4; i++) window.flightTest.step()
    })
    assert.equal(await page.locator('[data-hud=gain]').innerText(), '+$200K')
    assert.equal(await page.locator('[data-hud=detail]').innerText(), 'ASTEROID · HOT 2×')
    assert.equal(await page.locator('[data-hud=earlier]').innerText(), '2 EARLIER CUTS · $120K')
    const after = await block.boundingBox()
    assert.ok(before && after && Math.abs(before.x + before.width / 2 - after.x - after.width / 2) < 1)
    await page.keyboard.up('f')
    await page.evaluate(() => {
      for (let i = 0; i < 103; i++) window.flightTest.step()
    })
    assert.ok(await block.isHidden())
    await page.close()
  })

  await t.test('blue chips retain their value during the expiry warning and an active cut', async () => {
    const page = await browser.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).click()
    await page.keyboard.down('f')
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      for (const r of state.rocks) if (r.id) r.respawn = 60
      state.rocks[0].rare = true
      state.rocks[0].pos.z = 440
      pilot.pos.z = 490
      for (let i = 0; i < 180 && !pilot.mined; i++) window.flightTest.step()
    })
    const advance = (ticks: number) => page.evaluate(count => {
      const { sim, draw } = window.flightTest
      const events: GameEvent[] = []
      for (let i = 0; i < count; i++) events.push(...sim.step(1 / 60))
      draw(events)
    }, ticks)
    const marks = page.locator('.flight-contact.is-chip.is-rare:visible')
    const warning = page.locator('.flight-contact.is-expiring:visible')
    await advance(600)
    assert.equal(await marks.count(), 2)
    assert.equal(await warning.count(), 0)
    assert.equal(await page.locator('.sight-hint').innerText(), 'AIM AT A CHIP UNDER')
    assert.ok(await page.locator('.sight-hint.has-rare .bonus-mark').isVisible())
    const arc = marks.first().locator('span')
    const sweep = () => arc.evaluate(node => getComputedStyle(node).backgroundImage)
    const start = await sweep()
    assert.match(start, /conic-gradient/)
    await advance(180)
    assert.equal(await warning.count(), 2)
    const early = await sweep()
    assert.notEqual(early, start)
    await advance(166)
    assert.notEqual(await sweep(), early)
    // Hold the cutter through the usual 16 s limit. The sibling disappears,
    // but the active chip keeps its price until the final hit.
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      const chip = state.rocks.find(r => r.parent === 0)!
      pilot.pos = { ...chip.pos, z: chip.pos.z + 60 }
    })
    await advance(18)
    assert.equal(await marks.count(), 0)
    assert.ok(await page.locator('.sight-lock.is-chip.is-rare').isVisible())
    assert.equal(await page.locator('.sight-price').innerText(), '$180K')
    await advance(35)
    assert.equal(await page.locator('[data-hud=earned]').innerText(), '$780K')
    assert.equal(await page.locator('[data-hud=detail]').innerText(), 'CHIP · RARE 3×')
    await page.close()
  })

  await t.test('a blue chip below the sight stays clear of the cutter hint in both views', async () => {
    for (const touch of [false, true]) {
      const viewport = touch ? { width: 320, height: 568 } : { width: 1280, height: 720 }
      const page = await browser.newPage({ viewport, hasTouch: touch })
      page.on('pageerror', e => errors.push(e.message))
      await page.goto(url)
      const fly = page.getByRole('button', { name: 'Fly' })
      if (touch) await fly.tap()
      else await fly.click()
      await page.evaluate(() => {
        const { sim, pilot, state } = window.flightTest
        for (const p of state.pilots) if (p !== pilot) p.respawn = 60
        for (const r of state.rocks) if (r.id !== 0) r.respawn = 60
        state.rocks[0].rare = true
        sim.input(pilot.id, { rot: pilot.rot, fire: 1, forward: 0, strafe: 0, lift: 0, boost: false })
        for (let i = 0; i < 180 && !pilot.mined; i++) window.flightTest.step(null)
        // A lower left chip and an upper right chip flank the cutter.
        // The rock itself can be covered even if the blue marker clears.
        for (let i = 0; i < 22; i++) window.flightTest.step(null)
        pilot.pos = { x: 0, y: 0, z: 411 }
        window.flightTest.step(null)
        const [left, right] = state.rocks.filter(r => r.parent === 0)
        left.pos = { x: -16, y: -12, z: 206 }
        right.pos = { x: 30, y: 8, z: 206 }
        // Draw this arrangement before the next simulation tick restores
        // the orbital paths from the parent asteroid's fracture time.
        window.flightTest.draw()
      })
      const hint = page.locator('.sight-hint')
      for (const cockpit of [false, true]) {
        if (cockpit) {
          if (touch) await page.locator('[data-flight=view]').tap()
          else await page.keyboard.press('v')
          await page.evaluate(() => window.flightTest.draw())
        }
        assert.ok(await page.locator('.flight-contact.is-chip.is-rare:visible').count())
        if (!touch) assert.equal(await hint.innerText(), 'AIM AT A CHIP')
        const sight = await page.locator('.sight').boundingBox()
        const label = await hint.boundingBox()
        assert.ok(sight && (!label || label.y + label.height < sight.y + sight.height / 2))
      }
      await page.close()
    }
  })

  await t.test('visible fresh blue chips keep the return bearing but delay its turn command', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).click()
    await page.evaluate(radius => {
      const { sim, pilot, state } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      // This seed has a large blue asteroid in the outer cluster. Start
      // 163 m outside the belt, facing that asteroid instead of the center.
      const rock = state.rocks.find(r => r.rare && r.radius >= 32 && r.pos.z > 500)!
      const x = -50, y = rock.pos.y, z = Math.sqrt(radius ** 2 - x ** 2 - y ** 2)
      const yaw = Math.atan2(x - rock.pos.x, z - rock.pos.z)
      pilot.pos = { x, y, z }
      pilot.rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
      const idle = { rot: pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false }
      sim.input(pilot.id, { ...idle, fire: 1 })
      for (let i = 0; i < 180 && !pilot.mined; i++) window.flightTest.step(null)
      sim.input(pilot.id, { ...idle, fire: 0 })
      for (let i = 0; i < 64; i++) window.flightTest.step(null)
    }, BELT_RADIUS + 162.8)
    assert.equal(await page.locator('[data-hud=gain]').innerText(), '+$600K')
    for (const cockpit of [false, true]) {
      if (cockpit) await page.keyboard.press('v')
      await page.evaluate(() => window.flightTest.draw())
      assert.equal(await page.locator('.flight-contact.is-chip.is-rare:visible').count(), 2)
      assert.equal(await page.locator('.route-name').innerText(), 'COMBAT ZONE')
      assert.equal(await page.locator('.route-distance').innerText(), '163 M')
      assert.ok(await page.locator('.route.is-edge i').isVisible())
      assert.ok(await page.locator('.flight-prompt').isHidden())
    }
    await page.evaluate(() => {
      for (let i = 0; i < 115; i++) window.flightTest.step(null)
    })
    // Blue ore stays valuable after the temporary split cue expires.
    assert.ok(await page.locator('.flight-contact.is-rare:visible').count())
    assert.ok(await page.locator('.flight-prompt').isHidden())
    await page.evaluate(() => {
      const { pilot, sim } = window.flightTest
      sim.input(pilot.id, { rot: { x: 0, y: 1, z: 0, w: 0 }, fire: 0, forward: 0, strafe: 0, lift: 0, boost: false })
      for (let i = 0; i < 110; i++) window.flightTest.step(null)
    })
    assert.equal(await page.locator('.flight-prompt').innerText(), 'MOUSE OR ARROWS · FOLLOW THE BLUE ARROW')
    await page.locator('#flight').tap()
    await page.evaluate(() => window.flightTest.draw())
    assert.equal(await page.locator('.flight-prompt').innerText(), 'DRAG TO FOLLOW THE BLUE ARROW')
    await page.close()
  })

  await t.test('a single rare cut outranks a large rock plus a chip on a phone', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    // Let the fragments separate before moving into line with one of them.
    await page.evaluate(() => {
      const { sim, pilot, state } = window.flightTest
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      const idle = { rot: pilot.rot, forward: 0, strafe: 0, lift: 0, boost: false }
      sim.input(pilot.id, { ...idle, fire: 1 })
      for (let i = 0; i < 180 && !pilot.mined; i++) window.flightTest.step(null)
      sim.input(pilot.id, { ...idle, fire: 0 })
      for (let i = 0; i < 50; i++) window.flightTest.step(null)
    })
    assert.ok(await page.locator('.flight-contact.is-chip.is-bonus').first().isVisible())
    assert.equal(await page.locator('.route-name').innerText(), '2× HOT ZONE')
    assert.ok(await page.locator('.route-action').isHidden())
    await page.evaluate(() => {
      const { state, pilot } = window.flightTest
      const chip = state.rocks.find(rock => rock.parent === 0 && !rock.respawn)!
      pilot.pos = { ...chip.pos, z: chip.pos.z + 60 }
      window.flightTest.step(null)
    })
    assert.equal(await page.locator('.sight-lock.is-chip .sight-price').innerText(), '$120K')
    await page.keyboard.down('f')
    await page.evaluate(() => {
      const flight = window.flightTest
      for (let i = 0; i < 90 && flight.pilot.mined < 2; i++) flight.step()
    })
    await page.keyboard.up('f')
    assert.equal(await page.locator('[data-hud=detail]').innerText(), 'CHIP · HOT 2×')
    assert.equal(await page.locator('[data-hud=gain]').innerText(), '+$120K')
    assert.equal(await page.locator('[data-hud=earlier]').innerText(), '1 EARLIER CUT · $400K')
    assert.equal(await page.locator('[data-hud=earned]').innerText(), '$520K')
    await page.evaluate(() => {
      const { sim, state } = window.flightTest
      const teammate = state.pilots[sim.join({ name: 'Mira', ship: 0 })]
      const blue = state.rocks.find(rock => rock.rare && !rock.respawn)!
      teammate.respawn = 0
      teammate.pos = { ...blue.pos, z: blue.pos.z + 60 }
      sim.input(teammate.id, { rot: teammate.rot, fire: 1, forward: 0, strafe: 0, lift: 0, boost: false })
      for (let i = 0; i < 180 && !teammate.mined; i++) window.flightTest.step()
    })
    await page.keyboard.down('Tab')
    await page.evaluate(() => window.flightTest.draw())
    const rows = page.locator('.flight-team.side-0 li')
    assert.equal(await rows.first().locator('strong').innerText(), '$600K')
    assert.equal(await rows.nth(1).locator('strong').innerText(), '$520K')
    assert.ok(await rows.nth(1).evaluate(row => row.classList.contains('is-local')))
    assert.equal(await page.locator('[data-hud=totalCash0]').innerText(), '$1,120,000')
    const last = await page.locator('.flight-team.side-1 li').last().boundingBox()
    assert.ok(last && last.y + last.height <= 568, 'All 40 rows must fit')
    await page.close()
  })

  await t.test('late assists stay visible through ship loss and the return flight', async () => {
    const page = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    const loss = await page.evaluate(() => {
      const { sim, pilot, state, draw } = window.flightTest
      const rival = state.pilots[sim.join({ name: 'Meridian', ship: 4 })]
      const target = state.pilots[sim.join({ name: 'Sirius', ship: 4 })]
      for (const p of state.pilots) if (p !== pilot) p.respawn = 60
      const idle = { forward: 0, strafe: 0, lift: 0, boost: false }
      // Tag the opening asteroid before switching to a passing ship.
      sim.input(pilot.id, { ...idle, rot: pilot.rot, fire: 1 })
      sim.step(1 / 60)
      pilot.safe = pilot.shield = target.respawn = target.shield = target.safe = 0
      pilot.hull = target.hull = 1
      target.pos = { ...pilot.pos, z: pilot.pos.z - 27 }
      sim.input(pilot.id, { ...idle, rot: pilot.rot, fire: 2 })
      const events = sim.step(1 / 60)
      rival.pos = { ...target.pos }
      rival.respawn = rival.safe = 0
      sim.input(rival.id, { ...idle, rot: rival.rot, fire: 2 })
      events.push(...sim.step(1 / 60))
      draw(events)
      // The rival can immediately finish the same rock from the other side.
      const rock = state.rocks[0]
      rival.pos = { ...rock.pos, z: rock.pos.z - 62 }
      sim.input(rival.id, { ...idle, rot: rival.rot, fire: 1 })
      return { kills: pilot.kills, losses: pilot.deaths, rival: rival.id }
    })
    assert.equal(loss.kills, 1)
    assert.equal(loss.losses, 1)
    const receipt = page.locator('[data-hud=reward]')
    assert.match(await page.locator('[data-hud=killer]').innerText(), /DESTROYED BY MERIDIAN/)
    assert.ok(await receipt.locator('[data-source=bounty]').isVisible())
    assert.match(await receipt.innerText(), /\+\$10K\s+BOUNTY/)
    await page.evaluate(id => {
      const flight = window.flightTest
      for (let i = 0; i < 120 && !flight.state.pilots[id].mined; i++) flight.step(null)
    }, loss.rival)
    assert.ok(await page.locator('.flight-loss').isVisible())
    assert.match(await receipt.innerText(), /\+\$25K\s+MINING ASSIST/)
    assert.equal(await page.locator('[data-hud=earned]').innerText(), '$35K')
    await page.evaluate(() => {
      const flight = window.flightTest
      for (let i = 0; i < 120 && flight.pilot.respawn; i++) flight.step(null)
    })
    assert.ok(await page.locator('.flight-loss').isHidden())
    assert.equal(await page.locator('[data-hud=zone]').innerText(), 'NO MAN ZONE')
    assert.match(await receipt.innerText(), /MINING ASSIST/)
    assert.doesNotMatch(await receipt.innerText(), /DESTROYED/)
    const recap = page.locator('[data-hud=recap]')
    assert.ok(await recap.isHidden(), 'The real receipt takes priority')
    await page.evaluate(() => {
      for (let i = 0; i < 110; i++) window.flightTest.step(null)
    })
    assert.ok(await receipt.isHidden())
    assert.match(await recap.innerText(), /LAST LOSS · MERIDIAN\s+ASSIST \$25K/)
    assert.equal(await page.locator('[data-hud=earned]').innerText(), '$35K')
    await page.close()
  })

  await t.test('held standings report incoming damage and a full loss through relaunch', async () => {
    for (const [width, height] of [[1280, 720], [568, 320], [320, 568]]) {
      const mobile = width < 600
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile })
      page.on('pageerror', e => errors.push(e.message))
      await page.goto(url)
      const fly = page.getByRole('button', { name: 'Fly' })
      const session = await page.context().newCDPSession(page)
      if (mobile) {
        await fly.tap()
        const scores = await page.locator('[data-flight=scores]').boundingBox()
        assert.ok(scores)
        const press = { x: scores.x + scores.width / 2, y: scores.y + scores.height / 2 }
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [press] })
      } else {
        await fly.click()
        await page.keyboard.down('Tab')
      }
      const message = page.locator('[data-hud=statusMessage]')
      for (const room of [undefined, 'AC4319']) {
        await page.evaluate(code => window.flightTest.draw([], code), room)
        const shortcut = mobile ? (room ? 'FLIGHT MENU' : 'PAUSE') : 'ESC'
        assert.equal(await message.innerText(), shortcut + ' → HANGAR · CHANGES ON NEXT LAUNCH')
        assert.ok(await message.evaluate(el => el.scrollWidth <= el.clientWidth))
      }
      await page.evaluate(() => {
        const { sim, pilot, state } = window.flightTest
        const rival = state.pilots[sim.join({ name: 'Meridian', ship: 4 })]
        for (const p of state.pilots) if (p !== pilot && p !== rival) p.respawn = 60
        rival.pos = { ...pilot.pos, z: pilot.pos.z - 32 }
        pilot.safe = pilot.shield = 0
        pilot.hull = 55
        sim.input(rival.id, { rot: rival.rot, forward: 0, strafe: 0, lift: 0, boost: false, fire: 2 })
        window.flightTest.step(null)
      })
      const status = page.locator('[data-hud=flightStatus]')
      assert.ok(await status.isVisible())
      const hull = await page.evaluate(() => Math.ceil(window.flightTest.pilot.hull))
      assert.ok(hull > 0 && hull < 55)
      assert.match(await status.innerText(), /TAKING FIRE/)
      assert.equal(await page.locator('[data-hud=statusDetail]').innerText(), `HULL ${hull} · SHIELD 0`)
      await page.evaluate(() => {
        for (let i = 0; i < 60 && !window.flightTest.pilot.respawn; i++) window.flightTest.step(null)
      })
      assert.match(await status.innerText(), /DESTROYED BY MERIDIAN\s+RELAUNCH IN 2\.0 S/)
      const bar = await status.boundingBox()
      const last = await page.locator('.flight-team li').last().boundingBox()
      assert.ok(bar && last && bar.y >= last.y + last.height && bar.y + bar.height <= height)
      await page.evaluate(() => {
        for (let i = 0; i < 275; i++) window.flightTest.step(null)
      })
      assert.match(await status.innerText(), /RELAUNCHED · NO MAN ZONE/)
      if (mobile) await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      else await page.keyboard.up('Tab')
      await page.evaluate(() => window.flightTest.draw())
      assert.ok(await status.isHidden())
      assert.equal(await page.locator('[data-hud=recap]').innerText(), 'LAST LOSS · MERIDIAN')
      assert.equal(await page.locator('.route-name').innerText(), 'COMBAT ZONE')
      await page.evaluate(() => {
        for (let i = 0; i < 150; i++) window.flightTest.step(null)
      })
      assert.ok(await page.locator('[data-hud=recap]').isHidden())
      await page.close()
    }
  })

  await t.test('hot zone preview points to the next stop and clears on arrival', async () => {
    const page = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Fly' }).tap()
    // Keep this observer alive while both teams mine through a full 35-second leg.
    await page.evaluate(() => { window.flightTest.pilot.safe = 36 })
    const tick = (count: number) => page.evaluate(n => {
      for (let i = 0; i < n; i++) window.flightTest.step()
    }, count)
    const bonus = page.locator('[data-hud=zoneBonus]')
    const next = page.locator('[data-hud=nextZone]')
    const info = page.locator('[data-hud=zoneInfo]')
    await tick(20 * 60 - 1)
    const extra = await page.evaluate(() => window.flightTest.state.hotZone.bonus)
    assert.ok(extra[0] + extra[1] > 0)
    assert.equal(await bonus.innerText(), `HOT BONUS ${compactCash(extra[0])} / ${compactCash(extra[1])}`)
    assert.ok(await next.isHidden())
    await tick(1)
    assert.ok(await bonus.isHidden())
    assert.ok(await next.isVisible())
    assert.match(await info.innerText(), /MOVES IN 5 S/)
    const preview = await next.innerText()
    const position = await page.evaluate(() => window.flightTest.pilot.pos)
    const bearing = await next.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--bearing')))
    assert.notEqual(await next.evaluate(el => getComputedStyle(el, '::after').transform), 'none')
    await tick(5 * 60)
    assert.match(await info.innerText(), /ZONE MOVING/)
    await tick(10 * 60 - 1)
    const finalPreview = await next.innerText()
    await tick(1)
    // A passing ship can nudge this observer during transit. Each preview
    // must lead to the same destination from its own viewing position.
    const arrival = await page.evaluate(start => {
      const { pilot, state: { hotZone } } = window.flightTest
      const dx = hotZone.pos.x - start.x
      const dy = hotZone.pos.y - start.y
      const dz = hotZone.pos.z - start.z
      const gap = Math.hypot(hotZone.pos.x - pilot.pos.x, hotZone.pos.y - pilot.pos.y, hotZone.pos.z - pilot.pos.z)
      return { distance: Math.ceil(Math.hypot(dx, dy, dz) - hotZone.radius), bearing: Math.atan2(dx, -dz),
        finalDistance: Math.ceil(gap - hotZone.radius) }
    }, position)
    assert.equal(preview, `NEXT ${arrival.distance} M`)
    assert.equal(finalPreview, `NEXT ${arrival.finalDistance} M`)
    // This pilot faces -Z. Allow for the downward pitch of the chase camera.
    assert.ok(Math.abs(bearing - arrival.bearing) < 0.05, 'Preview arrow pointed away from the destination')
    assert.ok(await next.isHidden())
    assert.equal(await bonus.innerText(), 'HOT BONUS $0 / $0')
    assert.doesNotMatch(await info.innerText(), /MOVING/)
    await page.close()
  })
  assert.deepEqual(errors, [])
})
