import assert from 'node:assert/strict'
import { test } from 'node:test'
import { percentages, streaks, stats, languages, streak } from '../profile/activity.mjs'
import { portrait, quantize } from '../profile/header.mjs'
import sharp from 'sharp'

test('language allocations round to exactly 100 squares including Other', () => {
  assert.deepEqual(percentages({}), [])
  assert.deepEqual(percentages({ A: 1, B: 1, C: 1 }).map(r => r.pct), [34, 33, 33])
  const rows = percentages({ A: 15, B: 12, C: 10, D: 7, E: 5, F: 4, G: 2, H: 0 })
  assert.equal(rows.reduce((sum, row) => sum + row.pct, 0), 100)
  assert.equal(rows.length, 5)
  assert.equal(rows.at(-1).name, 'Other')
  assert.equal(rows.at(-1).pct, 20)
})

test('streaks span leap days and end only after a complete inactive day', () => {
  const run = ['2024-02-28', '2024-02-29', '2024-03-01']
  const dates = [...run, '2024-03-02', '2024-03-03', '2024-03-04', '2024-03-05']
  const days = dates.map((date,i) => ({ date, count: [1, 2, 5, 0, 4, 1, 0][i] }))
  assert.deepEqual(streaks(days, '2024-03-05'), { current: dates.slice(4,6), longest: run })
  assert.deepEqual(streaks(days, '2024-03-06'), { current: [], longest: run })
  assert.deepEqual(streaks([], '2024-03-06'), { current: [], longest: [] })
})

test('zero activity is genuine data and must not be replaced by sample values', async () => {
  const data = { stats: { commits: 0, prs: 0, issues: 0, stars: 0, repos: 0 }, languages: {}, total: 0,
    calendar: [{ date: '2024-02-29', count: 0, level: 0 }], asOf: '2024-02-29' }
  for (const draw of [stats, languages, streak]) {
    const svg = await draw('dark', data).image
    assert.doesNotMatch(svg, /Sample data|NaN|undefined|Infinity/)
  }
})

test('portrait crop reads an image with sharp and removes only edge-connected background', async () => {
  const pixels = Buffer.alloc(40 * 40 * 4, 255)
  for (let y = 5; y < 35; y++) {
    for (let x = 5; x < 35; x++) {
      const offset = (40 * y + x) * 4
      pixels.fill(7 * x, offset, offset + 3)
    }
  }
  pixels.fill(255, 820 * 4, 821 * 4)
  const expected = quantize(pixels, 10)
  assert.equal(expected[0], 0)
  assert.equal(expected[820], 1)
  assert.equal(new Set(expected).size, 8)
  const file = await sharp(pixels, { raw: { width: 40, height: 40, channels: 4 } }).png().toBuffer()
  const source = 'data:image/png;base64,' + file.toString('base64')
  const config = { photo: { source, backgroundTolerance: 10 } }
  assert.deepEqual(await portrait(config), expected)
})
