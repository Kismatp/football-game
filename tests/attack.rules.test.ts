import { expect, test } from 'vitest'
import { FIXED_STEP } from '../src/config/gameConfig'
import { IDLE_ATTACK, type AttackIntent } from '../src/sim/types'
import { attacker, corner, finisher, makeAttack, playAttack } from './helpers'

/** Runs until `until` is true, feeding `act` each step. */
function run(sim: ReturnType<typeof makeAttack>, act: () => AttackIntent, until: () => boolean, limit = 120 * 60) {
  for (let i = 0; i < limit && !until(); i++) sim.step(FIXED_STEP, act())
}

test('a pass hands control to the team-mate who receives it', () => {
  const sim = makeAttack('attack', 'rookie', 5)
  sim.start()
  run(sim, () => IDLE_ATTACK, () => sim.phase === 'play')
  const passer = sim.active
  run(sim, () => ({ ...IDLE_ATTACK, pass: true }), () => sim.active !== passer)
  const mate = sim.active
  expect(sim.attackers).toContain(mate)
  run(sim, () => IDLE_ATTACK, () => sim.owner !== null || sim.phase !== 'play')
  expect(sim.owner).toBe(mate)
})

test('a shot asked for before the cross arrives is hit first time', () => {
  const sim = makeAttack('striker', 'rookie', 3)
  let owned = false
  sim.start()
  run(sim, () => IDLE_ATTACK, () => sim.phase === 'ready' && sim.chance.kind === 'cutback')
  const index = sim.records.length
  let sent = false
  run(sim, () => {
    owned ||= sim.owner === sim.active
    if (sent) return IDLE_ATTACK
    sent = true
    return { ...IDLE_ATTACK, shot: { target: { x: 2.8, y: 0.5 }, power: 0.7, curve: 0 } }
  }, () => sim.records.length > index)
  expect(sim.records[index].speed).toBeGreaterThan(0)
  expect(owned).toBe(false)
})

test('doing nothing never scores and always ends', () => {
  for (const mode of ['striker', 'attack'] as const) {
    const sim = playAttack(makeAttack(mode, 'rookie', 9))
    expect(sim.phase).toBe('finished')
    expect(sim.score).toBe(0)
  }
})

test('the same seed and input give the same session', () => {
  const once = () => [
    playAttack(makeAttack('striker', 'pro', 21), finisher(corner)).records,
    playAttack(makeAttack('attack', 'pro', 21), attacker('good')).records,
  ]
  expect(once()).toEqual(once())
})
