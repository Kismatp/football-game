import { expect, test } from 'vitest'
import { readSave } from '../src/services/saveStore'

test('scores from the goalkeeper-only version are kept', () => {
  const data = readSave({ version: 1, best: { rookie: 1200, legend: 300 }, settings: { muted: true, difficulty: 'pro' } })
  expect(data.best).toEqual({ 'keeper:rookie': 1200, 'keeper:legend': 300 })
  expect(data.settings).toEqual({ muted: true, difficulty: 'pro', mode: 'keeper' })
})

test('current saves round trip', () => {
  const data = readSave({ version: 2, best: { 'striker:pro': 900 }, settings: { muted: false, difficulty: 'pro', mode: 'striker' } })
  expect(readSave(JSON.parse(JSON.stringify(data)))).toEqual(data)
})

test('missing or damaged saves start fresh', () => {
  for (const raw of [null, 'junk', 7, {}, { version: 99 }]) expect(readSave(raw).best).toEqual({})
})
