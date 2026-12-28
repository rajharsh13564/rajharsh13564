import { readFile } from 'node:fs/promises'
import { card, group, pixel, random, rect } from './svg.mjs'

const dayMs = 86_400_000
const fmt = n => n.toLocaleString('en-US')
const shortDate = (date, year = false) => new Date(date).toLocaleDateString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: year ? 'numeric' : undefined,
})

function sampleData() {
  // A fixed fixture keeps offline renders reproducible. Derive its totals
  // and streaks from the cells shown on the calendar.
  const rand = random(512)
  const calendar = Array.from({ length: 365 }, (_, i) => {
    const date = new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10)
    const active = (i > 186 && i < 210) || i >= 358 || rand() > .48
    const count = active ? Math.ceil(rand() ** 2 * 15) : 0
    return { date, count, level: count ? Math.ceil(count / 4) : 0 }
  })
  return {
    sample: true, calendar, asOf: calendar.at(-1).date,
    total: calendar.reduce((sum, d) => sum + d.count, 0),
    stats: { commits: 823, prs: 64, issues: 28, stars: 132, repos: 24 },
    languages: { Python: 420, TypeScript: 270, JavaScript: 160, Rust: 90, HTML: 60 },
  }
}

export async function activity(username) {
  try {
    const data = JSON.parse(await readFile(new URL('data/github.json', import.meta.url), 'utf8'))
    if (data.username.toLowerCase() === username.toLowerCase()) return data
    console.warn('Cached GitHub account differs from config. Using sample data.')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  return sampleData()
}

// Largest remainders give the 100 cells and the labels exactly the same split.
export function percentages(languages) {
  const list = Object.entries(languages).filter(([, n]) => n > 0).sort((a,b) => b[1] - a[1])
  const total = list.reduce((sum, [,n]) => sum + n, 0)
  if (list.length > 5) list.push(['Other', list.splice(4).reduce((sum, [,n]) => sum + n, 0)])
  const rows = list.map(([name,n]) => {
    const exact = 100 * n / total
    const pct = Math.floor(exact)
    return { name, pct, remainder: exact - pct }
  })
  const left = 100 - rows.reduce((sum, r) => sum + r.pct, 0)
  for (const row of rows.toSorted((a,b) => b.remainder - a.remainder).slice(0, left)) row.pct++
  return rows.filter(r => r.pct)
}

export function streaks(calendar, asOf) {
  let current = [], longest = []
  for (const day of calendar) {
    if (!day.count) continue
    if (Date.parse(day.date) - Date.parse(current.at(-1)) !== dayMs) current = []
    current.push(day.date)
    if (current.length >= longest.length) longest = current
  }
  // Today's UTC day is still in progress, so yesterday can end a live streak.
  if (Date.parse(asOf) - Date.parse(current.at(-1)) > dayMs) current = []
  return { current, longest }
}

function finish(id, data, svg, body, summary) {
  const alt = (data.sample ? 'Sample data. ' : '') + summary
  return { id, alt, image: svg(body, alt) }
}
const badge = data => data.sample ? 'Sample data' : ''
const mid = { align: 'middle' }

export function stats(mode, data) {
  const { heading, text, ink, ramp, muted, fg, svg } = card(mode, 630, 404)
  const keys = ['Commits','PRs','Issues','Stars','Repos']
  const values = keys.map(key => data.stats[key.toLowerCase()])
  const max = Math.log1p(Math.max(1, ...values))
  let body = heading('stats', 'GitHub stats', badge(data))
  values.forEach((value, i) => {
    const rows = value === 0 ? 0 : Math.max(1, Math.round(11 * Math.log1p(value) / max))
    const x = 87 + i * 114
    const delay = 100 + i * 158
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < 4; col++) {
        const color = ramp[1 + Math.floor(3.99 * (row + 1) / rows)]
        body += pixel(x - 39 + col * 20, 319 - row * 20, 17.5, color, delay + row * 106 + col * 21, 'drop')
      }
    }
    body += group(text(x, 322 - 20 * rows, 25, fmt(value), value ? ink : muted, { ...mid, max: 100, bold: true }), delay + rows * 110)
    body += text(x, 374, 22, keys[i], fg, mid)
  })
  return finish('stats', data, svg, body, keys.map((k,i) => `${k}: ${fmt(values[i])}`).join(', ')
    + '. Commits, pull requests and issues cover the past year. Stars exclude forks.')
}

export function languages(mode, data) {
  const { heading, text, fg, muted, ramp, svg } = card(mode, 630, 404)
  const rows = percentages(data.languages)
  const colors = [ramp[4], ramp[3], mode === 'dark' ? '#BB1118' : ramp[2], ramp[1], muted]
  const palette = rows.flatMap(({ pct }, i) => Array(pct).fill(colors[i]))
  let body = heading('languages', 'Languages', badge(data))
  for (let i = 0; i < 100; i++) {
    body += pixel(38 + i % 10 * 27, 100 + Math.floor(i / 10) * 27, 23, palette[i] || ramp[0], i * 18)
  }
  rows.forEach(({ name, pct }, i) => {
    const y = 240 + (i - (rows.length - 1) / 2) * 54
    body += group(rect(338, y - 17, 18, 18, colors[i])
      + text(370, y, 22, name, fg, { max: 162 })
      + text(592, y, 22, `${pct}%`, muted, { align: 'end' }), 170 + i * 190)
  })
  if (!rows.length) body += text(340, 237, 22, 'No language data', muted)
  const summary = rows.map(r => `${r.name} ${r.pct}%`).join(', ') || 'No language data'
  return finish('languages', data, svg, body, 'Languages by public non-fork code size. ' + summary)
}

function range(dates) {
  if (!dates.length) return 'No active days'
  const start = dates[0], end = dates.at(-1)
  if (start === end) return shortDate(start, true)
  return `${shortDate(start, start.slice(0, 4) !== end.slice(0, 4))} – ${shortDate(end, true)}`
}

export function streak(mode, data) {
  const { heading, text, ramp, muted, ink, fg, edge, svg } = card(mode, 1280, 365)
  const { calendar, total, asOf } = data
  const { current, longest } = streaks(calendar, asOf)
  const highlighted = new Map(longest.map((date,i) => [date, i]))
  let body = heading('streak', 'Contributions', badge(data))
  const offset = new Date(calendar[0].date).getUTCDay()
  const columns = Math.ceil((calendar.length + offset) / 7)
  const pitch = Math.min(15.1, 800 / columns)
  const x = 89, y = 144
  let monthX = -100
  for (const [row, day] of [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']]) {
    body += text(36, y + row * pitch + 12, 18, day, muted)
  }
  calendar.forEach(({ date, level }, i) => {
    const col = Math.floor((i + offset) / 7), row = (i + offset) % 7
    const dx = x + col * pitch, dy = y + row * pitch
    if ((i === 0 || date.endsWith('-01')) && dx - monthX > 48 && col < columns - 2) {
      const month = new Date(date).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' })
      body += text(dx, y - 16, 18, month, muted)
      monthX = dx
    }
    body += pixel(dx, dy, pitch - 2.4, ramp[level], col * 18 + row * 14)
    if (highlighted.has(date)) {
      const delay = 1200 + highlighted.get(date) * Math.min(60, 1550 / longest.length)
      body += group(rect(dx, dy, pitch - 2.4, pitch - 2.4, ink, 2.3, `stroke="${fg}" stroke-width="1.6"`), delay, 'p')
    }
  })
  body += rect(920, 88, 2, 237, edge, 1)
  const entries = [
    ['Total', fmt(total), range([calendar[0].date, asOf])],
    ['Current', current.length, range(current)],
    ['Longest', longest.length, range(longest)],
  ]
  entries.forEach(([title, n, dates], i) => {
    const baseline = 109 + 87 * i
    const value = i ? `${n} day${n === 1 ? '' : 's'}` : n
    body += group(text(952, baseline, 22, title, fg, { bold: true })
      + text(1241, baseline, 26, value, ink, { align: 'end', max: 170, bold: true })
      + text(952, baseline + 31, 19, dates, muted, { max: 290 }), i * 300)
  })
  body += rect(x, 297, 15, 15, ink, 2, `stroke="${fg}" stroke-width="2"`)
    + text(x + 28, 311, 19, 'Longest streak', muted)
    + text(649, 311, 19, 'Less', muted)
  ramp.forEach((fill, i) => { body += rect(707 + i * 23, 295, 17, 17, fill) })
  body += text(828, 311, 19, 'More', muted)
  return finish('streak', data, svg, body, `${fmt(total)} contributions (${entries[0][2]}). Current streak: ${current.length} days (${range(current)}). Longest: ${longest.length} days (${range(longest)}).`)
}
