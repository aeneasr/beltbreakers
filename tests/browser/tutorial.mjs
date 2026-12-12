// node tests/browser/tutorial.mjs http://127.0.0.1:4173/
// Use only the production interface. Each new page has its own fresh profile.
import assert from 'node:assert/strict'
import { launch, openGame, button, hud, mine, checkHotCut, chipInSight, skipTutorial, waitForMenu } from './flight.mjs'

const server = process.argv[2] ?? 'http://127.0.0.1:4173/'
const dir = 'test-results/tutorial-' + Date.now()
const errors = []
const shot = (page, name) => page.screenshot({ path: dir + '/' + name + '.png' })
const heading = (page, name) => page.getByRole('heading', { name: new RegExp('^' + name + '$', 'i') })
const task = (page, text) => hud(page, 'task').filter({ hasText: text })

async function menuShot(page, name) {
  await waitForMenu(page)
  await shot(page, name)
}

async function checkPayoutGuide(page) {
  const text = await page.locator('#menu').innerText()
  assert.match(text, /\$100M\b/i)
  assert.match(text, /30 min/i)
  assert.match(text, /\$25K\b/i)
  assert.match(text, /\$1M\b/i)
  assert.match(text, /×3.*×6/i)
  assert.doesNotMatch(text, /\b(points?|credits?|CR)\b/i)
}

// Hold actual controls until the next visible instruction. The touch pilot
// presses the screen coordinates of the rendered button, including for boost.
async function hold(page, touch, key, label, until, capture) {
  if (touch) {
    const box = await button(page, label).boundingBox()
    assert.ok(box, label + ' must be visible')
    const point = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  } else if (key === 'MouseLeft') await page.mouse.down()
  else if (key === 'MouseRight') await page.mouse.down({ button: 'right' })
  else await page.keyboard.down(key)
  try {
    if (typeof until === 'function') await until()
    else await until.waitFor()
    if (capture) await shot(page, capture)
  } finally {
    if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    else if (key === 'MouseLeft') await page.mouse.up()
    else if (key === 'MouseRight') await page.mouse.up({ button: 'right' })
    else await page.keyboard.up(key)
  }
}

// Aim inside the bracket. Stopping at the very edge can lose a moving
// ship again as it slows after the pass.
function onTarget(acquire) {
  const box = document.querySelector('.sight-lock')?.getBoundingClientRect()
  if (!acquire) return !box?.width
  return box?.width && Math.abs(box.x + box.width / 2 - innerWidth / 2) < box.width / 3
}

async function turn(page, touch, direction, acquire = true) {
  assert.equal(await page.locator('.sight-lock').isVisible(), !acquire)
  if (touch) return drag(page, touch, direction, () => page.evaluate(onTarget, acquire))
  const key = 'Arrow' + direction
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(onTarget, acquire)
  } finally { await page.keyboard.up(key) }
}

// Make one short drag, clear of the buttons.
async function drag(page, touch, direction, acquired) {
  const { width, height } = page.viewportSize()
  const finger = { id: 1, x: width / 2, y: height / 2 }
  const stepX = Math.round(height / 100) * (direction === 'Left' ? -1 : 1)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] })
  try {
    for (let step = 0; step < 15 && !await acquired(); step++) {
      finger.x += stepX
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finger] })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())))
    }
  } finally { await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
  assert.ok(await acquired(), 'Touch drag missed the target')
}

// Inspect the displayed health bar, then deliberately turn off the damaged
// target. Recenter must recover that target with the same damage and cash.
async function recover(page, touch, direction, prompt, cash) {
  const life = page.locator('.sight-life')
  await life.waitFor()
  const remaining = () => life.evaluate(el => Number(getComputedStyle(el).getPropertyValue('--remaining')))
  const damaged = await remaining()
  assert.ok(damaged > 0 && damaged < 1)
  await turn(page, touch, direction, false)
  await task(page, prompt).waitFor()
  assert.match(await hud(page, 'action').innerText(), touch ? /drag/i : /mouse.*arrow/i)
  assert.match(await button(page, 'Recenter ship').innerText(), /practice only/i)
  if (touch) await button(page, 'Recenter ship').tap()
  else await page.keyboard.press('t')
  await life.waitFor()
  assert.equal(await remaining(), damaged)
  assert.equal(await hud(page, 'practiceCash').innerText(), cash)
}

// Release the cutter between the large asteroid and its moving pieces.
// The pilot must acquire a new target and get a second, smaller award.
async function split(page, touch, ship) {
  const cash = hud(page, 'practiceCash')
  await page.locator('.sight-lock.is-big .sight-price').filter({ hasText: '$200K' }).waitFor()
  assert.equal(await hud(page, 'step').innerText(), '1')
  await hold(page, touch, 'MouseLeft', 'Mine asteroid', task(page, /\+\$200K/i))
  assert.equal(await cash.innerText(), '$200K')
  await shot(page, ship + '-split')
  await task(page, /aim at either chip/i).waitFor()
  assert.equal(await hud(page, 'step').innerText(), '2')
  await hud(page, 'action').filter({ hasText: touch ? /drag/i : /arrow/i }).waitFor()
  await shot(page, ship + '-choose-chip')
  const direction = touch ? 'Right' : 'Left'
  await turn(page, touch, direction)
  await task(page, /mine one of the chips/i).waitFor()
  await page.locator('.sight-lock.is-chip .sight-price').filter({ hasText: '$60K' }).waitFor()
  await shot(page, ship + '-chip')
  await hold(page, touch, 'f', 'Mine asteroid', () => page.waitForFunction(() => {
    const life = document.querySelector('.sight-life')
    return Number(getComputedStyle(life).getPropertyValue('--remaining')) < 0.75
  }))
  await page.locator('.sight.is-firing').waitFor({ state: 'hidden' })
  await recover(page, touch, direction, /aim at either chip/i, '$200K')
  await shot(page, ship + '-chip-recovered')
  await hold(page, touch, 'f', 'Mine asteroid', task(page, /\+\$60K/i))
  assert.equal(await cash.innerText(), '$260K')
}

async function lesson(page, touch) {
  const ship = touch ? 'Wraith' : 'Kestrel'
  const cash = hud(page, 'practiceCash')
  await task(page, /mine|break/i).waitFor()
  assert.equal(await cash.innerText(), '$0')
  assert.equal(await hud(page, 'clock').isVisible(), false)
  await hold(page, touch, 'r', 'Fire pulses', task(page, /cannot mine/i), ship + '-wrong-trigger')
  assert.equal(await cash.innerText(), '$0')
  await split(page, touch, ship)
  await shot(page, ship + '-mined')

  await task(page, /aim at the rival/i).waitFor()
  assert.equal(await hud(page, 'step').innerText(), '3')
  await shot(page, ship + '-before-turn')
  if (touch) {
    await hud(page, 'action').filter({ hasText: /drag/i }).waitFor()
    await page.locator('.route.is-hostile').waitFor()
  }
  await turn(page, touch, 'Right')
  await page.locator('.sight-lock.is-hostile .sight-label').filter({ hasText: 'Beacon' }).waitFor()
  await task(page, /destroy the rival/i).waitFor()
  await page.locator('.sight-lock.is-hostile .sight-price').filter({ hasText: '$40K' }).waitFor()
  assert.equal(await cash.innerText(), '$260K')
  await shot(page, ship + '-rival')
  const start = await page.locator('.sight-lock.is-hostile').boundingBox()
  // The first pulse starts Beacon's left pass. Let it cross the sight,
  // then follow it left and check the same bounty before finishing.
  await Promise.all([
    hold(page, touch, 'MouseRight', 'Fire pulses', task(page, /aim at the rival/i)),
    task(page, /track the rival ship/i).waitFor().then(async () => {
      await page.waitForFunction(x => {
        const box = document.querySelector('.sight-lock.is-hostile')?.getBoundingClientRect()
        return box?.width && box.x + box.width / 2 < x - 10
      }, start.x + start.width / 2)
      await shot(page, ship + '-track')
    }),
  ])
  await shot(page, ship + '-lost-lock')
  await turn(page, touch, 'Left')
  await task(page, /destroy the rival/i).waitFor()
  await page.locator('.sight-lock.is-hostile .sight-price').filter({ hasText: '$40K' }).waitFor()
  await shot(page, ship + '-follow')
  await recover(page, touch, 'Right', /aim at the rival/i, '$260K')
  await shot(page, ship + '-rival-recovered')
  await hold(page, touch, 'r', 'Fire pulses', task(page, /\+\$40K/i))
  assert.equal(await cash.innerText(), '$300K')
  await shot(page, ship + '-bounty')

  // Start the relative mouse move during the receipt. The next step
  // clears the previous input and starts just right of the return lane.
  const { width, height } = page.viewportSize()
  const center = { x: width / 2, y: height / 2 }
  if (!touch) await page.mouse.move(center.x, center.y)
  await task(page, /No Man Zone/).waitFor()
  assert.equal(await hud(page, 'step').innerText(), '4')
  const bearing = page.locator('.route-name')
  await bearing.filter({ hasText: 'Combat zone' }).waitFor()
  await page.locator('.route.is-return.is-edge').waitFor()
  await hud(page, 'action').filter({ hasText: /blue arrow/i }).waitFor()
  const distance = await page.locator('.route-distance').innerText()
  await shot(page, ship + '-steer-back')
  // A short left drag or mouse sweep turns the arrow into a diamond.
  // Do not use the practice aid for this maneuver.
  if (touch) {
    const finger = { id: 1, ...center }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] })
    try {
      finger.x -= 0.077 * Math.min(width, height)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finger] })
    } finally { await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
  } else {
    await page.mouse.move(center.x - 102, center.y)
  }
  await page.locator('.route.is-return.is-forward').waitFor()
  await hud(page, 'action').filter({ hasText: /release to brake/i }).waitFor()
  assert.equal(await page.locator('.route-distance').innerText(), distance)
  if (!touch) {
    await page.keyboard.press('v')
    await page.locator('#hud.is-cockpit').waitFor()
  }
  await shot(page, ship + '-return')
  // The return bearing switches from the combat boundary to the actual
  // bonus target while the pilot keeps flying toward the mining area.
  await Promise.all([
    hold(page, touch, 'Shift', 'Boost', task(page, /mine.*blue rock/i)),
    bearing.filter({ hasText: '6× Blue ore' }).waitFor().then(() => shot(page, ship + '-approach')),
  ])
  assert.equal(await hud(page, 'step').innerText(), '5')
  assert.match(await page.locator('.lesson-header').innerText(), /Hot 2×.*Rare 3×/i)
  await page.locator('.sight-lock.is-rare.is-hot .sight-price').filter({ hasText: '$600K' }).waitFor()
  assert.equal(await cash.innerText(), '$300K')
  await shot(page, ship + '-blue')
  if (!touch) {
    await page.keyboard.press('v')
    await page.locator('#hud.is-cockpit').waitFor({ state: 'hidden' })
  }
  await hold(page, touch, 'f', 'Mine asteroid', task(page, /\+\$600K/i))
  assert.equal(await cash.innerText(), '$900K')
  await shot(page, ship + '-bonus')
  await heading(page, 'Flight complete').waitFor()
  assert.deepEqual(await page.locator('.deck-practice-cash dd').allInnerTexts(), ['$200K', '$60K', '$40K', '$600K'])
  await page.locator('.deck-code').filter({ hasText: /\$900K.*not saved/i }).waitFor()
  await checkPayoutGuide(page)
  await menuShot(page, ship + '-complete')
  console.log(ship + ' completed all five steps with $900K in practice cash.')
}

// Replay can also mark training complete. Verify persistence first.
async function remembered(page, touch = false) {
  await page.reload()
  const press = name => touch ? button(page, name).tap() : button(page, name).click()
  await press('Single Player')
  await hud(page, 'clock').waitFor()
  if (touch) await press('Pause')
  else await page.keyboard.press('Escape')
  await press('Leave match')
  await button(page, 'Single Player').waitFor()
  assert.equal(await page.locator('.deck-credit').innerText(), '$0')
}

async function solo(browser) {
  const page = await openGame(browser, server, errors)
  await button(page, 'Single Player').click()
  await heading(page, 'First flight').waitFor()
  await menuShot(page, 'offer')
  await button(page, 'Start tutorial').click()
  await task(page, /mine|break/i).waitFor()
  await page.keyboard.press('Escape')
  await button(page, 'Main menu').click()
  // Cancelling without completing or skipping must leave the offer available.
  await button(page, 'Single Player').click()
  await heading(page, 'First flight').waitFor()
  await button(page, 'Start tutorial').click()
  await lesson(page)
  await button(page, 'Start match').click()
  await hud(page, 'clock').waitFor()
  const totals = await page.locator('[data-hud=teamCash0], [data-hud=teamCash1]').allInnerTexts()
  assert.deepEqual(totals, ['$0', '$0'])
  assert.equal(await hud(page, 'earned').innerText(), '$0')
  await page.keyboard.down('Tab')
  await hud(page, 'room').filter({ hasText: 'Solo' }).waitFor()
  assert.equal(await hud(page, 'standings').getByText('AI', { exact: true }).count(), 39)
  await shot(page, 'real-match')
  await page.keyboard.up('Tab')
  await page.locator('.sight-lock.is-big').waitFor()
  await shot(page, 'real-before-turn')
  await turn(page, null, 'Right', false)
  await shot(page, 'real-after-turn')
  await page.keyboard.press('Escape')
  await button(page, 'Leave match').click()
  await remembered(page)
  await button(page, 'Kestrel.*Helion.*').waitFor()
  await button(page, 'Flight guide').click()
  await page.locator('.deck-rules').filter({ hasText: /No Man Zone/ }).waitFor()
  await checkPayoutGuide(page)
  assert.match(await page.locator('.deck-rules').innerText(), /\$10K.*\$50K/i)
  await button(page, 'Start tutorial').click()
  await task(page, /mine|break/i).waitFor()
  await page.keyboard.press('k')
  await heading(page, 'Flight guide').waitFor()
  await button(page, 'Back').click()
  await button(page, 'Single Player').click()
  await mine(page)
  await page.close()
}

async function invitation(hostBrowser, guestBrowser) {
  const host = await openGame(hostBrowser, server, errors)
  await button(host, 'Multiplayer').click()
  await button(host, 'Host match').click()
  await skipTutorial(host)
  await button(host, 'Start match').waitFor()
  await button(host, 'Leave room').click()
  await button(host, 'Close room').click()
  await button(host, 'Single Player').waitFor()
  await host.reload()
  await button(host, 'Multiplayer').click()
  await button(host, 'Host match').click()
  await button(host, 'Start match').waitFor()
  const code = await host.locator('.deck-invite strong').innerText()
  const link = new URL(server)
  link.searchParams.set('room', code)
  const guest = await openGame(guestBrowser, server, errors, {
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
  })
  await button(guest, 'Next ship').tap()
  await button(guest, 'Wraith.*Umbra.*').waitFor()
  await guest.goto(link.href)
  const room = guest.getByRole('textbox', { name: /room code/i })
  assert.equal(await room.inputValue(), code)
  await button(guest, 'Join').tap()
  await heading(guest, 'First flight').waitFor()
  await button(guest, 'Back').tap()
  assert.equal(await room.inputValue(), code)
  await button(guest, 'Join').tap()
  await button(guest, 'Start tutorial').tap()
  await task(guest, /mine|break/i).waitFor()
  const touch = await guest.context().newCDPSession(guest)
  await split(guest, touch, 'invitation')
  await task(guest, /aim at the rival/i).waitFor()
  await button(guest, 'Recenter ship').tap()
  await task(guest, /destroy the rival/i).waitFor()
  assert.equal(await hud(guest, 'practiceCash').innerText(), '$260K')
  const pulse = button(guest, 'Fire pulses')
  // Chromium can report the default medium width even with outline-style none.
  const outline = () => pulse.evaluate(el => getComputedStyle(el).outlineStyle)
  await shot(guest, 'touch-recentered')
  assert.equal(await outline(), 'solid', 'The tutorial must highlight the pulse control')
  await host.locator('.deck-roster [data-team="1"] h3').getByText('0 / 20', { exact: true }).waitFor()
  await button(guest, 'Skip tutorial').tap()
  await guest.getByText('Waiting for host', { exact: true }).waitFor()
  await guest.locator('.deck-invite strong').filter({ hasText: code }).waitFor()
  await host.locator('.deck-roster [data-team="1"] h3').getByText('1 / 20', { exact: true }).waitFor()
  await menuShot(guest, 'invitation')
  await button(host, 'Start match').click()
  await hud(guest, 'clock').waitFor()
  await pulse.waitFor()
  await shot(guest, 'touch-after-skip')
  assert.equal(await outline(), 'none', 'The practice tool highlight must clear on skip')
  await button(guest, 'Flight menu').tap()
  await button(guest, 'Leave match').tap()
  await button(guest, 'Wraith.*Umbra.*').waitFor()
  assert.equal(await guest.locator('.deck-credit').innerText(), '$0')
  await host.keyboard.press('Escape')
  await button(host, 'Leave match').click()
  await button(host, 'End match').click()
  await button(host, 'Single Player').waitFor()
  await host.close()

  await remembered(guest, true)
  await button(guest, 'Flight guide').tap()
  await button(guest, 'Start tutorial').tap()
  await lesson(guest, touch)
  await button(guest, 'Flight guide').waitFor()
  await button(guest, 'Start solo').tap()
  await hud(guest, 'clock').waitFor()
  assert.equal(await hud(guest, 'earned').innerText(), '$0')
  const receipt = hud(guest, 'reward').locator('[data-source=mine]:visible')
  await hold(guest, touch, 'f', 'Mine asteroid', receipt)
  await checkHotCut(guest, 1)
  await shot(guest, 'touch-real-cut')
  const chip = guest.locator('.sight-lock.is-chip.is-hot')
  assert.equal(await guest.evaluate(chipInSight), false)
  await drag(guest, touch, 'Right', () => guest.evaluate(chipInSight))
  await chip.locator('.sight-price').filter({ hasText: '$120K' }).waitFor()
  await shot(guest, 'touch-real-chip')
  await hold(guest, touch, 'f', 'Mine asteroid', receipt.filter({ hasText: /\+\$120K/i }))
  await checkHotCut(guest, 1, true)
  await shot(guest, 'touch-chip-receipt')
  await button(guest, 'Pause').tap()
  await button(guest, 'Leave match').tap()
  await button(guest, 'Wraith.*Umbra.*').waitFor()
  const balance = await guest.locator('.deck-credit').innerText()
  assert.match(balance, /^\$(520|545),000$/)
  await guest.reload()
  await button(guest, 'Wraith.*Umbra.*').waitFor()
  assert.equal(await guest.locator('.deck-credit').innerText(), balance)
}

console.log('Tutorial check at', server, 'saving screenshots in', dir)
const browser = await launch()
let guest
try {
  await solo(browser)
  guest = await launch()
  await invitation(browser, guest)
  assert.deepEqual(errors, [], 'Browser errors')
  console.log('Tutorial passed. Skips, replay, original modes and unchanged balances were verified.')
} catch (error) {
  const pages = [browser, guest].flatMap(b => b?.contexts().flatMap(c => c.pages()) ?? [])
  await Promise.allSettled(pages.map((page, i) => shot(page, 'failure-' + i)))
  if (errors.length) console.error(errors)
  throw error
} finally {
  await guest?.close()
  await browser.close()
}
