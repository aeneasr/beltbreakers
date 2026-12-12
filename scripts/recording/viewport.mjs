import { appendFile } from 'node:fs/promises'

// Capture only the current tab. Chromium records the tab compositor output
// directly, so the HUD and browser controls stay in sync without a JPEG queue.
export async function startViewport(page, path) {
  const session = await page.context().newCDPSession(page)
  const { width, height } = page.viewportSize()
  const firstFrame = Date.now()
  await session.send('Page.startScreenRecording', {
    audio: false, captureArea: 'target', maxWidth: width, maxHeight: height, frameRate: 30,
  })
  return async () => {
    const { stream } = await session.send('Page.stopScreenRecording')
    try {
      for (let i = 0; i < 8192; i++) {
        const { data, base64Encoded, eof } = await session.send('IO.read', { handle: stream, size: 4 * 1024 * 1024 })
        if (data) await appendFile(path, Buffer.from(data, base64Encoded ? 'base64' : 'utf8'))
        if (eof) return firstFrame
      }
      throw new Error('The capture stream did not end')
    } finally {
      await session.send('IO.close', { handle: stream })
      await session.detach()
    }
  }
}
