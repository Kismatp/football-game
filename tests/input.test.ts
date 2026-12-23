import { expect, test } from 'vitest'
import type { Vec2 } from '../src/core/math'
import { InputController } from '../src/input/inputController'

const device = () => ({ lean: { x: 0, y: 0 } as Vec2, commit: null as Vec2 | null })

test('a held dive cannot carry over into the next shot', () => {
  const pad = device()
  const input = new InputController([pad])
  pad.commit = { x: 1, y: 0 }
  expect(input.poll(true).dive).toEqual({ x: 1, y: 0 })
  input.disarm()
  expect(input.poll(true).dive).toBeNull()
  pad.commit = null
  input.poll(true)
  pad.commit = { x: -1, y: 0 }
  expect(input.poll(true).dive).toEqual({ x: -1, y: 0 })
})

test('devices combine and stay in range, and nothing leaks through while disabled', () => {
  const a = device()
  const b = device()
  a.lean = { x: 1, y: 0 }
  b.lean = { x: 0.8, y: -0.5 }
  const input = new InputController([a, b])
  expect(input.poll(true).lean).toEqual({ x: 1, y: -0.5 })
  expect(input.poll(false).lean).toEqual({ x: 0, y: 0 })
})
