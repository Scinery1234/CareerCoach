// Skaiy message top-ups: $10 for 100 messages, used only once the month's 300 are gone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.NEXT_PUBLIC_URL = 'https://example.org'
process.env.STRIPE_SECRET_KEY = 'sk_test_x'
const db = globalThis.__fakeSupabase = fakeSupabase({
  newpage_members: [{ id: 'm1', email: 'a@b.co', name: 'Sam', source: 'tools', message_credits: 0, stripe_customer_id: 'cus_1' }],
  newpage_usage: [], newpage_payments: []
})
const { usageAllowance, usageSpend, monthKey, TOOLS_CAPS } = await import('../lib/newpage-usage.js')
const { applyCheckout } = await import('../lib/newpage-payments.js')
const { creditsSessionParams } = await import('../lib/newpage-stripe.js')
const { PRICE, CREDITS_PACK } = await import('../lib/newpage-pricing.js')

const member = () => db.rows('newpage_members').find(m => m.id === 'm1')
const useAll = () => { db.rows('newpage_usage').push({ member_id: 'm1', month: monthKey(), kind: 'messages', count: TOOLS_CAPS.messages }) }

test('the allowance is 300 Skaiy messages a month, and a top-up is $10 for 100', () => {
  assert.equal(TOOLS_CAPS.messages, 300)
  assert.equal(PRICE.creditsCents, 1000)
  assert.equal(CREDITS_PACK, 100)
})

test('the top-up checkout is a one-off $10 payment that offers the saved card', () => {
  const p = creditsSessionParams({ member: member() })
  assert.equal(p.mode, 'payment')
  assert.equal(p.customer, 'cus_1')
  assert.equal(p.customer_email, undefined)
  assert.deepEqual([p.line_items[0].price_data.unit_amount, p.line_items[0].price_data.currency], [1000, 'aud'])
  assert.equal(p.metadata.kind, 'newpage_credits')
  assert.equal(p.metadata.memberId, 'm1')
  assert.equal(creditsSessionParams({ member: { id: 'x', email: 'x@y.co' } }).customer_email, 'x@y.co')
})

test('out of messages with no credits: blocked, with a top-up offered', async () => {
  useAll()
  const a = await usageAllowance(member(), 'messages')
  assert.equal(a.ok, false)
  assert.equal(a.topup, true)
  assert.match(a.why, /100 more for \$10/)
})

test('a paid top-up adds 100 credits once, however often Stripe sends it', async () => {
  const session = { id: 'cs_1', payment_status: 'paid', amount_total: 1000, metadata: { kind: 'newpage_credits', memberId: 'm1', messages: '100' } }
  const r = await applyCheckout(session)
  assert.equal(r.credits, 100)
  assert.equal(member().message_credits, 100)
  assert.equal((await applyCheckout(session)).duplicate, true)
  assert.equal(member().message_credits, 100)
  assert.equal(db.rows('newpage_payments')[0].kind, 'credits')
  assert.equal((await applyCheckout({ ...session, id: 'cs_2', payment_status: 'unpaid' })).ignored, true)
})

test('past the allowance, each message spends one credit; within it, none', async () => {
  const a = await usageAllowance(member(), 'messages')
  assert.equal(a.ok, true)
  assert.equal(a.fromCredits, true)
  await usageSpend(member(), 'messages')
  await usageSpend(member(), 'messages')
  assert.equal(member().message_credits, 98)
  const u = db.rows('newpage_usage').find(r => r.kind === 'messages')
  assert.equal(u.count, TOOLS_CAPS.messages, 'the month count stays at the cap')
  // A new month: the allowance comes back first and credits are left alone.
  const next = new Date(Date.now() + 40 * 864e5)
  await usageSpend(member(), 'messages', next)
  assert.equal(member().message_credits, 98)
})

test('credits only cover Skaiy messages, not other limits', async () => {
  db.rows('newpage_usage').push({ member_id: 'm1', month: monthKey(), kind: 'covers', count: TOOLS_CAPS.covers })
  const a = await usageAllowance(member(), 'covers')
  assert.equal(a.ok, false)
  assert.equal(a.topup, undefined)
})

test('the health check names the Supabase project from its address, and nothing else', async () => {
  const { supabaseProject } = await import('../api/newpage/health.js')
  assert.equal(supabaseProject('https://abcdefghij.supabase.co'), 'abcdefghij')
  assert.equal(supabaseProject('https://abcdefghij.supabase.co/'), 'abcdefghij')
  for (const bad of ['', undefined, 'http://abc.supabase.co', 'https://evil.com/abc.supabase.co', 'https://abc.supabase.co/rest']) assert.equal(supabaseProject(bad), null, String(bad))
})
