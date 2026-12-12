// Optional real-time acceptance run. Start npm run dev on a stable checkout.
// node tests/browser/match.mjs http://127.0.0.1:5173/
// Requires Playwright Chromium, FFmpeg and ffprobe. Allow one full round.
import assert from 'node:assert/strict'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { startCapture } from '../../scripts/capture.mjs'
import {
  launch, openGame, button, hud, pilot, mine, preflight, waitForMenu,
  dollars, checkTeamTotals, liveHangar, buyInterceptor,
} from './flight.mjs'
import { writeReport } from './match-report.mjs'

const server = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(server.hostname), 'Use a local development server.')
const dir = 'test-results/match-' + Date.now()
await mkdir(dir, { recursive: true })
console.log('Full match at', server.origin, 'saving evidence in', dir)
const crew = [
  { name: 'Falcon', team: 'Helion', starter: 'Kestrel', ship: 'Mantis', width: 1280, height: 720 },
  { name: 'Sirocco', team: 'Umbra', starter: 'Wraith', ship: 'Reaver', width: 960, height: 540 },
]
const errors = []
const browsers = []
const pages = []
let take

// Finish the live page once, before a reload or any failure diagnostics.
async function saveRecording() {
  const recording = take
  take = null
  await recording?.finish()
}

async function still(page, name) {
  take?.mark(name)
  await page.screenshot({ path: dir + '/' + name + '.png' })
}

async function menuStill(page, i, screen) {
  await waitForMenu(page)
  await still(page, crew[i].name + '-' + screen)
}

// Each pilot can see the same text and marker positions as a player. A ship
// loss hides the instruments. Do not treat the hidden balance as zero.
function instruments() {
  const visible = el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible'
  const read = sel => {
    const el = document.querySelector(sel)
    return el && visible(el) ? el.textContent.trim() : null
  }
  const label = key => read('[data-hud="' + key + '"]')
  const marks = sel => [...document.querySelectorAll(sel)].filter(visible).map(el => {
    const r = el.getBoundingClientRect()
    return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]
  })
  const receipts = [...document.querySelectorAll('[data-hud=reward] > div')].filter(visible).map(row => {
    const detail = row.querySelector('strong')
    return {
      source: row.dataset.source, amount: row.querySelector('b').textContent.trim(),
      title: row.querySelector('span').textContent.trim(), detail: visible(detail) ? detail.textContent.trim() : '',
    }
  })
  return {
    clock: label('clock'), teamCash: [label('teamCash0'), label('teamCash1')], earned: label('earned'),
    mined: label('mined'), receipts, earlier: label('earlier'), lost: label('delay'), zone: label('zone'), speed: label('speed'),
    hull: label('hull'), shield: label('shield'),
    target: read('.sight-label'), price: read('.sight-price'), hostile: !!marks('.sight-lock.is-hostile').length,
    sight: marks('.sight')[0], gold: marks('.flight-contact.is-bonus'), rare: marks('.flight-contact.is-rare'),
    enemies: marks('.flight-contact.is-rival'), route: marks('.route')[0],
    edge: !!marks('.route.is-edge').length, forward: !!marks('.route.is-forward').length,
    results: read('.deck-final'), alert: read('[role=alert]'),
  }
}

// Both pilots mine and defend themselves. The guest also pursues nearby
// rivals and uses normal thrust on the return flight. The host uses boost.
function choose(view, guest, seconds) {
  if (!view.sight || view.lost) return []
  if (view.target) return [view.hostile ? 'r' : 'f']
  const [x, y] = view.sight
  const steer = (a, b, margin) => {
    const keys = []
    if (Math.abs(a - x) > margin) keys.push(a > x ? 'ArrowRight' : 'ArrowLeft')
    if (Math.abs(b - y) > margin) keys.push(b > y ? 'ArrowDown' : 'ArrowUp')
    return keys
  }
  const outside = view.zone === 'No Man Zone'
  const hot = view.zone === 'Hot zone'
  const intercept = guest && (hot || seconds % 18 < 7)
  const ore = view.rare.length ? view.rare : view.gold
  const targets = ore.length ? ore : intercept ? view.enemies : []
  if (!outside && targets.length) {
    // The target marker appears just above the object.
    const drop = ore.length ? 45 : 21
    const gap = ([a, b]) => Math.hypot(a - x, b + drop - y)
    const [a, b] = targets.reduce((best, point) => gap(point) < gap(best) ? point : best)
    const turn = steer(a, b + drop, 19)
    return turn.length ? turn : ['w']
  }
  if (view.route) {
    const [a, b] = view.route
    const aligned = view.forward || (outside && !view.edge && Math.abs(a - x) < 20)
    const turn = aligned ? [] : steer(a, b, view.edge ? 24 : 63)
    if (view.edge && turn.length) return turn
    return [...turn, outside && !guest && !turn.length ? 'Shift' : 'w']
  }
  if (hot && seconds % 0.62 < 0.4) return [guest ? 'ArrowLeft' : 'ArrowRight']
  return ['w']
}

async function drive(page, held, keys) {
  for (const key of held) if (!keys.includes(key)) await page.keyboard.up(key)
  for (const key of keys) if (!held.includes(key)) await page.keyboard.down(key)
}

// Check the pilot's live ship in the other browser. The guest uses a narrow
// viewport that omits ship names from the standings.
async function guestShip(host, ship) {
  await host.keyboard.down('Tab')
  try {
    const row = host.locator('.flight-team .is-peer')
    await row.getByText(crew[1].name, { exact: true }).waitFor()
    await row.getByText(ship, { exact: true }).waitFor()
    await checkTeamTotals(host)
    await still(host, 'Falcon-sees-' + ship)
  } finally { await host.keyboard.up('Tab') }
}

async function queueTalon(host, guest) {
  await liveHangar(guest, 'Wraith', 'Umbra')
  const balance = guest.locator('.hg-balance')
  const before = dollars(await balance.innerText())
  await buyInterceptor(guest, 'Talon')
  await guest.locator('.hg-locked small').filter({ hasText: 'Wraith' }).waitFor()
  const after = dollars(await balance.innerText())
  await menuStill(guest, 1, 'live-refit')
  await button(guest, 'Back').click()
  await guest.locator('.deck-active').filter({ hasText: 'Wraith' }).waitFor()
  await guest.locator('.deck-queued').filter({ hasText: 'Talon' }).waitFor()
  await menuStill(guest, 1, 'queued')
  await button(guest, 'Resume').click()
  await hud(guest, 'clock').waitFor()
  const resumed = dollars(await hud(guest, 'earned').innerText())
  // A delayed assist can arrive on either side of the purchase.
  assert.ok(before <= after + 1_000_000 && after + 1_000_000 <= resumed)
  assert.equal(await hud(guest, 'hull').innerText(), '110')
  await guestShip(host, 'Wraith')
  // Keep the cockpit camera selected for the first flight in Talon.
  await guest.keyboard.press('v')
  await guest.locator('#hud.is-cockpit').waitFor()
  console.log('Talon queued. Both pilots still see Wraith.')
  return { before, after, resumed }
}

// Open the Hangar during a normal loss countdown. The preview stays open
// while the active ship and warning update in the background.
async function shopThroughRelaunch(i, ship) {
  const page = pages[i]
  const { name, starter, team } = crew[i]
  await liveHangar(page, starter, team)
  const active = page.locator('.hg-locked small')
  await active.filter({ hasText: 'Lost · ' + starter }).waitFor()
  await page.locator('.hg-warning').filter({ hasText: /waiting to relaunch/i }).waitFor()
  await menuStill(page, i, 'waiting')
  await active.filter({ hasText: 'Current · ' + ship }).waitFor()
  const launched = Date.now()
  await page.locator('.hg-warning').filter({ hasText: /vulnerable/i }).waitFor()
  await menuStill(page, i, 'relaunched')
  await button(page, 'Back').click()
  await page.locator('.deck-active').filter({ hasText: ship }).waitFor()
  assert.equal(await page.locator('.deck-queued').isVisible(), false)
  await menuStill(page, i, 'active')
  await button(page, 'Resume').click()
  await hud(page, 'zone').filter({ hasText: 'No Man Zone' }).waitFor()
  const cockpit = page.locator('#hud.is-cockpit')
  if (i === 1) await cockpit.waitFor()
  else assert.equal(await cockpit.isVisible(), false)
  assert.equal(await hud(page, 'hull').innerText(), i === 1 ? '80' : '110')
  assert.equal(await hud(page, 'shield').innerText(), i === 1 ? '45' : '60')
  // Check each camera at the same return point. Both resume in chase view.
  if (i === 0) await page.keyboard.press('v')
  await cockpit.waitFor()
  await still(page, name + '-return-cockpit')
  await page.keyboard.press('v')
  await hud(page, 'speed').waitFor()
  assert.equal(await cockpit.isVisible(), false)
  await still(page, name + '-relaunch')
  console.log(name, 'relaunched in', ship, 'with the Hangar open. Both cameras returned.')
  return launched
}

async function play() {
  const [host, guest] = pages
  const live = {}
  const seen = new Set()
  const start = Date.now()
  take.mark('Tracking starts')
  let next = 0, held = [[], []], hostReturned = false
  while (Date.now() - start < 31 * 60_000) {
    const tick = Date.now()
    const views = await Promise.all(pages.map(page => page.evaluate(instruments)))
    const t = (Date.now() - start) / 1000
    // Both pilots test a return. The guest also changes hull before a loss.
    const pilot = views[1]
    const buy = !live.purchase && pilot.zone === 'No Man Zone' && dollars(pilot.earned) >= 1_000_000
    const guestLoss = live.purchase && !live.loss && pilot.lost
    const quote = live.relaunch && !live.quote && pilot.zone && pilot.teamCash.some(v => dollars(v) >= 97_000_000)
    const hostLoss = live.relaunch && !hostReturned && !quote && views[0].lost
    const shopping = buy || guestLoss || hostLoss || quote
    const keys = views.map((view, i) => shopping ? [] : choose(view, i === 1, t))
    await Promise.all(pages.map((page, i) => drive(page, held[i], keys[i])))
    held = keys
    await appendFile(dir + '/flight.jsonl', JSON.stringify({ t, views, keys }) + '\n')
    for (const [i, v] of views.entries()) {
      if (v.alert) throw new Error(v.alert)
      const recent = v.receipts[0]
      const event = v.lost ? 'loss' : v.zone === 'No Man Zone' ? 'return'
        : recent?.source !== 'mine' ? recent?.source
        : recent.detail.includes('Rare') ? 'blue' : recent.detail.includes('Chip') ? 'chip'
        : recent.detail.includes('Hot') ? 'bonus' : 'cut'
      const label = crew[i].name + '-' + event
      if (event && !seen.has(label)) {
        seen.add(label)
        await still(pages[i], label)
      }
    }
    if (views.every(v => v.results)) {
      if (!hostReturned) errors.push('Host missed a loss with the Hangar open')
      return live
    }
    if (buy) live.purchase = { t, ...await queueTalon(host, guest) }
    if (guestLoss) {
      live.loss = t
      live.relaunch = (await shopThroughRelaunch(1, 'Talon') - start) / 1000
      await guestShip(host, 'Talon')
    }
    if (hostLoss) {
      await shopThroughRelaunch(0, 'Kestrel')
      hostReturned = true
    }
    if (quote) {
      // The final snapshot must close both a normal preview and an
      // unconfirmed quote. Neither pilot has left the match.
      await Promise.all([liveHangar(host, 'Kestrel', 'Helion'), liveHangar(guest, 'Talon', 'Umbra')])
      await button(guest, 'Upgrades').click()
      await button(guest, 'Pulse.*').click()
      await guest.getByRole('dialog', { name: /Upgrade Pulse/i }).waitFor()
      await Promise.all([menuStill(host, 0, 'finish-preview'), still(guest, 'Sirocco-open-quote')])
      live.quote = t
    }
    if (t >= next) {
      const status = views.map(v => v.clock ? [v.clock, v.teamCash.join('–'), v.lost || v.earned].join(' ')
        : v.results ? 'Results' : 'Hangar').join(' / ')
      console.log(status)
      take.mark(status)
      next = t + 15
    }
    await wait(Math.max(10, 78 - (Date.now() - tick)))
  }
  throw new Error('No results after 31 minutes.')
}

async function roster(page, i, room, rematch) {
  assert.equal(await page.locator('.hangar, dialog').count(), 0)
  assert.equal(await page.locator('#hud.is-cockpit').isVisible(), false)
  await page.keyboard.down('Tab')
  try {
    await hud(page, 'room').filter({ hasText: room }).waitFor()
    const board = hud(page, 'standings')
    for (const [team, member] of crew.entries()) {
      const row = board.locator('ol').nth(team).locator('li').filter({ hasText: member.name })
      await row.getByText(member.name, { exact: true }).waitFor()
      // Only the wider viewport shows the two ship names.
      if (i === 0) await row.getByText(rematch ? member.ship : member.starter, { exact: true }).waitFor()
    }
    assert.equal(await board.getByText('AI', { exact: true }).count(), 38)
    await checkTeamTotals(page)
    await still(page, crew[i].name + (rematch ? '-rematch' : '-board'))
  } finally { await page.keyboard.up('Tab') }
}

async function result(page, i) {
  await menuStill(page, i, 'result')
  assert.equal(await page.locator('.hangar, dialog').count(), 0)
  const cells = await page.locator('.deck-final tbody tr').evaluateAll(rows =>
    rows.map(row => [...row.querySelectorAll('td')].map(cell => cell.innerText)))
  const teams = cells.map(([mined, cash]) => [Number(mined), dollars(cash)])
  const stats = await page.locator('.deck-stats dd').allInnerTexts()
  const earned = dollars(stats.pop())
  const [mined, hot, kills, losses] = stats.map(Number)
  const note = (await page.locator('.deck-victory:visible').allInnerTexts()).join('')
  const victory = note ? dollars(note.match(/\$[\d,.]+[KM]?/)[0]) : 0
  const verdict = await page.locator('.deck-head h2').textContent()
  const limit = await page.locator('.deck-head .deck-code').textContent()
  return { teams, mined, hot, kills, losses, victory, earned, verdict, limit }
}

async function refit(page, i, budget) {
  const { ship } = crew[i]
  const balance = page.locator('.hg-balance')
  assert.equal(dollars(await balance.innerText()), budget)
  await button(page, ship + ', locked').click()
  await button(page, 'Buy ' + ship + '.*').click()
  await button(page, 'Buy · \\$1,800,000').click()
  await button(page, 'Equip').click()
  await button(page, ship + ', equipped').waitFor()
  await button(page, 'Upgrades').click()
  await button(page, 'Cutter.*').click()
  await button(page, 'Buy · \\$300,000').click()
  await page.getByRole('status').filter({ hasText: /cutter upgraded/i }).waitFor()
  await button(page, 'Ship details').click()
  assert.equal(dollars(await balance.innerText()), budget - 2_100_000)
  await page.locator('#flight[data-preview="ready"]').waitFor()
  await menuStill(page, i, 'refit')
  await button(page, 'Back').click()
  await page.locator('.deck-next').filter({ hasText: ship }).waitFor()
  await menuStill(page, i, 'next')
}

async function betweenRounds(host, guest, results) {
  const hostStatus = host.locator('.deck-guests')
  const unready = hostStatus.filter({ hasText: /1 guest · 0 ready/i })
  const ready = hostStatus.filter({ hasText: /1 guest · 1 ready/i })
  await unready.waitFor()
  const restart = button(host, 'Rematch')
  assert.ok(await restart.evaluate(el => !el.disabled), 'Ready is optional')
  await button(guest, 'Ready').click()
  await button(guest, 'Undo ready').waitFor()
  await ready.waitFor()
  await Promise.all(pages.map((page, i) => menuStill(page, i, 'ready')))

  // Keep the host on results until the guest's refit clears the ready flag.
  await button(guest, 'Hangar').click()
  await guest.locator('.hg-balance').waitFor()
  await unready.waitFor()
  await menuStill(host, 0, 'guest-refitting')
  await button(host, 'Hangar').click()
  await Promise.all(pages.map((page, i) => refit(page, i, results[i].budget)))
  await unready.waitFor()
  await button(guest, 'Ready').click()
  await ready.waitFor()
  await button(guest, 'Undo ready').click()
  await unready.waitFor()
  await button(guest, 'Ready').click()
  await button(guest, 'Undo ready').waitFor()
  await ready.waitFor()
  await Promise.all(pages.map((page, i) => menuStill(page, i, 'ready-again')))
  // The host can restart while the guest is still inspecting a cockpit.
  await button(guest, 'Hangar').click()
  await unready.waitFor()
  await button(guest, 'Cockpit').click()
  await guest.locator('.hg-cabin span').filter({ hasText: crew[1].ship }).waitFor()
  await guest.locator('#flight[data-preview="ready"]').waitFor()
  await menuStill(guest, 1, 'rematch-preview')
  await restart.click()
}

async function run() {
  for (const [i, { width, height }] of crew.entries()) {
    const browser = await launch()
    browsers.push(browser)
    const url = new URL(server.pathname, server.origin)
    if (!i) url.searchParams.set('capture', '1')
    pages.push(await openGame(browser, url.href, errors, { viewport: { width, height } }))
  }
  const [host, guest] = pages
  take = await startCapture(host, dir + '/lead.webm')
  await Promise.all(pages.map((p, i) => pilot(p, crew[i].name)))
  const room = await preflight(host, guest, crew.map(member => member.name), { freshHost: true })
  await Promise.all(pages.map((page, i) => menuStill(page, i, 'preflight')))
  await button(host, 'Start match').click()
  await Promise.all(pages.map(page => hud(page, 'clock').waitFor()))
  await Promise.all(pages.map((page, i) => roster(page, i, room, false)))
  const live = await play()
  const results = await Promise.all(pages.map(result))
  results[1].live = live
  for (const result of results) result.budget = result.earned - (result.live?.purchase ? 1_000_000 : 0)
  console.log('Round complete', results)
  await writeFile(dir + '/results.json', JSON.stringify(results, null, 2) + '\n')
  if (live.purchase) await guest.locator('.deck-next').filter({ hasText: 'Talon' }).waitFor()
  await betweenRounds(host, guest, results)
  await Promise.all(pages.map(page => hud(page, 'clock').waitFor()))
  await Promise.all(pages.map((page, i) => roster(page, i, room, true)))
  await Promise.all(pages.map((page, i) => mine(page, i)))
  await Promise.all(pages.map((page, i) => still(page, crew[i].name + '-flight2')))
  for (const i of [1, 0]) {
    const page = pages[i]
    const shown = dollars(await hud(page, 'earned').innerText())
    await page.keyboard.press('Escape')
    await button(page, 'Leave match').click()
    if (i === 0) await button(page, 'End match').click()
    await button(page, 'Single Player').waitFor()
    const balance = dollars(await page.locator('.deck-credit').innerText())
    const extra = balance - (results[i].budget - 2_100_000)
    assert.ok(shown >= 400_000 && (extra === shown || extra === shown + 25_000), 'Rematch earnings did not settle')
    Object.assign(results[i], { balance, extra })
  }
  await saveRecording()
  for (const [i, page] of pages.entries()) {
    await page.reload()
    await button(page, 'Hangar').click()
    await button(page, crew[i].ship + ', equipped').waitFor()
    await page.locator('.hg-meter').filter({ has: page.getByText('Mining', { exact: true }) })
      .getByText('145%', { exact: true }).waitFor()
    results[i].reloaded = dollars(await page.locator('.hg-balance').innerText())
    await page.locator('#flight[data-preview="ready"]').waitFor()
    await menuStill(page, i, 'reload')
  }
  await writeReport(dir, crew, results, errors)
  assert.deepEqual(errors, [], 'See the match report for details')
}

try {
  await run()
} catch (error) {
  await saveRecording().catch(failure => errors.push('Recording failed. ' + failure.message))
  await writeFile(dir + '/failure.json', JSON.stringify({ error: error.message, errors }, null, 2))
  await Promise.allSettled(pages.map((page, i) => still(page, 'failure-' + i)))
  throw error
} finally {
  await Promise.allSettled(browsers.map(browser => browser.close()))
}
