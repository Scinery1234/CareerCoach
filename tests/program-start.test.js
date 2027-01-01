// The ad page for the four-week program: it says what the program really is, and the way in works.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PATHS, ADS, DEFAULT, adOf } from '../dwl/program/start/paths.js'
import { PLANS } from '../content/plans.js'
import { PROGRAM } from '../content/program-content.js'
import { route } from '../middleware.js'

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const page = read('dwl/program/start/index.html')
const text = page.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test('each path shows the program’s own four weeks', () => {
  assert.deepEqual(Object.keys(PATHS).sort(), Object.keys(PLANS).sort())
  assert.deepEqual(Object.keys(PATHS).sort(), Object.keys(PROGRAM).sort())
  for (const [k, p] of Object.entries(PATHS)) assert.deepEqual(p.weeks.map(w => w[0]), PLANS[k].map(w => w.title), k)
  // What's in the HTML before any script runs is the same as the first path.
  for (const [title, end] of PATHS[DEFAULT.path].weeks) { assert.ok(page.includes(`<h3>${title}</h3>`), title); assert.ok(page.includes(`<p>${end}</p>`), end) }
  for (const [k, p] of Object.entries(PATHS)) assert.ok(page.includes(`data-path="${k}"`) && page.includes(`>${p.tab}</button>`), k)
})

test('each ad opens its own headline and path; anything else gets the usual one', () => {
  for (const a of [...Object.values(ADS), DEFAULT]) { assert.ok(Object.hasOwn(PATHS, a.path)); assert.equal(a.h.length, 2) }
  for (const v of ['', null, undefined, 'nope', '__proto__', 'constructor']) assert.equal(adOf(v), DEFAULT)
  for (const line of DEFAULT.h) assert.ok(page.includes(line))
})

test('the price matches the join page, and every way in goes to the program', () => {
  const price = /const PRICE = \{ program: (\d+), hour: (\d+)/.exec(read('join/join.js'))
  assert.deepEqual([...new Set([...text.matchAll(/\$(\d+)/g)].map(m => m[1]))].sort(), [price[2], price[1]].sort())
  const joins = [...page.matchAll(/<a [^>]*data-go="join"[^>]*>/g)].map(m => m[0])
  assert.equal(joins.length, 4)
  for (const a of joins) assert.ok(a.includes('href="/join?plan=program"') && a.includes('data-track="cta"') && /data-place="start-\w+"/.test(a), a)
})

test('program.dowithlife.com/start is the ad page, and its buttons reach the join page with the ad’s tags', () => {
  const go = u => route(new URL(u))
  assert.deepEqual(go('https://program.dowithlife.com/start?v=paths&utm_source=meta'), { rewrite: '/dwl/program/start' })
  assert.equal(go('https://program.dowithlife.com/dwl/program/start'), null)
  assert.deepEqual(go('https://program.dowithlife.com/join?plan=program&utm_content=x'), { redirect: 'https://dowithlife.com/join?plan=program&utm_content=x' })
  assert.match(page, /name="robots" content="noindex/)
})

test('the steps it counts are ones the server takes', () => {
  const api = read('api/newpage/event.js'), js = read('dwl/program/start/start.js')
  for (const e of new Set([...js.matchAll(/'(program_\w+)'/g)].map(m => m[1]))) assert.ok(api.includes(`'${e}'`), e)
})
