import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'

const root = new URL('../', import.meta.url)

export async function makePreview(readme) {
  const light = readme.replace(/<source [^>]+>/g, '')
  const dark = light.replaceAll('-light.svg"', '-dark.svg"')
  const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Profile preview</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#f6f8fa;color:#1f2328;font:14px system-ui,sans-serif}
  header{display:flex;align-items:center;justify-content:space-between;gap:12px;position:sticky;z-index:1;top:0;background:white;border-bottom:1px solid #d1d9e0;padding:12px max(16px,(100% - 896px)/2)}
  h1{font-size:15px;margin:0}
  nav{display:flex;gap:2px;padding:3px;border-radius:9px;background:#eff2f5}
  input{position:absolute;opacity:0}
  label{cursor:pointer;font-weight:500;padding:6px 13px;border-radius:6px}
  input:checked+label{background:white;color:#9a0b10;box-shadow:0 1px 3px #0002}
  input:focus-visible+label{outline:2px solid #e1141a}
  main{display:flex;gap:24px;padding:24px 12px;justify-content:center;align-items:start;flex-wrap:wrap}
  section{width:100%;max-width:946px;padding:min(3vw,24px);border:1px solid #d1d9e0;border-radius:12px;background:white}
  section.dark{background:#0d1117;border-color:#30363d}
  body:has(#dark:checked){background:#010409}
  body:has(#dark:checked) header{background:#0d1117;color:#f0f6fc;border-color:#30363d}
  nav{color:#222}
  body:has(#dark:checked) .light,body:has(#light:checked) .dark{display:none}
  img{vertical-align:middle;height:auto}img[width="100%"]{width:100%}img[width="49%"]{width:49%}img[width="23%"]{width:23%}
  p{margin:0 0 16px;font-size:0;text-align:center}
  p:last-child{margin-bottom:0}
  p>picture+picture img,p>a+a img{margin-left:2%}
  a{color:inherit}
  @media(max-width:540px){main{padding:10px 0}section{border:0;padding:2vw}p{margin-bottom:7px}label{padding:6px 9px}}
</style>
<header>
  <h1>Profile preview</h1>
  <nav aria-label="Theme">
    <input type="radio" name="mode" id="light"><label for="light">Light</label>
    <input type="radio" name="mode" id="dark"><label for="dark">Dark</label>
    <input type="radio" name="mode" id="both" checked><label for="both">Both</label>
  </nav>
</header>
<main>
<section class="light" aria-label="Light profile">${light}</section>
<section class="dark" aria-label="Dark profile">${dark}</section>
</main>
</html>
`
  await writeFile(new URL('preview.html', root), page)
}

if (import.meta.main) {
  await makePreview(await readFile(new URL('README.md', root), 'utf8'))
  const port = Number(process.env.PORT || 4173)
  const server = createServer(async (req, res) => {
    const path = req.url === '/' ? '/preview.html' : req.url
    try {
      if (path !== '/preview.html' && !/^\/profile\/cards\/[\w-]+\.svg$/.test(path)) throw Error()
      const bytes = await readFile(new URL(path.slice(1), root))
      res.writeHead(200, { 'Content-Type': path.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  })
  server.on('error', error => {
    if (!['EACCES','EPERM','EADDRINUSE'].includes(error.code)) throw error
    console.log(`Cannot listen (${error.code}). Open ${new URL('preview.html', root).href} directly.`)
  })
  server.listen(port, '127.0.0.1', () => console.log(`Preview at http://127.0.0.1:${port}/`))
}
