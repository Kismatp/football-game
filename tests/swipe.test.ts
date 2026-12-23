import { expect, test } from 'vitest'
import { readSwipe, type Point } from '../src/input/swipe'

// A stand-in screen: 100 px per metre, goal centred at x 500 with its foot at y 300. Screen right is world -x.
const project = (x: number, y: number) => ({ x: (500 - x) / 100, y: (300 - y) / 100 })
const path = (from: [number, number], to: [number, number], ms: number, bow = 0): Point[] =>
  Array.from({ length: 11 }, (_, i) => {
    const k = i / 10
    return { x: from[0] + (to[0] - from[0]) * k + Math.sin(k * Math.PI) * bow, y: from[1] + (to[1] - from[1]) * k, t: ms * k }
  })
const read = (pts: Point[]) => readSwipe(pts, project, 600)

test('a swipe aims where it ends', () => {
  const shot = read(path([500, 550], [700, 150], 220))!
  expect(shot.target.x).toBeCloseTo(-2)
  expect(shot.target.y).toBeCloseTo(1.5)
  expect(shot.curve).toBe(0)
})

test('faster swipes hit harder', () => {
  const slow = read(path([500, 550], [600, 150], 600))!
  const fast = read(path([500, 550], [600, 150], 150))!
  expect(fast.power).toBeGreaterThan(slow.power + 0.25)
})

test('the ball bends the way the swipe bows', () => {
  expect(read(path([500, 550], [500, 150], 220, 80))!.curve).toBeLessThan(-0.4) // out to screen right, world -x
  expect(read(path([500, 550], [500, 150], 220, -80))!.curve).toBeGreaterThan(0.4)
})

test('a short flick carries on along its line to the goal', () => {
  const shot = read(path([500, 550], [540, 420], 120))!
  expect(shot.target.x).toBeLessThan(-0.7)
  expect(shot.target.y).toBeGreaterThan(0.3)
})

test('swiping back towards yourself is not a shot', () => {
  expect(read(path([500, 300], [500, 500], 200))).toBeNull()
})
