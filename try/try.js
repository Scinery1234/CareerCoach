// The page the Skaiy ads open: one question. The tap starts the chat, or shows the step that fits (steps.js).
import { startChat, adSource } from '/try/start.js'
import { openStep, HAS_STEP } from '/try/steps.js'

const err = document.getElementById('t-error'), back = document.getElementById('t-back')
const buttons = [...document.querySelectorAll('[data-need]')]
const source = adSource()

const isMe = () => { try { return localStorage.getItem('acc_me') === '1' } catch { return false } }
const sid = (() => { try { let id = sessionStorage.getItem('try_sid'); if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('try_sid', id) } return id } catch { return 'nostore' } })()
function count(event, where) {
  if (isMe()) return
  const body = JSON.stringify({ sessionId: sid, event, where, source })
  try { if (navigator.sendBeacon?.('/api/newpage/event', new Blob([body], { type: 'application/json' }))) return } catch {}
  fetch('/api/newpage/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}

// Someone already signed in, or part way through a chat, gets a way back instead of losing it.
try { back.hidden = !localStorage.getItem('np_app_session') } catch {}

const ask = document.getElementById('t-ask'), step = document.getElementById('t-step')
const show = on => { step.hidden = !on; ask.hidden = on }
const chatStarted = () => { try { window.track?.('ChatStart', { place: 'try' }) } catch {} }

for (const b of buttons) b.addEventListener('click', async () => {
  err.hidden = true
  const need = b.dataset.need
  if (HAS_STEP(need)) {
    count('try_start', need)
    show(true)
    openStep(need, {
      root: step, source, sessionId: sid, brand: document.documentElement.dataset.brand || 'aicc',
      onBack: () => { show(false); b.focus() },
      onResult: n => count('try_result', n), onChat: chatStarted,
      onLead: () => { try { window.track?.('Lead', { place: 'try' }) } catch {} }
    })
    return
  }
  for (const x of buttons) x.disabled = true
  b.setAttribute('aria-busy', 'true')
  count('try_start', need)
  chatStarted()
  try { await startChat(need, source) } catch (e) {
    err.textContent = e.message; err.hidden = false
    for (const x of buttons) x.disabled = false
    b.removeAttribute('aria-busy')
  }
})
// Coming back with the browser's Back button: the answers work again.
addEventListener('pageshow', e => { if (e.persisted) for (const x of buttons) { x.disabled = false; x.removeAttribute('aria-busy') } })
count('try_view')
