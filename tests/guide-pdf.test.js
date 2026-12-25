// The guide PDFs: made from the pages, and the only place the author is named.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { GUIDES, author, blocks, guidePdf } from '../lib/guide-pdf.js'
import handler from '../api/newpage/guide.js'

const call = async (method, body) => {
  const r = { code: 0, h: {}, setHeader(k, v) { r.h[k.toLowerCase()] = v; return r }, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end(b) { r.body = b; return r } }
  await handler({ method, body }, r); return r
}
const page = g => (GUIDES[g].brand.dir === 'dwl' ? 'dwl' : '.') + GUIDES[g].path + '/index.html'

test('every guide makes a PDF, and its page has the button', async () => {
  for (const g of Object.keys(GUIDES)) {
    const pdf = await guidePdf(g, { name: 'Robin Example', role: 'Coach', quals: ['BA, Example University'] })
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', g)
    assert.ok(pdf.length > 20000 && pdf.length < 600000, `${g} is ${pdf.length} bytes`)
    const html = readFileSync(page(g), 'utf8')
    assert.ok(html.includes('method="post" action="/api/newpage/guide"') && html.includes(`name="g" value="${g}"`), g)
  }
})

test('the PDF keeps the guide’s words and leaves out the website’s parts', () => {
  for (const g of Object.keys(GUIDES)) {
    const b = blocks(readFileSync(page(g), 'utf8'), 'https://dowithlife.com/x')
    const text = b.flatMap(x => x.runs.map(r => r.t)).join(' ')
    assert.equal(b.filter(x => x.kind === 'h1').length, 1, g)
    assert.equal(b.filter(x => x.kind === 'lead').length, 1, g)
    assert.ok(b.some(x => x.kind === 'source'), g)
    assert.doesNotMatch(text, /JavaScript|Download|More guides|Related guides|&\w+;|<|undefined/, g)
  }
})

test('only the button can fetch it, and only for a real guide', async () => {
  assert.equal((await call('GET')).code, 405)
  assert.equal((await call('POST', { g: '../package' })).code, 404)
  assert.equal((await call('POST', { g: 'constructor' })).code, 404)
  const r = await call('POST', { g: 'what-are-my-values' })
  assert.equal(r.code, 200)
  assert.match(r.h['content-disposition'], /attachment; filename="what-are-my-values\.pdf"/)
  assert.match(r.h['x-robots-tag'], /noindex/)
})

test('the author comes from the private setting, or isn’t named', () => {
  assert.deepEqual(author('Robin Example | Coach | BA | MA'), { name: 'Robin Example', role: 'Coach', quals: ['BA', 'MA'] })
  assert.equal(author(''), null)
  const v = JSON.parse(readFileSync('vercel.json', 'utf8')).functions['api/newpage/guide.js'].includeFiles
  assert.match(v, /lib\/fonts/)
  assert.ok(existsSync('lib/fonts/inter-latin-400-normal.woff'))
})
