import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

// Runs inside the presentation tab. Only the game clock and the audio output
// change. The normal renderer and soundstage still get the same game frame.
async function film({ shots, fps, rate }) {
  const canvas = document.querySelector('#flight')
  const { width, height } = canvas
  const count = shots.reduce((total, [, frames]) => total + frames, 0)

  // Hold the application's next animation callback. Let the browser process
  // its other work normally, including asset uploads between cuts.
  const raf = window.requestAnimationFrame
  let next
  const hold = callback => { next = callback; return 0 }
  window.requestAnimationFrame = hold
  await new Promise(resolve => raf.call(window, resolve))
  window.requestAnimationFrame = raf
  const loop = next
  const origin = performance.now()
  function draw(frame) {
    next = null
    const time = origin + frame * 1000 / fps
    window.requestAnimationFrame = hold
    performance.now = () => time
    try {
      loop(time)
    } finally {
      delete performance.now
      window.requestAnimationFrame = raf
    }
    if (next !== loop) throw new Error('Lost the animation callback')
    if (canvas.width !== width || canvas.height !== height) throw new Error('Drawing buffer resized')
  }
  draw(0)

  // Supply an offline destination for the game's own audio unlock. The first
  // buffer source tells us the game has decoded its bank and built the mix.
  const mix = new OfflineAudioContext(2, count * rate / fps, rate)
  const ready = Promise.withResolvers()
  const source = mix.createBufferSource.bind(mix)
  mix.createBufferSource = () => { ready.resolve(); return source() }
  mix.close = async () => {}
  const device = window.AudioContext
  window.AudioContext = function () { return mix }
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', code: 'ShiftLeft' }))
  window.AudioContext = device
  const timeout = setTimeout(() => ready.reject(new Error('Game audio did not load')), 30000)
  await ready.promise
  clearTimeout(timeout)
  delete mix.createBufferSource

  // Annex B permits a lossless remux into MP4. Constrained baseline AVC
  // avoids reordered frames and keeps the packet timestamps monotonic.
  const timestamp = n => Math.round(n * 1e6 / fps)
  const packets = []
  let encoded = 0, failure
  const encoder = new VideoEncoder({
    error(error) { failure = error },
    output(chunk) {
      if (chunk.timestamp !== timestamp(encoded++)) failure = new Error('Dropped or reordered frame')
      const bytes = new Uint8Array(chunk.byteLength)
      chunk.copyTo(bytes)
      packets.push(bytes.toBase64())
    },
  })
  encoder.configure({
    codec: 'avc1.42E02A', avc: { format: 'annexb' }, width, height,
    framerate: fps, bitrate: 48000000, latencyMode: 'quality',
  })
  const notes = []
  let frame = 0, sound
  for (const [name, length] of shots) {
    if (frame) await window.__worldTaste.setCamera(name)
    notes.push({ frame, seconds: frame / fps, label: name })
    console.log(`Recording ${name} at frame ${frame}`)
    for (let i = 0; i < length; i++, frame++) {
      if (name === 'hero' || name === 'rival') {
        const t = i / length
        const u = .5 - .5 * Math.cos(Math.PI * (name === 'rival' ? 1 - t : t))
        window.dispatchEvent(new PointerEvent('pointermove', {
          pointerType: 'mouse', clientX: 110 + 1700 * u, clientY: 930 - 780 * u,
        }))
      }
      draw(frame + 1)
      const image = new VideoFrame(canvas, { timestamp: timestamp(frame) })
      encoder.encode(image, { keyFrame: !i || i % 120 === 0 })
      image.close()
      // Advance the actual audio engine to the next tick, within one Web
      // Audio render quantum. A slow GPU can never advance the music alone.
      const pause = frame + 1 < count && mix.suspend((frame + 1) / fps)
      if (!frame) sound = mix.startRendering()
      else await mix.resume()
      if (pause) await pause
      if (failure) throw failure
      if (frame + 1 - encoded >= 8 || frame + 1 === count) await encoder.flush()
      if (packets.length >= 8 || frame + 1 === count) await window.__filmVideo(packets.splice(0))
    }
  }
  encoder.close()
  if (failure) throw failure
  if (encoded !== count) throw new Error(`Received ${encoded} of ${count} frames`)
  const stereo = await sound
  const left = stereo.getChannelData(0), right = stereo.getChannelData(1)
  const samples = new Float32Array(stereo.length * 2)
  for (let i = 0; i < left.length; i++) {
    samples[i * 2] = left[i]
    samples[i * 2 + 1] = right[i]
  }
  for (let pos = 0; pos < samples.byteLength; pos += 1048576) {
    await window.__filmAudio(new Uint8Array(samples.buffer.slice(pos, pos + 1048576)).toBase64())
  }
  return { size: { width, height }, outputFps: fps, frames: count, sampleRate: rate,
    samplesPerChannel: stereo.length, duration: count / fps, notes }
}

export async function fixedReel(page, path, shots) {
  const output = resolve(path)
  const metadata = output.replace(/\.mp4$/, '.json')
  if (metadata === output || existsSync(output) || existsSync(metadata)) throw new Error('Choose a new .mp4 path')
  await mkdir(dirname(output), { recursive: true })
  const temp = await mkdtemp(join(dirname(output), '.film-'))
  const video = join(temp, 'frames.h264'), audio = join(temp, 'stereo.f32le')
  const fps = 60, rate = 48000
  await page.exposeFunction('__filmVideo', chunks =>
    appendFile(video, Buffer.concat(chunks.map(data => Buffer.from(data, 'base64')))))
  await page.exposeFunction('__filmAudio', data => appendFile(audio, Buffer.from(data, 'base64')))
  page.on('console', message => {
    if (message.text().startsWith('Recording ')) console.log(message.text())
  })
  const start = Date.now()
  const report = await page.evaluate(film, { shots, fps, rate })
  report.mode = 'Fixed-step presentation'
  report.wallSeconds = (Date.now() - start) / 1000
  await page.close()
  await run('ffmpeg', ['-nostdin', '-n', '-v', 'error', '-r', String(fps), '-f', 'h264', '-i', video,
    '-f', 'f32le', '-ar', String(rate), '-ac', '2', '-i', audio,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', output])
  await writeFile(metadata, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  await unlink(video)
  await unlink(audio)
  await rmdir(temp)
  return { output, metadata, ...report }
}
