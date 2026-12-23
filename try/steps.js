// What happens after the one question, for the three answers that need a second tap. Shared by the
// Skaiy page (/try) and the Do With Life quiz, so both give the same help. "I can't get myself
// started" and "Something else" have no step here: they go straight to a chat.
//   recover    support numbers first, then Reducing the charge or CBT
//   job        which part is hardest: resume or cover letter (paste an ad, see what that employer
//              wants most, then the writer), applications or interviews (a chat)
//   direction  pick three things, see three directions, then the Compass
import { createChat, openChat, post } from '/try/start.js'
import { PICKS, PICK_COUNT, directionsFor } from '/content/directions.js'

export const HAS_STEP = need => ['recover', 'job', 'direction'].includes(need)

const MAX_JOBS = 3 // the first ad, and two more if it isn't a good match
const JOB_PARTS = [
  ['resume', 'My resume', 'See what an employer wants most, then build a resume that shows it.'],
  ['apply', 'Applications', 'You’re not sending them, or you hear nothing back.'],
  ['cover', 'Cover letters', 'Get a draft for one job, from your own experience.'],
  ['interview', 'Interviews', 'Practise one question at a time and hear what worked.']
]

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)))
  return el
}

// o: root (where to draw), source, brand, sessionId, onBack, onResult(need), onChat(), onLead()
export function openStep(need, o) {
  const S = { busy: '', error: '', email: '', emailError: '', sent: false, picks: [], ad: '', part: null, found: null, session: null, shown: false, jobs: [] }
  // From a job ad, back goes to the four parts; from anywhere else, to the one question.
  const back = () => { if (S.busy) return; if (!S.part) return o.onBack(); Object.assign(S, { part: null, found: null, session: null, shown: false, sent: false, error: '', jobs: [], ad: '' }); draw(true) }
  const draw = (focus = false) => {
    const active = !focus && document.activeElement?.id
    o.root.replaceChildren(h('section', { class: 'step step-' + need }, screens[need](), h('button', { class: 's-link', type: 'button', onclick: back }, S.part ? '← Pick a different part' : '← Pick a different answer')))
    if (active) document.getElementById(active)?.focus()
    if (focus) { scrollTo({ top: 0 }); const t = o.root.querySelector('h1'); t.tabIndex = -1; t.focus({ preventScroll: true }) }
  }
  // Runs one thing at a time: the button that was pressed says it is working, the rest wait.
  const run = (key, fn) => async e => {
    e?.preventDefault?.()
    if (S.busy) return
    S.busy = key; S.error = ''; draw()
    try { await fn() } catch (err) { S.error = err.message }
    S.busy = ''; draw(S.shown === 'now'); if (S.shown === 'now') S.shown = true
  }
  const chat = async (extra = {}, where = 'coach') => { const s = S.session ||= await createChat(need, { ...o.source, ...extra }); o.onChat?.(); openChat(s, where) }
  const errorLine = () => S.error && h('p', { class: 's-error', role: 'alert' }, S.error)
  const main = (key, label, busy, onclick) => h('button', { class: 's-btn', type: 'button', disabled: !!S.busy, onclick }, S.busy === key ? busy : label)

  // The list on screen, by email. It comes with the free plan and its daily emails, said plainly.
  function emailForm(label, extra) {
    if (S.sent) return h('p', { class: 's-sent', role: 'status' }, h('b', {}, 'On its way to ' + S.email.trim()), ' Look in junk if it isn’t there in a few minutes.')
    return h('form', { class: 's-email', novalidate: true, onsubmit: async e => {
      e.preventDefault()
      if (S.busy) return
      S.email = document.getElementById('s-email').value
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(S.email.trim())) { S.emailError = 'Add your email first.'; draw(); document.getElementById('s-email').focus(); return }
      const website = document.getElementById('s-website').value
      S.busy = 'email'; S.emailError = ''; draw()
      try {
        await post('/api/newpage/lead', { brand: o.brand, answers: { need }, ...extra(), email: S.email.trim(), optIn: true, intent: 'plan', sessionId: o.sessionId, source: o.source, tz: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return '' } })(), website })
        S.sent = true; o.onLead?.()
      } catch (err) { S.emailError = err.message }
      S.busy = ''; draw()
    } },
      h('label', { for: 's-email' }, 'Keep a copy'),
      h('input', { id: 's-email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: '200', placeholder: 'Your email', value: S.email, oninput: e => { S.email = e.target.value } }),
      h('div', { class: 's-hp', 'aria-hidden': 'true' }, h('input', { id: 's-website', type: 'text', tabindex: '-1', autocomplete: 'off' })),
      S.emailError && h('p', { class: 's-error', role: 'alert' }, S.emailError),
      h('button', { class: 's-btn s-dark', type: 'submit', disabled: !!S.busy }, S.busy === 'email' ? 'Sending…' : label),
      h('p', { class: 's-small' }, 'With a free 4-week plan, then one short email a day. Unsubscribe any time.'))
  }

  // Not a good match? They can look at up to two more jobs, and go back to any they liked better.
  const nameOf = j => (j.found.title === 'this job' ? 'the first ad' : j.found.title)
  const goBack = () => S.jobs.filter(j => j.found !== S.found).map(j => h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: () => { S.found = j.found; S.ad = j.ad; S.sent = false; S.error = ''; draw(true) } }, `Go back to ${nameOf(j)}`))
  const anotherJob = () => h('div', { class: 's-other' },
    h('b', {}, S.jobs.length < MAX_JOBS ? 'Not a good match for you?' : 'None of these feel right?'),
    S.jobs.length < MAX_JOBS
      ? [h('span', {}, 'Better to find out now. Try a different job.'), h('button', { class: 's-btn s-dark', type: 'button', disabled: !!S.busy, onclick: () => { S.found = null; S.ad = ''; S.error = ''; draw(true) } }, `Try another job (${MAX_JOBS - S.jobs.length} left)`)]
      : [h('span', {}, 'That tells you something. The Compass helps you work out what would fit.'), h('button', { class: 's-btn s-dark', type: 'button', disabled: !!S.busy, onclick: run('fit', () => chat({ focus: S.part }, 'tools/compass')) }, S.busy === 'fit' ? 'Opening…' : 'Find what fits me')],
    goBack())

  const phone = (name, num) => h('a', { class: 's-line', href: 'tel:' + num.replace(/\s/g, '') }, h('span', {}, name), h('b', {}, num))
  const screens = {
    recover: () => [
      h('h1', {}, 'That’s a lot to carry. No rush here.'),
      h('div', { class: 's-support' }, h('h2', {}, 'Want to talk to a person now?'),
        phone('Lifeline, any time', '13 11 14'), phone('Beyond Blue', '1300 22 4636'), phone('In danger', '000'),
        h('p', { class: 's-small' }, 'Outside Australia: ', h('a', { href: 'https://findahelpline.com' }, 'findahelpline.com'))),
      h('p', { class: 's-ask' }, 'Or start gently with Skaiy, an AI coach. What’s closer?'),
      errorLine(),
      [['charge', 'Something feels heavy', 'Reducing the charge: rate the feeling, make some room for it, rate it again.'],
        ['cbt', 'My mind goes to the worst', 'CBT: look at the thought one step at a time, and find a fairer one.']].map(([focus, title, text]) =>
        h('button', { class: 's-choice', type: 'button', disabled: !!S.busy, 'data-focus': focus, onclick: run(focus, () => { S.session = null; return chat({ focus }) }) }, h('b', {}, S.busy === focus ? 'Opening…' : title), h('span', {}, text))),
      h('p', { class: 's-small' }, 'This is coaching, not therapy. Your GP can help you find a counsellor or psychologist.')
    ],
    job: () => !S.part ? [
      h('h1', {}, 'Which part is hardest right now?'),
      errorLine(),
      JOB_PARTS.map(([part, title, text]) => h('button', { class: 's-choice', type: 'button', disabled: !!S.busy, 'data-part': part,
        onclick: () => { if (S.busy) return; if (['resume', 'cover'].includes(part)) { S.part = part; S.error = ''; draw(true) } else run(part, () => { S.session = null; return chat({ focus: part }) })() } },
      h('b', {}, S.busy === part ? 'Opening…' : title), h('span', {}, text))),
      h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: run('talk', () => { S.session = null; return chat() }) }, S.busy === 'talk' ? 'Opening…' : 'Not sure? Talk to Skaiy about it')
    ] : S.found ? [
      h('span', { class: 's-tag' }, S.found.title === 'this job' ? 'From the ad you pasted' : S.found.title),
      h('h1', {}, 'What this employer wants most'),
      h('ol', { class: 's-list' }, S.found.wants.map(w => h('li', {}, h('b', {}, w.want), w.why && h('span', {}, w.why)))),
      h('p', {}, S.part === 'cover' ? 'Your letter should back up all three with something you’ve really done.' : 'Your resume should show all three in the top half of page one.'),
      errorLine(),
      main('go', S.part === 'cover' ? 'Write my cover letter for this job' : 'Build my resume for this job', 'Opening…', run('go', () => {
        try { sessionStorage.setItem('np-ad-seen', S.ad.trim()); sessionStorage.setItem(S.part === 'cover' ? 'np-cover-handoff' : 'np-resume-ad', JSON.stringify({ job: S.ad, role: S.found.role, company: S.found.company })) } catch { /* they can paste it again */ }
        return chat({ focus: S.part }, 'tools/' + S.part)
      })),
      h('p', { class: 's-small' }, S.part === 'cover' ? '$1 for one finished letter, or start 7 days free. You pay after you add your resume.' : 'Free to make and see. $1 if you want the Word file. No resume yet? We’ll build one with you.'),
      anotherJob(),
      h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: run('talk', () => chat({ focus: S.part })) }, S.busy === 'talk' ? 'Opening…' : 'Or talk it through with Skaiy, free'),
      emailForm('Email me this list', () => ({ made: S.found.made }))
    ] : [
      h('h1', {}, S.jobs.length ? 'Paste a different job ad' : S.part === 'cover' ? 'Paste the job ad for your letter' : 'Paste a job ad you’d really want'),
      h('p', {}, 'We’ll show you the three things that employer wants most.'),
      h('label', { class: 's-hide', for: 's-ad' }, 'The job ad'),
      h('textarea', { id: 's-ad', rows: '7', maxlength: '12000', placeholder: 'Copy the whole ad and paste it here', disabled: S.busy === 'ad', oninput: e => { S.ad = e.target.value } }, S.ad),
      errorLine(),
      main('ad', 'Show me what they want', 'Reading the ad…', run('ad', async () => {
        if (S.ad.trim().length < 120) throw new Error(/^(https?:|www\.)/i.test(S.ad.trim()) ? 'We can’t open links. Paste the words of the ad instead.' : 'Paste the whole ad, so there’s enough to go on.')
        S.session ||= await createChat(need, { ...o.source, focus: S.part })
        S.found = await post('/api/newpage/demo', { action: 'job_ad', token: S.session, ad: S.ad.trim(), instead: S.jobs.length > 0 })
        S.jobs.push({ ad: S.ad, found: S.found }); S.sent = false
        S.shown = 'now'; o.onResult?.(need)
      })),
      S.jobs.length > 0 && goBack(),
      h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: run('talk', () => chat({ focus: S.part })) }, S.busy === 'talk' ? 'Opening…' : S.part === 'cover' ? 'No ad handy? Talk to Skaiy about your letter' : 'No ad handy? Talk to Skaiy about your resume')
    ],
    direction: () => S.shown ? [
      h('span', { class: 's-tag' }, 'You’d hate to lose: ' + S.picks.map(v => PICKS.find(p => p.v === v).l.toLowerCase()).join(', ')),
      h('h1', {}, 'Three directions worth a look'),
      h('div', { class: 's-cards' }, directionsFor(S.picks).map(d => h('div', { class: 's-card' }, h('b', {}, d.title), h('span', {}, d.text), h('small', {}, 'Fits: ' + d.fits.join(', ').toLowerCase())))),
      h('p', {}, 'These are ideas to test, not answers.'),
      errorLine(),
      main('go', 'Narrow it down in the Compass', 'Opening…', run('go', () => chat({ picks: S.picks }, 'tools/compass'))),
      h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: run('talk', () => chat({ picks: S.picks })) }, S.busy === 'talk' ? 'Opening…' : 'Or talk it through with Skaiy'),
      emailForm('Email me my directions', () => ({ picks: S.picks }))
    ] : [
      h('h1', {}, 'What would you hate to lose about work?'),
      h('p', {}, 'Pick three. They can come from any job you’ve had, or one you’d like.'),
      h('div', { class: 's-picks', role: 'group', 'aria-label': 'Pick three' }, PICKS.map(p => {
        const on = S.picks.includes(p.v)
        return h('button', { class: 's-pick', type: 'button', id: 'pick-' + p.v, 'aria-pressed': String(on), disabled: !on && S.picks.length >= PICK_COUNT, onclick: () => { S.picks = on ? S.picks.filter(x => x !== p.v) : [...S.picks, p.v]; draw() } }, p.l)
      })),
      h('button', { class: 's-btn', type: 'button', disabled: S.picks.length !== PICK_COUNT, onclick: () => { S.shown = true; o.onResult?.(need); draw(true) } }, S.picks.length === PICK_COUNT ? 'Show me three directions' : `Pick ${PICK_COUNT - S.picks.length} more`)
    ]
  }
  draw(true)
}
