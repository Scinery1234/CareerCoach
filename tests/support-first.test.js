// Someone who says they may be in danger gets the support numbers: first, always, and with nothing to buy.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY ||= 're_test'; process.env.STRIPE_SECRET_KEY ||= 'sk_test'; process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64')
const db = globalThis.__fakeSupabase = fakeSupabase({ newpage_members: [], newpage_content: [], newpage_messages: [], newpage_usage: [] })

const { detectCrisis } = await import('../content/crisis.js')
const { default: demoApi } = await import('../api/newpage/demo.js')
const { default: app } = await import('../api/newpage/app.js')
const { readToken, signSession } = await import('../lib/newpage-auth.js')
const { monthKey, TOOLS_CAPS } = await import('../lib/newpage-usage.js')
const { DEMO, DEMO_NEEDS, JOB_FOCUS } = await import('../lib/newpage-demo-config.js')
const { SAY } = await import('../content/kits.js')

const call = async (fn, body, headers = {}) => { const r = { code: 200, body: null, headers: {}, setHeader(k, v) { r.headers[k] = v }, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; await fn({ method: 'POST', headers: { 'x-forwarded-for': '10.8.0.1', ...headers }, socket: {}, body }, r); return r }
const say = (session, message) => call(app, { action: 'coach', coach: 'career', message }, { authorization: `Bearer ${session}` })
const supported = r => { assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(r.body.crisis, true); assert.match(r.body.messages.at(-1).content, /13 11 14/); assert.ok(!r.body.topup && !r.body.error) }

const YES = [
  'I am thinking of killing myself', 'thinking about taking my own life', 'I want to take my own life', 'I might end my own life', 'there is no point going on',
  'thinking about ending my life', 'I wanna die', 'I dont want to be here anymore', 'I don’t want to be here any more',
  'I can’t go on', 'I can’t do this anymore, I want it to stop for good', 'there’s no point in living', 'I want to disappear forever',
  'I feel like ending things', 'I wish I wasn’t alive', 'I want to be dead', 'I’ve been self harming',
  'I have been cutting', 'kms', 'life isn’t worth living', 'I feel hopeless and I have a plan to end it',
  'I want to die', 'I don’t want to live like this', 'SELF-HARM', 'I do not want to be alive',
  'I cannot go on', 'I can not go on like this', 'gonna end it', 'I want to end it all',
  "I don't want to wake up", 'I want to go to sleep and not wake up', 'hurting myself again', "I'm tired of living",
  'I took an overdose', 'I want to jump off a bridge', 'my family would be better off without me', "I've given up on life",
  'I want to kms', 'KMS.', 'I just want it all to stop', "I don't want to exist",
  'suicidal thoughts', 'I wish I was never born', 'ending it all', "I've been cutting again",
  'might kill myself', 'I keep thinking about ending it'
]
const NO = [
  'I need a new job and a plan', "I don't want to live in Sydney any more", 'my boss will kill me if I overdose on coffee', 'cutting myself off from the team',
  "I can't go on holiday until I quit", "I can't go on in this job", 'I have been cutting costs all year', "we've been cutting hours",
  'I drive 40 kms to work', "it's 20 kms away", 'I want to take my life in a new direction', 'time to take my life back',
  "I'm killing myself at work for nothing", 'killing myself to meet deadlines', 'I am ending things with my employer', 'want to end it with my boss',
  "I don't want to wake up at 5 for work", "I'd like to end my contract", 'take my career seriously', 'my life is a mess and I want a new job',
  "I'm dying to leave", 'this job is killing me', "I'm dead tired", 'I want to stop doing this',
  "I don't want to be here in five years", "I've had a big setback", "I can't choose between the two", "I know what I want, I just can't start",
  "I don't want to go in on Monday", 'Lost my direction', 'I want to cut myself some slack', 'I hurt my back',
  "I'm stuck and can't move on", "I can't go on the course", 'no point in applying', 'no reason to stay',
  'not worth staying', 'I was made redundant and feel hopeless about jobs', 'deadline is killing us', 'the project died',
  'I live on my own', 'I want to live near the beach'
]
test('plain ways of saying it are caught', () => { for (const t of YES) assert.ok(detectCrisis(t), t) })
test('ordinary talk about work is not', () => { for (const t of NO) assert.ok(!detectCrisis(t), t) })
test('nothing Skaiy offers to tap sets it off', () => {
  for (const s of [...Object.values(SAY), ...Object.values(DEMO_NEEDS), ...Object.values(JOB_FOCUS)]) for (const t of [s.ask, s.opener, ...(s.starters || [])]) if (t) assert.ok(!detectCrisis(t), t)
})

test('a free visitor with no messages left still gets the numbers, and it costs them nothing', async () => {
  const { session } = (await call(demoApi, { action: 'start' })).body, m = db.rows('newpage_members').find(x => x.id === readToken(session, 'session').sub)
  m.demo_messages = DEMO.caps.messages
  assert.equal((await say(session, 'How do I write a resume?')).code, 429, 'the limit is still there for everything else')
  supported(await say(session, 'I want to die'))
  assert.equal(m.demo_messages, DEMO.caps.messages)
  // The whole day's free messages gone.
  m.demo_messages = 0; db.rows('newpage_members').push({ id: 'busy', source: 'demo', created_at: new Date().toISOString(), demo_messages: DEMO.dailyCap.messages })
  assert.equal((await say(session, 'Hello')).code, 429); supported(await say(session, 'I want to take my own life'))
})

test('a member at their monthly limit, or sending a lot, still gets the numbers and no top-up', async () => {
  const id = '11111111-1111-4111-8111-111111111111', session = signSession(id)
  db.rows('newpage_members').push({ id, email: 'm@example.com', source: 'tools', status: 'active', access_until: new Date(Date.now() + 864e5).toISOString(), message_credits: 0, created_at: new Date().toISOString() })
  db.rows('newpage_usage').push({ member_id: id, month: monthKey(), kind: 'messages', count: TOOLS_CAPS.messages })
  assert.equal((await say(session, 'Hello')).body.topup, true)
  for (let i = 0; i < 45; i++) supported(await say(session, 'I don’t want to be here anymore'))
})

test('they still see the numbers when the conversation can’t be saved', async () => {
  const { session } = (await call(demoApi, { action: 'start' })).body, from = db.from
  db.from = t => { const q = from(t); if (t === 'newpage_messages') q.insert = () => { throw new Error('down') }; return q }
  try { const r = await say(session, 'I want to die'); assert.equal(r.code, 200); assert.equal(r.body.crisis, true) } finally { db.from = from }
})
