import type { DifficultyId } from '../src/config/gameConfig'
import { makeAttack, playAttack, type AttackBot } from './helpers'

/** Goal rate as a percentage, plus how chances ended. */
export function goalRate(mode: 'striker' | 'attack', id: DifficultyId, bot: () => AttackBot, sessions = 10) {
  const tally: Record<string, number> = {}
  const kinds: Record<string, [number, number]> = {}
  let total = 0
  for (let seed = 1; seed <= sessions; seed++) {
    for (const r of playAttack(makeAttack(mode, id, seed * 7919), bot()).records) {
      tally[r.outcome] = (tally[r.outcome] ?? 0) + 1
      const k = (kinds[r.type] ??= [0, 0])
      k[1]++
      if (r.outcome === 'scored') k[0]++
      total++
    }
  }
  return { rate: Math.round(((tally.scored ?? 0) / total) * 100), tally, kinds }
}
