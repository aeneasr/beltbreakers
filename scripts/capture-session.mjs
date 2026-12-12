import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { startCapture } from './capture.mjs'

// Each line contains ordinary Playwright inputs. No application state is read.
const [
  address = 'http://localhost:5173/',
  output = `.local/play-${Date.now()}.webm`,
  resolution = '1280x720',
] = process.argv.slice(2)
const [width, height] = resolution.split('x').map(Number)
const url = new URL(address)
url.searchParams.set('capture', '1')
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-gpu-rasterization'],
})

try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  page.on('pageerror', error => console.error(error.message))
  await page.goto(url.href, { waitUntil: 'domcontentloaded' })
  const recording = await startCapture(page, output)
  let x = 0, y = 0, index = 0

  async function view() {
    const path = output.replace(/\.webm$/, `-${String(++index).padStart(3, '0')}.jpg`)
    await page.screenshot({ path, type: 'jpeg', quality: 94 })
    recording.mark(path)
    console.log(path)
  }

  async function buttons(chord, action) {
    for (const key of chord.split('+')) {
      if (key === 'left' || key === 'right') await page.mouse[action]({ button: key })
      else await page.keyboard[action](key)
    }
  }

  async function send(command) {
    const [action, a, b, steps] = command.split(/\s+/)
    if (action !== 'view') recording.mark(action === 'type' ? 'type' : command)
    switch (action) {
      case 'mark': return
      case 'view': return view()
      case 'wait': return wait(Number(a))
      case 'key': return page.keyboard.press(a)
      case 'type': return page.keyboard.insertText(command.slice(5))
      case 'down':
      case 'up': return buttons(a, action)
      case 'hold':
        try {
          await buttons(a, 'down')
          await wait(Number(b))
        } finally {
          await buttons(a, 'up')
        }
        return
      case 'click':
        x = Number(a)
        y = Number(b)
        return page.mouse.click(x, y)
      case 'look':
      case 'move':
        x = (action === 'look' ? x : 0) + Number(a)
        y = (action === 'look' ? y : 0) + Number(b)
        return page.mouse.move(x, y, { steps: Number(steps ?? 1) })
      default: throw new Error(`Unknown command: ${action}`)
    }
  }

  const input = createInterface({ input: process.stdin, terminal: false })
  process.once('SIGINT', () => input.close())
  try {
    await view()
    console.log('Recording. Enter commands separated by ; or finish to save.')
    lines: for await (const line of input) {
      try {
        const commands = line.split(';').map(part => part.trim()).filter(Boolean)
        for (const command of commands) {
          if (command === 'finish') break lines
          await send(command)
        }
        if (!commands.includes('view')) await view()
      } catch (error) {
        console.error(error.message)
      }
    }
  } finally {
    input.close()
    console.log(await recording.finish({ closePage: true }))
  }
} finally {
  await browser.close()
}
