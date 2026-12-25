// "This is me": ?me=on stops Google Analytics, the Meta Pixel and track() in that browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const src = readFileSync(new URL('../track.js', import.meta.url), 'utf8')

function run(search, stored = {}, timers = []) {
  const store = { ...stored }
  const added = []
  const doc = { head: { append: s => added.push(s.src) }, body: { append() {} }, createElement: () => ({ style: {}, setAttribute() {}, remove() {} }), addEventListener() {} }
  const win = {}
  const ctx = {
    window: win, document: doc, URL, URLSearchParams, setTimeout: fn => timers.push(fn),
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

test('Meta waits until a sign-in link or checkout id is out of the address, and never collects by itself', () => {
  for (const private_ of ['?t=abc', '?done=1&sid=cs_1', '?utm_source=x&t=abc']) {
    const timers = [], { win, added } = run(private_, {}, timers)
    assert.ok(!added.some(s => /facebook/.test(s)), private_)
    timers.shift()(); assert.ok(!added.some(s => /facebook/.test(s)), 'still there, still waiting')
    win.location.search = ''; timers.shift()(); assert.ok(added.some(s => /facebook/.test(s)), 'cleaned up, so it loads')
  }
  const { win, added } = run('?utm_source=x&v=2')
  assert.ok(added.some(s => /facebook/.test(s)))
  assert.deepEqual([...win.fbq.queue[0]].slice(0, 3), ['set', 'autoConfig', false])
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

test('a sale is reported to Meta and Google once per checkout, without the checkout id', () => {
  const { win, store } = run('')
  const sent = () => win.fbq.queue.map(a => [...a]).filter(a => a[0] === 'track' && a[1] !== 'PageView')
  win.trackSale('cs_1', 'Purchase', { value: 1, currency: 'AUD', what: 'resume' })
  win.trackSale('cs_1', 'Purchase', { value: 1, currency: 'AUD', what: 'resume' })
  win.trackSale('cs_2', 'start_trial', { value: 0, currency: 'AUD' })
  assert.equal(JSON.stringify(sent().map(a => [a[1], a[2].value])), '[["Purchase",1],["StartTrial",0]]')
  const google = win.dataLayer.map(a => [...a]).filter(a => a[0] === 'event')
  assert.equal(JSON.stringify(google.map(a => [a[1], a[2].value])), '[["purchase",1],["purchase",0]]')
  assert.doesNotMatch(JSON.stringify([sent(), google]), /cs_/)
  // The thank-you page opened again.
  const again = run('', store); again.win.trackSale('cs_1', 'Purchase', { value: 1 })
  assert.equal(again.win.fbq.queue.map(a => a[1]).includes('Purchase'), false)
})

test('this browser is me: no sale is reported', () => { assert.equal(run('', { acc_me: '1' }).win.trackSale, undefined) })
