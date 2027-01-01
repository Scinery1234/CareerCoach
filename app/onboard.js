// Onboarding: three short step-by-step overlays, each shown once (then from a "how it works" link).
//   tour     the first time someone opens the app: Today, Skaiy, Tools, Me, then where to start
//   pip      the first time they open the Coach tab: what Skaiy is, focuses, memory, good to know
//   compass  the first time they open the Compass: the ten steps, how it works, what you end with
// A centred card on a wide screen, a sheet from the bottom on a phone. Skip, Esc or the backdrop
// close it; arrow keys move between steps. In the tour, the tab being described is lit up.
import { h } from './ui.js'
import { openSky, skySeen } from './sky.js'
import { compassStatus, COMPASS_STEPS } from './compass.js'
import { halfCompass, sellsWhole, WHOLE_PRICE } from './whole.js'

const KEYS = { tour: 'np_ob_tour', pip: 'np_ob_pip', compass: 'np_ob_compass' }
export const onboardSeen = k => { try { return !!localStorage.getItem(KEYS[k]) } catch { return true } }
const mark = k => { try { localStorage.setItem(KEYS[k], '1') } catch {} }

const brandName = () => (document.documentElement.dataset.brand === 'dwl' ? 'Do With Life' : 'AI Career Coach')
const firstName = me => String(me.member.name || '').trim().split(/\s+/)[0] || ''

// Small line drawings, fixed strings (never user data).
const ART = {
  hello: '<path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V10m0 0V5.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8L3.6 15a1.5 1.5 0 0 1 2.3-1.9L7 14.5"/>',
  today: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
  program: '<path d="M4 5h16M4 12h16M4 19h10"/><circle cx="19" cy="19" r="2"/>',
  coach: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  start: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  focus: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  memory: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  steps: '<path d="M4 20h4v-4h4v-4h4V8h4"/>',
  how: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 7v5l3 2"/>',
  finish: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'
}
function art(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML = ART[name] || ''
  return h('div', { class: 'ob-art' }, svg)
}
const p = t => h('p', {}, t)
const ul = items => h('ul', { class: 'ob-list' }, items.filter(Boolean).map(t => h('li', {}, t)))

// ── The three sequences ──────────────────────────────────────────
function tourSteps(ctx) {
  const me = ctx.S.me
  const name = firstName(me)
  const hasProgram = me.member.plan !== 'tools'
  return [
    { art: 'hello', title: `Welcome to ${brandName()}${name ? ', ' + name : ''}`, body: [p('Here’s a quick look around. It takes about 30 seconds, and you can skip it any time.'), p('You can come back to this tour from the Me tab.')] },
    { art: 'today', tab: 'today', title: 'Today', body: [p('Start here. What’s due, where your check-in puts you, and one next step, so you always know what to do.')] },
    hasProgram && { art: 'program', tab: 'plan', title: 'Your Program', body: [p('Four weeks, a short task most days, with readings and templates. Tick things off and Skaiy knows how you’re going.')] },
    { art: 'coach', tab: 'coach', title: 'Skaiy, your AI coach', body: [p('Talk anything through. Skaiy asks good questions, helps you decide on a next step, and remembers what you say.'), p('On other screens, the Ask Skaiy button opens it beside you.')] },
    { art: 'tools', tab: 'tools', title: 'Your tools', body: [p('The Compass for your direction, your planner and notes, your reports, and a human coach when you want a person.')] },
    { art: 'me', tab: 'me', title: 'Me', body: [p('Your check-in, your membership and your settings. Retake the check-in any time to see how far you’ve moved.')] },
    { art: 'start', title: 'Where would you like to start?', body: [p('Pick one. Everything else will be here when you want it.')],
      actions: [
        { label: 'Talk to Skaiy', primary: true, run: () => ctx.go('coach') },
        { label: 'Start the Compass', run: () => ctx.go('tools', 'compass') },
        !me.plan && { label: 'Do the 2-minute check-in', run: () => ctx.go('me') },
        { label: 'I’ll look around myself', link: true }
      ] }
  ].filter(Boolean)
}

function pipSteps(ctx) {
  const me = ctx.S.me
  const coaches = me.coaches || []
  return [
    { art: 'coach', title: 'Meet Skaiy', body: [p('Skaiy is your AI career coach. Talk to it the way you’d talk to a good coach: what’s going on, what you want, and what’s in the way.'), p('It asks questions, helps you think it through, and helps you land on a next step. It never decides for you.')] },
    { art: 'focus', title: 'Choose a focus', body: [p(`Skaiy has ${coaches.length} focus areas. Each is a different kind of conversation, with the same Skaiy and the same memory.`),
      h('div', { class: 'ob-chips' }, coaches.map(c => h('span', { class: 'ob-chip' + (c.id === ctx.S.coach ? ' on' : '') }, c.name))),
      p('Change it any time with the Focus button at the top of the chat.')] },
    { art: 'memory', title: 'Skaiy remembers you', body: [p('Skaiy keeps notes as you chat, so you never have to repeat yourself.'),
      ul(['See, edit or delete anything it knows, in Tools, Your context.', me.hasResume === false ? 'Add your resume there and Skaiy is up to speed in seconds.' : null, 'You choose what a human coach can see.'])] },
    { art: 'shield', title: 'Good to know', body: [ul(['Skaiy is an AI. It isn’t a person, and it doesn’t replace a human coach. You can book a session with one under Tools.', 'It’s coaching, not therapy. If things get heavy, a helpline near you is at findahelpline.com, any time.'])],
      actions: [
        { label: 'Start chatting', primary: true, run: () => setTimeout(() => document.getElementById('coach-box')?.focus(), 50) },
        { label: 'Choose a focus', run: () => setTimeout(() => openSky(ctx), 120) },
        !me.member.privacy && { label: 'Set up Your context first', link: true, run: () => ctx.go('tools', 'context') }
      ] }
  ]
}

function compassSteps(ctx, C) {
  const free = halfCompass(ctx)
  const at = C ? (C.done ? 'done' : C.step > 0 || (C.values || []).length ? C.step : null) : null
  return [
    { art: 'compass', title: 'The Compass', body: [p('For when you’re not sure where you’re heading. Ten short steps take you from what matters to you to three first steps you can actually take.'), p('Go at your own pace: one step a day, or a few at once.'), free && p(sellsWhole() ? `Steps 1 to 5 are free. All ten, and your report, are ${WHOLE_PRICE}, once.` : 'Steps 1 to 5 are free. Steps 6 to 10 come with membership.')] },
    { art: 'steps', title: 'The ten steps', body: [h('ol', { class: 'ob-steps' }, COMPASS_STEPS.map((n, i) => h('li', { class: at === i ? 'on' : (at === 'done' || (typeof at === 'number' && i < at)) ? 'done' : null }, h('span', {}, String(i + 1)), n)))] },
    { art: 'how', title: 'How it works', body: [ul(['Everything saves as you go, so you can stop and pick up any time.', 'There are no wrong answers. Skip anything that doesn’t fit you.', 'Ask Skaiy sits beside every step. It can see what you’ve written and help when you’re stuck.'])] },
    { art: 'finish', title: 'What you end with', body: [ul(['Your values, in order', 'A North Star: your direction in one sentence', 'Your best ideas, weighed up and chosen', 'A plan, with first steps in your calendar']), p('It also feeds your Career Direction Report.')],
      actions: [{ label: at === 'done' ? 'See my Compass' : typeof at === 'number' ? `Pick up at step ${at + 1}` : 'Start step 1', primary: true }] }
  ]
}

// ── The overlay ─────────────────────────────────────────────────
let cur = null   // { kind, wrap, i, steps, back, key }

function close(done = true) {
  if (!cur) return
  const { kind, wrap, onKey, back } = cur
  mark(kind)
  wrap.classList.remove('open')
  document.removeEventListener('keydown', onKey)
  document.body.classList.remove('no-scroll', 'ob-tour')
  document.querySelectorAll('.tab.ob-hl').forEach(t => t.classList.remove('ob-hl'))
  setTimeout(() => wrap.remove(), 220)
  cur = null
  if (done) back?.focus?.()
}

function paint() {
  const { steps, i, card, kind } = cur
  const s = steps[i]
  const last = i === steps.length - 1
  const label = { tour: 'Welcome', pip: 'Your AI coach', compass: 'The Compass' }[kind]
  // In the tour, light up the tab being described, above the backdrop.
  document.body.classList.toggle('ob-tour', kind === 'tour')
  document.querySelectorAll('.tab.ob-hl').forEach(t => t.classList.remove('ob-hl'))
  if (s.tab) document.querySelector(`.tab[data-tab="${s.tab}"]`)?.classList.add('ob-hl')
  const tb = document.getElementById('tabbar') || document.querySelector('.tabbar')
  cur.wrap.style.setProperty('--ob-bottom', kind === 'tour' && tb && !tb.hidden && innerWidth < 900 ? `${tb.offsetHeight}px` : '0px')
  const go = n => { cur.i = Math.max(0, Math.min(steps.length - 1, n)); paint(); card.querySelector('.ob-next, .ob-act')?.focus() }
  const finish = a => { close(false); a?.run?.() }
  card.replaceChildren(
    h('div', { class: 'ob-grab', 'aria-hidden': 'true' }),
    h('div', { class: 'ob-top' },
      h('span', { class: 'ob-kicker' }, `${label} · ${i + 1} of ${steps.length}`),
      h('button', { class: 'link-btn ob-skip', type: 'button', onclick: () => close() }, last ? 'Close' : 'Skip')),
    art(s.art),
    h('h2', { id: 'ob-title', tabindex: '-1' }, s.title),
    h('div', { class: 'ob-body', id: 'ob-body', 'aria-live': 'polite' }, s.body),
    h('div', { class: 'ob-dots', 'aria-hidden': 'true' }, steps.map((_, k) => h('span', { class: k === i ? 'on' : k < i ? 'past' : null }))),
    last && s.actions
      ? h('div', { class: 'ob-acts ob-final' }, s.actions.filter(Boolean).map(a => h('button', { class: a.link ? 'link-btn ob-act' : `btn ${a.primary ? 'btn-primary' : 'btn-secondary'} ob-act`, type: 'button', onclick: () => finish(a) }, a.label)),
        i > 0 && h('button', { class: 'link-btn ob-back', type: 'button', onclick: () => go(i - 1) }, '← Back'))
      : h('div', { class: 'ob-acts' },
        i > 0 ? h('button', { class: 'btn btn-secondary ob-back', type: 'button', onclick: () => go(i - 1) }, 'Back') : h('span'),
        h('button', { class: 'btn btn-primary ob-next', type: 'button', onclick: () => go(i + 1) }, i === 0 ? 'Show me' : 'Next')))
  card.scrollTop = 0
}

function show(kind, steps) {
  if (cur || !steps.length) return
  const back = document.activeElement
  const card = h('div', { class: 'ob-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ob-title', 'aria-describedby': 'ob-body' })
  const wrap = h('div', { class: `ob-wrap ob-${kind}` }, h('div', { class: 'ob-back-drop', onclick: () => close() }), card)
  const onKey = e => {
    if (!cur) return
    if (e.key === 'Escape') { e.preventDefault(); close(); return }
    if (e.target?.tagName !== 'INPUT' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const n = cur.i + (e.key === 'ArrowRight' ? 1 : -1)
      if (n >= 0 && n < cur.steps.length) { e.preventDefault(); cur.i = n; paint(); card.querySelector('.ob-next, .ob-act')?.focus() }
      return
    }
    if (e.key !== 'Tab') return
    const els = [...card.querySelectorAll('button')]
    const first = els[0], last = els[els.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }
  cur = { kind, wrap, card, steps, i: 0, back, onKey }
  document.body.append(wrap)
  document.body.classList.add('no-scroll')
  paint()
  document.addEventListener('keydown', onKey)
  requestAnimationFrame(() => { wrap.classList.add('open'); card.querySelector('.ob-next, .ob-act')?.focus() })
}

// Open one on purpose (the "how it works" links).
export async function replayOnboard(kind, ctx) {
  if (cur) return
  if (kind === 'tour') return show('tour', tourSteps(ctx))
  if (kind === 'pip') return show('pip', pipSteps(ctx))
  if (kind === 'compass') return show('compass', compassSteps(ctx, await compassStatus(ctx).catch(() => null)))
}

// Called after every render: shows the next one that's due, at most one at a time.
let pending = false
export function maybeOnboard(ctx) {
  const S = ctx.S
  if (cur || pending || S.screen !== 'app' || !S.me || document.querySelector('.drawer-wrap')) return
  const me = S.me
  const demo = !!me.member.demo
  // Someone who has used the app before (on this device or another) doesn't need the tour or Skaiy's intro.
  const veteran = skySeen() || (me.messages || []).length > 0
  let kind = null
  if (!demo && !onboardSeen('tour')) { if (veteran) mark('tour'); else kind = 'tour' }
  if (!kind && !demo && S.tab === 'coach' && !onboardSeen('pip')) { if (veteran) mark('pip'); else kind = 'pip' }
  if (!kind && S.tab === 'tools' && S.tool === 'compass' && !onboardSeen('compass')) kind = 'compass'
  if (!kind) return
  pending = true
  setTimeout(async () => {
    pending = false
    // Still on the same screen, and nothing else opened meanwhile?
    if (cur || S.screen !== 'app' || document.querySelector('.drawer-wrap')) return
    if (kind === 'pip' && S.tab !== 'coach') return
    if (kind === 'compass') {
      if (!(S.tab === 'tools' && S.tool === 'compass') || document.querySelector('.whole-thanks, .whole-offer')) return // not over the $1 screens
      const C = await compassStatus(ctx).catch(() => null)
      // Already well into it (perhaps on another device): no need to explain it.
      if (C && (C.done || C.step >= 2)) { mark('compass'); return }
      return show('compass', compassSteps(ctx, C))
    }
    show(kind, kind === 'tour' ? tourSteps(ctx) : pipSteps(ctx))
  }, kind === 'tour' ? 500 : 300)
}
