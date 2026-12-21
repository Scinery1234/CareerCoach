// Calendly as the source of open times for the public /book page, and the place a paid
// booking is made. Calendly reads the coach's Google Calendar, so busy times drop out on their own,
// and Calendly sends the invitee and the coach the confirmation, the Meet link and the calendar invite.
//
// Turned on by two settings in Vercel:
//   CALENDLY_TOKEN       a Calendly personal access token (scopes: event_types:read, availability:read,
//                        scheduled_events:write)
//   CALENDLY_EVENT_TYPE  the event type's URI (https://api.calendly.com/event_types/…)
// Without them the booking page uses the weekly hours in the database, as before.

const API = 'https://api.calendly.com'
const TZ = 'Australia/Sydney'

export const calendlyOn = () => !!(process.env.CALENDLY_TOKEN && process.env.CALENDLY_EVENT_TYPE)

async function call(path, { method = 'GET', body, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.CALENDLY_TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(`Calendly ${method} ${path.split('?')[0]} ${res.status}: ${data.message || data.title || 'error'}`)
    err.status = res.status; err.details = data.details
    throw err
  }
  return data
}

// Sydney date (YYYY-MM-DD) and clock time (HH:MM) for a UTC instant.
export function sydney(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, hour: Number(p.hour), minute: Number(p.minute) }
}

export const slotLabel = ({ hour, minute }) => `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`

// The UTC window that covers one Sydney calendar day (with a little slack either side; slots are
// then filtered to that Sydney date). Calendly refuses a start in the past, so it starts no earlier than now.
function dayWindow(date, now) {
  const [y, m, d] = date.split('-').map(Number)
  const start = new Date(Date.UTC(y, m - 1, d) - 14 * 3600e3)
  const end = new Date(Date.UTC(y, m - 1, d) + 38 * 3600e3)
  const from = new Date(Math.max(start.getTime(), now + 60e3))
  return { from, end }
}

// Open slots on a Sydney date, as { start (UTC ISO), time (HH:MM Sydney), hour, minute, label }.
export async function calendlySlots(date, { now = Date.now(), fetchImpl } = {}) {
  const { from, end } = dayWindow(date, now)
  if (end <= from) return []
  const q = new URLSearchParams({ event_type: process.env.CALENDLY_EVENT_TYPE, start_time: from.toISOString(), end_time: end.toISOString() })
  const data = await call(`/event_type_available_times?${q}`, { fetchImpl })
  return (data.collection || [])
    .filter(s => s.status === 'available')
    .map(s => ({ start: s.start_time, ...sydney(s.start_time) }))
    .filter(s => s.date === date)
    .map(({ start, time, hour, minute }) => ({ start, time, hour, minute, label: slotLabel({ hour, minute }) }))
}

// Book the slot in Calendly for the person who paid. Returns { event, cancelUrl, rescheduleUrl }.
export async function calendlyBook({ start, name, email, fetchImpl }) {
  const body = {
    event_type: process.env.CALENDLY_EVENT_TYPE,
    start_time: start,
    invitee: { name, email, timezone: TZ },
    location: { kind: 'google_conference' }
  }
  const data = await call('/invitees', { method: 'POST', body, fetchImpl })
  const r = data.resource || {}
  return { event: r.event || null, invitee: r.uri || null, cancelUrl: r.cancel_url || null, rescheduleUrl: r.reschedule_url || null }
}
