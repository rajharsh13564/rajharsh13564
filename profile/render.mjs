import { makePreview } from './preview.mjs'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { card, escape, group, logo, mark, motion, pixel, rect } from './svg.mjs'
import { header, portrait } from './header.mjs'
import { activity, languages, stats, streak } from './activity.mjs'

function about(mode, entries) {
  const { heading, text, fg, ink, ramp, muted, svg } = card(mode, 1280, 106 + 63 * entries.length)
  let body = heading('log', 'About me', '$ git log --graph')
  entries.forEach(({ message, date }, i) => {
    const y = 124 + i * 63
    const hash = createHash('sha1').update(message).digest('hex').slice(0, 7)
    const delay = 140 + 420 * i
    if (i) body += rect(53, y - 61, 5, 50, ramp[2], 1, motion(delay - 280, 'draw'))
    body += pixel(44, y - 20, 23, i ? ramp[2] : ink, delay)
    const tag = i ? '' : text(242, y, 23, '(HEAD -> main)', ink, { bold: true })
    const x = i ? 242 : 463
    body += group(text(95, y, 27, hash, ink) + tag
      + text(x, y, 26, message, fg, { max: 1058 - x })
      + text(1241, y, 24, date, muted, { align: 'end', max: 162 }), delay + 100)
  })
  const alt = 'About me. ' + entries.map(e => `${e.date} — ${e.message}`).join('. ')
  return { id: 'about', alt, image: svg(body, alt) }
}

function stack(mode, items) {
  const { heading, text, fg, ink, ramp, edge, svg } = card(mode, 1280, 118 + 152 * Math.ceil(items.length / 8))
  const aliases = { 'C++': 'cplusplus', 'C#': 'csharp', 'Node.js': 'nodedotjs', 'Next.js': 'nextdotjs',
    'Vue.js': 'vuedotjs', 'Java': 'openjdk', 'Bash': 'gnubash', 'Go': 'go' }
  let body = heading('stack', 'Tech stack')
  ramp.forEach((color,i) => { body += pixel(1119 + 26 * i, 39, 19, color, 75 * i) })
  items.forEach((name, i) => {
    const slug = aliases[name] || name.toLowerCase().replace(/[^a-z0-9]/g, '')
    const x = 38 + (i % 8) * 152.5, y = 96 + Math.floor(i / 8) * 152
    body += group(rect(x,y,136,136,ramp[0],14,`stroke="${edge}" stroke-width="1.5"`)
      + logo(slug, x + 42, y + 24, 52, ink)
      + text(x + 68, y + 111, 22, name, fg, { align: 'middle', max: 121 }), i * 108, 'flip')
  })
  const alt = 'Tech stack. ' + items.join(', ')
  return { id: 'stack', alt, image: svg(body, alt) }
}

function projectsTitle(mode) {
  const { heading, svg } = card(mode, 1280, 98)
  const alt = 'Selected projects'
  return { id: 'projects', alt, image: svg(heading('projects', alt, '$ git remote -v'), alt) }
}

function wrap(str, length) {
  const lines = ['']
  for (const word of str.trim().split(/\s+/)) {
    if (lines.at(-1).length && lines.at(-1).length + word.length >= length) lines.push('')
    lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + word
  }
  return lines
}

function project(mode, repo, i, height) {
  const { text, fg, ink, muted, ramp, svg } = card(mode, 630, height)
  const { name, description, language = '', tags, url } = repo
  let body = mark(repo.icon ?? 'projects', 36, 35, 6, ink)
    + group(text(98, 66, 29, name, fg, { bold: true, max: 438 }), 210)
    + mark('arrow', 566, 39, 4, muted, 390)
  wrap(description, 40).forEach((line, j) => {
    body += group(text(36, 125 + j * 34, 23, line, muted, { max: 558 }), 440 + j * 135)
  })
  const y = height - 51
  const unit = Math.min(12, (558 - 35 - 36 * tags.length) / (language.length + tags.join('').length))
  let x = 36
  if (language) {
    body += group(rect(x, y - 13, 15, 15, ink)
      + text(x + 26, y, unit / .6, language, fg), 760)
    x += 48 + language.length * unit
  }
  tags.forEach((tag,j) => {
    const w = unit * tag.length + 24
    body += group(rect(x, y - 27, w, 39, ramp[0], 8) + text(x + 12, y, unit / .6, tag, ink), 870 + j * 140, 'p')
    x += w + 10
  })
  const details = [language, tags.join(', ')].filter(Boolean).join(' · ')
  const alt = `${name}. ${description} ${details}`
  return { id: 'project-' + (i + 1), alt, image: svg(body, alt), url }
}

function link(mode, [name, url]) {
  const { text, fg, ink, svg } = card(mode, 300, 100)
  const slug = name === 'Email' ? 'gmail' : name.toLowerCase()
  const body = group(logo(slug, 27, 31, 38, ink), 100, 'flip')
    + group(text(85, 59, 25, name, fg, { bold: true, max: 148 }), 250)
    + mark('arrow', 249, 38, 3.6, ink, 360)
  return { id: 'link-' + name.toLowerCase(), alt: name, image: svg(body, name), url }
}

function footer(mode) {
  const { text, ink, fg, muted, ramp, svg } = card(mode, 1280, 115)
  const cmd = 'git push origin main', result = 'Everything up-to-date'
  let body = mark('prompt', 38, 41, 4.7, ink) + text(91, 66, 25, cmd, fg)
  for (let i = 0; i < 20; i++) {
    const x = 438 + i * 22.3
    body += rect(x, 49, 17, 17, ramp[0]) + pixel(x, 49, 17, ramp[1 + Math.floor(i / 5)], i * 93)
  }
  body += group(text(1240, 66, 24, result, muted, { align: 'end' }), 2030)
  const alt = `${cmd} — ${result}`
  return { id: 'footer', alt, image: svg(body, alt) }
}

function layout(mode, config, data, grid) {
  const { projects, links, stack: tools } = config
  if (projects.length !== 4 || Object.keys(links).length !== 4) throw new Error('Set four projects and four links.')
  if (!tools.length || tools.length > 16) throw new Error('Choose 1 to 16 stack items.')
  const height = 205 + Math.max(3, ...projects.map(r => wrap(r.description, 40).length)) * 34
  const repos = projects.map((repo,i) => project(mode, repo, i, height))
  return [
    [header(mode, config, grid)],
    [about(mode, config.about)],
    [stack(mode, tools)],
    [stats(mode, data), languages(mode, data)],
    [streak(mode, data)],
    [projectsTitle(mode)],
    repos.slice(0,2), repos.slice(2),
    Object.entries(links).map(entry => link(mode, entry)),
    [footer(mode)],
  ]
}

function readme(rows) {
  const result = rows.map(row => {
    const width = { 1: 100, 2: 49, 4: 23 }[row.length]
    const elements = row.map(({ id, alt, url }) => {
      if (url && !/^(https:\/\/|mailto:)/.test(url)) throw new Error(`Check link: ${url}`)
      const base = `./profile/cards/${id}`
      const picture = `<picture><source media="(prefers-color-scheme: dark)" srcset="${base}-dark.svg"><img src="${base}-light.svg" width="${width}%" alt="${escape(alt)}"></picture>`
      return url ? `<a href="${escape(url)}">${picture}</a>` : picture
    })
    return `<p align="center">\n  ${elements.join('\n  ')}\n</p>`
  })
  return `<!--
Generated by profile/render.mjs. Edit profile/config.json.
For a custom portrait, set photo.source to a path relative to profile/ or use "github".
centerX and centerY are fractions of the image. Increase zoom to crop closer.
Run npm ci, npm run fetch, npm run render, then npm run preview.
-->

${result.join('\n\n')}\n`
}

const config = JSON.parse(await readFile(new URL('config.json', import.meta.url), 'utf8'))
const data = await activity(config.username)
const grid = await portrait(config)
const folder = new URL('cards/', import.meta.url)
await mkdir(folder, { recursive: true })
for (const mode of ['light', 'dark']) {
  const rows = layout(mode, config, data, grid)
  for (const { id, image } of rows.flat()) {
    await writeFile(new URL(`${id}-${mode}.svg`, folder), await image)
  }
  if (mode === 'light') {
    const markdown = readme(rows)
    await writeFile(new URL('../README.md', import.meta.url), markdown)
    await makePreview(markdown)
  }
  console.log(`Rendered ${rows.flat().length} ${mode} cards with ${data.sample ? 'sample' : 'GitHub'} data.`)
}
