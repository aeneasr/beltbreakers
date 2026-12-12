import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { startCapture } from './capture.mjs'
import { fixedReel } from './recording/fixed.mjs'

// Match the wide view to the chase before the first fracture. Match the
// cockpit view to the chase again just as the pilot turns to engage. Counts
// are in 60 Hz simulation ticks, including the 93 and 134 tick camera offsets.
const shots = [
  ['hero', 216], ['wide', 93], ['motion', 156], ['away', 97],
  ['ground', 134], ['duel', 205], ['rival', 132],
]
const fixed = process.argv.includes('--fixed')
const [address = 'http://localhost:5173/', output = `.local/reel-${Date.now()}.mp4`] =
  process.argv.slice(2).filter(arg => arg !== '--fixed')
const url = new URL(address)
url.searchParams.set('capture', '1')
url.searchParams.set('hud', '0')
url.searchParams.set('cam', 'hero')
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-gpu-rasterization'],
})

try {
  const viewport = { width: 1920, height: 1080 }
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', error => console.error(error.message))
  if (fixed) {
    await page.addInitScript(() => {
      localStorage.setItem('sunder.preferences', JSON.stringify({ settings: { quality: 'high' } }))
    })
  }
  await page.goto(url.href, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(fixed => !!window.__worldTaste && (fixed || !!window.__sunderAudio), fixed, { timeout: 45000 })
  await page.evaluate(() => window.__worldTaste.ready)
  const info = await page.locator('#flight').evaluate(canvas => {
    const gl = canvas.getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      width: canvas.width,
      height: canvas.height,
      gpu: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      cameras: window.__worldTaste.cameras,
    }
  })
  console.log(info)
  if (viewport.width !== info.width || viewport.height !== info.height) throw new Error('Expected native 1080p')
  if (/swiftshader|llvmpipe/i.test(info.gpu)) throw new Error('Use a hardware WebGL renderer for the reel')
  for (const [name] of shots) if (!info.cameras.includes(name)) throw new Error(`Camera ${name} unavailable`)
  // Stream nearby hulls and draw each effect before the opening shot.
  for (const [name, duration] of [['away', 1300], ['ground', 150], ['motion', 850], ['duel', 3000]]) {
    await page.evaluate(name => window.__worldTaste.setCamera(name), name)
    await wait(duration)
  }
  await page.evaluate(() => window.__worldTaste.setCamera('hero'))
  await page.mouse.move(110, 930)
  if (fixed) {
    await wait(500)
    console.log(await fixedReel(page, output, shots))
  } else {
    await liveReel(page)
  }
} finally {
  await browser.close()
}

async function liveReel(page) {
  await page.keyboard.press('Shift')
  await page.waitForFunction(() => window.__sunderAudio()?.active)
  await wait(1200)
  const recording = await startCapture(page, output, { reel: true })
  for (const [index, [name, ticks]] of shots.entries()) {
    const duration = ticks * 1000 / 60
    if (index) await page.evaluate(name => window.__worldTaste.setCamera(name), name)
    recording.mark(name)
    console.log(`Recording ${name}`)
    if (name !== 'hero' && name !== 'rival') {
      await wait(duration)
      continue
    }
    // The showroom follows the pointer. Sweep the nose past the light.
    const start = Date.now()
    const steps = Math.round(duration / 50)
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      await wait(Math.max(0, start + t * duration - Date.now()))
      const u = .5 - .5 * Math.cos(Math.PI * (name === 'rival' ? 1 - t : t))
      await page.mouse.move(110 + 1700 * u, 930 - 780 * u)
    }
  }
  console.log(await recording.finish({ closePage: true }))
}
