// The admin Overview counts things per site (Do With Life / AI Career Coach) and per period.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarise, sourceLabel, sydneyDay } from '../lib/admin-insights.js'

const NOW = Date.UTC(2027, 1, 15, 2) // 15 Feb 2027, 1pm Sydney
const ago = d => new Date(NOW - d * 864e5).toISOString()
const sub = (id, brand, status, extra = {}) => ({ id, status, created: Math.floor((NOW - 3 * 864e5) / 1000), metadata: { kind: 'newpage_tools', brand }, items: { data: [{ price: { unit_amount: 2500, recurring: { interval: 'month' } }, quantity: 1 }] }, ...extra })

const data = {
  now: NOW, days: 7,
  events: [
    ...['a', 'b', 'c', 'd'].map(s => ({ session_id: s, event: 'view', created_at: ago(1), utm_source: s === 'a' || s === 'b' ? 'meta' : null, utm_campaign: s === 'a' || s === 'b' ? 'dwl_creative_test' : null, ref: s === 'c' ? 'm.facebook.com' : null })),
    ...['a', 'b', 'c'].map(s => ({ session_id: s, event: 'start', created_at: ago(1) })),
    { session_id: 'a', event: 'answer', idx: 1, created_at: ago(1) }, { session_id: 'b', event: 'answer', idx: 1, created_at: ago(1) }, { session_id: 'a', event: 'answer', idx: 2, created_at: ago(1) },
    { session_id: 'a', event: 'result', created_at: ago(1) },
    { session_id: 'z', event: 'view', created_at: ago(10) }, { session_id: 'z', event: 'result', created_at: ago(10) }
  ],
  leads: [
    { id: 1, quadrant: 'explore', source: { brand: 'dwl', utm_source: 'meta', utm_campaign: 'dwl_creative_test' }, created_at: ago(1), converted_at: ago(0.5) },
    { id: 2, quadrant: 'recharge', source: { brand: 'dwl', ref: 'dowithlife.com' }, created_at: ago(9) }
  ],
  members: [
    { id: 'm1', name: 'Ana', brand: 'dwl', source: 'tools', status: 'active', stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_1', created_at: ago(0.5), last_login_at: ago(0.2) },
    { id: 'm2', name: 'Ben', brand: 'aicc', source: 'tools', status: 'active', stripe_customer_id: 'cus_2', stripe_subscription_id: 'sub_2', created_at: ago(4), last_login_at: null },
    { id: 'm3', name: 'Cam', brand: 'aicc', source: 'tools', status: 'active', created_at: ago(20), last_login_at: ago(2), access_until: ago(-2) },
    { id: 'd1', brand: 'aicc', source: 'demo', status: 'active', created_at: ago(2) }
  ],
  payments: [{ kind: 'tools_month', member_id: 'm2', amount_cents: 2500, created_at: ago(1) }, { kind: 'credits', email: 'ANA@x.co', amount_cents: 1000, created_at: ago(2) }],
  bookings: [
    { status: 'confirmed', amount_cents: 15000, notes: 'Booked on the Do With Life booking page', created_at: ago(1), date: '2027-02-20', start_time: '10:00' },
    { status: 'confirmed', amount_cents: 15000, notes: 'Booked on the AI Career Coach booking page CALENDLY FAILED (400): book by hand', created_at: ago(1), date: '2027-02-21', start_time: '11:00' }
  ],
  messages: [{ member_id: 'm1', role: 'user', created_at: ago(1) }, { member_id: 'm1', role: 'assistant', created_at: ago(1) }, { member_id: 'm3', role: 'user', created_at: ago(2) }],
  subscriptions: [sub('sub_1', 'dwl', 'trialing', { trial_end: Math.floor((NOW + 2 * 864e5) / 1000) }), sub('sub_2', 'aicc', 'active'), sub('sub_3', 'aicc', 'past_due')],
  scholarships: [{ status: 'pending' }]
}
data.members[0].email = 'ana@x.co'

test('both sites: quiz funnel, members, money and Stripe numbers', () => {
  const r = summarise({ ...data, brand: 'all' })
  assert.deepEqual(r.quiz.steps.map(s => s.n), [4, 3, 1, 1, 1])
  assert.equal(r.quiz.steps[2].ofPrev, 33.3)
  assert.deepEqual(r.quiz.questions, [{ index: 1, sessions: 2 }, { index: 2, sessions: 1 }])
  assert.equal(r.headline.quizResults.n, 1); assert.equal(r.headline.quizResults.prev, 1)
  assert.equal(r.headline.leads.n, 1); assert.equal(r.headline.leads.prev, 1)
  assert.equal(r.headline.newMembers.n, 2, 'the demo visitor is not a member')
  assert.equal(r.now.payingMembers, 2); assert.equal(r.now.onTrial, 1); assert.equal(r.now.mrrCents, 5000)
  assert.equal(r.headline.revenueCents.n, 2500 + 1000 + 30000)
  assert.equal(r.headline.skaiyMessages.n, 2)
  assert.equal(r.now.neverSignedIn, 1)
  assert.equal(r.aicc.steps[0].n, 1)
})

test('one site at a time', () => {
  const dwl = summarise({ ...data, brand: 'dwl' })
  assert.ok(dwl.quiz); assert.equal(dwl.aicc, null)
  assert.equal(dwl.headline.newMembers.n, 1)
  assert.equal(dwl.now.onTrial, 1); assert.equal(dwl.now.payingMembers, 0)
  assert.equal(dwl.headline.revenueCents.n, 1000 + 15000, 'Ana’s top-up (matched by email) and the DWL booking')
  const aicc = summarise({ ...data, brand: 'aicc' })
  assert.equal(aicc.quiz, null); assert.equal(aicc.headline.quizResults, null)
  assert.equal(aicc.headline.leads.n, 0)
  assert.equal(aicc.now.payingMembers, 2); assert.equal(aicc.now.mrrCents, 5000)
  assert.equal(aicc.headline.revenueCents.n, 2500 + 15000)
})

test('needs attention: failed payment first, then trials, access, sign-ins, bookings and scholarships', () => {
  const r = summarise({ ...data, brand: 'all' })
  const kinds = r.attention.map(a => a.kind)
  assert.equal(r.attention[0].level, 'serious')
  for (const k of ['payment', 'trial', 'access', 'never', 'booking', 'scholarship']) assert.ok(kinds.includes(k), k)
  assert.equal(r.attention.find(a => a.kind === 'trial').memberId, 'm1')
  assert.ok(!summarise({ ...data, brand: 'aicc' }).attention.some(a => a.kind === 'scholarship'))
})

test('sources are named the way the admin thinks of them', () => {
  assert.equal(sourceLabel({ utm_source: 'meta', utm_campaign: 'dwl_creative_test' }), 'Meta ads · dwl_creative_test')
  assert.equal(sourceLabel({ ref: 'm.facebook.com' }), 'Facebook or Instagram (not an ad)')
  assert.equal(sourceLabel({}), 'Direct or unknown')
  const r = summarise({ ...data, brand: 'dwl' })
  const meta = r.sources.find(s => s.label.startsWith('Meta ads'))
  assert.deepEqual([meta.visits, meta.results, meta.leads], [2, 1, 1])
})

test('days are Sydney days, one per day in the period', () => {
  const r = summarise({ ...data, brand: 'all' })
  assert.equal(r.daily.length, 7)
  assert.equal(r.daily.at(-1).day, '2027-02-15')
  assert.equal(sydneyDay(Date.UTC(2027, 1, 14, 14)), '2027-02-15', '1am Sydney is the next day')
  assert.equal(r.daily.reduce((t, d) => t + d.quizVisits, 0), 4)
})

test('the $1 Compass: who saw the offer, pressed pay and paid, on Do With Life only', () => {
  const at = ago(1), e = (session_id, event, place = 'dwl') => ({ session_id, event, place, created_at: at })
  const events = [e('a', 'whole_view', 'quiz'), e('a', 'whole_pay', 'quiz'), e('b', 'compass_gate'), e('b', 'whole_pay'), e('b', 'whole_paid'), e('c', 'compass_gate', 'aicc')]
  const run = brand => summarise({ now: NOW, days: 7, brand, events })
  assert.deepEqual(run('all').whole.steps.map(s => s.n), [2, 2, 1]); assert.equal(run('aicc').whole, null)
})
