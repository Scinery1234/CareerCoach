// Build a resume from nothing: for people who don't have one. One question per screen, mostly
// tapping. For each thing they've done we suggest what people in that role usually do and they
// tick what is true for them (resume_tasks in api/newpage/app.js). Their answers become the notes
// the resume writer works from; it never sees a suggestion they didn't tick.
import { h } from './ui.js'

const KINDS = [
  ['paid', 'A paid job'], ['casual', 'Casual, gig or cash work'], ['volunteer', 'Volunteering'],
  ['family', 'Caring for family'], ['business', 'My own business or side work'], ['project', 'A school, club or community project']
]
const ASK = { // heading, what they were, where, an example of each
  paid: ['Tell us about this job', 'Your job title', 'Where', 'e.g. Shop assistant', 'e.g. Woolworths, Geelong'],
  casual: ['Tell us about this work', 'What the work was', 'Who for', 'e.g. Food delivery driver', 'e.g. Uber Eats, or “private clients”'],
  volunteer: ['Tell us about the volunteering', 'What you did there', 'Where', 'e.g. Kitchen helper', 'e.g. St Vincent de Paul, Ballarat'],
  family: ['Tell us about the caring', 'What to call it', 'Where (optional)', 'Family carer', 'e.g. Home, Geelong'],
  business: ['Tell us about your own work', 'What you do or did', 'Business name (optional)', 'e.g. Lawn mowing', 'e.g. Sam’s Lawns'],
  project: ['Tell us about the project', 'Your part in it', 'Where', 'e.g. Event organiser', 'e.g. Northcote High School fete']
}
const LEVELS = ['Year 10', 'Year 12', 'Certificate II or III', 'Certificate IV or diploma', 'Degree', 'Short course', 'School or study overseas']
const TICKETS = ['Driver licence', 'Own car', 'Working with Children Check', 'Police check', 'First Aid', 'CPR', 'RSA', 'White Card', 'Forklift licence', 'Food safety', 'NDIS worker screening']
const SKILLS = ['Email', 'Microsoft Word', 'Excel', 'Google Docs and Sheets', 'Point of sale or EFTPOS', 'Booking or rostering apps', 'Social media', 'Canva', 'Xero or MYOB', 'Typing and data entry']
const STAGES = [['The job', ['target']], ['What you’ve done', ['kinds', 'role', 'tasks', 'facts', 'more']], ['Study', ['study']], ['Skills', ['tickets', 'skills']], ['You', ['you', 'check']]]

export const newBuild = target => ({ at: 'target', i: 0, target: target || '', roles: [], picks: [], study: [], tickets: [], ticketsMore: '', skills: [], langs: '', extra: '', you: { name: '', place: '', phone: '', email: '' } })
const role = kind => ({ kind, title: kind === 'family' ? 'Family carer' : '', place: '', from: '', to: '', ideas: null, did: [], own: '', qs: [], as: [] })
const said = s => String(s || '').trim()
const years = r => (!r.from ? '' : r.from === r.to ? r.from : `${r.from} to ${r.to || 'Present'}`)

// Everything they told us, as notes for the writer.
export function buildText(B) {
  const y = B.you, out = ['RESUME NOTES. The candidate has no existing resume. They answered these questions one at a time, and everything below was typed or ticked by them.', '',
    `Name: ${y.name}`, !!y.place && `Location: ${y.place}`, !!y.phone && `Phone: ${y.phone}`, !!y.email && `Email: ${y.email}`]
  for (const r of B.roles.filter(x => said(x.title))) {
    out.push('', KINDS.find(k => k[0] === r.kind)[1].toUpperCase().replace('MY OWN', 'OWN'), `What: ${r.title}`, !!said(r.place) && `Where: ${r.place}`, !!years(r) && `When: ${years(r)}`)
    if (r.did.length || said(r.own)) out.push('What they did:', ...r.did.map(d => `- ${d}`), ...said(r.own).split(/\n+/).filter(Boolean).map(d => `- ${d}`))
    r.qs.forEach((q, i) => { if (said(r.as[i])) out.push(`${q} ${said(r.as[i])}`) })
  }
  if (!B.roles.some(r => said(r.title) && ['paid', 'casual', 'business'].includes(r.kind))) out.push('', 'The candidate has confirmed they have no paid work to list. Do not ask for employment history. Lead with what they have done, their study and their skills.')
  out.push('', 'STUDY')
  const st = B.study.filter(s => said(s.level) || said(s.what))
  out.push(...(st.length ? st.map(s => `- ${[s.level, s.what, s.where, s.now ? 'studying now' : s.year && `finished ${s.year}`].filter(x => said(x)).join(', ')}`) : ['The candidate has confirmed they have no study to list. Do not ask for it.']))
  const tick = [...B.tickets, said(B.ticketsMore)].filter(Boolean)
  if (tick.length) out.push('', `LICENCES, CHECKS AND TICKETS THEY HOLD: ${tick.join(', ')}`)
  if (B.skills.length) out.push('', `COMPUTER AND TOOL SKILLS: ${B.skills.join(', ')}`)
  if (said(B.langs)) out.push('', `LANGUAGES THEY SPEAK: ${said(B.langs)}`)
  if (said(B.extra)) out.push('', `ANYTHING ELSE: ${said(B.extra)}`)
  return out.filter(x => typeof x === 'string').join('\n').replace(/\n{3,}/g, '\n\n')
}

// o: B (the answers so far, kept by the caller), hasAd, job(), setJob(v), busy, err, save(), finish(), leave()
const U = { err: '', busy: '' }
export function builder(ctx, o) {
  const B = o.B, r = B.roles[B.i], top = () => requestAnimationFrame(() => { document.getElementById('bd')?.scrollIntoView({ block: 'start' }); document.querySelector('#bd h3')?.focus({ preventScroll: true }) })
  const to = (at, i = B.i) => { B.at = at; B.i = i; U.err = ''; o.save(); ctx.render(); top() }
  const need = (ok, msg, go) => { if (ok) return go(); U.err = msg; ctx.render() }

  const text = (id, label, get, set, ph = '', a = {}) => h('div', { class: 'field' }, h('label', { for: 'bd-' + id }, label), h('input', { id: 'bd-' + id, type: 'text', maxlength: '160', placeholder: ph, value: get() || '', oninput: e => set(e.target.value), ...a }))
  const area = (id, label, get, set, ph = '', max = '1500') => h('div', { class: 'field' }, h('label', { for: 'bd-' + id }, label), h('textarea', { id: 'bd-' + id, rows: '3', maxlength: max, placeholder: ph, oninput: e => set(e.target.value) }, get() || ''))
  const ticks = (list, on) => h('div', { class: 'bd-ticks' }, list.map((t, n) => h('button', { class: 'bd-tick' + (on.includes(t) ? ' on' : ''), type: 'button', id: 'bd-t' + n, 'aria-pressed': on.includes(t) ? 'true' : 'false', onclick: () => { on.includes(t) ? on.splice(on.indexOf(t), 1) : on.push(t); U.err = ''; ctx.render() } }, t)))
  const year = (id, label, get, set, first) => { const y = new Date().getFullYear(); return h('div', { class: 'field' }, h('label', { for: 'bd-' + id }, label), h('select', { id: 'bd-' + id, onchange: e => set(e.target.value) }, h('option', { value: '' }, first), Array.from({ length: 60 }, (_, n) => String(y - n)).map(v => h('option', { value: v, ...(v === get() ? { selected: '' } : {}) }, v)))) }
  const errLine = () => (U.err || o.err) && h('p', { class: 'error', role: 'alert' }, U.err || o.err)
  const next = (label, fn, id) => [errLine(), h('button', { class: 'btn btn-primary bd-next', type: 'submit', id, disabled: !!(U.busy || o.busy), onclick: e => { e.preventDefault(); fn() } }, U.busy || o.busy || label)]
  const skip = (label, fn) => h('button', { class: 'link-btn blue', type: 'button', disabled: !!(U.busy || o.busy), onclick: fn }, label)
  const q = (title, hint) => [h('h3', { tabindex: '-1' }, title), hint && h('p', { class: 'muted' }, hint)]
  const mic = 'Typing a pain? Tap the microphone on your phone’s keyboard and just say it.'

  // What people in this role usually do. If that fails they write their own.
  async function suggest() {
    if (r.ideas && r.ideasFor === r.title) return to('tasks')
    U.busy = 'Thinking about that role…'; U.err = ''; ctx.render()
    try {
      const d = await ctx.call('/api/newpage/app', { action: 'resume_tasks', kind: r.kind, title: r.title, place: r.place, target: B.target })
      Object.assign(r, { ideas: d.tasks, qs: d.questions, as: [], did: [] })
    } catch { Object.assign(r, { ideas: [], qs: [], as: [] }) }
    r.ideasFor = r.title; U.busy = ''; to('tasks')
  }
  const afterRole = () => (B.i + 1 < B.roles.length ? to('role', B.i + 1) : to('more'))
  const add = kinds => { const at = B.roles.length; B.roles.push(...kinds.map(role)); to('role', at) }
  const drop = i => { B.roles.splice(i, 1); B.i = Math.max(0, Math.min(B.i, B.roles.length - 1)); o.save(); ctx.render() }
  const roleLine = (x, i) => h('li', {}, h('button', { class: 'link-btn blue', type: 'button', onclick: () => to('role', i) }, [x.title || 'Not named yet', x.place].filter(said).join(', ')), h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${x.title || 'this'}`, onclick: () => drop(i) }, '×'))

  const SCREENS = {
    target: () => [q('What job do you want this resume for?', o.hasAd ? 'This came from the ad you pasted. Change it if it’s not right.' : 'A rough idea is fine, like “something in a warehouse”.'),
      text('target', 'The job', () => B.target, v => { B.target = v }, 'e.g. Aged care worker'),
      area('ad', o.hasAd ? 'The job ad' : 'Got a job ad? Paste it here (optional)', o.job, o.setJob, 'It helps us show what that employer wants', '20000'),
      next('Next', () => to(B.roles.length ? 'more' : 'kinds')), !said(B.target) && skip('I’m not sure yet', () => to(B.roles.length ? 'more' : 'kinds'))],
    kinds: () => [q('What have you done so far?', 'Tap everything that fits. It all counts, paid or not.'),
      h('div', { class: 'bd-ticks bd-wide' }, KINDS.map(([k, l]) => h('button', { class: 'bd-tick' + (B.picks.includes(k) ? ' on' : ''), type: 'button', id: 'bd-k-' + k, 'aria-pressed': B.picks.includes(k) ? 'true' : 'false', onclick: () => { B.picks.includes(k) ? B.picks.splice(B.picks.indexOf(k), 1) : B.picks.push(k); U.err = ''; ctx.render() } }, l))),
      next('Next', () => need(B.picks.length, 'Tap at least one, or choose “None of these yet”.', () => { const k = KINDS.map(x => x[0]).filter(x => B.picks.includes(x)); B.picks = []; add(k) })),
      skip('None of these yet', () => { B.picks = []; to('study') })],
    role: () => { const a = ASK[r.kind]; return [q(a[0], B.roles.length > 1 && `${B.i + 1} of ${B.roles.length}`),
      text('title', a[1], () => r.title, v => { r.title = v }, a[3]), text('place', a[2], () => r.place, v => { r.place = v }, a[4]),
      h('div', { class: 'bd-two' }, year('from', 'Started', () => r.from, v => { r.from = v }, 'Year'), year('to', 'Finished', () => r.to, v => { r.to = v }, 'Not yet')),
      next('Next', () => need(said(r.title), 'Add a few words for what it was.', () => need(!r.from || !r.to || r.to >= r.from, 'The finish year is before the start year.', suggest))),
      skip('Leave this one out', () => { B.roles.splice(B.i, 1); B.i < B.roles.length ? to('role') : to(B.roles.length ? 'more' : 'study', Math.max(0, B.i - 1)) })] },
    tasks: () => { const some = r.ideas?.length > 0; return [q(some ? 'Which of these did you do?' : `What did you do as ${/^[aeiou]/i.test(r.title) ? 'an' : 'a'} ${r.title.toLowerCase()}?`, some ? `${r.title}. Only tick what’s true for you.` : 'Two or three things is plenty.'),
      some && ticks(r.ideas, r.did),
      area('own', some ? 'Anything we missed? (optional)' : 'What you did', () => r.own, v => { r.own = v }, 'In your own words'), h('p', { class: 'small muted' }, mic),
      next('Next', () => need(r.did.length || said(r.own), 'Tick at least one, or write one in your own words.', () => (r.qs.length ? to('facts') : afterRole())))] },
    facts: () => [q('A little more, if you remember', 'Rough numbers are fine. Skip anything you’re not sure of.'),
      r.qs.map((x, n) => area('fact' + n, x, () => r.as[n], v => { r.as[n] = v }, n ? '' : 'A few words is enough')), h('p', { class: 'small muted' }, mic), next('Next', afterRole)],
    more: () => [q('Anything else you’ve done?', 'An old job, helping out, a side project. Employers like to see it.'),
      h('ul', { class: 'bd-list' }, B.roles.map(roleLine)),
      h('div', { class: 'bd-ticks bd-wide' }, KINDS.map(([k, l]) => h('button', { class: 'bd-tick bd-add', type: 'button', onclick: () => add([k]) }, '+ ' + l))),
      next('No, that’s everything', () => to('study'))],
    study: () => [q('What have you studied?', 'School counts. So does anything you didn’t finish or are doing now.'),
      B.study.map((s, n) => h('div', { class: 'bd-item' }, h('div', { class: 'bd-head' }, h('b', {}, s.level), h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${s.level}`, onclick: () => { B.study.splice(n, 1); ctx.render() } }, '×')),
        text('what' + n, 'What (optional)', () => s.what, v => { s.what = v }, 'e.g. Individual Support'), text('where' + n, 'Where', () => s.where, v => { s.where = v }, 'e.g. TAFE, or your school'),
        year('year' + n, 'Finished', () => s.year, v => { s.year = v; s.now = !v }, 'Still studying'))),
      B.study.length > 0 && h('p', { class: 'small muted' }, 'Add another?'),
      h('div', { class: 'bd-ticks' }, LEVELS.map(l => h('button', { class: 'bd-tick bd-add', type: 'button', onclick: () => { B.study.push({ level: l, what: '', where: '', year: '', now: true }); ctx.render() } }, '+ ' + l))),
      next('Next', () => to('tickets')), !B.study.length && skip('Nothing to add', () => to('tickets'))],
    tickets: () => [q('Do you have any of these?', 'Tap the ones you hold now. For some jobs these get you the interview.'), ticks(TICKETS, B.tickets), text('tmore', 'Any others? (optional)', () => B.ticketsMore, v => { B.ticketsMore = v }, 'e.g. Security licence'), next('Next', () => to('skills'))],
    skills: () => [q('What can you use?', 'Tap what you could use at work tomorrow.'), ticks(SKILLS, B.skills), text('langs', 'Languages you speak (optional)', () => B.langs, v => { B.langs = v }, 'e.g. English, Vietnamese'), area('extra', 'Anything else an employer should know? (optional)', () => B.extra, v => { B.extra = v }, 'e.g. I can start now, and work nights and weekends'), next('Next', () => to('you'))],
    you: () => [q('How can employers reach you?', 'This goes at the top of your resume.'), text('name', 'Your name', () => B.you.name, v => { B.you.name = v }, '', { autocomplete: 'name' }), text('phone', 'Mobile', () => B.you.phone, v => { B.you.phone = v }, '', { type: 'tel', autocomplete: 'tel' }), text('email', 'Email', () => B.you.email, v => { B.you.email = v }, '', { type: 'email', autocomplete: 'email' }), text('live', 'Suburb and state', () => B.you.place, v => { B.you.place = v }, 'e.g. Geelong, VIC'),
      next('Next', () => need(said(B.you.name), 'Add your name.', () => need(said(B.you.phone) || said(B.you.email), 'Add a mobile or an email, so they can reach you.', () => to('check'))))],
    check: () => { const line = (at, label, value) => h('li', {}, h('span', {}, h('b', {}, label), h('span', {}, value || 'Nothing added')), h('button', { class: 'link-btn blue', type: 'button', 'aria-label': `Change ${label}`, disabled: !!o.busy, onclick: () => to(at) }, 'Change'))
      return [q('That’s everything we need', 'We’ll write it up properly, using only what you told us. You’ll see the finished resume next.'),
        h('ul', { class: 'bd-check' }, line('target', 'The job', B.target || 'Not sure yet'), line(B.roles.length ? 'more' : 'kinds', 'What you’ve done', B.roles.map(x => x.title).filter(said).join(', ')), line('study', 'Study', B.study.map(s => s.what || s.level).join(', ')), line('tickets', 'Licences and checks', [...B.tickets, said(B.ticketsMore)].filter(Boolean).join(', ')), line('skills', 'Skills', [...B.skills, said(B.langs)].filter(Boolean).join(', ')), line('you', 'You', [B.you.name, B.you.phone || B.you.email].join(', '))),
        next('Make my resume', o.finish, 'bd-finish')] }
  }
  // One step back, from any screen.
  const back = { kinds: () => to('target'), role: () => (B.i > 0 ? to('role', B.i - 1) : to(B.roles.length > 1 ? 'more' : 'target')), tasks: () => to('role'), facts: () => to('tasks'), more: () => (B.roles.length ? to('role', B.roles.length - 1) : to('kinds')), study: () => to(B.roles.length ? 'more' : 'kinds'), tickets: () => to('study'), skills: () => to('tickets'), you: () => to('skills'), check: () => to('you') }[B.at]
  const at = STAGES.findIndex(s => s[1].includes(B.at))
  return h('form', { class: 'card bd', id: 'bd', novalidate: true, onsubmit: e => e.preventDefault() },
    h('div', { class: 'bd-top' }, h('button', { class: 'link-btn', type: 'button', disabled: !!(U.busy || o.busy), onclick: back || o.leave }, '← Back'), h('span', { class: 'small muted' }, `Step ${at + 1} of ${STAGES.length}: ${STAGES[at][0]}`)),
    h('div', { class: 'bd-bar', 'aria-hidden': 'true' }, STAGES.map((_, n) => h('i', { class: n <= at && 'on' }))),
    SCREENS[B.at]())
}
