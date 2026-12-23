import { expect, test } from 'vitest'
import { goalRate } from './attackBalance'
import { attacker, corner, finisher } from './helpers'

test('legend striker: placement beats shooting at the keeper', () => {
  const placed = goalRate('striker', 'legend', () => finisher(corner))
  const straight = goalRate('striker', 'legend', () => finisher(() => ({ x: 0, y: 1 })))
  console.log('legend striker', JSON.stringify({ placed, straight }))
  expect(placed.rate).toBeGreaterThan(straight.rate + 20)
})

test('legend attack: dodging and passing beats running straight', () => {
  const good = goalRate('attack', 'legend', () => attacker('good'))
  const blind = goalRate('attack', 'legend', () => attacker('blind'))
  console.log('legend attack', JSON.stringify({ good, blind }))
  expect(good.rate).toBeGreaterThan(blind.rate + 15)
})
