// The public booking page (/book): open times, and starting a paid booking.
// GET ?date=YYYY-MM-DD → open hours that day (Sydney time).
// POST { name, email, date, hour, brand } → a Stripe Checkout link.
import { supabase } from '../../lib/supabase.js'
import { getAvailableSlots } from '../../lib/availability.js'
import { bookingProblem } from '../../lib/newpage-members.js'
import { ensureClient } from '../../lib/booking-client.js'
import { rateLimit, isBot, sanitiseObject } from '../../lib/security.js'
import { stripe } from '../../lib/newpage-stripe.js'
import { PRICE } from '../../lib/newpage-pricing.js'
import { publicSessionParams, SESSION_TYPE } from '../../lib/public-booking.js'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()

  if (req.method === 'GET') {
    const date = String(req.query?.date || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Choose a date.' })
    const { slots } = await getAvailableSlots(date)
    return res.json({ date, slots: slots.filter(sl => !bookingProblem(date, sl.hour)), priceCents: PRICE.hourCents })
  }
  if (req.method !== 'POST') return res.status(405).end()

  if (!rateLimit(req, res, { max: 10, windowMs: 60 * 60 * 1000, key: 'public-book' })) return
  if (isBot(req.body || {})) return res.status(400).json({ error: 'Invalid request' })
  const b = sanitiseObject(req.body || {})
  const name = String(b.name || '').trim().slice(0, 80)
  const email = String(b.email || '').trim().toLowerCase().slice(0, 200)
  const date = String(b.date || ''), hour = Number(b.hour)
  const brand = b.brand === 'dwl' ? 'dwl' : 'aicc'
  if (!name) return res.status(400).json({ error: 'Add your name.' })
  if (!EMAIL.test(email)) return res.status(400).json({ error: 'Add your email, so we can send the details.' })
  const problem = bookingProblem(date, hour)
  if (problem) return res.status(400).json({ error: problem })
  const { slots } = await getAvailableSlots(date)
  if (!slots.some(sl => sl.hour === hour)) return res.status(409).json({ error: 'Sorry, that time was just taken. Please choose another.', code: 'taken' })

  const { data: type } = await supabase.from('session_types').select('*').eq('name', SESSION_TYPE).maybeSingle()
  if (!type) return res.status(500).json({ error: 'Booking isn’t set up yet. Please reply to any email from us and we’ll find a time.' })
  const { client, error: clientError } = await ensureClient({ name, email })
  if (clientError || !client) return res.status(500).json({ error: 'Could not book that. Please try again.' })

  const time = `${String(hour).padStart(2, '0')}:00`
  const { data: booking, error } = await supabase.from('bookings').insert({
    client_id: client.id, session_type_id: type.id, date, start_time: time, duration_mins: type.duration_mins || 60,
    meet_link: process.env.ZOOM_PERSONAL_LINK || null, amount_cents: PRICE.hourCents, tier: 'full_rate', status: 'pending',
    notes: `Booked on the ${brand === 'dwl' ? 'Do With Life' : 'AI Career Coach'} booking page`
  }).select().single()
  if (error || !booking) { console.error('Public booking failed:', error); return res.status(500).json({ error: 'Could not book that. Please try again.' }) }

  try {
    const session = await stripe().checkout.sessions.create(publicSessionParams({ booking, email, name, brand }))
    return res.json({ url: session.url })
  } catch (err) {
    console.error('Public booking checkout failed:', err)
    await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', booking.id)
    return res.status(500).json({ error: 'Could not start the payment. Please try again.' })
  }
}
