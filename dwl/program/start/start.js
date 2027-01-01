// The ad page: carries on from the ad that was tapped, shows the four weeks for the answer chosen,
// and keeps the ad's tags on the way to joining. The page reads and links fine without any of this.
import { PATHS, adOf } from './paths.js'
import { nextStart, startDate } from '/content/start-dates.js'
import { isMe } from '/try/start.js'

const $ = id => document.getElementById(id)
const params = new URLSearchParams(location.search)
const v = params.get('v') || ''
const ad = adOf(v)
$('h-a').textContent = ad.h[0]
$('h-b').textContent = ad.h[1]
const next = nextStart()
for (const el of document.querySelectorAll('[data-next]')) el.textContent = startDate(next)
for (const el of document.querySelectorAll('[data-next-short]')) el.textContent = startDate(next, { weekday: false })

// Counted without personal details, as the quiz is. "This is me" devices (?me=on) send nothing.
const source = { brand: 'dwl', ...Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].map(k => [k, params.get(k)])) }
let sid
try { sid = sessionStorage.getItem('dwl_sid') || crypto.randomUUID(); sessionStorage.setItem('dwl_sid', sid) } catch { sid = 'nostore-' + Math.random().toString(36).slice(2) }
function count(event, where) {
  if (isMe()) return
  const body = JSON.stringify({ sessionId: sid, event, where, source })
  try { if (navigator.sendBeacon?.('/api/newpage/event', new Blob([body], { type: 'application/json' }))) return } catch {}
  fetch('/api/newpage/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}
count('program_view', v || 'none')
try { window.track?.('ViewContent', { place: 'program-start', value: 250, currency: 'AUD' }) } catch {}

// The ad's tags go with them, so a sale can be traced to the ad that brought it.
const keep = new URLSearchParams([...params].filter(([k]) => /^(utm_[a-z]+|v|fbclid|gclid)$/.test(k)))
for (const a of document.querySelectorAll('a[data-go]')) {
  const [path, q = ''] = a.getAttribute('href').split('?')
  const all = new URLSearchParams(q)
  for (const [k, val] of keep) all.set(k, val)
  a.href = path + (String(all) ? '?' + all : '')
  a.addEventListener('click', () => count(a.dataset.go === 'join' ? 'program_join' : 'program_quiz', a.dataset.place))
}

// Your four weeks
const tabs = [...document.querySelectorAll('[data-path]')]
function pick(key, tapped) {
  for (const t of tabs) t.setAttribute('aria-pressed', String(t.dataset.path === key))
  $('weeks').replaceChildren(...PATHS[key].weeks.map(([title, end], i) => {
    const li = document.createElement('li'), n = document.createElement('span'), h = document.createElement('h3'), p = document.createElement('p')
    n.className = 'n'; n.textContent = `Week ${i + 1}`; h.textContent = title; p.textContent = end
    li.append(n, h, p)
    return li
  }))
  if (tapped) count('program_path', key)
}
for (const t of tabs) t.addEventListener('click', () => pick(t.dataset.path, true))
pick(ad.path)

// On a phone, the button follows along once the first one has gone and until the price is on screen.
const bar = $('bar')
if (bar && 'IntersectionObserver' in window) {
  const seen = { hero: true, price: false, end: false }
  const io = new IntersectionObserver(es => { for (const e of es) seen[e.target.dataset.watch] = e.isIntersecting; bar.classList.toggle('on', !seen.hero && !seen.price && !seen.end) })
  for (const el of document.querySelectorAll('[data-watch]')) io.observe(el)
}
