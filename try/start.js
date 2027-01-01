// Starts a free chat with Skaiy from one tapped answer, then opens the app on it. Used by /try, the
// Do With Life quiz (both through steps.js) and the first Compass step on dowithlife.com.
// "This is me" (track.js, ?me=on): the server marks what this browser makes as not counted.
export const isMe = () => { try { return localStorage.getItem('acc_me') === '1' || new URLSearchParams(location.search).get('me') === 'on' } catch { return false } }

export function adSource() {
  const p = new URLSearchParams(location.search), out = {}
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ref']) if (p.get(k)) out[k] = p.get(k)
  if (isMe()) out.me = true
  return out
}

export async function post(url, body, failed = 'That didn’t work. Please try again in a minute.', session = '') {
  let res
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) }, body: JSON.stringify(body) })
  } catch { throw new Error('We couldn’t reach Skaiy just then. Check your connection and try again.') }
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || failed)
  return d
}

// Makes the chat without leaving the page, and returns its session.
export async function createChat(need, source = adSource()) {
  const d = await post('/api/newpage/demo', { action: 'start', need, source, website: '' })
  if (!d.session) throw new Error('That didn’t work. Please try again in a minute.')
  return d.session
}

const signIn = session => { try { localStorage.setItem('np_app_session', session) } catch { throw new Error('Your browser is blocking storage, so the chat can’t open. Try again outside private browsing.') } }
export function openChat(session, where = 'coach') {
  signIn(session)
  location.href = '/app#' + where
}

// Straight to paying for the whole Compass (content/compass.js, WHOLE). Coming back from Stripe opens the app.
export async function buyCompass(session) {
  signIn(session)
  const d = await post('/api/newpage/app', { action: 'doc_checkout', doc: 'compass' }, undefined, session)
  location.href = d.open ? '/app#tools/compass' : d.url
}
