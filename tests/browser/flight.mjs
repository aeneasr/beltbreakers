// Shared controls for the short production check and the full recording.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

export const launch = () => chromium.launch({
  channel: 'chromium',
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-gpu-rasterization'],
})
export const button = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}$`, 'i') })
export const hud = (page, label) => page.locator(`[data-hud="${label}"]`)

export async function openGame(browser, url, errors, options = { viewport: { width: 1280, height: 720 } }) {
  const page = await browser.newPage(options)
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('response', r => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`)
  })
  await page.goto(url)
  await button(page, 'Single Player').waitFor()
  return page
}

// Read the full amount in a menu or its exact compact form in flight.
export function dollars(text) {
  const match = /^\+?\$((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)([KM]?)$/.exec(text.trim())
  assert.ok(match, 'Expected a dollar amount, received ' + text)
  const unit = { K: 1_000, M: 1_000_000, '': 1 }[match[2]]
  return Math.round(Number(match[1].replaceAll(',', '')) * unit)
}

export async function mine(page, team = 0) {
  await page.locator('.sight-lock.is-big.is-hot .sight-price').filter({ hasText: '$400K' }).waitFor()
  await hud(page, 'earned').filter({ hasText: /^\$0$/ }).waitFor()
  await page.keyboard.down('f')
  try {
    // Hidden rows can retain a previous round's payout. Two visible rows
    // still fail Playwright's strict selector check.
    await hud(page, 'reward').locator('[data-source=mine]:visible').waitFor()
  } finally {
    await page.keyboard.up('f')
  }
  await checkHotCut(page, team)
  assert.equal(await hud(page, 'mined').innerText(), '1')
  assert.equal(await hud(page, 'earned').innerText(), '$400K')
}

// A chip is still moving as the lock first appears. Turn right until the
// reticle reaches the middle of its bracket before releasing the controls.
export function chipInSight() {
  const chip = document.querySelector('.sight-lock.is-chip:not([hidden])')
  if (!chip) return false
  const box = chip.getBoundingClientRect()
  const aim = document.querySelector('.sight').getBoundingClientRect()
  return box.width > 0 && box.x + box.width / 2 - (aim.x + aim.width / 2) <= box.width * 0.1
}

export async function checkHotCut(page, team, chip = false) {
  // The host's event and state update can arrive on separate frames.
  await hud(page, 'earned').filter({ hasText: chip ? /^\$5(20|45)K$/ : /^\$400K$/ }).waitFor()
  const row = hud(page, 'reward').locator('[data-source=mine]:visible')
  assert.equal(await row.locator('b').innerText(), chip ? '+$120K' : '+$400K')
  assert.match(await row.locator('span').innerText(), /^last hit$/i)
  assert.match(await row.locator('strong').innerText(), chip ? /^chip · hot 2×$/i : /^big · hot 2×$/i)
  assert.ok(dollars(await hud(page, 'teamCash' + team).innerText()) >= (chip ? 520_000 : 400_000))
}

// Read the board in one render. After a pilot leaves the team keeps the
// pilot's earnings, so only use this check while the full crew is present.
export async function checkTeamTotals(page) {
  const teams = await page.locator('.flight-team').evaluateAll(teams => teams.map(team => ({
    total: team.querySelector('.team-total').innerText,
    cash: Array.from(team.querySelectorAll('li > strong'), cell => cell.innerText),
  })))
  assert.equal(teams.length, 2)
  for (const { total, cash } of teams) {
    assert.equal(cash.length, 20)
    assert.equal(dollars(total), cash.reduce((sum, amount) => sum + dollars(amount), 0))
  }
}

// In a live round only this team's four hulls are available. The preview
// can change immediately while the active pilot keeps the old ship.
export async function liveHangar(page, active, team) {
  await page.keyboard.press('Escape')
  await page.locator('.deck-active').filter({ hasText: active }).waitFor()
  await button(page, 'Hangar').click()
  await page.locator('.hg-flight').filter({ hasText: /relaunch or next round/i }).waitFor()
  await page.locator('.hg-locked').filter({ hasText: team }).waitFor()
  await page.locator('.hg-locked small').filter({ hasText: active }).waitFor()
  assert.equal(await page.locator('.hg-rail button').count(), 4)
  assert.equal(await page.locator('.hg-teams button').count(), 0)
  await page.locator('#flight[data-preview="ready"]').waitFor()
}

export async function buyInterceptor(page, ship) {
  await button(page, ship + ', locked').click()
  await button(page, 'Buy ' + ship + '.*').click()
  await button(page, 'Buy · \\$1,000,000').click()
  await button(page, 'Equip').click()
  await button(page, ship + ', next launch').waitFor()
  await page.locator('.hg-tools p').filter({ hasText: ship + ' ready for next launch' }).waitFor()
  await page.locator('#flight[data-preview="ready"]').waitFor()
}

export async function pilot(page, name) {
  await button(page, 'Edit callsign').click()
  await page.getByRole('textbox', { name: /callsign/i }).fill(name)
  await button(page, 'Save callsign').click()
}

// Do not capture a half-faded panel. Reduced-motion mode skips the transition.
export async function waitForMenu(page) {
  await page.waitForFunction(() => {
    const panel = document.querySelector('#menu .deck-page, #menu .hangar')
    return panel && getComputedStyle(panel).opacity === '1' &&
      ![...panel.querySelectorAll('.hg-options button')].some(button => button.getAnimations().length)
  })
}

export async function skipTutorial(page) {
  await page.getByRole('heading', { name: 'First flight' }).waitFor()
  await button(page, 'Skip tutorial').click()
}

// Keep both pilots in preflight until the host explicitly starts the round.
export async function preflight(host, guest, names, { freshHost = false } = {}) {
  await button(guest, 'Next ship').click()
  await button(guest, 'Wraith.*Umbra.*').waitFor()
  await Promise.all([host, guest].map(page => button(page, 'Multiplayer').click()))
  await button(host, 'Host match').click()
  if (freshHost) await skipTutorial(host)
  await button(host, 'Start match').waitFor()
  await host.locator('.deck-roster [data-team="1"] h3').getByText('0 / 20', { exact: true }).waitFor()
  const code = await host.locator('.deck-invite strong').innerText()
  assert.match(code, /^[A-Z0-9]{6}$/)
  await guest.getByRole('textbox', { name: /room code/i }).fill(code.toLowerCase())
  await button(guest, 'Join').click()
  await skipTutorial(guest)
  await guest.getByText('Waiting for host', { exact: true }).waitFor()
  assert.equal(await button(guest, 'Start match').count(), 0)
  for (const page of [host, guest]) {
    await page.getByRole('heading', { name: 'Preflight' }).waitFor()
    await page.locator('.deck-invite strong').filter({ hasText: code }).waitFor()
    for (const team of [0, 1]) {
      const roster = page.locator('.deck-roster [data-team="' + team + '"]')
      await roster.locator('h3').getByText('1 / 20', { exact: true }).waitFor()
      await roster.getByText(names[team], { exact: true }).waitFor()
      assert.equal(await roster.getByRole('listitem').count(), 1)
    }
    assert.equal(await hud(page, 'clock').isVisible(), false)
  }
  return code
}
