// The program page: fills in the next start dates (the page reads fine without them) and sends
// scholarship applications.
import { upcomingStarts, startDate, startTime, startLabel } from '/content/start-dates.js'

const $ = id => document.getElementById(id)
const starts = upcomingStarts(3)
const fill = (sel, t) => { for (const el of document.querySelectorAll(sel)) el.textContent = t }
fill('[data-next-date]', startDate(starts[0]))
fill('[data-next-time]', `The next start, ${startTime(starts[0])}, Sydney time.`)
fill('[data-next-start]', `The next start is ${startLabel(starts[0])}.`)

$('starts').replaceChildren(...starts.map((t, i) => {
  const li = document.createElement('li'), b = document.createElement('b')
  b.textContent = startDate(t)
  li.append(b, `${startTime(t)}${i === 0 ? ', next start' : ''}`)
  return li
}))
$('starts').hidden = false

// ── Scholarships ─────────────────────────────────────────────────
function finished(title, text) {
  $('sc-form').hidden = true
  $('sc-done-title').textContent = title
  $('sc-done-text').textContent = text
  $('sc-done').hidden = false
  $('sc-done').focus()
}

$('sc-form').addEventListener('submit', async e => {
  e.preventDefault()
  const value = id => $(id).value.trim()
  const error = (text, id) => { $('sc-error').textContent = text; $('sc-error').hidden = false; if (id) $(id).focus() }
  $('sc-error').hidden = true
  for (const [id, text] of [['sc-name', 'Add your name.'], ['sc-email', 'Add your email, so we can reply.'], ['sc-about', 'Tell us a little about yourself.'], ['sc-situation', 'Tell us about your situation.']]) {
    if (!value(id) || (id === 'sc-email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value(id)))) return error(text, id)
  }
  const btn = $('sc-submit'), label = btn.textContent
  btn.disabled = true; btn.textContent = 'Sending…'
  try {
    const res = await fetch('/api/newpage/scholarship', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: value('sc-name'), email: value('sc-email'), about: value('sc-about'), situation: value('sc-situation'), website: $('sc-website').value })
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
    if (data.full) return finished('This month’s places have all been given', `Applications reopen on ${data.reopens}. In the meantime, the quiz and your 4-week plan are free.`)
    finished(`Thanks, ${value('sc-name').split(' ')[0]}.`, 'A person reads every application and will reply by email.')
  } catch (err) {
    error(err instanceof TypeError ? 'We couldn’t reach the site. Check your connection and try again.' : err.message)
  } finally { btn.disabled = false; btn.textContent = label }
})
