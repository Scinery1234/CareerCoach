// Booking a session with a human coach, for anyone. Times come from the coach's availability;
// the server checks the time again and works out the price. Payment is on Stripe Checkout.
const $ = id => document.getElementById(id)
const S = { date: null, slot: null, slots: null, busy: false }
const DAYS_SHOWN = 28
const pad = n => String(n).padStart(2, '0')
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fmtDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }) }
const fmtHour = h => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
const brand = () => (window.BRAND && window.BRAND.id) || 'aicc'

function button(label, sub, pressed, onclick) {
  const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(pressed)); b.textContent = label
  if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s) }
  b.addEventListener('click', onclick); return b
}

function renderDays() {
  const box = $('days'); box.replaceChildren()
  const start = new Date(); start.setDate(start.getDate() + 1) // at least a day's notice
  for (let i = 0; i < DAYS_SHOWN; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i)
    const v = ymd(d)
    box.append(button(d.toLocaleDateString('en-AU', { weekday: 'short' }), d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }), S.date === v, () => pickDay(v)))
  }
}

async function pickDay(date) {
  S.date = date; S.slot = null; S.slots = null; renderDays(); render()
  $('time-field').hidden = false; $('times-msg').textContent = 'Finding open times…'
  try {
    const r = await fetch(`/api/bookings/public?date=${date}`)
    const d = await r.json()
    if (S.date !== date) return
    S.slots = r.ok ? d.slots || [] : []
  } catch { S.slots = [] }
  render()
}

function render() {
  const times = $('times'); times.replaceChildren()
  if (S.slots) {
    for (const sl of S.slots) times.append(button(sl.label || fmtHour(sl.hour), '', S.slot === sl, () => { S.slot = sl; render() }))
    $('times-msg').textContent = S.slots.length ? '' : 'No open times that day. Please try another day.'
  }
  const box = $('summary'); box.replaceChildren()
  if (S.date && S.slot) {
    const row = (l, r, cls) => { const d = document.createElement('div'); d.className = 'sum ' + (cls || ''); const a = document.createElement('span'), b = document.createElement('span'); a.textContent = l; b.textContent = r; d.append(a, b); box.append(d) }
    row(`${fmtDay(S.date)}, ${S.slot.label || fmtHour(S.slot.hour)} Sydney time`, '60 minutes')
    row('Total', '$150', 'total')
  }
  $('b-submit').textContent = S.busy ? 'One moment…' : 'Pay $150 and book'
  $('b-submit').disabled = S.busy
}

$('book-form').addEventListener('submit', async e => {
  e.preventDefault()
  const err = $('b-error'); err.hidden = true
  const fail = (t, el) => { err.textContent = t; err.hidden = false; if (el) el.focus() }
  const name = $('b-name').value.trim(), email = $('b-email').value.trim()
  if (!S.date || !S.slot) return fail('Choose a day and a time.')
  if (!name) return fail('Add your name.', $('b-name'))
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Add your email, so we can send the details.', $('b-email'))
  S.busy = true; render()
  try {
    const r = await fetch('/api/bookings/public', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, date: S.date, hour: S.slot.hour, start: S.slot.start, brand: brand(), website: $('b-website').value }) })
    const d = await r.json().catch(() => ({}))
    if (r.ok && d.url) { if (window.track) window.track('book_click', { where: 'book' }); location.href = d.url; return }
    if (d.code === 'taken') pickDay(S.date)
    fail(d.error || 'Something went wrong. Please try again.')
  } catch { fail('Something went wrong. Please try again.') }
  S.busy = false; render()
})

const q = new URLSearchParams(location.search)
if (q.get('paid')) { $('form-screen').hidden = true; $('done-screen').hidden = false; history.replaceState(null, '', location.pathname) }
else if (q.get('cancelled')) { $('form-screen').hidden = true; $('cancel-screen').hidden = false; history.replaceState(null, '', location.pathname) }
$('cancel-back').addEventListener('click', () => { $('cancel-screen').hidden = true; $('form-screen').hidden = false })
renderDays(); render()
