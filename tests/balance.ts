// Save rates for simulated reaction times, used by the balance.*.test.ts files (one per level so they run in parallel).
import type { DifficultyId } from '../src/config/gameConfig'
import { expect } from 'vitest'
import { makeSim, play, reactingBot, type Bot } from './helpers'

export function saveRate(difficulty: DifficultyId, bot: Bot | undefined, sessions = 12): Record<string, number> {
  const tally: Record<string, number> = { save: 0, catch: 0, goal: 0, woodwork: 0, wide: 0 }
  for (let seed = 1; seed <= sessions; seed++) {
    for (const r of play(makeSim(difficulty, seed * 7919), bot).records) tally[r.outcome]++
  }
  const faced = tally.save + tally.catch + tally.goal
  return { ...tally, rate: Math.round(((tally.save + tally.catch) / faced) * 100) }
}

export function checkLevel(id: DifficultyId): void {
  const idle = saveRate(id, undefined)
  const sharp = saveRate(id, reactingBot(0.3))
  const late = saveRate(id, reactingBot(0.3, 0.2))
  console.log(id, JSON.stringify({ idle, sharp, late }))
  expect(sharp.rate).toBeGreaterThan(idle.rate + 25)
  expect(late.rate).toBeLessThan(sharp.rate - 10)
  expect(idle.rate).toBeLessThan(45)
  // Only shots deliberately aimed at the frame may miss.
  expect(sharp.wide + idle.wide).toBeLessThan(12)
}
