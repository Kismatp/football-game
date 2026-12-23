import { AudioSystem } from '../audio/audioSystem'
import { FIXED_STEP, type DifficultyId } from '../config/gameConfig'
import { DEFAULT_PLAYER, DEFAULT_TEAM } from '../config/profiles'
import { GameLoop } from '../core/loop'
import { InputController } from '../input/inputController'
import { KeyboardInput } from '../input/keyboard'
import { VirtualStick } from '../input/virtualStick'
import { GameRenderer } from '../render/gameRenderer'
import type { SaveData, SaveStore } from '../services/saveStore'
import { MatchSim } from '../sim/match'
import { isSave } from '../sim/scoring'
import { IDLE_INTENT, type MatchResult } from '../sim/types'
import { GameUi, type Screen } from '../ui/gameUi'

/** Wires the pieces together and owns the screen flow. Rules live in `sim`, pixels in `render`. */
export class Game {
  sim: MatchSim
  private screen: Screen = 'menu'
  private readonly renderer: GameRenderer
  private readonly ui: GameUi
  private readonly audio = new AudioSystem()
  private readonly stick: VirtualStick
  private readonly input: InputController
  private readonly loop: GameLoop
  /** Real-time queue of [seconds, timeScale] used for hit-stop and slow motion. */
  private slowmo: [number, number][] = []

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly store: SaveStore, private readonly data: SaveData) {
    this.renderer = new GameRenderer(canvas)
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    this.renderer.rig.reducedMotion = calm.matches
    calm.addEventListener('change', () => { this.renderer.rig.reducedMotion = calm.matches })

    this.ui = new GameUi(uiRoot, {
      start: () => this.startMatch(),
      restart: () => this.startMatch(),
      resume: () => this.setScreen('play'),
      pause: () => this.pause(),
      menu: () => this.toMenu(),
      selectDifficulty: (id) => this.selectDifficulty(id),
      toggleMute: () => {
        this.data.settings.muted = !this.data.settings.muted
        this.applyMute()
        this.persist()
      },
    })
    this.stick = new VirtualStick(this.ui.stickZone, this.ui.stick)
    this.input = new InputController([this.stick, new KeyboardInput(() => this.screen === 'play')])

    this.sim = this.createSim()
    this.ui.setDifficulty(data.settings.difficulty, data.best[data.settings.difficulty])
    this.applyMute()
    this.setScreen('menu')

    this.loop = new GameLoop(FIXED_STEP, (dt) => this.step(dt), (dt, alpha) => this.frame(dt, alpha))
    window.addEventListener('resize', () => this.renderer.resize())
    window.addEventListener('pointerdown', () => this.audio.unlock(), true)
    window.addEventListener('keydown', (e) => this.onKey(e))
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause() })
    this.loop.start()
  }

  private createSim(): MatchSim {
    const sim = new MatchSim({
      difficulty: this.data.settings.difficulty,
      player: DEFAULT_PLAYER,
      team: DEFAULT_TEAM,
      seed: (Math.random() * 2 ** 32) >>> 0,
    })
    const { events } = sim
    this.audio.bind(events)
    events.on('matchStart', ({ shots }) => this.ui.startMatch(shots))
    events.on('shotAimed', ({ index }) => {
      this.input.disarm()
      this.ui.markShot(index)
      if (index === 0) this.ui.hint(this.firstHint())
    })
    events.on('dive', () => {
      this.input.disarm()
      this.ui.hint('')
    })
    events.on('touch', ({ part, quality }) => {
      if (part === 'hands' && quality !== 'fingertip') this.slowmo = [[0.06, 0.04], [0.4, 0.4]]
    })
    events.on('outcome', ({ record, streak, score }) => {
      this.ui.outcome(record, sim.records.filter((r) => isSave(r.outcome)).length, streak, score)
      if (record.index === 0) this.ui.hint('')
    })
    events.on('matchEnd', ({ result }) => this.finish(result))
    this.renderer.bind(sim)
    return sim
  }

  private firstHint(): string {
    return matchMedia('(hover: hover) and (pointer: fine)').matches
      ? 'Watch the barrel. Hold a direction and press Space to dive.'
      : 'Watch the barrel. Push past the ring to dive.'
  }

  private startMatch(): void {
    this.audio.unlock()
    this.slowmo = []
    this.stick.release()
    this.ui.hint('')
    this.sim = this.createSim()
    this.setScreen('play')
    this.sim.start()
  }

  private toMenu(): void {
    this.sim = this.createSim()
    this.slowmo = []
    this.setScreen('menu')
  }

  private finish(result: MatchResult): void {
    const best = this.data.best[result.difficulty] ?? 0
    const isBest = result.score > best
    if (isBest) {
      this.data.best[result.difficulty] = result.score
      this.persist()
      this.ui.setDifficulty(result.difficulty, result.score)
    }
    this.ui.results(result, isBest)
    this.setScreen('results')
  }

  private pause(): void {
    if (this.screen !== 'play') return
    this.stick.release()
    this.setScreen('pause')
  }

  private setScreen(screen: Screen): void {
    if (this.screen !== screen) this.audio.click()
    this.screen = screen
    this.ui.show(screen)
  }

  private selectDifficulty(id: DifficultyId): void {
    this.data.settings.difficulty = id
    this.ui.setDifficulty(id, this.data.best[id])
    this.audio.click()
    this.persist()
  }

  private applyMute(): void {
    this.audio.muted = this.data.settings.muted
    this.ui.setMuted(this.data.settings.muted)
  }

  private persist(): void { void this.store.save(this.data) }

  private onKey(e: KeyboardEvent): void {
    this.audio.unlock()
    if (e.repeat) return
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.screen === 'play') this.pause()
      else if (this.screen === 'pause') this.setScreen('play')
    } else if (e.code === 'KeyR' && this.screen !== 'menu') {
      this.startMatch()
    }
  }

  private step(dt: number): void {
    if (this.screen === 'pause') return
    const intent = this.input.poll(this.screen === 'play')
    this.sim.step(dt, this.screen === 'play' ? intent : IDLE_INTENT)
  }

  private frame(dt: number, alpha: number): void {
    const paused = this.screen === 'pause'
    let scale = 1
    if (this.slowmo.length && !paused) {
      const head = this.slowmo[0]
      scale = head[1]
      if ((head[0] -= dt) <= 0) this.slowmo.shift()
    }
    this.loop.timeScale = paused ? 0 : scale
    this.renderer.frame(paused ? 0 : dt, paused ? 0 : dt * scale, alpha)
  }
}
