import { expect, test } from 'vitest'
import { goalRate } from './attackBalance'
import { attacker, corner, finisher } from './helpers'

test('pro striker: placement beats shooting at the keeper', () => {
  const placed = goalRate('striker', 'pro', () => finisher(corner))
  const straight = goalRate('striker', 'pro', () => finisher(() => ({ x: 0, y: 1 })))
  console.log('pro striker', JSON.stringify({ placed, straight }))
  expect(placed.rate).toBeGreaterThan(straight.rate + 20)
})

test('pro attack: dodging and passing beats running straight', () => {
  const good = goalRate('attack', 'pro', () => attacker('good'))
  const blind = goalRate('attack', 'pro', () => attacker('blind'))
  console.log('pro attack', JSON.stringify({ good, blind }))
  expect(good.rate).toBeGreaterThan(blind.rate + 15)
})
