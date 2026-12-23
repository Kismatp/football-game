import { Rng } from '../src/core/rng'
import { FIXED_STEP, type DifficultyId } from '../src/config/gameConfig'
import { DEFAULT_OPPONENTS, DEFAULT_PLAYER, DEFAULT_TEAM } from '../src/config/profiles'
import { AttackSim } from '../src/sim/attack'
import { MatchSim } from '../src/sim/match'
import { IDLE_ATTACK, IDLE_INTENT, type AttackIntent, type KeeperIntent } from '../src/sim/types'

export type Bot = (sim: MatchSim) => KeeperIntent

export const makeSim = (difficulty: DifficultyId, seed: number, shots?: number): MatchSim =>
  new MatchSim({ mode: 'keeper', opponents: DEFAULT_OPPONENTS, difficulty, seed, shots, player: DEFAULT_PLAYER, team: DEFAULT_TEAM })

export function play(sim: MatchSim, bot: Bot = () => IDLE_INTENT): MatchSim {
  sim.start()
  for (let i = 0; i < 120 * 400 && sim.phase !== 'finished'; i++) sim.step(FIXED_STEP, bot(sim))
  return sim
}

/** Reads the shot like a person: reacts late, then commits to one of eight directions. */
export const reactingBot = (reaction: number, lead = 0.6): Bot => (sim) => {
  if (sim.phase !== 'flight' || !sim.plan || sim.phaseTime < reaction) return IDLE_INTENT
  const { x, y } = sim.plan.arrival
  if (Math.abs(x) < 0.4 && y > 0.5 && y < 1.6) return IDLE_INTENT
  // Wait so that full stretch and the ball arrive together.
  if (sim.phaseTime < sim.plan.arrivalTime - lead) return IDLE_INTENT
  const dx = Math.abs(x) < 0.45 ? 0 : Math.sign(x)
  const dy = y > 1.55 ? 1 : y < 0.6 ? -1 : 0
  return { lean: { x: 0, y: 0 }, dive: dx || dy ? { x: dx, y: dy } : { x: 0, y: 1 } }
}

export type AttackBot = (sim: AttackSim) => AttackIntent

export const makeAttack = (mode: 'striker' | 'attack', difficulty: DifficultyId, seed: number, shots?: number): AttackSim =>
  new AttackSim({ mode, opponents: DEFAULT_OPPONENTS, difficulty, seed, shots, player: DEFAULT_PLAYER, team: DEFAULT_TEAM })

export function playAttack(sim: AttackSim, bot: AttackBot = () => IDLE_ATTACK): AttackSim {
  sim.start()
  for (let i = 0; i < 120 * 400 && sim.phase !== 'finished'; i++) sim.step(FIXED_STEP, bot(sim))
  return sim
}

/** Shoots once per chance, when `ready` says so. */
export const finisher = (aim: (sim: AttackSim) => { x: number; y: number }, power = 0.75, curve = 0): AttackBot => {
  let done = -1
  return (sim) => {
    const { chance, ball } = sim
    if (sim.phase !== 'play' || done === sim.records.length || sim.shotLive) return IDLE_ATTACK
    if (chance.kind === 'breakaway' && ball.pos.z < -15) return IDLE_ATTACK
    if (chance.kind === 'cutback' && sim.phaseTime < 0.8) return IDLE_ATTACK
    done = sim.records.length
    return { ...IDLE_ATTACK, shot: { target: aim(sim), power, curve } }
  }
}
/** Away from where the keeper stands, inside the post. */
export const corner = (sim: AttackSim) => {
  const side = sim.records.length % 2 ? 1 : -1
  return { x: side * 2.95, y: sim.records.length % 3 ? 0.4 : 1.9 }
}

/** Dribbles at goal, dodges lunges, passes when crowded, shoots inside the area. */
export const attacker = (skill: 'good' | 'blind', dodge = 0.22): AttackBot => {
  const rng = new Rng(11)
  const aim = () => ({ x: rng.sign() * rng.range(1.8, 3.4), y: rng.range(0.3, 1.9) })
  let done = -1
  return (sim) => {
    if (sim.phase !== 'play' || sim.shotLive) return IDLE_ATTACK
    const me = sim.active.pos
    const near = [...sim.defenders].sort((a, b) => Math.hypot(a.pos.x - me.x, a.pos.z - me.z) - Math.hypot(b.pos.x - me.x, b.pos.z - me.z))[0]
    const gap = Math.hypot(near.pos.x - me.x, near.pos.z - me.z)
    if (me.z > -15 && done !== sim.records.length && sim.owner === sim.active) {
      done = sim.records.length
      return { ...IDLE_ATTACK, shot: { target: skill === 'good' ? aim() : { x: 0, y: 1 }, power: 0.75, curve: 0 } }
    }
    const goalward = { x: -me.x * 0.05, z: 1 }
    if (skill === 'blind') return { ...IDLE_ATTACK, move: goalward }
    if (near.action === 'brace' && near.clock > dodge || near.action === 'lunge') {
      const away = Math.sign(me.x - near.pos.x || 1)
      return { ...IDLE_ATTACK, move: { x: away, z: 0.25 }, sprint: true }
    }
    if (gap < 3.6 && near.pos.z > me.z && sim.passTarget && near.action === 'move') return { ...IDLE_ATTACK, move: goalward, pass: true }
    return { ...IDLE_ATTACK, move: goalward, sprint: near.action === 'recover' }
  }
}
