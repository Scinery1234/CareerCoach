// The Do With Life quiz: one question (what's in the way right now?), a result with this week's
// step, a 4-week plan by email, then three optional taps. Scoring and plans live in
// /quiz-logic.js, shared with the server. Calls with a coach aren't open yet,
// so asking for one puts the person on the call list.
import {
  buildQuestions, needOf, score, offersIntroCall, QUADRANTS, TIMEFRAMES, BLOCKERS, COACH
} from '/quiz-logic.js'
import { startChat } from '/try/start.js'

const BRAND = 'dwl'
const JOIN_URL = '/join?ref=dowithlife'
const STORE_KEY = 'dwl_quiz_v3'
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
  step: 'start', answers: {}, personal: { time: null, block: null, coach: null },
  name: '', email: '', intent: 'plan', sending: false, error: '',
  leadId: null, onList: false, chatBusy: false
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
// The question is on the start screen itself: people arriving from an ad can answer straight away.
function startScreen() {
  const q = buildQuestions()[0]
  // QuizStart is a Meta Pixel event, so the ads can be set to find people who start the quiz.
  const pick = v => {
    S.answers = { need: v }; save()
    track('start'); adTrack('QuizStart', { place: 'quiz' }); track('answer', { question: 'need', index: 1, where: v })
    render()
    setTimeout(() => (needOf(v).plan ? showResult() : go('other')), 180)
  }
  // Kept short so all the answers fit on a phone screen inside the Facebook or Instagram app.
  return h('section', { class: 'screen start' },
    h('span', { class: 'kicker' }, 'Free · one question · no account'),
    h('h1', {}, 'What’s ', h('em', {}, 'in the way'), ' right now?'),
    h('p', { class: 'lead' }, 'Tap one to see your next step and get a free 4-week plan.'),
    h('div', { class: 'answers', role: 'group', 'aria-label': q.text },
      q.opts.map(o => h('button', { class: 'answer', type: 'button', 'aria-pressed': String(S.answers.need === o.v), onclick: () => pick(o.v) }, o.l))),
    h('p', { class: 'small muted' }, 'Going through a hard time? ',
      h('button', { class: 'inline-link', type: 'button', onclick: () => go('safety') }, 'Support is available any time'), '.')
  )
}

// "Something else": they tell Skaiy in their own words, or go back and pick the closest one.
function otherScreen() {
  const chat = async () => {
    if (S.chatBusy) return
    S.chatBusy = true; S.error = ''; render()
    adTrack('ChatStart', { place: 'quiz' })
    try { await startChat('other', { ...source, brand: BRAND }) } catch (e) { S.chatBusy = false; S.error = e.message; render() }
  }
  return h('section', { class: 'screen' },
    h('span', { class: 'kicker' }, 'Something else'),
    h('h2', {}, 'Tell Skaiy in your own words'),
    h('p', { class: 'lead' }, 'Skaiy is an AI career coach. Say what’s going on, and it will help you find a next step. Free, no sign-up.'),
    S.error && h('p', { class: 'error', role: 'alert' }, S.error),
    h('button', { class: 'btn btn-main', type: 'button', disabled: S.chatBusy, onclick: chat }, S.chatBusy ? 'Opening…' : 'Talk to Skaiy'),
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

function showResult() {
  track('result', { quadrant: score(S.answers).quadrant })
  go('result')
}

function resultScreen() {
  const r = score(S.answers)
  const Q = quad(r.quadrant)
  return h('section', { class: 'screen result', style: { '--q': Q.color, '--qt': Q.tint } },
    h('div', {},
      h('span', { class: 'kicker' }, 'Your starting point'),
      h('h1', { class: 'result-name' }, h('span', { class: 'mark' }, Q.name)),
      h('p', { class: 'tag' }, Q.tag)),
    h('div', { class: 'card week-card' },
      h('span', { class: 'label' }, 'This week'),
      h('p', {}, Q.week1)),
    S.answers.need === 'recover' && h('p', {}, 'There’s no rush. If it’s sitting heavily, your GP can help, and Lifeline is there on ', h('a', { href: 'tel:131114' }, '13 11 14'), ', any time.'),
    emailForm(),
    h('div', {}, h('h2', { class: 'why' }, 'What this means'), h('p', {}, Q.meaning)),
    pipCard('result'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('start', fresh()) }, '← Pick a different answer')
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

// Their plan by email, right on the result: one field, no extra screen.
function emailForm() {
  return h('form', { class: 'plan-form', novalidate: true, onsubmit: submitLead },
    h('div', { class: 'field' },
      h('label', { for: 'dwl-email' }, 'Get your free 4-week plan'),
      h('input', { id: 'dwl-email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: '200', required: true, placeholder: 'Your email', value: S.email, oninput: e => { S.email = e.target.value } })),
    h('div', { class: 'hp', 'aria-hidden': 'true' }, h('label', { for: 'dwl-website' }, 'Leave this empty'), h('input', { id: 'dwl-website', type: 'text', tabindex: '-1', autocomplete: 'off' })),
    S.error && h('p', { class: 'error', role: 'alert' }, S.error),
    h('button', { class: 'btn btn-main', type: 'submit', disabled: S.sending }, S.sending ? 'Sending…' : 'Send my free 4-week plan'),
    // No tick box: sending the plan includes the daily emails, said plainly here.
    h('p', { class: 'small muted' }, 'Your plan, then one short email a day for four weeks. Unsubscribe any time.'))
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
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('start', fresh()) }, 'Pick a different answer')
  )
}

// Render
let lastScreen = null
function render() {
  const screens = { start: startScreen, other: otherScreen, safety: safetyScreen, result: resultScreen, done: doneScreen }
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
