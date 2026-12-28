import { readFileSync } from 'node:fs'
import subsetFont from 'subset-font'

const font = readFileSync(new URL('assets/JetBrainsMono-Medium.ttf', import.meta.url))
const fontCache = new Map()
const light = {
  bg: '#FBF3EC', edge: '#EAD3CC', fg: '#1E0B0C', muted: '#7A5E5A',
  ramp: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
}
const dark = {
  bg: '#140A0B', edge: '#2E1A1C', fg: '#FBF3EC', muted: '#A98F8B',
  ramp: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
}

export function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export function random(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}

const round = n => Math.round(n * 10) / 10

// Each delay shifts the entire 12s cycle, including the exit. Without CSS or
// with reduced motion every element retains its final geometry and colour.
const animations = `
@keyframes pop{0%{opacity:0;transform:scale(.1)}1.6%{opacity:1;transform:scale(1.1)}2.5%,83%{opacity:1;transform:none}86%,100%{opacity:0;transform:scale(.1)}}
@keyframes flip{0%{opacity:0;transform:scaleX(.05) skewY(-8deg)}3%,83%{opacity:1;transform:none}86%,100%{opacity:0;transform:scaleX(.05)}}
@keyframes drop{0%{opacity:0;transform:translateY(-38px)}2%{transform:translateY(2px)}3%,83%{opacity:1;transform:none}86%,100%{opacity:0;transform:scale(.1)}}
@keyframes show{0%{opacity:0}3%,83%{opacity:1}86%,100%{opacity:0}}
@keyframes draw{0%{transform:scaleY(0)}3%,83%{transform:none}86%,100%{transform:scaleY(0)}}
@keyframes shine{0%,7%,16%,100%{fill:var(--ink)}11%{fill:var(--flash)}}
@keyframes graph{0%,4%{fill:var(--seed)}11%,100%{fill:var(--rest)}}
@media(prefers-reduced-motion:no-preference){
.p,.flip,.drop,.show,.draw,.lit,.graph{transform-box:fill-box;transform-origin:center;animation:pop 12s ease-out var(--d,0ms) infinite backwards}
.flip{animation-name:flip}.drop{animation-name:drop}.show{animation-name:show}.draw{animation-name:draw;transform-origin:top}
.lit{animation-name:pop,shine}.graph{animation-name:pop,graph}
}`

export function motion(delay = 0, type = 'p') {
  return `class="${type}" style="--d:${Math.round(delay)}ms"`
}
export function group(body, delay, type = 'show') {
  return `<g ${motion(delay, type)}>${body}</g>`
}
export function rect(x, y, w, h, fill, radius = 3, attrs = '') {
  return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${radius}" fill="${fill}" ${attrs}/>`
}
export function pixel(x, y, size, fill, delay, type) {
  return rect(x, y, size, size, fill, round(size * 0.18), motion(delay, type))
}

// Seven rows of bits per glyph. The small header emblems use the same grid.
const marks = {
  log: [0x30,0x32,0x16,0x1c,0x10,0x30,0x30],
  stack: [0x77,0x77,0x77,0,0x77,0x77,0x77],
  stats: [0x01,0x01,0x09,0x09,0x49,0x49,0x49],
  languages: [0x08,0x1c,0x3e,0x7f,0x3e,0x1c,0x08],
  streak: [0x08,0x18,0x1a,0x3e,0x77,0x63,0x36],
  projects: [0x70,0x7f,0x41,0x41,0x41,0x41,0x7f],
  arrow: [0x3f,0x03,0x05,0x09,0x11,0x21,0x40],
  chart: [0x07,0x03,0x25,0x14,0x48,0,0x7f],
  orbit: [0x02,0x1d,0x33,0x7f,0x66,0x5c,0x20],
  signal: [0x08,0x0a,0x2a,0x7f,0x2a,0x28,0x08],
  campus: [0x08,0x1c,0x3e,0x7f,0x2a,0x2a,0x7f],
  pin: [0x1c,0x22,0x2a,0x22,0x14,0x08,0x08],
  prompt: [0x40,0x20,0x10,0x08,0x10,0x20,0x4f],
}
export function mark(key, x, y, pitch, fill, start = 0) {
  let out = ''
  marks[key].forEach((bits, row) => {
    for (let col = 0; col < 7; col++) {
      if (bits & (64 >> col)) out += pixel(x + col * pitch, y + row * pitch, pitch * .89, fill, start + (row + col) * 38)
    }
  })
  return out
}

export function logo(slug, x, y, size, color) {
  if (!/^[a-z0-9]+$/.test(slug)) throw new Error(`Invalid icon name: ${slug}`)
  let path
  try {
    const file = import.meta.resolve(`simple-icons/icons/${slug}.svg`)
    path = readFileSync(new URL(file), 'utf8').match(/<path d="([^"]+)"/)?.[1]
  } catch (error) {
    if (!['ENOENT', 'ERR_MODULE_NOT_FOUND'].includes(error.code)) throw error
  }
  const fallback = slug === 'linkedin'
    ? 'M3 8v13M3 3v1M9 8v13M9 14a6 6 0 0 1 12 0v7'
    : 'M7 6l-5 6 5 6M17 6l5 6-5 6M14 3l-4 18'
  const style = path ? `fill="${color}"` : `fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"`
  return `<path transform="translate(${x} ${y}) scale(${size / 24})" ${style} d="${path || fallback}"/>`
}

export function card(mode, width, height) {
  const colors = mode === 'dark' ? dark : light
  const { fg, muted, edge, bg, ramp } = colors
  const ink = ramp[4]
  const glyphs = new Set()
  function text(x, y, size, value, color = fg, { bold, align, max } = {}) {
    const str = String(value)
    for (const ch of str) glyphs.add(ch)
    const fit = max ? Math.min(size, max / (.603 * [...str].length)) : size
    return `<text x="${round(x)}" y="${round(y)}" font-size="${round(fit)}" fill="${color}"${bold ? ' font-weight="bold"' : ''}${align ? ` text-anchor="${align}"` : ''}>${escape(str)}</text>`
  }
  function heading(icon, title, label = '') {
    return mark(icon, 38, 32, 5, ink)
      + group(text(91, 60, 33, title, fg, { bold: true }), 100)
      + (label ? text(width - 38, 58, 21, label, muted, { align: 'end' }) : '')
  }
  async function svg(body, alt) {
    const chars = [...glyphs].sort().join('')
    if (!fontCache.has(chars)) {
      const bytes = await subsetFont(font, chars, { noLayoutClosure: true, noHinting: true, keepFeatures: [] })
      fontCache.set(chars, bytes.toString('base64'))
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
<title>${escape(alt)}</title>
<style>
@font-face{font-family:'JetBrains Mono';src:url(data:font/ttf;base64,${fontCache.get(chars)}) format('truetype')}
svg{--ink:${ink};--flash:${mode === 'dark' ? fg : ramp[2]}}
text{font-family:'JetBrains Mono',monospace;font-variant-ligatures:none}
${animations}
</style>
${rect(1, 1, width - 2, height - 2, bg, 22, `stroke="${edge}" stroke-width="2"`)}
${body}
</svg>\n`
  }
  return { ...colors, ink, text, heading, svg }
}
