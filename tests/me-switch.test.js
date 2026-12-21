// "This is me": ?me=on stops Google Analytics, the Meta Pixel and track() in that browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const src = readFileSync(new URL('../track.js', import.meta.url), 'utf8')

function run(search, stored = {}) {
  const store = { ...stored }
  const added = []
  const doc = { head: { append: s => added.push(s.src) }, body: { append() {} }, createElement: () => ({ style: {}, setAttribute() {}, remove() {} }), addEventListener() {} }
  const win = {}
  const ctx = {
    window: win, document: doc, URL, URLSearchParams, setTimeout,
    location: { href: 'https://www.dowithlife.com/' + search, search, hostname: 'www.dowithlife.com' },
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v) }, removeItem: k => { delete store[k] } },
    sessionStorage: { getItem: () => null, setItem() {} }
  }
  win.window = win
  vm.runInNewContext(src, Object.assign(win, ctx))
  return { win, store, added }
}

test('a normal visit loads Google Analytics and the Pixel', () => {
  const { win, added } = run('')
  assert.ok(added.some(s => /googletagmanager/.test(s)))
  assert.ok(win.fbq)
  assert.notEqual(win.ACC_ME, true)
})

test('?me=on remembers this browser and loads no tracking', () => {
  const { win, store, added } = run('?me=on')
  assert.equal(store.acc_me, '1')
  assert.equal(added.length, 0)
  assert.equal(win.fbq, undefined)
  assert.equal(win.ACC_ME, true)
  assert.doesNotThrow(() => win.track('cta'))
})

test('a remembered browser stays hidden; ?me=off counts it again', () => {
  assert.equal(run('', { acc_me: '1' }).added.length, 0)
  const off = run('?me=off', { acc_me: '1' })
  assert.equal(off.store.acc_me, undefined)
  assert.ok(off.added.length > 0)
})
