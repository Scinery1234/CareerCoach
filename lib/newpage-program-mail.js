// The emails sent during the four weeks: "starts today" (for people without a result, who don't
// get the daily emails), a nudge at the start of weeks 2, 3 and 4, "book your session", the renewal email near the end, a gentle "gone
// quiet" note, and the receipt after a payment. The wording is in PROGRAM_MAILS
// so it can be edited from /admin/content, like the follow-up emails.
//
// Placeholders in the text: {first} {week} {week_title} {week_goal} {first_task}
// {days_left} {price} {sessions_left} {brand} {start_time}
import { esc, layout, button, P, APP_URL, brandOf } from './newpage-emails.js'
import { PROGRAM } from '../content/program-content.js'
import { PRICE } from './newpage-pricing.js'
import { programPosition } from './newpage-app.js'
import { sydneyDay, startTime } from '../content/start-dates.js'

const DAY = 24 * 60 * 60 * 1000

export const PROGRAM_MAILS = {
  start: {
    subject: 'Your four weeks start today',
    paras: [
      'Your four weeks with {brand} start today at {start_time}, Sydney time. Everything for week one is ready for you in the app.',
      'Start with the 2-minute check-in, under Me. It gives you your plan for the four weeks.',
      'Not sure where to begin? Tell Skaiy where you’re at, and it will help you find the first small step.'
    ],
    button: 'Start week one'
  },
  week: {
    subject: 'Week {week}: {week_title}',
    paras: [
      'Week {week} of {brand} starts today. This week is about: {week_goal}',
      'The first thing to do: {first_task}',
      'Ten minutes is enough to get going. If you’re stuck, tell Skaiy where you’re at and it will help you find the next small step.'
    ],
    button: 'Open this week'
  },
  book: {
    subject: 'Book your 1:1 session with a human coach',
    paras: [
      'You get one 60-minute session with a human coach as part of {brand}, and you haven’t booked it yet.',
      'Weeks 2 and 3 are the best time, because by then there’s something to talk about. Your coach reads your plan, your progress and your session brief beforehand, so you start where you are.',
      'It takes a minute. In the app, go to Tools, then “Book a session”.'
    ],
    button: 'Book my session'
  },
  renew: {
    subject: 'Your four weeks are nearly up',
    paras: [
      'Your four weeks finish in {days_left} days. Well done for getting this far.',
      'If you’d like to keep going, another month is {price} and includes one more 60-minute session with a human coach. Your plan, your notes and what Skaiy knows about you carry on exactly as they are.',
      'If you’d rather stop here, there’s nothing to do and nothing to cancel. Skaiy’s memory of you is kept for 30 days after your access ends, in case you change your mind, and you can download or delete it any time.',
      'And if you did the four weeks and don’t feel you’ve moved forward, hit reply and tell us. Your next month is on us.'
    ],
    button: 'Keep going for another month'
  },
  renewScholarship: {
    subject: 'Your four weeks are nearly up',
    paras: [
      'Your four weeks finish in {days_left} days. Well done for getting this far.',
      'If you’d like to carry on, reply and tell us how it’s going and what you’d want from another month. Continuing on a scholarship place is something we decide together.',
      'If you’d rather stop here, there’s nothing to do. Skaiy’s memory of you is kept for 30 days after your access ends, and you can download or delete it any time.'
    ],
    button: 'Open {brand}'
  },
  quiet: {
    subject: 'Checking in',
    paras: [
      'We noticed you haven’t opened {brand} for a few days. That’s okay. Life gets in the way.',
      'The smallest step is just opening it and ticking one thing off, or telling Skaiy what’s in the way.',
      'And if {brand} isn’t working for you, hit reply and tell us. A real person reads every reply.'
    ],
    button: 'Open {brand}'
  }
}

export const RULES = { weekStart: { 2: 7, 3: 14, 4: 21 }, weekWindowDays: 4, bookFromDay: 9, bookToDay: 24, renewDaysLeft: 2, quietAfterDays: 5, quietFromDay: 3, quietToDay: 26, quietMax: 3, quietGapDays: 10, gapDays: 2 }

const when = v => (v ? new Date(v).getTime() : null)

// The one email (if any) to send this member today. At most one a day, never
// two within two days of each other, and a missed day never causes a backlog.
//   sent: rows of { kind, sent_at }
export function dueProgramEmail({ member, now = Date.now(), sent: all = [], sessionsRemaining = 0, hasUpcoming = false }) {
  if (member.status !== 'active' || member.program_emails === false) return null
  const until = when(member.access_until)
  if (until != null && until < now) return null
  const pos = programPosition(member.plan_started_at, now)
  const days = pos.day - 1
  const began = when(pos.startsAt)
  const mine = all.filter(s => !String(s.kind).startsWith('daily-')) // the daily emails have their own rules
  // Someone who has joined again gets these again: only what was sent for this run of four weeks counts.
  const sent = mine.filter(s => (when(s.sent_at) || 0) >= began - DAY)
  const has = k => sent.some(s => s.kind === k)
  const last = Math.max(0, ...mine.map(s => when(s.sent_at) || 0))
  // Waiting for their start date: nothing until that morning. People with a result get the first daily email instead.
  if (!pos.started) return !member.quadrant && sydneyDay(now) === sydneyDay(began) && !has('start') ? { kind: 'start', key: 'start' } : null
  if (last && now - last < RULES.gapDays * DAY) return null
  const source = member.source

  if (until != null && !has('renew')) {
    const left = Math.ceil((until - now) / DAY)
    if (left <= RULES.renewDaysLeft && left >= 0) return { kind: source === 'scholarship' ? 'renewScholarship' : 'renew', key: 'renew', daysLeft: Math.max(1, left) }
  }
  // Members with a result get the daily emails instead (newpage-daily.js), which cover the start
  // of each week and quiet spells, so the weekly nudges are no longer sent and "gone quiet" is
  // only for members without a result.
  if (days >= RULES.bookFromDay && days <= RULES.bookToDay && sessionsRemaining > 0 && !hasUpcoming && !has('book')) return { kind: 'book', key: 'book' }
  const lastLogin = Math.max(when(member.last_login_at) || 0, began)
  if (!member.quadrant && days >= RULES.quietFromDay && days <= RULES.quietToDay && now - lastLogin >= RULES.quietAfterDays * DAY) {
    const q = sent.filter(s => s.kind === 'quiet' || String(s.key || '').startsWith('quiet-') || String(s.kind).startsWith('quiet-'))
    const lastQ = Math.max(0, ...q.map(s => when(s.sent_at) || 0))
    if (q.length < RULES.quietMax && (!lastQ || now - lastQ >= RULES.quietGapDays * DAY)) return { kind: 'quiet', key: `quiet-${q.length + 1}` }
  }
  return null
}

const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))

// Builds the email for something dueProgramEmail returned.
export function buildProgramEmail(due, { member, sessionsRemaining = 0, optOutUrl = null }) {
  const B = brandOf(member.brand)
  const first = (member.name || '').split(' ')[0] || 'there'
  const vars = { first, brand: B.name, price: `$${(PRICE.renewCents / 100).toLocaleString('en-AU')}`, sessions_left: String(sessionsRemaining), days_left: String(due.daysLeft ?? ''), start_time: member.plan_started_at ? startTime(when(member.plan_started_at)) : '' }
  if (due.kind === 'week') {
    const w = PROGRAM[member.quadrant]?.[due.week - 1]
    Object.assign(vars, { week: String(due.week), week_title: w?.title || '', week_goal: w?.goal || '', first_task: w?.tasks?.[0]?.text || '' })
  }
  const t = PROGRAM_MAILS[due.kind]
  const app = APP_URL(B.id)
  const href = due.kind === 'book' ? `${app}#tools/session` : due.kind === 'renew' ? `${app}#today` : app
  // Wording edited in /admin/content before {brand} existed may still name AI Career Coach.
  const say = text => fill(text, vars).replace(/AI Career Coach/g, B.name)
  const subject = say(t.subject)
  const body = `<p style="${P}">Hi ${esc(first)},</p>` + t.paras.map(p => `<p style="${P}">${esc(say(p))}</p>`).join('') + button(href, say(t.button))
    + `<p style="${P}">The ${B.name} team</p><p style="${P};font-size:13px;color:#56607A">If you’re asked to sign in, use the email these came to.</p>`
  return { subject, html: layout({ preheader: say(t.paras[0]).slice(0, 110), body, unsubscribe: optOutUrl, brand: B.id }) }
}

// A receipt after a payment. No tax wording: it only states what was paid and for what.
export function receiptEmail({ name, what, amountCents, date, ref, accessUntil, brand, link = null }) {
  const B = brandOf(brand)
  const first = (name || '').split(' ')[0] || 'there'
  const fmt = d => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' })
  const row = (k, v) => `<tr><td style="padding:6px 0;color:#56607A">${esc(k)}</td><td style="padding:6px 0;text-align:right"><b>${esc(v)}</b></td></tr>`
  const body = `
    <p style="${P}">Hi ${esc(first)},</p>
    <p style="${P}">Thanks. Here’s your receipt.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;border-top:1px solid #EDF1F7;border-bottom:1px solid #EDF1F7;margin:0 0 16px">
      ${row('For', what)}${row('Amount paid', `$${(amountCents / 100).toFixed(2)} AUD`)}${row('Date', fmt(date))}${accessUntil ? row('Access until', fmt(accessUntil)) : ''}${row('Reference', ref)}
    </table>
    ${link ? `<p style="${P}">This link takes you back to it, on any device.</p>${button(link, 'Open it')}` : ''}
    <p style="${P}">Keep this email for your records. If anything looks wrong, reply and we’ll sort it out.</p>
    <p style="${P}">The ${B.name} team</p>`
  return { subject: `Your ${B.name} receipt`, html: layout({ preheader: `Receipt for ${what}`, body, unsubscribe: null, brand: B.id }) }
}
