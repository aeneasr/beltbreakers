import { BANK, type Clip } from './bank'

/** Split once after decoding. A slowed effect can never spill into its neighbor. */
export function splitBank(context: BaseAudioContext, bank: AudioBuffer) {
  const clips = {} as Record<Clip, AudioBuffer>
  const mono = bank.getChannelData(0)
  for (const key of Object.keys(BANK) as Clip[]) {
    const [offset, duration] = BANK[key]
    const start = Math.round(offset * bank.sampleRate)
    const clip = context.createBuffer(1, Math.round(duration * bank.sampleRate), bank.sampleRate)
    clip.getChannelData(0).set(mono.subarray(start, start + clip.length))
    clips[key] = clip
  }
  return clips
}

export class Soundstage {
  readonly master: GainNode
  readonly music: GainNode
  readonly flight: GainNode
  readonly mining: GainNode
  readonly payout: GainNode
  readonly exterior: BiquadFilterNode
  readonly hullReflections: GainNode
  readonly instruments: GainNode
  private readonly payoutVoices = new Map<AudioBufferSourceNode, AudioParam>()

  constructor(readonly context: BaseAudioContext, readonly clips: Record<Clip, AudioBuffer>) {
    const mix = context.createBiquadFilter()
    mix.type = 'highpass'
    mix.frequency.value = 26
    mix.Q.value = -3
    const compressor = context.createDynamicsCompressor()
    compressor.threshold.value = -10
    compressor.knee.value = 8
    compressor.ratio.value = 5
    compressor.attack.value = 0.002
    compressor.release.value = 0.19
    // True-peak margin even with the two settings at full scale.
    const trim = context.createGain()
    trim.gain.value = 0.82
    this.master = context.createGain()
    this.master.gain.value = 0
    mix.connect(compressor).connect(trim).connect(this.master).connect(context.destination)

    this.instruments = context.createGain() // Cockpit feedback, alerts and UI
    this.instruments.connect(mix)
    this.flight = context.createGain()
    this.flight.gain.value = 0
    this.flight.connect(mix)
    this.mining = context.createGain()
    this.mining.connect(this.flight)
    this.payout = context.createGain()
    this.payout.connect(this.instruments)
    // Short, unequal first reflections in the cockpit. The dry impact always
    // arrives first so a side hit retains the correct direction.
    this.hullReflections = context.createGain()
    this.hullReflections.gain.value = 0
    const shell = context.createBiquadFilter()
    shell.type = 'bandpass'
    shell.frequency.value = 710
    shell.Q.value = 0.46
    this.flight.connect(shell).connect(this.hullReflections)
    for (const side of [-1, 1]) {
      const reflection = context.createDelay(0.04)
      reflection.delayTime.value = side < 0 ? 0.011 : 0.019
      const pan = context.createStereoPanner()
      pan.pan.value = side
      this.hullReflections.connect(reflection).connect(pan).connect(mix)
    }
    this.exterior = context.createBiquadFilter()
    this.exterior.type = 'lowpass'
    this.exterior.Q.value = -4
    this.exterior.connect(this.flight)
    this.music = context.createGain()
    this.music.gain.value = 0
    this.music.connect(mix)
  }

  get now() { return this.context.currentTime }

  play(name: Clip, bus: AudioNode, level: number, rate = 1, pan = 0, delay = 0, endPan = pan) {
    const t = this.now + delay
    const source = this.context.createBufferSource()
    const gain = this.context.createGain()
    const position = this.context.createStereoPanner()
    source.buffer = this.clips[name]
    source.playbackRate.value = rate
    gain.gain.value = level
    position.pan.value = pan
    if (endPan !== pan) {
      position.pan.setValueAtTime(pan, t)
      position.pan.linearRampToValueAtTime(endPan, t + 0.59 / rate)
    }
    source.connect(gain).connect(position).connect(bus)
    if (bus === this.payout) {
      const voices = this.payoutVoices
      voices.set(source, gain.gain)
      source.onended = () => voices.delete(source)
    }
    source.start(t)
    return source
  }

  /** Fade only the old receipt. A new payment, purchase or launch can start immediately. */
  cancelPayouts() {
    const now = this.now
    for (const [voice, gain] of this.payoutVoices) {
      gain.setTargetAtTime(0, now, 0.003)
      voice.stop(now + 0.02)
    }
    this.payoutVoices.clear()
  }

  /** One source per continuous layer. Never restart it as thrust or contact changes. */
  loop(name: Clip, bus: AudioNode, phase = 0) {
    const source = this.context.createBufferSource()
    const gain = this.context.createGain()
    const position = this.context.createStereoPanner()
    source.buffer = this.clips[name]
    source.loop = true
    gain.gain.value = 0
    source.connect(gain).connect(position).connect(bus)
    source.start(0, phase * source.buffer.duration)
    return (level: number, rate: number, pan = 0, glide = 0.069) => {
      const time = this.now
      gain.gain.setTargetAtTime(level, time, glide)
      source.playbackRate.setTargetAtTime(rate, time, glide)
      position.pan.setTargetAtTime(pan, time, glide)
    }
  }
}
