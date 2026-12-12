// Run against a local build with node tests/browser/fleet.mjs http://127.0.0.1:4173/
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { button, dollars, hud, launch, openGame, skipTutorial } from './flight.mjs'
import { compareFleet } from './fleet-images.mjs'

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4173/')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a local game server.')
const dir = 'test-results/fleet-' + Date.now()
const source = 'evidence/tests/peer-round-v2.json'
const { authority, guest } = JSON.parse(await readFile(source, 'utf8'))
assert.equal(authority.balance, 18_025)
assert.equal(authority.earned, authority.balance)
for (const seat of [authority, guest]) {
  assert.equal(seat.peers.find(p => p.name === 'Dusk')?.earned, authority.balance)
}
const credits = authority.balance * 1_000

const fleet = ['Kestrel', 'Swift', 'Mantis', 'Bastion', 'Wraith', 'Talon', 'Reaver', 'Onyx']
  .map((name, i) => ({
    name, number: '0' + (i + 1), team: i < 4 ? 'Helion' : 'Umbra',
    price: [0, 1_000_000, 1_800_000, 2_800_000][i % 4],
  }))
const viewport = { width: 1440, height: 810 }
const errors = []
const report = {
  source, credits, setup: 'Temporary version 2 career with only Dusk’s recorded balance at $1,000 per legacy unit.',
  startedUTC: new Date().toISOString(), url: url.href, viewport, flights: [], frames: [], errors,
}
await mkdir(dir, { recursive: true })
console.log(dir, report.setup, '$' + credits.toLocaleString('en-US'))

async function shot(page, ship, view) {
  const file = [ship.number, ship.team, ship.name, view].join('-').toLowerCase() + '.jpg'
  const jpeg = await page.screenshot({ path: dir + '/' + file, type: 'jpeg', quality: 94 })
  const sha256 = createHash('sha256').update(jpeg).digest('hex')
  report.frames.push({ ship: ship.name, view, file, sha256 })
}

async function balance(page, selector) {
  const text = (await page.locator(selector).innerText()).trim()
  assert.match(text, /^\$\d{1,3}(?:,\d{3})*$/)
  return dollars(text)
}

async function preview(page) {
  await page.mouse.move(8, 8)
  // Allow the selection to reach the renderer and the menu transition to finish.
  await page.waitForTimeout(225)
  await page.locator('#flight[data-preview="ready"]').waitFor()
}

async function hangar(page, ship) {
  const { team, name, price } = ship
  ship.before = await balance(page, '.deck-credit')
  await button(page, 'Hangar').click()
  await button(page, team).click()
  await button(page, name + (price ? ', locked' : '')).click()
  await preview(page)
  assert.equal(await balance(page, '.hg-balance'), ship.before)
  assert.equal(await page.locator('.hg-id h2').textContent(), name)
  ship.role = (await page.locator('.hg-class').textContent()).trim()
  ship.specs = await page.locator('.hg-meter').evaluateAll(rows => Object.fromEntries(
    rows.map(row => [row.querySelector('span').textContent, row.querySelector('strong').textContent]),
  ))
  await shot(page, ship, '01-hangar')
  await button(page, 'Cockpit').click()
  await preview(page)
  assert.equal(await page.locator('.hg-cabin span').textContent(), team + name)
  await shot(page, ship, '02-preview')
  await button(page, 'Hangar').click()
  await preview(page)

  if (price) {
    await page.getByRole('button', { name: `Buy ${name} $${price / 1_000_000}M`, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Buy ' + name + '?' })
    await dialog.waitFor()
    ship.quote = await balance(page, 'dialog p strong')
    assert.equal(ship.quote, ship.before - price)
    await shot(page, ship, '03-quote')
    await dialog.getByRole('button', { name: 'Buy · $' + price.toLocaleString('en-US'), exact: true }).click()
  }
  await button(page, 'Equip').waitFor()
  ship.after = await balance(page, '.hg-balance')
  assert.equal(ship.before - ship.after, price)
  await button(page, 'Equip').click()
  await button(page, name + ', equipped').waitFor()
  await page.mouse.move(8, 8)
  await shot(page, ship, '04-equipped')
  await button(page, 'Back').click()
  await button(page, 'Single Player').waitFor()
  assert.equal(await page.locator('.deck-ship strong').textContent(), name)
  assert.equal(await balance(page, '.deck-credit'), ship.after)
}

async function hold(page, keys, operation) {
  try {
    for (const key of keys) await page.keyboard.down(key)
    await operation()
  } finally {
    for (const key of keys) await page.keyboard.up(key)
  }
}

async function flight(page, ship) {
  const helion = ship.team === 'Helion'
  const speed = hud(page, 'speed')
  const clock = hud(page, 'clock')
  const skip = button(page, 'Skip tutorial')
  await button(page, 'Single Player').click()
  await skip.or(clock).filter({ visible: true }).waitFor()
  ship.tutorialOffered = await skip.isVisible()
  assert.equal(ship.tutorialOffered, report.flights.length === 1,
    'Only the first solo launch should offer the tutorial.')
  if (ship.tutorialOffered) await skipTutorial(page)
  await clock.waitFor()
  assert.equal(await skip.isVisible(), false)
  await speed.filter({ hasText: /^0$/ }).waitFor()
  await hud(page, 'boost').filter({ hasText: /^100%$/ }).waitFor()
  assert.equal(await hud(page, 'hull').textContent(), ship.specs.Hull)
  assert.equal(await hud(page, 'shield').textContent(), ship.specs.Shield)
  await shot(page, ship, '05-idle')
  await page.keyboard.press('v')
  await page.locator('#hud.is-cockpit').waitFor()
  await speed.waitFor({ state: 'hidden' })
  await page.waitForTimeout(160)
  await shot(page, ship, '06-flight-deck')
  await page.keyboard.press('v')
  await speed.waitFor()

  // Use forward thrust during the bank so the direction is visible in the exhaust.
  await hold(page, helion ? ['w', 'd', 'ArrowRight'] : ['w', 'a', 'ArrowLeft'], async () => {
    await page.waitForTimeout(395)
    await speed.filter({ hasText: /^[1-9]\d+$/ }).waitFor()
    ship.bankSpeed = Number(await speed.innerText())
    await shot(page, ship, '07-bank')
  })
  await hold(page, ['Shift'], async () => {
    await page.locator('#hud.is-boosting').waitFor()
    await hud(page, 'boost').filter({ hasText: /^[0-8]?\d%$/ }).waitFor()
    ship.boostSpeed = Number(await speed.innerText())
    assert.ok(ship.boostSpeed > ship.bankSpeed, 'Boost did not accelerate ' + ship.name)
    await shot(page, ship, '08-boost')
  })
  await hold(page, ['Tab'], async () => {
    await hud(page, 'room').filter({ hasText: 'Solo' }).waitFor()
    const board = hud(page, 'standings')
    const teams = board.getByRole('list')
    for (const team of [0, 1]) assert.equal(await teams.nth(team).getByRole('listitem').count(), 20)
    const local = teams.nth(helion ? 0 : 1).locator('li.is-local')
    await local.getByText(ship.name, { exact: true }).waitFor()
    ship.bots = await board.getByText('AI', { exact: true }).count()
    assert.equal(ship.bots, 39)
    await shot(page, ship, '09-standings')
  })
  await page.keyboard.press('Escape')
  await button(page, 'Leave match').click()
  await button(page, 'Single Player').waitFor()
  assert.equal(await balance(page, '.deck-credit'), ship.after)
}

async function checkSave(page) {
  const assets = await page.evaluate(() => performance.getEntriesByType('resource').map(e => new URL(e.name).pathname))
  const response = await page.reload()
  report.htmlSha256 = createHash('sha256').update(await response.body()).digest('hex')
  await button(page, 'Single Player').waitFor()
  report.saved = {
    credits: await balance(page, '.deck-credit'),
    equipped: await page.locator('.deck-ship strong').textContent(),
    owned: [],
  }
  assert.equal(report.saved.credits, 6_825_000)
  assert.equal(report.saved.equipped, 'Bastion')
  await button(page, 'Hangar').click()
  for (const team of ['Helion', 'Umbra']) {
    await button(page, team).click()
    for (const { name } of fleet.filter(ship => ship.team === team)) {
      await button(page, name + (name === report.saved.equipped ? ', equipped' : '')).waitFor()
      report.saved.owned.push(name)
      for (const folder of ['fleet', 'cockpits']) {
        const path = '/' + folder + '/' + name.toLowerCase() + '.glb'
        assert.ok(assets.includes(path), 'Missing asset ' + path)
      }
    }
  }
}

const browser = await launch()
let page
try {
  report.chromium = browser.version()
  page = await openGame(browser, url.href, errors, {
    viewport, deviceScaleFactor: 1,
    storageState: { cookies: [], origins: [{ origin: url.origin, localStorage: [
      { name: 'beltbreakers.career.v2', value: JSON.stringify({ credits }) },
    ] }] },
  })
  assert.equal(await balance(page, '.deck-credit'), credits)
  // Visit Umbra first so even the default Kestrel requires the Equip button.
  for (const ship of [...fleet.slice(4), ...fleet.slice(0, 4)]) {
    report.flights.push(ship)
    await hangar(page, ship)
    await flight(page, ship)
    console.log(ship.name, 'complete', '$' + ship.after.toLocaleString('en-US'))
  }
  await checkSave(page)
  await page.close()
  assert.deepEqual(errors, [])
  assert.equal(new Set(report.frames.map(f => f.file)).size, 70)
  report.spent = report.credits - report.saved.credits
  assert.equal(report.spent, 11_200_000)
  await compareFleet(browser, dir, report)
  console.log('Eight ships passed. Saved all 70 frames and three comparison sheets in', dir)
} catch (error) {
  errors.push(error.message)
  if (page && !page.isClosed()) await page.screenshot({ path: dir + '/failure.png' }).catch(() => {})
  throw error
} finally {
  await browser.close()
  await writeFile(dir + '/sweep.json', JSON.stringify(report, null, 2) + '\n')
}
