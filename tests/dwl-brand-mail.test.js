// Do With Life members see Do With Life in every email and checkout, not AI Career Coach.
import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.FROM_EMAIL = 'hello@example.com'
process.env.DWL_FROM_EMAIL = 'hello@dwl.example'

const { alertEmail, applyCheckinEmail, brandFrom } = await import('../lib/newpage-emails.js')
const { hoursSessionParams } = await import('../lib/newpage-stripe.js')

test('job alerts and the weekly check-in follow the member brand', () => {
  const a = alertEmail({ name: 'Ana', brand: 'dwl', alerts: [{ title: 'Designer', url: 'https://jobs.example/1', fit: { verdict: 'Good fit' } }] })
  const c = applyCheckinEmail({ name: 'Ana', line: 'Nice week.', thisWeek: 2, brand: 'dwl' })
  for (const h of [a.html, c.html]) {
    assert.match(h, /dowithlife\.com\/app/)
    assert.ok(!/aicareercoach\.net/.test(h))
  }
  assert.match(brandFrom('dwl'), /^Do With Life <hello@dwl\.example>$/)
  assert.ok(brandFrom(undefined).endsWith('<hello@example.com>'), 'a member with no brand still gets a sender')
})

test('buying coaching hours sends a Do With Life member back to dowithlife.com', () => {
  const p = hoursSessionParams({ member: { id: 'm1', email: 'ana@example.com', brand: 'dwl' }, hours: 1 })
  assert.match(p.success_url, /dowithlife\.com\/app/)
  assert.match(p.payment_intent_data.description, /^Do With Life/)
  const q = hoursSessionParams({ member: { id: 'm2', email: 'jo@example.com' }, hours: 1 })
  assert.match(q.payment_intent_data.description, /^AI Career Coach/)
})
