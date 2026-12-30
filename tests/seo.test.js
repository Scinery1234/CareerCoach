// What search engines see: one address per page, a sitemap for each site, and no internal files.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import middleware, { route, config } from '../middleware.js'

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const go = u => middleware(new Request(u))
const AICC = 'https://www.aicareercoach.net', DWL = 'https://dowithlife.com', PROGRAM = 'https://program.dowithlife.com'
// The file behind each public address.
const PUBLIC = {
  [`${AICC}/`]: 'index.html', [`${AICC}/book`]: 'book/index.html', [`${AICC}/privacy`]: 'privacy/index.html', [`${AICC}/terms`]: 'terms/index.html',
  [`${DWL}/`]: 'dwl/index.html', [`${DWL}/quiz`]: 'dwl/quiz/index.html',
  [`${DWL}/compass`]: 'dwl/compass/index.html', [`${PROGRAM}/`]: 'dwl/program/index.html', [`${DWL}/what-should-i-do-with-my-life`]: 'dwl/what-should-i-do-with-my-life/index.html',
  [`${DWL}/guides`]: 'dwl/guides/index.html',
  [`${DWL}/guides/what-are-my-values`]: 'dwl/guides/what-are-my-values/index.html',
  [`${DWL}/guides/career-decision-not-sure`]: 'dwl/guides/career-decision-not-sure/index.html',
  [`${DWL}/guides/should-i-change-careers`]: 'dwl/guides/should-i-change-careers/index.html',
  [`${DWL}/guides/burnout-or-wrong-job`]: 'dwl/guides/burnout-or-wrong-job/index.html',
  [`${AICC}/ai-career-coaching`]: 'ai-career-coaching/index.html',
  [`${AICC}/ai-career-coaching/ai-vs-human-career-coach`]: 'ai-career-coaching/ai-vs-human-career-coach/index.html',
  [`${AICC}/ai-career-coaching/best-ai-career-coach`]: 'ai-career-coaching/best-ai-career-coach/index.html',
  [`${AICC}/ai-career-coaching/transferable-skills`]: 'ai-career-coaching/transferable-skills/index.html'
}
const locs = f => [...read(f).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])

test('duplicate addresses move to the real one, keeping the ad tags', () => {
  for (const [from, to] of [
    ['https://www.dowithlife.com/', `${DWL}/`],
    ['https://www.dowithlife.com/quiz?utm_source=fb&fbclid=1', `${DWL}/quiz?utm_source=fb&fbclid=1`],
    ['https://www.aicareercoach.net/dwl', `${DWL}/`],
    ['https://aicareercoach.net/dwl/quiz?a=1', `${DWL}/quiz?a=1`]
  ]) {
    const r = go(from)
    assert.equal(r.status, 308, from)
    assert.equal(r.headers.get('location'), to)
    const after = route(new URL(to))
    assert.ok(!after?.moved, `${to} must not redirect again`)
  }
})

test('what a Do With Life page is served from never redirects, so it cannot loop', () => {
  for (const p of ['/', '/quiz', '/compass', '/what-should-i-do-with-my-life', '/guides', '/guides/what-are-my-values', '/robots.txt', '/sitemap.xml']) {
    assert.ok(config.matcher.includes(p) || config.matcher.some(m => m.endsWith('/:path*') && `${p}/`.startsWith(m.slice(0, -6))), p)
    const { rewrite } = route(new URL(DWL + p))
    assert.equal(route(new URL(DWL + rewrite)), null, p)
  }
})

test('the program has its own address, and everything it links to is on dowithlife.com', () => {
  assert.deepEqual(route(new URL(`${PROGRAM}/?utm_source=fb`)), { rewrite: '/dwl/program' })
  assert.equal(route(new URL(`${PROGRAM}/dwl/program`)), null, 'what it is served from never redirects')
  assert.deepEqual(route(new URL(`${PROGRAM}/robots.txt`)), { rewrite: '/dwl/robots.txt' })
  assert.equal(go(`${PROGRAM}/lib/security.js`).status, 404)
  const links = [...read('dwl/program/index.html').matchAll(/href="(\/[^"]*)"/g)].map(m => m[1].split('#')[0]).filter(l => !/\.(css|svg)$/.test(l))
  assert.ok(!links.includes('/'), 'the logo names the main site, because / here is the program')
  assert.ok(links.includes('/join?plan=program') && links.includes('/app'))
  for (const l of [...links, '/sitemap.xml', '/admin']) {
    const p = l.split('?')[0]
    assert.ok(config.matcher.includes(p) || config.matcher.some(m => m.endsWith('/:path*') && `${p}/`.startsWith(m.slice(0, -6))), `${p} is on the matcher`)
    const r = go(PROGRAM + l)
    assert.deepEqual([r.status, r.headers.get('location')], [307, DWL + l], l)
    assert.ok(!route(new URL(DWL + l))?.moved, l)
  }
  for (const from of [`${DWL}/program`, 'https://www.dowithlife.com/program', `${AICC}/dwl/program`]) {
    const r = go(`${from}?utm_source=fb`)
    assert.deepEqual([r.status, r.headers.get('location')], [308, `${PROGRAM}/?utm_source=fb`], from)
  }
  assert.deepEqual(route(new URL('https://x.vercel.app/program')), { rewrite: '/dwl/program' }, 'previews still show it')
})

test('the home page leads with the program, at the price people pay and the real old price', async () => {
  const { PRICE, WAS } = await import('../lib/newpage-pricing.js'), home = read('dwl/index.html')
  assert.equal(home.split(`href="${PROGRAM}/"`).length - 1, 5, 'top strip, menu, price, end and footer')
  const now = `$${PRICE.programCents / 100}`, was = `<span class="was"><i>was </i><s>$${WAS.programCents / 100}</s></span>`
  assert.ok(home.includes(`<b>${now}</b>${was}`) && home.includes(`Our four-week career coaching program is now ${now}</b> ${was}`))
  const program = home.indexOf('href="/join?plan=program"'), membership = home.indexOf('href="/join"')
  assert.ok(program > 0 && program < membership, 'the program comes before the $25 membership')
})

test('sign-in, sign-up and previews are left where they are', () => {
  for (const u of ['https://www.dowithlife.com/app', 'https://www.dowithlife.com/join', 'https://www.dowithlife.com/demo', 'https://x.vercel.app/dwl', `${AICC}/book`, `${AICC}/robots.txt`]) assert.equal(route(new URL(u)), null, u)
})

test('server code and internal notes are not public', () => {
  for (const h of [AICC, DWL, 'https://x.vercel.app']) assert.equal(go(`${h}/lib/security.js`).status, 404)
  assert.ok(config.matcher.includes('/lib/:path*'))
  const ignored = read('.vercelignore').split('\n')
  for (const p of ['/BRAND.md', '/docs', '/tests', '/sql', '/extension']) assert.ok(ignored.includes(p), p)
  for (const p of ['/lib', '/api', '/content', '/demo']) assert.ok(!ignored.includes(p), `${p} is needed by the live site`)
})

test('each site has its own robots.txt and sitemap', () => {
  assert.deepEqual(route(new URL(`${DWL}/robots.txt`)), { rewrite: '/dwl/robots.txt' })
  assert.deepEqual(route(new URL(`${DWL}/sitemap.xml`)), { rewrite: '/dwl/sitemap.xml' })
  assert.ok(read('robots.txt').includes(`Sitemap: ${AICC}/sitemap.xml`))
  assert.ok(read('dwl/robots.txt').includes(`Sitemap: ${DWL}/sitemap.xml`))
  for (const p of ['/robots.txt', '/sitemap.xml', '/book', '/privacy', '/terms', '/dwl', '/dwl/quiz']) assert.ok(config.matcher.includes(p), p)
})

test('every page in a sitemap exists, can be indexed and names itself as the real address', () => {
  assert.deepEqual([...locs('sitemap.xml'), ...locs('dwl/sitemap.xml')].sort(), Object.keys(PUBLIC).sort())
  for (const [url, f] of Object.entries(PUBLIC)) {
    assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f)
    const html = read(f)
    assert.equal(html.split('rel="canonical"').length, 2, f)
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), f)
    assert.ok(!/name="robots"[^>]*noindex/.test(html), f)
    assert.match(html, /<meta name="description" content="[^"]{40,}"/, f)
  }
})

test('the site details for search engines are valid and match the price on the page', () => {
  for (const f of ['index.html', 'dwl/index.html']) {
    const blocks = [...read(f).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    assert.equal(blocks.length, 1, f)
    assert.ok(JSON.parse(blocks[0][1])['@graph'].length >= 2)
  }
  for (const f of [...Object.values(PUBLIC).filter(f => /^(dwl\/guides|ai-career-coaching\/)/.test(f)), 'dwl/what-should-i-do-with-my-life/index.html', 'ai-career-coaching/index.html']) {
    const d = JSON.parse(read(f).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])
    assert.equal(d.author.legalName, 'Purposefields Inc')
  }
  assert.match(read('index.html'), /"price": "25\.00"/)
  assert.ok(read('index.html').includes('$25'))
})

test('IndexNow: the key file is public and each site only sends its own pages', async () => {
  const { KEY, payloads } = await import('../scripts/indexnow.mjs')
  assert.equal(read(`${KEY}.txt`), KEY)
  assert.ok(read('.vercelignore').split('\n').includes('/scripts'))
  const sent = payloads()
  assert.deepEqual(sent.map(p => p.host).sort(), ['dowithlife.com', 'program.dowithlife.com', 'www.aicareercoach.net'])
  for (const p of sent) {
    assert.equal(route(new URL(p.keyLocation)), null, 'the key file is served as it is')
    for (const u of p.urlList) assert.equal(new URL(u).host, p.host)
  }
  assert.deepEqual(sent.flatMap(p => p.urlList).sort(), Object.keys(PUBLIC).sort())
})
