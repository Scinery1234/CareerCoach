// The page the AI Career Coach ads open. Someone picks what they need help with; steps.js takes it
// from there: one small step, their email, then their free kit.
import { adSource, isMe } from '/try/start.js'
import { openStep } from '/try/steps.js'

const back = document.getElementById('t-back')
const source = adSource()

const sid = (() => { try { let id = sessionStorage.getItem('try_sid'); if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('try_sid', id) } return id } catch { return 'nostore' } })()
function count(event, where) {
  if (isMe()) return
  const body = JSON.stringify({ sessionId: sid, event, where, source })
  try { if (navigator.sendBeacon?.('/api/newpage/event', new Blob([body], { type: 'application/json' }))) return } catch {}
  fetch('/api/newpage/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}
const pixel = name => { try { window.track?.(name, { place: 'try' }) } catch {} }

// Someone already signed in, or part way through a chat, gets a way back instead of losing it.
try { back.hidden = !localStorage.getItem('np_app_session') } catch {}

const ask = document.getElementById('t-ask'), step = document.getElementById('t-step')
const show = on => { step.hidden = !on; ask.hidden = on }

for (const b of document.querySelectorAll('[data-need]')) b.addEventListener('click', () => {
  const { need, part } = b.dataset, where = part || need
  count('try_start', where)
  show(true)
  openStep(need, {
    root: step, part, source, sessionId: sid, brand: document.documentElement.dataset.brand || 'aicc',
    onBack: () => { show(false); b.focus() },
    onEmail: () => count('try_email_view', where),
    onLead: () => { count('try_email_done', where); pixel('Lead') },
    onChat: () => pixel('ChatStart')
  })
})
count('try_view')
