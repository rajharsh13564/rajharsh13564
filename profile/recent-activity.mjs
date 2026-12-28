import { card, group, motion, pixel, rect } from './svg.mjs'

// Only used for an offline checkout without a cached feed. An empty live
// result is a real result, and never gets populated with examples.
const examples = [
  { kind: 'commit', repo: 'example/site', at: '2025-12-31', sha: 'af59b1d', title: 'Improve keyboard navigation' },
  { kind: 'merge', repo: 'example/docs', at: '2025-12-30', number: 7, title: 'Add setup instructions' },
  { kind: 'issue', repo: 'example/site', at: '2025-12-28', number: 12, title: 'Fix mobile layout' },
  { kind: 'repo', repo: 'example/tools', at: '2025-12-21' },
]

export function relativeDate(at, asOf) {
  const date = new Date(at).toISOString().slice(0, 10)
  const days = (Date.parse(asOf) - Date.parse(date)) / 86_400_000
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 90) return `${days} days ago`
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

function line(event) {
  // Commit headlines and PR titles are untrusted, variable-length text.
  // Keep them on one line, then let the shared SVG and README writers escape them.
  const title = (event.title ?? '').replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim()
  switch (event.kind) {
    case 'commit': return [event.sha.slice(0, 7), title || 'Pushed a commit']
    case 'repo': return ['repo', 'Created a public repository']
    case 'fork': return ['fork', 'Forked a public repository']
    case 'pr': return [`PR #${event.number}`, `Opened PR: ${title}`]
    case 'merge': return [`PR #${event.number}`, `Merged PR: ${title}`]
    case 'review': return [`PR #${event.number}`, `Reviewed PR: ${title}`]
    case 'issue': return [`#${event.number}`, `Opened issue: ${title}`]
    default: throw new Error(`Unknown activity type: ${event.kind}`)
  }
}

function clip(value, length) {
  const chars = [...value]
  return chars.length <= length ? value : chars.slice(0, length - 1).join('').trimEnd() + '…'
}

export function recentActivity(mode, snapshot) {
  const sample = !Array.isArray(snapshot.feed)
  const entries = sample ? examples : snapshot.feed.slice(0, 4)
  const asOf = sample ? '2025-12-31' : snapshot.asOf
  const { heading, text, fg, ink, ramp, muted, svg } = card(mode, 1280, 101 + 92 * Math.max(1, entries.length))
  const label = sample ? 'Sample data' : ''
  let body = heading('log', 'Recent activity', '$ git log --graph')
  if (sample) body += text(955, 58, 21, label, muted, { align: 'end' })
  const summary = [label, 'Recent public activity'].filter(Boolean)
  if (!entries.length) {
    const message = 'No public activity in the past year.'
    body += text(40, 132, 26, message, muted)
    summary.push(message)
  }
  entries.forEach((event, i) => {
    const [ref, message] = line(event)
    const date = relativeDate(event.at, asOf)
    const y = 122 + 92 * i
    const delay = 140 + 420 * i
    if (i) body += rect(53, y - 91, 5, 76, ramp[2], 1, motion(delay - 280, 'draw'))
    body += pixel(44, y - 20, 23, i ? ramp[2] : ink, delay)
    const tag = i ? '' : text(250, y + 35, 21, '(HEAD -> main)', ink, { bold: true })
    body += group(text(95, y, 26, ref, ink, { max: 130 }) + tag
      + text(250, y, 26, clip(message, 50), fg, { max: 785 })
      + text(i ? 250 : 450, y + 35, 22, clip(event.repo, i ? 70 : 56), muted)
      + text(1241, y, 24, date, muted, { align: 'end', max: 173 }), delay + 100)
    summary.push(`${date} — ${event.repo} (${ref}) ${message}`)
  })
  const alt = summary.join('. ')
  return { id: 'about', alt, image: svg(body, alt) }
}
