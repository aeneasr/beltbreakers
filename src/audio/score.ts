import type { Settings } from '../types'
import { tracks, defaultTrack, type Track } from './tracks'
import type { Soundstage } from './stage'

export class Score {
  private selected?: Track
  private pending?: AbortController
  private playing?: { source: AudioBufferSourceNode, gain: GainNode, track: Track }
  private readonly fading = new Map<Track, { buffer: AudioBuffer, until: number }>()
  private retryAt = 0

  constructor(private readonly stage: Soundstage) {}

  update(settings: Settings, level: number) {
    const { now, music } = this.stage
    // Keep only the samples still in use during a crossfade.
    for (const [name, cue] of this.fading) {
      if (now >= cue.until) this.fading.delete(name)
    }
    music.gain.setTargetAtTime(settings.music * level * 0.24, now, 0.16)
    const track = settings.soundtrack ?? defaultTrack
    if (this.selected !== track) {
      this.pending?.abort()
      this.pending = undefined
      this.selected = track
      this.retryAt = 0
    }
    if (!settings.music || this.pending || this.playing?.track === track || now < this.retryAt) return
    this.pending = new AbortController()
    return this.load(track, this.pending.signal)
  }

  private async load(track: Track, signal: AbortSignal) {
    const { context, music } = this.stage
    try {
      let buffer = this.fading.get(track)?.buffer
      if (!buffer) {
        // Start the first cue immediately. Skip tracks the pilot scrolls past.
        if (this.playing) await new Promise(resolve => setTimeout(resolve, 125))
        if (signal.aborted || context.state === 'closed') return
        const response = await fetch(tracks[track], { signal })
        if (!response.ok) throw new Error('Music unavailable')
        // Decode at the asset rate to keep memory independent of the output device.
        const decoder = new OfflineAudioContext(2, 1, 32000)
        buffer = await decoder.decodeAudioData(await response.arrayBuffer())
      }
      if (signal.aborted || context.state === 'closed') return

      const now = this.stage.now
      const source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const gain = context.createGain()
      gain.gain.value = 0
      gain.gain.setTargetAtTime(1, now, this.playing ? 0.32 : 0.09)
      source.connect(gain).connect(music)
      source.start(now)
      if (this.playing) {
        const previous = this.playing
        const until = now + 2.4
        previous.gain.gain.setTargetAtTime(0, now, 0.32)
        previous.source.stop(until)
        if (previous.source.buffer) this.fading.set(previous.track, { buffer: previous.source.buffer, until })
      }
      this.playing = { source, gain, track }
    } catch (error) {
      if (!signal.aborted) {
        this.retryAt = this.stage.now + 15
        console.warn('Could not load soundtrack', track, error)
      }
    } finally {
      if (!signal.aborted) this.pending = undefined
    }
  }
}
