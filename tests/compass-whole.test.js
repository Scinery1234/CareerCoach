// The whole Compass for $1 on Do With Life (content/compass.js, WHOLE): steps 6 to 10 and the report,
// once, with nothing that renews. Nobody pays twice, and nobody pays for what we couldn't then open.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fakeSupabase } from './helpers/fake-supabase.js'

Object.assign(process.env, { JWT_SECRET: 'test-secret', SUPABASE_URL: 'http://supabase.test', SUPABASE_SERVICE_KEY: 'k', SUPABASE_ANON_KEY: 'k', RESEND_API_KEY: 're_test', STRIPE_SECRET_KEY: 'sk_test', ANTHROPIC_API_KEY: 'sk-ant-test', NEXT_PUBLIC_URL: 'https://app.test', FROM_EMAIL: 'hello@example.com' })
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64')
const db = globalThis.__fakeSupabase = fakeSupabase({ newpage_members: [], newpage_content: [] })
const { default: demoApi } = await import('../api/newpage/demo.js')
const { default: app } = await import('../api/newpage/app.js')
const { setStripe } = await import('../lib/newpage-stripe.js')
const { applyCheckout } = await import('../lib/newpage-payments.js')
const { readToken } = await import('../lib/newpage-auth.js')
const { coachSystem } = await import('../lib/newpage-coach.js')
const { kitEmail } = await import('../lib/newpage-kit-email.js')
const { WHOLE, FREE_STEPS } = await import('../content/compass.js')

const mails = []; let ai = 0, down = false
globalThis.fetch = async (url, o) => {
  const ok = x => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } })
  if (String(url).includes('resend')) { mails.push(JSON.parse(o.body)); return ok({ id: 'm' }) }
  assert.match(String(url), /anthropic/); ai++
  if (down) return new Response('{"error":{"message":"overloaded"}}', { status: 400 })
  return ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ title: 'Career Direction Report', sections: [{ heading: 'Where you are now', paragraphs: ['You want calm work.'], bullets: [] }] }) }] })
}
const sessions = new Map(); let made = null
setStripe({ checkout: { sessions: { create: async p => { made = p; return { url: 'https://stripe.test' } }, retrieve: async id => sessions.get(id) } } })

const DAY = 864e5
const res = () => { const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; return r }
let n = 0
async function visitor() {
  const r = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': `10.11.0.${++n}` }, body: { action: 'start', need: 'direction', website: '' } }, r)
  const s = r.body.session, id = readToken(s, 'session').sub
  return { id, row: () => db.rows('newpage_members').find(m => m.id === id), act: async b => { const x = res(); await app({ method: 'POST', headers: { authorization: `Bearer ${s}`, host: 'dowithlife.com' }, body: b }, x); return x } }
}
const pay = (v, over = {}) => { const s = { id: `cs_test_compass000000${++n}`, payment_status: 'paid', amount_total: WHOLE.price * 100, customer_details: { email: 'Buyer@Example.com' }, metadata: { kind: 'newpage_doc', memberId: v.id, doc: 'compass', brand: 'dwl' }, ...over }; sessions.set(s.id, s); return s }
const save = (v, data) => v.act({ action: 'tool_save', tool: 'compass', data })
const load = async v => (await v.act({ action: 'tool_get', tool: 'compass' })).body.data
const passes = async v => (await v.act({ action: 'me' })).body.member.demo.passes.compass
const mine = { step: 5, values: ['Calm', 'Care', 'Fun', 'Family', 'Learning'], north: 'To do work that helps people.' }

test('the checkout is one payment, with no subscription and nothing the browser can change', async () => {
  const v = await visitor()
  assert.equal((await v.act({ action: 'doc_checkout', doc: 'compass', price: 9, unit_amount: 1 })).body.url, 'https://stripe.test')
  assert.equal(made.mode, 'payment'); assert.deepEqual([made.line_items[0].price_data.unit_amount, made.line_items[0].price_data.currency], [WHOLE.price * 100, 'aud'])
  assert.equal(made.line_items[0].price_data.recurring, undefined); assert.equal(made.metadata.doc, 'compass'); assert.equal(made.customer_email, undefined)
  assert.equal(made.success_url, 'https://dowithlife.com/app?paid=compass&sid={CHECKOUT_SESSION_ID}#tools/compass'); assert.equal(made.cancel_url, 'https://dowithlife.com/app#tools/compass')
})

test('if the database couldn’t record it, nobody is sent to pay', async () => {
  const v = await visitor(), real = db.from; made = null
  db.from = t => { const q = real.call(db, t); if (t === 'newpage_usage') q.upsert = () => { throw new Error('violates check constraint "newpage_usage_kind_check"') }; return q }
  try { assert.equal((await v.act({ action: 'doc_checkout', doc: 'compass' })).code, 502); assert.equal(made, null) } finally { db.from = real }
})

test('paying opens all ten steps for 30 days, with everything they wrote still there', async () => {
  const v = await visitor(); await save(v, mine)
  await save(v, { ...mine, step: 8 }); assert.equal((await load(v)).step, FREE_STEPS, 'still shut before paying')
  assert.equal((await v.act({ action: 'compass_suggest', kind: 'ideas', compass: mine, data: {} })).code, 403)
  const s = pay(v); await applyCheckout(s); assert.equal((await applyCheckout(s)).duplicate, true)
  const r = await v.act({ action: 'doc_claim', sid: s.id })
  assert.deepEqual([r.body.paid, r.body.amountCents, r.body.passes.compass.bought], [true, 100, 1])
  assert.ok(Math.abs(new Date(v.row().access_until) - Date.now() - WHOLE.days * DAY) < 60000); assert.equal(r.body.until, v.row().access_until)
  const c = await load(v); assert.equal(c.step, FREE_STEPS); assert.deepEqual(c.values, mine.values); assert.equal(c.north, mine.north)
  await save(v, { ...c, step: 8, ideas: ['Run a community garden'], first: 'Run a community garden' })
  const later = await load(v); assert.equal(later.step, 8); assert.equal(later.first, 'Run a community garden')
  assert.notEqual((await v.act({ action: 'compass_suggest', kind: 'ideas', compass: mine, data: {} })).code, 403)
  // Asking to pay again takes nothing more.
  made = null; assert.deepEqual((await v.act({ action: 'doc_checkout', doc: 'compass' })).body, { open: true }); assert.equal(made, null)
  // The receipt says what they bought, from Do With Life, with a way back to it.
  const m = mails.filter(x => /receipt/i.test(x.subject)).at(-1)
  assert.equal([m.to].flat()[0], 'buyer@example.com'); assert.match(m.html, /all ten steps and your Career Direction Report/); assert.match(m.html, /\$1\.00 AUD/); assert.match(m.html, /\/app\?t=.+#tools\/compass/); assert.match(m.html, /Do With Life/)
})

test('a payment never shortens the time they already have', async () => {
  const v = await visitor(), far = new Date(Date.now() + 60 * DAY).toISOString(); v.row().access_until = far
  await applyCheckout(pay(v)); assert.equal(v.row().access_until, far)
})

test('it includes three reports, and a failure never uses one up', async () => {
  const v = await visitor(); await save(v, mine)
  const report = () => v.act({ action: 'doc_generate', kind: 'report', fields: {} })
  const before = ai; assert.equal((await report()).code, 403); assert.equal(ai, before); const free = v.row().demo_docs || 0
  await applyCheckout(pay(v))
  down = true; try { assert.equal((await report()).code, 502) } finally { down = false }
  for (let i = 0; i < WHOLE.reports; i++) { const r = await report(); assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(r.body.doc.kind, 'report') }
  const over = await report(); assert.deepEqual([over.code, over.body.code], [429, 'pass_used']); assert.match(over.body.error, /still here to read/)
  assert.equal((await v.act({ action: 'doc_list' })).body.docs.length, WHOLE.reports)
  assert.equal(v.row().demo_docs || 0, free, 'reports they paid for leave their free documents alone')
  // It isn't a resume or a cover letter as well.
  assert.equal((await v.act({ action: 'cover_analyse', job: 'x'.repeat(200) })).body.code, 'needs_pass')
})

test('after their free week ends they can still pay, and it opens again; nothing else does', async () => {
  const v = await visitor(); await save(v, mine); v.row().access_until = new Date(Date.now() - 1000).toISOString()
  assert.equal((await v.act({ action: 'me' })).body.code, 'demo_over'); assert.equal((await v.act({ action: 'doc_checkout', doc: 'cover' })).body.code, 'demo_over')
  assert.equal((await v.act({ action: 'doc_checkout', doc: 'compass' })).body.url, 'https://stripe.test')
  const s = pay(v); assert.equal((await v.act({ action: 'doc_claim', sid: s.id })).body.paid, true)
  assert.equal((await passes(v)).bought, 1); assert.deepEqual((await load(v)).values, mine.values)
  // And once those 30 days are over, they can open it for another 30.
  v.row().access_until = new Date(Date.now() - 1000).toISOString()
  assert.equal((await v.act({ action: 'doc_checkout', doc: 'compass' })).body.url, 'https://stripe.test')
  // A chat we no longer hold is gone: there's nothing to sell.
  v.row().demo_keep_until = new Date(Date.now() - 1000).toISOString()
  assert.equal((await v.act({ action: 'doc_checkout', doc: 'compass' })).body.code, 'demo_over')
})

test('someone else’s payment, or one that didn’t go through, opens nothing', async () => {
  const v = await visitor(), other = await visitor()
  assert.equal((await v.act({ action: 'doc_claim', sid: pay(other).id })).code, 404)
  assert.equal((await v.act({ action: 'doc_claim', sid: pay(v, { payment_status: 'unpaid' }).id })).body.paid, false)
  assert.equal((await passes(v)).bought, 0)
})

test('Skaiy says $1 on Do With Life, membership on AI Career Coach, and helps with every step once it’s open', async () => {
  const v = await visitor(), say = (m, o = {}) => coachSystem({ member: m, tasks: [], memory: [], compass: null, demo: true, where: { compassStep: 5 }, ...o })
  assert.match(say(v.row(), { dwl: true }), /are \$1, once, with nothing that renews/); assert.match(say(v.row()), /come with the membership/)
  const open = say({ ...v.row(), compass_open: true }, { dwl: true }); assert.ok(!/two halves/.test(open)); assert.match(open, /add_compass_ideas/)
})

test('the price is the same wherever it’s written', () => {
  const page = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), p = `\\$${WHOLE.price}\\b`
  for (const f of ['dwl/index.html', 'dwl/first-step.js']) assert.match(page(f), new RegExp(`All ten, and your report, are ${p}`), f)
  assert.match(page('dwl/compass/index.html'), new RegExp(`All ten steps and your report are ${p}`)); assert.match(page('terms/index.html'), new RegExp(`the whole Compass for ${p}`))
  const mail = brand => kitEmail({ need: 'direction', values: ['Calm', 'Care'], quadrant: 'explore', token: 't', link: 'l', until: new Date(), brand }).html
  assert.match(mail('dwl'), new RegExp(`they’re ${p}`)); assert.match(mail('aicc'), /come with membership/)
  // People are told about program emails where they give their address, not afterwards.
  assert.match(page('try/steps.js'), /tell you about our program now and then\. Unsubscribe any time/)
})
