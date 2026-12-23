import { ATTACK_LEVELS, CHANCE, OUTFIELD, PASS, SHOT, type AttackLevel } from '../config/attackConfig'
import { BALL, FIELD, SCORING } from '../config/gameConfig'
import { EventBus } from '../core/events'
import { clamp, clone, lerp, v3, type Vec2 } from '../core/math'
import { Rng } from '../core/rng'
import { Ball } from './ball'
import { buildChance, chanceKind, type Chance } from './chances'
import { blockWithBody, Keeper, OUTFIELD_PARTS, tuningFrom } from './keeper'
import { KeeperBrain } from './keeperBrain'
import { Outfielder, type Flat } from './outfielder'
import { isSuccess, pointsForGoal, summarise } from './scoring'
import { solveShot } from './shooter'
import {
  IDLE_ATTACK, IDLE_INTENT,
  type AttackIntent, type MatchResult, type MatchSetup, type OutcomeKind, type Phase, type Session, type ShotRecord,
  type ShotRequest, type SimEvents,
} from './types'

const flatDist = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z)
const GOAL: Flat = { x: 0, z: 0 }
const STILL: Flat = { x: 0, z: 0 }
const LUNGE = { time: 0.36, speed: 6.8, reach: 0.36, lead: 0.05 }

/** Unit vector from a to b, or towards goal if they coincide. */
function towards(a: Flat, b: Flat): Flat {
  const d = flatDist(a, b)
  return d > 0.001 ? { x: (b.x - a.x) / d, z: (b.z - a.z) / d } : { x: 0, z: 1 }
}
/** Velocity that heads for a point and eases off on arrival. */
function arrive(from: Flat, to: Flat, speed: number): Flat {
  const d = flatDist(from, to)
  const u = towards(from, to)
  const s = Math.min(speed, d * 4)
  return { x: u.x * s, z: u.z * s }
}

/**
 * A run of attacking chances. `striker` is finishing only: the player shoots and everything else is
 * automatic. `attack` adds dribbling, passing and defenders. Same rules engine for both.
 */
export class AttackSim implements Session {
  readonly mode: 'striker' | 'attack'
  readonly ball = new Ball()
  readonly keeper: Keeper
  readonly level: AttackLevel
  readonly shots: number
  phase: Phase = 'idle'
  records: ShotRecord[] = []
  score = 0
  streak = 0

  chance!: Chance
  /** The attacker the player controls. */
  active!: Outfielder
  /** Whoever is dribbling. null while the ball is loose, passed or shot. */
  owner: Outfielder | null = null
  attackers: Outfielder[] = []
  defenders: Outfielder[] = []
  wall: Outfielder[] = []
  /** Where a pass would go right now. */
  passTarget: Outfielder | null = null
  /** True from the moment a shot leaves the boot. */
  shotLive = false

  private readonly rng: Rng
  private readonly brain: KeeperBrain
  private clock = 0
  private bestStreak = 0
  private request: ShotRequest | null = null
  private strike: { by: Outfielder; pass: Outfielder | null; shot: ShotRequest | null } | null = null
  private receiver: Outfielder | null = null
  private lastKicker: Outfielder | null = null
  private kickClock = 9
  private struck: { target: Vec2; speed: number } | null = null
  private keeperTouched = false
  private blocked = false
  private hitPost = false
  private deadClock = 0
  private extras = 0

  constructor(readonly setup: MatchSetup, readonly events = new EventBus<SimEvents>()) {
    this.mode = setup.mode === 'attack' ? 'attack' : 'striker'
    this.level = ATTACK_LEVELS[setup.difficulty]
    this.shots = setup.shots ?? CHANCE.counts[this.mode]
    this.rng = new Rng(setup.seed)
    this.keeper = new Keeper(tuningFrom(this.level.keeper.attributes), 0.3)
    this.brain = new KeeperBrain(this.level.keeper, this.rng)
    this.place(buildChance('penalty', this.level, 0, new Rng(1)))
  }

  get phaseTime(): number { return this.clock }
  /** 1 at the start of a chance, 0 when time is up. */
  get timeLeft(): number { return this.phase === 'play' ? clamp(1 - this.clock / this.chance.limit, 0, 1) : 1 }
  get outfield(): Outfielder[] { return [...this.attackers, ...this.defenders, ...this.wall] }
  /** The player may steer: open play, with the ball or waiting for it. */
  get canMove(): boolean { return this.mode === 'attack' && this.phase === 'play' && !this.shotLive }

  start(): void {
    this.events.emit('matchStart', { setup: this.setup, shots: this.shots })
    this.enter('intro')
  }

  result(): MatchResult { return summarise(this.setup, this.records, this.score, this.bestStreak) }

  step(dt: number, intent: AttackIntent): void {
    this.clock += dt
    this.kickClock += dt
    const live = this.phase === 'play'
    // A shot asked for early is remembered, which is what makes first-time finishes possible.
    if (intent.shot && (live || this.phase === 'ready') && !this.shotLive) this.request = intent.shot

    this.moveAttackers(dt, live ? intent : IDLE_ATTACK)
    this.moveDefenders(dt)
    this.separate()
    this.moveBall(dt)
    const danger = live && !this.shotLive && this.isThrough()
    const plan = this.phase === 'idle' || this.phase === 'finished' ? IDLE_INTENT : this.brain.think(dt, this.keeper, this.ball, danger)
    if (plan.dive && this.phase === 'play' && this.keeper.dive(plan.dive, this.ball, this.chance.kind === 'penalty')) {
      this.events.emit('dive', { dir: plan.dive })
    }
    this.keeper.step(dt, plan, this.ball)
    this.keeper.carry(this.ball)

    switch (this.phase) {
      case 'intro':
        if (this.clock >= CHANCE.intro) this.nextChance()
        break
      case 'ready':
        if (this.clock >= CHANCE.set) this.enter('play')
        break
      case 'play':
        this.play(dt, intent)
        break
      case 'outcome': {
        const scored = this.records[this.records.length - 1].outcome === 'scored'
        if (this.clock >= (scored ? CHANCE.outcome.scored : CHANCE.outcome.other)) {
          if (this.records.length >= this.shots) this.finish()
          else this.nextChance()
        }
        break
      }
    }
  }

  // ---- setting up -------------------------------------------------------------------------------

  private enter(phase: Phase): void {
    this.phase = phase
    this.clock = 0
    this.events.emit('phase', { phase })
  }

  private nextChance(): void {
    const index = this.records.length
    const progress = this.shots > 1 ? index / (this.shots - 1) : 0
    this.place(buildChance(chanceKind(this.mode, index), this.level, progress, this.rng))
    this.enter('ready')
    this.events.emit('chance', { index, kind: this.chance.kind, label: this.chance.label })
  }

  private place(chance: Chance): void {
    this.chance = chance
    const squad = (side: 'attack' | 'defence', from: number) => (p: Flat, i: number) => new Outfielder(side, from + i, p.x, p.z)
    this.active = new Outfielder('attack', 0, chance.active.x, chance.active.z)
    this.attackers = [this.active, ...chance.mates.map(squad('attack', 1))]
    this.defenders = chance.defenders.map(squad('defence', 0))
    this.wall = chance.wall.map(squad('defence', 0))
    this.wall.forEach((w) => w.do('wall'))
    this.owner = chance.owner === 'active' ? this.active : chance.owner === 'mate' ? this.attackers[1] : null
    this.receiver = this.lastKicker = this.passTarget = null
    this.request = this.strike = this.struck = null
    this.shotLive = this.keeperTouched = this.blocked = this.hitPost = false
    this.deadClock = this.extras = 0
    this.kickClock = 9
    this.keeper.reset()
    this.brain.reset()
    this.ball.launch(v3(chance.ball.x, BALL.radius, chance.ball.z), v3(), v3())
  }

  // ---- attackers --------------------------------------------------------------------------------

  private moveAttackers(dt: number, intent: AttackIntent): void {
    const { pace } = this.setup.player.outfield
    const quick = lerp(0.9, 1.1, pace / 100)
    for (const a of this.attackers) {
      if (a.action === 'kick' && a.clock > 0.42) a.do('move')
      if (this.phase !== 'play') {
        a.step(dt, STILL, 12, this.phase === 'outcome' ? undefined : GOAL)
        continue
      }
      let want: Flat = STILL
      let turn: number = OUTFIELD.turnRate.run
      let face: Flat | undefined
      if (a.action === 'kick') {
        // Keep the stride through the strike rather than stopping dead.
        want = { x: a.vel.x * 0.96, z: a.vel.z * 0.96 }
        face = a === this.strike?.by && this.strike.pass ? this.strike.pass.pos : GOAL
      } else if (this.receiver === a) {
        want = this.meetBall(a)
      } else if (a === this.active) {
        [want, turn, face] = this.controlActive(intent, quick)
      } else {
        want = this.supportRun(a)
        if (Math.hypot(want.x, want.z) < 0.6) face = this.ball.pos
      }
      a.step(dt, want, turn, face, a === this.active ? OUTFIELD.cutAccel : OUTFIELD.accel)
    }
  }

  private controlActive(intent: AttackIntent, quick: number): [Flat, number, Flat | undefined] {
    const a = this.active
    const { kind, setPiece } = this.chance
    if (setPiece) {
      if (this.shotLive || !this.request) return [STILL, 12, GOAL]
      const u = towards(this.ball.pos, GOAL)
      return [arrive(a.pos, { x: this.ball.pos.x - u.x * 0.3 - u.z * 0.12, z: this.ball.pos.z - u.z * 0.3 }, 5.6), 12, this.ball.pos]
    }
    if (this.shotLive) return [STILL, 8, this.ball.pos]
    if (this.mode === 'attack') {
      const m = Math.hypot(intent.move.x, intent.move.z)
      if (m < 0.12) return [STILL, 12, GOAL]
      const { dribbling } = this.setup.player.outfield
      const speed = (intent.sprint ? OUTFIELD.sprint : OUTFIELD.run * Math.min(1, m)) * quick
      const turn = (intent.sprint ? OUTFIELD.turnRate.sprint : OUTFIELD.turnRate.run) * lerp(0.8, 1.2, dribbling / 100)
      return [{ x: (intent.move.x / m) * speed, z: (intent.move.z / m) * speed }, turn, undefined]
    }
    if (kind === 'breakaway') return [arrive(a.pos, { x: a.pos.x * 0.6, z: -6.5 }, OUTFIELD.run * quick), 8, undefined]
    // Cut-back: arrive on the edge of the area as the ball does.
    if (this.owner === a) return [STILL, 12, GOAL]
    return [arrive(a.pos, { x: a.pos.x * 0.7, z: -16.5 }, 4), 12, undefined]
  }

  /** Team-mates stay ahead of the ball, in their own channel. */
  private supportRun(a: Outfielder): Flat {
    if (this.shotLive || this.chance.kind === 'cutback') return STILL
    const lane = this.attackers.length > 2 ? (a.squad === 1 ? -7.5 : 7.5) : Math.sign(a.pos.x - this.ball.pos.x || 1) * 6.5
    const x = this.attackers.length > 2 ? lane : clamp(this.ball.pos.x + lane, -14, 14)
    return arrive(a.pos, { x, z: clamp(this.ball.pos.z + 3.2, -40, -8.5) }, 6.2)
  }

  /** Run to the earliest point where this player can reach the moving ball. */
  private meetBall(a: Outfielder): Flat {
    const { pos, vel } = this.ball
    for (let t = 0.05; t < 2.6; t += 0.08) {
      const slow = Math.max(0.3, 1 - 0.06 * t)
      const p = { x: pos.x + vel.x * t * slow, z: pos.z + vel.z * t * slow }
      if (flatDist(a.pos, p) <= 6.6 * t + 0.4) return arrive(a.pos, p, 6.9)
    }
    return arrive(a.pos, pos, 6.9)
  }

  // ---- defenders --------------------------------------------------------------------------------

  private moveDefenders(dt: number): void {
    const cfg = this.level.defender
    const { ball } = this
    for (const w of this.wall) w.step(dt, STILL, 6, ball.pos)
    const live = this.phase === 'play' && !this.shotLive
    const presser = [...this.defenders].sort((a, b) => flatDist(a.pos, ball.pos) - flatDist(b.pos, ball.pos))[0]
    for (const d of this.defenders) {
      let want: Flat = STILL
      switch (d.action) {
        case 'brace':
          // Backs off while he winds up, so there is room to react.
          if (this.owner) {
            const u = towards(this.owner.pos, GOAL)
            want = { x: u.x * 4, z: u.z * 4 }
          }
          if (d.clock >= cfg.telegraph) {
            // Commits to where the ball is about to be. Cut away now and he is out of the game.
            const v = this.owner?.vel ?? ball.vel
            const u = towards(d.pos, { x: ball.pos.x + v.x * LUNGE.lead, z: ball.pos.z + v.z * LUNGE.lead })
            d.vel.x = u.x * LUNGE.speed
            d.vel.z = u.z * LUNGE.speed
            d.heading = Math.atan2(u.x, u.z)
            d.do('lunge')
            this.events.emit('lunge', { at: clone(d.pos) })
          }
          break
        case 'lunge':
          want = { x: d.vel.x, z: d.vel.z }
          if (d.clock >= LUNGE.time) d.do('recover')
          break
        case 'recover':
          if (d.clock >= cfg.recover) {
            d.do('move')
            d.cooldown = cfg.cooldown
          }
          break
        default:
          if (live) want = this.defend(d, d === presser, cfg)
      }
      d.step(dt, want, 10, d.action === 'lunge' ? undefined : ball.pos)
    }
  }

  private defend(d: Outfielder, pressing: boolean, cfg: AttackLevel['defender']): Flat {
    const { ball, owner } = this
    if (!owner) {
      // A pass is on: the nearest man goes for it, the rest hold.
      return pressing && this.kickClock > 0.22 ? arrive(d.pos, ball.pos, cfg.speed) : STILL
    }
    if (!pressing) {
      // Screen the most dangerous free attacker, shading towards the ball.
      const free = this.attackers.filter((a) => a !== owner).sort((a, b) => b.pos.z - a.pos.z)[0] ?? owner
      const u = towards(free.pos, GOAL)
      const v = towards(free.pos, ball.pos)
      return arrive(d.pos, { x: free.pos.x + u.x * 1.6 + v.x * 1.8, z: free.pos.z + u.z * 1.6 + v.z * 1.2 }, cfg.speed)
    }
    const gap = flatDist(d.pos, owner.pos)
    const goalSide = d.pos.z > ball.pos.z - 0.2
    // A runner covers ground during the wind-up, so he times it from further out.
    const u = towards(owner.pos, GOAL)
    const toMe = towards(owner.pos, d.pos)
    const closing = Math.max(0, owner.vel.x * toMe.x + owner.vel.z * toMe.z)
    if (gap < cfg.lungeRange + closing * cfg.telegraph && d.cooldown === 0 && owner === this.active) {
      d.do('brace')
      return STILL
    }
    // Jockey: stay goal side, close the space, slow down on approach.
    const hold = goalSide ? clamp(gap * 0.45, 1.3, 7) : 0.4
    return arrive(d.pos, { x: owner.pos.x + u.x * hold, z: owner.pos.z + u.z * hold }, goalSide && gap < 4 ? cfg.speed * 0.8 : cfg.speed)
  }

  /** Nobody between the ball and the goal. */
  private isThrough(): boolean {
    const b = this.ball.pos
    if (this.chance.setPiece || this.chance.kind === 'cutback') return false
    return !this.defenders.some((d) => d.action === 'move' && d.pos.z > b.z + 0.5 && Math.abs(d.pos.x - b.x * 0.7) < 3.5)
  }

  private separate(): void {
    const all = this.outfield
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i]
        const b = all[j]
        const d = flatDist(a.pos, b.pos)
        const min = OUTFIELD.bodyRadius * 2
        if (d >= min || d === 0 || this.wall.includes(a)) continue
        const u = towards(a.pos, b.pos)
        const push = (min - d) / 2
        a.pos.x -= u.x * push; a.pos.z -= u.z * push
        b.pos.x += u.x * push; b.pos.z += u.z * push
      }
    }
  }

  // ---- the ball ---------------------------------------------------------------------------------

  private moveBall(dt: number): void {
    const { ball, owner } = this
    if (owner && ball.state === 'live') {
      const f = owner.forward
      const fast = clamp((owner.speed - OUTFIELD.run) / (OUTFIELD.sprint - OUTFIELD.run), 0, 1)
      const reach = lerp(OUTFIELD.touch.run, OUTFIELD.touch.sprint, fast)
      // Touches: the ball rolls out ahead and is caught up with, rather than glued to the boot.
      const roll = reach + Math.sin(this.clock * 9) * 0.12 * clamp(owner.speed / 4, 0, 1)
      this.drag({ x: owner.pos.x + f.x * roll, z: owner.pos.z + f.z * roll }, dt)
      return
    }
    ball.step(dt, this.ballEvents)
  }

  /** Pull the ball towards a point along the ground. It lags behind sharp turns, as it should. */
  private drag(to: Flat, dt: number): void {
    const { pos, prev, vel, spin } = this.ball
    prev.x = pos.x; prev.y = pos.y; prev.z = pos.z
    const k = 1 - Math.exp(-15 * dt)
    const nx = lerp(pos.x, to.x, k)
    const nz = lerp(pos.z, to.z, k)
    vel.x = (nx - pos.x) / dt
    vel.y = 0
    vel.z = (nz - pos.z) / dt
    pos.x = nx
    pos.y = lerp(pos.y, BALL.radius, k)
    pos.z = nz
    spin.x = vel.z / BALL.radius
    spin.y = 0
    spin.z = -vel.x / BALL.radius
  }

  private readonly ballEvents = {
    onBounce: (speed: number) => this.events.emit('bounce', { speed, at: clone(this.ball.pos) }),
    onNet: (speed: number) => this.events.emit('net', { speed, at: clone(this.ball.pos) }),
    onPost: (speed: number) => {
      this.hitPost = true
      this.events.emit('post', { speed, at: clone(this.ball.pos) })
    },
  }

  private give(to: Outfielder): void {
    this.owner = this.active = to
    this.receiver = null
    this.events.emit('receive', { at: clone(this.ball.pos) })
  }

  // ---- a live chance ----------------------------------------------------------------------------

  private play(dt: number, intent: AttackIntent): void {
    this.passTarget = this.choosePass(intent)
    if (!this.shotLive) this.act(intent)
    if (this.phase !== 'play') return

    if (this.strike && this.strike.by.action === 'kick' && this.strike.by.clock >= OUTFIELD.kickWindup) this.connect()
    if (this.shotLive) this.watchShot(dt)
    else this.contest()
    if (this.phase === 'play' && !this.shotLive && this.clock > this.chance.limit) this.settle('timeout')
  }

  private act(intent: AttackIntent): void {
    const { active: a, ball } = this
    if (this.strike) return
    // The cut-back delivers itself.
    if (this.chance.kind === 'cutback' && this.owner && this.owner !== a && this.clock > 0.5) return this.swing(this.owner, a, null)

    const near = flatDist(a.pos, ball.pos)
    if (this.request && a.action !== 'kick') {
      const ready = this.owner === a
        || (this.chance.setPiece && near < 0.62)
        // First time: hit it as it arrives.
        || (this.receiver === a && near < 1.05)
      if (ready) return this.swing(a, null, this.request)
    }
    if (intent.pass && this.owner === a && this.passTarget) this.swing(a, this.passTarget, null)
  }

  private swing(by: Outfielder, pass: Outfielder | null, shot: ShotRequest | null): void {
    this.strike = { by, pass, shot }
    // A shot asked for while a pass is on its way still stands: that is the first-time finish.
    if (shot) this.request = null
    by.do('kick')
  }

  private choosePass(intent: AttackIntent): Outfielder | null {
    if (this.mode !== 'attack' || this.owner !== this.active) return null
    const a = this.active
    const m = Math.hypot(intent.move.x, intent.move.z)
    let best: Outfielder | null = null
    let top = -Infinity
    for (const mate of this.attackers) {
      if (mate === a) continue
      const u = towards(a.pos, mate.pos)
      const aim = m > 0.3 ? (u.x * intent.move.x + u.z * intent.move.z) / m : 0
      const space = Math.min(...this.defenders.map((d) => flatDist(d.pos, mate.pos)), 8)
      const s = aim * 6 + space * 0.5
      if (s > top) { top = s; best = mate }
    }
    return best
  }

  private connect(): void {
    const { by, pass, shot } = this.strike!
    this.strike = null
    this.owner = null
    this.lastKicker = by
    this.kickClock = 0
    this.receiver = null
    if (pass) this.hitPass(by, pass)
    else if (shot) this.hitShot(by, shot)
  }

  private hitPass(by: Outfielder, to: Outfielder): void {
    const { ball, rng } = this
    const skill = this.setup.player.outfield.passing / 100
    const slow = BALL.rollFriction + 1.6
    let speed = 10
    let aim: Flat = to.pos
    // Two passes settle the lead: distance sets the pace, pace sets how far ahead to play it.
    for (let i = 0; i < 3; i++) {
      const d = flatDist(ball.pos, aim)
      speed = Math.min(PASS.max, Math.sqrt(PASS.arrive ** 2 + 2 * slow * d))
      const t = d / ((speed + PASS.arrive) / 2)
      aim = { x: to.pos.x + to.vel.x * t * 0.85, z: Math.min(-4.5, to.pos.z + to.vel.z * t * 0.85) }
    }
    const miss = PASS.scatter * (1.3 - skill)
    const u = towards(ball.pos, { x: aim.x + rng.range(-miss, miss), z: aim.z + rng.range(-miss, miss) })
    ball.launch(clone(ball.pos), v3(u.x * speed, 0, u.z * speed), v3())
    this.receiver = to
    this.active = to
    if (by !== to && this.mode === 'attack') this.extras += SCORING.passBonus
    this.events.emit('kick', { kind: 'pass', power: speed / PASS.max })
  }

  private hitShot(by: Outfielder, shot: ShotRequest): void {
    const { ball, rng } = this
    const { shooting } = this.setup.player.outfield
    const from = v3(ball.pos.x, Math.max(BALL.radius, ball.pos.y), Math.min(ball.pos.z, -1.8))
    const power = clamp(shot.power, 0, 1)

    const closest = Math.min(9, ...this.defenders.map((d) => flatDist(d.pos, by.pos)))
    const over = Math.max(0, (power - 0.82) / 0.18) ** 2
    const loose = SHOT.scatter.base * (1.5 - shooting / 100)
      + SHOT.scatter.overhit * over * (1.3 - shooting / 100)
      + SHOT.scatter.pressure * clamp(1 - closest / 1.7, 0, 1)
      + SHOT.scatter.running * (by.speed / OUTFIELD.sprint)
    const wobble = () => (rng.next() + rng.next() + rng.next() - 1.5) * 1.6 * loose
    const aim = this.assist(shot.target)
    const target = { x: aim.x + wobble(), y: Math.max(0.16, aim.y + wobble() + over * 0.25) }

    // Too soft to reach the goal is never fun, so distance sets a floor.
    const range = Math.hypot(from.x - target.x, from.z)
    const speed = Math.max(lerp(...SHOT.speed, power) * lerp(0.94, 1.04, shooting / 100), Math.sqrt(9.81 * range * 1.45))
    const spin = v3(rng.range(-5, 1), -clamp(shot.curve, -1, 1) * SHOT.spin, 0)
    const { velocity } = solveShot(target, speed, spin, from, this.keeper.position.z)
    ball.launch(from, velocity, spin)
    this.shotLive = true
    this.struck = { target, speed }
    this.wall.forEach((w) => { w.jumping = true; w.do('wall') })
    this.brain.onShot(from, velocity, spin, this.keeper, this.chance.kind)
    this.events.emit('kick', { kind: 'shot', power })
  }

  /** Easier levels pull a near miss back inside the frame. */
  private assist(t: Vec2): Vec2 {
    const room = this.level.aimAssist
    const maxX = FIELD.goalWidth / 2 - 0.3
    const maxY = FIELD.goalHeight - 0.28
    const pull = (v: number, max: number) => (v > max && v < max + 0.3 + room ? max : v)
    return room ? { x: Math.sign(t.x) * pull(Math.abs(t.x), maxX), y: pull(t.y, maxY) } : t
  }

  /** Nobody has shot yet: who gets the ball? */
  private contest(): void {
    const { ball, owner } = this
    const b = ball.pos
    for (const d of this.defenders) {
      if (d.action === 'lunge' && b.y < 0.6) {
        if (Math.min(flatDist(d.pose.footR, b), flatDist(d.pos, b)) < LUNGE.reach) return this.lose(d, 'tackled')
      } else if (d.action === 'move') {
        if (owner && flatDist(d.pos, b) < 0.42) return this.lose(d, 'tackled')
        if (!owner && this.kickClock > 0.2 && flatDist(d.pos, b) < 0.62) return this.lose(d, 'intercepted')
      }
      if (this.mode === 'attack' && owner === this.active && !d.beaten && b.z > d.pos.z + 0.7 && flatDist(d.pos, b) < 4) {
        d.beaten = true
        this.extras += SCORING.beatBonus
        this.events.emit('beat', { points: SCORING.beatBonus })
      }
    }
    // Keepers win anything rolled within reach of their hands.
    const k = this.keeper
    if (k.state === 'ready' && flatDist(k.pose.hip, b) < 1.05 && b.y < 1.5) {
      ball.state = 'held'
      this.owner = null
      return this.settle('saved')
    }
    if (owner) return
    for (const a of this.attackers) {
      if (a === this.lastKicker && this.kickClock < 0.6) continue
      if (this.strike?.by === a) continue
      if (flatDist(a.pos, b) < OUTFIELD.receiveRadius && b.y < 1) return this.give(a)
    }
  }

  private lose(by: Outfielder, how: 'tackled' | 'intercepted'): void {
    const away = towards(GOAL, by.pos)
    this.ball.launch(clone(this.ball.pos), v3(away.x * 9 + this.rng.range(-3, 3), 1.5, away.z * 9), v3())
    this.owner = null
    this.settle(how)
  }

  private watchShot(dt: number): void {
    const { ball, keeper } = this
    if (keeper.touch(ball)) {
      this.keeperTouched = true
      this.events.emit('touch', {
        part: 'hands', quality: ball.state === 'held' ? 'catch' : 'parry', at: clone(ball.pos), speed: this.struck?.speed ?? 0,
      })
    }
    if (ball.state === 'live' && !ball.inGoal && this.kickClock > 0.04) {
      for (const p of [...this.wall, ...this.defenders]) {
        if (Math.abs(p.pos.z - ball.pos.z) > 1.5) continue
        if (!blockWithBody(ball, p.pose, OUTFIELD_PARTS)) continue
        this.blocked = true
        this.events.emit('touch', { part: 'body', quality: 'block', at: clone(ball.pos), speed: this.struck?.speed ?? 0 })
      }
    }
    if (ball.inGoal) return this.settle('scored')
    if (ball.state === 'held') return this.settle('saved')
    const gone = ball.pos.z > 0.4 || ball.vel.z < 0.4 || Math.hypot(ball.vel.x, ball.vel.z) < 1.5
    this.deadClock = gone ? this.deadClock + dt : 0
    if (this.deadClock > 0.22 || this.kickClock > 3.5) {
      this.settle(this.keeperTouched ? 'saved' : this.blocked ? 'blocked' : this.hitPost ? 'post' : 'off')
    }
  }

  private settle(outcome: OutcomeKind): void {
    const won = isSuccess(outcome)
    this.streak = won ? this.streak + 1 : 0
    this.bestStreak = Math.max(this.bestStreak, this.streak)
    const target = this.struck?.target ?? null
    const points = won ? pointsForGoal(target ?? { x: 0, y: 1 }, this.extras, this.streak) : 0
    this.score += points
    const record: ShotRecord = {
      index: this.records.length, type: this.chance.kind, speed: this.struck?.speed ?? 0, target, outcome, points,
    }
    this.records.push(record)
    this.request = this.strike = null
    this.receiver = this.passTarget = null
    if (won) this.attackers.forEach((a) => a.do('cheer'))
    else this.active.do('dejected')
    this.enter('outcome')
    this.events.emit('outcome', { record, streak: this.streak, score: this.score })
  }

  private finish(): void {
    this.place(buildChance('penalty', this.level, 0, new Rng(1)))
    this.enter('finished')
    this.events.emit('matchEnd', { result: this.result() })
  }

}
