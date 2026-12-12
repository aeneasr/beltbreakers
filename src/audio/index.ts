import type { GameFrame, Settings } from '../types'
import { FlightMix, type UiSound } from './flight'
import { Soundstage, splitBank } from './stage'

// Keep the native sample rate. Decode while models load, without opening an
// audio device or relying on autoplay permission.
async function loadSounds(signal: AbortSignal) {
  const response = await fetch(new URL('./orbit.flac', import.meta.url), { signal })
  if (!response.ok) throw new Error('Sample bank unavailable')
  const context = new OfflineAudioContext(1, 1, 32000)
  return splitBank(context, await context.decodeAudioData(await response.arrayBuffer()))
}

/** Audio never gates launch. Open the output only on a user gesture. */
export class GameAudio {
  private context?: AudioContext
  private stage?: Soundstage
  private mix?: FlightMix
  private recorder?: MediaStreamAudioDestinationNode
  private pending?: UiSound
  private volume = 0
  private readonly controller = new AbortController()
  private readonly sounds = loadSounds(this.controller.signal).catch(error => {
    if (!this.controller.signal.aborted) console.warn('Beltbreakers audio could not load', error)
    return null
  })

  unlock() {
    if (this.controller.signal.aborted || typeof AudioContext === 'undefined') return
    if (!this.context) {
      try {
        this.context = new AudioContext({ latencyHint: 'interactive' })
      } catch {
        return // No available audio device.
      }
      const { signal } = this.controller
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          // A hidden tab can stop drawing before the first paused frame.
          this.mix?.cancelPayouts()
          void this.context?.suspend().catch(() => {})
        } else void this.context?.resume().catch(() => {})
      }, { signal })
      void this.prepare(this.context)
    }
    if (this.context.state !== 'running') void this.context.resume().catch(() => {})
  }

  private async prepare(context: AudioContext) {
    try {
      const clips = await this.sounds
      if (!clips || this.controller.signal.aborted) return
      this.stage = new Soundstage(context, clips)
      this.stage.master.gain.value = this.volume
      if (this.recorder) this.stage.master.connect(this.recorder)
      this.mix = new FlightMix(this.stage)
      if (this.pending) this.mix.ui(this.pending)
    } catch (error) {
      if (!this.controller.signal.aborted) console.warn('Beltbreakers audio could not start', error)
    }
  }

  menu(_dt: number, settings: Settings) {
    this.volume = settings.volume
    this.mix?.menu(settings)
  }

  play(frame: GameFrame) {
    this.volume = frame.settings.volume
    this.mix?.play(frame)
  }

  ui(action: UiSound) {
    if (this.mix) this.mix.ui(action)
    else if (action !== 'hover') this.pending = action
  }

  /** Tap the final mix. No microphone or extra output is opened during normal play. */
  capture(): MediaStream | null {
    if (!this.context) return null
    if (!this.recorder) {
      this.recorder = this.context.createMediaStreamDestination()
      this.stage?.master.connect(this.recorder)
    }
    return this.recorder.stream
  }

  dispose() {
    this.controller.abort()
    this.recorder?.stream.getTracks().forEach(track => track.stop())
    if (this.context) void this.context.close().catch(() => {})
    this.recorder = this.context = this.stage = this.mix = undefined
  }
}
