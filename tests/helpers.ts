import { FIXED_STEP, type DifficultyId } from '../src/config/gameConfig'
import { DEFAULT_PLAYER, DEFAULT_TEAM } from '../src/config/profiles'
import { MatchSim } from '../src/sim/match'
import { IDLE_INTENT, type KeeperIntent } from '../src/sim/types'

export type Bot = (sim: MatchSim) => KeeperIntent

export const makeSim = (difficulty: DifficultyId, seed: number, shots?: number): MatchSim =>
  new MatchSim({ difficulty, seed, shots, player: DEFAULT_PLAYER, team: DEFAULT_TEAM })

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
