import { expect, test } from 'vitest'
import { FIXED_STEP } from '../src/config/gameConfig'
import { DEFAULT_PLAYER } from '../src/config/profiles'
import { Keeper, tuningFrom } from '../src/sim/keeper'
import { pointsFor, starsFor } from '../src/sim/scoring'
import { Ball } from '../src/sim/ball'
import { IDLE_INTENT, type Phase } from '../src/sim/types'
import { makeSim, play, reactingBot } from './helpers'

test('a session runs start to finish and the result adds up', () => {
  const sim = makeSim('pro', 5, 4)
  const phases: Phase[] = []
  sim.events.on('phase', ({ phase }) => phases.push(phase))
  play(sim, reactingBot(0.3))
  expect(sim.phase).toBe('finished')
  expect(phases.filter((p) => p === 'flight')).toHaveLength(4)
  const r = sim.result()
  expect(r.shots).toHaveLength(4)
  expect(r.score).toBe(r.shots.reduce((n, s) => n + s.points, 0))
  expect(JSON.parse(JSON.stringify(r))).toEqual(r)
})

test('the same seed and inputs replay identically', () => {
  const run = () => play(makeSim('legend', 99, 5), reactingBot(0.35)).result()
  expect(run()).toEqual(run())
})

test('dives go where they are pointed and cannot be changed', () => {
  const at = (x: number, y: number) => {
    const k = new Keeper(tuningFrom(DEFAULT_PLAYER.attributes), 0.3)
    expect(k.dive({ x, y }, new Ball())).toBe(true)
    expect(k.dive({ x: -x, y }, new Ball())).toBe(false)
    let best = { x: 0, y: 0 }
    for (let i = 0; i < 70; i++) {
      k.step(FIXED_STEP, IDLE_INTENT, new Ball())
      if (i === 66) best = { x: k.pose.handR.x, y: k.pose.handR.y }
    }
    return best
  }
  expect(at(1, 0).x).toBeGreaterThan(2.7)
  expect(at(-1, 0).x).toBeLessThan(-2.7)
  expect(at(1, 1).y).toBeGreaterThan(1.7)
  expect(at(1, -1).y).toBeLessThan(0.6)
  expect(at(0, 1).y).toBeGreaterThan(2.2)
  expect(at(0, -1).y).toBeLessThan(0.4)
})

test('better attributes make a better keeper', () => {
  const low = tuningFrom({ diving: 20, reach: 20, handling: 20, footwork: 20 })
  const high = tuningFrom({ diving: 90, reach: 90, handling: 90, footwork: 90 })
  expect(high.diveTime).toBeLessThan(low.diveTime)
  expect(high.diveTravel).toBeGreaterThan(low.diveTravel)
})

test('scoring favours corners, catches and streaks', () => {
  expect(pointsFor('goal', { x: 3, y: 2 }, 4)).toBe(0)
  expect(pointsFor('save', { x: 3.3, y: 2.2 }, 1)).toBeGreaterThan(pointsFor('save', { x: 0, y: 1 }, 1))
  expect(pointsFor('catch', { x: 1, y: 1 }, 1)).toBeGreaterThan(pointsFor('save', { x: 1, y: 1 }, 1))
  expect(pointsFor('save', { x: 1, y: 1 }, 5)).toBeGreaterThan(pointsFor('save', { x: 1, y: 1 }, 1))
  expect([starsFor(0, 10), starsFor(4, 10), starsFor(6, 10), starsFor(9, 10)]).toEqual([0, 1, 2, 3])
})
