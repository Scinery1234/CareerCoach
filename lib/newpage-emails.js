// AI Career Coach quiz emails: the plan email (sent straight away) and the 6-week
// follow-up series (sent by api/newpage/followups.js). Signed by your coach.
import { QUADRANTS, planTweaks, BLOCKERS, BLOCKER_TIPS } from '../quiz-logic.js'

const BASE = () => process.env.NEXT_PUBLIC_URL || 'https://aicareercoach.net'
// The old quiz, scholarship and call pages are gone; everything starts at the landing page or join.
export const QUIZ_URL = () => `${BASE()}/`
export const SCHOLARSHIP_URL = () => `${BASE()}/join`
export const CALL_URL = () => `${BASE()}/join`
export const unsubscribeUrl = (token, brand) => `${brandOf(brand).base()}/api/newpage/unsubscribe?t=${encodeURIComponent(token)}`

// The two front doors that send the quiz emails. Do With Life (dowithlife.com) runs on the same
// app and accounts; joining happens at aicareercoach.net.
export const BRANDS = {
  aicc: { id: 'aicc', name: 'AI Career Coach', by: 'by Purposefields', base: BASE, quiz: () => `${BASE()}/`, join: () => `${BASE()}/join`, bg: '#F5F7FB', card: '#FFFFFF', line: '#DCE3EE', ink: '#15203B', muted: '#56607A', mark: '#D4F36B', head: "'Familjen Grotesk',Helvetica,Arial,sans-serif", body: 'Figtree,Helvetica,Arial,sans-serif', host: 'aicareercoach.net' },
  dwl: { id: 'dwl', name: 'Do With Life', by: 'with Pip, your AI coach', base: () => 'https://dowithlife.com', quiz: () => 'https://dowithlife.com/quiz', join: () => `${BASE()}/join`, bg: '#FBF6F1', card: '#FFFFFF', line: '#ECE6DF', ink: '#141210', muted: '#574F47', mark: '#FFE2C9', head: 'Archivo,Helvetica,Arial,sans-serif', body: 'Helvetica,Arial,sans-serif', host: 'dowithlife.com' }
}
export const brandOf = id => BRANDS[id] || BRANDS.aicc

// Days after the quiz on which follow-ups go out.
export const FOLLOWUP_DAYS = [2, 5, 7, 14, 21, 28, 35, 42]

// The follow-up due for a lead `days` days after the quiz: the latest
// scheduled day already reached that hasn't been sent yet. A missed cron run
// sends only the most recent email, never a backlog.
export function dueDay(days, lastSent) {
  const due = FOLLOWUP_DAYS.filter(d => d <= days && d > (lastSent || 0))
  return due.length ? due[due.length - 1] : null
}

// Real client stories (with permission) for the day-21 email, by quadrant.
// Day 21 is skipped for any quadrant without a story.
export const CLIENT_STORIES = {}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

export const P = 'margin:0 0 14px;font-size:16px;line-height:1.6;color:#15203B'

export function layout({ preheader, body, unsubscribe, brand }) {
  const B = brandOf(brand)
  return `<!DOCTYPE html><html lang="en-AU"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${B.name}</title></head>
<body style="margin:0;padding:0;background:${B.bg}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${B.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:${B.card};border:1px solid ${B.line};border-radius:14px;font-family:${B.body};color:${B.ink}">
<tr><td style="padding:22px 28px 6px;border-bottom:1px solid ${B.line}">
<span style="font-family:${B.head};font-weight:${B.id === 'dwl' ? 800 : 700};font-size:20px;letter-spacing:-0.3px">${B.name}</span>
<span style="font-size:12px;color:${B.muted};letter-spacing:1px;text-transform:uppercase;margin-left:8px">${B.by}</span>
</td></tr>
<tr><td style="padding:24px 28px 8px">${body}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid ${B.line};font-size:12px;line-height:1.6;color:${B.muted}">
Coaching, not therapy. In crisis? Call your local emergency number, or find a helpline at findahelpline.com.<br>
${B.id === 'dwl' ? 'Do With Life is by Purposefields' : 'Purposefields · Career coaching'} · Online${unsubscribe ? ` · <a href="${unsubscribe}" style="color:${B.muted}">Unsubscribe</a>` : ''}
</td></tr></table></td></tr></table></body></html>`
}

const hl = (text, color) => `<span style="background:linear-gradient(transparent 55%,${color} 55%,${color} 92%,transparent 92%)">${esc(text)}</span>`
export const button = (href, label) => `<a href="${href}" style="display:inline-block;background:#15203B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px;margin:6px 0 16px">${esc(label)}</a>`

function planHtml(quadrant, tweaks, showNotes = true, B = BRANDS.aicc) {
  const Q = QUADRANTS[quadrant]
  const weeks = Q.weeks.map((w, i) => `
    <p style="margin:20px 0 4px;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#56607A">Week ${i + 1} · ${esc(w.title)}</p>
    <p style="margin:0 0 8px;font-size:14px;line-height:1.5;font-style:italic;color:#56607A">${esc(w.why)}</p>
    <ul style="margin:0 0 8px;padding-left:20px">${w.steps.map(s => `<li style="font-size:15px;line-height:1.55;margin:0 0 6px">${esc(s)}</li>`).join('')}</ul>
    ${showNotes ? `<p style="margin:0 0 6px;padding:8px 12px;font-size:13px;line-height:1.5;color:#56607A;background:#FFFFFF;border:1px solid #DCE3EE;border-radius:8px"><b style="color:${B.ink}">Optional, with ${B.name}:</b> ${esc(w.withNewPage)}</p>` : ''}`).join('')
  const extra = tweaks.length
    ? `<p style="margin:18px 0 6px;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#56607A">Just for you</p>
       <ul style="margin:0;padding-left:20px">${tweaks.map(t => `<li style="font-size:15px;line-height:1.55;margin:0 0 6px">${esc(t)}</li>`).join('')}</ul>`
    : ''
  return `<div style="background:#F5F7FB;border-radius:12px;padding:6px 18px 14px;margin:0 0 18px">${weeks}${extra}</div>`
}

export function planEmail({ name, quadrant, answers, personal, introCall, token, struggling = false, brand }) {
  const B = brandOf(brand)
  const Q = QUADRANTS[quadrant]
  const first = esc((name || '').split(' ')[0]) || 'there'
  const tweaks = planTweaks(answers, personal)
  // Anyone who said they're really struggling gets support, not a sales line. Calls with a
  // coach aren't open yet: wanting one puts them on the list.
  const ps = struggling
    ? `<p style="${P}"><i>P.S. Go easy on yourself with this plan. If things get heavier, a helpline near you is at findahelpline.com, any time.</i></p>`
    : introCall
      ? `<p style="${P}"><i>P.S. You mentioned you’d like some support from a person. Calls with a coach aren’t open yet, so we’ve put you on the list and we’ll email you as soon as they are. Until then, Pip, the AI coach in ${esc(B.name)}, is there any time: <a href="${B.join()}">try it free for 7 days</a>.</i></p>`
      : `<p style="${P}"><i>P.S. If you’d like a coach in your corner for these four weeks, that’s what Pip is for. Pip remembers what you tell it and helps you take the next small step: <a href="${B.join()}">try it free for 7 days</a>.</i></p>`
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Thanks for taking the quiz. You’re in <b>${hl(Q.name, Q.color)}</b>: ${esc(Q.oneLine)}.</p>
    <p style="${P}">Your full 4-week plan is below, and there’s a calendar invite attached for your week-one step. Everything in it works on its own, with nothing to buy. You don’t need to do it perfectly. Just start with week one.</p>
    ${planHtml(quadrant, tweaks, !struggling, B)}
    <p style="${P}">We’ll check in over the next few weeks to see how it’s going.</p>
    <p style="${P}">The ${esc(B.name)} team</p>
    ${ps}`
  return {
    subject: `Your ${B.name} plan: ${Q.name}`,
    html: layout({ preheader: `Your 4-week ${Q.name} plan, starting with one small step.`, body, unsubscribe: token ? unsubscribeUrl(token, B.id) : null, brand: B.id }),
    ics: weekOneICS(Q, new Date(), B)
  }
}

// A 30-minute slot at 9am tomorrow (Sydney time) for the week-one step.
export function weekOneICS(Q, now = new Date(), B = BRANDS.aicc) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(now.getTime() + 24 * 60 * 60 * 1000)).replace(/-/g, '')
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const fold = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//Purposefields//${B.name}//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${stamp}-${Math.random().toString(36).slice(2)}@${B.host}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Australia/Sydney:${ymd}T090000`,
    `DTEND;TZID=Australia/Sydney:${ymd}T093000`,
    `SUMMARY:${fold(`${B.name}: your first ${Q.name} step`)}`,
    `DESCRIPTION:${fold(Q.week1)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', `DESCRIPTION:Your ${B.name} step`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n')
}

// ── Follow-ups ─────────────────────────────────────────────────
// Each entry: [subject, paragraphs]. {retake}, {join}, {product} and {stay} are filled in
// for the brand the person came from.
export const BY_QUADRANT = {
  recharge: {
    2: ['Rest counts', ['A quick reminder that your only job this week is your daily reset. If you’ve missed a day, just pick it up again today.', 'Rest isn’t a detour from your career. It’s what makes the next step possible.']],
    5: ['The thing that weighs most', ['Most people in Recharge are carrying one worry that takes up more room than it should. Next week’s step is putting it down for a while.', 'If you want help with that, Pip’s Reducing the charge focus in {product} is built for exactly this.']],
    7: ['How was week one?', ['One week in. Did your reset stick, even a little?', 'Hit reply and tell us in one line. We read every reply.']],
    14: ['Where are you at now?', ['Two weeks on, it’s worth retaking the quiz. It takes 3 minutes and you might be surprised where your dot has moved: {retake}.', 'If you’d like support for the rest of the way, Pip is there any time: {join}.']]
  },
  explore: {
    2: ['Your top five', ['Have you written your five values yet? If not, here’s a shortcut: think of a time work felt really good. What was true about it?', 'That’s where your values are hiding.']],
    5: ['Wild ideas welcome', ['Next week is about generating career ideas, and the strange ones are often the most useful.', 'In {product}, the Compass mixes your strengths into ideas, and Pip’s Clarity compass focus helps you think through a hard choice between them.']],
    7: ['What surprised you?', ['A week of Explore done. What surprised you about what matters to you?', 'Reply with one line. We’d love to hear it.']],
    14: ['Time to test it', ['Ideas are only half of it. This week you bring your values, strengths and ideas together on one page, then plan three small experiments: one coffee chat, one taster, one close read of what the work involves.', 'Retake the quiz to see if you’ve moved: {retake}. If you’d like help choosing, Pip can talk it through with you: {join}.']]
  },
  unstick: {
    2: ['15 minutes', ['Have you done your 15-minute task? If not, shrink it again. “Open a new email” counts.', 'Starting is the hardest part. Everything after is easier.']],
    5: ['It’s not laziness', ['When you know what to do but can’t start, there’s usually something underneath: fear of getting it wrong, too many steps, low energy.', 'Pip, the AI coach in {product}, helps you find what it is, without judgement.']],
    7: ['Did you start?', ['One week in. Did the 15-minute task happen? Either answer is fine.', 'Reply and tell us what got in the way, or what helped.']],
    14: ['Small steps add up', ['Two weeks of small steps is more than most people manage. Retake the quiz and see if your dot has moved: {retake}.', 'If you’d like someone in your corner for the next two weeks, Pip is there any time: {join}.']]
  },
  launch: {
    2: ['Does it fit your life?', ['Have you checked your direction against what you need from work? Write down the lowest pay you’d accept, the most hours a week, how much stress is okay, and where you’ll work.', 'Then ask: does this direction honour them? Better to find out now than after you’ve made the move.']],
    5: ['Test it for real', ['Next week is about testing your direction in the real world. Think of two people who do the work you’re considering, and ask each for 20 minutes about their work, not for a job.', 'Most people are glad to be asked. Pip can help you work out what to ask.']],
    7: ['Is your direction confirmed?', ['A week into Launch. Are you still sure of your direction?', 'Reply with where you’re up to and what’s tripping you up.']],
    14: ['Weigh it up', ['Two weeks in, it’s time to weigh your options against what matters to you, and choose one to go with for the next three months. Retake the quiz to see where you’re at: {retake}.', 'Pip’s Clarity compass focus takes you through a hard decision one question at a time, and never tells you what to choose: {join}.']]
  }
}

export const SHARED = {
  28: ['Four weeks on', ['It’s been four weeks since you took the quiz. However far you got with the plan, it’s worth seeing where you are now. Retake it here: {retake}.', 'If you’ve moved, we’d love to hear about it. If you haven’t, that’s useful to know too, and it might be a sign that some support would help. Pip is there any time: {join}.']],
  35: ['Want to talk it through?', ['Some decisions are easier with a person. Calls with a human career coach aren’t open to everyone yet. If you’d like one, reply to this email with “call” and we’ll put you on the list.', 'In the meantime, Pip, the AI coach in {product}, is there any time, and remembers what you tell it: {join}.']],
  42: ['Should we keep in touch?', ['This is the last email in this series. If you’d like to keep hearing from us now and then, with occasional tips and new resources, just click here: {stay}.', 'Otherwise, no action needed and we’ll stop here. Whatever page you’re on, we hope the next one is a good one.']]
}

// Day 2 adds a tip for whatever they said is most in the way, if they told us.
function blockerLine(day, personal) {
  const tip = day === 2 && BLOCKER_TIPS[personal?.block]
  if (!tip) return ''
  const label = BLOCKERS.find(b => b.v === personal.block).l.toLowerCase()
  return `<p style="${P}">You said ${esc(label)} is most in the way right now. ${esc(tip)}</p>`
}

export function followupEmail({ day, quadrant, name, token, stayUrl, personal = {}, brand }) {
  const B = brandOf(brand)
  let entry
  if (day === 21) {
    const story = CLIENT_STORIES[quadrant]
    if (!story) return null
    entry = [story.subject, story.paragraphs]
  } else {
    entry = BY_QUADRANT[quadrant]?.[day] || SHARED[day]
  }
  if (!entry) return null
  const [subject, paras] = entry
  const links = {
    retake: `<a href="${B.quiz()}">retake the quiz</a>`,
    join: `<a href="${B.join()}">try Pip free for 7 days</a>`,
    product: esc(B.name),
    stay: `<a href="${stayUrl || B.quiz()}">yes, keep in touch</a>`
  }
  const TOKEN = /\{(retake|join|product|stay)\}/g
  const first = esc((name || '').split(' ')[0]) || 'there'
  const body = `<p style="${P}">Hi ${first},</p>` +
    paras.map(p => `<p style="${P}">${esc(p).replace(TOKEN, (_, k) => links[k])}</p>`).join('') +
    blockerLine(day, personal) +
    `<p style="${P}">The ${esc(B.name)} team</p>`
  const words = { retake: 'retake the quiz', join: 'try Pip free for 7 days', product: B.name, stay: 'keep in touch' }
  const preheader = paras[0].replace(TOKEN, (_, k) => words[k])
  return { subject, html: layout({ preheader, body, unsubscribe: unsubscribeUrl(token, B.id), brand: B.id }) }
}

// One email to everyone who asked to hear when AI Career Coach opens. Sent from
// the admin page (newpage/admin), which calls api/newpage/launch.
export function launchEmail({ name, checkoutUrl, token }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const url = checkoutUrl || `${BASE()}/`
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">You asked me to let you know when AI Career Coach opens. ${hl('It’s open now.', '#D4F36B')}</p>
    <p style="${P}">AI Career Coach is four weeks of focused support: your plan loaded into a planner with reminders, Pip, an AI Coach for when you’re stuck, low on energy or deciding, career tools, and a 60-minute 1:1 session with me.</p>
    <p style="${P}">It’s $500 for the four weeks. If you change your mind within 7 days, you get a full refund. If you do the four weeks and don’t move forward, your next month is free.</p>
    ${button(url, 'Start AI Career Coach')}
    <p style="${P}">Places are limited each month, because I run every 1:1 session myself. If cost is the barrier, you can <a href="${SCHOLARSHIP_URL()}">apply for a scholarship</a>.</p>
    <p style="${P}">The AI Career Coach team</p>`
  return {
    subject: 'AI Career Coach is open',
    html: layout({ preheader: 'You asked me to let you know. AI Career Coach is open now.', body, unsubscribe: token ? unsubscribeUrl(token) : null })
  }
}

// ── Member app emails ──────────────────────────────────────────
export const APP_URL = () => `${BASE()}/app`

// Three days before a free trial ends: the date, the amount, and how to stop it.
export function trialEndingEmail({ name, ends }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = ends ? ends.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : 'in three days'
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Your free week of AI Career Coach ends ${esc(when)}. After that it’s <b>$25 a month</b>, charged to the card you gave us, until you cancel.</p>
    <p style="${P}">If Pip and the tools are earning their keep, there’s nothing to do. If not, cancel in two taps: open the app, go to <b>Me</b>, then <b>Change card or cancel</b>. You keep access to the end of the trial, and you won’t be charged.</p>
    ${button(APP_URL() + '#me', 'Open AI Career Coach')}
    <p style="${P}">Either way, thanks for giving it a go. If something didn’t work, reply and tell us.</p>`
  return { subject: `Your free week ends ${when}`, html: layout({ preheader: 'Then it’s $25 a month, or cancel in two taps.', body, unsubscribe: null }) }
}

// A monthly charge failed. Say what to do, without alarm.
export function paymentFailedEmail({ name, until }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = until ? new Date(until).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : null
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">This month’s $25 for AI Career Coach didn’t go through. That usually means the card has expired or the bank said no.</p>
    <p style="${P}">To keep Pip and the tools, update your card: open the app, go to <b>Me</b>, then <b>Change card or cancel</b>. We’ll try the payment again over the next few days.${when ? ` Your access runs to ${esc(when)} either way.` : ''}</p>
    ${button(APP_URL() + '#me', 'Update my card')}
    <p style="${P}">If you meant to stop, there’s nothing to do: the membership ends when the retries stop, and your memory is kept for 30 days in case you come back.</p>`
  return { subject: 'Your AI Career Coach payment didn’t go through', html: layout({ preheader: 'Update your card to keep Pip and the tools.', body, unsubscribe: null }) }
}

// They cancelled: when access ends, what is kept, and how to come back.
export function cancelledEmail({ name, until }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = until ? new Date(until).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : 'the end of your current month'
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Your AI Career Coach membership is cancelled. You keep everything until <b>${esc(when)}</b>, and nothing more is charged.</p>
    <p style="${P}">After that, Pip’s memory of you is kept for 30 days, then moved to the Trash. Rejoin in that time and it all comes back. You can also download or delete it now under <b>Your context</b>.</p>
    ${button(APP_URL(), 'Open AI Career Coach')}
    <p style="${P}">Changed your mind? Open <b>Me</b>, then <b>Change card or cancel</b>, and choose to keep the membership.</p>
    <p style="${P};font-size:14px;color:#56607A">One question, if you have a moment: what would have made it worth keeping? Just reply to this email.</p>`
  return { subject: 'Your membership is cancelled', html: layout({ preheader: `Access until ${when}. Your memory is kept 30 days.`, body, unsubscribe: null }) }
}

export function memberLoginEmail({ name, link }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Here’s your link to sign in to AI Career Coach. It works for 15 minutes.</p>
    ${button(link, 'Sign in to AI Career Coach')}
    <p style="${P};font-size:14px;color:#56607A">If the button doesn’t work, copy this address into your browser:<br><span style="word-break:break-all">${esc(link)}</span></p>
    <p style="${P};font-size:14px;color:#56607A">Didn’t ask for this? You can ignore this email. Nothing happens unless the link is opened.</p>`
  return { subject: 'Your AI Career Coach sign-in link', html: layout({ preheader: 'Your link to sign in to AI Career Coach.', body, unsubscribe: null }) }
}

export function memberWelcomeEmail({ name, link, hasPlan = false }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const open = link || APP_URL()
  const li = t => `<li style="margin:0 0 8px">${t}</li>`
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Welcome to ${hl('AI Career Coach', '#D4F36B')}. You’re in, and your four weeks start today.</p>
    ${button(open, 'Open AI Career Coach')}
    <p style="${P};font-size:14px;color:#56607A">That button signs you straight in on this device for the next 7 days. After that, go to <a href="${APP_URL()}" style="color:#15203B">${esc(APP_URL().replace('https://', ''))}</a>, enter this email and we’ll send you a fresh link. There’s no password.</p>
    <p style="${P}"><b>Your first 15 minutes</b></p>
    <ol style="${P};padding-left:20px">
      ${li(hasPlan ? 'Open <b>Today</b> and tick off your first step. Your plan is already there from your quiz.' : 'Open <b>Me</b> and do the 2-minute check-in. It places you and gives you your plan for the four weeks.')}
      ${li('Say hello to <b>Pip</b>, your AI Coach, in the Coach tab. Pip knows your plan. Try “I don’t know where to start.”')}
      ${li('Look in <b>Tools</b>: a planner, notes, and the Compass to work out your direction.')}
    </ol>
    <p style="${P}"><b>Your 1:1 session with me</b><br>You get a 60-minute online session. It’s best in week 2 or 3, so there’s something to talk about. Book it any time in the app under Tools, then “1:1 with your coach”. I’ll have seen your plan and progress beforehand.</p>
    <p style="${P}"><b>Good to know</b><br>Pip is an AI, and it’s coaching, not therapy. If things ever get heavy, a helpline near you is at findahelpline.com, any time. If you change your mind in the first 7 days, reply to this email for a full refund.</p>
    <p style="${P}">Any questions, just reply. It comes straight to me.</p>
    <p style="${P}">The AI Career Coach team</p>`
  return { subject: 'Welcome to AI Career Coach. Start here', html: layout({ preheader: 'You’re in. Here’s how to start.', body, unsubscribe: null }) }
}

// Morning reminder: what's on the member's planner today.
export function reminderEmail({ name, items }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const row = t => `<li style="margin:0 0 6px">${t.start ? `<b>${esc(t.start)}</b> ` : ''}${esc(t.title)}${t.overdue ? ' <span style="color:#56607A">(from earlier)</span>' : ''}</li>`
  const body = `
    <p style="${P}">Morning ${first}. Here’s what’s on your AI Career Coach planner today:</p>
    <ul style="${P};padding-left:20px">${items.map(row).join('')}</ul>
    ${button(`${APP_URL()}#tools`, 'Open your planner')}
    <p style="${P};font-size:14px;color:#56607A">Don’t want these? Turn reminders off in the planner. They only go to you.</p>`
  return { subject: items.length === 1 ? '1 thing on your AI Career Coach list today' : `${items.length} things on your AI Career Coach list today`, html: layout({ preheader: items[0].title, body, unsubscribe: null }) }
}

// your coach added a task to a member's list (admin "coach panel"), optionally scheduled.
export function vikTaskEmail({ name, title, due, start, mins, note }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = due ? new Date(`${due}T12:00:00+11:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : ''
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">I’ve added something to your AI Career Coach list:</p>
    <p style="${P};padding:12px 14px;background:#F5F7FB;border-radius:10px"><b>${esc(title)}</b>${when ? `<br><span style="color:#56607A">${esc(when)}${start ? ` at ${esc(start)}${mins ? ` for ${mins} minutes` : ''}` : ''}</span>` : ''}</p>
    ${note ? `<p style="${P}">${esc(note)}</p>` : ''}
    ${button(`${APP_URL()}#tools/planner`, 'Open your planner')}
    <p style="${P}">Reply if you’d like to change it.</p>
    <p style="${P}">The AI Career Coach team</p>`
  return { subject: `Your coach added a task to your AI Career Coach list`, html: layout({ preheader: title, body, unsubscribe: null }) }
}

// Reminders about Pip's memory after a membership ends (day 7, 14 and 30).
// `link` opens the memory page (download, delete); `rejoinUrl` is AI Career Coach itself.
export function memoryEmail({ name, day, trashDate, link, rejoinUrl }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = d => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' })
  const what = 'your chats with Pip, the notes Pip keeps about you, your work history and your answers about yourself'
  let subject, intro
  if (day === 7) { subject = 'Pip still remembers you: 23 days left'; intro = `<p style="${P}">Your AI Career Coach membership ended a week ago. Pip is still holding ${what}, so if you come back, you pick up where you left off.</p><p style="${P}">On <b>${esc(when(trashDate))}</b> it moves to the Trash.</p>` }
  else if (day === 14) { subject = 'Pip’s memory of you: 16 days left'; intro = `<p style="${P}">Two weeks since your membership ended. Pip is still holding ${what}.</p><p style="${P}">On <b>${esc(when(trashDate))}</b> it moves to the Trash, where Pip can’t use it.</p>` }
  else { subject = 'Pip’s memory of you has moved to the Trash'; intro = `<p style="${P}">It’s been 30 days since your membership ended, so ${what} have moved to the Trash. Pip can’t use them there.</p><p style="${P}">We keep them in the Trash, encrypted, for 12 months. If you come back to AI Career Coach in that time, they’re restored. After 12 months they’re permanently deleted.</p>` }
  const body = `
    <p style="${P}">Hi ${first},</p>
    ${intro}
    ${button(link, 'Download or delete it now')}
    <p style="${P}">You can download a copy, or delete everything straight away, whenever you like. ${day === 30 ? '' : 'Or '}<a href="${esc(rejoinUrl)}">come back to AI Career Coach</a> to keep it going.</p>
    <p style="${P};font-size:14px;color:#56607A">Only you can open that link. Please don’t forward this email.</p>
    <p style="${P}">The AI Career Coach team</p>`
  return { subject, html: layout({ preheader: subject, body, unsubscribe: null }) }
}

// Welcome for the $25-a-month Pip and tools membership. No program weeks, no 1:1.
export function toolsWelcomeEmail({ name, link, hasPlan = false, trialDays = 0 }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const open = link || APP_URL()
  const li = t => `<li style="margin:0 0 8px">${t}</li>`
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Welcome to ${hl('AI Career Coach', '#D4F36B')}. ${trialDays ? `Your free ${trialDays === 7 ? 'week' : trialDays + ' days'} has started: everything is open to you, and nothing is charged until it ends. After that it’s $25 a month until you cancel, which you can do in two taps under Me.` : 'Your membership is live, and it renews each month until you cancel.'}</p>
    ${button(open, 'Open AI Career Coach')}
    <p style="${P};font-size:14px;color:#56607A">That button signs you straight in on this device for the next 7 days. After that, go to <a href="${APP_URL()}" style="color:#15203B">${esc(APP_URL())}</a> and we’ll email you a link.</p>
    <p style="${P}"><b>Your first 15 minutes</b></p>
    <ol style="${P};padding-left:20px">
      ${li(hasPlan ? 'Open <b>Me</b>: your quiz result is there, so Pip already knows where you’re starting from.' : 'Open <b>Me</b> and do the 2-minute check-in, so Pip knows where you’re starting from.')}
      ${li('Say hello to <b>Pip</b>, your AI Coach, in the Coach tab. Try “I don’t know where to start.”')}
      ${li('Look in <b>Tools</b>: the Compass for your direction, the Career Direction Report, your planner and notes.')}
    </ol>
    <p style="${P}"><b>Your membership</b><br>Each month includes 300 messages to Pip and unlimited use of everything else. Cancel any time from the Me tab; you keep access to the end of the month you’ve paid for.</p>
    <p style="${P}"><b>Good to know</b><br>Pip is an AI, and it’s coaching, not therapy. If things ever get heavy, a helpline near you is at findahelpline.com, any time. When you want a person in the loop, you can book a 60-minute online session with a human career coach under Tools.</p>
    <p style="${P}">Any questions, just reply.</p>`
  return { subject: 'Welcome to AI Career Coach. Start here', html: layout({ preheader: 'Your membership is live. Here’s how to start.', body, unsubscribe: null }) }
}

// Sunday evening: one line from Pip about the week's applications, for members who
// turned it on under Tools, Applications. Never sent unasked.
export function applyCheckinEmail({ name, line, thisWeek, target }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const count = target ? `${thisWeek} of ${target} this week` : `${thisWeek} this week`
  const body = `
    <p style="${P}">Hi ${first}. ${esc(count)}.</p>
    <p style="${P}">${esc(line)}</p>
    ${button(`${APP_URL()}#coach`, 'Talk to Pip about this week')}
    <p style="${P};font-size:14px;color:#56607A">You asked for this note. Turn it off any time under Tools, Applications.</p>`
  return { subject: 'Your week in applications', html: layout({ preheader: line, body, unsubscribe: null }) }
}

// A new listing that fits, sent within the hour, for members who asked under Tools,
// Applications. At most three jobs, at most one email every six hours.
export function alertEmail({ name, alerts }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const ago = a => { if (!a.posted_at) return ''; const m = Math.max(1, Math.round((Date.now() - new Date(a.posted_at)) / 60000)); return m < 60 ? `posted ${m} minutes ago` : m < 1440 ? `posted ${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? '' : 's'} ago` : 'posted yesterday' }
  const row = a => `<li style="margin:0 0 14px"><b>${esc(a.title)}</b>${a.company ? `, ${esc(a.company)}` : ''}${a.location ? ` · ${esc(a.location)}` : ''}${a.salary ? ` · ${esc(a.salary)}` : ''}<br>
    <span style="color:#56607A;font-size:14px">${esc(ago(a))}</span><br>
    <span style="font-size:15px">${esc(a.fit?.verdict || '')}</span><br>
    <a href="${esc(a.url)}" style="font-size:14px">Open the ad</a> · <a href="${APP_URL()}#today" style="font-size:14px">Tailor your resume</a></li>`
  const top = alerts[0]
  const body = `
    <p style="${P}">${first}, ${alerts.length === 1 ? 'a new job that looks like a fit' : `${alerts.length} new jobs that look like a fit`}, from the summary. The full ad decides.</p>
    <ul style="${P};padding-left:20px;list-style:none">${alerts.map(row).join('')}</ul>
    ${button(`${APP_URL()}#today`, 'See them in the app')}
    <p style="${P};font-size:14px;color:#56607A">Early is the point: these are new today. You asked for these; turn them off any time under Tools, Applications.</p>`
  const subject = `New: ${top.title}${top.company ? ' at ' + top.company : ''}${top.location ? ', ' + top.location : ''}`.slice(0, 120)
  return { subject, html: layout({ preheader: top.fit?.verdict || top.title, body, unsubscribe: null }) }
}
