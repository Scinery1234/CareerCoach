// Membership rules for AI Career Coach: how long access lasts, how many 1:1 sessions
// are included, and when a session can be booked. Kept apart from the
// handlers so it can be tested without a database.
import { sydneyInstant, isSetStart } from '../content/start-dates.js'
export { sydneyInstant }

export const DAY = 24 * 60 * 60 * 1000
export const ACCESS = { '1w': 7 * DAY, '2w': 14 * DAY, '4w': 28 * DAY, '1m': 30 * DAY, '3m': 91 * DAY, '6m': 182 * DAY, '12m': 365 * DAY }
export const MIN_NOTICE_HOURS = 24
export const MAX_DAYS_AHEAD = 60

// A renewal adds a month to whatever is left, or to today if access had already ended.
export function renewedUntil(current, now = Date.now()) {
  const from = current ? Math.max(new Date(current).getTime(), now) : now
  return new Date(from + 30 * DAY).toISOString()
}

export const isExpired = (member, now = Date.now()) => !!member.access_until && new Date(member.access_until).getTime() < now
export const hasAccess = member => !!member && member.source !== 'demo' && member.status === 'active' && !isExpired(member)
// Has access now through a monthly membership on Stripe, the free week included.
export const hasMembership = member => hasAccess(member) && !!member.stripe_subscription_id

// Sessions that count against the member's included sessions: anything not cancelled.
export function sessionState(included, bookings) {
  const counted = bookings.filter(b => b.status !== 'cancelled')
  const used = counted.length
  const today = new Date().toISOString().slice(0, 10)
  return {
    included: included ?? 1,
    used,
    remaining: Math.max(0, (included ?? 1) - used),
    upcoming: counted.filter(b => b.date >= today && b.status !== 'completed').map(b => ({ id: b.id, date: b.date, time: String(b.start_time).slice(0, 5), status: b.status })).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  }
}

// Someone's plan dates when they join the four-week program for a start date (milliseconds).
// They get four weeks from that date. Someone partway through the program keeps their own dates
// and just gets the longer access; anyone else (a $25 member, or coming back) starts on that date.
// It never takes away access they already have.
export function joinDates(startsAt, existing = null, now = Date.now()) {
  const until = startsAt + ACCESS['4w']
  const began = existing?.plan_started_at ? new Date(existing.plan_started_at).getTime() : null
  const had = existing?.access_until ? new Date(existing.access_until).getTime() : null
  const active = !!existing && existing.status === 'active' && !isExpired(existing, now)
  const midway = active && existing.source !== 'tools' && began !== null && now < began + ACCESS['4w']
  return {
    midway,
    plan_started_at: midway ? existing.plan_started_at : new Date(startsAt).toISOString(),
    access_until: active && had === null ? null : new Date(Math.max(had || 0, until)).toISOString()
  }
}

// Has a place in the four-week program that hasn't finished yet, or hasn't started. It includes
// everything in the $25 membership, so there's nothing more for them to buy at the door.
export const onProgram = (member, now = Date.now()) => hasAccess(member) && ['purchase', 'scholarship'].includes(member.source)
  && isSetStart(member.plan_started_at) && now < new Date(member.plan_started_at).getTime() + ACCESS['4w']

// null when fine, otherwise a message the member can read.
export function bookingProblem(date, hour, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !Number.isInteger(hour) || hour < 0 || hour > 23) return 'Choose a date and time.'
  const start = sydneyInstant(date, hour)
  if (Number.isNaN(start)) return 'Choose a date and time.'
  if (start < now + MIN_NOTICE_HOURS * 60 * 60 * 1000) return `Sessions need at least ${MIN_NOTICE_HOURS} hours’ notice. Please pick a later time.`
  if (start > now + MAX_DAYS_AHEAD * DAY) return `You can book up to ${MAX_DAYS_AHEAD} days ahead.`
  return null
}

export const pad2 = n => String(n).padStart(2, '0')
