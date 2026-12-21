// Booking a session with a human coach without being a member: pick a time on /book,
// pay $150 by card on Stripe Checkout, and the booking is confirmed when Stripe says it's paid.
// The slot is held (as a pending booking) for the 30 minutes Checkout stays open.
import { supabase } from './supabase.js'
import { PRICE } from './newpage-pricing.js'
import { sendConfirmation } from './resend.js'
import { createOutlookEvent } from './outlook.js'
import { createGoogleCalendarEvent } from './google-calendar.js'
import { calendlyOn, calendlyBook } from './calendly.js'

export const SESSION_TYPE = 'AI Career Coach 1:1 session'
export const PUBLIC_KIND = 'public_session'
const NAMES = { dwl: 'Do With Life', aicc: 'AI Career Coach' }
const aiccBase = () => process.env.NEXT_PUBLIC_URL || 'https://aicareercoach.net'
export const bookBase = brand => (brand === 'dwl' ? 'https://dowithlife.com' : aiccBase())
export const bookUrl = brand => `${bookBase(brand)}/book`

// What Stripe Checkout is asked to charge: one 60-minute session at the fixed price.
export function publicSessionParams({ booking, email, name, brand, start = null, now = Date.now() }) {
  const b = brand === 'dwl' ? 'dwl' : 'aicc'
  const meta = { kind: PUBLIC_KIND, bookingId: String(booking.id), brand: b, email, name: name || '' }
  if (start) meta.calendlyStart = start
  return {
    mode: 'payment', customer_email: email,
    line_items: [{ quantity: 1, price_data: { currency: 'aud', unit_amount: PRICE.hourCents, product_data: { name: `${NAMES[b]}: 60-minute session with a human career coach` } } }],
    metadata: meta, payment_intent_data: { metadata: meta, description: `${NAMES[b]}: session with a human coach` },
    // Stripe's shortest allowed window. The slot hold lasts as long.
    expires_at: Math.floor(now / 1000) + 30 * 60 + 60,
    success_url: `${bookBase(b)}/book?paid=1`, cancel_url: `${bookBase(b)}/book?cancelled=1`
  }
}

// Stripe says the session is paid: confirm the booking and send the email and calendar invites.
// Safe to run twice (Stripe retries): an already confirmed booking is left alone.
export async function confirmPublicBooking(session) {
  const m = session.metadata || {}
  if (m.kind !== PUBLIC_KIND || session.payment_status !== 'paid') return { ignored: true }
  const { data: booking } = await supabase.from('bookings').select('*, session_types(name), clients(*)').eq('id', m.bookingId).maybeSingle()
  if (!booking) throw new Error(`No booking ${m.bookingId} for a paid session`)
  if (booking.status === 'confirmed') return { duplicate: true }

  // Someone else may have taken the time after the 30-minute hold ran out. Keep the booking
  // (they've paid) and say so in the notes, so the coach can sort out a new time.
  const { data: others } = await supabase.from('bookings').select('id').eq('date', booking.date).eq('start_time', booking.start_time).eq('status', 'confirmed').neq('id', booking.id)
  const clash = !!others?.length
  let notes = [booking.notes, clash ? 'CLASH: this time was booked by someone else while they paid. Arrange a new time.' : ''].filter(Boolean).join(' ') || null
  await supabase.from('bookings').update({ status: 'confirmed', stripe_payment_intent_id: session.payment_intent || null, notes }).eq('id', booking.id)
  await supabase.from('clients').update({ status: 'active', primary_service: booking.session_types?.name || SESSION_TYPE }).eq('id', booking.client_id).eq('status', 'lead')

  // Booked through Calendly: make the booking there. Calendly emails the person and the coach,
  // with the Meet link and calendar invite, and it lands in the coach's Google Calendar.
  // If Calendly refuses (the time went, or the token is wrong), fall back to our own emails and
  // say so in the notes, so the coach can arrange the time by hand.
  if (m.calendlyStart && calendlyOn()) {
    try {
      const cal = await calendlyBook({ start: m.calendlyStart, name: m.name || booking.clients?.name || m.email, email: m.email || booking.clients?.email })
      const calNotes = [notes, `Calendly: ${cal.event || 'booked'}`, cal.rescheduleUrl ? `Reschedule: ${cal.rescheduleUrl}` : '', cal.cancelUrl ? `Cancel: ${cal.cancelUrl}` : ''].filter(Boolean).join(' ')
      await supabase.from('bookings').update({ notes: calNotes }).eq('id', booking.id)
      return { confirmed: booking.id, clash, calendly: cal.event }
    } catch (err) {
      console.error('Calendly booking failed:', err)
      notes = [notes, `CALENDLY FAILED (${err.status || 'error'}): book this time in Calendly by hand and send the Meet link.`].filter(Boolean).join(' ')
      await supabase.from('bookings').update({ notes }).eq('id', booking.id)
    }
  }

  const confirmed = { ...booking, status: 'confirmed', notes, session_type_name: booking.session_types?.name || SESSION_TYPE }
  const results = await Promise.allSettled([
    sendConfirmation({ booking: confirmed, client: booking.clients, zoomLink: booking.meet_link }),
    createOutlookEvent({ booking: confirmed, client: booking.clients, meetLink: booking.meet_link }),
    createGoogleCalendarEvent({ booking: confirmed, client: booking.clients, meetLink: booking.meet_link })
  ])
  for (const r of results) if (r.status === 'rejected') console.error('Public booking follow-up failed:', r.reason)
  return { confirmed: booking.id, clash }
}
