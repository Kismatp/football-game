import { AudioSystem } from '../audio/audioSystem'
import { FIXED_STEP, type DifficultyId } from '../config/gameConfig'
import { DEFAULT_OPPONENTS, DEFAULT_PLAYER, DEFAULT_STRIKER, DEFAULT_TEAM } from '../config/profiles'
import { GameLoop } from '../core/loop'
import { AttackInput } from '../input/attackInput'
import { InputController } from '../input/inputController'
import { KeyboardInput } from '../input/keyboard'
import { SwipeInput } from '../input/swipe'
import { VirtualStick } from '../input/virtualStick'
import { GameRenderer } from '../render/gameRenderer'
import type { BestKey, SaveData, SaveStore } from '../services/saveStore'
import { AttackSim } from '../sim/attack'
import { MatchSim } from '../sim/match'
import { isSuccess } from '../sim/scoring'
import { IDLE_ATTACK, IDLE_INTENT, type MatchResult, type Mode } from '../sim/types'
import { hintFor } from '../ui/copy'
import { GameUi, type Screen } from '../ui/gameUi'

/** Wires the pieces together and owns the screen flow. Rules live in `sim`, pixels in `render`. */
export class Game {
  sim: MatchSim | AttackSim
  private screen: Screen = 'menu'
  private readonly renderer: GameRenderer
  private readonly ui: GameUi
  private readonly audio = new AudioSystem()
  private readonly stick: VirtualStick
  private readonly input: InputController
  private readonly attackInput: AttackInput
  private readonly loop: GameLoop
  /** Real-time queue of [seconds, timeScale] used for hit-stop and slow motion. */
  private slowmo: [number, number][] = []

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly store: SaveStore, private readonly data: SaveData) {
    this.renderer = new GameRenderer(canvas)
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    this.renderer.reducedMotion = calm.matches
    calm.addEventListener('change', () => { this.renderer.reducedMotion = calm.matches })

    this.ui = new GameUi(uiRoot, {
      start: () => this.startMatch(),
      restart: () => this.startMatch(),
      resume: () => this.setScreen('play'),
      pause: () => this.pause(),
      menu: () => this.toMenu(),
      selectDifficulty: (id) => this.selectDifficulty(id),
      selectMode: (mode) => this.selectMode(mode),
      toggleMute: () => {
        this.data.settings.muted = !this.data.settings.muted
        this.applyMute()
        this.persist()
      },
    })
    this.stick = new VirtualStick(this.ui.stickZone, this.ui.stick)
    const keys = new KeyboardInput(() => this.screen === 'play')
    const swipe = new SwipeInput(this.ui.swipeZone, (x, y) => this.renderer.goalPoint(x, y))
    this.input = new InputController([this.stick, keys])
    this.attackInput = new AttackInput(this.stick, swipe, keys)

    this.sim = this.createSim()
    this.showChoice()
    this.applyMute()
    this.setScreen('menu')

    this.loop = new GameLoop(FIXED_STEP, (dt) => this.step(dt), (dt, alpha) => this.frame(dt, alpha))
    window.addEventListener('resize', () => this.renderer.resize())
    window.addEventListener('pointerdown', () => this.audio.unlock(), true)
    window.addEventListener('keydown', (e) => this.onKey(e))
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause() })
    this.loop.start()
  }

  private get bestKey(): BestKey { return `${this.data.settings.mode}:${this.data.settings.difficulty}` }
  private showChoice(): void {
    const { mode, difficulty } = this.data.settings
    this.ui.setChoice(mode, difficulty, this.data.best[this.bestKey])
  }

  private createSim(): MatchSim | AttackSim {
    const { mode, difficulty } = this.data.settings
    const setup = {
      mode, difficulty, team: DEFAULT_TEAM, opponents: DEFAULT_OPPONENTS,
      player: mode === 'keeper' ? DEFAULT_PLAYER : DEFAULT_STRIKER,
      seed: (Math.random() * 2 ** 32) >>> 0,
    }
    const sim = mode === 'keeper' ? new MatchSim(setup) : new AttackSim(setup)
    const { events } = sim
    this.audio.bind(events)
    events.on('matchStart', ({ shots }) => this.ui.startMatch(shots))
    events.on('outcome', ({ record, streak, score }) => {
      this.ui.outcome(record, sim.records.filter((r) => isSuccess(r.outcome)).length, streak, score)
      this.ui.setClock(null)
      this.ui.hint('')
    })
    events.on('matchEnd', ({ result }) => this.finish(result))

    if (sim instanceof MatchSim) {
      events.on('shotAimed', ({ index }) => {
        this.input.disarm()
        this.ui.markShot(index)
        if (index === 0) this.ui.hint(hintFor('keeper'))
      })
      events.on('dive', () => {
        this.input.disarm()
        this.ui.hint('')
      })
      events.on('touch', ({ part, quality }) => {
        if (part === 'hands' && quality !== 'fingertip') this.slowmo = [[0.06, 0.04], [0.4, 0.4]]
      })
    } else {
      const explained = new Set<string>()
      events.on('chance', ({ index, kind, label }) => {
        this.attackInput.reset()
        this.ui.markShot(index)
        this.ui.chance(label, explained.has(kind) ? '' : hintFor(kind))
        explained.add(kind)
      })
      events.on('kick', ({ kind }) => { if (kind === 'shot') this.ui.hint('') })
      events.on('beat', ({ points }) => this.ui.toast(`Beaten +${points}`))
      events.on('outcome', ({ record }) => { if (record.outcome === 'scored') this.slowmo = [[0.06, 0.05], [0.55, 0.38]] })
    }
    this.renderer.bind(sim)
    return sim
  }

  private startMatch(): void {
    this.audio.unlock()
    this.slowmo = []
    this.stick.release()
    this.attackInput.reset()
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
    const best = this.data.best[this.bestKey] ?? 0
    const isBest = result.score > best
    if (isBest) {
      this.data.best[this.bestKey] = result.score
      this.persist()
      this.showChoice()
    }
    this.ui.results(result, isBest)
    this.setScreen('results')
  }

  private pause(): void {
    if (this.screen !== 'play') return
    this.stick.release()
    this.attackInput.reset()
    this.setScreen('pause')
  }

  private setScreen(screen: Screen): void {
    if (this.screen !== screen) this.audio.click()
    this.screen = screen
    this.ui.show(screen)
  }

  private selectDifficulty(id: DifficultyId): void {
    this.data.settings.difficulty = id
    this.showChoice()
    this.audio.click()
    this.persist()
  }

  private selectMode(mode: Mode): void {
    if (this.data.settings.mode === mode) return
    this.data.settings.mode = mode
    this.showChoice()
    this.audio.click()
    this.persist()
    // The menu shows the mode's own scene behind it.
    this.sim = this.createSim()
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
    const playing = this.screen === 'play'
    if (this.sim instanceof MatchSim) this.sim.step(dt, playing ? this.input.poll(true) : IDLE_INTENT)
    else this.sim.step(dt, playing ? this.attackInput.poll(true) : IDLE_ATTACK)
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
    let aim = null
    if (this.sim instanceof AttackSim && this.screen === 'play') {
      this.attackInput.update(dt, this.sim.mode === 'attack', this.sim.chance.kind === 'freekick')
      aim = this.attackInput.aim
      if (aim) this.ui.hint('')
      const mate = this.sim.phase === 'play' ? this.sim.passTarget : null
      this.ui.pointTo(mate && this.renderer.screenPoint(mate.pos))
      this.ui.setClock(this.sim.phase === 'play' && !this.sim.shotLive ? this.sim.timeLeft : null)
    }
    this.renderer.frame(paused ? 0 : dt, paused ? 0 : dt * scale, alpha, aim)
  }
}
