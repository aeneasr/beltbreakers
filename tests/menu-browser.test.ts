import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { BACKUP_MAX_BYTES, CAREER_KEY, type Career } from '../src/economy'
import { idleInput, Simulation } from '../src/sim'
import type { GameEvent, Mode, Pilot, Profile } from '../src/types'
import type { Menu } from '../src/ui/menu'

declare global {
  interface Window {
    menuCareer: Career
    menuUI: Menu
    practiceShip: number | null
    matchRequest?: { mode: Mode; profile: Profile; code?: string }
    readySignals: boolean[]
    refits: Profile[]
    releaseCareerLock(): void
  }
}

const options = {
  timeout: 60_000,
  skip: !process.env.SUNDER_MENU_TEST,
}

async function menuFixture(t: TestContext) {
  const vite = await createServer({
    configFile: false,
    cacheDir: '.local/menu-vite',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    optimizeDeps: { entries: ['tests/browser/menu.html'] },
    logLevel: 'error',
  })
  t.after(() => vite.close())
  await vite.listen()
  const url = vite.resolvedUrls!.local[0] + 'tests/browser/menu.html'
  const browser = await chromium.launch({ args: ['--disable-gpu'] })
  t.after(() => browser.close())
  const errors: string[] = []
  async function open(page: Page) {
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(6000)
    await page.goto(url)
    await page.getByRole('button', { name: 'Edit callsign' }).waitFor()
  }
  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
  return { browser, open, button, errors }
}

async function holdCareerLock(page: Page) {
  await page.evaluate(key => new Promise<void>(ready => {
    void navigator.locks.request(key, () => new Promise<void>(unlock => {
      window.releaseCareerLock = unlock
      ready()
    }))
  }), CAREER_KEY)
}

async function releaseCareerLock(page: Page) {
  await page.evaluate(async key => {
    window.releaseCareerLock()
    await navigator.locks.request(key, () => {})
  }, CAREER_KEY)
}

async function openFlightMenu(page: Page, mode: Mode, pilot: Pilot) {
  await page.evaluate(({ mode, pilot }) => {
    window.refits = []
    window.menuUI.pause(mode, mode === 'solo' ? undefined : 'QHB739', {
      pilot,
      nextProfile: pilot,
      state: { left: 1783.1, teamCash: [425_000, 1_120_000] },
      onLoadout(profile) {
        window.refits.push(profile)
        if (document.querySelector('[data-screen="results"]')) window.menuUI.nextFlight(profile.ship)
      },
    })
  }, { mode, pilot })
}

test('only valid launches offer practice, and skipping keeps the requested match', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage()
  await open(page)
  const start = button(page, 'Start tutorial')
  const code = page.getByRole('textbox', { name: 'Room code' })
  await button(page, 'Multiplayer').click()
  await code.fill('x')
  await code.press('Enter')
  await page.getByRole('alert').filter({ hasText: /six characters/ }).waitFor()
  assert.equal(await start.count(), 0)
  await code.fill('qhb739')
  await button(page, 'Host match').click()
  await start.waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await code.inputValue(), 'QHB739')
  await code.press('Enter')
  await start.click()
  await page.evaluate(() => window.menuUI.cancelTutorial('Could not load this ship.'))
  await page.getByRole('alert').filter({ hasText: 'Could not load this ship.' }).waitFor()
  assert.equal(await code.inputValue(), 'QHB739')
  await button(page, 'Host match').click()
  await start.waitFor()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => window.matchRequest?.mode), 'host')
  assert.equal(await page.evaluate(() => window.matchRequest?.code), 'QHB739')
  await page.reload()
  await button(page, 'Single Player').click()
  assert.equal(await page.evaluate(() => window.matchRequest?.mode), 'solo')
  assert.deepEqual(errors, [])
})

test('H opens the guide in multiplayer setup but types normally in a room code', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage()
  await open(page)
  await button(page, 'Multiplayer').click()
  await button(page, 'Next ship').click()
  const ship = page.getByRole('button', { name: /Wraith.*Umbra/i })
  await ship.waitFor()
  const input = page.getByRole('textbox', { name: 'Room code' })
  await input.pressSequentially('thh739')
  assert.equal(await input.inputValue(), 'THH739')
  await input.press('Tab')
  await page.keyboard.press('h')
  await page.getByRole('heading', { name: 'Flight guide' }).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await input.inputValue(), 'THH739')
  await ship.waitFor()
  await button(page, 'Join').click()
  await button(page, 'Skip tutorial').click()
  const request = await page.evaluate(() => window.matchRequest)
  assert.equal(request?.code, 'THH739')
  assert.equal(request?.profile.ship, 4)
  assert.deepEqual(errors, [])
})

test('first flight preserves ship and invitation through pause, exit, retry and completion', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const tap = (name: string) => button(phone, name).tap()
  await open(phone)
  await tap('Next ship')
  await phone.getByRole('button', { name: /Wraith.*Umbra/i }).waitFor()
  await phone.evaluate(() => window.menuUI.multiplayer('QHB739'))
  await tap('Join')
  await tap('Start tutorial')
  await phone.evaluate(() => window.menuUI.pauseTutorial())
  await button(phone, 'Skip and join').waitFor()
  await tap('Settings')
  await tap('Flight guide')
  assert.equal(await button(phone, 'Start tutorial').count(), 0, 'a paused lesson cannot nest another one')
  const guide = await phone.locator('.deck-rules').innerText()
  assert.match(guide, /\$200K.*\$60K.*\$25K/)
  assert.match(guide, /×3.*×2.*×6/)
  assert.match(guide, /\$10K.*per rock.*this life.*\$50K.*keep their cash/)
  assert.match(guide, /personal \$1M bonus.*team total/)
  assert.match(guide, /Blue ore returns.*same cluster/)
  assert.match(guide, /Spending never lowers your team total/)
  assert.match(guide, /flight menu.*Hangar.*next launch/)
  assert.match(guide, /gold cube.*miner.*Red ticks.*last attacker/is)
  assert.match(guide, /radar, up is forward.*above its line.*higher.*below.*lower/i)
  assert.match(guide, /Cutters damage ships.*Pulses hit harder/)
  await tap('Back')
  await tap('Back')
  await tap('Multiplayer')
  assert.equal(await phone.getByRole('textbox', { name: 'Room code' }).inputValue(), 'QHB739')
  assert.equal(await phone.evaluate(() => window.matchRequest), undefined)
  await tap('Join')
  await tap('Start tutorial')
  assert.equal(await phone.evaluate(() => window.practiceShip), 4)
  // A change to the equipped ship elsewhere must not alter this pilot's request.
  await phone.evaluate(async () => {
    await window.menuCareer.equip(0)
    window.menuUI.tutorialComplete()
  })
  assert.deepEqual(await phone.locator('.deck-practice-cash dd').allTextContents(), ['$200K', '$60K', '$40K', '$600K'])
  const recap = await phone.locator('[data-screen="recap"]').innerText()
  assert.match(recap, /\$900K not saved/i)
  assert.match(recap, /×3.*final hit.*×6.*\$25K/i)
  assert.match(recap, /earn cash.*team wins.*personal \$1M bonus/i)
  assert.match(recap, /During a match.*flight menu.*ships and upgrades.*Hangar/)
  assert.doesNotMatch(guide + recap, /\b(points?|scores?|credits?|CR)\b/i)
  await phone.getByText('$100M', { exact: true }).waitFor()
  await phone.getByText('30 minutes', { exact: true }).waitFor()
  assert.equal(await phone.evaluate(() => window.menuCareer.credits), 0)
  await phone.setViewportSize({ width: 844, height: 390 })
  await tap('Join room')
  const request = await phone.evaluate(() => window.matchRequest)
  assert.equal(request?.mode, 'join')
  assert.equal(request?.profile.ship, 4)
  assert.equal(request?.code, 'QHB739')
  assert.equal(await phone.evaluate(() => window.practiceShip), null)
  await phone.reload()
  await tap('Single Player')
  assert.equal(await phone.evaluate(() => window.matchRequest?.mode), 'solo')
  assert.deepEqual(errors, [])
})

test('skipping follows the requested destination and the guide remains available after practice', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage()
  await open(page)
  await page.keyboard.press('Enter')
  await button(page, 'Start tutorial').waitFor()
  await page.keyboard.press('Enter')
  await page.evaluate(() => window.menuUI.pauseTutorial())
  await button(page, 'Skip to match').click()
  assert.equal(await page.evaluate(() => window.matchRequest?.mode), 'solo')
  await page.reload()
  await button(page, 'Flight guide').click()
  await page.getByText(/No Man Zone/).waitFor()
  await page.locator('.deck-bindings > div').filter({ hasText: 'Pointer visible?' }).getByText('Hold at edge to turn').waitFor()
  await button(page, 'Start tutorial').click()
  await page.evaluate(() => window.menuUI.tutorialComplete())
  await button(page, 'Flight guide').click()
  await button(page, 'Start tutorial').click()
  await page.evaluate(() => window.menuUI.pauseTutorial())
  await button(page, 'Skip to guide').click()
  await button(page, 'Start tutorial').waitFor()
  assert.equal(await page.evaluate(() => window.matchRequest), undefined)
  assert.deepEqual(errors, [])
})

test('guide practice offers a direct solo launch with the current ship, or Escape to the title', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const context = await browser.newContext()
  const page = await context.newPage()
  await open(page)
  const practice = async () => {
    await page.keyboard.press('h')
    await button(page, 'Start tutorial').click()
    await page.evaluate(() => window.menuUI.tutorialComplete())
    await button(page, 'Start solo').waitFor()
  }
  await practice()
  assert.equal(await page.evaluate(() => window.practiceShip), 0)
  // The guide has no pending match. A real selection in another tab should apply.
  const other = await context.newPage()
  await open(other)
  await button(other, 'Next ship').click()
  await page.waitForFunction(() => window.menuCareer.equipped === 4)
  await page.keyboard.press('Enter')
  const request = await page.evaluate(() => window.matchRequest)
  assert.equal(request?.mode, 'solo')
  assert.equal(request?.profile.ship, 4)
  assert.equal(await page.evaluate(() => window.practiceShip), null)
  await page.reload()
  await practice()
  await page.keyboard.press('Escape')
  await button(page, 'Single Player').waitFor()
  assert.equal(await page.evaluate(() => window.matchRequest), undefined)
  assert.equal(await page.evaluate(() => window.practiceShip), null)
  assert.deepEqual(errors, [])
})

test('solo and host tutorial completions retain the original ship and launch action', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  for (const mode of ['solo', 'host']) {
    const page = await browser.newPage()
    await open(page)
    await button(page, 'Next ship').click()
    await page.getByRole('button', { name: /Wraith.*Umbra/i }).waitFor()
    if (mode === 'host') await button(page, 'Multiplayer').click()
    const title = mode === 'host' ? 'Host match' : 'Start match'
    await button(page, mode === 'host' ? title : 'Single Player').click()
    await button(page, 'Start tutorial').click()
    await page.evaluate(async () => {
      await window.menuCareer.equip(0)
      window.menuUI.tutorialComplete()
    })
    await button(page, title).click()
    const request = await page.evaluate(() => window.matchRequest)
    assert.equal(request?.mode, mode)
    assert.equal(request?.profile.ship, 4)
    assert.equal(await page.evaluate(() => window.practiceShip), null)
  }
  assert.deepEqual(errors, [])
})

test('callsigns match flight names without saving duplicate seat suffixes', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage()
  await open(page)
  await button(page, 'Edit callsign').click()
  const input = page.getByRole('textbox', { name: 'Callsign' })
  await input.fill('<Rook>')
  await input.press('Enter')
  await page.getByRole('alert').filter({ hasText: /angle brackets/i }).waitFor()
  await input.fill('Rook\u202e')
  await button(page, 'Save callsign').click()
  await page.getByRole('alert').filter({ hasText: /hidden characters/i }).waitFor()
  await input.fill('  Rook  ')
  await input.press('Enter')
  await button(page, 'Single Player').click()
  await button(page, 'Skip tutorial').click()
  const profile = await page.evaluate(() => window.matchRequest!.profile)
  assert.equal(profile.name, 'Rook')
  const sim = new Simulation(85)
  const id = sim.join(profile)
  assert.equal(sim.state.pilots[id].name, 'Rook 2')
  await page.reload()
  assert.equal(await page.locator('.deck-name').textContent(), 'Rook')
  assert.deepEqual(errors, [])
})

test('an older balance converts once, including a confirmed file import', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const phone = await browser.newPage({ viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true })
  await open(phone)
  await phone.evaluate(() => localStorage.setItem('sunder.career.v1', JSON.stringify({ credits: 1650 })))
  await phone.reload()
  const balance = phone.locator('.deck-credit span')
  assert.equal(await balance.textContent(), '$1,650,000')
  await button(phone, 'Edit callsign').tap()
  // An unmodified version 1 download. Use the actual file picker and preview.
  const old = '{"format":"sunder.career","version":1,"save":{"credits":2900,"equipped":6,"ships":[' +
    '{"hull":0,"engine":0,"cutter":0,"pulse":0},null,null,null,{"hull":0,"engine":0,"cutter":0,"pulse":0},null,' +
    '{"hull":0,"engine":0,"cutter":1,"pulse":0},null]},"checksum":"1370ab19"}'
  await phone.locator('input[type=file]').setInputFiles({
    name: 'beltbreakers-career.json', mimeType: 'application/json', buffer: Buffer.from(old),
  })
  const table = phone.getByRole('table', { name: 'Career comparison' })
  await table.waitFor()
  assert.deepEqual(await table.locator('td').allTextContents(), ['$1,650,000', '$2,900,000', '2', '3', '0', '1', 'Kestrel', 'Reaver'])
  assert.equal(await phone.evaluate(() => window.menuCareer.credits), 1_650_000)
  await button(phone, 'Replace career').tap()
  await phone.getByRole('status').filter({ hasText: /career imported/i }).waitFor()
  await phone.reload()
  await phone.getByRole('button', { name: /Reaver.*Umbra/i }).waitFor()
  assert.equal(await balance.textContent(), '$2,900,000')
  assert.equal(await phone.evaluate(() => window.menuCareer.upgrades(6).cutter), 1)
  assert.deepEqual(errors, [])
})

test('career files transfer progress across browsers only after explicit confirmation', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const backup = (page: Page) => page.evaluate(() => window.menuCareer.exportBackup())
  const source = await browser.newPage()
  await open(source)
  await source.evaluate(async () => {
    const career = window.menuCareer
    career.settle(12, 0, 3_200_000)
    await career.buy(5)
    await career.equip(5)
    await career.upgrade(5, 'cutter')
  })
  await button(source, 'Edit callsign').click()
  const pending = source.waitForEvent('download')
  await button(source, 'Export career').click()
  const download = await pending
  assert.equal(download.suggestedFilename(), 'beltbreakers-career.json')
  const file = await download.path()

  const receiver = await browser.newContext()
  const desktop = await receiver.newPage()
  await open(desktop)
  const empty = await backup(desktop)
  await button(desktop, 'Edit callsign').click()
  const picker = desktop.locator('input[type=file]')
  await picker.setInputFiles({ name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await desktop.getByRole('status').filter({ hasText: /valid Beltbreakers/i }).waitFor()
  await picker.setInputFiles({ name: 'huge.json', mimeType: 'application/json', buffer: Buffer.alloc(BACKUP_MAX_BYTES + 1) })
  await desktop.getByRole('status').filter({ hasText: /KB/ }).waitFor()
  const replace = button(desktop, 'Replace career')
  assert.equal(await replace.count(), 0)
  await picker.setInputFiles(file)
  await replace.hover()
  await desktop.keyboard.press('Enter')
  await picker.waitFor({ state: 'attached' })
  assert.equal(await backup(desktop), empty, 'Enter must cancel even if the pointer is over Replace')

  // Hold a real write lock as another tab could. Cancelling must invalidate the queued restore.
  await picker.setInputFiles(file)
  await holdCareerLock(desktop)
  await replace.click()
  assert.ok(await replace.isDisabled())
  await desktop.keyboard.press('Escape')
  await releaseCareerLock(desktop)
  assert.equal(await backup(desktop), empty)

  await picker.setInputFiles(file)
  await replace.waitFor()
  const other = await receiver.newPage()
  await open(other)
  await other.evaluate(() => window.menuCareer.equip(4))
  const latest = await backup(other)
  await replace.click()
  await desktop.getByRole('status').filter({ hasText: /career changed/i }).waitFor()
  assert.equal(await backup(desktop), latest)
  await picker.setInputFiles(file)
  await replace.press('Enter')
  await desktop.getByRole('status').filter({ hasText: /career imported/i }).waitFor()
  assert.equal(await backup(desktop), await backup(source))
  await picker.setInputFiles(file)
  await desktop.getByRole('status').filter({ hasText: /matches/i }).waitFor()
  assert.equal(await replace.count(), 0)

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await open(phone)
  const tap = (name: string) => button(phone, name).tap()
  await tap('Settings')
  await phone.getByText('Invert vertical aim').tap()
  await tap('Back')
  await tap('Edit callsign')
  const callsign = phone.getByRole('textbox', { name: 'Callsign' })
  await callsign.fill('Aster')
  await tap('Save callsign')
  await tap('Multiplayer')
  const room = phone.getByRole('textbox', { name: 'Room code' })
  await room.fill('ABC123')
  await tap('Edit callsign')
  await callsign.fill('Unsaved')
  const choose = phone.waitForEvent('filechooser')
  await tap('Import career')
  await (await choose).setFiles(file)
  const table = phone.getByRole('table', { name: 'Career comparison' })
  await table.waitFor()
  assert.deepEqual(await table.locator('td').allTextContents(), ['$0', '$1,900,000', '2', '3', '0', '1', 'Kestrel', 'Talon'])
  assert.equal(await backup(phone), empty)
  await tap('Replace career')
  await phone.getByRole('status').filter({ hasText: /career imported/i }).waitFor()
  assert.equal(await callsign.inputValue(), 'Unsaved')
  await tap('Back')
  assert.equal(await room.inputValue(), 'ABC123')
  await phone.reload()
  await phone.getByRole('button', { name: /Talon.*Umbra/i }).waitFor()
  assert.equal(await phone.locator('.deck-name').textContent(), 'Aster')
  assert.equal(await backup(phone), await backup(source))
  await tap('Settings')
  assert.ok(await phone.getByRole('checkbox', { name: /Invert vertical/ }).isChecked())
  assert.deepEqual(errors, [])
})

test('closing the guest Hangar while saving retains the selected ship and charges once', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage()
  await open(page)
  const sim = new Simulation(53)
  const id = sim.join({ name: 'Lead', ship: 4 })
  const { state } = sim
  state.left = 0
  await page.evaluate(async () => {
    window.refits = []
    window.menuCareer.settle(52, 0, 1_300_000)
    await window.menuCareer.buy(5)
  })
  const openHangar = async (ship: number) => {
    await page.evaluate(({ state, id, ship }) => {
      window.menuUI.results(state, id, 'join', ship, profile => window.refits.push(profile))
    }, { state, id, ship })
    await button(page, 'Hangar').click()
  }
  const closeWhileSaving = async () => {
    await page.locator('.hangar[inert]').waitFor()
    await page.evaluate(() => window.menuUI.hide())
    await releaseCareerLock(page)
    assert.ok(await page.locator('#menu').isHidden())
  }

  // The saved default can belong to another team. The room's ship takes priority.
  await openHangar(4)
  await button(page, 'Wraith, equipped').waitFor()
  await button(page, 'Talon').click()
  await holdCareerLock(page)
  await button(page, 'Equip').click()
  await closeWhileSaving()
  assert.equal(await page.evaluate(() => window.refits[0].ship), 5)

  await openHangar(5)
  await button(page, 'Talon, equipped').waitFor()
  await button(page, 'Upgrades').click()
  await page.getByRole('button', { name: /^Cutter/i }).click()
  await holdCareerLock(page)
  await button(page, 'Buy · $300,000').click()
  await closeWhileSaving()
  assert.deepEqual(await page.evaluate(() => window.refits.map(p => [p.ship, p.upgrades?.cutter])), [[5, 0], [5, 1]])
  assert.equal(await page.evaluate(() => window.menuCareer.credits), 0)
  assert.deepEqual(errors, [])
})

test('flight menus explain early departure and distinguish temporary cash', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const sim = new Simulation(43)
  const pilot = sim.state.pilots[sim.join({ name: 'Frost', ship: 0 })]
  const page = await browser.newPage()
  await open(page)
  await openFlightMenu(page, 'solo', pilot)
  assert.equal(await page.locator('.live-race').count(), 0)
  await page.getByText('You keep your cash if you leave.').waitFor()
  await page.getByText(/relaunch after a loss or in the next round/i).waitFor()
  await button(page, 'Leave match').click()
  await button(page, 'Single Player').waitFor()

  await openFlightMenu(page, 'host', pilot)
  assert.equal(await page.locator('.live-race time').textContent(), '29:44')
  assert.deepEqual(await page.locator('.live-race b').allTextContents(), ['$425K', '$1.12M'])
  await page.getByText(/Match in progress/i).waitFor()
  await page.getByText('You keep your cash if you leave.').waitFor()
  await button(page, 'Leave match').click()
  await page.getByText(/all pilots disconnect/i).waitFor()
  await button(page, 'Stay').click()
  await page.getByText('QHB739').waitFor()

  const phone = await browser.newPage({ viewport: { width: 320, height: 520 }, isMobile: true, hasTouch: true })
  await phone.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage disabled', 'SecurityError') },
    })
  })
  await open(phone)
  await openFlightMenu(phone, 'join', pilot)
  await phone.getByText(/keep your cash until you reload or close this page/i).waitFor()
  await button(phone, 'Leave match').tap()
  await button(phone, 'Single Player').waitFor()
  assert.deepEqual(errors, [])
})

test('a solo refit queues the selected hull and its upgrades until a natural relaunch', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage()
  await open(page)
  const sim = new Simulation(11)
  const pilot = sim.state.pilots[sim.join({ name: 'Frost', ship: 0 })]
  const rival = sim.state.pilots[sim.join({ name: 'Umber', ship: 4 })]
  for (const p of sim.state.pilots) if (p.bot) p.respawn = 60
  await page.evaluate(() => window.menuCareer.settle(32, 0, 2_100_000))
  await openFlightMenu(page, 'solo', pilot)
  const active = page.locator('.deck-active')
  const queued = page.locator('.deck-queued')
  assert.equal(await active.textContent(), 'Kestrel')
  assert.ok(await queued.isHidden())
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await button(page, 'Kestrel, next launch').waitFor()
  assert.equal(await page.locator('[data-action^="team-"]').count(), 0)
  await button(page, 'Mantis, locked').click()
  await page.getByRole('button', { name: /Buy Mantis/ }).click()
  await button(page, 'Buy · $1,800,000').click()
  await button(page, 'Equip').waitFor()
  assert.deepEqual(await page.evaluate(() => window.refits), [], 'buying a spare should not equip it')
  await button(page, 'Equip').click()
  await button(page, 'Mantis, next launch').waitFor()
  await button(page, 'Upgrades').click()
  await page.getByRole('button', { name: /^Cutter/i }).click()
  await button(page, 'Buy · $300,000').click()
  await page.getByText(/Cutter level 1/i).waitFor()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await button(page, 'Resume').waitFor()
  assert.equal(await active.textContent(), 'Kestrel')
  assert.equal(await queued.textContent(), 'Mantis')
  assert.equal(await page.evaluate(() => window.menuCareer.credits), 0)
  const requests = await page.evaluate(() => window.refits)
  assert.deepEqual(requests.map(p => [p.ship, p.upgrades?.cutter]), [[2, 0], [2, 1]])
  for (const profile of requests) assert.ok(sim.queueRefit(pilot.id, profile))
  assert.equal(pilot.ship, 0)
  await button(page, 'Resume').click()
  assert.ok(await page.locator('#menu').isHidden())
  rival.pos = { ...pilot.pos, z: pilot.pos.z - 65 }
  pilot.safe = pilot.shield = 0
  pilot.hull = 1
  sim.input(rival.id, { ...idleInput(rival), fire: 2 })
  sim.step(1 / 60)
  assert.ok(pilot.respawn > 1)
  assert.equal(pilot.ship, 0)
  for (let i = 0; i < 125; i++) sim.step(1 / 60)
  assert.equal(pilot.upgrades?.cutter, 1)
  await openFlightMenu(page, 'solo', pilot)
  assert.equal(await active.textContent(), 'Mantis')
  assert.ok(await queued.isHidden())
  assert.deepEqual(errors, [])
})

test('a guest can refit during play and a final snapshot closes the Hangar safely', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true })
  await open(page)
  const sim = new Simulation(58)
  const { state } = sim
  const pilot = state.pilots[sim.join({ name: 'Moon', ship: 4 })]
  await page.evaluate(() => window.menuCareer.settle(21, 20, 1_300_000))
  await openFlightMenu(page, 'join', pilot)
  const tap = (name: string) => button(page, name).tap()
  await tap('Hangar')
  await page.getByText(/Your ship is vulnerable/i).waitFor()
  await tap('Cockpit')
  await page.locator('.hg-cabin .live-race').getByText('29:44').waitFor()
  await tap('Hangar')
  await tap('Upgrades')
  await page.getByRole('button', { name: /^Cutter/i }).tap()
  await tap('Buy · $300,000')
  await page.getByText(/Cutter level 1/i).waitFor()
  await tap('Back')
  assert.equal(await page.locator('.deck-queued').textContent(), 'Upgrades')
  assert.equal(await page.locator('.deck-active').textContent(), 'Wraith')
  await tap('Hangar')
  await tap('Talon, locked')
  await page.getByRole('button', { name: /Buy Talon/ }).tap()
  // The host can report a loss and relaunch while the buyer checks the quote.
  const quote = page.getByRole('dialog')
  await page.evaluate(pilot => {
    window.menuUI.flightUpdate({ ...pilot, respawn: 1 }, window.refits[0], 'QHB739',
      { left: 1754, teamCash: [690_000, 3_900_000] })
  }, pilot)
  await quote.getByText(/Waiting to relaunch/i).waitFor()
  assert.equal(await quote.locator('.live-race time').textContent(), '29:14')
  assert.deepEqual(await quote.locator('.live-race b').allTextContents(), ['$690K', '$3.9M'])
  await page.evaluate(pilot => {
    const refit = window.refits[0]
    window.menuUI.flightUpdate({ ...pilot, ...refit, respawn: 0 }, refit, 'QHB739')
  }, pilot)
  await quote.getByText(/Your ship is vulnerable/i).waitFor()
  await tap('Buy · $1,000,000')
  await button(page, 'Equip').waitFor()
  await holdCareerLock(page)
  await tap('Equip')
  await page.locator('.hangar[inert]').waitFor()
  state.left = 0
  await page.evaluate(({ state, id }) => window.menuUI.results(state, id, 'join'), { state, id: pilot.id })
  assert.equal(await page.evaluate(() => window.menuUI.inHangar), false)
  assert.equal(await page.locator('.live-race').count(), 0)
  await tap('Ready')
  await button(page, 'Undo ready').waitFor()
  await releaseCareerLock(page)
  await page.locator('.deck-next').getByText(/Talon/).waitFor()
  await button(page, 'Ready').waitFor()
  assert.equal(await page.evaluate(() => window.menuCareer.credits), 0)
  await tap('Hangar')
  await button(page, 'Talon, equipped').waitFor()
  await tap('Back')
  await tap('Leave room')
  await button(page, 'Single Player').waitFor()
  assert.deepEqual(errors, [])
})

test('results use team cash with assists and bounties, keeping the win bonus personal', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage({ viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true })
  await open(page)
  const sim = new Simulation(17)
  const { state } = sim
  const join = (ship: number) => state.pilots[sim.join({ name: 'Pilot', ship })]
  const lead = join(0), wing = join(0), idle = join(0), defender = join(0), rival = join(4), victim = join(4)
  for (const p of state.pilots) if (p.bot) p.respawn = 1
  // An AI below the pilot's wallet total but above their flight cash ranks first.
  const top = state.pilots.find(p => p.team === lead.team && p.bot)!
  top.earned = 1_000_000
  state.teamCash = [99_590_000, 99_995_000]
  state.fractures = [350, 510]
  const rock = state.rocks[0]
  wing.pos = { ...lead.pos, x: lead.pos.x - 15 }
  rival.pos = { ...rock.pos, z: 2 }
  defender.pos = { x: 0, y: 700, z: 60 }
  victim.pos = { x: 0, y: 700, z: 0 }
  victim.safe = victim.shield = 0
  victim.hull = 1
  sim.input(defender.id, { ...idleInput(defender), fire: 2 })

  // Two helpers on opposite teams, a final hit and a bounty. Both teams
  // cross the goal on one break. The side with fewer mined rocks wins.
  rock.hp = 3
  const receipts: GameEvent[] = []
  for (const pilot of [wing, rival, lead]) {
    sim.input(pilot.id, { ...idleInput(pilot), fire: 1 })
    receipts.push(...sim.step(1 / 60))
    sim.input(pilot.id, idleInput(pilot))
  }
  assert.equal(defender.kills, 1)
  assert.equal(state.left, 0)
  const summary = async (pilot: Pilot) => {
    await page.evaluate(({ state, id, event }) => window.menuUI.results(state, id, 'join', undefined, undefined, event),
      { state, id: pilot.id, event: receipts.at(-1) })
    return {
      earned: await page.locator('.deck-stats dd').last().textContent(),
      lines: await page.locator('.deck-payout span').allTextContents(),
    }
  }
  const victory = 'Includes $1M personal win bonus'
  assert.deepEqual(await summary(lead), { earned: '+$1,400,000', lines: [victory] })
  assert.equal(await page.locator('.deck-head h2').textContent(), 'Victory')
  assert.deepEqual(await page.locator('.deck-final td').allTextContents(), ['351', '$100,025,000', '510', '$100,020,000'])
  const finish = page.locator('.deck-finish')
  const last = await finish.innerText()
  assert.match(last, /Last cut.*Pilot.*\$400K/i)
  await button(page, 'Ready').tap()
  await page.getByText('Team rank #2').waitFor()
  await button(page, 'Standings').tap()
  const board = page.getByRole('dialog', { name: 'Final standings' })
  const mine = board.locator('[data-role="You"]')
  assert.equal(await board.locator('[data-role="AI"]:visible').count(), 0)
  assert.equal(await board.locator('[data-role="Peer"]:visible').count(), 5)
  assert.equal(await mine.locator('b').textContent(), '#2')
  assert.equal(await mine.locator('strong').textContent(), '$400,000')
  assert.equal(await mine.locator('td small').textContent(), '+$1M win')
  await button(page, 'Show AI').tap()
  assert.equal(await board.locator('[data-role]:visible').count(), 40)
  assert.equal(await board.locator('tbody bdi').first().textContent(), top.name)
  assert.equal(await mine.locator('b').textContent(), '#2')
  await button(page, 'Hide AI').tap()
  await button(page, 'Back').tap()
  await button(page, 'Undo ready').waitFor()
  assert.deepEqual(await page.evaluate(() => window.readySignals), [true])
  await button(page, 'Hangar').tap()
  await button(page, 'Back').tap()
  assert.equal(await finish.innerText(), last)
  assert.deepEqual(await page.evaluate(() => window.readySignals), [true, false])
  assert.deepEqual(await summary(wing), { earned: '+$1,025,000', lines: [victory] })
  assert.deepEqual(await summary(defender), { earned: '+$1,010,000', lines: [victory] })
  assert.deepEqual(await summary(idle), { earned: '+$0', lines: [] })
  assert.deepEqual(await summary(rival), { earned: '+$25,000', lines: [] })
  assert.equal(await page.locator('.deck-head h2').textContent(), 'Defeat')
  assert.deepEqual(errors, [])
})

test('final standings ignore held flight keys and follow the completed roster through rematch', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const page = await browser.newPage({ viewport: { width: 320, height: 520 } })
  await open(page)
  const sim = new Simulation(391)
  const { state } = sim
  for (const ship of [0, 4]) {
    for (let i = 0; i < 20; i++) sim.join({ name: 'WWWWWWWWWWWWWWWW', ship })
  }
  state.left = 0
  await page.evaluate(() => window.menuUI.hide())
  await page.keyboard.down('s')
  await page.keyboard.down('Tab')
  await page.evaluate(state => {
    window.menuUI.results(state, 0, 'host')
    window.menuUI.guests(39, 3)
  }, state)
  await page.keyboard.down('s')
  await page.keyboard.down('Tab')
  await page.keyboard.up('s')
  await page.keyboard.up('Tab')
  const board = page.getByRole('dialog', { name: 'Final standings' })
  assert.ok(await board.isHidden())
  await page.keyboard.press('s')
  await board.getByText('39 guests · 3 ready').waitFor()
  await page.evaluate(() => window.menuUI.guests(38, 2))
  await board.getByText('38 guests · 2 ready').waitFor()
  const names = board.locator('tbody bdi')
  assert.deepEqual(await names.allTextContents(), state.pilots.map(p => p.name))
  assert.equal(await button(page, 'Show AI').count(), 0)
  const ledger = board.getByRole('region')
  assert.ok(await ledger.evaluate(el => el.scrollWidth <= el.clientWidth))
  await ledger.focus()
  await page.keyboard.press('End')
  await page.waitForFunction(() => {
    const el = document.querySelector('.deck-ledger')!
    return el.scrollTop + el.clientHeight >= el.scrollHeight - 1
  })
  await page.keyboard.press('Escape')
  await button(page, 'Rematch').waitFor()
  await button(page, 'Standings').click()
  // A new launch or disconnect calls hide before giving control to the pilot.
  await page.evaluate(() => window.menuUI.hide())
  assert.ok(await board.isHidden())
  assert.equal(await page.locator(':modal').count(), 0)
  const solo = new Simulation(92)
  const me = solo.join({ name: 'Fresh', ship: 4 })
  solo.state.left = 0
  await page.evaluate(({ state, me }) => window.menuUI.results(state, me, 'solo'), { state: solo.state, me })
  await button(page, 'Standings').click()
  assert.equal(await board.locator('[data-role="AI"]:visible').count(), 39)
  assert.equal(await board.locator('[data-role="You"] bdi').textContent(), 'Fresh')
  assert.equal(await page.locator('.deck-finish').count(), 0)
  assert.deepEqual(errors, [])
})

test('preflight shows only human seats and a host can start or rematch immediately', options, async t => {
  const { browser, open, button, errors } = await menuFixture(t)
  const host = await browser.newPage()
  await open(host)
  const sim = new Simulation(17)
  const owner = sim.join({ name: 'Cinder', ship: 4 })
  const { state } = sim
  await host.evaluate(({ state, owner }) => window.menuUI.waiting(state, owner, 'host', 'QHB739'), { state, owner })
  assert.equal(await host.evaluate(() => window.menuUI.previewShip), 4, 'use the assigned ship')
  const roster = host.locator('.deck-roster')
  assert.deepEqual(await roster.locator('li').allTextContents(), ['Cinder'])
  assert.deepEqual(await roster.locator('h3 span').allTextContents(), ['0 / 20', '1 / 20'])
  await host.keyboard.press('Escape')
  await button(host, 'Close room').waitFor()
  await host.keyboard.press('Escape')
  await button(host, 'Start match').waitFor()
  await host.keyboard.press('Enter')
  assert.ok(await host.locator('#menu').isHidden())

  const visitor = sim.join({ name: 'Cinder', ship: 0 })
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await open(phone)
  await phone.evaluate(({ state, visitor }) => window.menuUI.waiting(state, visitor, 'join', 'QHB739'), { state, visitor })
  await phone.getByText('Waiting for host').waitFor()
  assert.equal(await button(phone, 'Start match').count(), 0)
  assert.equal(await phone.locator('.deck-roster [aria-current]').textContent(), state.pilots[visitor].name)
  await phone.keyboard.press('h')
  await button(phone, 'Back').tap()
  await phone.getByText('QHB739').waitFor()
  assert.equal(await phone.evaluate(() => window.menuUI.previewShip), state.pilots[visitor].ship)
  await button(phone, 'Leave room').tap()
  await button(phone, 'Multiplayer').waitFor()

  await host.evaluate(({ state, owner }) => window.menuUI.waiting(state, owner, 'host', 'QHB739'), { state, owner })
  sim.leave(visitor)
  await host.evaluate(state => window.menuUI.waitingUpdate(state, ''), state)
  await host.getByText('Invites unavailable').waitFor()
  assert.equal(await roster.locator('li').count(), 1)
  for (const ship of [0, 4]) {
    for (let i = 0; i < 20; i++) sim.join({ name: 'Wing ' + i, ship })
  }
  await host.evaluate(state => window.menuUI.waitingUpdate(state, 'ZB7851'), state)
  assert.equal(await host.locator('.deck-invite strong').textContent(), 'ZB7851')
  assert.deepEqual(await roster.locator('h3 span').allTextContents(), ['20 / 20', '20 / 20'])
  assert.equal(await roster.locator('li').count(), 40)
  const list = roster.getByRole('list', { name: 'Helion pilots' })
  assert.ok(await list.evaluate(ul => ul.scrollHeight > ul.clientHeight))
  await list.evaluate(ul => { ul.scrollTop = ul.scrollHeight })
  await host.evaluate(state => window.menuUI.waitingUpdate(state, 'ZB7851'), state)
  await list.locator('li').last().waitFor()
  assert.ok(await list.evaluate(ul => ul.scrollTop > 0), 'a repeated frame preserves roster position')
  await button(host, 'Leave room').click()
  await button(host, 'Close room').click()
  await button(host, 'Multiplayer').waitFor()

  state.left = 0
  await host.evaluate(({ state, owner }) => window.menuUI.results(state, owner, 'host'), { state, owner })
  await host.evaluate(() => window.menuUI.guests(3, 1))
  await host.getByText('3 guests · 1 ready').waitFor()
  await host.evaluate(() => window.menuUI.guests(1, 0))
  await host.getByText('1 guest · 0 ready').waitFor()
  await button(host, 'Rematch').click()
  assert.ok(await host.locator('#menu').isHidden())
  await phone.evaluate(({ state, visitor }) => window.menuUI.results(state, visitor, 'join'), { state, visitor })
  const ready = button(phone, 'Ready')
  await ready.tap()
  await button(phone, 'Undo ready').tap()
  await ready.tap()
  await button(phone, 'Hangar').tap()
  assert.deepEqual(await phone.evaluate(() => window.readySignals), [true, false, true, false])
  await phone.keyboard.press('Escape')
  assert.equal(await ready.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(errors, [])
})
