// "Don't count me": the owner's own account, and chats and payments from a ?me=on browser, stay out
// of the admin Overview and the daily report, which both read loadInsightRows.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

Object.assign(process.env, { JWT_SECRET: 't', SUPABASE_URL: 'http://s.test', SUPABASE_SERVICE_KEY: 'k', SUPABASE_ANON_KEY: 'k', RESEND_API_KEY: 're', STRIPE_SECRET_KEY: 'sk', ANTHROPIC_API_KEY: 'x', FROM_EMAIL: 'hello@example.com', NEWPAGE_MEMORY_KEY: randomBytes(32).toString('base64') })
const at = new Date(Date.now() - 3600e3).toISOString()
const member = (id, o) => ({ id, email: id + '@example.com', status: 'active', source: 'tools', brand: 'dwl', created_at: at, access_until: new Date(Date.now() + 9e9).toISOString(), stripe_customer_id: 'cus_' + id, stripe_subscription_id: 'sub_' + id, ...o })
const db = globalThis.__fakeSupabase = fakeSupabase({
  newpage_members: [member('owner', { uncounted: true }), member('ana')], newpage_content: [],
  newpage_payments: [{ id: 1, stripe_session_id: 'failed_x', kind: 'tools_month', email: 'owner@example.com', member_id: 'owner', amount_cents: 0, created_at: at }],
  newpage_leads: [{ id: 1, email: 'owner@example.com', source: { brand: 'dwl' }, superseded: false, created_at: at }, { id: 2, email: 'x@example.com', source: { brand: 'dwl', me: true }, superseded: false, created_at: at }, { id: 3, email: 'y@example.com', source: { brand: 'dwl' }, superseded: false, created_at: at }]
})
globalThis.fetch = async () => new Response('{"id":"m"}', { status: 200, headers: { 'content-type': 'application/json' } })
const { setStripe } = await import('../lib/newpage-stripe.js')
const sub = id => ({ id: 'sub_' + id, status: 'past_due', created: Date.now() / 1000 - 60, customer: 'cus_' + id, metadata: { kind: 'newpage_tools', brand: 'dwl' }, items: { data: [{ price: { unit_amount: 2500, recurring: { interval: 'month' } }, quantity: 1 }] } })
setStripe({ subscriptions: { list: async () => ({ data: [sub('owner'), sub('ana')], has_more: false }) } })
const { loadInsightRows } = await import('../lib/admin-insights-data.js')
const { summarise } = await import('../lib/admin-insights.js')
const { applyCheckout } = await import('../lib/newpage-payments.js')
const { readToken } = await import('../lib/newpage-auth.js')
const { default: demoApi } = await import('../api/newpage/demo.js')
const count = async () => summarise({ days: 7, brand: 'all', ...(await loadInsightRows(new Date(Date.now() - 14 * 864e5).toISOString())).rows })
let ip = 0
const buy = async me => {
  let body; const r = { status() { return r }, json(b) { body = b; return r }, end() { return r } }
  await demoApi({ method: 'POST', headers: { 'x-forwarded-for': `10.7.0.${++ip}` }, body: { action: 'start', need: 'job', source: { focus: 'cover', ...(me ? { me } : {}) }, website: '' } }, r)
  const id = readToken(body.session, 'session').sub
  await applyCheckout({ id: 'cs_' + ip, payment_status: 'paid', amount_total: 100, customer_details: { email: `p${ip}@example.com` }, metadata: { kind: 'newpage_doc', memberId: id, doc: 'cover', brand: 'aicc' } })
  for (const t of ['newpage_members', 'newpage_payments', 'newpage_messages']) for (const x of db.rows(t)) x.created_at ||= at
  return id
}

test('the owner’s membership, failed payment and leads are left out; everyone else still counts', async () => {
  const o = await count()
  assert.equal(o.headline.newMembers.n, 1); assert.equal(o.now.payingMembers, 1); assert.equal(o.now.mrrCents, 2500); assert.equal(o.headline.leads.n, 1)
  assert.equal(o.attention.filter(a => a.kind === 'payment').length, 1)
  assert.equal(db.rows('newpage_members').length, 2, 'nothing is deleted')
})

test('a $1 from a "this is me" browser is not counted, even after the chat is cleared away; a visitor’s is', async () => {
  const mine = await buy(true); let o = await count()
  assert.deepEqual([o.headline.revenueCents.n, o.aicc.steps[0].n], [0, 0])
  db.rows('newpage_members').splice(db.rows('newpage_members').findIndex(m => m.id === mine), 1); db.rows('newpage_payments').find(p => p.member_id === mine).member_id = null
  assert.equal((await count()).headline.revenueCents.n, 0)
  await buy(false); o = await count()
  assert.deepEqual([o.headline.revenueCents.n, o.aicc.steps[0].n], [100, 1])
})
