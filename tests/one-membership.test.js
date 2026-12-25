// One person, one account, one membership: joining twice, two tabs, coming back, and links to a free chat.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY ||= 're_test'; process.env.STRIPE_SECRET_KEY ||= 'sk_test'; process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64'); process.env.NEXT_PUBLIC_URL = 'https://app.test'; process.env.FROM_EMAIL ||= 'hello@example.com'
const db = globalThis.__fakeSupabase = fakeSupabase({ newpage_members: [], newpage_content: [], newpage_payments: [], newpage_leads: [], clients: [] })
const mails = [], realFetch = globalThis.fetch
globalThis.fetch = async (url, o) => (String(url).startsWith('https://api.resend.com') ? (mails.push(JSON.parse(o.body)), new Response('{"id":"m"}', { status: 200, headers: { 'Content-Type': 'application/json' } })) : realFetch(url, o))

const { default: demoApi } = await import('../api/newpage/demo.js')
const { default: app } = await import('../api/newpage/app.js')
const { default: authApi } = await import('../api/newpage/auth.js')
const { default: checkout } = await import('../api/newpage/checkout.js')
const { default: leadApi } = await import('../api/newpage/lead.js')
const { applyCheckout } = await import('../lib/newpage-payments.js')
const { setStripe } = await import('../lib/newpage-stripe.js')
const { readToken, signSession, signChatLink, signMagic } = await import('../lib/newpage-auth.js')

const ended = [], sessions = {}; let n = 0, ip = 0, stripeDown = false
setStripe({
  checkout: { sessions: { create: async () => ({ url: 'https://stripe.test/pay' }), retrieve: async id => sessions[id] } },
  subscriptions: { cancel: async id => { if (stripeDown) throw new Error('down'); if (ended.includes(id)) throw Object.assign(new Error('gone'), { code: 'resource_missing' }); ended.push(id) } },
  billingPortal: { configurations: { list: async () => ({ data: [] }), create: async () => ({ id: 'bpc' }) }, sessions: { create: async () => ({ url: 'https://stripe.test/billing' }) } }
})
const call = async (fn, body, headers = {}) => { const r = { code: 200, body: null, setHeader() {}, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; await fn({ method: 'POST', headers: { 'x-forwarded-for': `10.7.${ip >> 8}.${++ip & 255}`, ...headers }, socket: {}, body }, r); return r }
const act = (session, body) => call(app, body, { authorization: `Bearer ${session}` })
const start = async extra => (await call(demoApi, { action: 'start', ...extra })).body.session
const row = email => db.rows('newpage_members').find(m => m.email === email)
const idOf = s => readToken(s, 'session').sub
const byId = id => db.rows('newpage_members').find(m => m.id === id)
const daysLeft = m => (new Date(m.access_until) - Date.now()) / 864e5
// What Stripe hands over when someone finishes its page.
const paid = (email, extra = {}, meta = {}) => { const id = `cs_test_${String(++n).padStart(14, '0')}`; return (sessions[id] = { id, created: Math.floor(Date.now() / 1000) - 30, payment_status: 'no_payment_required', customer: `cus_${n}`, subscription: `sub_${n}`, metadata: { kind: 'newpage_tools', email, name: 'Sam', trial: '7', ...meta }, ...extra }) }
const claim = s => call(checkout, { action: 'claim', sid: s.id })
const join = (email, extra) => call(checkout, { action: 'start', name: 'Sam', email, ...extra })

test('a free chat never takes an email or a tester’s name from the request', async () => {
  db.rows('newpage_demo_codes').push({ code: 'TESTER:t@example.com', label: 'not started', uses: 0, active: true })
  const s = await start({ need: 'direction', demoEmail: 'person@example.com', testerEmail: 't@example.com' })
  assert.match(byId(idOf(s)).email, /@demo\.newpage\.invalid$/); assert.equal(row('person@example.com'), undefined)
  assert.equal(db.rows('newpage_demo_codes')[0].uses, 0)
})

test('one that already holds an email lets go of it when the person joins, and opens nothing of theirs', async () => {
  const s = await start(); byId(idOf(s)).email = 'held@example.com'
  // Signing in with that email doesn't open it either.
  const sent = mails.length; await call(authApi, { action: 'request', email: 'held@example.com' }); assert.equal(mails.length, sent)
  assert.equal((await call(authApi, { action: 'verify', token: signMagic('held@example.com') })).code, 403)
  await applyCheckout(paid('held@example.com'))
  const m = row('held@example.com')
  assert.notEqual(m.id, idOf(s)); assert.equal(m.source, 'tools'); assert.equal(byId(idOf(s)).source, 'demo')
  assert.ok((await act(s, { action: 'me' })).body.member.demo, 'still only the free chat')
  // The same when the person joins from their own free chat: they keep that one.
  const planted = await start(), own = await start(); byId(idOf(planted)).email = 'own@example.com'
  await applyCheckout(paid('own@example.com', {}, { demo_member: idOf(own) }))
  assert.equal(row('own@example.com').id, idOf(own)); assert.equal(byId(idOf(planted)).source, 'demo')
})

test('the emailed link to a free chat stops working once it becomes a paid account; their own browser carries on', async () => {
  const own = await start(), id = idOf(own)
  const viaLink = (await call(authApi, { action: 'verify', token: signChatLink(id) })).body.session
  assert.equal((await act(viaLink, { action: 'me' })).code, 200, 'works while it is a free chat')
  await applyCheckout(paid('link@example.com', {}, { demo_member: id }))
  const r = await act(viaLink, { action: 'me' }); assert.equal(r.code, 401); assert.equal(r.body.code, 'signed_out')
  assert.equal((await call(authApi, { action: 'verify', token: signChatLink(id) })).code, 401)
  assert.equal((await act(own, { action: 'me' })).code, 200)
})

test('joining again with a membership: no second payment page, and a second one already open is stopped', async () => {
  const late = paid('twice@example.com')
  await applyCheckout(paid('twice@example.com')); const m = row('twice@example.com'), sub = m.stripe_subscription_id
  m.access_until = new Date(Date.now() + 27 * 864e5).toISOString()
  const again = await join('Twice@Example.com'); assert.equal(again.code, 409); assert.equal(again.body.code, 'email_taken')
  const mailed = mails.length, r = await claim(late)
  assert.equal(r.body.already, true); assert.equal(r.body.session, undefined, 'whoever paid is not signed in')
  assert.deepEqual([ended.includes(late.subscription), m.stripe_subscription_id, Math.round(daysLeft(m)), mails.length], [true, sub, 27, mailed])
  // Paid for, not a trial: the month is added.
  const full = paid('twice@example.com', { payment_status: 'paid', amount_total: 2500 }); await applyCheckout(full)
  assert.equal(Math.round(daysLeft(m)), 57); assert.equal(m.stripe_subscription_id, sub); assert.ok(ended.includes(full.subscription))
  await applyCheckout(full); assert.equal(Math.round(daysLeft(m)), 57, 'once')
})

test('if Stripe can’t stop the second one, it is tried again when Stripe sends the message again', async () => {
  await applyCheckout(paid('retry@example.com')); const second = paid('retry@example.com')
  stripeDown = true; await assert.rejects(applyCheckout(second)); stripeDown = false
  assert.ok((await applyCheckout(second)).already); assert.ok(ended.includes(second.subscription))
})

test('paying for one free chat in two tabs leaves one membership', async () => {
  const s = await start(), a = paid('tabs@example.com', {}, { demo_member: idOf(s) }), b = paid('tabs@example.com', {}, { demo_member: idOf(s) })
  await applyCheckout(a); await applyCheckout(b)
  assert.equal(row('tabs@example.com').stripe_subscription_id, a.subscription); assert.ok(ended.includes(b.subscription) && !ended.includes(a.subscription))
})

test('joining never shortens access someone already had', async () => {
  const add = (email, until) => db.rows('newpage_members').push({ id: randomBytes(16).toString('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*/, '$1-$2-4$3-8$4-$5'), email, source: 'scholarship', status: 'active', created_at: new Date(Date.now() - 6e4).toISOString(), access_until: until })
  add('pass@example.com', new Date(Date.now() + 20 * 864e5).toISOString()); add('forever@example.com', null); add('short@example.com', new Date(Date.now() + 864e5).toISOString())
  for (const e of ['pass@example.com', 'forever@example.com', 'short@example.com']) assert.equal((await join(e)).code, 200, 'they can still choose to pay')
  // Someone else's payment never signs them in to an account that was there before it.
  for (const e of ['pass@example.com', 'forever@example.com', 'short@example.com']) assert.equal((await claim(paid(e))).body.session, undefined, e)
  assert.equal(Math.round(daysLeft(row('pass@example.com'))), 20); assert.equal(row('forever@example.com').access_until, null); assert.equal(Math.round(daysLeft(row('short@example.com'))), 8)
})

test('coming back after access ended works, and ends the subscription Stripe was still trying', async () => {
  const first = paid('back@example.com'); await applyCheckout(first); const m = row('back@example.com')
  m.access_until = new Date(Date.now() - 864e5).toISOString()
  assert.equal((await join('back@example.com')).code, 200)
  const second = paid('back@example.com'); await applyCheckout(second)
  assert.equal(m.stripe_subscription_id, second.subscription); assert.ok(ended.includes(first.subscription) && !ended.includes(second.subscription)); assert.equal(Math.round(daysLeft(m)), 8)
})

test('a new member is signed straight in, but only soon after paying', async () => {
  const s = paid('new@example.com'); assert.ok((await claim(s)).body.session)
  const old = paid('old@example.com', { created: Math.floor(Date.now() / 1000) - 30 * 86400 }, { demo_member: idOf(await start()) })
  assert.equal((await claim(old)).body.session, undefined)
})

test('when a payment fails and access ends, they can still change their card or join again', async () => {
  await applyCheckout(paid('card@example.com')); const m = row('card@example.com'), s = signSession(m.id)
  m.access_until = new Date(Date.now() - 864e5).toISOString()
  const me = await act(s, { action: 'me' }); assert.equal(me.code, 403); assert.deepEqual([me.body.code, me.body.card, me.body.join], ['expired', true, true])
  const bill = await act(s, { action: 'billing_portal' }); assert.equal(bill.code, 200, JSON.stringify(bill.body)); assert.equal(bill.body.url, 'https://stripe.test/billing')
  assert.equal((await act(s, { action: 'coach', message: 'hi' })).code, 403, 'nothing else opens')
})

test('visits to the home page don’t use up the room to pay', async () => {
  const from = { 'x-forwarded-for': '10.99.0.1' }
  for (let i = 0; i < 200; i++) assert.equal((await call(checkout, { action: 'quote' }, from)).code, 200)
  assert.equal((await call(checkout, { action: 'start', name: 'A', email: 'crowd@example.com' }, from)).code, 200)
})

test('at most three plan emails a day to one address, and the kit still opens', async () => {
  const before = mails.length
  for (let i = 0; i < 5; i++) { const r = await call(leadApi, { token: await start({ need: 'start' }), answers: { need: 'start' }, email: 'many@example.com', optIn: true, brand: 'aicc' }); assert.equal(r.code, 200); if (i > 2) assert.equal(r.body.mailed, false) }
  assert.equal(mails.length - before, 3)
})
