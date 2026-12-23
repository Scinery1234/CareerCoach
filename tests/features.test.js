// With the job-search features switched off in features.js (the default for now), they are
// gone from Skaiy's focus list, from Skaiy's prompt and tools, and from the member API.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'
process.env.SUPABASE_SERVICE_KEY = 'k'
process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY ||= 're_test'
process.env.STRIPE_SECRET_KEY ||= 'sk_test'
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64')
delete process.env.ANTHROPIC_API_KEY

const ME = { id: '11111111-1111-4111-8111-111111111111', email: 'sam@example.com', name: 'Sam', status: 'active', source: 'tools', plan: 'tools', plan_started_at: new Date().toISOString() }
// One member has the LinkedIn writer switched on early, ahead of everyone else.
const EARLY = { ...ME, id: '22222222-2222-4222-8222-222222222222', email: 'early@example.com', early_features: ['linkedin', 'not-a-feature'] }
globalThis.__fakeSupabase = fakeSupabase({ newpage_members: [ME, EARLY], newpage_content: [] })

const { FEATURES, featureOn, featureFor } = await import('../features.js')
const { COACH_IDS, isCoach } = await import('../lib/newpage-coaches.js')
const { coachSystem, focusCount } = await import('../lib/newpage-coach.js')
const { signSession } = await import('../lib/newpage-auth.js')
const { default: handler } = await import('../api/newpage/app.js')

async function act(body, who = ME) {
  const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }
  await handler({ method: 'POST', headers: { authorization: `Bearer ${signSession(who.id)}` }, body }, r)
  return r
}

test('the resume and cover letter writers are on; the other job-search features start switched off', () => {
  for (const k of ['resume', 'cover']) assert.equal(featureOn(k), true, k)
  for (const k of ['linkedin', 'outreach', 'apply', 'extension', 'interview', 'offer', 'applying']) assert.equal(featureOn(k), false, k)
  assert.equal(featureOn('compass'), true, 'anything not listed stays on')
  assert.ok(Object.entries(FEATURES).every(([k, v]) => v === ['resume', 'cover'].includes(k)))
})

test('Skaiy has seven focus areas, without Interview, Offer or Applying', () => {
  assert.deepEqual(COACH_IDS, ['career', 'recovery', 'action', 'exec', 'charge', 'cbt', 'clarity'])
  assert.equal(isCoach('interview'), false)
  assert.equal(focusCount(), 'seven')
})

test('Skaiy’s prompt points only to tools and focuses that are on', () => {
  for (const coach of ['career', 'clarity']) {
    const p = coachSystem({ member: ME, tasks: [], memory: [], coach })
    assert.doesNotMatch(p, /LinkedIn|outreach|Offer and negotiation|ten focus areas/i, coach)
    assert.doesNotMatch(p, /\bInterview\b|\bApplying\b/, `${coach}: no switched-off focus names`)
  }
  assert.match(coachSystem({ member: ME, tasks: [], memory: [], coach: 'career' }), /the Compass/, 'the Career focus still points to the Compass')
})

test('the member API answers 404 for a switched-off tool, and still serves the rest', async () => {
  for (const body of [{ action: 'apply_list' }, { action: 'extension_pair' }, { action: 'alert_list' }, { action: 'doc_generate', kind: 'linkedin' }, { action: 'doc_generate', kind: 'outreach' }]) {
    const r = await act(body)
    assert.equal(r.code, 404, JSON.stringify(body))
    assert.equal(r.body.code, 'feature_off')
  }
  const me = await act({ action: 'me' })
  assert.equal(me.code, 200, JSON.stringify(me.body))
  assert.ok(me.body.coaches.every(c => !['interview', 'offer', 'applying'].includes(c.id)))
})

test('a feature switched on early for one member works for them and no one else', async () => {
  assert.equal(featureFor('linkedin', ['linkedin']), true)
  assert.equal(featureFor('linkedin', []), false)
  assert.equal(featureFor('linkedin', 'linkedin'), false, 'only a list counts')
  const ask = { action: 'doc_generate', kind: 'linkedin' }
  assert.notEqual((await act(ask, EARLY)).body?.code, 'feature_off')
  assert.equal((await act(ask)).body.code, 'feature_off', 'still off for everyone else')
  assert.equal((await act({ action: 'doc_generate', kind: 'outreach' }, EARLY)).body.code, 'feature_off', 'only what was switched on')
  const me = await act({ action: 'me' }, EARLY)
  assert.deepEqual(me.body.member.features, ['linkedin'], 'unknown keys are dropped')
  assert.deepEqual((await act({ action: 'me' })).body.member.features, [])
  assert.match(coachSystem({ member: EARLY, tasks: [], memory: [], coach: 'career' }), /cover letter/i, 'Skaiy can point them to it')
})
