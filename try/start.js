// Starts a free chat with Skaiy from one tapped answer, then opens the app on it. Used by /try and
// the Do With Life quiz.
// "This is me" (track.js, ?me=on): the server marks what this browser makes as not counted.
export const isMe = () => { try { return localStorage.getItem('acc_me') === '1' || new URLSearchParams(location.search).get('me') === 'on' } catch { return false } }

export function adSource() {
  const p = new URLSearchParams(location.search), out = {}
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ref']) if (p.get(k)) out[k] = p.get(k)
  if (isMe()) out.me = true
  return out
}

export async function post(url, body, failed = 'That didn’t work. Please try again in a minute.') {
  let res
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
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

export function openChat(session, where = 'coach') {
  try { localStorage.setItem('np_app_session', session) } catch { throw new Error('Your browser is blocking storage, so the chat can’t open. Try again outside private browsing.') }
  location.href = '/app#' + where
}

export async function startChat(need, source = adSource()) { openChat(await createChat(need, source)) }
