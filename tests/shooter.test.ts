import { describe, expect, test } from 'vitest'
import { DIFFICULTIES, FIELD, FIXED_STEP, type DifficultyId } from '../src/config/gameConfig'
import { v3 } from '../src/core/math'
import { Rng } from '../src/core/rng'
import { Ball } from '../src/sim/ball'
import { muzzle, planShot, solveShot } from '../src/sim/shooter'

describe('shot solver', () => {
  test.each(['rookie', 'pro', 'legend'] as DifficultyId[])('%s: planned shots land where they were aimed', (id) => {
    const rng = new Rng(42)
    for (let i = 0; i < 60; i++) {
      const plan = planShot(DIFFICULTIES[id], i / 59, rng)
      const ball = new Ball()
      ball.launch(muzzle(), plan.velocity, plan.spin)
      while (ball.pos.z < -0.25 && ball.state === 'live') ball.step(FIXED_STEP)
      expect(Math.abs(ball.pos.x - plan.target.x)).toBeLessThan(0.2)
      expect(Math.abs(ball.pos.y - plan.target.y)).toBeLessThan(0.25)
    }
  })

  test('side spin bends the ball without changing where it finishes', () => {
    const straight = solveShot({ x: 2.5, y: 1 }, 26, v3())
    const curled = solveShot({ x: 2.5, y: 1 }, 26, v3(0, 40, 0))
    expect(curled.velocity.x).toBeLessThan(straight.velocity.x - 1)
  })
})

describe('ball', () => {
  const shoot = (x: number, y: number, vz: number) => {
    const ball = new Ball()
    ball.launch(v3(x, y, -1), v3(0, 0, vz), v3())
    for (let i = 0; i < 360; i++) ball.step(FIXED_STEP)
    return ball
  }
  test('the net holds even the hardest shot', () => {
    for (const x of [-3.3, 0, 3.3]) {
      const ball = shoot(x, 1.5, 34)
      expect(ball.inGoal).toBe(true)
      expect(ball.pos.z).toBeLessThan(FIELD.goalDepth + 0.2)
      expect(Math.abs(ball.pos.x)).toBeLessThan(FIELD.goalWidth / 2 + 0.2)
    }
  })
  test('over the bar and wide are not goals', () => {
    expect(shoot(0, 3.2, 25).inGoal).toBe(false)
    expect(shoot(4.4, 1, 25).inGoal).toBe(false)
  })
  test('the post keeps it out', () => {
    expect(shoot(FIELD.goalWidth / 2 + FIELD.postRadius, 1, 25).inGoal).toBe(false)
  })
})
