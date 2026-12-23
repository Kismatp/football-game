import { clamp } from '../core/math'
import type { EventBus } from '../core/events'
import { isNeutral, isSuccess } from '../sim/scoring'
import type { SimEvents } from '../sim/types'

/** All sounds are synthesised, so there is nothing to download. */
export class AudioSystem {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private isMuted = false

  /** Browsers only allow audio after a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.isMuted ? 0 : 0.7
      this.master.connect(this.ctx.destination)
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    void this.ctx.resume()
  }

  set muted(m: boolean) {
    this.isMuted = m
    if (this.master) this.master.gain.value = m ? 0 : 0.7
  }

  suspend(): void { void this.ctx?.suspend() }

  bind(events: EventBus<SimEvents>): void {
    events.on('matchStart', () => this.whistle(0.35))
    events.on('shotFired', () => {
      this.tone(120, 38, 0.32, 0.9)
      this.hiss(700, 0.28, 0.6, 'lowpass')
    })
    events.on('chance', ({ kind }) => { if (kind === 'penalty' || kind === 'freekick') this.whistle(0.18) })
    events.on('kick', ({ kind, power }) => {
      const v = kind === 'shot' ? 0.45 + power * 0.5 : 0.35
      this.tone(kind === 'shot' ? 170 : 210, 60, 0.11, v)
      this.hiss(1500, 0.05, v * 0.5, 'bandpass')
    })
    events.on('receive', () => this.tone(230, 120, 0.06, 0.18))
    events.on('lunge', () => this.hiss(1200, 0.3, 0.22, 'bandpass'))
    events.on('beat', () => [660, 880].forEach((f, i) => this.tone(f, f, 0.1, 0.12, i * 0.06, 'triangle')))
    events.on('dive', () => this.hiss(900, 0.2, 0.12, 'bandpass'))
    events.on('touch', ({ quality, speed }) => {
      const v = clamp(speed / 26, 0.4, 1)
      this.tone(quality === 'fingertip' ? 320 : 190, 70, 0.12, 0.8 * v)
      this.hiss(quality === 'catch' ? 1300 : 2400, 0.07, 0.6 * v, 'bandpass')
    })
    events.on('bounce', ({ speed }) => { if (speed > 1) this.tone(150, 65, 0.09, clamp(speed / 14, 0.08, 0.4)) })
    events.on('post', ({ speed }) => {
      const v = clamp(speed / 20, 0.2, 0.7)
      for (const f of [612, 1387, 2260]) this.tone(f, f * 0.995, 0.7, v * 0.35)
    })
    events.on('net', ({ speed }) => { if (speed > 3) this.hiss(3800, 0.3, 0.3, 'bandpass') })
    events.on('outcome', ({ record, streak }) => {
      if (isSuccess(record.outcome)) {
        const lift = Math.pow(2, Math.min(streak - 1, 7) / 12)
        ;[523, 659, 784].forEach((f, i) => this.tone(f * lift, f * lift, 0.22, 0.2, 0.06 + i * 0.07, 'triangle'))
      } else if (!isNeutral(record.outcome)) {
        ;[311, 233].forEach((f, i) => this.tone(f, f * 0.97, 0.3, 0.18, 0.1 + i * 0.16, 'triangle'))
      }
    })
    events.on('matchEnd', () => { this.whistle(0.2); this.whistle(0.6, 0.3) })
  }

  click(): void { this.tone(660, 520, 0.06, 0.2, 0, 'triangle') }

  private tone(from: number, to: number, dur: number, vol: number, delay = 0, type: OscillatorType = 'sine'): void {
    if (!this.ctx || !this.master) return
    const t = this.ctx.currentTime + delay
    const pitch = 0.95 + Math.random() * 0.1
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from * (type === 'sine' ? pitch : 1), t)
    osc.frequency.exponentialRampToValueAtTime(to, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }

  private hiss(freq: number, dur: number, vol: number, type: BiquadFilterType): void {
    if (!this.ctx || !this.master || !this.noise) return
    const t = this.ctx.currentTime
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const f = this.ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq * (0.9 + Math.random() * 0.2)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random() * 0.5, dur + 0.05)
  }

  private whistle(dur: number, delay = 0): void {
    this.tone(2150, 2150, dur, 0.1, delay, 'triangle')
    this.tone(2230, 2230, dur, 0.08, delay, 'triangle')
  }
}
