// When the Do With Life four-week program starts: every second Saturday at 10am, Sydney time.
// Used by the server (what a member is given) and by the pages (what they're told), so the
// two always agree. To move the dates, change START here.
export const START = { first: '2027-01-09', everyDays: 14, hour: 10 }

const TZ = 'Australia/Sydney'
const DAY = 24 * 60 * 60 * 1000

// The real instant of a Sydney wall-clock time (handles daylight saving).
export function sydneyInstant(date, hour) {
  const [y, m, d] = date.split('-').map(Number)
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
  const offsetAt = ms => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x => [x.type, Number(x.value)]))
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms
  }
  const guess = Date.UTC(y, m - 1, d, hour)
  let t = guess - offsetAt(guess)
  t = guess - offsetAt(t)
  return t
}

// A whole number for the calendar day in Sydney, so days can be compared by date rather than by the hour.
export function sydneyDay(ms) {
  return Math.round(Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms))) / DAY)
}

const startNumber = n => sydneyInstant(new Date(Date.parse(START.first) + n * START.everyDays * DAY).toISOString().slice(0, 10), START.hour)

// The next `count` start times after `now`, in milliseconds. Joining after 10am on a start day means the one after.
export function upcomingStarts(count = 3, now = Date.now()) {
  let n = Math.max(0, Math.floor((now - startNumber(0)) / (START.everyDays * DAY)) - 1)
  while (startNumber(n) <= now) n++
  return Array.from({ length: count }, (_, i) => startNumber(n + i))
}
export const nextStart = (now = Date.now()) => upcomingStarts(1, now)[0]

const part = (ms, opts) => Object.fromEntries(new Intl.DateTimeFormat('en-AU', { timeZone: TZ, ...opts }).formatToParts(new Date(ms)).map(p => [p.type, p.value]))

// "Saturday 9 January", "9 January" and "10am"
export function startDate(ms, { weekday = true } = {}) {
  const p = part(ms, { weekday: 'long', day: 'numeric', month: 'long' })
  return `${weekday ? p.weekday + ' ' : ''}${p.day} ${p.month}`
}
export function startTime(ms) {
  const p = part(ms, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })
  const h = Number(p.hour)
  return `${h % 12 || 12}${p.minute === '00' ? '' : ':' + p.minute}${h < 12 ? 'am' : 'pm'}`
}
// "Saturday 9 January at 10am, Sydney time"
export const startLabel = ms => `${startDate(ms)} at ${startTime(ms)}, Sydney time`

// Did this member join for one of these dates? Set dates are exactly on the hour; a plan that
// started when someone joined or checked in never is. (Works for past dates after START changes.)
export const isSetStart = at => !!at && new Date(at).getTime() % (60 * 60 * 1000) === 0
