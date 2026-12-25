// The Compass in two halves: an email opens steps 1 to 5, membership opens steps 6 to 10 and the
// Career Direction Report. The lock is on the server, and nothing anyone wrote is ever lost by it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY ||= 're_test'; process.env.STRIPE_SECRET_KEY ||= 'sk_test'; process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64')
process.env.NEXT_PUBLIC_URL = 'https://app.test'

const db = fakeSupabase({ newpage_members: [], newpage_content: [] })
globalThis.__fakeSupabase = db

const { default: demoApi } = await import('../api/newpage/demo.js')
const { default: app } = await import('../api/newpage/app.js')
const { default: checkout } = await import('../api/newpage/checkout.js')
const { setStripe } = await import('../lib/newpage-stripe.js')
const { readToken } = await import('../lib/newpage-auth.js')
const { TEST_DEMO, DEMO_NEEDS } = await import('../lib/newpage-demo-config.js')
const { coachSystem } = await import('../lib/newpage-coach.js')
const { COMPASS_STEP_NAMES, COMPASS_TASKS } = await import('../lib/newpage-tools.js')
const { FREE_STEPS, NEXT_STEPS } = await import('../content/compass.js')

const paid = []
setStripe({ checkout: { sessions: { create: async p => { paid.push(p); return { url: 'https://stripe.test/pay' } } } } })

let ip = 0
const res = () => { const r = { code: 200, body: null, setHeader() { return r }, status(c) { r.code = c; r.statusCode = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; r.statusCode = 200; return r }
async function visitor() {
  const r = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': `10.7.0.${++ip}` }, body: { action: 'start', need: 'direction', website: '' } }, r)
  assert.equal(r.code, 200, JSON.stringify(r.body)); const s = r.body.session
  return { s, m: db.rows('newpage_members').find(m => m.id === readToken(s, 'session').sub), act: async body => { const q = res(); await app({ method: 'POST', headers: { authorization: `Bearer ${s}` }, body }, q); return q } }
}
const save = (v, data) => v.act({ action: 'tool_save', tool: 'compass', data })
const load = async v => (await v.act({ action: 'tool_get', tool: 'compass' })).body.data
const join = (v, body) => { const r = res(); return checkout({ method: 'POST', headers: { 'x-forwarded-for': `10.8.0.${++ip}` }, body: { action: 'start', demo: v.s, ...body } }, r).then(() => r) }
const LATER = { ideas: ['An idea of theirs'], first: 'An idea of theirs', plan: { text: '' }, actions: [] }

test('the free half ends where the later steps begin', () => {
  assert.equal(FREE_STEPS, 5)
  assert.deepEqual(NEXT_STEPS.map(([n]) => n), COMPASS_STEP_NAMES.slice(FREE_STEPS))
  assert.deepEqual(Object.keys(COMPASS_TASKS).sort(), ['ideas', 'mixIdea', 'plan', 'steps'], 'every suggestion belongs to steps 6 to 10; a new one needs a decision about who gets it')
})

test('a free visitor works through steps 1 to 5 and is held at the door to step 6', async () => {
  const v = await visitor()
  assert.equal((await v.act({ action: 'me' })).body.member.demo.free, true)
  await save(v, { step: 3, values: ['Calm', 'Care', 'Fun', 'Family', 'Learning'], north: 'To do work that helps people.' })
  let c = await load(v); assert.equal(c.step, 3); assert.equal(c.north, 'To do work that helps people.')
  // Asking for a later step, or sending what belongs to one, changes nothing.
  const r = await save(v, { ...c, step: 9, ...LATER })
  assert.equal(r.code, 200); c = await load(v)
  assert.equal(c.step, FREE_STEPS); assert.deepEqual(c.ideas, []); assert.equal(c.first, ''); assert.deepEqual(c.values.slice(0, 2), ['Calm', 'Care'])
})

test('suggestions for the later steps and the report are refused, kindly, without calling the AI', async () => {
  const v = await visitor(), real = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('the AI was called') }
  try {
    for (const kind of Object.keys(COMPASS_TASKS)) { const r = await v.act({ action: 'compass_suggest', kind, data: {}, compass: {} }); assert.equal(r.code, 403, kind); assert.equal(r.body.code, 'members'); assert.match(r.body.error, /free for 7 days, then \$25 a month/) }
    const r = await v.act({ action: 'doc_generate', kind: 'report', fields: {} }); assert.equal(r.code, 403); assert.equal(r.body.code, 'members')
  } finally { globalThis.fetch = real }
})

test('members and testers have all ten steps, and joining opens step 6 with everything still there', async () => {
  const t = await visitor(); t.m.demo_code = TEST_DEMO.marker
  assert.equal((await t.act({ action: 'me' })).body.member.demo.free, false)
  await save(t, { step: 6, ...LATER }); assert.equal((await load(t)).step, 6); assert.deepEqual((await load(t)).ideas, LATER.ideas)

  // Someone whose Compass went further than this before the split: held at the door, nothing deleted.
  const v = await visitor(); v.m.demo_code = TEST_DEMO.marker
  await save(v, { step: 7, north: 'Old words', ...LATER }); v.m.demo_code = null
  let c = await load(v); assert.equal(c.step, FREE_STEPS)
  await save(v, { ...c, ideas: [], first: '', north: 'New words' })
  v.m.source = 'tools' // what joining does (lib/newpage-payments.js)
  c = await load(v)
  assert.equal(c.step, FREE_STEPS); assert.equal(c.north, 'New words'); assert.deepEqual(c.ideas, LATER.ideas); assert.equal(c.first, LATER.first)
  await save(v, { ...c, step: 6 }); assert.equal((await load(v)).step, 6)
})

test('Skaiy knows where the free half ends, and cannot add ideas for a free visitor', async () => {
  const v = await visitor(), prompt = (member, where) => coachSystem({ member, tasks: [], memory: [], compass: null, demo: member.source === 'demo', where })
  const free = prompt(v.m, { compassStep: 2 })
  assert.match(free, /Steps 1 to 5 are free/); assert.match(free, /do not hand them a list of careers/); assert.ok(!/add_compass_ideas/.test(free))
  assert.match(prompt(v.m, { compassStep: 5 }), /They have finished steps 1 to 5/)
  assert.match(DEMO_NEEDS.direction.lead, /Never suggest a career, job, field or direction yourself/)
  const member = prompt({ ...v.m, source: 'tools' }, { compassStep: 5 })
  assert.ok(!/two halves/.test(member)); assert.match(member, /add_compass_ideas/)

  const real = globalThis.fetch; let tools
  globalThis.fetch = async (url, o) => { tools = JSON.parse(o.body).tools.map(t => t.name); return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hi.' }] }), { status: 200 }) }
  try {
    await v.act({ action: 'coach', coach: 'career', message: 'hello' }); assert.ok(!tools.includes('add_compass_ideas') && tools.includes('add_compass_strengths'))
    v.m.source = 'tools'; await v.act({ action: 'coach', coach: 'career', message: 'hello' }); assert.ok(tools.includes('add_compass_ideas'))
  } finally { globalThis.fetch = real }
})

test('joining from the door: no need to type the email again, and they come back to their Compass', async () => {
  const v = await visitor()
  const none = await join(v, { name: 'Sam', to: 'compass' }); assert.equal(none.code, 400); assert.equal(none.body.code, 'need_email')
  v.m.demo_email = 'sam@example.com'
  assert.equal((await join(v, { name: 'Sam', to: 'compass' })).code, 200)
  let p = paid.at(-1)
  assert.equal(p.customer_email, 'sam@example.com'); assert.equal(p.metadata.demo_member, v.m.id)
  assert.equal(p.success_url, 'https://app.test/join?done=1&to=compass&sid={CHECKOUT_SESSION_ID}'); assert.equal(p.cancel_url, 'https://app.test/app#tools/compass')
  // Another address if they'd rather, and nothing made up in `to` reaches the link.
  await join(v, { name: 'Sam', email: 'Other@Example.com', to: '//evil.test' }); p = paid.at(-1)
  assert.equal(p.customer_email, 'other@example.com'); assert.ok(!/evil/.test(p.success_url + p.cancel_url)); assert.equal(p.cancel_url, 'https://app.test/app#coach')
  // A typo is a typo, not a reason to use the other address. And without a chat, an email is always needed.
  assert.equal((await join(v, { name: 'Sam', email: 'nope' })).code, 400)
  assert.equal((await join(v, { name: 'Sam', demo: '' })).code, 400)
})

test('every place that offers the Compass free says it is the first five steps', () => {
  const page = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
  for (const f of ['dwl/compass/index.html', 'dwl/index.html', 'dwl/first-step.js']) assert.match(page(f), /Steps 1 to 5 are free/, f)
  assert.match(page('try/index.html'), /The first five are free/); assert.match(page('try/steps.js'), /Steps 6 to 10 come with membership/)
  assert.match(page('terms/index.html'), /steps 1 to 5 of the Compass free/)
  assert.ok(!/explore the Compass for 24 hours/.test(page('dwl/compass/index.html')))
})

test('a current member can’t buy a second membership; someone who cancelled or lapsed can come back', async () => {
  const day = n => new Date(Date.now() + n * 864e5).toISOString()
  const add = (email, o) => db.rows('newpage_members').push({ id: crypto.randomUUID(), email, status: 'active', source: 'tools', stripe_subscription_id: 'sub_' + email, cancel_at: null, access_until: day(20), ...o })
  add('current@example.com', {}); add('cancelled@example.com', { cancel_at: day(5) }); add('lapsed@example.com', { access_until: day(-3) }); add('gift@example.com', { stripe_subscription_id: null })
  const start = async email => { const r = res(); await checkout({ method: 'POST', headers: { 'x-forwarded-for': `10.9.0.${++ip}` }, body: { action: 'start', name: 'Sam', email } }, r); return r }
  const before = paid.length, no = await start('Current@Example.com')
  assert.equal(no.code, 409); assert.equal(no.body.code, 'already_member'); assert.equal(paid.length, before, 'Stripe is never asked')
  for (const e of ['cancelled@example.com', 'lapsed@example.com', 'gift@example.com', 'new@example.com']) assert.equal((await start(e)).code, 200, e)
})
