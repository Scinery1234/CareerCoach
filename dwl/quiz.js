// The Do With Life quiz: ten questions, a result on the clarity and capacity grid,
// a 4-week plan by email, then three optional taps. Scoring and plans live in
// /quiz-logic.js, shared with the server. Calls with a coach aren't open yet,
// so asking for one puts the person on the call list.
import {
  buildQuestions, score, offersIntroCall, QUADRANTS, TIMEFRAMES, BLOCKERS, COACH, FEEL_STRUGGLING, BURNOUT_SUPPORT
} from '/quiz-logic.js'

const BRAND = 'dwl'
const JOIN_URL = '/join?ref=dowithlife'
// v2: the question order changed, so progress saved under v1 no longer lines up.
const STORE_KEY = 'dwl_quiz_v2'
// Signed in to the app on this browser: they're a member, so no trial pitch.
const SIGNED_IN = (() => { try { return !!localStorage.getItem('np_app_session') } catch { return false } })()

// Quadrant colours from the Do With Life palette. Names and words come from quiz-logic.
const COLORS = {
  recharge: { color: '#C9B8FF', tint: '#EFE9FF' },
  explore: { color: '#9FDCF7', tint: '#E3F5FD' },
  unstick: { color: '#FFC98A', tint: '#FFEEDB' },
  launch: { color: '#A8DDB9', tint: '#E4F4E9' }
}
const quad = k => ({ ...QUADRANTS[k], ...COLORS[k] })

const app = document.getElementById('app')
const countEl = document.getElementById('count')
const progressEl = document.getElementById('progress')
const barEl = document.getElementById('progress-bar')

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

// Ad conversions (track.js): a Try for free press is InitiateCheckout, a plan request is Lead.
function adTrack(name, params = {}) {
  try { if (typeof window.track === 'function') window.track(name, params) } catch {}
}

// "This is me" devices (track.js, ?me=on) send no quiz events.
const isMe = () => { try { return localStorage.getItem('acc_me') === '1' || new URLSearchParams(location.search).get('me') === 'on' } catch { return false } }

function track(event, extra = {}) {
  if (isMe()) return
  if (event === 'buy_click') adTrack('cta', { place: 'quiz_' + (extra.where || '') })
  const body = JSON.stringify({ sessionId: SID, event, ...extra, source: { ...source, brand: BRAND } })
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/newpage/event', new Blob([body], { type: 'application/json' }))) return
  } catch {}
  fetch('/api/newpage/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}

const fresh = () => ({
  step: 'start', idx: 0, answers: {}, personal: { time: null, block: null, coach: null },
  name: '', email: '', intent: 'plan', sending: false, error: '',
  leadId: null, onList: false, safetyFrom: 'quiz'
})
let S = fresh()

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ answers: S.answers, personal: S.personal, at: Date.now() })) } catch {}
}

// Tiny DOM helper.
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v)
    else if (k === 'style' && typeof v === 'object') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)))
  }
  return el
}

function go(step, patch = {}) {
  Object.assign(S, patch, { step, error: '' })
  render()
  window.scrollTo({ top: 0 })
  const heading = app.querySelector('h1, h2')
  if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }) }
}

const post = (path, body) => fetch(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
})

// Screens
// Saves an answer and moves on to the next question, or to the result after the last one.
function pickAnswer(q, idx, v) {
  S.answers[q.key] = v
  save()
  track('answer', { question: q.key, index: idx + 1 })
  render()
  setTimeout(() => {
    const next = buildQuestions(S.answers)
    if (idx >= next.length - 1) {
      if (S.answers.feel === FEEL_STRUGGLING) { track('safety_shown'); go('safety', { safetyFrom: 'quiz' }) }
      else showResult()
    } else go('q', { idx: idx + 1 })
  }, 220)
}

// The first question is on the start screen itself: people arriving from an ad can answer
// straight away, instead of reading an intro and pressing a start button first.
function startScreen() {
  const q = buildQuestions(S.answers)[0]
  // QuizStart is a Meta Pixel event, so the ads can be set to find people who start the quiz.
  const pick = v => { track('start'); adTrack('QuizStart', { place: 'quiz' }); pickAnswer(q, 0, v) }
  // Kept short so all the answers fit on a phone screen inside the Facebook or Instagram app.
  return h('section', { class: 'screen start' },
    h('span', { class: 'kicker' }, 'Free · 3 minutes · no account needed'),
    h('h1', {}, 'Where are you at with ', h('em', {}, 'your career?')),
    h('p', { class: 'lead' }, 'Answer 10 quick taps and get a 4-week plan for your next move.'),
    h('div', { class: 'first-q' },
      h('h2', {}, q.text),
      h('div', { class: 'answers', role: 'group', 'aria-label': q.text },
        q.opts.map(o => h('button', { class: 'answer', type: 'button', 'aria-pressed': String(S.answers[q.key] === o.v), onclick: () => pick(o.v) }, o.l)))),
    h('p', { class: 'small muted' }, 'Going through a hard time? ',
      h('button', { class: 'inline-link', type: 'button', onclick: () => go('safety', { safetyFrom: 'start' }) }, 'Support is available any time'), '.')
  )
}

function questionScreen() {
  const list = buildQuestions(S.answers)
  const idx = Math.min(S.idx, list.length - 1)
  const q = list[idx]
  const last = idx === list.length - 1
  const pick = v => pickAnswer(q, idx, v)
  return h('section', { class: 'screen' },
    h('span', { class: 'label' }, q.section),
    q.prompt && h('p', { class: 'muted' }, q.prompt),
    h('h2', {}, q.text),
    h('div', { class: 'answers', role: 'group', 'aria-label': q.text },
      q.opts.map(o => h('button', { class: 'answer', type: 'button', 'aria-pressed': String(S.answers[q.key] === o.v), onclick: () => pick(o.v) }, o.l))),
    last && h('p', { class: 'small muted' }, 'Tap an answer to see your result.'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => idx > 0 ? go('q', { idx: idx - 1 }) : go('start') }, '← Back')
  )
}

function safetyScreen() {
  const fromQuiz = S.safetyFrom === 'quiz'
  const services = [
    ['Lifeline', '24/7 crisis support in Australia', '13 11 14', 'tel:131114'],
    ['Beyond Blue', 'Mental health support in Australia', '1300 22 4636', 'tel:1300224636'],
    ['13YARN', 'Aboriginal and Torres Strait Islander crisis support', '13 92 76', 'tel:139276'],
    ['Outside Australia', 'Find a free helpline near you', 'findahelpline.com', 'https://findahelpline.com'],
    ['Emergency', 'If you’re in immediate danger', '000', 'tel:000']
  ]
  return h('section', { class: 'screen' },
    h('h2', {}, fromQuiz ? 'Thanks for being honest' : 'Support, any time'),
    h('p', { class: 'lead' }, fromQuiz
      ? 'It sounds like work is weighing on you a lot right now. Your career plans can wait. If it’s affecting how you feel day to day, talking to someone today matters more.'
      : 'If you’re going through a hard time, these services are free and confidential.'),
    h('div', { class: 'services' }, services.map(([name, desc, num, href]) =>
      h('div', { class: 'service' }, h('div', {}, h('b', {}, name), h('span', {}, desc)), h('a', { href }, num)))),
    fromQuiz
      ? [h('button', { class: 'btn btn-quiet', type: 'button', onclick: showResult }, 'See my result'),
         h('button', { class: 'link-btn', type: 'button', onclick: () => go('start', fresh()) }, 'I’ll come back later')]
      : h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => go('start') }, 'Back')
  )
}

function showResult() {
  track('result', { quadrant: score(S.answers).quadrant })
  go('result')
}

const clamp = n => Math.max(7, Math.min(93, n))

function resultScreen() {
  const r = score(S.answers)
  const Q = quad(r.quadrant)
  const cell = (k, bottom) => h('div', { class: 'cell' + (bottom ? ' bottom' : '') + (k === r.quadrant ? ' on' : ''), style: { background: k === r.quadrant ? COLORS[k].color : COLORS[k].tint } }, QUADRANTS[k].name)
  return h('section', { class: 'screen', style: { '--q': Q.color } },
    h('div', {},
      h('span', { class: 'kicker' }, 'You’re in'),
      h('h1', { class: 'result-name' }, h('span', { class: 'mark' }, Q.name)),
      h('p', { class: 'tag' }, Q.tag)),
    h('div', { class: 'grid-wrap' },
      h('span', { class: 'axis' }, '↑ More clarity'),
      h('div', { class: 'grid', role: 'img', 'aria-label': `Your result: ${Q.name}. Clarity ${r.clarity} out of 16, capacity ${r.capacity} out of 16.` },
        cell('unstick'), cell('launch'), cell('recharge', true), cell('explore', true),
        h('div', { class: 'dot', 'aria-hidden': 'true', style: { left: clamp(r.x) + '%', bottom: clamp(r.y) + '%' } })),
      h('span', { class: 'axis right' }, 'More capacity →')),
    h('p', {}, Q.meaning),
    h('div', { class: 'card' },
      h('span', { class: 'label' }, 'Your first week'),
      h('p', {}, Q.week1),
      r.burnout && !r.severeBurnout && h('p', { class: 'small muted' }, 'You mentioned feeling burnt out by work, so your full plan keeps every step small and puts rest first. If it’s been going on for a few weeks, it’s worth seeing your GP.')),
    r.severeBurnout && !r.struggling && h('div', { class: 'card support-card', role: 'note' },
      h('span', { class: 'label' }, 'First, look after yourself'),
      h('p', {}, 'Your answers show a lot of burnout. ' + BURNOUT_SUPPORT)),
    r.lowMood && h('p', {}, 'You mentioned work has been getting you down. Go easy on yourself with this plan, and if things get heavier, Lifeline is there on 13 11 14, any time.'),
    h('button', { class: 'btn btn-main', type: 'button', onclick: () => { track('personalise_open'); go('email', { intent: 'plan' }) } }, 'Email me my 4-week plan'),
    !r.struggling && pipCard('result'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('start', fresh()) }, 'Retake the quiz')
  )
}

// What Skaiy is, before anyone is asked to pay for it.
function pipCard(where) {
  if (SIGNED_IN) return h('div', { class: 'pip-card' },
    h('span', { class: 'label' }, 'You’re a member'),
    h('span', { class: 'offer-title' }, 'Your plan is in your app'),
    h('p', { class: 'small muted' }, 'Your Program, Skaiy and the Compass pick up from this result.'),
    h('a', { class: 'btn btn-quiet', href: '/app#plan', onclick: () => track('app_click', { where }) }, 'Open your app'))
  return h('div', { class: 'pip-card' },
    h('span', { class: 'label' }, where === 'done' ? 'About Skaiy' : 'Want a coach in your corner?'),
    h('span', { class: 'offer-title' }, 'Skaiy, your AI career coach'),
    h('ul', {},
      h('li', {}, 'The Compass: from “no idea” to a direction and three first steps'),
      h('li', {}, 'Talk through a decision until it feels like yours. Skaiy never chooses for you'),
      h('li', {}, 'Remembers your goals and what’s in the way, so you never start from scratch'),
      h('li', {}, 'A planner and notes for the small next steps')),
    h('p', { class: 'small muted' }, '7 days free, then $25/month. Cancel anytime.'),
    h('a', { class: 'btn btn-quiet', href: JOIN_URL, onclick: () => track('buy_click', { where }) }, 'Try for free')
  )
}

// Straight after the plan is sent, while they're keen: the free trial, for their result.
function trialCard(Q) {
  if (SIGNED_IN) return pipCard('done')
  return h('div', { class: 'pip-card' },
    h('span', { class: 'label' }, 'Free for 7 days'),
    h('span', { class: 'offer-title' }, `Do your ${Q.name} plan with Do With Life`),
    h('ul', {},
      h('li', {}, 'Skaiy, your AI coach, helps with every step of the plan, any time of day'),
      h('li', {}, 'The Compass: your values, who you are and your North Star, saved as you go'),
      h('li', {}, 'Your planner and reminders, so the steps don’t rely on willpower')),
    h('a', { class: 'btn btn-main', href: JOIN_URL, onclick: () => track('buy_click', { where: 'sent' }) }, 'Try Do With Life free'),
    h('p', { class: 'small muted' }, 'Nothing to pay today. Then $25 a month, cancel any time.'))
}

// "I'd like to talk to a person": members book a paid session with a human coach in the app.
function callCard(Q) {
  return h('div', { class: 'call-card', style: { background: Q.tint } },
    h('span', { class: 'offer-title' }, 'Since you’d like some support'),
    h('p', {}, 'Members can book a 60-minute online session with a human career coach, a qualified career counsellor and psychotherapist, for $150, from inside the app.'),
    h('a', { class: 'btn btn-ink', href: JOIN_URL, onclick: () => track('buy_click', { where: 'call' }) }, 'Try Do With Life free'))
}

function emailScreen() {
  const quiet = score(S.answers).struggling // no daily emails for them, so don't promise any
  return h('form', { class: 'screen', novalidate: true, onsubmit: submitLead },
    h('h2', {}, 'Where should we send your plan?'),
    quiet ? h('p', { class: 'muted' }, 'Your free 4-week plan, plus a calendar invite for your first step.') : h('p', { class: 'muted' }, h('b', {}, 'Free: '), 'your 4-week plan, plus guided support by email over the next four weeks, with a calendar invite for your first step.'),
    h('div', { class: 'card' },
      h('div', { class: 'field' },
        h('label', { for: 'dwl-name' }, 'First name'),
        h('input', { id: 'dwl-name', type: 'text', autocomplete: 'given-name', maxlength: '80', value: S.name, oninput: e => { S.name = e.target.value } })),
      h('div', { class: 'field' },
        h('label', { for: 'dwl-email' }, 'Email'),
        h('input', { id: 'dwl-email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: '200', required: true, value: S.email, oninput: e => { S.email = e.target.value } })),
      h('div', { class: 'hp', 'aria-hidden': 'true' }, h('label', { for: 'dwl-website' }, 'Leave this empty'), h('input', { id: 'dwl-website', type: 'text', tabindex: '-1', autocomplete: 'off' })),
      S.error && h('p', { class: 'error', role: 'alert' }, S.error)),
    h('button', { class: 'btn btn-main', type: 'submit', disabled: S.sending }, S.sending ? 'Sending…' : 'Send my free plan'),
    // No tick box: sending the plan includes the daily emails, said plainly here.
    !quiet && h('p', { class: 'small muted' }, 'Your plan comes first. Then, for four weeks, one short guided email a day, each with one small step. It’s all free. Unsubscribe in one click, any time.'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('result') }, '← Back to my result')
  )
}

async function submitLead(e) {
  e.preventDefault()
  if (S.sending) return
  const email = S.email.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    S.error = 'Add your email so we can send your plan.'
    render(); document.getElementById('dwl-email')?.focus(); return
  }
  S.sending = true; render()
  try {
    const res = await post('/api/newpage/lead', {
      brand: BRAND, answers: S.answers, name: S.name.trim(), email, optIn: true,
      intent: S.intent, sessionId: SID, source, tz: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return '' } })(), website: document.getElementById('dwl-website')?.value || ''
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
    S.sending = false
    adTrack('Lead', { place: 'quiz' })
    go('done', { leadId: data.leadId || null })
  } catch (err) {
    S.sending = false
    S.error = err.message || 'Something went wrong. Please try again.'
    render()
  }
}

// Optional taps after the plan is sent. Each tap is saved straight away.
function chipGroup(label, options, field) {
  return h('div', { class: 'field' },
    h('span', { class: 'chip-label' }, label),
    h('div', { class: 'chips', role: 'group', 'aria-label': label }, options.map(o =>
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(S.personal[field] === o.v), onclick: () => {
        S.personal[field] = S.personal[field] === o.v ? null : o.v
        save(); render()
        track('personal_saved', { where: field })
        if (S.leadId) post('/api/newpage/lead', { update: 'personal', leadId: S.leadId, email: S.email.trim(), personal: S.personal })
          .then(r => r.json()).then(d => { if (d.introCall && !S.onList) { S.onList = true; render() } }).catch(() => {})
      } }, o.l))))
}

function doneScreen() {
  const r = score(S.answers)
  const Q = quad(r.quadrant)
  const wantsCall = offersIntroCall(S.personal, r)
  return h('section', { class: 'screen', style: { '--q': Q.color } },
    h('span', { class: 'kicker' }, 'Sent'),
    h('h2', {}, 'Your plan is on its way to ', h('span', { class: 'mark' }, S.email || 'your inbox')),
    h('p', {}, `It’s your free 4-week ${Q.name} plan, with a calendar invite for your first step. ${r.struggling ? '' : 'Your first guided email arrives in the next day or two, then one a day for four weeks. '}Check your junk folder if the plan hasn’t arrived in a few minutes.`),
    !r.struggling && [
      trialCard(Q),
      h('div', { class: 'card' },
        h('span', { class: 'offer-title' }, 'Want to make your plan more yours?'),
        h('p', { class: 'small muted' }, 'Optional. Three quick taps, and the guided emails over the next four weeks fit you better.'),
        chipGroup('When would you like things to be different?', TIMEFRAMES, 'time'),
        chipGroup('What’s most in the way?', BLOCKERS, 'block'),
        chipGroup('Would you like support from a coach?', COACH, 'coach')),
      wantsCall && callCard(Q)
    ],
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('start', fresh()) }, 'Retake the quiz')
  )
}

// Render
let lastScreen = null
function render() {
  const inQuiz = S.step === 'q'
  countEl.hidden = progressEl.hidden = !inQuiz
  if (inQuiz) {
    const total = buildQuestions(S.answers).length
    const n = Math.min(S.idx, total - 1) + 1
    countEl.textContent = `${n} of ${total}`
    barEl.style.width = `${Math.round((n / total) * 100)}%`
  }
  const screens = { start: startScreen, q: questionScreen, safety: safetyScreen, result: resultScreen, email: emailScreen, done: doneScreen }
  const active = document.activeElement?.id
  const screen = (screens[S.step] || startScreen)()
  const key = S.step === 'q' ? `q${S.idx}` : S.step
  if (key !== lastScreen) screen.classList.add('enter')
  lastScreen = key
  app.replaceChildren(screen)
  if (active && document.getElementById(active)) document.getElementById(active).focus()
}

render()
track('view')
