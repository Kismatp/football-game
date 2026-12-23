import { DIFFICULTIES, MATCH, type Difficulty } from '../config/gameConfig'
import { EventBus } from '../core/events'
import { clone, type Vec3 } from '../core/math'
import { Rng } from '../core/rng'
import { Ball } from './ball'
import { Keeper, tuningFrom } from './keeper'
import { isSave, pointsFor, starsFor } from './scoring'
import { muzzle, planShot } from './shooter'
import {
  IDLE_INTENT,
  type KeeperIntent, type MatchResult, type MatchSetup, type OutcomeKind, type Phase, type ShotPlan, type ShotRecord,
  type SimEvents,
} from './types'

/**
 * One shot-stopping session. Knows nothing about screens, sound or storage: feed it intents,
 * call `step`, listen to `events`. Other match types can reuse Ball, Keeper and the shooter.
 */
export class MatchSim {
  readonly ball = new Ball()
  readonly keeper: Keeper
  readonly difficulty: Difficulty
  readonly shots: number
  phase: Phase = 'idle'
  plan: ShotPlan | null = null
  records: ShotRecord[] = []
  score = 0
  streak = 0

  private readonly rng: Rng
  private clock = 0
  private readyFor = 0
  private bestStreak = 0
  private touched = false
  private hitPost = false
  private clearClock = 0

  constructor(readonly setup: MatchSetup, readonly events = new EventBus<SimEvents>()) {
    this.difficulty = DIFFICULTIES[setup.difficulty]
    this.shots = setup.shots ?? MATCH.shots
    this.rng = new Rng(setup.seed)
    this.keeper = new Keeper(tuningFrom(setup.player.attributes), this.difficulty.assist)
  }

  /** Seconds since the current phase began. */
  get phaseTime(): number { return this.clock }

  /** Seconds until the cannon fires. Infinity unless a shot is being lined up. */
  get fireIn(): number { return this.phase === 'ready' ? this.readyFor - this.clock : Infinity }

  start(): void {
    this.events.emit('matchStart', { setup: this.setup, shots: this.shots })
    this.enter('intro')
  }

  step(dt: number, intent: KeeperIntent): void {
    if (this.phase === 'idle' || this.phase === 'finished') {
      this.keeper.step(dt, IDLE_INTENT, this.ball)
      this.ball.step(dt)
      return
    }
    this.clock += dt
    if (this.phase === 'flight' && intent.dive && this.keeper.dive(intent.dive, this.ball)) {
      this.events.emit('dive', { dir: intent.dive })
    }
    this.keeper.step(dt, intent, this.ball)
    this.ball.step(dt, this.ballEvents)
    this.keeper.carry(this.ball)

    switch (this.phase) {
      case 'intro':
        if (this.clock >= MATCH.intro) this.nextShot()
        break
      case 'ready':
        if (this.clock >= this.readyFor) this.fire()
        break
      case 'flight':
        this.resolveFlight(dt)
        break
      case 'outcome':
        if (this.clock >= MATCH.outcome) this.records.length >= this.shots ? this.finish() : this.nextShot()
        break
    }
  }

  private readonly ballEvents = {
    onBounce: (speed: number) => this.events.emit('bounce', { speed, at: this.at() }),
    onNet: (speed: number) => this.events.emit('net', { speed, at: this.at() }),
    onPost: (speed: number) => {
      this.hitPost = true
      this.events.emit('post', { speed, at: this.at() })
    },
  }
  private at(): Vec3 { return clone(this.ball.pos) }

  private enter(phase: Phase): void {
    this.phase = phase
    this.clock = 0
    this.events.emit('phase', { phase })
  }

  private nextShot(): void {
    const index = this.records.length
    const progress = this.shots > 1 ? index / (this.shots - 1) : 0
    this.ball.hide()
    this.keeper.reset()
    this.touched = this.hitPost = false
    this.clearClock = 0
    this.plan = planShot(this.difficulty, progress, this.rng)
    this.readyFor = this.rng.range(0.7, 1.4) + this.difficulty.aimHold
    this.enter('ready')
    this.events.emit('shotAimed', { index, plan: this.plan })
  }

  private fire(): void {
    const plan = this.plan!
    this.ball.launch(muzzle(), plan.velocity, plan.spin)
    this.enter('flight')
    this.events.emit('shotFired', { index: this.records.length, plan })
  }

  private resolveFlight(dt: number): void {
    const { ball } = this
    const touch = this.keeper.touch(ball)
    if (touch) {
      this.touched = true
      this.events.emit('touch', touch)
    }
    if (ball.inGoal) return this.settle('goal')
    if (ball.state === 'held') return this.settle('catch')

    // Heading away from goal, or past it: wait a beat so rebounds can still trickle in.
    const cleared = ball.pos.z > 0.4 || (ball.vel.z < 0.3 && ball.pos.z < -0.2)
    this.clearClock = cleared ? this.clearClock + dt : 0
    if (this.clearClock > 0.18 || this.clock > MATCH.shotTimeout) {
      this.settle(this.touched ? 'save' : this.hitPost ? 'woodwork' : 'wide')
    }
  }

  private settle(outcome: OutcomeKind): void {
    const plan = this.plan!
    if (isSave(outcome)) this.streak++
    else if (outcome === 'goal') this.streak = 0
    this.bestStreak = Math.max(this.bestStreak, this.streak)
    const points = pointsFor(outcome, plan.target, this.streak)
    this.score += points
    const record: ShotRecord = {
      index: this.records.length, type: plan.type, speed: plan.speed, target: plan.target, outcome, points,
    }
    this.records.push(record)
    this.enter('outcome')
    this.events.emit('outcome', { record, streak: this.streak, score: this.score })
  }

  result(): MatchResult {
    const saves = this.records.filter((r) => isSave(r.outcome)).length
    const goals = this.records.filter((r) => r.outcome === 'goal').length
    return {
      difficulty: this.setup.difficulty, playerId: this.setup.player.id, seed: this.setup.seed,
      shots: [...this.records], saves, goals, bestStreak: this.bestStreak, score: this.score,
      stars: starsFor(saves, saves + goals),
    }
  }

  private finish(): void {
    this.ball.hide()
    this.keeper.reset()
    this.enter('finished')
    this.events.emit('matchEnd', { result: this.result() })
  }
}
