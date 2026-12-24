// The demo: an empty member that Skaiy opens the conversation with, memory the visitor can watch
// fill, and the way to keep it by paying. Runs the real endpoints over the in-memory database.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY ||= 're_test'; process.env.STRIPE_SECRET_KEY ||= 'sk_test'
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64')
process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
process.env.NEXT_PUBLIC_URL = 'https://app.test'

const db = fakeSupabase({ newpage_members: [], newpage_content: [] })
globalThis.__fakeSupabase = db

const { default: demoApi } = await import('../api/newpage/demo.js')
const { default: app } = await import('../api/newpage/app.js')
const { default: checkout } = await import('../api/newpage/checkout.js')
const { setStripe } = await import('../lib/newpage-stripe.js')
const { applyCheckout } = await import('../lib/newpage-payments.js')
const { keepDemoAlive, DEMO, DEMO_OPENER, demoAllowance, demoSpend } = await import('../lib/newpage-demo.js')
const { readToken, signSession } = await import('../lib/newpage-auth.js')
const { isEncrypted } = await import('../lib/newpage-crypto.js')
const { coachSystem, DEMO_INTAKE } = await import('../lib/newpage-coach.js')

let ip = 0
const res = () => { const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; return r }
async function start() { const r = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': `10.0.0.${++ip}` }, body: { action: 'start', code: '', website: '' } }, r); assert.equal(r.code, 200, JSON.stringify(r.body)); return r.body.session }
async function act(session, body) { const r = res(); await app({ method: 'POST', headers: { authorization: `Bearer ${session}` }, body }, r); return r }
async function pay(body, demo) { const r = res(); await checkout({ method: 'POST', headers: { 'x-forwarded-for': `10.1.0.${++ip}` }, body: { ...body, ...(demo ? { demo } : {}) } }, r); return r }
const memberOf = session => db.rows('newpage_members').find(m => m.id === readToken(session, 'session').sub)

test('a demo is an empty member that Skaiy opens the conversation with: no Sam, no sample data', async () => {
  const session = await start()
  const m = memberOf(session)
  assert.equal(m.source, 'demo')
  assert.equal(m.name, null)
  assert.ok(!m.quadrant && !m.answers, 'no pretend check-in result')
  assert.ok(m.email.endsWith('@' + DEMO.domain))
  assert.ok(Math.abs(new Date(m.access_until) - Date.now() - 24 * 3600e3) < 60000, 'lasts 24 hours')
  for (const t of ['newpage_tasks', 'newpage_goals', 'newpage_memory', 'newpage_progress', 'newpage_tools', 'newpage_checkins']) assert.equal(db.rows(t).filter(r => r.member_id === m.id).length, 0, t + ' starts empty')
  const msgs = db.rows('newpage_messages').filter(x => x.member_id === m.id)
  assert.equal(msgs.length, 1)
  assert.equal(msgs[0].role, 'assistant')
  assert.ok(isEncrypted(msgs[0].content), 'the opener is stored encrypted like any message')
  const me = (await act(session, { action: 'me' })).body
  assert.equal(me.messages[0].content, DEMO_OPENER)
  assert.deepEqual(me.memory, [])
  assert.deepEqual(me.member.demo.caps, { messages: 15, docs: null })
  assert.equal(me.plan, null)
  assert.match(DEMO_OPENER, /what should I call you/i)
})

test('Skaiy runs the getting-to-know-you conversation and the notes it saves are the visitor’s memory', async () => {
  const session = await start()
  const sent = []
  const origFetch = globalThis.fetch
  let round = 0
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body); sent.push(body)
    round++
    if (round === 1) return new Response(JSON.stringify({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'save_memory', input: { note: 'Is called Sam and has worked in aged care for four years.' } }] }), { status: 200 })
    return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Good to meet you, Sam. What is getting in the way of a change?' }] }), { status: 200 })
  }
  try {
    const r = await act(session, { action: 'coach', coach: 'career', message: 'Hi, I’m Sam. I’ve been in aged care for four years and I’m thinking of a change.' })
    assert.equal(r.code, 200, JSON.stringify(r.body))
    assert.deepEqual(r.body.usedTools, ['save_memory'])
    assert.deepEqual(r.body.memory.map(n => n.note), ['Is called Sam and has worked in aged care for four years.'], 'the panel’s data comes back with every reply')
    assert.equal(r.body.messages.at(-1).role, 'assistant')
    assert.equal(r.body.member.demo.messagesUsed, 1, 'one message sent counts as one, not two')
    assert.equal(memberOf(session).demo_messages, 1)
  } finally { globalThis.fetch = origFetch }
  assert.match(sent[0].system, /THIS IS A FREE DEMO/)
  assert.ok(sent[0].system.includes(DEMO_OPENER), 'Skaiy knows what it opened with')
  assert.equal(sent[0].messages[0].role, 'user', 'the API conversation starts with the visitor, not Skaiy’s opener')
  assert.ok(sent[0].tools.some(t => t.name === 'save_memory'), 'memory is on in the demo')
  assert.ok(!/check-in on the Me tab/.test(sent[0].system), 'no sending a stranger to a form')
  assert.equal(db.rows('newpage_memory').filter(x => x.member_id === memberOf(session).id).every(x => isEncrypted(x.note)), true, 'notes are encrypted at rest')
})

test('the demo prompt only applies to a demo, and says what matters', () => {
  const member = { name: '', plan_started_at: new Date().toISOString(), source: 'demo' }
  const on = coachSystem({ member, tasks: [], memory: [], demo: true })
  const off = coachSystem({ member: { ...member, source: 'tools', name: 'Ana' }, tasks: [], memory: [] })
  for (const line of DEMO_INTAKE) assert.ok(on.includes(line))
  assert.match(on, /one short question at a time/)
  assert.match(on, /not using the Compass, do not mention it/)
  assert.match(on, /never save a guess/)
  assert.match(on, /Never pressure them to join/)
  assert.ok(!off.includes('THIS IS A FREE DEMO'))
  assert.match(off, /check-in on the Me tab/, 'a normal new member is still pointed at the check-in')
})

test('Skaiy stops at the demo’s message limit', async () => {
  const session = await start()
  const id = memberOf(session).id
  for (let i = 0; i < DEMO.caps.messages; i++) await demoSpend(id, 'messages')
  assert.equal((await demoAllowance(id, 'messages')).ok, false)
  const r = await act(session, { action: 'coach', coach: 'career', message: 'one more' })
  assert.equal(r.code, 429)
  assert.equal(r.body.code, 'demo_cap')
})

test('documents have no per-visitor demo limit, and Compass suggestions use none of the allowance', async () => {
  const session = await start()
  const id = memberOf(session).id
  for (let i = 0; i < 10; i++) await demoSpend(id, 'docs')
  assert.equal((await demoAllowance(id, 'docs')).ok, true, 'ten documents in, still allowed')
  const before = memberOf(session).demo_docs
  const r = await act(session, { action: 'compass_suggest', kind: 'mixIdea', data: {}, compass: {} })
  assert.notEqual(r.body.code, 'demo_cap')
  assert.equal(memberOf(session).demo_docs, before, 'a Compass suggestion is not counted as a document')
})

test('keeping a demo alive while someone pays: extends a live demo, never an old one, never a real member', async () => {
  const s = await start(); const m = memberOf(s)
  m.access_until = new Date(Date.now() + 20 * 60000).toISOString() // 20 minutes left
  assert.equal((await keepDemoAlive(m.id)).id, m.id)
  assert.ok(new Date(m.access_until) - Date.now() > 2.9 * 3600e3, 'pushed out to about three hours')
  const old = memberOf(await start())
  old.created_at = new Date(Date.now() - 40 * 3600e3).toISOString(); old.access_until = new Date(Date.now() + 10 * 60000).toISOString()
  const before = old.access_until
  assert.ok(await keepDemoAlive(old.id))
  assert.equal(old.access_until, before, 'a demo past its keep window is not extended')
  const gone = memberOf(await start()); gone.access_until = new Date(Date.now() - 1000).toISOString()
  const over = gone.access_until
  assert.equal((await keepDemoAlive(gone.id)).id, gone.id, 'an ended chat that is still held can start the trial')
  assert.equal(gone.access_until, over, 'but it gets no more free time')
  gone.demo_keep_until = null
  assert.equal(await keepDemoAlive(gone.id), null, 'one that is not held is not revived')
  const real = { id: '99999999-9999-4999-8999-999999999999', email: 'real@x.co', source: 'tools', status: 'active', created_at: new Date().toISOString(), access_until: new Date(Date.now() + 1000).toISOString() }
  db.rows('newpage_members').push(real)
  assert.equal(await keepDemoAlive(real.id), null)
})

// ── Keeping it ──
let created = []
setStripe({ checkout: { sessions: { create: async p => { created.push(p); return { url: 'https://stripe.test/pay' } }, retrieve: async id => stripeSessions[id] } } })
const stripeSessions = {}

test('starting checkout from a demo carries the demo member into the Stripe session, and cancelling returns to Skaiy', async () => {
  const s = await start(); const id = memberOf(s).id
  const r = await pay({ action: 'start', name: 'Sam Lee', email: 'Sam@Example.com' }, s)
  assert.equal(r.code, 200, JSON.stringify(r.body))
  assert.equal(r.body.url, 'https://stripe.test/pay')
  const p = created.at(-1)
  assert.equal(p.metadata.demo_member, id)
  assert.equal(p.metadata.kind, 'newpage_tools')
  assert.equal(p.customer_email, 'sam@example.com')
  assert.equal(p.cancel_url, 'https://app.test/app#coach')
  assert.equal(p.subscription_data.metadata.demo_member, id, 'the subscription carries it too')
  const plain = await pay({ action: 'start', name: 'Ana', email: 'ana@example.com' })
  assert.equal(plain.code, 200)
  assert.ok(!('demo_member' in created.at(-1).metadata), 'an ordinary join is unchanged')
  assert.equal(created.at(-1).cancel_url, 'https://app.test/?cancelled=1')
})

test('keeping is refused for an ended demo, a forged token, or an email that already has an account', async () => {
  const s = await start(); const m = memberOf(s)
  const taken = await pay({ action: 'start', name: 'X', email: 'real@x.co' }, s)
  assert.equal(taken.code, 409); assert.equal(taken.body.code, 'email_taken')
  m.access_until = new Date(Date.now() - 1000).toISOString()
  m.demo_keep_until = null
  const ended = await pay({ action: 'start', name: 'X', email: 'new@x.co' }, s)
  assert.equal(ended.code, 400); assert.equal(ended.body.code, 'demo_over')
  const forged = await pay({ action: 'start', name: 'X', email: 'new@x.co' }, 'not.a.token')
  assert.equal(forged.code, 400)
  const notDemo = await pay({ action: 'start', name: 'X', email: 'new@x.co' }, signSession('99999999-9999-4999-8999-999999999999'))
  assert.equal(notDemo.code, 400, 'a real member’s session is not a demo to keep')
})

test('paying turns the demo member into the paid member: same member, same memory, signed straight back in', async () => {
  const s = await start(); const id = memberOf(s).id
  // The visitor talks, Skaiy saves what it learns.
  const origFetch = globalThis.fetch; let n = 0
  globalThis.fetch = async () => (++n === 1
    ? new Response(JSON.stringify({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name: 'save_memory', input: { note: 'Wants a role with school-hours shifts near Geelong.' } }] }), { status: 200 })
    : new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Noted.' }] }), { status: 200 }))
  try { await act(s, { action: 'coach', coach: 'career', message: 'I need school hours, near Geelong.' }) } finally { globalThis.fetch = origFetch }
  const keyBefore = memberOf(s).data_key
  assert.ok(keyBefore, 'the demo member has its own encryption key')

  const session = { id: 'cs_test_keepdemo000001', payment_status: 'no_payment_required', customer: 'cus_1', subscription: 'sub_1', metadata: { kind: 'newpage_tools', email: 'sam@example.com', name: 'Sam Lee', trial: '7', demo_member: id } }
  stripeSessions[session.id] = session
  const out = await applyCheckout(session)
  assert.equal(out.granted, 'sam@example.com')
  const m = memberOf(s)
  assert.equal(m.id, id, 'the very same member')
  assert.equal(m.email, 'sam@example.com'); assert.equal(m.name, 'Sam Lee'); assert.equal(m.source, 'tools')
  assert.equal(m.stripe_subscription_id, 'sub_1')
  assert.equal(m.demo_messages, 0); assert.equal(m.demo_code, null)
  assert.equal(m.data_key, keyBefore, 'same key, so the memory still opens')
  assert.ok(new Date(m.access_until) - Date.now() > 7 * 24 * 3600e3, 'trial plus a day of grace, not the 24 hours of the demo')
  assert.equal(db.rows('newpage_members').filter(x => x.email === 'sam@example.com').length, 1, 'no second member')
  // Everything Skaiy learned is still there, through the same session the visitor already holds.
  const me = (await act(s, { action: 'me' })).body
  assert.equal(me.member.demo, null, 'no longer a demo')
  assert.equal(me.member.plan, 'tools')
  assert.deepEqual(me.memory.map(x => x.note), ['Wants a role with school-hours shifts near Geelong.'])
  assert.equal(me.messages.length, 3, 'Skaiy’s opener and the conversation so far')
  // The page they land on after Stripe signs them in as that member.
  const c = res(); await checkout({ method: 'POST', headers: { 'x-forwarded-for': '10.2.0.1' }, body: { action: 'claim', sid: session.id } }, c)
  assert.equal(c.code, 200, JSON.stringify(c.body))
  assert.equal(readToken(c.body.session, 'session').sub, id)
})

test('if the demo was swept before payment, they simply join as a new member', async () => {
  const session = { id: 'cs_test_swept00000001', payment_status: 'no_payment_required', customer: 'cus_2', subscription: 'sub_2', metadata: { kind: 'newpage_tools', email: 'late@example.com', name: 'Late', trial: '7', demo_member: '12345678-1234-4234-8234-123456789012' } }
  const out = await applyCheckout(session)
  assert.equal(out.granted, 'late@example.com')
  const m = db.rows('newpage_members').find(x => x.email === 'late@example.com')
  assert.equal(m.source, 'tools')
  assert.notEqual(m.id, '12345678-1234-4234-8234-123456789012')
})

test('a converted member is never swept, and an unconverted demo past its time is', async () => {
  const { sweepDemos } = await import('../lib/newpage-demo.js')
  const keep = db.rows('newpage_members').find(m => m.email === 'sam@example.com'); keep.access_until = new Date(Date.now() - 1000).toISOString() // even if their date were somehow behind them
  const stale = memberOf(await start()); stale.access_until = new Date(Date.now() - 1000).toISOString(); stale.demo_keep_until = null
  const held = memberOf(await start()); held.access_until = stale.access_until
  const done = memberOf(await start()); done.access_until = stale.access_until; done.demo_keep_until = stale.access_until
  const removed = await sweepDemos()
  assert.ok(removed >= 1)
  assert.ok(db.rows('newpage_members').some(m => m.id === keep.id), 'the paid member stays')
  assert.ok(!db.rows('newpage_members').some(m => m.id === stale.id), 'the expired demo goes')
  assert.ok(db.rows('newpage_members').some(m => m.id === held.id), 'a free chat is kept for its 90 days')
  assert.ok(!db.rows('newpage_members').some(m => m.id === done.id), 'and deleted after them')
})

test('the demo does not start while Skaiy is switched off, and says so instead of opening a dead chat', async () => {
  const key = process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_API_KEY
  const before = db.rows('newpage_members').length
  try {
    const info = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.1' }, body: { action: 'info' } }, info)
    assert.equal(info.body.available, false)
    const r = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.2' }, body: { action: 'start', code: '', website: '' } }, r)
    assert.equal(r.code, 503)
    assert.equal(r.body.code, 'unavailable')
    assert.match(r.body.error, /Skaiy isn’t switched on yet/)
    assert.equal(db.rows('newpage_members').length, before, 'no member was created')
  } finally { process.env.ANTHROPIC_API_KEY = key }
  const ok = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': '10.9.0.3' }, body: { action: 'info' } }, ok)
  assert.equal(ok.body.available, true)
})

// ── Free chats from /try ──
const { DEMO_NEEDS } = await import('../lib/newpage-demo-config.js')
const { signChatLink } = await import('../lib/newpage-auth.js')
const { default: authApi } = await import('../api/newpage/auth.js')
const jwt = (await import('jsonwebtoken')).default
async function demoCall(body) { const r = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': `10.2.0.${++ip}` }, body }, r); return r }
async function adminGet(query, token = jwt.sign({ email: 'a@b.c' }, 'test-secret')) { const r = res(); await demoApi({ method: 'GET', headers: { authorization: `Bearer ${token}` }, query }, r); return r }

test('a tap on /try opens Skaiy on that problem, with the tap as the first message', async () => {
  for (const need of Object.keys(DEMO_NEEDS)) {
    const s = (await demoCall({ action: 'start', need, source: { utm_content: 'p1', evil: 'x' } })).body.session
    const me = (await act(s, { action: 'me', home: true })).body
    assert.equal(me.coach, DEMO_NEEDS[need].coach)
    assert.deepEqual(me.messages.map(m => m.role), ['user', 'assistant'])
    assert.equal(me.messages[1].content, DEMO_NEEDS[need].opener)
    assert.equal(me.member.demo.need, need)
    const m = memberOf(s)
    assert.deepEqual(m.demo_source, { brand: 'aicc', utm_content: 'p1' })
    const prompt = coachSystem({ member: m, tasks: [], memory: [], compass: null, coach: me.coach, demo: true })
    assert.ok(prompt.includes(DEMO_NEEDS[need].lead)); assert.ok(prompt.includes('may read free chats'))
  }
  const odd = (await demoCall({ action: 'start', need: 'constructor' })).body.session
  assert.equal(memberOf(odd).demo_need, null)
})

test('the private reader opens free chats only: never members, older demos or without the admin sign-in', async () => {
  const s = (await demoCall({ action: 'start', need: 'job' })).body.session; const m = memberOf(s)
  const ok = await adminGet({ chat: m.id })
  assert.equal(ok.body.messages[1].text, DEMO_NEEDS.job.opener)
  assert.ok((await adminGet({})).body.chats.some(c => c.id === m.id))
  assert.equal((await adminGet({ chat: m.id }, s)).code, 401, 'a visitor’s own session is not an admin')
  m.demo_keep_until = null
  assert.equal((await adminGet({ chat: m.id })).code, 404)
  assert.ok(!(await adminGet({})).body.chats.some(c => c.id === m.id))
  m.demo_keep_until = new Date(Date.now() + 1e9).toISOString(); m.source = 'tools'
  assert.equal((await adminGet({ chat: m.id })).code, 404, 'once they join, it is private')
  m.source = 'demo'
})

test('the emailed link opens a free chat, and never a member’s account', async () => {
  const s = (await demoCall({ action: 'start', need: 'other' })).body.session; const m = memberOf(s)
  const open = async () => { const r = res(); await authApi({ method: 'POST', headers: { 'x-forwarded-for': `10.3.0.${++ip}` }, body: { action: 'verify', token: signChatLink(m.id) } }, r); return r }
  assert.equal(readToken((await open()).body.session, 'session').sub, m.id)
  m.source = 'tools'
  assert.equal((await open()).code, 401)
  m.source = 'demo'
  assert.equal((await demoCall({ action: 'save_email', token: s, email: 'nope' })).code, 400)
  assert.equal((await demoCall({ action: 'save_email', token: 'forged', email: 'a@b.co' })).code, 400)
})

const { directionsFor, PICKS, cleanPicks } = await import('../content/directions.js')
const { cleanJobAd } = await import('../lib/newpage-jobad.js')
const { signJobAd } = await import('../lib/newpage-auth.js')

test('after a setback, CBT opens when they choose it, and the focus leads the chat', async () => {
  const s = (await demoCall({ action: 'start', need: 'recover', source: { focus: 'cbt' } })).body.session
  const me = (await act(s, { action: 'me', home: true })).body
  assert.equal(me.coach, 'cbt'); assert.match(me.messages[1].content, /thought that keeps coming back/)
  const prompt = coachSystem({ member: memberOf(s), tasks: [], memory: [], compass: null, coach: 'cbt', demo: true })
  assert.ok(prompt.includes('save_card')); assert.ok(!prompt.includes('what to call them'), 'no background interview')
  const charge = coachSystem({ member: { ...memberOf(s), demo_source: {} }, tasks: [], memory: [], compass: null, coach: 'charge', demo: true })
  assert.ok(charge.includes('9 or 10')); assert.ok(!charge.includes('save_card'))
})

test('five values give three directions, and come along into the free Compass', async () => {
  const { VALUES, VALUE_TAGS, cleanValues, directionsForValues } = await import('../content/values.js')
  const { PICKS } = await import('../content/directions.js')
  assert.equal(VALUES.length, 45)
  for (const t of Object.values(VALUE_TAGS).flat()) assert.ok(PICKS.some(p => p.v === t), t)
  for (const top of VALUES) {
    const five = [top, ...VALUES.filter(v => v !== top).slice(0, 4)]
    const d = directionsForValues(five)
    assert.equal(d.length, 3)
    assert.ok(d.some(x => x.fits.includes(top)) && d.every(x => x.fits.length), top)
  }
  for (const bad of [null, ['Calm'], ['Calm', 'Calm', 'Care', 'Fun', 'Home'], ['Calm', 'Care', 'Fun', 'Home', 'toString'], ['Calm', 'Care', 'Fun', 'Home', 7]]) assert.equal(cleanValues(bad), null)

  const five = ['Nature', 'Peace', 'Learning', 'Family', 'Fun']
  const s = (await demoCall({ action: 'start', need: 'direction', source: { values: five } })).body.session
  assert.ok(s)
  const c = (await act(s, { action: 'tool_get', tool: 'compass' })).body.data
  assert.deepEqual(c.values, five)
  assert.deepEqual(c.ideas, directionsForValues(five).map(d => d.title))
})

test('any three picks give three directions that keep something they picked', async () => {
  const v = PICKS.map(p => p.v)
  for (let a = 0; a < v.length; a++) for (let b = a + 1; b < v.length; b++) for (let c = b + 1; c < v.length; c++) {
    const d = directionsFor([v[a], v[b], v[c]])
    assert.equal(new Set(d.map(x => x.title)).size, 3)
    assert.ok(d.every(x => x.fits.length >= 1) && d[0].fits.length >= 2, [v[a], v[b], v[c]].join())
  }
  assert.equal(cleanPicks(['people', 'people', 'calm']), null); assert.equal(cleanPicks(['people', 'calm', 'x']), null)
  const s = (await demoCall({ action: 'start', need: 'direction', source: { picks: ['people', 'calm', 'making'] } })).body.session
  const cp = (await act(s, { action: 'tool_get', tool: 'compass' })).body
  assert.deepEqual((cp.data || cp).values, ['Teamwork', 'Calm', 'Creativity']); assert.equal((cp.data || cp).ideas.length, 3)
  const me = (await act(s, { action: 'me', home: true })).body
  assert.deepEqual(me.member.demo.starters, ['People', 'Calm and quiet', 'Making things'])
})

test('a pasted job ad is read once per message allowance, and only our own reading can be emailed', async () => {
  const AD = 'Operations Manager, Harbour Community. '.repeat(6)
  const good = { is_job_ad: true, role: 'Operations Manager', company: 'Harbour', wants: [{ want: 'Runs several projects', why: 'first' }, { want: 'Reports budgets', why: '' }, { want: 'Leads a team https://evil.example', why: '<b>x</b>' }] }
  assert.equal(cleanJobAd(good).wants[2].want, 'Leads a team'); assert.equal(cleanJobAd({ ...good, is_job_ad: false }), null)
  const s = (await demoCall({ action: 'start', need: 'job' })).body.session
  assert.equal((await demoCall({ action: 'job_ad', token: s, ad: 'https://seek.com.au/1' })).code, 400)
  assert.equal((await demoCall({ action: 'job_ad', token: 'forged', ad: AD })).code, 400)
  const real = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(good) }] }), { status: 200 })
  try {
    const r = await demoCall({ action: 'job_ad', token: s, ad: AD })
    assert.equal(r.body.title, 'Operations Manager at Harbour'); assert.equal(memberOf(s).demo_messages, 1)
    assert.deepEqual(readToken(r.body.made, 'jobad').ad.wants.map(w => w.want), ['Runs several projects', 'Reports budgets', 'Leads a team'])
  } finally { globalThis.fetch = real }
  assert.match((await act(s, { action: 'me', home: true })).body.messages.at(-1).content, /Reports budgets/)
  const { planEmail } = await import('../lib/newpage-emails.js')
  const mail = planEmail({ name: '', quadrant: 'launch', answers: { need: 'job' }, personal: {}, token: 't', brand: 'dwl', made: { kind: 'job', ...cleanJobAd(good) } })
  assert.match(mail.subject, /What Harbour wants most/); assert.ok(mail.html.includes('Runs several projects'))
  assert.equal(readToken(signJobAd(good), 'session'), null, 'a job ad token opens nothing')
})

test('the job hunt asks which part, and each part opens its own help', async () => {
  const open = async (focus, need = 'job') => { const s = (await demoCall({ action: 'start', need, source: { focus } })).body.session; return { s, m: memberOf(s), me: (await act(s, { action: 'me', home: true })).body } }
  for (const [focus, said, opener] of [['resume', /my resume/, /resume working/], ['apply', /applications/, /hear nothing back/], ['cover', /cover letters/, /real example/], ['interview', /interviews/, /one question at a time/]]) {
    const { m, me } = await open(focus)
    assert.equal(m.demo_source.focus, focus); assert.equal(me.coach, 'career'); assert.equal(me.member.demo.focus, focus)
    assert.match(me.messages[0].content, said); assert.match(me.messages[1].content, opener)
    assert.deepEqual(me.member.features, focus === 'cover' ? ['cover'] : [], focus)
  }
  const prompt = m => coachSystem({ member: m, tasks: [], memory: [], compass: null, coach: 'career', demo: true })
  const iv = prompt((await open('interview')).m)
  assert.ok(iv.includes('mock interview') && iv.includes('may read free chats')); assert.ok(!iv.includes('what to call them'), 'practice, not a background interview')
  assert.ok(prompt((await open('apply')).m).includes('just before they stop'))
  // Both writers open for everyone, and ask free visitors to pay before anything is written.
  const cover = await open('cover'), resume = await open('resume')
  for (const v of [cover, resume]) assert.equal((await act(v.s, { action: 'cover_analyse', job: 'x' })).body.code, 'needs_pass')
  for (const [focus, need] of [['cover', 'start'], ['constructor', 'job'], ['cbt', 'job'], ['cover', 'constructor']]) assert.equal((await open(focus, need)).m.demo_source.focus, undefined, focus + need)
})
