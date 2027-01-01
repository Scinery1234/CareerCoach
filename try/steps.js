// What happens after the one question, on the AI Career Coach page (/try) and the Do With Life quiz.
// Every answer goes the same way: one small step, then their email, then the free kit
// (content/kits.js): what they just asked for, the Compass, a week with Skaiy, a plan and a guide.
//   start, other, applications, interviews   answer Skaiy's first question, and Skaiy replies in the chat
//   resume, cover letters   paste an ad, see what that employer wants most, then the writer
//   direction               start step 1 of the Compass here, then carry on inside it. We never suggest
//                           a direction ourselves: the Compass is where that comes from.
//   recover                 support numbers first, no email needed; then a gentle chat
import { createChat, openChat, buyCompass, post } from '/try/start.js'
import { QUICK_VALUES, VALUE_COUNT } from '/content/values.js'
import { kitOf, sayOf, firstOf } from '/content/kits.js'
import { detectCrisis } from '/content/crisis.js'
import { WHOLE } from '/content/compass.js'

const MAX_JOBS = 3 // the first ad, and two more if it isn't a good match
const JOB_PARTS = [
  ['resume', 'My resume', 'See what an employer wants most, then build a resume that shows it.'],
  ['apply', 'Applications', 'You’re not sending them, or you hear nothing back.'],
  ['cover', 'Cover letters', 'Get a draft for one job, from your own experience.'],
  ['interview', 'Interviews', 'Practise one question at a time and hear what worked.']
]
const FOCUS_ROW = {
  charge: ['Reducing the charge, with Skaiy', 'Make some room for a heavy feeling'],
  cbt: ['A fairer thought, with Skaiy', 'Look at the thought one step at a time']
}
const EMAIL_KEY = 'np-kit-email' // so a second answer in the same visit doesn't ask them to type it again
const keep = (k, v) => { try { sessionStorage.setItem(k, v) } catch { /* private browsing */ } }
const kept = k => { try { return sessionStorage.getItem(k) || '' } catch { return '' } }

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

// o: root (where to draw), part (the job tool they tapped, if any), source, brand, sessionId,
//    onBack(), onEmail(need) when the email screen first shows, onChat(), onLead(need)
//    giveFirst: show one thing to try above the email box, in place of the list of what's in the kit
//    sellWhole: after the email, offer the whole Compass for one small payment. onWhole('view' or 'pay')
export function openStep(need, o) {
  const S = { stage: 'ask', focus: o.part || null, busy: '', error: '', email: kept(EMAIL_KEY), emailError: '', emailSeen: false, mailed: true, values: [], ad: '', found: null, noAd: false, session: null, jobs: [], said: '', draft: '' }
  const part = () => (need === 'job' ? S.focus : null)
  const kit = () => kitOf(need, S.focus)
  const pastes = () => ['resume', 'cover'].includes(part())

  // Back undoes one step: from the email to what they just did, then to the parts, then the question.
  const goBack = () => {
    if (S.busy) return
    S.error = S.emailError = ''
    if (S.stage === 'crisis' || (S.stage === 'email' && !pastes())) { Object.assign(S, { stage: 'ask', draft: sayOf(need, S.focus)?.starters?.includes(S.said) ? '' : S.said, said: '', session: null }); if (need === 'recover') S.focus = null; return draw(true) }
    if (S.stage === 'email') { S.jobs.pop(); Object.assign(S, { stage: 'ask', found: null, noAd: false }); return draw(true) }
    if (need === 'job' && S.focus && !o.part) { Object.assign(S, { stage: 'ask', focus: null, found: null, session: null, jobs: [], ad: '', draft: '' }); return draw(true) }
    o.onBack()
  }
  const backLabel = () => (S.stage === 'crisis' ? '← Go back' : S.stage === 'email' ? '← Change what I put' : need === 'job' && S.focus && !o.part ? '← Pick a different part' : '← Pick a different answer')

  const draw = (focus = false) => {
    const active = !focus && document.activeElement?.id
    const screen = S.stage === 'email' ? emailScreen() : S.stage === 'crisis' ? crisisScreen() : S.stage === 'kit' ? resultScreen() : S.stage === 'whole' ? wholeScreen() : askScreen()
    o.root.replaceChildren(h('section', { class: `step step-${need} at-${S.stage}` }, screen, S.stage !== 'whole' && h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: goBack }, backLabel())))
    if (active) document.getElementById(active)?.focus()
    if (focus) { scrollTo({ top: 0 }); const t = o.root.querySelector('h1'); t.tabIndex = -1; t.focus({ preventScroll: true }) }
  }
  const go = stage => { S.stage = stage; S.error = ''; if (stage === 'email' && !S.emailSeen) { S.emailSeen = true; o.onEmail?.(need) } draw(true) }
  // Runs one thing at a time: the button that was pressed says it is working, the rest wait.
  const run = (key, fn) => async e => {
    e?.preventDefault?.()
    if (S.busy) return
    S.busy = key; S.error = ''; draw()
    let next
    try { next = await fn() } catch (err) { S.error = err.message }
    S.busy = ''
    if (next) go(next); else draw()
  }
  const extras = () => ({ ...(S.focus ? { focus: S.focus } : {}), ...(need === 'direction' ? { values: S.values } : {}) })
  const chatSession = async () => (S.session ||= await createChat(need, { ...o.source, ...extras() }))
  const enter = where => { try { openChat(S.session, where); o.onChat?.() } catch (e) { S.busy = ''; S.error = S.emailError = e.message; draw() } }
  const errorLine = () => S.error && h('p', { class: 's-error', role: 'alert' }, S.error)
  const main = (key, label, busy, onclick) => h('button', { class: 's-btn', type: 'button', disabled: !!S.busy, onclick }, S.busy === key ? busy : label)
  const phone = (name, num) => h('a', { class: 's-line', href: 'tel:' + num.replace(/\s/g, '') }, h('span', {}, name), h('b', {}, num))
  const support = title => h('div', { class: 's-support' }, h('h2', {}, title),
    phone('Lifeline, any time', '13 11 14'), phone('Beyond Blue', '1300 22 4636'), phone('In danger', '000'),
    h('p', { class: 's-small' }, 'Outside Australia: ', h('a', { href: 'https://findahelpline.com' }, 'findahelpline.com')))

  // ── Their email, for the kit ──
  // The first row is always what they just asked for, in their own words where we can.
  const short = t => (t.length > 36 ? t.slice(0, 34).trimEnd() + '…' : t)
  function firstRow() {
    if (S.found) return [`What ${S.found.company || 'this employer'} wants most`, `First: ${S.found.wants[0].want.toLowerCase()}`]
    if (need === 'direction') return null // the Compass is the first thing in this kit
    if (need === 'recover') return FOCUS_ROW[S.focus]
    if (S.noAd) return part() === 'cover' ? ['Help with your letter, from Skaiy', 'You don’t need a job ad to start'] : null
    return ['Skaiy’s answer to what you said', `“${short(S.said)}”`]
  }
  const row = ([title, text], first) => h('li', first ? { class: 'mine' } : {}, h('b', {}, title), h('span', {}, text))
  const kitRows = () => { const K = kit(); return h('ul', { class: 's-kit' }, firstRow() && row(firstRow(), true), K.tools.map((t, i) => row([t.title, t.text], !i && !firstRow())), row([K.guide.short, K.guide.text]), row([K.plan.title, K.plan.text])) }
  const NEWS = 'We’ll also tell you about our program now and then. Unsubscribe any time.' // what they agree to, so it stays by the button
  const SMALL = need === 'direction' ? (o.sellWhole ? `Steps 1 to 5 are free for 7 days, no card. All ten are $${WHOLE.price}. ${NEWS}` : 'Free for 7 days, no card. Steps 6 to 10 come with membership. We email you a copy. Unsubscribe any time.') : 'Free for 7 days, no card. It opens now, and we email you a copy. Unsubscribe any time.'
  function emailForm(label, button, more, small = SMALL) {
    return h('form', { class: 's-email', novalidate: true, onsubmit: sendKit },
      h('label', { for: 's-email' }, label), more,
      h('input', { id: 's-email', type: 'email', autocomplete: 'email', inputmode: 'email', maxlength: '200', placeholder: 'Your email', value: S.email, 'aria-invalid': S.emailError ? 'true' : null, oninput: e => { S.email = e.target.value } }),
      h('div', { class: 's-hp', 'aria-hidden': 'true' }, h('input', { id: 's-website', type: 'text', tabindex: '-1', autocomplete: 'off' })),
      S.emailError && h('p', { class: 's-error', role: 'alert' }, S.emailError),
      h('button', { class: 's-btn', type: 'submit', disabled: !!S.busy }, S.busy === 'email' ? 'Opening…' : button),
      h('p', { class: 's-small' }, small))
  }
  // Something useful first, then one reason to give an email. Everything else in the kit is a tap away.
  function giveScreen(first) {
    const mine = need === 'direction'
    return [
      h('span', { class: 's-tag' }, 'Try this first'),
      h('h1', {}, first.title),
      h('p', { class: 's-first' }, first.text),
      emailForm(mine ? 'Want to work out the rest?' : 'Want one small step like this each day?', mine ? 'Open my Compass' : 'Send me the next steps',
        h('p', {}, mine ? 'We’ll save your five in the Compass and open steps 1 to 5, with Skaiy, our AI coach, to help. You’ll also get one small step a day by email, for four weeks.'
          : 'We’ll email you one a day for four weeks. Skaiy, our AI coach, can also talk it through with you now.'),
        mine ? undefined : `All free, no card. Skaiy and the tools stay open for 7 days. ${o.sellWhole ? NEWS : 'Unsubscribe any time.'}`),
      h('details', { class: 's-all' }, h('summary', {}, `Everything in your free ${kit().name}`), kitRows())
    ]
  }
  function emailScreen() {
    const K = kit(), first = o.giveFirst && !S.found && !S.noAd && firstOf(need, S.focus, S.said, S.values)
    if (first) return giveScreen(first)
    return [
      h('h1', {}, need === 'recover' ? `Your ${K.name}, whenever you’re ready` : `Your ${K.name} is ready`),
      kitRows(),
      emailForm('Where should we send it?', need === 'direction' ? 'Open my Compass' : 'Open my kit'),
      need === 'recover' && h('p', { class: 's-small' }, 'Want a person instead? Call Lifeline on ', h('a', { href: 'tel:131114' }, '13 11 14'), ', any time.')
    ]
  }
  async function sendKit(e) {
    e.preventDefault()
    if (S.busy) return
    S.email = document.getElementById('s-email').value
    const email = S.email.trim(), website = document.getElementById('s-website').value
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { S.emailError = email ? 'That email doesn’t look right.' : 'Add your email first.'; draw(); document.getElementById('s-email').focus(); return }
    S.busy = 'email'; S.emailError = ''; draw()
    try {
      const token = await chatSession()
      const r = await post('/api/newpage/lead', { brand: o.brand, answers: { need }, ...extras(), ...(S.found ? { made: S.found.made } : {}), token, email, optIn: true, intent: 'plan', sessionId: o.sessionId, source: o.source, tz: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return '' } })(), website })
      S.mailed = r.mailed !== false
      keep(EMAIL_KEY, email); o.onLead?.(need)
      // An answer to Skaiy goes straight into the chat, where Skaiy replies to it (app.js reads this).
      if (S.said) keep('np-say', S.said)
      if (S.said || need === 'recover') return enter('coach')
      if (need === 'direction' && o.sellWhole) { S.busy = ''; o.onWhole?.('view'); return go('whole') }
      if (need === 'direction') return enter('tools/compass')
      if (S.noAd) return enter(part() === 'cover' ? 'coach' : 'tools/resume')
      S.busy = ''; go('kit')
    } catch (err) { S.emailError = err.message; S.busy = ''; draw() }
  }
  // Steps 1 to 5 are open either way. The paid button never stands between them and what we promised.
  const wholeScreen = () => [
    h('h1', {}, 'You’re in. Steps 1 to 5 are open.'),
    h('p', {}, `Want all ten now? Get the whole Compass and your Career Direction Report for $${WHOLE.price}. One payment, and nothing renews.`),
    h('ul', { class: 's-kit' }, ['Steps 6 to 10: mix ideas, choose one, plan it and pick three first steps', 'Your Career Direction Report, to keep', `${WHOLE.days} days to finish`].map(t => h('li', {}, t))),
    errorLine(),
    main('whole', `Get it all for $${WHOLE.price}`, 'Taking you to Stripe…', run('whole', async () => { o.onWhole?.('pay'); await buyCompass(S.session); await new Promise(() => {}) })),
    h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: () => enter('tools/compass') }, 'Start with the free steps')
  ]
  const sentLine = () => h('p', { class: 's-sent', role: 'status' }, S.mailed ? [h('b', {}, 'Your kit is on its way to ' + S.email.trim()), ' Look in junk if it isn’t there in a few minutes.'] : [h('b', {}, 'Your kit is open'), ' The email didn’t send just then, so keep this page handy.'])

  // ── The small step before it ──
  // Someone who types that they may be in danger sees the support numbers now, not a form.
  const say = text => { S.said = text.trim(); S.draft = ''; go(detectCrisis(S.said) ? 'crisis' : 'email') }
  const crisisScreen = () => [
    h('h1', {}, 'That sounds really hard. Please talk to someone now.'),
    support('Support is available right now'),
    h('p', {}, 'Your career can wait. If you’re in immediate danger, call your local emergency number.'),
    errorLine(),
    // Never behind an email. Skaiy's first reply repeats the support numbers.
    h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: run('go', async () => { await chatSession(); keep('np-say', S.said); enter('coach') }) }, S.busy === 'go' ? 'Opening Skaiy…' : 'I’m safe right now. Keep going with Skaiy')
  ]
  function sayScreen(ask) {
    const box = h('textarea', { id: 's-say', rows: ask.starters ? '2' : '4', maxlength: '1000', placeholder: ask.starters ? 'Or say it in your own words' : 'Type it here, as messy as you like', 'aria-label': ask.ask, oninput: e => { S.draft = e.target.value } }, S.draft)
    const send = () => { if (S.draft.trim().length < 2) { S.error = 'Write a few words first.'; draw(); document.getElementById('s-say').focus() } else say(S.draft) }
    return [
      h('span', { class: 's-tag' }, 'Skaiy, your AI coach, asks'),
      h('h1', {}, ask.ask),
      ask.starters && ask.starters.map(t => h('button', { class: 's-choice', type: 'button', onclick: () => say(t) }, h('b', {}, t))),
      box, errorLine(),
      h('button', { class: ask.starters ? 's-btn s-dark' : 's-btn', type: 'button', onclick: send }, 'Get Skaiy’s answer')
    ]
  }
  // Not a good match? They can look at up to two more jobs, and go back to any they liked better.
  const nameOf = j => (j.found.title === 'this job' ? 'the first ad' : j.found.title)
  const otherJobs = () => S.jobs.filter(j => j.found !== S.found).map(j => h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: () => { S.found = j.found; S.ad = j.ad; go('kit') } }, `Go back to ${nameOf(j)}`))
  const adScreen = () => [
    h('h1', {}, S.jobs.length ? 'Paste a different job ad' : part() === 'cover' ? 'Paste the job ad for your letter' : 'Paste a job ad you’d really want'),
    h('p', {}, 'We’ll show you the three things that employer wants most.'),
    h('label', { class: 's-hide', for: 's-ad' }, 'The job ad'),
    h('textarea', { id: 's-ad', rows: '7', maxlength: '12000', placeholder: 'Copy the whole ad and paste it here', disabled: S.busy === 'ad', oninput: e => { S.ad = e.target.value } }, S.ad),
    errorLine(),
    main('ad', 'Show me what they want', 'Reading the ad…', run('ad', async () => {
      if (S.ad.trim().length < 120) throw new Error(/^(https?:|www\.)/i.test(S.ad.trim()) ? 'We can’t open links. Paste the words of the ad instead.' : 'Paste the whole ad, so there’s enough to go on.')
      const known = S.jobs.length > 0
      S.found = await post('/api/newpage/demo', { action: 'job_ad', token: await chatSession(), ad: S.ad.trim(), instead: known })
      S.jobs.push({ ad: S.ad, found: S.found })
      return known ? 'kit' : 'email'
    })),
    S.jobs.length > 0 && otherJobs(),
    // No ad to hand: they still get the kit, starting with Skaiy's question about it.
    S.jobs.length === 0 && h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: () => { S.noAd = true; go('email') } }, 'No ad handy? Start without one')
  ]
  const asks = {
    recover: () => [
      h('h1', {}, 'That’s a lot to carry. No rush here.'),
      support('Want to talk to a person now?'),
      h('p', { class: 's-ask' }, 'Or start gently with Skaiy, an AI coach. What’s closer?'),
      [['charge', 'Something feels heavy', 'Reducing the charge: rate the feeling, make some room for it, rate it again.'],
        ['cbt', 'My mind goes to the worst', 'CBT: look at the thought one step at a time, and find a fairer one.']].map(([focus, title, text]) =>
        h('button', { class: 's-choice', type: 'button', 'data-focus': focus, onclick: () => { S.focus = focus; S.session = null; go('email') } }, h('b', {}, title), h('span', {}, text))),
      h('p', { class: 's-small' }, 'This is coaching, not therapy. Your GP can help you find a counsellor or psychologist.')
    ],
    job: () => [
      h('h1', {}, 'Which part is hardest right now?'),
      JOB_PARTS.map(([key, title, text]) => h('button', { class: 's-choice', type: 'button', 'data-part': key, onclick: () => { Object.assign(S, { focus: key, session: null }); go('ask') } }, h('b', {}, title), h('span', {}, text)))
    ],
    direction: () => [
      h('span', { class: 's-tag' }, 'The Compass · step 1 of 10'),
      h('h1', {}, 'What matters most to you?'),
      h('p', {}, 'Pick five. You can change them later.'),
      h('div', { class: 's-picks', role: 'group', 'aria-label': 'Pick five' }, QUICK_VALUES.map((v, i) => {
        const on = S.values.includes(v)
        return h('button', { class: 's-pick', type: 'button', id: 'pick-' + i, 'aria-pressed': String(on), disabled: !on && S.values.length >= VALUE_COUNT, onclick: () => { S.values = on ? S.values.filter(x => x !== v) : [...S.values, v]; draw() } }, v)
      })),
      h('button', { class: 's-btn', type: 'button', disabled: S.values.length !== VALUE_COUNT, onclick: () => { S.session = null; go('email') } }, S.values.length === VALUE_COUNT ? 'Next' : `Pick ${VALUE_COUNT - S.values.length} more`)
    ]
  }
  const askScreen = () => (pastes() ? adScreen() : sayOf(need, S.focus) ? sayScreen(sayOf(need, S.focus)) : asks[need]())

  // ── What they asked for, once we have their email ──
  const talk = label => h('button', { class: 's-link', type: 'button', disabled: !!S.busy, onclick: () => enter('coach') }, label)
  const moreJobs = () => h('div', { class: 's-other' },
    h('b', {}, S.jobs.length < MAX_JOBS ? 'Not a good match for you?' : 'None of these feel right?'),
    S.jobs.length < MAX_JOBS
      ? [h('span', {}, 'Better to find out now. Try a different job.'), h('button', { class: 's-btn s-dark', type: 'button', disabled: !!S.busy, onclick: () => { S.found = null; S.ad = ''; go('ask') } }, `Try another job (${MAX_JOBS - S.jobs.length} left)`)]
      : [h('span', {}, 'That tells you something. The Compass helps you work out what would fit.'), h('button', { class: 's-btn s-dark', type: 'button', disabled: !!S.busy, onclick: () => enter('tools/compass') }, 'Find what fits me')],
    otherJobs())
  const resultScreen = () => [
    h('span', { class: 's-tag' }, S.found.title === 'this job' ? 'From the ad you pasted' : S.found.title),
    h('h1', {}, 'What this employer wants most'),
    h('ol', { class: 's-list' }, S.found.wants.map(w => h('li', {}, h('b', {}, w.want), w.why && h('span', {}, w.why)))),
    h('p', {}, part() === 'cover' ? 'Your letter should back up all three with something you’ve really done.' : 'Your resume should show all three in the top half of page one.'),
    main('go', part() === 'cover' ? 'Write my cover letter for this job' : 'Build my resume for this job', 'Opening…', () => {
      keep('np-ad-seen', S.ad.trim()); keep(part() === 'cover' ? 'np-cover-handoff' : 'np-resume-ad', JSON.stringify({ job: S.ad, role: S.found.role, company: S.found.company }))
      enter('tools/' + part())
    }),
    h('p', { class: 's-small' }, part() === 'cover' ? '$1 for one finished letter, or start 7 days free. You pay after you add your resume.' : 'Free to make and see. $1 if you want the Word file. No resume yet? We’ll build one with you.'),
    sentLine(),
    moreJobs(),
    talk('Or talk it through with Skaiy')
  ]
  draw(true)
}
