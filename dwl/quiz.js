// The Do With Life quiz: one question (what's in the way right now?), then one small step, their
// email, and the free kit that fits their answer. On the email screen they get one thing to try before we
// ask (giveFirst; the words are FIRST in /content/kits.js). The steps are in /try/steps.js, shared with the
// AI Career Coach page; what's in each kit is in /content/kits.js, shared with the email.
import { buildQuestions, NEEDS } from '/quiz-logic.js'
import { isMe } from '/try/start.js'
import { h, openStep } from '/try/steps.js'

const BRAND = 'dwl'

const app = document.getElementById('app')

const params = new URLSearchParams(location.search)
const source = {
  utm_source: params.get('utm_source'),
  utm_medium: params.get('utm_medium'),
  utm_campaign: params.get('utm_campaign'),
  utm_content: params.get('utm_content'),
  ref: params.get('ref') || (document.referrer ? new URL(document.referrer).hostname : null),
  ...(isMe() ? { me: true } : {})
}

function sessionId() {
  try {
    let id = sessionStorage.getItem('dwl_sid')
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('dwl_sid', id) }
    return id
  } catch { return 'nostore-' + Math.random().toString(36).slice(2) }
}
const SID = sessionId()

// Ad conversions (track.js): QuizStart, Lead for an email, and ChatStart.
function adTrack(name, params = {}) {
  try { if (typeof window.track === 'function') window.track(name, params) } catch {}
}

// "This is me" devices (track.js, ?me=on) send no quiz events.
function track(event, extra = {}) {
  if (isMe()) return
  const body = JSON.stringify({ sessionId: SID, event, ...extra, source: { ...source, brand: BRAND } })
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/newpage/event', new Blob([body], { type: 'application/json' }))) return
  } catch {}
  fetch('/api/newpage/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}

const fresh = () => ({ step: 'start', answers: {} })
// An ad that asks the question itself can link straight to the next step: /quiz?need=start.
const asked = NEEDS.some(n => n.v === params.get('need')) ? params.get('need') : null
let S = asked ? { step: 'step', answers: { need: asked } } : fresh()
let counted = !asked
const counts = need => { track('start'); adTrack('QuizStart', { place: 'quiz' }); track('answer', { question: 'need', index: 1, where: need }) }

function go(step, patch = {}) {
  Object.assign(S, patch, { step })
  render()
  window.scrollTo({ top: 0 })
  const heading = app.querySelector('h1, h2')
  if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }) }
}

// Coming back with the browser's Back button: the answers work again.
addEventListener('pageshow', e => { if (e.persisted) go('start', fresh()) })

// Screens
// The question is on the start screen itself: people arriving from an ad can answer straight away.
function startScreen() {
  const q = buildQuestions()[0]
  // QuizStart is a Meta Pixel event, so the ads can be set to find people who start the quiz.
  const pick = v => {
    if (S.answers.need) return
    S.answers = { need: v }
    counts(v)
    render()
    setTimeout(() => go('step'), 180)
  }
  // Kept short so all the answers fit on a phone screen inside the Facebook or Instagram app.
  return h('section', { class: 'screen start' },
    h('span', { class: 'kicker' }, 'Free · one question · no card'),
    h('h1', {}, 'What’s ', h('em', {}, 'in the way'), ' right now?'),
    h('p', { class: 'lead' }, 'Tap one and get a free kit for it: the right tool, an AI coach and a 4-week plan.'),
    h('div', { class: 'answers', role: 'group', 'aria-label': q.text },
      q.opts.map(o => h('button', { class: 'answer', type: 'button', 'aria-pressed': String(S.answers.need === o.v), onclick: () => pick(o.v) }, o.l))),
    h('p', { class: 'small muted' }, 'Going through a hard time? ',
      h('button', { class: 'inline-link', type: 'button', onclick: () => go('safety') }, 'Support is available any time'), '.')
  )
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

// The small step that fits their answer, then the email screen, then their kit. Shared with /try.
function stepScreen() {
  const root = h('div', {})
  // Arriving on this step from an ad isn't an answer yet: it counts from the first thing they tap.
  root.addEventListener('click', e => {
    if (counted || !e.target.closest('.s-choice, .s-pick, .s-btn')) return
    counted = true; counts(S.answers.need)
  }, true)
  openStep(S.answers.need, {
    root, source: { ...source, brand: BRAND, via: 'quiz' }, brand: BRAND, sessionId: SID, giveFirst: true, sellWhole: true,
    onWhole: what => track(what === 'pay' ? 'whole_pay' : 'whole_view', { where: 'quiz' }),
    onBack: () => { counted = true; go('start', fresh()) },
    onEmail: need => track('email_view', { where: need }),
    onLead: need => { track('email_done', { where: need }); adTrack('Lead', { place: 'quiz' }) },
    onChat: () => adTrack('ChatStart', { place: 'quiz' })
  })
  return root
}

// Render
let lastScreen = null
function render() {
  const screens = { start: startScreen, safety: safetyScreen, step: stepScreen }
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
