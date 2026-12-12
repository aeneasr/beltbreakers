import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { startViewport } from './recording/viewport.mjs'

const run = promisify(execFile)

// Runs in the game tab. No device or desktop capture.
function recordMix(reel) {
  let recorder, video, started, error, timer, probe, firstBlock
  let writes = Promise.resolve()
  const clips = []
  const opus = 'audio/webm;codecs=opus'
  async function save(data) {
    const bytes = new Uint8Array(await data.arrayBuffer())
    await window.__saveSunderChunk(bytes.toBase64())
  }
  const gestures = new AbortController()
  function start() {
    if (gestures.signal.aborted) return
    const audio = window.__sunderAudio()?.getAudioTracks()[0]
    if (!audio) return
    gestures.abort()
    let reader
    if (!reel && typeof MediaStreamTrackProcessor === 'function' && MediaRecorder.isTypeSupported(opus)) {
      probe = audio.clone()
      try {
        reader = new MediaStreamTrackProcessor({ track: probe }).readable.getReader()
      } catch {
        // Some Chromium builds accept only video tracks.
        probe.stop()
      }
    }
    let stream
    if (reel) stream = document.querySelector('#flight').captureStream()
    else if (reader) stream = new MediaStream()
    else {
      // Older browsers need a second track to preserve the initial silence.
      // Discard the local video clock when the viewport and audio are combined.
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 16
      const paint = () => canvas.getContext('2d').fillRect(0, 0, 16, 16)
      timer = setInterval(paint, 100)
      paint()
      stream = canvas.captureStream(10)
    }
    video = stream.getVideoTracks()[0]
    stream.addTrack(audio)
    const avc = 'video/webm;codecs=h264,opus'
    const movie = reel && MediaRecorder.isTypeSupported(avc) ? avc : 'video/webm;codecs=vp8,opus'
    recorder = new MediaRecorder(stream, {
      mimeType: reader ? opus : movie,
      audioBitsPerSecond: 192000,
      videoBitsPerSecond: video ? (reel ? 32000000 : 16000) : undefined,
    })
    recorder.ondataavailable = ({ data }) => {
      if (!data.size) return
      // Move large, short reel clips off the render path. Stream long match
      // audio to disk throughout the session to bound its memory cost.
      if (reel) clips.push(data)
      else writes = writes.then(() => save(data)).catch(e => { error = e.message })
    }
    recorder.onerror = event => { error = event.error.message }
    started = Date.now()
    recorder.start(500)
    if (reader) {
      // Audio-only WebM starts at the first audio block. Use the capture
      // timestamp of that block, including any wait for audio to start.
      reader.read().then(({ value }) => {
        if (!value) return
        const time = Math.round(performance.timeOrigin + value.timestamp / 1000)
        value.close()
        if (time >= started && time <= Date.now()) firstBlock = time
      }).catch(() => {
        // Keep the original track and use recorder start if the probe fails.
      }).finally(() => probe.stop())
    }
  }
  start()
  if (!recorder) {
    if (reel) throw new Error('Unlock game audio before starting the reel')
    // Audio starts in response to a gesture. An asynchronous unlock can take
    // another frame. Bound the retries and re-arm for the next gesture.
    const retry = () => {
      start()
      if (recorder) return
      for (const delay of [0, 20, 100, 500]) setTimeout(start, delay)
    }
    for (const event of ['pointerdown', 'click', 'keydown', 'keyup']) {
      window.addEventListener(event, retry, { capture: true, signal: gestures.signal })
    }
  }
  return async () => {
    gestures.abort()
    const stopped = Date.now()
    clearInterval(timer)
    probe?.stop()
    if (recorder?.state === 'recording') {
      await new Promise(done => {
        recorder.onstop = done
        recorder.stop()
      })
    }
    video?.stop()
    await writes
    if (error) throw new Error(error)
    for (const clip of clips) await save(clip)
    const audioClock = video ? 'video' : firstBlock ? 'first block' : 'recorder'
    return { started: firstBlock ?? started, stopped, mimeType: recorder?.mimeType, audioClock }
  }
}

/**
 * Record one uninterrupted session on an already loaded Playwright page.
 * All timing uses wall-clock milliseconds, including time spent paused.
 * Call finish before closing the page.
 */
export async function startCapture(page, path, { reel = false } = {}) {
  const output = resolve(path)
  const metadata = output.replace(/\.[^.]+$/, '.json')
  if (!output.endsWith(reel ? '.mp4' : '.webm')) throw new Error('Use .webm for playtests or .mp4 for a reel')
  if (existsSync(output) || existsSync(metadata)) throw new Error(`Choose a new recording path. ${output} already exists.`)
  await page.waitForFunction(() => typeof window.__sunderAudio === 'function', undefined, { timeout: 15000 })
  await mkdir(dirname(output), { recursive: true })
  const temp = await mkdtemp(join(dirname(output), '.recording-'))
  const media = join(temp, 'mix.webm')
  const video = join(temp, 'viewport.mp4')
  const notes = []
  const size = page.viewportSize()
  const bridge = await page.exposeFunction('__saveSunderChunk', chunk => appendFile(media, Buffer.from(chunk, 'base64')))
  let stop, stopViewport
  try {
    if (!reel) stopViewport = await startViewport(page, video)
    stop = await page.evaluateHandle(recordMix, reel)
  } catch (error) {
    await bridge.dispose()
    await stopViewport?.()
    throw error
  }
  return {
    mark(label) { notes.push({ at: Date.now(), label }) },
    async finish({ closePage = false } = {}) {
      let mix, firstFrame
      try {
        mix = await stop.evaluate(finish => finish())
      } finally {
        if (stopViewport) firstFrame = await stopViewport()
        await stop.dispose()
        await bridge.dispose()
        if (closePage) await page.close()
      }
      if (!mix.started) throw new Error(`No audio gesture. Silent video kept in ${temp}`)
      const start = reel ? mix.started : firstFrame
      if (!start) throw new Error(`No viewport frames. Audio kept in ${temp}`)
      const offset = Math.round(mix.started - start)
      const align = offset < 0 ? `atrim=start=${-offset / 1000},asetpts=PTS-STARTPTS` : `adelay=${offset}:all=1`
      const duration = Math.round(mix.stopped - start) / 1000
      let source, frames
      if (reel) {
        const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
          '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', media])
        const stamps = stdout.trim().split('\n').map(Number).sort((a, b) => a - b)
        frames = stamps.length
        const gaps = stamps.slice(1).map((end, i) => Math.round((end - stamps[i]) * 1000))
        const maxGapMs = Math.max(...gaps)
        source = { mimeType: mix.mimeType, maxGapMs, atSeconds: stamps[gaps.indexOf(maxGapMs)] }
      } else {
        const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_packets',
          '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', video])
        frames = Number(stdout.trim())
      }
      const settings = reel
        ? ['-i', media, '-map', '0:v:0', '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0',
          '-vf', 'fps=60', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'fast',
          '-threads', '4', '-crf', '16', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart']
        : ['-i', video, '-i', media, '-map', '0:v:0', '-map', '1:a:0', '-t', String(duration),
          '-c:v', 'copy', '-af', `aresample=async=1:first_pts=0,${align},apad`, '-c:a', 'libopus', '-b:a', '160k']
      await run('ffmpeg', ['-nostdin', '-n', '-v', 'error', ...settings, output])
      const report = {
        size, duration, source, audioClock: mix.audioClock, audioOffsetMs: offset,
        capturedFrames: frames, capturedFps: Math.round(frames / duration * 10) / 10, outputFps: reel ? 60 : 30,
        notes: notes.map(({ at, label }) => ({ seconds: Math.max(0, Math.round(at - start) / 1000), label })),
      }
      await writeFile(metadata, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
      if (!reel) await unlink(video)
      await unlink(media)
      await rmdir(temp)
      return { output, metadata, duration, capturedFps: report.capturedFps }
    },
  }
}
