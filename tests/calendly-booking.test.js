// With Calendly switched on, /book shows Calendly's open times (which follow the coach's
// Google Calendar), holds a time while the person pays, and books it in Calendly once Stripe
// says it's paid. If Calendly refuses, the booking stays paid and the notes say to book it by hand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.SUPABASE_URL = 'http://supabase.test'
process.env.SUPABASE_SERVICE_KEY = 'k'
process.env.SUPABASE_ANON_KEY = 'k'
process.env.FROM_EMAIL = 'hello@example.com'
process.env.NEXT_PUBLIC_URL = 'https://aicareercoach.net'
process.env.CALENDLY_TOKEN = 'test-token'
process.env.CALENDLY_EVENT_TYPE = 'https://api.calendly.com/event_types/TEST'
delete process.env.RESEND_API_KEY

const DATE = '2027-03-02' // a Tuesday; Sydney is UTC+11 then
const SLOTS = ['2027-03-01T23:00:00Z', '2027-03-02T00:00:00Z', '2027-03-02T03:00:00Z', '2027-03-02T13:00:00Z'] // 10am, 11am, 2pm Tue; 12am Wed

const calls = []
let refuseBooking = false
globalThis.fetch = async (url, opts = {}) => {
  calls.push({ url: String(url), method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null, auth: opts.headers?.Authorization })
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body })
  if (String(url).includes('/event_type_available_times')) return json(200, { collection: SLOTS.map(s => ({ status: 'available', start_time: s, invitees_remaining: 1 })) })
  if (String(url).endsWith('/invitees')) {
    if (refuseBooking) return json(400, { title: 'Invalid Argument', message: 'The selected time is no longer available' })
    return json(201, { resource: { uri: 'https://api.calendly.com/scheduled_events/E1/invitees/I1', event: 'https://api.calendly.com/scheduled_events/E1', cancel_url: 'https://calendly.com/cancellations/I1', reschedule_url: 'https://calendly.com/reschedulings/I1' } })
  }
  return json(404, {})
}

const db = fakeSupabase({
  availability: [], bookings: [], blocked_times: [], available_overrides: [], clients: [],
  session_types: [{ id: 'st1', name: 'AI Career Coach 1:1 session', duration_mins: 60 }]
})
globalThis.__fakeSupabase = db

const created = []
const { setStripe } = await import('../lib/newpage-stripe.js')
setStripe({ checkout: { sessions: { create: async p => { created.push(p); return { id: 'cs_' + created.length, url: 'https://checkout.stripe.test/' + created.length } } } } })

const { default: handler } = await import('../api/bookings/public.js')
const { confirmPublicBooking } = await import('../lib/public-booking.js')
const { sydney } = await import('../lib/calendly.js')

const call = async (req, i = 1) => {
  const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r }, setHeader() {} }
  await handler({ headers: { 'x-forwarded-for': `10.2.0.${i}` }, socket: {}, query: {}, ...req }, r)
  return r
}

test('Sydney time is worked out from UTC, daylight saving included', () => {
  assert.deepEqual(sydney('2027-03-01T23:00:00Z'), { date: '2027-03-02', time: '10:00', hour: 10, minute: 0 })
  assert.deepEqual(sydney('2027-07-01T00:05:00Z'), { date: '2027-07-01', time: '10:05', hour: 10, minute: 5 })
})

test('open times come from Calendly, only for the day asked, in Sydney time', async () => {
  const g = await call({ method: 'GET', query: { date: DATE } })
  assert.equal(g.code, 200)
  assert.deepEqual(g.body.slots.map(s => s.time), ['10:00', '11:00', '14:00'])
  assert.equal(g.body.slots[0].label, '10:00 am')
  assert.equal(g.body.slots[0].start, '2027-03-01T23:00:00Z')
  assert.equal(calls[0].auth, 'Bearer test-token')
  assert.match(calls[0].url, /event_type=https%3A%2F%2Fapi\.calendly\.com%2Fevent_types%2FTEST/)
})

test('a picked time goes to Checkout with its Calendly start, and is held while they pay', async () => {
  const p = await call({ method: 'POST', body: { name: 'Jo Bloggs', email: 'jo@example.com', date: DATE, hour: 10, start: '2027-03-01T23:00:00Z', brand: 'dwl' } }, 2)
  assert.equal(p.code, 200, JSON.stringify(p.body))
  const booking = db.rows('bookings')[0]
  assert.equal(booking.start_time, '10:00')
  assert.equal(booking.meet_link, null, 'Calendly sends the Meet link')
  assert.equal(created[0].metadata.calendlyStart, '2027-03-01T23:00:00Z')

  const again = await call({ method: 'GET', query: { date: DATE } }, 3)
  assert.deepEqual(again.body.slots.map(s => s.time), ['11:00', '14:00'])
  const taken = await call({ method: 'POST', body: { name: 'Sam', email: 'sam@example.com', date: DATE, hour: 10, start: '2027-03-01T23:00:00Z' } }, 4)
  assert.equal(taken.code, 409)
})

test('a time Calendly does not offer, or a start that does not match the date, is refused', async () => {
  assert.equal((await call({ method: 'POST', body: { name: 'A', email: 'a@b.co', date: DATE, hour: 9, start: '2027-03-01T22:00:00Z' } }, 5)).code, 409)
  assert.equal((await call({ method: 'POST', body: { name: 'A', email: 'a@b.co', date: '2027-03-03', hour: 10, start: '2027-03-01T23:00:00Z' } }, 6)).code, 400)
  assert.equal((await call({ method: 'POST', body: { name: 'A', email: 'a@b.co', date: DATE, hour: 10 } }, 7)).code, 400)
})

test('once paid, the time is booked in Calendly and our own email is not sent twice', async () => {
  const booking = db.rows('bookings')[0]
  const session = { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', metadata: created[0].metadata }
  const r = await confirmPublicBooking(session)
  assert.equal(r.calendly, 'https://api.calendly.com/scheduled_events/E1')
  const post = calls.find(c => c.method === 'POST')
  assert.deepEqual(post.body.invitee, { name: 'Jo Bloggs', email: 'jo@example.com', timezone: 'Australia/Sydney' })
  assert.equal(post.body.start_time, '2027-03-01T23:00:00Z')
  assert.equal(post.body.location.kind, 'google_conference')
  const row = db.rows('bookings').find(b => b.id === booking.id)
  assert.equal(row.status, 'confirmed')
  assert.match(row.notes, /Calendly: https:\/\/api\.calendly\.com\/scheduled_events\/E1/)
  assert.match(row.notes, /Reschedule: https:\/\/calendly\.com\/reschedulings\/I1/)
  assert.deepEqual(await confirmPublicBooking(session), { duplicate: true })
})

test('if Calendly refuses, the paid booking stays and the notes say to book it by hand', async () => {
  refuseBooking = true
  const p = await call({ method: 'POST', body: { name: 'Kim', email: 'kim@example.com', date: DATE, hour: 14, start: '2027-03-02T03:00:00Z' } }, 8)
  assert.equal(p.code, 200, JSON.stringify(p.body))
  const meta = created.at(-1).metadata
  const r = await confirmPublicBooking({ id: 'cs_x', payment_status: 'paid', payment_intent: 'pi_2', metadata: meta })
  assert.equal(r.calendly, undefined)
  const row = db.rows('bookings').find(b => String(b.id) === meta.bookingId)
  assert.equal(row.status, 'confirmed')
  assert.match(row.notes, /CALENDLY FAILED \(400\)/)
})
