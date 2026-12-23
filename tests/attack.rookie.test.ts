import { expect, test } from 'vitest'
import { goalRate } from './attackBalance'
import { attacker, corner, finisher } from './helpers'

test('rookie striker: placement beats shooting at the keeper', () => {
  const placed = goalRate('striker', 'rookie', () => finisher(corner))
  const straight = goalRate('striker', 'rookie', () => finisher(() => ({ x: 0, y: 1 })))
  console.log('rookie striker', JSON.stringify({ placed, straight }))
  expect(placed.rate).toBeGreaterThan(straight.rate + 20)
})

test('rookie attack: dodging and passing beats running straight', () => {
  const good = goalRate('attack', 'rookie', () => attacker('good'))
  const blind = goalRate('attack', 'rookie', () => attacker('blind'))
  console.log('rookie attack', JSON.stringify({ good, blind }))
  expect(good.rate).toBeGreaterThan(blind.rate + 15)
})
