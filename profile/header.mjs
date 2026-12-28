import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { card, group, logo, mark, pixel, random, rect } from './svg.mjs'

// Five-bit rows, most significant bit on the left.
const font = {
  A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
  D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
  G:[15,16,16,23,17,17,15], H:[17,17,17,31,17,17,17], I:[31,4,4,4,4,4,31],
  J:[7,2,2,2,2,18,12], K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17], N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14],
  P:[30,17,17,30,16,16,16], Q:[14,17,17,17,21,18,13], R:[30,17,17,30,20,18,17],
  S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4], U:[17,17,17,17,17,17,14],
  V:[17,17,17,17,17,10,4], W:[17,17,17,21,21,21,10], X:[17,17,10,4,10,17,17],
  Y:[17,17,10,4,4,4,4], Z:[31,1,2,4,8,16,31], ' ':[0,0,0,0,0,0,0],
}

// A pixel robot keeps the header usable offline before a portrait is available.
function robot() {
  const rows = [
    '          5555          ',
    '         566665         ',
    '         563365         ',
    '          5555          ',
    '           55           ',
    '      555555555555      ',
    '    5533333333333355    ',
    '   531111111111112235   ',
    '  53112222222222223335  ',
    '  53133333333333333335  ',
    '  53255555555555555335  ',
    '555356666666666666653555',
    '535366611666666116663535',
    '535366612666666126663535',
    '535366611666666116663535',
    '555356666666666666653555',
    '  54355666666666655345  ',
    '  54433555555555533445  ',
    '   554333333333333455   ',
    '     55555555555555     ',
    '        55444455        ',
    '     55533555533555     ',
    '   553333333333333355   ',
    '  54333113333331133345  ',
  ]
  return Array.from({ length: 1600 }, (_, i) => {
    const x = Math.floor((i % 40 - 2) / 1.5)
    const y = Math.floor((Math.floor(i / 40) - 2) / 1.5)
    return Number(rows[y]?.[x] ?? 0)
  })
}

export async function portrait({ photo, username }) {
  let input
  if (photo.source === 'github') {
    try {
      const url = `https://github.com/${encodeURIComponent(username)}.png?size=460`
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      input = Buffer.from(await res.arrayBuffer())
    } catch (error) {
      console.warn(`Avatar unavailable (${error.message}). Using the pixel robot.`)
      return robot()
    }
  } else {
    input = photo.source.startsWith('data:image/')
      ? Buffer.from(photo.source.split(',')[1], 'base64')
      : await readFile(new URL(photo.source, import.meta.url))
  }
  const image = sharp(input).autoOrient()
  const meta = await image.metadata()
  const { width, height } = meta.autoOrient
  const side = Math.round(Math.min(width, height) / Math.max(1, photo.zoom ?? 1))
  const start = (length, center = .5) => Math.min(length - side, Math.max(0, Math.round(length * center - side / 2)))
  const crop = { left: start(width, photo.centerX), top: start(height, photo.centerY), width: side, height: side }
  const rgba = await image.extract(crop).resize(40, 40).toColourspace('srgb').ensureAlpha().raw().toBuffer()
  return quantize(rgba, photo.backgroundTolerance ?? 28)
}

// Remove only edge-connected pixels close to a common corner colour.
// Percentile stretching maintains contrast on low-contrast portraits.
export function quantize(rgba, tolerance) {
  const points = Array.from({ length: 1600 }, (_, i) => rgba.subarray(4 * i, 4 * i + 4))
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const corners = [0, 39, 1560, 1599].map(i => points[i])
  const plain = corners.filter(a => corners.filter(b => distance(a, b) <= tolerance).length >= 2)
  const empty = new Set()
  const edges = []
  for (let i = 0; i < 40; i++) edges.push(i, 1560 + i, i * 40, i * 40 + 39)
  while (edges.length) {
    const i = edges.pop()
    if (!points[i] || empty.has(i)) continue
    if (points[i][3] > 90 && !plain.some(c => distance(points[i], c) < tolerance)) continue
    empty.add(i)
    edges.push(i - 40, i + 40)
    if (i % 40) edges.push(i - 1)
    if (i % 40 < 39) edges.push(i + 1)
  }
  const values = points.map(([r,g,b]) => .2126 * r + .7152 * g + .0722 * b)
  const sorted = values.filter((_, i) => !empty.has(i)).sort((a,b) => a - b)
  const low = sorted[Math.floor(.03 * sorted.length)]
  const high = sorted[Math.floor(.97 * sorted.length)]
  return values.map((v, i) => empty.has(i) ? 0 : Math.max(1, Math.min(7,
    1 + Math.round((high - v) * 6 / Math.max(1, high - low)))))
}

export function header(mode, config, portraitGrid) {
  const { ramp, ink, fg, muted, text, svg } = card(mode, 1280, 420)
  const { name, role, location, username } = config
  const shades = mode === 'dark'
    ? [ramp[0], '#FF9292', ramp[4], '#F63B41', ramp[3], '#BB1118', ramp[2], ramp[1]]
    : [ramp[0], ramp[1], '#F4A59B', ramp[2], '#EB5551', ramp[3], '#BB0E14', ramp[4]]
  const rand = random(77)
  let body = ''
  portraitGrid.forEach((tone, i) => {
    const x = i % 40, y = Math.floor(i / 40)
    body += pixel(34 + x * 8.85, 34 + y * 8.85, 7.5, shades[tone], (x + y) * 16 + rand() * 175)
  })
  const letters = name.trim().toUpperCase()
  if (!/^[A-Z ]{1,8}$/.test(letters)) throw new Error('Use 1 to 8 A-Z letters for the header name.')
  const count = letters.length * 6 - 1
  const pitch = Math.min(26, 798 / count)
  const columns = Math.floor(798 / pitch + .001)
  const y0 = 153 - 3.5 * pitch
  const x0 = 446
  for (let x = 0; x < columns; x++) {
    for (let y = 0; y < 7; y++) {
      const row = font[letters[Math.floor(x / 6)]]?.[y] ?? 0
      const on = row & (16 >> (x % 6))
      const left = x0 + pitch * x, top = y0 + pitch * y, size = pitch * .86
      const noise = rand()
      const rest = ramp[noise < .76 ? 0 : noise < .95 ? 1 : 2]
      const seed = ramp[Math.floor(noise ** 2 * ramp.length)]
      body += rect(left, top, size, size, rest, 3,
        `class="graph" style="--d:${Math.round(30 + rand() * 410)}ms;--seed:${seed};--rest:${rest}"`)
      if (on) body += pixel(left, top, size, ink, 500 + 1360 * x / columns + y * 12, 'lit')
    }
  }
  body += group(text(x0, 303, 30, role, fg, { max: 790, bold: true }), 1050)
    + group(mark('pin', x0, 341, 4, ink) + text(x0 + 42, 365, 25, location, muted, { max: 285 })
      + logo('github', 810, 341, 28, ink) + text(853, 365, 25, `@${username}`, muted, { max: 390 }), 1310)
  const alt = `${name} (@${username}) — ${role} · ${location}`
  return { id: 'header', alt, image: svg(body, alt) }
}
