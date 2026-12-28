import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import sax from 'sax'

const cards = new URL('../profile/cards/', import.meta.url)
const files = (await readdir(cards)).filter(file => file.endsWith('.svg')).sort()
const widths = { '100%': [1280], '49%': [630], '23%': [300, 302] }

// README is HTML, where img and source don't need XML closing tags.
function parsePictures(markup) {
  const parser = sax.parser(false, { lowercase: true })
  const result = []
  let picture, href
  parser.onopentag = ({ name, attributes }) => {
    if (name === 'a') href = attributes.href
    if (name === 'picture') {
      assert.ok(!picture, 'Nested picture')
      picture = { href }
    }
    if (name === 'source' || name === 'img') {
      assert.ok(picture && !picture[name], 'Expected one source and one img per picture')
      picture[name] = attributes
    }
  }
  parser.onclosetag = name => {
    if (name === 'a') href = undefined
    if (name !== 'picture') return
    result.push(picture)
    picture = undefined
  }
  parser.write(`<main>${markup}</main>`).close()
  return result
}

const pictures = parsePictures(await readFile(new URL('../README.md', import.meta.url), 'utf8'))
test('README pairs 16 light and dark cards with accessible text and responsive widths', () => {
  const referenced = []
  for (const { img, source } of pictures) {
    assert.ok(img?.alt?.trim(), 'Missing alt text')
    assert.match(img.src, /^\.\/profile\/cards\/[\w-]+-light\.svg$/)
    assert.match(source.media, /^\(prefers-color-scheme:\s*dark\)$/)
    assert.equal(source.srcset, img.src.replace(/-light\.svg$/, '-dark.svg'))
    referenced.push(img.src.split('/').pop(), source.srcset.split('/').pop())
  }
  assert.deepEqual(pictures.map(p => p.img.width), [
    '100%', '100%', '100%', '49%', '49%', '100%', '100%',
    '49%', '49%', '49%', '49%', '23%', '23%', '23%', '23%', '100%',
  ])
  assert.deepEqual(referenced.sort(), files)
  const targets = pictures.slice(7, 15).map(p => p.href)
  assert.ok(targets.every(url => /^(https:\/\/|mailto:).+/.test(url)))
  assert.equal(new Set(targets).size, 8)
})

for (const file of files) {
  test(file + ' is self-contained XML with opt-in motion', async () => {
    const parser = sax.parser(true, { strictEntities: true })
    let root, element
    let title = '', css = ''
    parser.ondoctype = () => assert.fail('Unexpected DOCTYPE')
    parser.onprocessinginstruction = ({ name }) => assert.equal(name, 'xml')
    parser.onopentag = ({ name, attributes }) => {
      if (!root) {
        assert.equal(name, 'svg')
        root = attributes
      }
      element = name
      assert.doesNotMatch(name, /^(?:.*:)?(?:script|foreignObject|image|iframe|a|set|animate\w*)$/i)
      for (const [key, value] of Object.entries(attributes)) {
        assert.doesNotMatch(key, /^(?:.*:)?(?:on\w+|src|href)$/i)
        assert.doesNotMatch(value, /url\(\s*['"]?(?!#)/i)
      }
    }
    parser.onclosetag = () => { element = undefined }
    parser.ontext = parser.oncdata = text => {
      if (element === 'title') title += text
      if (element === 'style') css += text
    }
    parser.write(await readFile(new URL(file, cards), 'utf8')).close()
    assert.equal(root.xmlns, 'http://www.w3.org/2000/svg')
    const path = './profile/cards/' + file
    const picture = pictures.find(p => p.img?.src === path || p.source?.srcset === path)
    assert.ok(widths[picture?.img.width]?.includes(Number(root.width)), 'Incorrect card width')
    assert.ok(Number(root.height) > 0)
    assert.equal(root.viewBox, ['0', '0', root.width, root.height].join(' '))
    if (file.startsWith('header-')) assert.equal(root.viewBox, '0 0 1280 420')
    assert.ok(title.trim(), 'Missing title')
    assert.match(css, /@font-face\s*\{[^}]*JetBrains Mono/)
    assert.match(css, /url\(data:font\/\w+;base64,[A-Za-z0-9+/]{100,}={0,2}\)/)
    assert.doesNotMatch(css, /@import|url\((?!data:font\/|#)|:hover/i)
    assert.match(css, /@keyframes\s+\w+/)
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^@]*animation:\s*[\w-]+\s+1[0-4]s\b[^}]*infinite/)
  })
}
