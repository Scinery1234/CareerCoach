// Anyone can book a session with a human coach on /book: pick a time, pay $150 on Stripe
// Checkout, and the booking is confirmed by the webhook. Every non-member email links there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.SUPABASE_URL = 'http://supabase.test'
process.env.SUPABASE_SERVICE_KEY = 'k'
process.env.SUPABASE_ANON_KEY = 'k'
process.env.FROM_EMAIL = 'hello@example.com'
process.env.NEXT_PUBLIC_URL = 'https://aicareercoach.net'
delete process.env.RESEND_API_KEY

// Next Monday, three weeks out: past the 24-hour notice, inside the 60 days.
const d = new Date(Date.now() + 21 * 864e5); d.setDate(d.getDate() + ((8 - d.getDay()) % 7))
const DATE = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const db = fakeSupabase({
  availability: [{ day_of_week: 1, hour: 10, is_available: true }, { day_of_week: 1, hour: 11, is_available: true }],
  bookings: [], blocked_times: [], available_overrides: [], clients: [],
  session_types: [{ id: 'st1', name: 'AI Career Coach 1:1 session', duration_mins: 60 }]
})
globalThis.__fakeSupabase = db

const created = []
const { setStripe } = await import('../lib/newpage-stripe.js')
setStripe({ checkout: { sessions: { create: async p => { created.push(p); return { id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' } } } } })

const { default: handler } = await import('../api/bookings/public.js')
const { confirmPublicBooking, publicSessionParams } = await import('../lib/public-booking.js')
const { followupEmail, planEmail, FOLLOWUP_DAYS } = await import('../lib/newpage-emails.js')
const { dailyEmail } = await import('../lib/newpage-daily.js')

const call = async (req, i = 1) => {
  const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r }, setHeader() {} }
  await handler({ headers: { 'x-forwarded-for': `10.1.0.${i}` }, socket: {}, query: {}, ...req }, r)
  return r
}

test('open times, then a $150 Checkout for the time picked, on the brand it was booked on', async () => {
  const g = await call({ method: 'GET', query: { date: DATE } })
  assert.equal(g.code, 200)
  assert.deepEqual(g.body.slots.map(s => s.hour), [10, 11])

  const p = await call({ method: 'POST', body: { name: 'Jo Bloggs', email: 'Jo@Example.com', date: DATE, hour: 10, brand: 'dwl' } }, 2)
  assert.equal(p.code, 200, JSON.stringify(p.body))
  assert.equal(p.body.url, 'https://checkout.stripe.test/cs_1')
  const booking = db.rows('bookings')[0]
  assert.equal(booking.status, 'pending')
  assert.equal(booking.start_time, '10:00')
  assert.equal(booking.amount_cents, 15000)
  const c = created[0]
  assert.equal(c.line_items[0].price_data.unit_amount, 15000)
  assert.equal(c.metadata.kind, 'public_session')
  assert.equal(c.metadata.bookingId, String(booking.id))
  assert.equal(c.customer_email, 'jo@example.com')
  assert.match(c.success_url, /^https:\/\/dowithlife\.com\/book\?paid=1$/)
  assert.match(c.line_items[0].price_data.product_data.name, /^Do With Life/)

  const again = await call({ method: 'GET', query: { date: DATE } }, 3)
  assert.deepEqual(again.body.slots.map(s => s.hour), [11], 'the time is held while they pay')
  const taken = await call({ method: 'POST', body: { name: 'Sam', email: 'sam@example.com', date: DATE, hour: 10 } }, 4)
  assert.equal(taken.code, 409)
})

test('nothing is booked without a name, an email and a real time', async () => {
  assert.equal((await call({ method: 'POST', body: { email: 'a@b.co', date: DATE, hour: 11 } }, 5)).code, 400)
  assert.equal((await call({ method: 'POST', body: { name: 'A', email: 'nope', date: DATE, hour: 11 } }, 6)).code, 400)
  assert.equal((await call({ method: 'POST', body: { name: 'A', email: 'a@b.co', date: '2020-01-01', hour: 11 } }, 7)).code, 400)
})

test('the paid webhook confirms the booking once', async () => {
  const booking = db.rows('bookings')[0]
  const session = { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', metadata: { kind: 'public_session', bookingId: booking.id } }
  assert.deepEqual(await confirmPublicBooking({ ...session, payment_status: 'unpaid' }), { ignored: true })
  const r = await confirmPublicBooking(session)
  assert.equal(r.confirmed, booking.id)
  assert.equal(db.rows('bookings')[0].status, 'confirmed')
  assert.equal(db.rows('bookings')[0].stripe_payment_intent_id, 'pi_1')
  assert.deepEqual(await confirmPublicBooking(session), { duplicate: true })
})

test('Stripe keeps Checkout open for its shortest window, about as long as the hold', () => {
  const now = Date.UTC(2027, 0, 1)
  const p = publicSessionParams({ booking: { id: 'b1' }, email: 'a@b.co', name: 'A', brand: 'aicc', now })
  assert.equal(p.expires_at - now / 1000, 31 * 60)
  assert.match(p.success_url, /^https:\/\/aicareercoach\.net\/book/)
})

test('the plan email and the later follow-ups link to the booking page; the daily ones offer the program; members are pointed at their app', () => {
  const plan = planEmail({ name: 'Ana', quadrant: 'explore', answers: {}, personal: {}, token: 't', brand: 'dwl' })
  assert.match(plan.html, /href="https:\/\/dowithlife\.com\/book"/)
  for (const day of FOLLOWUP_DAYS) {
    const m = followupEmail({ day, quadrant: 'explore', name: 'Ana', token: 't', brand: 'dwl' })
    if (!m) continue
    assert.equal((m.html.match(/dowithlife\.com\/book"/g) || []).length, 1, `day ${day} links to booking once`)
    const mem = followupEmail({ day, quadrant: 'explore', name: 'Ana', token: 't', brand: 'dwl', member: true })
    assert.ok(!/\/book"/.test(mem.html), `day ${day}: members book in the app`)
  }
  const daily = dailyEmail({ day: 3, quadrant: 'explore', name: 'Ana', brand: 'dwl' })
  assert.ok(!/\/book"/.test(daily.html) && daily.html.includes('https://program.dowithlife.com/'))
  assert.ok(!/\/book"/.test(dailyEmail({ day: 3, quadrant: 'explore', name: 'Ana', brand: 'dwl', member: true }).html))
  const struggling = planEmail({ name: 'Ana', quadrant: 'recharge', answers: {}, personal: {}, token: 't', brand: 'dwl', struggling: true })
  assert.ok(!/\/book"/.test(struggling.html), 'the support email stays about support')
})
