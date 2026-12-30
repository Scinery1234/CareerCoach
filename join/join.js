// Joining: the $25-a-month membership, or (/join?plan=program) the four-week Do With Life program,
// paid by card (Stripe) or with a scholarship code.
// Prices shown here are only for display. The server works out what you're charged.
import { nextStart, startLabel } from '/content/start-dates.js'

const $ = id => document.getElementById(id)
const PRICE = { program: 250, hour: 150, max: 8 }
const S = { hours: 0, code: null, codeOk: false, busy: false, plan: new URLSearchParams(location.search).get('plan') === 'program' ? 'program' : 'tools' }
const money = n => `$${n.toLocaleString('en-AU')}`
const text = (el, t) => { el.textContent = t }

// The four-week program: one payment, extra hours if they want them, or a scholarship code.
function render() {
  if (S.plan === 'tools') return renderTools()
  text($('p-start'), `Starts ${startLabel(nextStart())}.`)
  $('hours-field').hidden = S.codeOk; $('j-code').closest('.field').hidden = false
  const total = S.codeOk ? 0 : PRICE.program + S.hours * PRICE.hour
  const box = $('summary'); box.replaceChildren()
  const row = (l, r, cls) => { const d = document.createElement('div'); d.className = 'sum ' + (cls || ''); const a = document.createElement('span'), b = document.createElement('span'); a.textContent = l; b.textContent = r; d.append(a, b); box.append(d) }
  row('Four-week program, with one session', S.codeOk ? '$0' : money(PRICE.program))
  if (S.hours > 0 && !S.codeOk) row(`${S.hours} extra session${S.hours === 1 ? '' : 's'}`, money(S.hours * PRICE.hour))
  if (S.codeOk) row('Scholarship', 'covered')
  row('Total', money(total), 'total')
  text($('h-val'), String(S.hours))
  $('h-minus').disabled = S.hours <= 0 || S.codeOk
  $('h-plus').disabled = S.hours >= PRICE.max || S.codeOk
  text($('j-submit'), S.busy ? 'One moment…' : S.codeOk ? 'Join with my scholarship' : `Pay ${money(total)} and join`)
  $('j-submit').disabled = S.busy
  $('j-fine').replaceChildren(S.codeOk ? 'Nothing to pay. ' : 'You pay by card on the next page, once. Full refund in the first 7 days. ', 'Coaching, not therapy. For people 18 and over. ',
    Object.assign(document.createElement('a'), { href: '/program', textContent: 'About the program' }), ' · ', Object.assign(document.createElement('a'), { href: '/terms', textContent: 'Terms' }))
}

// The membership: a free trial when the server offers one, then $25 a month. Renews monthly.
let TRIAL = null
function renderTools() {
  if (TRIAL === null) { TRIAL = 0; post({ action: 'quote' }).then(q => { TRIAL = q.trialDays || 0; render() }).catch(() => {}) }
  const t = TRIAL || 0
  document.querySelector('#form-screen .for-tools .note').textContent = t ? 'free trial' : 'join'
  document.querySelector('#form-screen .for-tools h1').replaceChildren(t ? 'Start your ' : 'Start ', Object.assign(document.createElement('span'), { className: 'hl', textContent: t ? (t === 7 ? 'free week' : `${t} free days`) : 'AI Career Coach' }))
  document.querySelector('#form-screen .for-tools .lead').textContent = t ? `Skaiy the AI Coach, the Compass, the Career Direction Report, your planner and notes. Free for ${t === 7 ? 'a week' : t + ' days'}, then $25 a month. Cancel in two taps, any time.` : 'Skaiy the AI Coach, the Compass, the Career Direction Report, your planner and notes. $25 a month, cancel any time.'
  $('hours-field').hidden = true; $('j-code').closest('.field').hidden = true
  const box = $('summary'); box.replaceChildren()
  const row = (l, r, cls) => { const d = document.createElement('div'); d.className = 'sum ' + (cls || ''); const a = document.createElement('span'), b = document.createElement('span'); a.textContent = l; b.textContent = r; d.append(a, b); box.append(d) }
  if (t) { row(`First ${t} days`, 'free'); row('Then, each month', '$25'); row('Today', '$0', 'total') }
  else { row('AI Career Coach membership, monthly', '$25 / month'); row('Today', '$25', 'total') }
  text($('j-submit'), S.busy ? 'One moment…' : t ? 'Try for free' : 'Pay $25 and start')
  $('j-submit').disabled = S.busy
  text($('j-fine'), (t ? `Card details on the next page, nothing charged today. We email you three days before the trial ends. After it, $25 a month until you cancel, which you can do any time from the app. ` : 'Pay by card on the next page. Renews each month at $25 until you cancel, which you can do any time from the app. You keep access to the end of the month you’ve paid for. ') + 'Each month includes 300 messages to Skaiy; everything else is unlimited. Coaching, not therapy. For people 18 and over.')
}

async function post(body) {
  const res = await fetch('/api/newpage/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong. Please try again.'); e.code = data.code; throw e }
  return data
}

$('h-minus').addEventListener('click', () => { S.hours = Math.max(0, S.hours - 1); render() })
$('h-plus').addEventListener('click', () => { S.hours = Math.min(PRICE.max, S.hours + 1); render() })

async function applyCode() {
  const code = $('j-code').value.trim()
  const msg = $('code-msg')
  if (!code) { S.codeOk = false; S.code = null; text(msg, ''); render(); return }
  try {
    const q = await post({ action: 'quote', plan: 'program', hours: 0, code })
    S.codeOk = !!q.scholarship; S.code = code; S.hours = 0
    text(msg, 'Scholarship applied. There’s nothing to pay.')
    msg.style.color = '#1d6b3a'
  } catch (e) { S.codeOk = false; S.code = null; text(msg, e.message); msg.style.color = '#B3261E' }
  render()
}
$('code-apply').addEventListener('click', applyCode)
$('j-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyCode() } })

$('join-form').addEventListener('submit', async e => {
  e.preventDefault()
  const err = $('j-error'); err.hidden = true
  const name = $('j-name').value.trim(), email = $('j-email').value.trim()
  if (!name) { text(err, 'Add your name.'); err.hidden = false; $('j-name').focus(); return }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { text(err, 'Add the email you want to use for AI Career Coach.'); err.hidden = false; $('j-email').focus(); return }
  S.busy = true; render()
  // A code they typed but didn't apply: check it first, so nobody with a free place is sent to pay.
  if (S.plan === 'program' && $('j-code').value.trim() && !S.codeOk) { await applyCode(); if (!S.codeOk) { S.busy = false; render(); $('code-more').open = true; $('j-code').focus(); return } }
  try {
    const d = await post({ action: 'start', plan: S.plan, name, email, hours: S.plan === 'tools' ? 0 : S.hours, code: S.plan !== 'tools' && S.codeOk ? S.code : undefined, website: $('j-website').value })
    if (d.joined) { showDone({ scholarship: true, email, session: d.session, startsAt: d.startsAt }); return }
    if (d.url) { location.href = d.url; return }
    throw new Error('Something went wrong. Please try again.')
  } catch (e2) {
    text(err, e2.message); err.hidden = false
    if (e2.code === 'email_taken') err.append(' ', Object.assign(document.createElement('a'), { href: '/app', textContent: 'Sign in' }))
  }
  S.busy = false; render()
})

// Where they were when they joined (app/join-card.js), so the button takes them back to it.
const BACK = { compass: { href: '/app#tools/compass', label: 'Carry on with step 6', line: 'Tap the button below. Your Compass is just as you left it, and step 6 is open.' }, report: { href: '/app#tools/report', label: 'Open my Career Direction Report', line: 'Tap the button below to make your Career Direction Report.' } }
let back = null

function signIn(session) { try { localStorage.setItem('np_app_session', session); return true } catch { return false } }

// The thank-you screen. If we can sign them in, the button takes them straight into the app.
function showDone({ scholarship = false, email = '', session = null, checking = false, problem = '', plan = S.plan, trial = !!TRIAL, startsAt = null } = {}) {
  $('form-screen').hidden = true; $('cancel-screen').hidden = true; $('done-screen').hidden = false
  const signedIn = session ? signIn(session) : false
  text($('done-title'), checking ? 'Thanks. One moment…' : 'You’re in. Welcome to AI Career Coach.')
  const starts = startsAt ? new Date(startsAt).getTime() : 0
  text($('done-text'), problem || (checking ? 'We’re confirming your details.'
    : scholarship ? `Your scholarship is confirmed${signedIn ? ', and you’re signed in' : ''}.`
      : (trial ? 'Your free trial has started. Nothing has been charged' : 'Your payment went through') + (signedIn ? ', and you’re signed in.' : '.')) + (!checking && starts > Date.now() ? ` Your four weeks start on ${startLabel(starts)}.` : ''))
  const next = $('done-next'); next.replaceChildren()
  // The steps show while the payment is still being confirmed, so there's something to read.
  if (!problem) {
    const steps = plan === 'tools' ? [
      checking ? 'We’ll sign you in here in a moment, and a welcome email is on its way.' : signedIn ? back?.line || 'Tap the button below to open AI Career Coach.' : `Open the welcome email we’ve sent${email ? ' to ' + email : ''}. Its button signs you straight in.`,
      'Do the 2-minute check-in under Me, so Skaiy knows where you’re starting from.',
      'Say hello to Skaiy in the Coach tab, then look in Tools for the Compass and the writers.'
    ] : [
      checking ? 'We’ll sign you in here in a moment, and a welcome email is on its way.' : signedIn ? 'Open the app. Skaiy and the tools are ready now.' : `Open the welcome email we’ve sent${email ? ' to ' + email : ''}. Its button signs you straight in. (Check your junk folder if it’s not there in a few minutes.)`,
      'Do the 2-minute check-in under Me to get your plan. If you’ve taken the quiz, it’s already there.',
      'Book your session with a human coach under Tools. Week 2 or 3 is best.'
    ]
    steps.forEach(t => { const li = document.createElement('li'); li.textContent = t; next.append(li) })
  }
  const go = $('done-go'); go.hidden = !!checking
  go.textContent = signedIn ? back?.label || 'Open AI Career Coach' : 'Sign in to AI Career Coach'
  go.setAttribute('href', signedIn ? back?.href || '/app#today' : '/app')
  window.scrollTo({ top: 0 })
}

async function claim(sid) {
  showDone({ checking: true })
  // Stripe usually confirms within a second or two, so check often rather than waiting long.
  for (let i = 0; i < 8; i++) {
    try {
      const d = await post({ action: 'claim', sid })
      if (d.already) { showDone({ problem: 'You already have a membership with this email, so we stopped the second one and kept the first. Sign in below to carry on.' }); return }
      if (d.plan === 'program') { window.trackSale?.(sid, 'Purchase', { value: d.amount, currency: 'AUD' }); showDone({ email: d.email, session: d.session, startsAt: d.startsAt }); return }
      window.trackSale?.(sid, 'start_trial', { value: 0, currency: 'AUD' }) // nothing is charged until the trial ends
      showDone({ email: d.email, session: d.session, trial: d.trial }); return
    } catch (e) {
      if (e.code !== 'not_paid') { showDone({ problem: e.message }); return }
      await new Promise(r => setTimeout(r, i < 3 ? 1000 : 2000))
    }
  }
  showDone({ problem: 'Your payment is still being confirmed. Your welcome email will arrive in a few minutes with a link to sign in.' })
}

const q = new URLSearchParams(location.search)
if (q.get('done')) { const sid = q.get('sid'); back = Object.hasOwn(BACK, q.get('to') || '') ? BACK[q.get('to')] : null; history.replaceState(null, '', location.pathname + (S.plan === 'program' ? '?plan=program' : '')); sid ? claim(sid) : showDone() }
else if (q.get('cancelled')) { $('form-screen').hidden = true; $('cancel-screen').hidden = false }
$('cancel-back').addEventListener('click', () => { $('cancel-screen').hidden = true; $('form-screen').hidden = false })
const pre = q.get('code'); if (pre) { $('j-code').value = pre; applyCode() }
if (pre || location.hash === '#code') $('code-more').open = true
render()
