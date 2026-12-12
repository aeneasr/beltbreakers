// node tests/browser/undersides.mjs http://127.0.0.1:4173/
// One silent, continuous recording. No purchases, imported profile or camera overrides.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { startViewport } from '../../scripts/recording/viewport.mjs'
import { launch, openGame, button, waitForMenu } from './flight.mjs'
import { difference, fleetSheet } from './fleet-images.mjs'

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4173/')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Use a local game server.')
const dir = 'test-results/undersides-' + Date.now()
const viewport = { width: 1440, height: 810 }
const crop = { x: 504, y: 145, width: 864, height: 486 }
const start = { x: 980, y: 540 }
const path = [
  { x: 822, y: 268, view: 'underside', label: 'Underside' },
  { x: 586, y: 330, view: 'oblique', label: 'Rear quarter' },
]
const errors = [], frames = []
const report = { url: url.href, viewport, crop, start, path, frames, errors }
await mkdir(dir, { recursive: true })
console.log('Recording in', dir)

// Use a single held drag. Ease into each angle and pause for the still.
async function drag(page, from, to, steps) {
  for (let i = 1; i <= steps; i++) {
    const t = (1 - Math.cos(Math.PI * i / steps)) / 2
    await page.mouse.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t)
    await page.waitForTimeout(10)
  }
}

// Left and right wrap within a team. Down switches teams at the same slot.
async function advance(page, index) {
  await page.keyboard.press('ArrowRight')
  if (index % 4 === 0) await page.keyboard.press('ArrowDown')
}

async function inspect(page, slot) {
  const name = await page.locator('.hg-id h2').textContent()
  const team = (await page.locator('.hg-teams [aria-pressed=true]').textContent()).trim()
  const role = (await page.locator('.hg-class').textContent()).split(/\s/)[0]
  const selected = await page.locator('.hg-rail [aria-pressed=true]').getAttribute('aria-label')
  const locked = selected.endsWith(', locked')
  assert.equal(selected.split(',')[0], name)
  assert.equal((await page.locator('.hg-balance').textContent()).trim(), '$0')
  const overlap = await page.locator('.hg-top, .hg-profile, .hg-models').evaluateAll((els, box) =>
    els.filter(el => {
      const r = el.getBoundingClientRect()
      return r.left < box.x + box.width && r.right > box.x && r.top < box.y + box.height && r.bottom > box.y
    }).map(el => el.className), crop)
  assert.deepEqual(overlap, [], name + ' controls overlap the hull area')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  try {
    let point = start
    for (const pose of path) {
      await drag(page, point, pose, 32)
      await page.waitForTimeout(230)
      const file = name.toLowerCase() + '-' + pose.view + '.jpg'
      const ms = Date.now()
      const jpeg = await page.screenshot({ path: dir + '/' + file, type: 'jpeg', quality: 94 })
      frames.push({ name, team, role, slot, locked, view: pose.view, label: pose.label, ms, file,
        sha256: createHash('sha256').update(jpeg).digest('hex') })
      point = pose
    }
    await drag(page, point, { x: start.x, y: start.y - 1 }, 42)
    // Finish vertically to stop inertial yaw before switching ships.
    await page.mouse.move(start.x, start.y)
  } finally {
    await page.mouse.up()
  }
  console.log(team, name, locked ? 'locked' : 'starter')
}

const browser = await launch()
try {
  report.chromium = browser.version()
  const page = await openGame(browser, url.href, errors, { viewport, deviceScaleFactor: 1 })
  await button(page, 'Hangar').click()
  await waitForMenu(page)
  const ready = page.locator('#flight[data-preview="ready"]')
  // Load each hull through normal selection before the recording starts.
  for (let i = 0; i < 8; i++) {
    await advance(page, i + 1)
    await page.waitForTimeout(85)
    await ready.waitFor()
  }
  await button(page, 'Back').click()
  await button(page, 'Single Player').waitFor()
  await button(page, 'Hangar').click()
  await waitForMenu(page)
  const finish = await startViewport(page, dir + '/undersides.mp4')
  try {
    for (let i = 0; i < 8; i++) {
      if (i) await advance(page, i)
      await page.waitForTimeout(230)
      await ready.waitFor()
      await inspect(page, i % 4)
    }
    await page.waitForTimeout(240)
  } finally {
    const began = await finish()
    for (const frame of frames) frame.ms -= began
  }
  const response = await page.reload()
  report.htmlSha256 = createHash('sha256').update(await response.body()).digest('hex')
  await page.close()
  assert.deepEqual(errors, [])
  assert.equal(new Set(frames.map(f => f.name)).size, 8)
  assert.equal(new Set(frames.filter(f => f.locked).map(f => f.name)).size, 6)
  const ordered = [...frames].sort((a, b) => a.slot - b.slot || a.team.localeCompare(b.team))
  const tab = await browser.newPage()
  const samples = await fleetSheet(tab, dir, 'undersides', 'Lower hulls in the hangar',
    '864 × 486 crops   /   Fresh profile, $0', ordered, crop)
  for (let i = 0; i < frames.length; i += 2) {
    const [lower, rear] = frames.slice(i, i + 2)
    const delta = difference(samples[lower.file], samples[rear.file])
    assert.ok(delta > 12, lower.name + ' did not turn between views')
  }
} catch (error) {
  errors.push(error.message)
  throw error
} finally {
  await browser.close()
  await writeFile(dir + '/undersides.json', JSON.stringify(report, null, 2) + '\n')
}
