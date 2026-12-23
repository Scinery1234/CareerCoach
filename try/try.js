// The page the Skaiy ads open: one question, and the tap starts the chat.
import { startChat, adSource } from '/try/start.js'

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

for (const b of buttons) b.addEventListener('click', async () => {
  err.hidden = true
  for (const x of buttons) x.disabled = true
  b.setAttribute('aria-busy', 'true')
  count('try_start', b.dataset.need)
  try { window.track?.('ChatStart', { place: 'try' }) } catch {}
  try { await startChat(b.dataset.need, source) } catch (e) {
    err.textContent = e.message; err.hidden = false
    for (const x of buttons) x.disabled = false
    b.removeAttribute('aria-busy')
  }
})
// Coming back with the browser's Back button: the answers work again.
addEventListener('pageshow', e => { if (e.persisted) for (const x of buttons) { x.disabled = false; x.removeAttribute('aria-busy') } })
count('try_view')
