// Start the production server after building. Run npm run test:playwright [-- <URL>].
// Drive only the visible game. Every browser starts with an empty profile.
import assert from 'node:assert/strict'
import {
  launch, openGame, button, hud, mine, pilot, preflight, skipTutorial,
  chipInSight, checkHotCut, checkTeamTotals, dollars, liveHangar, buyInterceptor, waitForMenu,
} from './flight.mjs'

const url = process.argv[2] ?? 'http://127.0.0.1:4173'
const out = `test-results/flight-${Date.now()}`
const errors = []
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` })

async function solo(page) {
  await pilot(page, 'Keel')
  await button(page, 'Settings').click()
  await page.getByText('Invert vertical aim').click()
  await button(page, 'Back').click()
  let saved = 0
  for (let round = 1; round <= 2; round++) {
    await button(page, 'Single Player').click()
    if (round === 1) await skipTutorial(page)
    await mine(page)
    if (round === 1) {
      await shot(page, 'first-fracture')
      await page.keyboard.down('ArrowRight')
      try { await page.waitForFunction(chipInSight) }
      finally { await page.keyboard.up('ArrowRight') }
      await page.locator('.sight-lock.is-chip.is-hot .sight-price').filter({ hasText: '$120K' }).waitFor()
      await shot(page, 'chip-target')
      await page.keyboard.down('f')
      try { await hud(page, 'mined').filter({ hasText: /^2$/ }).waitFor() }
      finally { await page.keyboard.up('f') }
      await checkHotCut(page, 0, true)
      await shot(page, 'chip-receipt')
      await page.keyboard.press('v')
      await page.locator('#hud.is-cockpit').waitFor()
      await shot(page, 'cockpit')
      await page.keyboard.press('v')
      await hud(page, 'speed').waitFor()
      await page.keyboard.down('Tab')
      await hud(page, 'room').filter({ hasText: 'Solo' }).waitFor()
      assert.equal(await hud(page, 'standings').getByText('AI', { exact: true }).count(), 39)
      await checkTeamTotals(page)
      await page.keyboard.up('Tab')
    }
    // The cutter can touch a second rock before keyup and earn an assist.
    await hud(page, 'earned').waitFor()
    const earned = dollars(await hud(page, 'earned').innerText())
    const cuts = round === 1 ? 520_000 : 400_000
    assert.ok(earned === cuts || earned === cuts + 25_000)
    await page.keyboard.press('Escape')
    await button(page, 'Leave match').click()
    const balance = dollars(await page.locator('.deck-credit').innerText())
    assert.ok(balance === saved + earned || balance === saved + earned + 25_000)
    console.log(`Solo flight ${round} earned $${balance - saved}. Balance $${balance}.`)
    saved = balance
    if (round === 1) await shot(page, 'menu')
  }

  await page.reload()
  await button(page, 'Settings').click()
  assert.ok(await page.getByRole('checkbox', { name: /invert vertical/i }).isChecked())
  await button(page, 'Back').click()
  await button(page, 'Hangar').click()
  assert.equal(dollars(await page.locator('.hg-balance').innerText()), saved)
  await button(page, 'Upgrades').click()
  await page.getByRole('button', { name: /^Cutter/i }).click()
  await button(page, 'Buy · \\$300,000').click()
  await page.getByRole('status').filter({ hasText: /cutter upgraded/i }).waitFor()
  await shot(page, 'upgrade')
  await page.reload()
  await button(page, 'Hangar').click()
  assert.equal(dollars(await page.locator('.hg-balance').innerText()), saved - 300_000)
  await page.locator('.hg-meter').filter({ has: page.getByText('Mining', { exact: true }) })
    .getByText('105%', { exact: true }).waitFor()
  await button(page, 'Back').click()

  // Use the third break to buy a hull while paused. Leave without a loss.
  // The current hull must remain active until the next flight.
  await button(page, 'Single Player').click()
  await mine(page)
  const secondsLeft = async () => {
    const [minutes, seconds] = (await hud(page, 'clock').innerText()).split(':').map(Number)
    return minutes * 60 + seconds
  }
  const before = await secondsLeft()
  await liveHangar(page, 'Kestrel', 'Helion')
  assert.equal(await page.locator('.hg-warning').isVisible(), false)
  const budget = dollars(await page.locator('.hg-balance').innerText())
  assert.equal(budget, saved - 300_000 + 400_000)
  await buyInterceptor(page, 'Swift')
  assert.equal(dollars(await page.locator('.hg-balance').innerText()), budget - 1_000_000)
  await page.locator('.hg-locked small').filter({ hasText: 'Kestrel' }).waitFor()
  await waitForMenu(page)
  await shot(page, 'solo-live-hangar')
  await button(page, 'Cockpit').click()
  await page.locator('.hg-cabin span').filter({ hasText: 'Swift' }).waitFor()
  await page.locator('#flight[data-preview="ready"]').waitFor()
  await shot(page, 'solo-next-cockpit')
  await page.keyboard.press('Escape')
  await button(page, 'Back').click()
  await page.locator('.deck-active').filter({ hasText: 'Kestrel' }).waitFor()
  await page.locator('.deck-queued').filter({ hasText: 'Swift' }).waitFor()
  await waitForMenu(page)
  await shot(page, 'solo-queued')
  await button(page, 'Resume').click()
  await hud(page, 'clock').waitFor()
  await hud(page, 'speed').waitFor()
  assert.equal(await page.locator('#hud.is-cockpit').isVisible(), false)
  // The keypress or resume click can straddle the displayed second.
  const elapsed = before - await secondsLeft()
  assert.ok(elapsed === 0 || elapsed === 1, 'Solo clock advanced while shopping')
  await shot(page, 'solo-chase-return')
  assert.equal(await hud(page, 'earned').innerText(), '$400K')
  assert.equal(await hud(page, 'hull').innerText(), '110')
  await page.keyboard.down('Tab')
  await page.locator('.flight-team .is-local').getByText('Kestrel').waitFor()
  await checkTeamTotals(page)
  await page.keyboard.up('Tab')
  await page.keyboard.press('Escape')
  await button(page, 'Leave match').click()
  await button(page, 'Single Player').waitFor()
  await page.reload()
  await button(page, 'Swift.*Helion.*').waitFor()
  assert.equal(dollars(await page.locator('.deck-credit').innerText()), budget - 1_000_000)
  console.log('Solo passed. Cutter upgrade persisted. Swift stayed queued until the next launch.')
}

async function guestUpgrade(host, guest) {
  const before = await hud(host, 'clock').innerText()
  await liveHangar(guest, 'Wraith', 'Umbra')
  await guest.locator('.hg-warning').filter({ hasText: /live.*vulnerable/i }).waitFor()
  await button(guest, 'Upgrades').click()
  await button(guest, 'Armor.*').click()
  await button(guest, 'Buy · \\$300,000').click()
  await guest.locator('.hg-tools p').filter({ hasText: /Armor level 1 ready for next launch/i }).waitFor()
  const funds = dollars(await guest.locator('.hg-balance').innerText())
  assert.ok([100_000, 125_000].includes(funds))
  await waitForMenu(guest)
  await shot(guest, 'guest-live-upgrade')
  await button(guest, 'Back').click()
  await guest.locator('.deck-active').filter({ hasText: 'Wraith' }).waitFor()
  await guest.locator('.deck-queued').filter({ hasText: 'Upgrades' }).waitFor()
  // The host clock keeps running while the guest is in the flight menu.
  await host.waitForFunction(old => document.querySelector('[data-hud=clock]').innerText !== old, before)
  await waitForMenu(guest)
  await shot(guest, 'guest-queued')
  await button(guest, 'Resume').click()
  await hud(guest, 'clock').waitFor()
  assert.ok(dollars(await hud(guest, 'earned').innerText()) >= funds + 300_000)
  assert.equal(await hud(guest, 'hull').innerText(), '110')
}

async function peerMatch(host, guest) {
  // Umbra already has an AI pilot named Rook. The guest keeps their saved callsign.
  await pilot(guest, 'Rook')
  const code = await preflight(host, guest, ['Keel', 'Rook 2'])
  await Promise.all([shot(host, 'host-room'), shot(guest, 'guest-room')])
  await button(host, 'Start match').click()
  await Promise.all([host, guest].map(page => hud(page, 'clock').waitFor()))
  assert.equal(await hud(host, 'hull').innerText(), '80')
  await Promise.all([mine(host), mine(guest, 1)])
  await guestUpgrade(host, guest)
  await host.keyboard.press('Escape')
  await host.locator('.deck-invite strong').filter({ hasText: code }).waitFor()
  await hud(guest, 'boost').filter({ hasText: '100%' }).waitFor()
  await guest.keyboard.down('Shift')
  try {
    await hud(guest, 'boost').filter({ hasText: /^[0-8]?\d%$/ }).waitFor()
  } finally { await guest.keyboard.up('Shift') }
  await button(host, 'Resume').click()
  for (const page of [host, guest]) {
    await page.keyboard.down('Tab')
    await hud(page, 'room').filter({ hasText: code }).waitFor()
    const board = hud(page, 'standings')
    const teams = board.getByRole('list')
    const row = (team, name) => teams.nth(team).getByRole('listitem')
      .filter({ has: page.getByText(name, { exact: true }) })
    const hostRow = row(0, 'Keel')
    const guestRow = row(1, 'Rook 2')
    await guestRow.getByText(page === guest ? 'You' : 'Peer', { exact: true }).waitFor()
    await hostRow.getByText(page === host ? 'You' : 'Peer', { exact: true }).waitFor()
    await row(1, 'Rook').getByText('AI', { exact: true }).waitFor()
    for (const team of [0, 1]) assert.equal(await teams.nth(team).getByRole('listitem').count(), 20)
    assert.equal(await board.getByText('AI', { exact: true }).count(), 38)
    assert.equal(await board.getByText('Peer', { exact: true }).count(), 1)
    for (const pilot of [hostRow, guestRow]) {
      await pilot.locator('span:nth-child(5)').filter({ hasText: /^1$/ }).waitFor()
      await pilot.locator('strong').filter({ hasText: /^\$4(00|25)K$/ }).waitFor()
    }
    await guestRow.getByText('Wraith').waitFor()
    await hostRow.getByText('Swift').waitFor()
    await checkTeamTotals(page)
  }
  // Both boards show full dollar amounts. Wait for a new payout on both.
  const totals = async page => (await page.locator('.team-total').allInnerTexts()).map(dollars)
  const before = await totals(host)
  await guest.waitForFunction(old => [...document.querySelectorAll('.team-total')]
    .some((value, i) => Number(value.innerText.replace(/\D/g, '')) > old[i]), before)
  const after = await totals(guest)
  await host.waitForFunction(next => [...document.querySelectorAll('.team-total')]
    .every((value, i) => Number(value.innerText.replace(/\D/g, '')) >= next[i]), after)
  await Promise.all([checkTeamTotals(host), checkTeamTotals(guest)])
  console.log(`Both crews saw team cash advance from ${before.join('–')} to ${after.join('–')}.`)
  await shot(guest, 'shared-standings')
  await shot(host, 'host-standings')
  // The host can keep shopping when a guest leaves. The room must stay
  // live, and the vacated seat must return to AI.
  await host.keyboard.up('Tab')
  await guest.keyboard.up('Tab')
  await liveHangar(host, 'Swift', 'Helion')
  await guest.keyboard.press('Escape')
  await button(guest, 'Leave match').click()
  await button(guest, 'Single Player').waitFor()
  await button(guest, 'Edit callsign').getByText('Rook', { exact: true }).waitFor()
  await button(host, 'Swift, next launch').waitFor()
  await waitForMenu(host)
  await shot(host, 'host-after-guest-left')
  await button(host, 'Back').click()
  await button(host, 'Resume').click()
  await hud(host, 'clock').waitFor()
  await host.keyboard.down('Tab')
  const remaining = hud(host, 'standings')
  await remaining.waitFor()
  await remaining.getByText('Rook 2', { exact: true }).waitFor({ state: 'hidden' })
  await remaining.getByText('Rook', { exact: true }).waitFor()
  assert.equal(await remaining.getByText('Peer', { exact: true }).count(), 0)
  assert.equal(await remaining.getByText('AI', { exact: true }).count(), 39)
  await shot(host, 'after-departure')

  const invitation = new URL(url)
  invitation.searchParams.set('room', code)
  await guest.goto(invitation.href)
  const field = guest.getByRole('textbox', { name: /room code/i })
  assert.equal(await field.inputValue(), code)
  await button(guest, 'Join').click()
  await hud(guest, 'clock').waitFor()
  // A midflight guest starts fresh while the team keeps its cash.
  await remaining.getByText('Rook 2', { exact: true }).waitFor()
  await remaining.getByText('Peer', { exact: true }).waitFor()
  assert.equal(await remaining.getByText('AI', { exact: true }).count(), 38)
  await guest.keyboard.down('Tab')
  await hud(guest, 'room').filter({ hasText: code }).waitFor()
  await hud(guest, 'standings').getByText('Rook 2', { exact: true }).waitFor()
  const rejoined = await totals(guest)
  assert.ok(after.every((amount, i) => rejoined[i] >= amount))
  assert.equal(await guest.locator('.flight-team .is-local strong').innerText(), '$0')
  await shot(guest, 'rejoined')
  await guest.keyboard.up('Tab')
  await host.keyboard.up('Tab')
  // End the room while the guest is inspecting a cockpit. Neither the
  // preview nor its controls may remain over the disconnect notice.
  await liveHangar(guest, 'Wraith', 'Umbra')
  await button(guest, 'Cockpit').click()
  await guest.locator('.hg-cabin span').filter({ hasText: 'Wraith' }).waitFor()
  await guest.locator('#flight[data-preview="ready"]').waitFor()
  await waitForMenu(guest)
  await shot(guest, 'guest-before-disconnect')
  await host.keyboard.press('Escape')
  await button(host, 'Leave match').click()
  await button(host, 'End match').click()
  await button(host, 'Single Player').waitFor()
  await guest.getByRole('alert').filter({ hasText: /disconnect|lost|closed|ended|peer connection (failed|timed out)/i }).waitFor()
  assert.equal(await guest.locator('.hangar, dialog').count(), 0)
  await waitForMenu(guest)
  await shot(guest, 'guest-after-disconnect')
  // The disconnected guest can host a fresh match without waiting for another player.
  await button(guest, 'Host match').click()
  await button(guest, 'Start match').click()
  await hud(guest, 'clock').waitFor()
  assert.equal(await hud(guest, 'hull').innerText(), '116')
  assert.equal(await hud(guest, 'shield').innerText(), '63')
  await guest.keyboard.down('Tab')
  await hud(guest, 'room').filter({ hasText: /Room /i }).waitFor()
  const alone = hud(guest, 'standings')
  assert.equal(await alone.getByText('AI', { exact: true }).count(), 39)
  assert.equal(await alone.getByText('Peer', { exact: true }).count(), 0)
  await shot(guest, 'host-alone')
  await guest.keyboard.up('Tab')
  await guest.keyboard.press('Escape')
  await button(guest, 'Leave match').click()
  await button(guest, 'End match').click()
  await button(guest, 'Single Player').waitFor()
  console.log('Peer match passed. Both pilots launched together. The guest rejoined in flight, then hosted a new match with 39 AI.')
}

async function touch(page) {
  await button(page, 'Single Player').tap()
  await button(page, 'Skip tutorial').tap()
  await button(page, 'Mine asteroid').waitFor()
  for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await shot(page, `touch-${width}`)
    const blocked = await page.locator('.flight-touch button').evaluateAll(buttons =>
      buttons.filter(b => {
        const r = b.getBoundingClientRect()
        return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      }).map(b => b.ariaLabel))
    assert.deepEqual(blocked, [], 'Touch controls must be reachable')
  }
  await button(page, 'Switch camera').tap()
  await page.locator('#hud.is-cockpit').waitFor()
  await button(page, 'Pause').tap()
  await button(page, 'Hangar').tap()
  await button(page, 'Swift, locked').tap()
  await page.locator('#flight[data-preview="ready"]').waitFor()
  assert.ok(await button(page, 'Buy Swift.*').isDisabled())
  await waitForMenu(page)
  await shot(page, 'touch-live-hangar')
  await button(page, 'Back').tap()
  await page.locator('.deck-active').filter({ hasText: 'Kestrel' }).waitFor()
  assert.equal(await page.locator('.deck-queued').isVisible(), false)
  await button(page, 'Resume').tap()
  await page.locator('#hud.is-cockpit').waitFor()
  await hud(page, 'clock').waitFor()
  await shot(page, 'touch-cockpit-return')
  await button(page, 'Switch camera').tap()
  await page.locator('#hud.is-cockpit').waitFor({ state: 'hidden' })
  await button(page, 'Pause').tap()
  await button(page, 'Leave match').tap()
  await button(page, 'Single Player').waitFor()
  console.log('Touch passed in portrait and landscape.')
}

console.log(`Testing ${url}. Screenshots go to ${out}`)
const browser = await launch()
let second
try {
  const host = await openGame(browser, url, errors)
  await solo(host)
  second = await launch()
  await peerMatch(host, await openGame(second, url, errors))
  await second.close()
  second = undefined
  await host.close()
  await touch(await openGame(browser, url, errors, {
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
  }))
  assert.deepEqual(errors, [], 'Browser errors')
} catch (error) {
  if (errors.length) console.error(errors)
  const pages = [browser, second].flatMap(b => b?.contexts().flatMap(c => c.pages()) ?? [])
  await Promise.allSettled(pages.map((page, i) => shot(page, `failure-${i}`)))
  throw error
} finally {
  await second?.close()
  await browser.close()
}
