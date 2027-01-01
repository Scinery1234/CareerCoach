import { claimPass } from './pass.js'
import { STATEMENTS, SCALE, FEELINGS, QUADRANTS, BURNOUT_SUPPORT } from '/quiz-logic.js'
import { h, todayStr } from './ui.js'
import { plannerScreen } from './planner.js'
import { FREE_STEPS } from '../content/compass.js'
import { halfCompass, openOffer, sellsWhole, wholeButton, wholeError, wholePending, WHOLE_PRICE } from './whole.js'
import { compassScreen, compassStatus, COMPASS_STEPS, compassFlush, compassWhere, compassMerge } from './compass.js'
import { docsScreen } from './docs.js'
import { applyScreen, pipelineCard, offerCard, alertsCard } from './apply.js'
import { sessionScreen } from './session.js'
import { sectionsScreen, sectionKinds } from './sections.js'
import { openSky } from './sky.js'
import { maybeOnboard, replayOnboard } from './onboard.js'
import { focusIcon } from './icons.js'
import { notesScreen, noteFrom, flushNotes } from './notes.js'
import { contextScreen, markContextStale } from './context.js'
import { fileToB64, resumeFileProblem } from './docfiles.js'
import { copyText } from './ui.js'
import { featureOn, featureFor } from '/features.js'
import { KIT_DAYS } from '/content/kits.js'
import { startDate, startTime } from '/content/start-dates.js'
import { detectCrisis } from '/content/crisis.js'
import { FEELINGS as DAY_FEELINGS, TIMES as DAY_TIMES, suggestStart } from './triage.js'

const KEY = 'np_app_session'
const app = document.getElementById('app')
const tabbar = document.getElementById('tabbar')
const signoutBtn = document.getElementById('signout')

let session = null
try { session = localStorage.getItem(KEY) } catch {}

const S = {
  screen: 'loading', tab: 'today', tool: null, coach: 'career', me: null, error: '', info: '',
  email: '', sending: false, busy: false,
  coachDraft: '', coachSending: false, crisis: false, coachError: '',
  checkin: {}, checkinResult: null, newTask: ''
}

async function call(url, body, token = session) {
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body)
    })
  } catch {
    // No answer at all (offline, a dropped connection, or the server didn't respond): the
    // browser's own "Failed to fetch" means nothing to a person, so say what to do instead.
    const e = new Error('We couldn’t reach AI Career Coach just then. Check your connection and try again.'); e.code = 'network'; throw e
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) { const e = new Error(data.error || (res.status === 504 || res.status === 502 ? 'That took too long and was stopped. Please try again in a minute.' : res.status === 413 ? 'That’s too big to send. Try something smaller.' : 'Something went wrong. Please try again.')); e.code = data.code; e.status = res.status; Object.assign(e, { kept: data.kept, join: data.join, card: data.card }); throw e }
  return data
}

async function act(action, body = {}, raw = false) {
  try {
    const data = await call('/api/newpage/app', { action, coach: S.coach, ...body })
    if (raw) return data
    S.me = data
    S.error = ''
    return data
  } catch (e) {
    if (e.code === 'signed_out') return signOut()
    if (e.code === 'paused' || e.code === 'ended' || e.code === 'expired' || e.code === 'demo_over') { S.screen = 'noaccess'; S.error = e.message; S.demoOver = e.code === 'demo_over'; S.demoKept = !!e.kept; S.rejoin = !!e.join; S.fixCard = !!e.card; render(); return null }
    throw e
  }
}

function signOut() {
  session = null
  try { localStorage.removeItem(KEY) } catch {}
  Object.assign(S, { me: null, screen: 'login', tab: 'today', tool: null, coach: 'career', error: '', info: '', checkinResult: null })
  render()
  return null
}
signoutBtn.addEventListener('click', signOut)

// ── Sign in ──────────────────────────────────────────────────────
function loginScreen() {
  return h('form', { class: 'screen', novalidate: true, onsubmit: async e => {
    e.preventDefault()
    const email = S.email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { S.error = 'Enter the email you used for AI Career Coach.'; render(); return }
    S.sending = true; S.error = ''; render()
    try {
      await call('/api/newpage/auth', { action: 'request', email }, null)
      S.sending = false; S.screen = 'sent'; render()
    } catch (err) { S.sending = false; S.error = err.message; render() }
  } },
    h('span', { class: 'note' }, 'welcome back'),
    h('h1', {}, 'Sign in to ', h('span', { class: 'hl' }, 'AI Career Coach')),
    h('p', { class: 'lead' }, 'Enter the email you joined with and we’ll send you a link. There’s no password to remember.'),
    S.info && h('p', { class: 'soft' }, S.info),
    h('div', { class: 'card' },
      h('div', { class: 'field' },
        h('label', { for: 'li-email' }, 'Email'),
        h('input', { id: 'li-email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: '200', value: S.email, oninput: e => { S.email = e.target.value } })),
      S.error && h('p', { class: 'error', role: 'alert' }, S.error)),
    h('button', { class: 'btn btn-primary', type: 'submit', disabled: S.sending }, S.sending ? 'Sending…' : 'Email me a link'),
    h('p', { class: 'small muted' }, 'Not a member yet? ', h('a', { href: '/' }, 'See what AI Career Coach is'), ' or ', h('a', { href: '/demo' }, 'try the demo'), '.'))
}

function sentScreen() {
  return h('section', { class: 'screen' },
    h('span', { class: 'note' }, 'check your email'),
    h('h2', {}, 'We’ve sent a link to ', h('span', { class: 'hl' }, S.email)),
    h('p', {}, 'Open it on this device to sign in. It works for 15 minutes. If you don’t see it, check your junk folder.'),
    h('p', { class: 'small muted' }, 'If that email isn’t an AI Career Coach member, no email is sent, and nothing in this screen will tell you either way.'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => { S.screen = 'login'; render() } }, 'Use a different email'))
}

function noAccessScreen() {
  // Their time ran out as they told Skaiy they may be in danger: the numbers, and nothing to buy.
  if (S.crisis) return h('section', { class: 'screen' },
    h('h2', {}, 'Please talk to someone now'),
    crisisBox(),
    h('button', { class: 'link-btn', type: 'button', onclick: () => { S.crisis = false; render() } }, 'I’m safe right now. Go on'))
  // Their free time is up, but the chat is still held: the whole Compass opens it again (Do With Life),
  // or the trial picks it up where it was.
  const coming = S.demoOver && wholePending(ctx)
  if (coming) return h('section', { class: 'screen' }, h('h2', {}, 'Thanks. Nearly there.'), coming)
  if (S.demoOver && S.demoKept && sellsWhole() && !S.wantTrial) return h('section', { class: 'screen' },
    h('h2', {}, 'Your Compass is closed for now'),
    h('p', {}, `Everything you wrote is still here. ${WHOLE_PRICE} opens the whole Compass and your Career Direction Report for 30 days. One payment, and nothing renews.`),
    wholeError(), wholeButton(ctx, `Open my Compass for ${WHOLE_PRICE}`),
    h('button', { class: 'link-btn blue', type: 'button', onclick: () => { S.wantTrial = true; render() } }, 'Or start a membership: 7 days free, then $25 a month'))
  if (S.demoOver && S.demoKept) return h('form', { class: 'screen', novalidate: true, onsubmit: keepDemo },
    h('h2', {}, 'Carry on with Skaiy'),
    h('p', {}, S.error),
    h('div', { class: 'card' },
      h('div', { class: 'field' }, h('label', { for: 'keep-name' }, 'Your name'), h('input', { id: 'keep-name', type: 'text', autocomplete: 'name', maxlength: '80', value: S.keepName || '', oninput: e => { S.keepName = e.target.value } })),
      h('div', { class: 'field' }, h('label', { for: 'keep-email' }, 'Your email'), h('input', { id: 'keep-email', type: 'email', autocomplete: 'email', maxlength: '200', value: S.keepEmail || '', oninput: e => { S.keepEmail = e.target.value } })),
      S.keepErr && h('p', { class: 'error', role: 'alert' }, S.keepErr)),
    h('button', { class: 'btn btn-primary', type: 'submit', disabled: S.keepBusy }, S.keepBusy ? 'Taking you to Stripe…' : 'Start my free 7 days'),
    h('p', { class: 'small muted' }, 'You’ll add a card and pay nothing today. Then $25 a month, cancel in two taps. By joining you agree to our ', h('a', { href: '/terms' }, 'Terms'), ' and ', h('a', { href: '/privacy' }, 'Privacy Policy'), '.'))
  return h('section', { class: 'screen' },
    h('h2', {}, 'No access right now'),
    h('p', {}, S.error || 'This email doesn’t have access to AI Career Coach.'),
    S.demoOver
      ? h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: '/demo' }, 'Start a fresh demo'), h('a', { class: 'btn btn-secondary', href: '/' }, 'About AI Career Coach'))
      : S.rejoin ? h('div', { class: 'row' },
        S.fixCard && h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { try { location.href = (await call('/api/newpage/app', { action: 'billing_portal' })).url } catch (e) { S.error = e.message; render() } } }, 'Change my card'),
        h('a', { class: 'btn btn-secondary', href: '/join' }, 'Join again'))
      : h('p', { class: 'muted' }, 'If you think that’s a mistake, reply to any email from us and it will be sorted out.'),
    h('button', { class: 'link-btn', type: 'button', onclick: signOut }, 'Sign out'))
}

// ── Pieces ───────────────────────────────────────────────────────
const fmtDate = d => new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
const stepDone = (week, i) => S.me.progress.includes(`${week}-${i}`)

// This week's tool, when the plan features one.
function toolCallout(w) {
  if (w.tool !== 'compass') return null
  return h('div', { class: 'tool-callout' },
    h('div', {}, h('b', {}, 'This week’s tool: the Compass'), h('p', { class: 'small' }, 'Ten short steps from what matters to you to three first steps. It saves as you go, and Skaiy will know what you find.')),
    h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => go('tools', 'compass') }, 'Open the Compass'))
}

const TOOL_LABELS = { compass: 'Open the Compass', planner: 'Open the planner', resume: 'Open the resume writer', cover: 'Open the cover letter writer', linkedin: 'Open the LinkedIn writer', outreach: 'Open the message writer', report: 'Create my report', brief: 'Fill in my brief', progress: 'Create my report', session: 'Book or see my session' }
const COACH_NAMES = c => { const n = (S.me.coaches.find(x => x.id === c) || {}).name; return n ? `Skaiy (${n})` : 'Skaiy' }

// One task in the program: a tick-box, how long it takes, and a button that takes them to the right tool or coach.
function taskRow(week, i, task) {
  const action = task.tool
    ? toolOn(task.tool) && h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('tools', task.tool) }, TOOL_LABELS[task.tool] || 'Open')
    : task.coach
      ? h('button', { class: 'link-btn blue', type: 'button', onclick: () => askCoach(task.prompt || '', task.coach) }, `Talk to ${COACH_NAMES(task.coach)}`)
      : null
  return h('li', {}, h('label', { class: 'step' },
    h('input', { type: 'checkbox', checked: stepDone(week, i), onchange: async e => {
      const done = e.target.checked
      try { await act('progress', { week, step: i, done }) } catch (err) { S.error = err.message }
      render()
    } }),
    h('span', {}, task.text, task.minutes && h('small', { class: 'mins' }, ` · about ${task.minutes < 60 ? task.minutes + ' min' : (task.minutes / 60).toFixed(task.minutes % 60 ? 1 : 0).replace('.0', '') + ' h'}`))),
    action && h('div', { class: 'task-action' }, action))
}

// Text with **bold** as real bold, never as HTML.
const inline = t => String(t).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map(p => (p.startsWith('**') && p.endsWith('**') ? h('b', {}, p.slice(2, -2)) : p.startsWith('*') && p.endsWith('*') && p.length > 2 ? h('i', {}, p.slice(1, -1)) : p))
function body(lines) {
  const out = []; let list = null
  for (const line of lines) {
    if (line.startsWith('- ')) { if (!list) { list = h('ul', {}); out.push(list) } list.append(h('li', {}, inline(line.slice(2)))); continue }
    list = null
    out.push(line.startsWith('## ') ? h('h4', {}, line.slice(3)) : h('p', {}, inline(line)))
  }
  return out
}

function lessonList(week) {
  return h('ul', { class: 'lessons' }, week.lessons.map(l => h('li', {}, h('button', { class: 'lesson-btn', type: 'button', onclick: () => openLesson(l.id) },
    h('b', {}, l.title), h('small', {}, `${l.minutes} min read`)))))
}

function templateList(week) {
  return week.templates.map(t => h('details', { class: 'tmpl' }, h('summary', {}, t.title),
    h('pre', {}, t.text), h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => noteFrom(ctx, t.title, t.text) }, 'Work on this in Notes'), h('button', { class: 'btn btn-secondary', type: 'button', onclick: e => copyText(t.text, e.currentTarget) }, 'Copy'))))
}

function lessonScreen() {
  const plan = S.me.plan
  let found = null, wk = 0
  plan?.weeks.forEach((w, i) => w.lessons.forEach(l => { if (l.id === S.lessonId) { found = l; wk = i + 1 } }))
  if (!found) plan?.library.forEach(l => { if (l.id === S.lessonId) { found = l; wk = 0 } })
  if (!found) return h('section', { class: 'screen' }, h('button', { class: 'link-btn back', type: 'button', onclick: () => go('plan') }, '← Program'), h('p', {}, 'That reading isn’t part of your program.'))
  return h('section', { class: 'screen lesson' },
    h('button', { class: 'link-btn back', type: 'button', onclick: () => go('plan') }, '← Program'),
    h('span', { class: 'note' }, wk ? `week ${wk} · ${found.minutes} min` : `library · ${found.minutes} min`), h('h2', {}, found.title),
    h('div', { class: 'prose' }, body(found.body)),
    h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => askCoach(`I just read “${found.title}”. `) }, 'Talk it through with Skaiy'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('today') }, 'Back to today'))
}

function gridCard(me) {
  const q = me.plan
  const clamp = n => Math.max(7, Math.min(93, n))
  const cell = k => h('div', { class: 'cell', style: { background: k === q.quadrant ? QUADRANTS[k].color : QUADRANTS[k].tint } }, QUADRANTS[k].name)
  return h('div', { class: 'card' },
    h('span', { class: 'label' }, 'Where you’re at'),
    h('div', { class: 'mini-grid-wrap' },
      h('div', { class: 'grid', role: 'img', 'aria-label': `You’re in ${q.name}.` },
        cell('unstick'), cell('launch'), cell('recharge'), cell('explore'),
        me.position && h('div', { class: 'dot', 'aria-hidden': 'true', style: { left: clamp(me.position.x) + '%', bottom: clamp(me.position.y) + '%' } })),
      h('div', {},
        h('p', { style: { 'font-family': 'var(--display)', 'font-weight': '700', 'font-size': '22px' } }, h('span', { class: 'hl', style: { '--hlc': q.color } }, q.name)),
        h('p', { class: 'small muted' }, q.tag),
        h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('me') }, 'Retake the check-in'))))
}

function taskList(tasks, limit) {
  const open = tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
  const shown = limit ? open.slice(0, limit) : tasks
  return h('div', { class: 'tasks' },
    shown.length ? shown.map(t => h('div', { class: 'task' },
      h('label', {},
        h('input', { type: 'checkbox', checked: t.done, onchange: async e => { try { await act('task_toggle', { id: t.id, done: e.target.checked }) } catch (err) { S.error = err.message } render() } }),
        h('span', { class: 't' }, t.title)),
      (t.source === 'coach' || t.source === 'vik') && h('span', { class: 'src' + (t.source === 'vik' ? ' vik' : '') }, t.source === 'vik' ? 'From your coach' : 'From Skaiy'),
      t.due && h('span', { class: 'due' }, fmtDate(t.due)),
      h('button', { class: 'x', type: 'button', 'aria-label': `Delete ${t.title}`, onclick: async () => { try { await act('task_delete', { id: t.id }) } catch (err) { S.error = err.message } render() } }, '×')))
      : h('p', { class: 'muted small' }, 'No tasks yet. Add the next small thing you’ll do.'),
    h('form', { class: 'add-row', onsubmit: async e => {
      e.preventDefault()
      const title = S.newTask.trim()
      if (!title) return
      S.newTask = ''
      try { await act('task_add', { title }) } catch (err) { S.error = err.message }
      render()
      document.getElementById('new-task')?.focus()
    } },
      h('label', { class: 'hp', for: 'new-task-l' }, 'New task'),
      h('input', { id: 'new-task', type: 'text', maxlength: '200', placeholder: 'Add a task…', 'aria-label': 'New task', value: S.newTask, oninput: e => { S.newTask = e.target.value } }),
      h('button', { class: 'btn btn-secondary', type: 'submit' }, 'Add')))
}

// From inside a tool, Skaiy opens in the panel beside it, so the tool stays on screen.
// `send` sends it straight away instead of leaving it in the box. A null coach keeps the current focus.
async function askCoach(text, coach = 'career', send = false) {
  S.coachDraft = text
  if (S.tab === 'tools' && S.tool) { await openDock(coach); if (send) sendCoach(text) }
  else openCoach(coach || S.coach)
}

function openLesson(id) {
  S.lessonId = id; S.error = ''
  try { history.replaceState(null, '', `#lesson/${id}`) } catch {}
  render(); window.scrollTo({ top: 0 })
}

async function openCoach(id) {
  S.coach = id; S.coachError = ''; S.crisis = false
  go('coach')
  try { await act('me') } catch (e) { S.error = e.message }
  render(); scrollChat()
}

const ctx = {
  get S() { return S },
  call: (url, body) => call(url, body),
  token: () => session,
  beacon: (url, body) => { try { fetch(url, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session}` }, body: JSON.stringify(body) }) } catch {} },
  act, buy: (action, body) => buy(action, body), render: () => render(), go: (tab, sub) => go(tab, sub),
  keep: () => { S.keepOpen = S.keepTrial = true; S.sheetOpen = true; S.keepErr = ''; go('coach'); document.getElementById('keep-name')?.focus() }, // the free trial's name and email form
  howItWorks: kind => replayOnboard(kind, ctx),
  askCoach: (coach, text, send) => askCoach(text, coach, send),
  start: () => start(),
  setFocus: id => { if (dockShown() && S.dock === 'open') openDock(id, true); else if (id !== S.coach) openCoach(id); else go('coach') }
}

window.__npCtx = ctx

// They've joined the four-week program, but it starts on a later date.
const startsLater = me => me.member.plan !== 'tools' && me.program.started === false
function startsCard(me) {
  const t = new Date(me.program.startsAt).getTime()
  return h('div', { class: 'week-card' },
    h('h2', {}, `Your four weeks start ${startDate(t)}`),
    h('p', {}, `At ${startTime(t)}, Sydney time. We’ll email you that morning. You can use Skaiy and the tools now.`),
    me.plan && h('p', { class: 'muted' }, `First up is “${me.plan.weeks[0].title}”. ${me.plan.weeks[0].goal}`),
    h('div', { class: 'row' },
      me.plan ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('plan') }, 'See your program') : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('me') }, 'Start the check-in'),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => go('coach') }, 'Say hello to Skaiy')))
}

// ── Today ────────────────────────────────────────────────────────
function todayScreen() {
  const me = S.me, p = me.program, plan = me.plan
  const first = (me.member.name || '').split(' ')[0]
  if (me.member.plan === 'tools') return toolsToday(me, first)
  if (startsLater(me)) {
    return h('section', { class: 'screen', style: plan ? { '--q': plan.color, '--hlc': plan.color, '--btn-shadow': plan.color } : {} },
      h('div', { class: 'hello' }, h('span', { class: 'note' }, 'you’re in'), h('h1', {}, first ? `Hi ${first}.` : 'Welcome.')),
      S.info && h('div', { class: 'soft', role: 'status' }, S.info),
      !plan && h('p', { class: 'lead' }, 'Start with the two-minute check-in. It gives you your plan.'),
      h('div', { class: 'today-grid' },
        startsCard(me),
        gettingStarted(me),
        sessionCard(me),
        h('div', { class: 'card' }, h('span', { class: 'label' }, 'Your next steps'), taskList(me.tasks, 5),
          h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('tools', 'planner') }, 'Open your planner'))))
  }
  if (!plan) {
    return h('section', { class: 'screen' },
      h('span', { class: 'note' }, 'welcome'),
      h('h1', {}, first ? `Hi ${first}.` : 'Welcome.'),
      h('p', { class: 'lead' }, 'Let’s find your starting point. The check-in takes about two minutes, and gives you your plan for the four weeks.'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('me') }, 'Start the check-in'),
      gettingStarted(me))
  }
  const week = plan.weeks[p.week - 1]
  const pct = p.totalThisWeek ? Math.round((p.doneThisWeek / p.totalThisWeek) * 100) : 0
  return h('section', { class: 'screen', style: { '--q': plan.color, '--hlc': plan.color, '--btn-shadow': plan.color } },
    h('div', { class: 'hello' },
      h('span', { class: 'note' }, p.complete ? 'four weeks done' : `day ${p.day} of 28`),
      h('h1', {}, first ? `Hi ${first}.` : 'Welcome back.')),
    S.info && h('div', { class: 'soft', role: 'status' }, S.info),
    p.complete && h('div', { class: 'soft' }, h('b', {}, 'You’ve done your four weeks. '), 'Retake the check-in to see how far you’ve moved, and talk to Skaiy about what’s next.'),
    h('div', { class: 'today-grid' },
    gettingStarted(me),
    startToday(me),
    featureOn('apply') && alertsCard(ctx),
    featureOn('apply') && offerCard(ctx),
    featureOn('apply') && pipelineCard(me, go),
    h('div', { class: 'week-card' },
      h('div', { class: 'week-head' }, h('h2', {}, `Week ${p.week}: ${week.title}`), h('span', { class: 'pill' }, `${p.doneThisWeek} of ${p.totalThisWeek} done`)),
      h('p', { class: 'muted' }, week.goal),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'This week’s progress' }, h('i', { style: { width: pct + '%' } })),
      h('ul', { class: 'steps-list' }, week.tasks.map((t, i) => taskRow(p.week, i, t))),
      toolCallout(week),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => askCoach(`I’m on week ${p.week}, “${week.title}”. `) }, 'Stuck? Ask Skaiy about this week')),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'By the end of this week you’ll have'),
      h('ul', { class: 'deliverables' }, week.deliverables.map(d => h('li', {}, d)))),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'Read this week'), lessonList(week)),
    h('div', { class: 'two' },
      gridCard(me),
      sessionCard(me)),
    renewCard(me),
    h('div', { class: 'card' },
      h('span', { class: 'label' }, 'Your next steps'),
      taskList(me.tasks, 5),
      h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('tools', 'planner') }, 'Open your planner'))))
}

// Skaiy messages past the monthly allowance: a one-off top-up on a secure Stripe page.
function topupButton(me) {
  const u = me.usage
  if (!u?.pack) return null
  return h('button', { class: 'btn btn-primary', type: 'button', disabled: S.busy, onclick: () => buy('credits_checkout') }, S.busy ? 'One moment…' : `Get ${u.pack} more messages for $${u.packCents / 100}`)
}
const creditsText = u => (u?.credits ? ` Plus ${u.credits} extra message${u.credits === 1 ? '' : 's'} you’ve bought, which don’t expire.` : '')

async function buy(action, body = {}) {
  S.busy = true; S.error = ''; render()
  try { const d = await act(action, body, true); if (d?.url) { location.href = d.url; return } } catch (e) { S.error = e.message }
  S.busy = false; render()
}

const GS_KEY = 'np_gs_hidden'

// "Not sure where to start today?": once someone is past onboarding (checked in, or a week in,
// or they've hidden Getting started), two taps suggest a focus, a first step and a tool.
function startToday(me) {
  let gsHidden = false
  try { gsHidden = !!localStorage.getItem(GS_KEY) } catch {}
  if (me.member.demo || !(me.plan || me.program.day > 7 || gsHidden)) return null
  const T = (S.tri ||= { open: false, feel: '', time: '' })
  const head = h('span', { class: 'label' }, 'Not sure where to start today?')
  if (!T.open) return h('div', { class: 'card start-today' }, head, h('p', { class: 'small' }, 'Two quick taps, and Skaiy suggests where to begin and which kind of help fits today.'), h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { T.open = true; render() } }, 'Help me choose'))
  // This week's next unticked program step, for program members.
  const p = me.program, week = me.plan?.weeks?.[p.week - 1]
  const next = me.member.plan !== 'tools' && week ? week.tasks.find((t, i) => !stepDone(p.week, i)) : null
  const r = suggestStart(T.feel, T.time, { programTask: next?.text || '' })
  const pickRow = (list, key, label) => h('div', { class: 'field' }, h('span', { class: 'flabel' }, label),
    h('div', { class: 'chips', role: 'group', 'aria-label': label }, list.map(x => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(T[key] === x.id), onclick: () => { T[key] = T[key] === x.id ? '' : x.id; render() } }, x.label))))
  const focusName = id => (me.coaches.find(c => c.id === id) || {}).name || 'Career'
  return h('div', { class: 'card start-today' }, head,
    pickRow(DAY_FEELINGS, 'feel', 'How does today feel?'),
    pickRow(DAY_TIMES, 'time', 'How much time do you have?'),
    r && h('div', { class: 'start-result', role: 'status' },
      h('p', {}, h('b', {}, `Try Skaiy’s ${focusName(r.coach)} focus. `), r.why),
      h('p', {}, h('b', {}, 'A first step: '), r.step),
      r.programTask && h('p', { class: 'small' }, h('b', {}, 'Or this week’s next step: '), r.programTask),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { const msg = r.message; T.open = false; T.feel = T.time = ''; await openCoach(r.coach); sendCoach(msg) } }, 'Talk it through with Skaiy'),
        r.tool && h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => go('tools', r.tool) }, r.tool === 'compass' ? 'Open the Compass' : 'Open the planner'))),
    h('button', { class: 'link-btn', type: 'button', onclick: () => { T.open = false; T.feel = T.time = ''; render() } }, 'Close'))
}
function gettingStarted(me) {
  let hidden = false
  try { hidden = !!localStorage.getItem(GS_KEY) } catch {}
  if (hidden || me.program.day > 7) return null
  const done = me.progress.length > 0
  const row = (ok, text, label, onclick) => h('li', { class: ok ? 'gs-done' : '' }, h('span', { 'aria-hidden': 'true' }, ok ? '✓' : '○'), h('span', {}, text), !ok && h('button', { class: 'link-btn blue', type: 'button', onclick }, label))
  return h('div', { class: 'card gs' },
    h('div', { class: 'week-head' }, h('span', { class: 'label' }, 'Getting started'), h('button', { class: 'link-btn', type: 'button', onclick: () => { try { localStorage.setItem(GS_KEY, '1') } catch {} render() } }, 'Hide')),
    h('ul', { class: 'gs-list' },
      row(me.messages.length > 0 || !!S.coachUsed, 'Say hello to Skaiy and tell it about you', 'Say hello', () => go('coach')),
      row(!!me.plan, 'Do your 2-minute check-in', 'Start', () => go('me')),
      me.member.plan !== 'tools' && !startsLater(me) && row(done, 'Tick off your first step below', 'See it', () => window.scrollTo({ top: 0, behavior: 'smooth' })),
      me.member.plan === 'tools' && !me.member.demo && row(/Finished/.test(compassNote), 'Not sure where you’re heading? Try the Compass', 'Open', () => go('tools', 'compass')),
      !me.member.demo && row(me.sessions.upcoming.length > 0, me.member.plan === 'tools' ? 'Want a person in the loop? Book a session with a human coach (optional)' : 'Book your 1:1 with a human coach (best in week 2 or 3)', 'Book', () => go('tools', 'session'))))
}

// Today for Skaiy and the tools members: no program weeks, so it's their tasks, Skaiy and the tools.
function toolsToday(me, first) {
  const today = todayStr()
  const due = me.tasks.filter(t => !t.done && t.due && t.due <= today)
  const u = me.usage
  return h('section', { class: 'screen' },
    S.error && h('p', { class: 'error', role: 'alert' }, S.error),
    h('div', { class: 'today-grid' },
      h('div', { class: 'week-card' },
        h('div', { class: 'week-head' }, h('h2', {}, first ? `Hi ${first}.` : 'Hi.'), h('span', { class: 'pill' }, 'Member')),
        h('p', {}, me.plan ? `Your check-in put you in ${me.plan.name}: ${me.plan.meaning}` : 'Talk to Skaiy and tell it about you, so it knows where you’re starting from. The 2-minute check-in under Me helps too.'),
        due.length ? [h('span', { class: 'label' }, 'Due today'), taskList(due, 6)] : h('p', { class: 'small muted' }, 'Nothing due today. Add tasks in the planner, or ask Skaiy to help you plan the week.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('coach') }, 'Talk to Skaiy'),
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => go('tools', 'compass') }, 'Not sure where you’re heading?'))),
      startToday(me),
      gettingStarted(me),
      featureOn('apply') && alertsCard(ctx),
      featureOn('apply') && offerCard(ctx),
      featureOn('apply') && pipelineCard(me, go),
      u && h('div', { class: 'card' }, h('span', { class: 'label' }, 'This month'),
        h('p', { class: 'small' }, (featureOn('resume') ? `Skaiy: ${u.used.messages} of ${u.caps.messages} messages · resumes: ${u.used.resumes} of ${u.caps.resumes} · tailored: ${u.used.tailored || 0} of ${u.caps.tailored} · cover letters: ${u.used.covers} of ${u.caps.covers}. Everything else is unlimited. Resets on the 1st.` : `Skaiy: ${u.used.messages} of ${u.caps.messages} messages. Everything else is unlimited. Resets on the 1st.`) + creditsText(u)),
        u.used.messages >= u.caps.messages * 0.8 && topupButton(me)),
      h('div', { class: 'card' }, h('span', { class: 'label' }, 'Want a person in the loop?'),
        h('p', { class: 'small' }, me.sessions.upcoming.length ? 'Your session with a human coach is booked. The link and calendar invite are in your email.' : me.sessions.remaining ? `You have ${me.sessions.remaining} session${me.sessions.remaining === 1 ? '' : 's'} with a human coach to book.` : `Skaiy is here any time. When you want a human career coach: a 60-minute online session is $${me.prices.hourCents / 100}, booked for a time that suits you.`),
        h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('tools', 'session') }, me.sessions.upcoming.length ? 'See your booking' : me.sessions.remaining ? 'Book it' : 'Book a session'))))
}

function renewCard(me) {
  const p = me.program
  const endsSoon = me.member.accessUntil && new Date(me.member.accessUntil).getTime() - Date.now() < 7 * 864e5
  if (!me.member.canBuy || !(p.week >= 4 || p.complete || endsSoon)) return null
  const until = me.member.accessUntil ? new Date(me.member.accessUntil).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' }) : null
  return h('div', { class: 'card' },
    h('span', { class: 'label' }, 'Keep going'),
    h('p', {}, `Want another month? $${me.prices.renewCents / 100} gets you another month and one more session with a human coach.`, until && ` Your access currently runs to ${until}.`),
    S.error && h('p', { class: 'error', role: 'alert' }, S.error),
    h('button', { class: 'btn btn-primary', type: 'button', disabled: S.busy, onclick: () => buy('renew_checkout') }, S.busy ? 'One moment…' : `Renew for $${me.prices.renewCents / 100}`),
    h('p', { class: 'small muted' }, 'You pay on a secure Stripe page. It’s one month at a time. Nothing renews by itself.'))
}

function sessionCard(me) {
  const p = me.program, ss = me.sessions
  return h('div', { class: 'card' },
    h('span', { class: 'label' }, 'Your 1:1 with a human coach'),
    ss.upcoming.length
      ? [h('p', {}, h('b', {}, 'Session booked. '), `${new Date(ss.upcoming[0].date + 'T00:00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })} at ${ss.upcoming[0].time}, Sydney time. The link is in your email.`),
         h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('tools', 'session') }, 'See details')]
      : ss.remaining > 0
        ? [h('p', {}, p.sessionWindow ? 'This is the best time to book your 60-minute session. Your coach will have seen your plan and progress beforehand.' : 'Your 60-minute session is best booked for weeks 2 to 3, so there’s something to talk about. You can book it any time.'),
           h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('tools', 'session') }, 'Book your session')]
        : h('p', {}, 'You’ve used your included session. Reply to any email from us if you’d like more time.'))
}

// ── Plan ─────────────────────────────────────────────────────────
function planScreen() {
  const me = S.me, plan = me.plan
  if (!plan) return h('section', { class: 'screen' }, h('h2', {}, 'Your program'), h('p', {}, 'Your program appears once you’ve done the check-in.'), h('button', { class: 'btn btn-primary', type: 'button', onclick: () => go('me') }, 'Start the check-in'))
  return h('section', { class: 'screen', style: { '--hlc': plan.color } },
    h('h2', {}, 'Your program: ', h('span', { class: 'hl' }, plan.name)),
    h('p', { class: 'muted' }, plan.meaning),
    h('div', { class: 'weeks' }, plan.weeks.map((w, i) => {
      const n = i + 1, done = w.tasks.filter((_, j) => stepDone(n, j)).length
      return h('details', { open: n === me.program.week }, h('summary', {}, h('span', {}, `Week ${n}: ${w.title}`), h('small', {}, `${done}/${w.tasks.length}`)),
        h('div', {}, h('p', { class: 'muted small' }, w.goal),
          h('span', { class: 'label' }, 'You’ll have'), h('ul', { class: 'deliverables' }, w.deliverables.map(d => h('li', {}, d))),
          h('span', { class: 'label' }, 'Do'), h('ul', { class: 'steps-list' }, w.tasks.map((t, j) => taskRow(n, j, t))), toolCallout(w),
          h('span', { class: 'label' }, 'Read'), lessonList(w),
          h('span', { class: 'label' }, 'Use'), templateList(w),
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => askCoach(`${w.reflect} `) }, 'Reflect with a coach')))
    })),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'Your library'),
      h('p', { class: 'small muted' }, 'Guides, scripts and question banks. They’re yours to keep going back to.'),
      h('ul', { class: 'lessons' }, plan.library.map(l => h('li', {}, h('button', { class: 'lesson-btn', type: 'button', onclick: () => openLesson(l.id) }, h('b', {}, l.title), h('small', {}, `${l.minutes} min read · ${l.summary}`)))))),
    plan.tweaks.length > 0 && h('div', { class: 'card' }, h('span', { class: 'label' }, 'Just for you'), h('ul', { style: { margin: 0, 'padding-left': '20px' } }, plan.tweaks.map(t => h('li', {}, t)))),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'Your tasks'), taskList(me.tasks, 8), h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('tools', 'planner') }, 'Open your planner')))
}

// ── Coach ────────────────────────────────────────────────────────
// One way to talk to Skaiy, from the Coach tab or the Skaiy panel on any other screen.
// With the Compass open beside the chat, Skaiy gets the Compass as it is on screen and the
// step they're on, and ideas Skaiy adds go straight into the Compass.
const crisisBox = () => h('div', { class: 'crisis', role: 'alert' }, h('b', {}, 'Support is available right now'),
  h('p', {}, 'Call your local emergency number, or find a helpline near you at ', h('a', { href: 'https://findahelpline.com' }, 'findahelpline.com'), '. In Australia: Lifeline ', h('a', { href: 'tel:131114' }, '13 11 14'), ', any time.'))
async function sendCoach(text) {
  const me = S.me
  text = String(text || '').trim()
  // Send is always pressable: with nothing typed it just puts the cursor in the box.
  if (!text) { (document.getElementById('dock-box') || document.getElementById('coach-box'))?.focus(); return }
  if (S.coachSending) return
  S.coachSending = true; S.coachError = ''; S.coachTopup = false; S.coachUsed = true;
  S.crisis = detectCrisis(text) // the numbers show at once, whatever the server says or if it can't be reached
  if (S.resumeNudge === 'done') S.resumeNudge = ''
  me.messages = [...me.messages, { role: 'user', content: text }]
  S.coachDraft = ''
  render(); scrollChat()
  try {
    const inCompass = S.tab === 'tools' && S.tool === 'compass'
    if (inCompass) await compassFlush(ctx)
    const data = await act('coach', { message: text, coach: S.coach, ...(inCompass ? { where: compassWhere() } : {}) })
    if (data?.crisis) S.crisis = true
    if (data?.compassAdded?.length || Object.values(data?.strengthsAdded || {}).some(a => a.length)) compassMerge(ctx, data.compassAdded, data.strengthsAdded)
  } catch (err) {
    me.messages = me.messages.slice(0, -1)
    S.coachDraft = text
    // Never a sales line or a limit under the support numbers.
    S.coachError = S.crisis ? '' : err.code === 'demo_cap' ? err.message + ' ' : err.message
    S.coachTopup = !S.crisis && err.code === 'usage_cap'
  }
  S.coachSending = false
  render(); scrollChat()
}

// "New chat": a clean conversation in this focus. Earlier messages are kept but put aside, and
// Skaiy's notes about them stay. Offered up top when the last message was on an earlier day.
const dayOf = d => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}` }
const lastFromEarlierDay = me => { const m = me.messages[me.messages.length - 1]; return !!m?.created_at && dayOf(m.created_at) !== dayOf(Date.now()) }
async function newChat() {
  S.newChatBusy = true; S.confirmClear = false; render()
  try { await act('coach_new', { coach: S.coach }); S.coachDraft = ''; S.coachError = ''; S.coachTopup = false } catch (err) { S.coachError = err.message }
  S.newChatBusy = false; render()
  setTimeout(() => (document.getElementById('coach-box') || document.getElementById('dock-box'))?.focus(), 0)
}
function newDayBanner(me, small = false) {
  if (!me.messages.length || !lastFromEarlierDay(me) || S.coachSending) return null
  return h('div', { class: 'newday' + (small ? ' small' : '') },
    h('div', {}, h('b', {}, 'It’s a new day.'), ' ', h('span', { class: 'muted' }, 'Start a fresh chat? Skaiy still remembers what matters. Your earlier chat is put aside, not deleted.')),
    h('button', { class: 'btn btn-secondary', type: 'button', disabled: !!S.newChatBusy, onclick: newChat }, S.newChatBusy ? 'Starting…' : 'Start a new chat'))
}
function coachScreen() {
  const me = S.me
  const info = me.coaches.find(c => c.id === S.coach) || me.coaches[0]
  const starters = info.starters
  const send = sendCoach
  if (me.member.demo) return demoCoach(me, send)
  return h('section', { class: 'screen chat' },
    h('div', { class: 'sky-head' },
      h('div', {}, h('span', { class: 'note' }, 'your AI Coach'), h('h2', {}, 'Skaiy')),
      h('div', { class: 'sky-focus' },
        h('button', { class: 'chip focus-btn', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openSky(ctx) }, focusIcon(info.id, 26), h('span', { class: 'muted' }, 'Focus: '), h('b', {}, info.name), ' ▾'),
        h('button', { class: 'link-btn blue', type: 'button', onclick: () => openSky(ctx) }, 'What can Skaiy help with?'),
        h('button', { class: 'link-btn blue', type: 'button', onclick: () => replayOnboard('pip', ctx) }, 'How Skaiy works'),
        me.messages.length > 0 && h('button', { class: 'chip new-chat', type: 'button', disabled: !!S.newChatBusy || S.coachSending, onclick: newChat }, '+ New chat'))),
    h('p', { class: 'small muted' }, `${info.blurb} Skaiy is an AI. It’s coaching, not therapy, and it can’t replace a human coach.`),
    me.member.memoryRestored && !S.restoredSeen && h('p', { class: 'soft', role: 'status' }, 'Welcome back. Skaiy remembers you, and your chats and notes are exactly as you left them.'),
    !me.member.privacy && h('div', { class: 'tool-callout' },
      h('div', {}, h('b', {}, 'Set up Skaiy (2 minutes)'), h('p', { class: 'small' }, `Choose what a human coach could see, and tell Skaiy about you: ${me.hasResume === false ? 'your goals' : 'your resume'}, your Myers-Briggs type and more. Skaiy keeps notes as you chat, so you never repeat yourself.`)),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => go('tools', 'context') }, 'Set up Skaiy')),
    !me.coachOn && h('p', { class: 'soft' }, 'The coach isn’t switched on yet. Everything else in AI Career Coach works.'),
    h('div', { class: 'msgs', id: 'msgs' },
      me.messages.length ? me.messages.map(m => h('div', { class: `msg ${m.role}` }, m.role === 'assistant' ? inline(m.content) : m.content))
        : h('div', { class: 'msg assistant' }, `Hi${me.member.name ? ' ' + me.member.name.split(' ')[0] : ''}. ${info.open}`),
      S.crisis && crisisBox(),
      S.coachSending && h('div', { class: 'msg assistant typing', 'aria-label': 'Skaiy is typing' }, '···')),
    !me.messages.length && h('div', { class: 'starters' }, starters.map(s => h('button', { class: 'chip', type: 'button', onclick: () => send(s) }, s))),
    S.coachError && h('p', { class: 'error', role: 'alert' }, S.coachError),
    S.coachTopup && topupButton(me),
    resumeNudge(me, 'nudge-file'),
    newDayBanner(me),
    h('form', { class: 'composer', onsubmit: e => { e.preventDefault(); send(S.coachDraft) } },
      h('textarea', { id: 'coach-box', rows: '1', maxlength: '2000', placeholder: 'Type a message…', 'aria-label': 'Message Skaiy', disabled: !me.coachOn, oninput: e => { S.coachDraft = e.target.value; const was = e.target.style.height; e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'; if (e.target.style.height !== was) scrollChat(); const sendBtn = document.getElementById('coach-send'); if (sendBtn) sendBtn.disabled = S.coachSending },
        onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(S.coachDraft) } } }, S.coachDraft),
      h('button', { id: 'coach-send', class: 'btn btn-primary', type: 'submit', disabled: S.coachSending || !me.coachOn }, 'Send')),
    me.messages.length > 0 && shareBlock(me),
    me.messages.length > 0 && h('button', { class: 'link-btn', type: 'button', onclick: async () => { if (!S.confirmClear) { S.confirmClear = true; render(); return } S.confirmClear = false; try { await act('coach_clear', { coach: S.coach }) } catch (err) { S.error = err.message } render() } },
      S.confirmClear ? 'Tap again to clear this conversation' : 'Clear this conversation'))
}
// "Upload your resume so Skaiy gets up to speed": in the chat until there is one, or until
// they say not now (remembered on this device). The text goes to Your context, encrypted.
const RESUME_NUDGE_KEY = 'np_resume_nudge'
function resumeNudge(me, id) {
  if (me.member.demo) return null
  if (S.resumeNudge === 'done') return h('p', { class: 'small saved-msg', role: 'status' }, '✓ Skaiy has your resume now. You can see or change it in ', h('button', { class: 'link-btn blue inline', type: 'button', onclick: () => go('tools', 'context') }, 'Your context'), '.')
  if (me.hasResume !== false || S.resumeNudge === 'off') return null
  try { if (localStorage.getItem(RESUME_NUDGE_KEY) === 'off') return null } catch {}
  const busy = S.resumeNudge === 'busy'
  const input = h('input', { type: 'file', id, class: 'sr-only', accept: '.docx,.pdf,.txt,.md', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''
    if (!f) return
    const problem = resumeFileProblem(f)
    if (problem) { S.resumeNudgeErr = problem; render(); return }
    S.resumeNudge = 'busy'; S.resumeNudgeErr = ''; render()
    try {
      const d = await call('/api/newpage/docx', { token: session, action: 'extract', filename: f.name, file: await fileToB64(f) })
      await call('/api/newpage/app', { action: 'tool_save', tool: 'profile', data: { text: d.text } })
      S.resumeNudge = 'done'; markContextStale()
      act('me').then(() => render(), () => {})
    } catch (er) { S.resumeNudge = ''; S.resumeNudgeErr = er.code || er.status < 500 ? er.message : 'We couldn’t read that file just now. Please try again in a minute.' }
    render()
  } })
  return h('div', { class: 'resume-nudge' },
    h('div', {}, h('b', {}, 'Get Skaiy up to speed in seconds'), h('p', { class: 'small' }, 'Upload your resume (Word or PDF) and Skaiy will know your background, so you don’t have to explain it.')),
    h('div', { class: 'row' }, input,
      h('label', { for: id, class: 'btn btn-secondary' + (busy ? ' is-busy' : '') }, busy ? 'Reading it…' : 'Upload your resume'),
      !busy && h('button', { class: 'link-btn', type: 'button', onclick: () => { S.resumeNudge = 'off'; try { localStorage.setItem(RESUME_NUDGE_KEY, 'off') } catch {} render() } }, 'Not now')),
    S.resumeNudgeErr && h('p', { class: 'error small', role: 'alert' }, S.resumeNudgeErr))
}

// "Share this chat with your coach", shown according to the member's privacy choice.
function shareBlock(me) {
  const level = me.member.privacy
  if (level === 'all') return h('p', { class: 'small muted' }, 'Your coach can read your chats. ', h('button', { class: 'link-btn blue inline', type: 'button', onclick: () => go('tools', 'context') }, 'Change who can see them'))
  if (level !== 'share') return h('button', { class: 'link-btn blue', type: 'button', onclick: () => go('tools', 'context') }, 'Want your coach to see this chat? Choose in Your context')
  if (S.shareMsg) return h('p', { class: 'small', role: 'status' }, S.shareMsg, ' ', h('button', { class: 'link-btn blue inline', type: 'button', onclick: () => { S.shareMsg = ''; render() } }, 'OK'))
  if (!S.shareOpen) return h('button', { class: 'btn btn-secondary share-btn', type: 'button', onclick: () => { S.shareOpen = true; render() } }, 'Share this chat with your coach')
  return h('form', { class: 'card share-form', onsubmit: async e => {
    e.preventDefault()
    try { await call('/api/newpage/app', { action: 'share_chat', coach: S.coach, note: S.shareNote || '' }); S.shareMsg = 'Shared with your coach. You can take it back in Your context.'; S.shareOpen = false; S.shareNote = '' } catch (err) { S.coachError = err.message }
    render()
  } },
    h('p', { class: 'small' }, 'Your coach will see this conversation as it is now. It’s just this chat, not your others.'),
    h('div', { class: 'field' }, h('label', { for: 'share-note' }, 'A note for your coach (optional)'), h('input', { id: 'share-note', type: 'text', maxlength: '300', value: S.shareNote || '', oninput: e => { S.shareNote = e.target.value } })),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Share it'), h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { S.shareOpen = false; render() } }, 'Cancel')))
}

function membershipCard(me) {
  const until = me.member.accessUntil ? new Date(me.member.accessUntil).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  // A premium pass: the paid membership for free, until a date. Nothing to bill or cancel.
  if (me.member.pass) return h('div', { class: 'card' }, h('span', { class: 'label' }, 'Your membership'),
    h('p', {}, `Premium pass: the full membership, free${until ? ` until ${until}` : ''}. No card, nothing to pay.`),
    me.usage && h('p', { class: 'small muted' }, `This month: ${me.usage.used.messages} of ${me.usage.caps.messages} Skaiy messages.` + creditsText(me.usage)),
    me.usage && topupButton(me),
    h('p', { class: 'small muted' }, 'When your pass ends you can join to keep going, and Skaiy will remember you.'),
    h('p', { class: 'small' }, `Sessions with a human career coach are $${me.prices.hourCents / 100} an hour, bought and booked under Tools.`))
  const cancelled = !!me.member.cancelAt
  return h('div', { class: 'card' }, h('span', { class: 'label' }, 'Your membership'),
    h('p', {}, 'AI Career Coach, $25 a month.', cancelled ? ` You’ve cancelled. Your access runs to ${until}.` : until ? ` Your next payment is around ${until}.` : ''),
    me.usage && h('p', { class: 'small muted' }, `This month: ${me.usage.used.messages} of ${me.usage.caps.messages} Skaiy messages, ${me.usage.used.resumes} of ${me.usage.caps.resumes} resumes, ${me.usage.used.tailored || 0} of ${me.usage.caps.tailored} tailored resumes, ${me.usage.used.covers} of ${me.usage.caps.covers} cover letters.` + creditsText(me.usage)),
    me.usage && topupButton(me),
    h('button', { class: 'btn btn-secondary', type: 'button', onclick: async () => { try { const d = await call('/api/newpage/app', { action: 'billing_portal' }); location.href = d.url } catch (e) { S.error = e.message; render() } } }, cancelled ? 'Billing details' : 'Change card or cancel'),
    h('p', { class: 'small muted' }, 'Cancelling keeps your access to the end of the month you’ve paid for. Skaiy’s memory is kept for 30 days after that, in case you come back.'),
    h('p', { class: 'small' }, `Sessions with a human career coach are $${me.prices.hourCents / 100} an hour, bought and booked under Tools.`))
}

function scrollChat() {
  const m = document.getElementById('msgs')
  // The support numbers are what they see, wherever the conversation had got to.
  const help = S.crisis && document.querySelector('.msgs .crisis')
  if (help) { const d = document.getElementById('dock-msgs'); if (d) d.scrollTop = d.scrollHeight; else scrollTo({ top: help.getBoundingClientRect().top + scrollY - 70 }); return }
  // After a 9 or 10, the support numbers come first on screen.
  const box = m && S.coach === 'charge' && isStrong(lastSaid(S.me)) && [...m.querySelectorAll('.support-box')].at(-1)
  if (box) { scrollTo({ top: box.getBoundingClientRect().top + scrollY - 70 }); return }
  // With a card under the reply, show the reply first and let the card follow it.
  if (m?.querySelector('.next-card')) { const mine = [...m.querySelectorAll('.msg.user')].at(-1); if (mine) { scrollTo({ top: mine.getBoundingClientRect().top + scrollY - 60 }); return } }
  if (m) m.lastElementChild?.scrollIntoView({ block: 'end' })
  const d = document.getElementById('dock-msgs'); if (d) d.scrollTop = d.scrollHeight
}

// ── The Skaiy panel: on every screen but the Coach tab, open or minimised ──
const DOCK_KEY = 'np_dock'
S.dock = (() => { try { return localStorage.getItem(DOCK_KEY) === 'open' ? 'open' : 'min' } catch { return 'min' } })()
const dockShown = () => S.screen === 'app' && !!S.me && S.tab !== 'coach'
function setDock(v) { S.dock = v; try { localStorage.setItem(DOCK_KEY, v) } catch {} render(); if (v === 'open') setTimeout(() => { scrollChat(); document.getElementById('dock-box')?.focus() }, 0) }
// Opens the panel, on another focus if asked. A tool's own suggestion of a focus doesn't move a
// demo off its getting-to-know-you conversation; picking one from the focus list always does.
async function openDock(coach, picked = false) {
  const change = coach && coach !== S.coach && (picked || !S.me.member.demo)
  if (change) { S.coach = coach; S.coachError = '' }
  setDock('open')
  if (change) { try { await act('me') } catch (e) { S.coachError = e.message } render(); scrollChat() }
}
function skyDock() {
  if (!dockShown()) return null
  const me = S.me
  if (S.dock !== 'open') return h('button', { class: 'sky-fab', type: 'button', 'aria-label': 'Open Skaiy, your AI coach', onclick: () => setDock('open') }, focusIcon(S.coach, 26), h('span', {}, 'Ask Skaiy'))
  const info = me.coaches.find(c => c.id === S.coach) || me.coaches[0]
  const inCompass = S.tab === 'tools' && S.tool === 'compass'
  const msgs = me.messages.slice(-40)
  return h('section', { class: 'sky-dock', role: 'dialog', 'aria-label': 'Skaiy, your AI coach' },
    h('div', { class: 'sd-head' },
      h('b', {}, 'Skaiy'),
      h('button', { class: 'chip focus-btn small', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': `Focus: ${info.name}. Change focus`, onclick: () => openSky(ctx) }, focusIcon(info.id, 20), info.name, ' ▾'),
      h('span', { class: 'sd-acts' },
        me.messages.length > 0 && h('button', { class: 'link-btn', type: 'button', disabled: !!S.newChatBusy || S.coachSending, onclick: newChat }, 'New chat'),
        h('button', { class: 'link-btn', type: 'button', onclick: () => go('coach') }, 'Full screen'),
        h('button', { class: 'sd-min', type: 'button', 'aria-label': 'Minimise Skaiy', onclick: () => setDock('min') }, '–'))),
    inCompass && h('p', { class: 'small muted sd-note' }, 'Skaiy can see your Compass and the step you’re on, and can add to it when you say yes.'),
    h('div', { class: 'msgs sd-msgs', id: 'dock-msgs', 'aria-live': 'polite' },
      msgs.length ? msgs.map(m => h('div', { class: `msg ${m.role}` }, m.role === 'assistant' ? inline(m.content) : m.content))
        : h('div', { class: 'msg assistant' }, `Hi${me.member.name ? ' ' + me.member.name.split(' ')[0] : ''}. ${info.open}`),
      S.crisis && crisisBox(),
      S.coachSending && h('div', { class: 'msg assistant typing', 'aria-label': 'Skaiy is typing' }, '···')),
    inCompass && !S.coachSending && h('div', { class: 'starters' }, (compassWhere()?.compassStep === 4 ? ['Ask me about things I know', 'Ask me about what I can do', 'Ask me about what I care about'] : ['Help me with this step', halfCompass(ctx) ? 'What stands out in my answers?' : 'Suggest some ideas from my answers']).map(t => h('button', { class: 'chip small', type: 'button', onclick: () => sendCoach(t) }, t))),
    S.coachError && h('p', { class: 'error', role: 'alert' }, S.coachError),
    S.coachTopup && topupButton(me),
    !me.coachOn && h('p', { class: 'soft small' }, 'Skaiy isn’t switched on yet.'),
    resumeNudge(me, 'dock-nudge-file'),
    newDayBanner(me, true),
    h('form', { class: 'composer sd-composer', onsubmit: e => { e.preventDefault(); sendCoach(S.coachDraft) } },
      h('textarea', { id: 'dock-box', rows: '1', maxlength: '2000', placeholder: 'Ask Skaiy…', 'aria-label': 'Message Skaiy', disabled: !me.coachOn, oninput: e => { S.coachDraft = e.target.value; const b = document.getElementById('dock-send'); if (b) b.disabled = S.coachSending }, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendCoach(S.coachDraft) } } }, S.coachDraft),
      h('button', { id: 'dock-send', class: 'btn btn-primary', type: 'submit', disabled: S.coachSending || !me.coachOn }, 'Send')))
}

// ── Tools ────────────────────────────────────────────────────────
const TOOL_GROUPS = [
  ['Get hired', [
    ['resume', 'Resume writer', 'A tailored resume from your own work history and a job ad.'],
    ['cover', 'Cover letter writer', 'A short letter in your voice for one specific job.'],
    ['apply', 'Applications', 'What you’ve applied for and what came back.'],
    ['linkedin', 'LinkedIn profile writer', 'Headline, About, experience and skills, from your own history.'],
    ['outreach', 'Outreach messages', 'Ask for a conversation, follow up, and say thank you.']]],
  ['Not sure where you’re heading?', [
    ['compass', 'The Compass', 'Ten short steps from what matters to you to three first steps.'],
    ['report', 'Career Direction Report', 'One personal document from your Compass, check-ins and notes. Needs a few Compass steps first.']]],
  ['A human coach', [
    ['session', 'Book a session', 'A 60-minute online session with a human career coach, when you want a person.'],
    ['brief', 'Session brief', 'Four questions so the coach can start on what matters.']]],
  ['Skaiy and your privacy', [
    ['context', 'Your context', 'What Skaiy knows about you, what a human coach can see, and your controls.']]],
  ['Stay on track', [
    ['planner', 'Planner', 'Tasks, time blocks, goals and a morning reminder.'],
    ['notes', 'Notes', 'A private place to type and work things out.'],
    ['progress', 'Progress Report', 'What you did, what changed, and your next 30 days.']]]
]
// Tools switched off in features.js are left out, and a group with nothing left is dropped.
// A member can have one switched on early (me.member.features), so this is worked out per member.
const toolOn = id => featureFor(id, S.me?.member?.features)
// Your context is about what a human coach can see, which doesn't apply to a free chat.
const shownGroups = () => TOOL_GROUPS.map(([group, items]) => [group, items.filter(([id]) => toolOn(id) && !(id === 'context' && S.me?.member?.demo))]).filter(([, items]) => items.length)
const shownTools = () => shownGroups().flatMap(([, items]) => items)
let compassNote = ''
// What a free visitor can open, said before they open it.
const freeBlurb = id => (!halfCompass(ctx) ? '' : id === 'compass' ? 'Ten short steps to your own direction. The first five are free.' : id === 'report' ? `One personal document that brings it all together. Comes with ${sellsWhole() ? `the whole Compass, ${WHOLE_PRICE}` : 'membership'}.` : '')
function toolsScreen() {
  if (S.tool && !toolOn(S.tool)) S.tool = null
  if (S.tool === 'session') return sessionScreen(ctx)
  if (S.tool === 'planner') return plannerScreen(ctx)
  if (S.tool === 'notes') return notesScreen(ctx)
  if (S.tool === 'context') return contextScreen(ctx)
  if (S.tool === 'compass') return compassScreen(ctx)
  if (S.tool === 'resume' || S.tool === 'cover') return docsScreen(ctx, S.tool)
  if (S.tool === 'apply') return applyScreen(ctx)
  if (sectionKinds.includes(S.tool)) return sectionsScreen(ctx, S.tool)
  const me = S.me
  const open = me.tasks.filter(t => !t.done).length
  const due = me.tasks.filter(t => !t.done && t.due && t.due <= todayStr()).length
  compassStatus(ctx).then(c => { const n = c ? (halfCompass(ctx) && c.step >= FREE_STEPS ? `Steps 1 to ${FREE_STEPS} done` : c.done ? 'Finished' : c.step > 0 || c.values.length ? `Step ${c.step + 1} of ${COMPASS_STEPS.length}: ${COMPASS_STEPS[c.step]}` : '') : ''; if (n !== compassNote) { compassNote = n; if (S.tab === 'tools' && !S.tool) render() } })
  const status = { session: me.sessions.upcoming.length ? 'Booked' : me.sessions.remaining ? `${me.sessions.remaining} to book` : `$${me.prices.hourCents / 100} an hour`, planner: due ? `${due} due today` : open ? `${open} open` : '', compass: compassNote, resume: '', cover: '', apply: me.pipeline?.total ? `${me.pipeline.thisWeek} this week` : '', report: '', linkedin: '', outreach: '', brief: '', progress: '' }
  return h('section', { class: 'screen' },
    h('div', {}, h('span', { class: 'note' }, 'your toolkit'), h('h2', {}, 'Tools'), h('p', { class: 'muted' }, 'These save to your account, and Skaiy knows about your tasks.')),
    shownGroups().map(([group, items]) => [h('h3', { class: 'group' }, group), h('div', { class: 'toolgrid' }, items.map(([id, name, blurb]) => {
      // The report is written from the Compass and check-ins: until there is something there, it points at the Compass.
      const held = id === 'report' && !me.checkins.length && !compassNote
      return h('button', { class: 'toolcard' + (held ? ' held' : ''), type: 'button', onclick: () => go('tools', held ? 'compass' : id) },
        h('b', {}, name), h('span', {}, freeBlurb(id) || blurb), held ? h('small', {}, 'Start the Compass first') : status[id] && h('small', {}, status[id]))
    }))]),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'Need to talk something through?'),
      h('p', { class: 'small' }, `Skaiy, your AI Coach, is in the Coach tab, with ${me.coaches.length} focus areas: ${me.coaches.map(c => c.name.toLowerCase()).join(', ')}.`),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => go('coach') }, 'Talk to Skaiy')))
}

// ── Me ───────────────────────────────────────────────────────────
function meScreen() {
  const me = S.me
  const ci = S.checkin
  const allAnswered = STATEMENTS.every(s => ci[s.key])
  return h('section', { class: 'screen' },
    h('h2', {}, 'Me'),
    S.checkinResult ? checkinResultCard() : h('form', { class: 'card', novalidate: true, onsubmit: async e => {
      e.preventDefault()
      if (!allAnswered) { S.error = 'Please answer all eight statements.'; render(); return }
      S.busy = true; render()
      try { const d = await act('checkin', { answers: { ...ci } }); S.checkinResult = d?.result || null; S.checkin = {} } catch (err) { S.error = err.message }
      S.busy = false; render(); window.scrollTo({ top: 0 })
    } },
      h('span', { class: 'label' }, 'Check-in'),
      h('p', { class: 'muted' }, me.plan ? 'Retake it any time to see how far you’ve moved. It takes about two minutes.' : 'Two minutes. It places you, so Skaiy knows where you’re starting from.'),
      h('p', { class: 'small' }, 'How much is each of these like you right now?'),
      STATEMENTS.map(s => h('div', { class: 'stmt' }, h('p', {}, s.text),
        h('div', { class: 'chips', role: 'group', 'aria-label': s.text }, SCALE.map((l, i) =>
          h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ci[s.key] === i + 1), onclick: () => { ci[s.key] = i + 1; render() } }, l))))),
      h('div', { class: 'stmt' }, h('p', {}, 'Over the last couple of weeks, how have you been feeling overall? (optional)'),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'How have you been feeling' }, FEELINGS.map((l, i) =>
          h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ci.feel === i + 1), onclick: () => { ci.feel = ci.feel === i + 1 ? undefined : i + 1; render() } }, l)))),
      S.error && h('p', { class: 'error', role: 'alert' }, S.error),
      h('button', { class: 'btn btn-primary', type: 'submit', disabled: S.busy }, S.busy ? 'Saving…' : 'Save my check-in')),
    me.checkins.length > 0 && h('div', { class: 'card' }, h('span', { class: 'label' }, 'Your check-ins'),
      h('ul', { class: 'hist', style: { margin: 0, padding: 0, 'list-style': 'none' } }, [...me.checkins].reverse().map(c =>
        h('li', {}, h('span', {}, fmtDate(c.at)), h('b', {}, QUADRANTS[c.quadrant].name), h('span', { class: 'muted' }, `clarity ${c.clarity}, capacity ${c.capacity}`))))),
    me.member.plan === 'tools' && membershipCard(me),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'What Skaiy remembers'),
      me.memory.length ? [me.memory.map(m => h('div', { class: 'mem' }, h('span', {}, m.note),
        h('button', { class: 'x', type: 'button', 'aria-label': `Forget: ${m.note}`, onclick: async () => { try { await act('memory_delete', { id: m.id }) } catch (err) { S.error = err.message } render() } }, '×'))),
        h('button', { class: 'link-btn', type: 'button', onclick: async () => { try { await act('memory_delete', { all: true }) } catch (err) { S.error = err.message } render() } }, 'Forget everything')]
        : h('p', { class: 'muted small' }, 'Nothing yet. Skaiy keeps short notes as you chat, without asking. They appear here, and you can delete any of them, any time.'),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => go('tools', 'context') }, 'Your context: about you, work history, privacy'),
      h('p', { class: 'small muted' }, 'Your coach can also see your plan, progress and check-ins to prepare for your session. What they can see of your chats is up to you.')),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'Your account'),
      h('dl', { class: 'kv' }, h('dt', {}, 'Name'), h('dd', {}, me.member.name || '—'), h('dt', {}, 'Email'), h('dd', {}, me.member.email),
        h('dt', {}, startsLater(me) ? 'Starts' : 'Started'), h('dd', {}, new Date(me.member.startedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }))),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: signOut }, 'Sign out')),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'New here?'),
      h('p', { class: 'small muted' }, 'A 30-second look around the app, and short guides to Skaiy and the Compass.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => replayOnboard('tour', ctx) }, 'Take the tour again'),
        h('button', { class: 'link-btn blue', type: 'button', onclick: () => replayOnboard('pip', ctx) }, 'How Skaiy works'),
        h('button', { class: 'link-btn blue', type: 'button', onclick: () => replayOnboard('compass', ctx) }, 'How the Compass works'))),
    h('div', { class: 'card' }, h('span', { class: 'label' }, 'Support, any time'),
      h('p', { class: 'small' }, 'In crisis, call your local emergency number. Helplines near you: findahelpline.com. In Australia: Lifeline 13 11 14 (24/7), Beyond Blue 1300 22 4636, 13YARN 13 92 76.')))
}

function checkinResultCard() {
  const r = S.checkinResult, Q = QUADRANTS[r.quadrant]
  return h('div', { class: 'card', style: { '--hlc': Q.color } },
    h('span', { class: 'note' }, 'saved'),
    h('p', { style: { 'font-family': 'var(--display)', 'font-weight': '700', 'font-size': '28px' } }, 'You’re in ', h('span', { class: 'hl' }, Q.name), '.'),
    h('p', { class: 'muted' }, Q.tag),
    r.struggling && h('div', { class: 'crisis', role: 'alert' }, h('b', {}, 'Thanks for being honest.'), h('p', {}, 'It sounds like things are really hard right now. Your career can wait. Call your local emergency number, or find a helpline near you at findahelpline.com (in Australia, Lifeline 13 11 14, any time).')),
    r.severeBurnout && !r.struggling && h('div', { class: 'crisis', role: 'note' }, h('b', {}, 'First, look after yourself.'), h('p', {}, 'Your answers show a lot of burnout. ' + BURNOUT_SUPPORT)),
    r.lowMood && !r.struggling && h('p', { class: 'small' }, 'You mentioned feeling low. Go easy on yourself, and if things get heavier, a helpline near you is at findahelpline.com, any time.'),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { S.checkinResult = null; go('today') } }, 'Back to today'))
}

// ── Shell ────────────────────────────────────────────────────────
const ICONS = {
  today: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  plan: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  coach: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
}
const TABS = [['today', 'Today'], ['plan', 'Program'], ['coach', 'Coach'], ['tools', 'Tools'], ['me', 'Me']]

function go(tab, sub) {
  if (S.tab === 'tools' && S.tool === 'notes' && !(tab === 'tools' && sub === 'notes')) flushNotes(ctx)
  if (tab === 'tools' && sub === 'context') markContextStale()
  S.tab = tab; S.error = ''; S.lessonId = null
  S.tool = tab === 'tools' ? sub || null : null
  try { history.replaceState(null, '', `#${tab}${S.tool ? '/' + S.tool : ''}`) } catch {}
  render(); window.scrollTo({ top: 0 })
  if (tab === 'coach') setTimeout(scrollChat, 0)
}

function renderTabs() {
  const show = S.me && !['login', 'sent', 'loading', 'noaccess'].includes(S.screen)
  const demo = show && !!S.me.member.demo
  tabbar.hidden = !show
  signoutBtn.hidden = !show || demo   // a demo visitor has nothing to sign out of
  if (!show) return
  // A demo visitor gets Skaiy and the tools; the rest needs an account.
  const tabs = demo ? [['coach', 'Skaiy'], ['tools', 'Tools']] : TABS.filter(([k]) => !(k === 'plan' && S.me.member.plan === 'tools'))
  tabbar.replaceChildren(h('div', { class: 'tabbar-in' }, tabs.map(([k, label]) => {
    const needsCheckin = k === 'me' && !S.me.plan
    const btn = h('button', { class: 'tab', type: 'button', 'aria-current': S.tab === k ? 'page' : null, 'data-tab': k, onclick: () => go(k) }, label, needsCheckin && h('span', { class: 'dotbadge', 'aria-label': 'Check-in needed' }))
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true')
    svg.innerHTML = ICONS[k] // fixed strings above, never user data
    btn.prepend(svg)
    return btn
  })))
}

function render() {
  const active = document.activeElement?.id
  const sel = document.activeElement?.selectionStart
  let node
  if (S.screen === 'loading') node = h('p', { class: 'loading' }, 'Loading…')
  else if (S.screen === 'login') node = loginScreen()
  else if (S.screen === 'sent') node = sentScreen()
  else if (S.screen === 'noaccess') node = noAccessScreen()
  else if (S.lessonId) node = lessonScreen()
  else node = ({ today: todayScreen, plan: planScreen, coach: coachScreen, tools: toolsScreen, me: meScreen }[S.tab] || todayScreen)()
  // A demo visitor has no tab bar: one screen, Skaiy, and a way back to it from anywhere else.
  const demo = S.screen === 'app' && !!S.me?.member?.demo
  document.body.classList.toggle('demo-mode', demo)
  document.body.classList.toggle('try-chat', demo && S.tab === 'coach' && !!S.me.member.demo.need)
  document.body.classList.toggle('dock-open', dockShown() && S.dock === 'open')
  app.replaceChildren(node, skyDock() || '')
  renderDemoBar()
  document.querySelector('.paper')?.classList.toggle('wide', S.screen === 'app' && ((S.tab === 'tools' && !!S.tool) || S.tab === 'today' || S.tab === 'plan' || (demo && S.tab === 'coach')))
  renderTabs()
  maybeOnboard(ctx)
  if (active) { const el = document.getElementById(active); if (el) { el.focus(); if (sel != null && el.setSelectionRange) try { el.setSelectionRange(sel, sel) } catch {} } }
}

// ── The demo screen ─────────────────────────────────────────────────
// The conversation comes first. Beside it (a sheet on a phone) is what Skaiy has learned so far, and
// the one way to keep it: the same member carries on if they join (see applyCheckout), so Skaiy's
// memory of them comes along. Nothing else competes: no tabs, focus chip, help link or Sign out.
const DEMO_STARTERS = ['I’m looking for work', 'I want a change', 'I’m not sure what’s next', 'I’m stuck']
const hoursLeft = d => Math.max(0, Math.round((new Date(d.until) - Date.now()) / 3600e3))
const clearsIn = d => { const h = hoursLeft(d); if (h >= 48) { const n = Math.round(h / 24); return `in ${n} days` } return h < 1 ? 'in under an hour' : `in ${h} hour${h === 1 ? '' : 's'}` }
const countText = n => (n ? `${n} thing${n === 1 ? '' : 's'}` : 'nothing yet')

// Starts the free trial with this chat attached, so the same member and everything Skaiy knows carry on.
async function keepDemo(e) {
  e.preventDefault()
  if (S.keepBusy) return
  S.keepBusy = true; S.keepErr = ''; render()
  try {
    const r = await call('/api/newpage/checkout', { action: 'start', name: (S.keepName || '').trim(), email: (S.keepEmail || S.saveEmail || '').trim(), demo: session }, null)
    if (r.url) { location.href = r.url; return }
    throw new Error('We couldn’t start the payment. Please try again in a minute.')
  } catch (err) { S.keepErr = err.message }
  S.keepBusy = false; render()
}

function demoPanel(me) {
  const d = me.member.demo, notes = me.memory || []
  // Notes already on screen are quiet; one that arrives while they watch lights up once.
  S.seenNotes ||= new Set(notes.map(n => n.id))
  const fresh = new Set(notes.filter(n => !S.seenNotes.has(n.id)).map(n => n.id))
  notes.forEach(n => S.seenNotes.add(n.id))
  return h('aside', { class: 'demo-know' + (S.sheetOpen ? ' open' : ''), id: 'demo-memory', 'aria-label': 'What Skaiy knows about you' },
    h('h3', { class: 'dk-title' }, h('span', {}, 'What Skaiy knows about you'), h('em', {}, countText(notes.length))),
    h('ul', { class: 'dk-notes' },
      notes.map(n => h('li', { class: fresh.has(n.id) ? 'new' : '' }, n.note)),
      ...(notes.length ? [] : [0, 1, 2].map(() => h('li', { class: 'ph', 'aria-hidden': 'true' })))),
    !notes.length && h('p', { class: 'dk-empty' }, 'What Skaiy learns will appear here as you talk.'),
    h('div', { class: 'dk-keep' },
      !S.keepOpen
        ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { S.keepOpen = true; S.keepErr = ''; render(); document.getElementById('keep-name')?.focus() } }, 'Keep what Skaiy knows')
        : h('form', { class: 'keep-form', onsubmit: keepDemo },
          h('div', { class: 'field' }, h('label', { for: 'keep-name' }, 'Your name'), h('input', { id: 'keep-name', type: 'text', autocomplete: 'name', maxlength: '80', required: true, value: S.keepName || '', oninput: e => { S.keepName = e.target.value } })),
          h('div', { class: 'field' }, h('label', { for: 'keep-email' }, 'Your email'), h('input', { id: 'keep-email', type: 'email', autocomplete: 'email', maxlength: '200', required: true, value: S.keepEmail || '', oninput: e => { S.keepEmail = e.target.value } })),
          S.keepErr && h('p', { class: 'error', role: 'alert' }, S.keepErr),
          h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'submit', disabled: S.keepBusy }, S.keepBusy ? 'Taking you to Stripe…' : S.keepTrial ? 'Start my free 7 days' : 'Keep it'), h('button', { class: 'link-btn', type: 'button', onclick: () => { S.keepOpen = false; render() } }, 'Not now'))),
      h('p', { class: 'small muted' }, `${d.test ? `This clears itself ${clearsIn(d)}` : `Your free chat closes ${clearsIn(d)}`}. Join to keep it, and Skaiy picks up where you left off. Free for 7 days, then $25 a month, cancel in two taps. By joining you agree to our `, h('a', { href: '/terms', target: '_blank', rel: 'noopener' }, 'Terms'), ' and ', h('a', { href: '/privacy', target: '_blank', rel: 'noopener' }, 'Privacy Policy'), '.')),
    h('button', { class: 'link-btn blue dk-tools', type: 'button', onclick: () => { S.sheetOpen = false; go('tools') } }, 'Open the tools: the Compass, resume and letters'),
    h('button', { class: 'link-btn sheet-close', type: 'button', onclick: () => { S.sheetOpen = false; render() } }, 'Close'))
}

// What the chat leads into: the tool that fits what they said was in the way. Shown under the
// conversation once they have replied, so it never gets between them and Skaiy's question.
function demoToolCard(me, said) {
  const d = me.member.demo
  const card = (small, title, text, button, onclick) => h('div', { class: 'next-card' }, h('small', {}, small), h('h3', {}, title), h('p', {}, text), h('button', { class: 'btn btn-primary', type: 'button', onclick }, button))
  if (d.need === 'direction') return card('The Compass · steps 1 to 5 are free', 'Find your direction', 'It starts with what matters to you and what you’re good at. Skaiy helps beside you, and knows what you’ve said here.', 'Start my Compass', () => go('tools', 'compass'))
  if (d.focus === 'cover' && toolOn('cover')) return card('Cover letter writer', 'A letter for this job', 'From the job ad, your resume and your own examples. You read and change every word before you use it. $1 for one, or start 7 days free.', 'Write my cover letter', () => go('tools', 'cover'))
  if (d.need === 'job' && !['apply', 'interview'].includes(d.focus) && toolOn('resume')) return card('Resume writer', 'A resume for a job you want', 'No resume yet? We’ll build one with you, step by step. See it finished for free, then $1 if you want the Word file.', 'Write my resume', () => go('tools', 'resume'))
  // Part of the kit they gave their email for. Never pushed at someone recovering from a setback.
  if (d.emailed && d.need && d.need !== 'recover' && (said >= 3 || d.card)) return card('In your kit · steps 1 to 5', 'The Compass', 'What matters to you, what you need from work and what you’re good at. Skaiy helps beside you, and knows what you’ve said here.', 'Open my Compass', () => go('tools', 'compass'))
  return null
}

// What they worked out in the chat, on a card (saved by Skaiy with save_card, in their words).
const CARD_WORDS = { action: ['What you worked out', 'In the way', 'My next step'], cbt: ['Your thought card', 'The thought', 'A fairer version, in my words'] }
function demoCardView(d) {
  const c = d.card, w = c && CARD_WORDS[c.coach]
  if (!w || c.coach !== S.coach) return null
  return h('div', { class: 'work-card', role: 'status' }, h('small', {}, w[0]), h('span', {}, w[1]), h('b', {}, c.a), h('span', {}, w[2]), h('b', {}, c.b))
}

// A feeling rated 9 or 10 in Reducing the charge: the support numbers show straight under it.
const isStrong = t => /^\W*(?:it.?s |a |an |about |maybe |around )*(?:9|10|nine|ten)(?:\s*(?:\/|out of)\s*(?:10|ten))?\W*$/i.test(t || '')
const lastSaid = me => me.messages.filter(m => m.role === 'user').at(-1)?.content
function supportBox() {
  const line = (name, num) => h('a', { href: 'tel:' + num.replace(/\s/g, '') }, h('span', {}, name), h('b', {}, num))
  return h('div', { class: 'support-box', role: 'note' }, h('h3', {}, 'That’s a lot. You can talk to a person now.'),
    line('Lifeline, any time', '13 11 14'), line('Beyond Blue', '1300 22 4636'), line('In danger', '000'),
    h('p', {}, 'Outside Australia: ', h('a', { class: 'plain', href: 'https://findahelpline.com' }, 'findahelpline.com')))
}
// Whenever Skaiy asks for a number from 1 to 10, they can tap it.
const asksRating = me => { const m = me.messages.at(-1); return m?.role === 'assistant' && /\b(?:1|one) (?:to|and) (?:10|ten)\b/i.test(m.content) }

// After a few replies: their email, for a link back to the chat.
function demoEmailCard(d) {
  if (d.test || S.emailLater) return null
  if (S.emailSent) return h('div', { class: 'next-card', role: 'status' }, h('h3', {}, 'Check your email'), h('p', {}, `We’ve sent your link to ${S.saveEmail}. Look in junk if it isn’t there in a few minutes. Your chat now closes ${clearsIn(d)}.`))
  if (d.emailed) return null
  // From the quiz, the plan it promises comes too: its own email, then the daily ones.
  const plan = d.quiz && d.need && d.need !== 'other'
  return h('form', { class: 'next-card', novalidate: true, onsubmit: async e => {
    e.preventDefault()
    if (S.emailBusy) return
    const email = (S.saveEmail || '').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { S.emailErr = 'Enter your email.'; render(); document.getElementById('save-email')?.focus(); return }
    S.emailBusy = true; S.emailErr = ''; render()
    try { const r = await call('/api/newpage/demo', { action: 'save_email', token: session, email, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }, null); S.emailSent = true; if (r.until) Object.assign(d, { until: r.until, caps: r.caps }); try { window.track?.('Lead', { place: 'chat' }) } catch {}
      if (plan) call('/api/newpage/lead', { brand: document.documentElement.dataset.brand || 'dwl', answers: { need: d.need }, email, optIn: true, intent: 'plan', website: '', tz: Intl.DateTimeFormat().resolvedOptions().timeZone }, null).catch(() => {}) } catch (err) { S.emailErr = err.message }
    S.emailBusy = false; render()
  } },
    h('h3', {}, d.card ? 'Keep your card' : 'Keep what you’ve started'),
    h('p', {}, `Your free chat closes ${clearsIn(d)}. Add your email and it stays open for ${KIT_DAYS} days. We’ll send ${d.card ? 'your card and a link' : 'a link'} so you can get back to it.${plan ? ' You’ll also get your free 4-week plan, then one short email a day. Unsubscribe any time.' : ''}`),
    h('div', { class: 'field' }, h('label', { for: 'save-email' }, 'Your email'), h('input', { id: 'save-email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: '200', value: S.saveEmail || '', oninput: e => { S.saveEmail = e.target.value } })),
    S.emailErr && h('p', { class: 'error', role: 'alert' }, S.emailErr),
    h('button', { class: 'btn btn-primary', type: 'submit', disabled: S.emailBusy }, S.emailBusy ? 'Sending…' : d.card ? 'Email me my card' : 'Email me my link'),
    h('button', { class: 'link-btn', type: 'button', onclick: () => { S.emailLater = true; render() } }, 'Not now, keep going'))
}

function demoCoach(me, send) {
  const d = me.member.demo, notes = me.memory || []
  // From /try, the answer they tapped is already their first message.
  const theirs = S.coach === d.coach && !!d.need
  const said = me.messages.filter(m => m.role === 'user').length - (theirs ? 1 : 0)
  const strong = S.coach === 'charge' && isStrong(lastSaid(me)), rate = S.coach === 'charge' && asksRating(me)
  const firstTurn = said <= 0
  // Another focus starts with its own greeting and starter replies.
  const info = me.coaches.find(c => c.id === S.coach) || me.coaches[0]
  const starters = rate ? [] : theirs ? d.starters || [] : S.coach !== 'career' ? info.starters : DEMO_STARTERS
  return h('section', { class: 'screen chat demo-screen' },
    h('div', { class: 'demo-grid' },
      h('div', { class: 'demo-chat' },
        h('div', { class: 'demo-head' }, h('h2', {}, 'Skaiy'), h('span', { class: 'hand' }, 'your AI career coach'),
          (() => { const info = me.coaches.find(c => c.id === S.coach) || me.coaches[0]; return h('button', { class: 'chip focus-btn', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openSky(ctx) }, focusIcon(info.id, 22), h('span', { class: 'muted' }, 'Focus: '), h('b', {}, info.name), ' ▾') })()),
        !me.coachOn && h('p', { class: 'soft' }, 'Skaiy isn’t available right now. Please try the demo again a little later.'),
        h('div', { class: 'msgs', id: 'msgs' },
          me.messages.length ? me.messages.flatMap(m => [h('div', { class: `msg ${m.role}` }, m.role === 'assistant' ? inline(m.content) : m.content), S.coach === 'charge' && m.role === 'user' && isStrong(m.content) && supportBox()])
            : h('div', { class: 'msg assistant' }, info.open),
          S.crisis && crisisBox(),
          S.coachSending && h('div', { class: 'msg assistant typing', 'aria-label': 'Skaiy is typing' }, '···'),
          firstTurn && !S.coachSending && h('div', { class: 'starters' }, starters.map(t => h('button', { class: 'chip', type: 'button', onclick: () => send(t) }, t))),
          rate && !S.coachSending && h('div', { class: 'rate', role: 'group', 'aria-label': 'From 1 to 10' }, Array.from({ length: 10 }, (_, i) => h('button', { type: 'button', onclick: () => send(String(i + 1)) }, String(i + 1)))),
          !S.coachSending && !S.crisis && demoCardView(d),
          !S.coachSending && !S.crisis && !strong && (said >= 3 || (d.card && d.card.coach === S.coach)) && demoEmailCard(d),
          !S.coachSending && !S.crisis && !strong && (S.coach === 'career' || (d.emailed && theirs)) && said >= 1 && demoToolCard(me, said)),
        S.coachError && h('p', { class: 'error', role: 'alert' }, S.coachError),
    S.coachTopup && topupButton(me),
        h('div', { class: 'demo-dock' },
          !(d.need && (!me.memory?.length || strong)) && h('button', { class: 'demo-pill', type: 'button', 'aria-haspopup': 'dialog', onclick: () => { S.sheetOpen = true; render() } },
            h('span', {}, h('i', { class: 'dk-dot', 'aria-hidden': 'true' }), notes.length ? `Skaiy knows ${countText(notes.length)}` : 'Skaiy knows nothing yet'), h('span', { 'aria-hidden': 'true' }, '▴')),
          h('form', { class: 'composer', onsubmit: e => { e.preventDefault(); send(S.coachDraft) } },
            h('textarea', { id: 'coach-box', rows: '1', maxlength: '2000', placeholder: 'Type your answer…', 'aria-label': 'Message Skaiy', disabled: !me.coachOn, oninput: e => { S.coachDraft = e.target.value; const sendBtn = document.getElementById('coach-send'); if (sendBtn) sendBtn.disabled = S.coachSending }, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(S.coachDraft) } } }, S.coachDraft),
            h('button', { id: 'coach-send', class: 'btn btn-primary', type: 'submit', disabled: S.coachSending || !me.coachOn }, 'Send')),
          h('p', { class: 'fine' }, 'Skaiy is an AI. It’s coaching, not therapy. In crisis? Call your local emergency number, or find a helpline at ', h('a', { href: 'https://findahelpline.com' }, 'findahelpline.com'), '.'))),
      demoPanel(me)),
    S.sheetOpen && h('div', { class: 'demo-scrim', onclick: () => { S.sheetOpen = false; render() } }))
}

// ── Demo bar: shows only for demo visitors ──────────────────────────
let demoBar = null
const screenName = () => (S.lessonId ? 'lesson' : S.tab === 'tools' && S.tool ? `tools/${S.tool}` : S.tab)
function renderDemoBar() {
  const me = S.me, d = me?.member?.demo
  if (!d || S.screen !== 'app') { demoBar?.remove(); demoBar = null; document.body.classList.remove('has-demobar'); return }
  if (!demoBar) { demoBar = h('div', { class: 'demobar', role: 'region', 'aria-label': 'Demo' }); document.body.prepend(demoBar); document.body.classList.add('has-demobar') }
  const left = Math.max(0, d.caps.messages - d.messagesUsed)
  demoBar.replaceChildren(
    h('span', {}, h('b', {}, d.test ? 'Test demo' : d.need ? (S.coach === 'career' ? 'Skaiy, your AI career coach' : `Skaiy · ${me.coaches.find(c => c.id === S.coach)?.name || 'AI coach'}`) : 'Free chat'), d.need ? '' : d.test ? ` · clears ${clearsIn(d)}` : ` · closes ${clearsIn(d)}`, d.test ? ` · ${left} of ${d.caps.messages} messages left` : left <= 3 ? ` · ${left} message${left === 1 ? '' : 's'} left with Skaiy` : ''),
    h('span', { class: 'demobar-actions' },
      h('button', { class: 'demobar-btn', type: 'button', onclick: () => { S.feedbackOpen = !S.feedbackOpen; S.feedbackSent = false; render() } }, d.need ? 'Feedback' : 'Give feedback')))
  if (S.feedbackOpen) demoBar.append(feedbackForm())
}
function feedbackForm() {
  if (S.feedbackSent) return h('form', { class: 'fb-form' }, h('p', {}, 'Thanks. That’s gone to your coach.'), h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { S.feedbackOpen = false; render() } }, 'Close'))
  return h('form', { class: 'fb-form', onsubmit: async e => {
    e.preventDefault()
    const comment = (S.fbText || '').trim(); if (comment.length < 2) { S.fbErr = 'Write a few words first.'; render(); return }
    try { await call('/api/newpage/demo', { action: 'feedback', token: session, screen: screenName(), rating: S.fbRating || null, comment, email: S.fbEmail || '' }, null); S.feedbackSent = true; S.fbText = ''; S.fbErr = '' } catch (er) { S.fbErr = er.message }
    render()
  } },
    h('p', { class: 'small' }, `What do you think of this screen (${screenName()})? Anything confusing, missing or good.`),
    h('div', { class: 'fb-stars', role: 'radiogroup', 'aria-label': 'Rating' }, [1, 2, 3, 4, 5].map(n => h('button', { type: 'button', role: 'radio', 'aria-checked': String(S.fbRating === n), class: 'fb-star' + (S.fbRating >= n ? ' on' : ''), 'aria-label': `${n} out of 5`, onclick: () => { S.fbRating = n; render() } }, '★'))),
    h('textarea', { rows: '3', maxlength: '2000', 'aria-label': 'Your feedback', placeholder: 'Your thoughts…', oninput: e => { S.fbText = e.target.value } }, S.fbText || ''),
    h('input', { type: 'email', maxlength: '200', 'aria-label': 'Your email (optional)', placeholder: 'Your email (optional, if you’d like a reply)', value: S.fbEmail || '', oninput: e => { S.fbEmail = e.target.value } }),
    S.fbErr && h('p', { class: 'error', role: 'alert' }, S.fbErr),
    h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Send feedback'), h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { S.feedbackOpen = false; render() } }, 'Cancel')))
}

// ── Start ────────────────────────────────────────────────────────
async function start() {
  const url = new URL(location.href)
  const token = url.searchParams.get('t')
  if (token) {
    history.replaceState(null, '', location.pathname + location.hash)
    try {
      const d = await call('/api/newpage/auth', { action: 'verify', token }, null)
      session = d.session
      try { localStorage.setItem(KEY, session) } catch {}
    } catch (e) {
      S.screen = 'login'; S.info = e.message; render(); return
    }
  }
  if (!session) { S.screen = 'login'; render(); return }
  render()
  try {
    const paid = url.searchParams.get('paid'), sid = url.searchParams.get('sid')
    // Checked before anything else loads: paying may be what opens a Compass whose time was up.
    if (url.searchParams.get('offer')) { openOffer(); history.replaceState(null, '', location.pathname + location.hash) }
    if (paid === 'compass') { history.replaceState(null, '', location.pathname + location.hash); await claimPass(ctx, paid, sid) }
    const opened = await act('me', { home: true })
    if (!opened) return
    if (opened.member.demo) S.coach = opened.coach  // a free chat opens in the focus their answer started
    const [wanted, sub] = location.hash.slice(1).split('/')
    if (wanted === 'lesson' && sub) { S.lessonId = sub; S.tab = 'plan' }
    S.tab = S.lessonId ? 'plan' : TABS.some(([k]) => k === wanted) ? wanted : (S.me.member.demo ? 'coach' : 'today')  // a demo opens on Skaiy
    S.tool = S.tab === 'tools' && shownTools().some(([k]) => k === sub) ? sub : null
    S.screen = 'app'
    if (paid === 'resume' || paid === 'cover') { history.replaceState(null, '', location.pathname + location.hash); await claimPass(ctx, paid, sid) }
    else if (paid && paid !== 'compass') { S.info = paid === 'credits' ? 'Thanks. Your extra Skaiy messages are being added. If they don’t show within a minute, refresh this page.' : paid === 'renew' ? 'Thanks. Your renewal is being applied. If it doesn’t show within a minute, refresh this page.' : 'Thanks. Your extra hours are being added. If they don’t show within a minute, refresh this page.'; history.replaceState(null, '', location.pathname + location.hash) }
  } catch (e) {
    S.screen = 'login'; S.info = e.message
  }
  render()
  answerFirst()
}
// What they told Skaiy on the page before this one (try/steps.js): Skaiy answers it as the chat opens.
function answerFirst() {
  let said = ''
  try { said = sessionStorage.getItem('np-say') || ''; sessionStorage.removeItem('np-say') } catch { /* private browsing */ }
  if (said && S.screen === 'app' && S.tab === 'coach' && S.me?.member?.demo && S.me.messages.filter(m => m.role === 'user').length < 2) sendCoach(said)
}
start()
