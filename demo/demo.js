// The demo's front door. One tap makes a 24-hour member and opens the app on Skaiy.
const $ = id => document.getElementById(id)
const KEY = 'np_app_session'
let needsCode = false
// /demo/test: the test demo (200 messages, 14 days, no invite code).
const TEST = /^\/demo\/test/.test(location.pathname)

async function api(body) {
  const res = await fetch('/api/newpage/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { code: data.code })
  return data
}

async function init() {
  try { if (localStorage.getItem(KEY)) $('resume-note').hidden = false } catch {}
  try {
    const info = await api({ action: 'info', test: TEST }); needsCode = !!info.needsCode; $('code-field').hidden = !needsCode
    if (info.available === false) { const err = $('d-error'); err.textContent = 'The demo is being set up and Skaiy isn’t switched on yet. Please check back soon.'; err.hidden = false; $('d-start').disabled = true }
  } catch {}
  const code = new URL(location.href).searchParams.get('code')
  if (code) $('d-code').value = code
}

// The test demo: ask for the link by email; the link itself (?t=) starts or reopens the demo.
const LINK = TEST ? new URL(location.href).searchParams.get('t') : null
async function startTest() {
  const err = $('d-error'); err.hidden = true
  const btn = $('d-start'); btn.disabled = true; btn.textContent = 'Opening your test demo…'
  try {
    const d = await api({ action: 'start', test: true, t: LINK })
    try { localStorage.setItem(KEY, d.session) } catch {}
    location.replace('/app#coach')
  } catch (ex) {
    history.replaceState(null, '', location.pathname)
    err.textContent = ex.message; err.hidden = false
    btn.disabled = false; btn.textContent = 'Email me my link'
  }
}

$('start-form').addEventListener('submit', async e => {
  e.preventDefault()
  const err = $('d-error'); err.hidden = true
  if (TEST) {
    const email = $('d-email').value.trim(), sent = $('d-sent'), btn = $('d-start')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Enter the email you were invited with.'; err.hidden = false; $('d-email').focus(); return }
    btn.disabled = true; btn.textContent = 'Sending…'; sent.hidden = true
    try { await api({ action: 'test_link', email, website: $('d-website').value }); sent.textContent = `Check your email: we sent a link to ${email}. It works for 60 minutes.`; sent.hidden = false }
    catch (ex) { err.textContent = ex.message; err.hidden = false }
    btn.disabled = false; btn.textContent = 'Email me my link'
    return
  }
  const btn = $('d-start'); btn.disabled = true; btn.textContent = 'Setting up your demo…'
  try {
    const d = await api({ action: 'start', test: TEST, code: $('d-code').value.trim(), website: $('d-website').value })
    try { localStorage.setItem(KEY, d.session); localStorage.setItem('np_sky_seen', '') ; localStorage.removeItem('np_sky_seen') } catch {}
    location.href = '/app#coach'
  } catch (ex) {
    err.textContent = ex.message; err.hidden = false
    if (ex.code === 'code') { $('code-field').hidden = false; $('d-code').focus() }
    btn.disabled = false; btn.textContent = TEST ? 'Start the test demo' : 'Start the demo'
  }
})
init()
if (LINK) startTest()
