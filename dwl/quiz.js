// The Do With Life quiz: one question (what's in the way right now?), then help that fits the
// answer: a chat with Skaiy, or one of the steps in /try/steps.js. The steps email what they made
// with a free 4-week plan; the plans live in /quiz-logic.js, shared with the server.
import { buildQuestions, score } from '/quiz-logic.js'
import { startChat } from '/try/start.js'
import { h, openStep, HAS_STEP } from '/try/steps.js'

const BRAND = 'dwl'

const app = document.getElementById('app')

const params = new URLSearchParams(location.search)
const source = {
  utm_source: params.get('utm_source'),
  utm_medium: params.get('utm_medium'),
  utm_campaign: params.get('utm_campaign'),
  utm_content: params.get('utm_content'),
  ref: params.get('ref') || (document.referrer ? new URL(document.referrer).hostname : null)
}

function sessionId() {
  try {
    let id = sessionStorage.getItem('dwl_sid')
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('dwl_sid', id) }
    return id
  } catch { return 'nostore-' + Math.random().toString(36).slice(2) }
}
const SID = sessionId()

// Ad conversions (track.js): QuizStart, ChatStart, and Lead for an emailed copy.
function adTrack(name, params = {}) {
  try { if (typeof window.track === 'function') window.track(name, params) } catch {}
}

// "This is me" devices (track.js, ?me=on) send no quiz events.
const isMe = () => { try { return localStorage.getItem('acc_me') === '1' || new URLSearchParams(location.search).get('me') === 'on' } catch { return false } }

function track(event, extra = {}) {
  if (isMe()) return
  const body = JSON.stringify({ sessionId: SID, event, ...extra, source: { ...source, brand: BRAND } })
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/newpage/event', new Blob([body], { type: 'application/json' }))) return
  } catch {}
  fetch('/api/newpage/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}

const fresh = () => ({ step: 'start', answers: {}, chatBusy: false, error: '' })
let S = fresh()

function go(step, patch = {}) {
  Object.assign(S, patch, { step, error: '' })
  render()
  window.scrollTo({ top: 0 })
  const heading = app.querySelector('h1, h2')
  if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }) }
}

// Straight into a chat with Skaiy, on what they tapped.
async function chat(need) {
  if (S.chatBusy) return
  S.chatBusy = true; S.error = ''; render()
  adTrack('ChatStart', { place: 'quiz' })
  try { await startChat(need, { ...source, brand: BRAND, via: 'quiz' }) } catch (e) { S.chatBusy = false; S.error = e.message; render() }
}
// Coming back with the browser's Back button: the answers work again.
addEventListener('pageshow', e => { if (e.persisted) go('start', fresh()) })

// Screens
// The question is on the start screen itself: people arriving from an ad can answer straight away.
function startScreen() {
  const q = buildQuestions()[0]
  // QuizStart is a Meta Pixel event, so the ads can be set to find people who start the quiz.
  const pick = v => {
    if (S.chatBusy) return
    S.answers = { need: v }
    track('start'); adTrack('QuizStart', { place: 'quiz' }); track('answer', { question: 'need', index: 1, where: v })
    if (v === 'start') return chat(v)
    render()
    setTimeout(() => go(HAS_STEP(v) ? 'step' : 'other'), 180)
  }
  // Kept short so all the answers fit on a phone screen inside the Facebook or Instagram app.
  return h('section', { class: 'screen start' },
    h('span', { class: 'kicker' }, 'Free · one question · no account'),
    h('h1', {}, 'What’s ', h('em', {}, 'in the way'), ' right now?'),
    h('p', { class: 'lead' }, 'Tap one and get help with it straight away.'),
    h('div', { class: 'answers', role: 'group', 'aria-label': q.text },
      q.opts.map(o => h('button', { class: 'answer', type: 'button', 'aria-pressed': String(S.answers.need === o.v), disabled: S.chatBusy, onclick: () => pick(o.v) }, S.chatBusy && S.answers.need === o.v ? 'Opening Skaiy…' : o.l))),
    S.error && h('p', { class: 'error', role: 'alert' }, S.error),
    h('p', { class: 'small muted' }, 'Going through a hard time? ',
      h('button', { class: 'inline-link', type: 'button', onclick: () => go('safety') }, 'Support is available any time'), '.')
  )
}

// "Something else": they tell Skaiy in their own words, or go back and pick the closest one.
function otherScreen() {
  return h('section', { class: 'screen' },
    h('span', { class: 'kicker' }, 'Something else'),
    h('h2', {}, 'Tell Skaiy in your own words'),
    h('p', { class: 'lead' }, 'Skaiy is an AI career coach. Say what’s going on, and it will help you find a next step. Free, no sign-up.'),
    S.error && h('p', { class: 'error', role: 'alert' }, S.error),
    h('button', { class: 'btn btn-main', type: 'button', disabled: S.chatBusy, onclick: () => chat('other') }, S.chatBusy ? 'Opening…' : 'Talk to Skaiy'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('start') }, '← Pick the closest answer instead'))
}

function safetyScreen() {
  const services = [
    ['Lifeline', '24/7 crisis support in Australia', '13 11 14', 'tel:131114'],
    ['Beyond Blue', 'Mental health support in Australia', '1300 22 4636', 'tel:1300224636'],
    ['13YARN', 'Aboriginal and Torres Strait Islander crisis support', '13 92 76', 'tel:139276'],
    ['Outside Australia', 'Find a free helpline near you', 'findahelpline.com', 'https://findahelpline.com'],
    ['Emergency', 'If you’re in immediate danger', '000', 'tel:000']
  ]
  return h('section', { class: 'screen' },
    h('h2', {}, 'Support, any time'),
    h('p', { class: 'lead' }, 'If you’re going through a hard time, these services are free and confidential.'),
    h('div', { class: 'services' }, services.map(([name, desc, num, href]) =>
      h('div', { class: 'service' }, h('div', {}, h('b', {}, name), h('span', {}, desc)), h('a', { href }, num)))),
    h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => go('start') }, 'Back')
  )
}

// What fits their answer: support, a job ad read for them, or directions. Shared with /try.
function stepScreen() {
  const root = h('div', {})
  openStep(S.answers.need, {
    root, source: { ...source, brand: BRAND, via: 'quiz' }, brand: BRAND, sessionId: SID,
    onBack: () => go('start', fresh()),
    onResult: () => track('result', { quadrant: score(S.answers).quadrant }),
    onChat: () => adTrack('ChatStart', { place: 'quiz' }), onLead: () => adTrack('Lead', { place: 'quiz' })
  })
  return root
}

// Render
let lastScreen = null
function render() {
  const screens = { start: startScreen, other: otherScreen, safety: safetyScreen, step: stepScreen }
  const active = document.activeElement?.id
  const screen = (screens[S.step] || startScreen)()
  const key = S.step
  if (key !== lastScreen) screen.classList.add('enter')
  lastScreen = key
  app.replaceChildren(screen)
  if (active && document.getElementById(active)) document.getElementById(active).focus()
}

render()
track('view')
