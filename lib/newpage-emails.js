// AI Career Coach quiz emails: the plan email (sent straight away) and the 6-week
// follow-up series (sent by api/newpage/followups.js). Signed by your coach.
import { QUADRANTS, planTweaks, score, BLOCKERS, BLOCKER_TIPS } from '../quiz-logic.js'
import { aiccUrl, DWL_URL } from './site-url.js'
import { insightFor, INSIGHT_LABELS } from '../content/insights.js'
import { nextStart, startDate, startLabel } from '../content/start-dates.js'
import { PRICE } from './newpage-pricing.js'

const BASE = aiccUrl
// The old quiz, scholarship and call pages are gone; everything starts at the landing page or join.
export const QUIZ_URL = () => `${BASE()}/`
export const unsubscribeUrl = (token, brand) => `${brandOf(brand).base()}/api/newpage/unsubscribe?t=${encodeURIComponent(token)}`

// The two front doors. Do With Life (dowithlife.com) runs on the same app and accounts,
// with its own join and app pages on dowithlife.com. Its quiz emails offer the four-week program
// (`program`); AI Career Coach's offer the membership's free trial.
export const BRANDS = {
  aicc: { id: 'aicc', name: 'AI Career Coach', by: 'by Purposefields', base: BASE, quiz: () => `${BASE()}/`, join: () => `${BASE()}/join`, bg: '#F5F7FB', card: '#FFFFFF', line: '#DCE3EE', ink: '#15203B', muted: '#56607A', mark: '#D4F36B', head: "'Familjen Grotesk',Helvetica,Arial,sans-serif", body: 'Figtree,Helvetica,Arial,sans-serif', host: 'aicareercoach.net' },
  dwl: { id: 'dwl', name: 'Do With Life', by: 'Career exploration', base: () => DWL_URL, quiz: () => 'https://dowithlife.com/quiz', join: () => 'https://dowithlife.com/join', program: 'https://program.dowithlife.com/', bg: '#FBF6F1', card: '#FFFFFF', line: '#ECE6DF', ink: '#141210', muted: '#574F47', mark: '#FFE2C9', spark: '#FF6A13', link: '#C2410C', quad: { recharge: '#C9B8FF', explore: '#9FDCF7', unstick: '#FFC98A', launch: '#A8DDB9' }, head: 'Archivo,Helvetica,Arial,sans-serif', body: 'Inter,Helvetica,Arial,sans-serif', host: 'dowithlife.com' }
}
export const brandOf = id => BRANDS[id] || BRANDS.aicc
// The brand of the site a request came in on: dowithlife.com is Do With Life, everything else AI Career Coach.
export const brandOfReq = req => (/(^|\.)dowithlife\.com$/i.test(String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(':')[0]) ? 'dwl' : 'aicc')
// The site a request came from, only when it is one of the two live sites (never a preview or localhost).
export const siteOfReq = req => {
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(':')[0].toLowerCase()
  return /(^|\.)dowithlife\.com$/.test(host) ? 'dwl' : /(^|\.)aicareercoach\.net$/.test(host) ? 'aicc' : null
}
// A member's emails come from the site they use: when they use the other one, their brand follows.
export async function followSite(supabase, member, req) {
  const site = siteOfReq(req)
  if (!site || !member?.id || member.source === 'demo' || cleanBrand(member.brand) === site && member.brand) return member
  await supabase.from('newpage_members').update({ brand: site }).eq('id', member.id)
  return { ...member, brand: site }
}
// A stored brand, cleaned: only the two we know.
export const cleanBrand = v => (v === 'dwl' ? 'dwl' : 'aicc')

// Who a brand's emails come from. Do With Life sends from DWL_FROM_EMAIL (e.g. hello@dowithlife.com,
// a domain that must be verified in the same Resend account as RESEND_API_KEY) and falls back to FROM_EMAIL.
export function brandFrom(brand) {
  const B = brand && typeof brand === 'object' ? brand : brandOf(brand)
  if (B.id === 'dwl') return `${B.name} <${process.env.DWL_FROM_EMAIL || process.env.FROM_EMAIL}>`
  return `${process.env.FROM_NAME || B.name} <${process.env.FROM_EMAIL}>`
}

// Days after the quiz on which follow-ups go out.
export const FOLLOWUP_DAYS = [2, 5, 7, 14, 21, 28, 35, 42]

// The follow-up due for a lead `days` days after the quiz: the latest
// scheduled day already reached that hasn't been sent yet. A missed cron run
// sends only the most recent email, never a backlog.
export function dueDay(days, lastSent, list = FOLLOWUP_DAYS) {
  const due = list.filter(d => d <= days && d > (lastSent || 0))
  return due.length ? due[due.length - 1] : null
}

// Real client stories (with permission) for the day-21 email, by quadrant.
// Day 21 is skipped for any quadrant without a story.
export const CLIENT_STORIES = {}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

export const P = 'margin:0 0 14px;font-size:16px;line-height:1.6;color:#15203B'

// The templates are written in the AI Career Coach palette. For Do With Life, swap each colour for
// its Do With Life match, and make links and buttons spark orange.
const DWL_SWAP = { '#15203B': '#141210', '#56607A': '#574F47', '#F5F7FB': '#FBF6F1', '#DCE3EE': '#ECE6DF', '#D4F36B': '#FFE2C9' }
function restyle(body, B) {
  if (B.id !== 'dwl') return body
  let out = body.replace(/#(15203B|56607A|F5F7FB|DCE3EE|D4F36B)\b/gi, c => DWL_SWAP[c.toUpperCase()])
  // Buttons (dark background, white text) become spark orange with dark text.
  out = out.replace(/background:#141210;color:#FFFFFF/g, `background:${B.spark};color:#141210`)
  // Plain links get the Do With Life link colour.
  return out.replace(/<a href="([^"]*)">/g, `<a href="$1" style="color:${B.link}">`)
}

export function layout({ preheader, body, unsubscribe, brand }) {
  const B = brandOf(brand)
  body = restyle(body, B)
  return `<!DOCTYPE html><html lang="en-AU"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${B.name}</title>${B.id === 'dwl' ? '<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@700;800&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">' : ''}<meta name="color-scheme" content="light only"></head>
<body style="margin:0;padding:0;background:${B.bg}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${B.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:${B.card};border:1px solid ${B.line};border-radius:14px;font-family:${B.body};color:${B.ink}">
<tr><td style="padding:22px 28px 6px;border-bottom:${B.id === 'dwl' ? `3px solid ${B.spark}` : `1px solid ${B.line}`}">
<span style="font-family:${B.head};font-weight:${B.id === 'dwl' ? 800 : 700};font-size:20px;letter-spacing:-0.3px">${B.name}</span>
${B.id === 'dwl' ? '' : `<span style="font-size:12px;color:${B.muted};letter-spacing:1px;text-transform:uppercase;margin-left:8px">${B.by}</span>`}
</td></tr>
<tr><td style="padding:24px 28px 8px">${body}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid ${B.line};font-size:12px;line-height:1.6;color:${B.muted}">
Coaching, not therapy. In crisis? Call your local emergency number, or find a helpline at findahelpline.com.<br>
${B.id === 'dwl' ? 'Do With Life is by Purposefields' : 'Purposefields · Career coaching'} · Online${unsubscribe ? ` · <a href="${unsubscribe}" style="color:${B.muted}">Unsubscribe</a>` : ''}
</td></tr></table></td></tr></table></body></html>`
}

const hl = (text, color) => `<span style="background:linear-gradient(transparent 55%,${color} 55%,${color} 92%,transparent 92%)">${esc(text)}</span>`
export const button = (href, label) => `<a href="${href}" style="display:inline-block;background:#15203B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px;margin:6px 0 16px">${esc(label)}</a>`

// ── The quiz plan email ──────────────────────────────────────────
// Written like a short letter to someone who has just learned where they are, often tired
// or unsure: what the result means, one thing to do this week, the four weeks once, and
// (unless they're struggling) one quiet invitation at the end. Only styles Gmail keeps:
// solid colours, tables, no fonts it must download to make sense, nothing rotated.
// Colours are the AI Career Coach palette; layout() swaps them for Do With Life.
const SOFT = '#F5F7FB', LINE = '#DCE3EE', INK = '#15203B', MUTED = '#56607A'
const label = (t, color = MUTED) => `<p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${color}">${esc(t)}</p>`
const pill = (t, bg) => `<span style="display:inline-block;background-color:${bg};color:#141210;font-weight:700;padding:1px 9px;border-radius:6px">${esc(t)}</span>`

// How the paid tools help with each result, in the order the weeks use them.
export const HELP_BY_QUADRANT = {
  recharge: {
    head: 'Recharge with someone in your corner',
    points: [
      ['Skaiy’s Recovery focus', 'a calm place to talk through how you’re really going, any time of day or night.'],
      ['Reducing the charge', 'when a worry feels heavy, a short guided conversation for the feeling itself. Rate it from 1 to 10, make some room for it, and rate it again at the end. Made for week 2.'],
      ['The Compass', 'when you’re ready, short steps through your values, who you are and your North Star, saved as you go. Made for week 4.'],
      ['Your planner', 'keeps your daily reset in your calendar and reminds you, so it doesn’t rely on willpower.']
    ]
  },
  explore: {
    head: 'Turn your ideas into a direction, faster',
    points: [
      ['The Compass', 'ten short steps from your values and strengths to ideas, a choice and a plan. It does weeks 1 to 3 with you.'],
      ['Mix ideas', 'the Compass mixes what you know, what you do well and what you love into career ideas you might not have thought of.'],
      ['Skaiy’s Clarity compass focus', 'for when you’re torn between two options. It asks the questions and never tells you what to choose.'],
      ['Your planner', 'schedules every coffee chat and experiment, and reminds you.']
    ]
  },
  unstick: {
    head: 'Stop putting it off, with help',
    points: [
      ['Skaiy’s Action focus', 'finds what’s underneath the avoidance and your smallest next step, without judgement.'],
      ['Skaiy’s Executive function focus', 'tip out everything in your head, in any order, and get back steps small enough to start.'],
      ['The Compass', 'your values, who you are and your North Star, so your goal has a reason behind it. Made for week 2.'],
      ['Your planner', 'holds your blocks and emails you a reminder each morning.']
    ]
  },
  launch: {
    head: 'Make the move, and make it the right one',
    points: [
      ['The Compass', 'checks your direction against your values, your North Star and what you need from work, then plans your first steps. Made for week 1.'],
      ['Skaiy, your AI coach', 'helps you plan who to talk to and what to ask, then makes sense of what you learn.'],
      ['Skaiy’s Clarity compass focus', 'takes you through a hard decision one question at a time, and never tells you what to choose.'],
      ['Your Career Direction Report', 'puts your values, direction and plan on one page when you’re done.']
    ]
  }
}

export function weekList(Q, B, mode) {
  return Q.weeks.map((w, i) => `
    <tr><td style="padding:${i ? 18 : 4}px 0 0">
      <p style="margin:0 0 4px;font-family:${B.head};font-weight:700;font-size:16px;color:${INK}">Week ${i + 1}: ${esc(w.title)}${i === 0 ? `<span style="font-family:${B.body};font-size:13px;font-weight:600;color:${B.link || MUTED}"> &nbsp;· this week</span>` : ''}</p>
      <p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:${MUTED}">${esc(w.why)}</p>
      <ol style="margin:0;padding-left:20px">${w.steps.map(s => `<li style="font-size:15px;line-height:1.55;margin:0 0 6px;color:${INK}">${esc(s)}</li>`).join('')}</ol>
      ${mode !== 'quiet' && w.withNewPage ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 0"><tr><td style="background-color:${SOFT};border-radius:10px;padding:10px 14px;font-size:14px;line-height:1.5;color:${INK}"><b>${mode === 'member' ? 'In your app this week:' : `How ${esc(B.name)} helps:`}</b> ${esc(w.withNewPage)}</td></tr></table>` : ''}
    </td></tr>`).join('')
}

// The four-week program, in a box: the one offer in a Do With Life email to someone who hasn't joined.
// No "was" price here, because people open emails long after they're sent.
export function programBox(B) {
  const points = ['A 60-minute session with a human coach, who looks at your plan first', 'Skaiy, our AI coach, whenever you’re stuck', 'The Compass and the planner, included']
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 20px"><tr><td style="border:2px solid ${B.spark || INK};border-radius:14px;padding:22px 22px 20px">
    <p style="margin:0 0 10px;font-family:${B.head};font-weight:800;font-size:21px;line-height:1.25;color:${INK}">Do your four weeks with a human coach</p>
    <p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:${INK}">You can do this plan on your own. The program gives you more help:</p>
    <ul style="margin:0 0 14px;padding-left:20px">${points.map(t => `<li style="font-size:15px;line-height:1.55;margin:0 0 7px;color:${INK}">${esc(t)}</li>`).join('')}</ul>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:${INK}"><b>$${PRICE.programCents / 100} for four weeks. Full refund in the first 7 days.</b></p>
    <a href="${B.program}" style="display:inline-block;background-color:${B.spark || INK};color:#141210;text-decoration:none;font-weight:700;font-size:16px;padding:14px 24px;border-radius:10px">See the program</a>
    <p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">Just want Skaiy and the tools? <a href="${B.join()}" style="color:${MUTED}">They’re $${PRICE.toolsCents / 100} a month</a>.</p>
  </td></tr></table>`
}

// Right under the first step: the program, or the trial, in one line.
function trialNudge(B) {
  if (B.program) return `<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:${INK}"><b>Want help with it?</b> Do these four weeks with Skaiy and a session with a human coach. Next start: ${esc(startDate(nextStart()))}. <a href="${B.program}" style="color:${B.link || INK};font-weight:700">See the program →</a></p>`
  return `<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:${INK}"><b>Want help with it?</b> Skaiy, your AI coach, and the Compass walk you through every step of this plan. <a href="${B.join()}" style="color:${B.link || INK};font-weight:700">Try ${esc(B.name)} free for 7 days →</a></p>`
}

// For people who aren't members: anyone can book a session with a human coach on /book.
// One insight (a true story, research, a model, an activity, a number or a quote), in a
// quiet box with its source, for roughly every second email. See content/insights.js.
export function insightBlock(quadrant, day, brand) {
  const I = insightFor(quadrant, day)
  if (!I) return ''
  const B = brand && typeof brand === 'object' ? brand : brandOf(brand)
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="border-left:4px solid ${B.spark || INK};background-color:${SOFT};border-radius:0 12px 12px 0;padding:14px 18px">
    <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${B.link || MUTED}">${esc(INSIGHT_LABELS[I.kind] || 'Worth knowing')}</p>
    <p style="margin:0 0 8px;font-size:15px;line-height:1.55;color:${INK}">${esc(I.text)}</p>
    <p style="margin:0;font-size:12.5px;line-height:1.4;color:${MUTED}">${esc(I.source)}</p>
  </td></tr></table>`
}

const bookUrl = B => `${B.base()}/book`
export function bookLine(B) {
  return `<p style="${P}">Want to talk it through with a person? <a href="${bookUrl(B)}" style="color:${B.link || INK}">Book a 60-minute online session with a human career coach</a>. It’s $150, and you don’t need to be a member.</p>`
}

function invitation(B, quadrant, introCall) {
  if (B.program) return programBox(B)
  const H = HELP_BY_QUADRANT[quadrant] || HELP_BY_QUADRANT.explore
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:28px 0 20px"><tr><td style="border:2px solid ${B.spark || INK};border-radius:14px;padding:22px 22px 20px">
    <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${B.link || MUTED}">Free for 7 days</p>
    <p style="margin:0 0 12px;font-family:${B.head};font-weight:800;font-size:21px;line-height:1.25;color:${INK}">${esc(H.head)}</p>
    <p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:${INK}">You can do this plan on your own. It’s quicker, and easier to keep going, with ${esc(B.name)}:</p>
    <ul style="margin:0 0 16px;padding-left:20px">${H.points.map(([k, v]) => `<li style="font-size:15px;line-height:1.55;margin:0 0 7px;color:${INK}"><b>${esc(k)}</b>: ${esc(v)}</li>`).join('')}</ul>
    <a href="${B.join()}" style="display:inline-block;background-color:${B.spark || INK};color:${B.id === 'dwl' ? '#141210' : '#FFFFFF'};text-decoration:none;font-weight:700;font-size:16px;padding:14px 24px;border-radius:10px">Start your free 7 days</a>
    <p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:${MUTED}">Nothing to pay today. Then $25 a month, and you can cancel any time.</p>
  </td></tr></table>`
}

// Members already have all of it: just point them at the app.
function memberNote(B) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px"><tr><td style="background-color:${SOFT};border-radius:12px;padding:14px 18px">
    <p style="margin:0 0 10px;font-size:15px;line-height:1.55;color:${INK}">You’re a member, so Skaiy and the Compass are ready for every step of this plan.</p>
    <a href="${APP_URL(B.id)}" style="display:inline-block;background-color:${B.spark || INK};color:${B.id === 'dwl' ? '#141210' : '#FFFFFF'};text-decoration:none;font-weight:700;font-size:15px;padding:11px 20px;border-radius:10px">Open your app</a>
  </td></tr></table>`
}

function supportBlock(B) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 20px"><tr><td style="background-color:${SOFT};border-radius:14px;padding:18px 20px">
    ${label('Please go easy on yourself', INK)}
    <p style="margin:0 0 8px;font-size:15px;line-height:1.6;color:${INK}">You said work has been really hard lately. This plan can wait. If things feel heavy, talking to someone helps: your GP, a counsellor, or a helpline near you at <a href="https://findahelpline.com" style="color:${B.link || INK}">findahelpline.com</a>, any time.</p>
    <p style="margin:0;font-size:15px;line-height:1.6;color:${INK}">In Australia, Lifeline is on 13 11 14, day or night.</p>
  </td></tr></table>`
}

// What the quiz just worked out for them, first in the email: it's what they asked us to send.
function madeBlock(made, B) {
  if (!made) return ''
  const title = `What ${made.company || 'this employer'} wants most${made.role ? `: ${made.role}` : ''}`
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 24px"><tr><td style="background-color:${SOFT};border-radius:14px;padding:18px 20px">
    <p style="margin:0 0 12px;font-family:${B.head};font-weight:700;font-size:19px;line-height:1.3;color:${INK}">${esc(title)}</p>
    ${made.wants.map((w, i) => `<p style="margin:0 0 10px;font-size:16px;line-height:1.5;color:${INK}"><b>${i + 1}. ${esc(w.want)}</b>${w.why ? `<br>${esc(w.why)}` : ''}</p>`).join('')}
    <p style="margin:0 0 6px;font-size:15px;line-height:1.55;color:${INK}">Show all three in the top half of page one of your resume, and in your cover letter if you send one. The resume writer can do that from your own work history.</p>
    <p style="margin:0;font-size:15px;line-height:1.55"><a href="${B.base()}/try" style="color:${B.link || INK};font-weight:700">Build my resume for this job</a></p>
  </td></tr></table>`
}

export function planEmail({ made = null, name, quadrant, answers, personal, introCall, token, struggling = false, member = false, daily = false, brand, tz = DEFAULT_TZ }) {
  const B = brandOf(brand)
  const Q = QUADRANTS[quadrant]
  const first = esc((name || '').split(' ')[0]) || 'there'
  // At most two, and a burnout note always makes the cut.
  const all = planTweaks(answers || {}, personal || {}, { ...score(answers || {}), quadrant })
  const tweaks = all.slice(0, 2) // burnout, if any, is already first
  // Recharge means running low: wellbeing first, and the membership mentioned once, at the end.
  const calm = struggling || quadrant === 'recharge'
  // When running low, the burnout note comes straight after the result, before anything to do.
  const notes = tweaks.length ? `<p style="${P}">From your answers${calm ? '' : ', ' + (tweaks.length > 1 ? 'two more things' : 'one more thing')}:</p>
    <ul style="margin:0 0 18px;padding-left:20px">${tweaks.map(t => `<li style="font-size:15px;line-height:1.55;margin:0 0 6px;color:${INK}">${esc(t)}</li>`).join('')}</ul>` : ''
  const body = `
    <p style="${P}">Hi ${first},</p>
    ${made ? `<p style="${P}">Here’s what you asked us to send.</p>${madeBlock(made, B)}` : ''}
    <p style="${P}">${made ? 'And your free 4-week plan. Your starting point is' : 'Thanks for taking the quiz. Your result is'} ${pill(Q.name, B.quad?.[quadrant] || Q.color)}. ${esc(Q.tag)}</p>
    <p style="${P}">${esc(Q.meaning)}</p>

    ${calm ? notes : ''}

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 22px"><tr><td style="border:2px solid ${B.spark || INK};border-radius:14px;padding:18px 20px">
      ${label('Your one thing for this week', B.link || INK)}
      <p style="margin:0 0 10px;font-size:17px;line-height:1.55;color:${INK}">${esc(Q.week1)}</p>
      <p style="margin:0;font-size:13.5px;line-height:1.5;color:${MUTED}">There’s a calendar invite attached for 9am tomorrow, ${esc(tzLabel(tz))}. Move it to whatever time suits you.</p>
    </td></tr></table>

    ${calm ? '' : notes}

    ${calm ? '' : member ? memberNote(B) : trialNudge(B)}

    <p style="margin:26px 0 2px;font-family:${B.head};font-weight:700;font-size:19px;color:${INK}">Your four weeks</p>
    <p style="margin:0 0 6px;font-size:14px;line-height:1.5;color:${MUTED}">${daily ? 'Starting in the next day or two, we’ll send you one short email a day for these four weeks, each with one small thing to do. Here’s the whole plan to keep.' : 'Keep this email. Do one week at a time, and it’s fine to go slower.'}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${weekList(Q, B, calm && !member ? 'quiet' : member ? 'member' : 'lead')}</table>

    ${struggling ? supportBlock(B) : member ? '' : invitation(B, quadrant, introCall)}

    ${struggling || member ? '' : bookLine(B)}

    <p style="${P}">If you hit reply, a real person reads it.</p>
    <p style="${P};margin-bottom:4px">${struggling ? 'Take care,' : 'Go gently,'}</p>
    <p style="${P}">The ${esc(B.name)} team</p>`
  return {
    subject: made ? `What ${made.company || 'that employer'} wants most, and your 4-week plan` : struggling ? `Your ${B.name} result, and a gentle first step` : `${(name || '').split(' ')[0] ? `${(name || '').split(' ')[0]}, your` : 'Your'} ${Q.name} plan, and one thing for this week`,
    html: layout({ preheader: `${Q.tag} Here’s one small thing for this week, and your four-week plan.`, body, unsubscribe: token ? unsubscribeUrl(token, B.id) : null, brand: B.id }),
    ics: weekOneICS(Q, new Date(), B, tz)
  }
}

// The person's own time zone, from their browser. Anything unknown falls back to Sydney.
export const DEFAULT_TZ = 'Australia/Sydney'
export function cleanTz(tz) {
  if (typeof tz !== 'string' || tz.length > 64 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+\-]+)*$/.test(tz)) return DEFAULT_TZ
  try { new Intl.DateTimeFormat('en-AU', { timeZone: tz }); return tz } catch { return DEFAULT_TZ }
}

// The UTC instant of a wall-clock time in a time zone (daylight saving included).
function zonedToUtc(y, m, d, hour, minute, tz) {
  const guess = Date.UTC(y, m - 1, d, hour, minute)
  const offsetAt = t => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value]))
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t
  }
  let t = guess - offsetAt(guess)
  t = guess - offsetAt(t) // a second pass settles the days daylight saving changes
  return new Date(t)
}

// How the email names the zone: "Sydney time", "Perth time", "London time".
export function tzLabel(tz) {
  const city = String(cleanTz(tz)).split('/').pop().replace(/_/g, ' ')
  return `${city} time`
}

// A 30-minute slot at 9am tomorrow, in the person's own time zone, for the week-one step.
// Written in UTC ("Z"), which every calendar reads the same way, so daylight saving can't shift it.
export function weekOneICS(Q, now = new Date(), B = BRANDS.aicc, tz = DEFAULT_TZ) {
  tz = cleanTz(tz)
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(now.getTime() + 24 * 60 * 60 * 1000)).split('-').map(Number)
  const utc = t => t.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const start = zonedToUtc(y, m, d, 9, 0, tz)
  const stamp = utc(now)
  const fold = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//Purposefields//${B.name}//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${stamp}-${Math.random().toString(36).slice(2)}@${B.host}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${utc(start)}`,
    `DTEND:${utc(new Date(start.getTime() + 30 * 60 * 1000))}`,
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
    5: ['The thing that weighs most', ['Most people in Recharge are carrying one worry that takes up more room than it should. Next week’s step is naming it, and finding the smallest thing that would make it lighter.', 'If even looking at it brings up dread, Skaiy’s Reducing the charge focus in {product} helps with the feeling first: you rate how strong it is, make some room for it, and rate it again.']],
    7: ['How was week one?', ['One week in. Did your reset stick, even a little?', 'Hit reply and tell us in one line. We read every reply.']],
    14: ['Where are you at now?', ['Two weeks on, it’s worth retaking the quiz. It’s one question, and your answer might be different now: {retake}.', 'If you’d like support for the rest of the way, Skaiy is there any time: {join}.']]
  },
  explore: {
    2: ['Your top five', ['Have you written your five values yet? If not, here’s a shortcut: think of a time work felt really good. What was true about it?', 'That’s where your values are hiding.']],
    5: ['Wild ideas welcome', ['Next week is about generating career ideas, and the strange ones are often the most useful.', 'In {product}, the Compass mixes your strengths into ideas, and Skaiy’s Clarity compass focus helps you think through a hard choice between them.']],
    7: ['What surprised you?', ['A week of Explore done. What surprised you about what matters to you?', 'Reply with one line. We’d love to hear it.']],
    14: ['Time to test it', ['Ideas are only half of it. This week you bring your values, strengths and ideas together on one page, then plan three small experiments: one coffee chat, one taster, one close read of what the work involves.', 'Retake the quiz to see if you’ve moved: {retake}. If you’d like help choosing, Skaiy can talk it through with you: {join}.']]
  },
  unstick: {
    2: ['15 minutes', ['Have you done your 15-minute task? If not, shrink it again. “Open a new email” counts.', 'Starting is the hardest part. Everything after is easier.']],
    5: ['It’s not laziness', ['When you know what to do but can’t start, there’s usually something underneath: fear of getting it wrong, too many steps, low energy.', 'Skaiy, the AI coach in {product}, helps you find what it is, without judgement.']],
    7: ['Did you start?', ['One week in. Did the 15-minute task happen? Either answer is fine.', 'Reply and tell us what got in the way, or what helped.']],
    14: ['Small steps add up', ['Two weeks of small steps is more than most people manage. Retake the quiz and see if your answer has changed: {retake}.', 'If you’d like someone in your corner for the next two weeks, Skaiy is there any time: {join}.']]
  },
  launch: {
    2: ['Does it fit your life?', ['Have you checked your direction against what you need from work? Write down the lowest pay you’d accept, the most hours a week, how much stress is okay, and where you’ll work.', 'Then ask: does this direction honour them? Better to find out now than after you’ve made the move.']],
    5: ['Test it for real', ['Next week is about testing your direction in the real world. Think of two people who do the work you’re considering, and ask each for 20 minutes about their work, not for a job.', 'Most people are glad to be asked. Skaiy can help you work out what to ask.']],
    7: ['Is your direction confirmed?', ['A week into Launch. Are you still sure of your direction?', 'Reply with where you’re up to and what’s tripping you up.']],
    14: ['Weigh it up', ['Two weeks in, it’s time to weigh your options against what matters to you, and choose one to go with for the next three months. Retake the quiz to see where you’re at: {retake}.', 'Skaiy’s Clarity compass focus takes you through a hard decision one question at a time, and never tells you what to choose: {join}.']]
  }
}

export const SHARED = {
  28: ['Four weeks on', ['It’s been four weeks since you took the quiz. However far you got with the plan, it’s worth seeing where you are now. Retake it here: {retake}.', 'If you’ve moved, we’d love to hear about it. If you haven’t, that’s useful to know too, and it might be a sign that some support would help. Skaiy is there any time: {join}.']],
  35: ['Want to talk it through?', ['Some decisions are easier with a person. You can book a 60-minute online session with a human career coach, a qualified career counsellor and psychotherapist, for $150: {book}.', 'Skaiy, the AI coach in {product}, is there any time in between, and remembers what you tell it: {join}.']],
  42: ['Should we keep in touch?', ['This is the last email in this series. If you’d like to keep hearing from us now and then, with occasional tips and new resources, just click here: {stay}.', 'Otherwise, no action needed and we’ll stop here. Whatever page you’re on, we hope the next one is a good one.']]
}

// Day 2 adds a tip for whatever they said is most in the way, if they told us.
function blockerLine(day, personal) {
  const tip = day === 2 && BLOCKER_TIPS[personal?.block]
  if (!tip) return ''
  const label = BLOCKERS.find(b => b.v === personal.block).l.toLowerCase()
  return `<p style="${P}">You said ${esc(label)} is most in the way right now. ${esc(tip)}</p>`
}

export function followupEmail({ day, quadrant, name, token, stayUrl, personal = {}, member = false, brand }) {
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
    join: member ? `<a href="${APP_URL(B.id)}">open your app</a>` : `<a href="${B.join()}">try it free for 7 days</a>`,
    product: esc(B.name),
    stay: `<a href="${stayUrl || B.quiz()}">yes, keep in touch</a>`,
    book: member ? `<a href="${APP_URL(B.id)}#tools">book it in your app</a>` : `<a href="${bookUrl(B)}">book a session</a>`
  }
  const TOKEN = /\{(retake|join|product|stay|book)\}/g
  const hasBook = paras.some(p => p.includes('{book}'))
  const first = esc((name || '').split(' ')[0]) || 'there'
  const body = `<p style="${P}">Hi ${first},</p>` +
    paras.map(p => `<p style="${P}">${esc(p).replace(TOKEN, (_, k) => links[k])}</p>`).join('') +
    blockerLine(day, personal) +
    insightBlock(quadrant, day, B) +
    (member || hasBook ? '' : bookLine(B)) +
    `<p style="${P}">The ${esc(B.name)} team</p>`
  const words = { retake: 'retake the quiz', join: member ? 'open your app' : 'try it free for 7 days', product: B.name, stay: 'keep in touch', book: member ? 'book it in your app' : 'book a session' }
  const preheader = paras[0].replace(TOKEN, (_, k) => words[k])
  return { subject, html: layout({ preheader, body, unsubscribe: unsubscribeUrl(token, B.id), brand: B.id }) }
}


// ── Member app emails ──────────────────────────────────────────
// The app on the member's own site: dowithlife.com for Do With Life members.
export const APP_URL = brand => `${brandOf(brand).base()}/app`

// Three days before a free trial ends: the date, the amount, and how to stop it.
export function trialEndingEmail({ name, ends, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = ends ? ends.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : 'in three days'
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Your free week of ${B.name} ends ${esc(when)}. After that it’s <b>$25 a month</b>, charged to the card you gave us, until you cancel.</p>
    <p style="${P}">If Skaiy and the tools are earning their keep, there’s nothing to do. If not, cancel in two taps: open the app, go to <b>Me</b>, then <b>Change card or cancel</b>. You keep access to the end of the trial, and you won’t be charged.</p>
    ${button(APP_URL(brand) + '#me', `Open ${B.name}`)}
    <p style="${P}">Either way, thanks for giving it a go. If something didn’t work, reply and tell us.</p>`
  return { subject: `Your free week ends ${when}`, html: layout({ preheader: 'Then it’s $25 a month, or cancel in two taps.', body, unsubscribe: null, brand }) }
}

// A monthly charge failed. Say what to do, without alarm.
export function paymentFailedEmail({ name, until, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = until ? new Date(until).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : null
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">This month’s $25 for ${B.name} didn’t go through. That usually means the card has expired or the bank said no.</p>
    <p style="${P}">To keep Skaiy and the tools, update your card: open the app, go to <b>Me</b>, then <b>Change card or cancel</b>. We’ll try the payment again over the next few days.${when ? ` Your access runs to ${esc(when)} either way.` : ''}</p>
    ${button(APP_URL(brand) + '#me', 'Update my card')}
    <p style="${P}">If you meant to stop, there’s nothing to do: the membership ends when the retries stop, and your memory is kept for 30 days in case you come back.</p>`
  return { subject: `Your ${B.name} payment didn’t go through`, html: layout({ preheader: 'Update your card to keep Skaiy and the tools.', body, unsubscribe: null, brand }) }
}

// They cancelled: when access ends, what is kept, and how to come back.
export function cancelledEmail({ name, until, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = until ? new Date(until).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : 'the end of your current month'
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Your ${B.name} membership is cancelled. You keep everything until <b>${esc(when)}</b>, and nothing more is charged.</p>
    <p style="${P}">After that, Skaiy’s memory of you is kept for 30 days, then moved to the Trash. Rejoin in that time and it all comes back. You can also download or delete it now under <b>Your context</b>.</p>
    ${button(APP_URL(brand), `Open ${B.name}`)}
    <p style="${P}">Changed your mind? Open <b>Me</b>, then <b>Change card or cancel</b>, and choose to keep the membership.</p>
    <p style="${P};font-size:14px;color:#56607A">One question, if you have a moment: what would have made it worth keeping? Just reply to this email.</p>`
  return { subject: 'Your membership is cancelled', html: layout({ preheader: `Access until ${when}. Your memory is kept 30 days.`, body, unsubscribe: null, brand }) }
}

export function memberLoginEmail({ name, link, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Here’s your link to sign in to ${B.name}. It works for 15 minutes.</p>
    ${button(link, `Sign in to ${B.name}`)}
    <p style="${P};font-size:14px;color:#56607A">If the button doesn’t work, copy this address into your browser:<br><span style="word-break:break-all">${esc(link)}</span></p>
    <p style="${P};font-size:14px;color:#56607A">Didn’t ask for this? You can ignore this email. Nothing happens unless the link is opened.</p>`
  return { subject: `Your ${B.name} sign-in link`, html: layout({ preheader: `Your link to sign in to ${B.name}.`, body, unsubscribe: null, brand }) }
}

// startsAt: when their four weeks begin. midway: they already had a program running and have joined again.
export function memberWelcomeEmail({ name, link, hasPlan = false, brand, startsAt = null, midway = false, now = Date.now() }) {
  const B = brandOf(brand)
  const start = startsAt ? new Date(startsAt).getTime() : null
  const soon = !midway && !!start && start > now
  const opening = midway ? 'You’re in for longer, and your plan carries on where you left off.'
    : soon ? `You’re in. Your four weeks start on <b>${esc(startLabel(start))}</b>. You can use Skaiy and the tools now.`
      : 'You’re in, and your four weeks start today.'
  const first = esc((name || '').split(' ')[0]) || 'there'
  const open = link || APP_URL(brand)
  const li = t => `<li style="margin:0 0 8px">${t}</li>`
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Welcome to ${hl(`${B.name}`, '#D4F36B')}. ${opening}</p>
    ${button(open, `Open ${B.name}`)}
    <p style="${P};font-size:14px;color:#56607A">That button signs you straight in on this device for the next 7 days. After that, go to <a href="${APP_URL(brand)}" style="color:#15203B">${esc(APP_URL(brand).replace('https://', ''))}</a>, enter this email and we’ll send you a fresh link. There’s no password.</p>
    <p style="${P}"><b>Your first 15 minutes</b></p>
    <ol style="${P};padding-left:20px">
      ${li(hasPlan ? (soon ? 'Open <b>Program</b> and look through your four weeks. Your plan is already there from your quiz.' : 'Open <b>Today</b> and tick off your first step. Your plan is already there from your quiz.') : 'Open <b>Me</b> and do the 2-minute check-in. It gives you your plan.')}
      ${li('Say hello to <b>Skaiy</b>, your AI Coach, in the Coach tab. Skaiy knows your plan. Try “I don’t know where to start.”')}
      ${li('Look in <b>Tools</b>: a planner, notes, and the Compass to work out your direction.')}
    </ol>
    <p style="${P}"><b>Your 1:1 session with a human coach</b><br>It’s 60 minutes, online, and best in week 2 or 3. Book it in the app under Tools, then “Book a session”. Your coach looks at your plan first.</p>
    <p style="${P}"><b>Good to know</b><br>Skaiy is an AI, and it’s coaching, not therapy. If things ever get heavy, a helpline near you is at findahelpline.com, any time. If you change your mind in the first 7 days, reply to this email for a full refund.</p>
    <p style="${P}">Any questions, just reply. A real person reads every reply.</p>
    <p style="${P}">The ${B.name} team</p>`
  return { subject: `Welcome to ${B.name}. Start here`, html: layout({ preheader: soon ? `You’re in. Your four weeks start ${startDate(start)}.` : 'You’re in. Here’s how to start.', body, unsubscribe: null, brand }) }
}

// Morning reminder: what's on the member's planner today.
export function reminderEmail({ name, items, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const row = t => `<li style="margin:0 0 6px">${t.start ? `<b>${esc(t.start)}</b> ` : ''}${esc(t.title)}${t.overdue ? ' <span style="color:#56607A">(from earlier)</span>' : ''}</li>`
  const body = `
    <p style="${P}">Morning ${first}. Here’s what’s on your ${B.name} planner today:</p>
    <ul style="${P};padding-left:20px">${items.map(row).join('')}</ul>
    ${button(`${APP_URL(brand)}#tools`, 'Open your planner')}
    <p style="${P};font-size:14px;color:#56607A">Don’t want these? Turn reminders off in the planner. They only go to you.</p>`
  return { subject: items.length === 1 ? `1 thing on your ${B.name} list today` : `${items.length} things on your ${B.name} list today`, html: layout({ preheader: items[0].title, body, unsubscribe: null, brand }) }
}

// your coach added a task to a member's list (admin "coach panel"), optionally scheduled.
export function vikTaskEmail({ name, title, due, start, mins, note, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = due ? new Date(`${due}T12:00:00+11:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' }) : ''
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">I’ve added something to your ${B.name} list:</p>
    <p style="${P};padding:12px 14px;background:#F5F7FB;border-radius:10px"><b>${esc(title)}</b>${when ? `<br><span style="color:#56607A">${esc(when)}${start ? ` at ${esc(start)}${mins ? ` for ${mins} minutes` : ''}` : ''}</span>` : ''}</p>
    ${note ? `<p style="${P}">${esc(note)}</p>` : ''}
    ${button(`${APP_URL(brand)}#tools/planner`, 'Open your planner')}
    <p style="${P}">Reply if you’d like to change it.</p>
    <p style="${P}">The ${B.name} team</p>`
  return { subject: `Your coach added a task to your ${B.name} list`, html: layout({ preheader: title, body, unsubscribe: null, brand }) }
}

// Reminders about Skaiy's memory after a membership ends (day 7, 14 and 30).
// `link` opens the memory page (download, delete); `rejoinUrl` is ${B.name} itself.
export function memoryEmail({ name, day, trashDate, link, rejoinUrl, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const when = d => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' })
  const what = 'your chats with Skaiy, the notes Skaiy keeps about you, your work history and your answers about yourself'
  let subject, intro
  if (day === 7) { subject = 'Skaiy still remembers you: 23 days left'; intro = `<p style="${P}">Your ${B.name} membership ended a week ago. Skaiy is still holding ${what}, so if you come back, you pick up where you left off.</p><p style="${P}">On <b>${esc(when(trashDate))}</b> it moves to the Trash.</p>` }
  else if (day === 14) { subject = 'Skaiy’s memory of you: 16 days left'; intro = `<p style="${P}">Two weeks since your membership ended. Skaiy is still holding ${what}.</p><p style="${P}">On <b>${esc(when(trashDate))}</b> it moves to the Trash, where Skaiy can’t use it.</p>` }
  else { subject = 'Skaiy’s memory of you has moved to the Trash'; intro = `<p style="${P}">It’s been 30 days since your membership ended, so ${what} have moved to the Trash. Skaiy can’t use them there.</p><p style="${P}">We keep them in the Trash, encrypted, for 12 months. If you come back to ${B.name} in that time, they’re restored. After 12 months they’re permanently deleted.</p>` }
  const body = `
    <p style="${P}">Hi ${first},</p>
    ${intro}
    ${button(link, 'Download or delete it now')}
    <p style="${P}">You can download a copy, or delete everything straight away, whenever you like. ${day === 30 ? '' : 'Or '}<a href="${esc(rejoinUrl)}">come back to ${B.name}</a> to keep it going.</p>
    <p style="${P};font-size:14px;color:#56607A">Only you can open that link. Please don’t forward this email.</p>
    <p style="${P}">The ${B.name} team</p>`
  return { subject, html: layout({ preheader: subject, body, unsubscribe: null, brand }) }
}

// Welcome for the $25-a-month Skaiy and tools membership. No program weeks, no 1:1.
export function toolsWelcomeEmail({ name, link, hasPlan = false, trialDays = 0, passUntil = null, brand }) {
  const B = brandOf(brand)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const open = link || APP_URL(brand)
  const li = t => `<li style="margin:0 0 8px">${t}</li>`
  const body = `
    <p style="${P}">Hi ${first},</p>
    <p style="${P}">Welcome to ${hl(`${B.name}`, '#D4F36B')}. ${passUntil ? `You have a premium pass: the full membership, free, until ${esc(new Date(passUntil).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' }))}. There’s no card and nothing to pay.` : trialDays ? `Your free ${trialDays === 7 ? 'week' : trialDays + ' days'} has started: everything is open to you, and nothing is charged until it ends. After that it’s $25 a month until you cancel, which you can do in two taps under Me.` : 'Your membership is live, and it renews each month until you cancel.'}</p>
    ${button(open, `Open ${B.name}`)}
    <p style="${P};font-size:14px;color:#56607A">That button signs you straight in on this device for the next 7 days. After that, go to <a href="${APP_URL(brand)}" style="color:#15203B">${esc(APP_URL(brand))}</a> and we’ll email you a link.</p>
    <p style="${P}">When you first open it, a 30-second tour shows you around. Then:</p>
    <p style="${P}"><b>Your first 15 minutes</b></p>
    <ol style="${P};padding-left:20px">
      ${li(`<b>Say hello to Skaiy</b>, your AI coach. Try “I don’t know where to start.” Skaiy remembers what you say, so you never start from scratch. <a href="${open}#coach"><b>Talk to Skaiy →</b></a>`)}
      ${li(`<b>Not sure where you’re heading?</b> Start the Compass: ten short steps from what matters to you to three first steps. <a href="${open}#tools/compass"><b>Start the Compass →</b></a>`)}
      ${li(`<b>Help Skaiy get to know you.</b> Add your work history and choose what a human coach can see, in Your context. <a href="${open}#tools/context"><b>Open Your context →</b></a>`)}
      ${li(hasPlan ? 'Your quiz result is under <b>Me</b>, so Skaiy already knows where you’re starting from.' : `Do the 2-minute check-in under <b>Me</b>, so Skaiy knows where you’re starting from. <a href="${open}#me"><b>Check in →</b></a>`)}
    </ol>
    <p style="${P}">Over your first week we’ll send three short notes on getting the most from Skaiy, the Compass and your tools.</p>
    <p style="${P}"><b>Your membership</b><br>${passUntil ? 'Each month includes 300 messages to Skaiy and unlimited use of everything else, the same as a paid membership. When your pass ends you can join to keep going, and Skaiy remembers you.' : 'Each month includes 300 messages to Skaiy and unlimited use of everything else. Cancel any time from the Me tab; you keep access to the end of the month you’ve paid for.'}</p>
    <p style="${P}"><b>Good to know</b><br>Skaiy is an AI, and it’s coaching, not therapy. If things ever get heavy, a helpline near you is at findahelpline.com, any time. When you want a person in the loop, you can book a 60-minute online session with a human career coach under Tools. Sessions are $150 each, only if you want one.</p>
    <p style="${P}">Any questions, just reply.</p>`
  return { subject: `Welcome to ${B.name}. Start here`, html: layout({ preheader: passUntil ? 'Your premium pass is live. Here’s how to start.' : 'Your membership is live. Here’s how to start.', body, unsubscribe: null, brand }) }
}

// Sunday evening: one line from Skaiy about the week's applications, for members who
// turned it on under Tools, Applications. Never sent unasked.
export function applyCheckinEmail({ name, line, thisWeek, target, brand }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const count = target ? `${thisWeek} of ${target} this week` : `${thisWeek} this week`
  const body = `
    <p style="${P}">Hi ${first}. ${esc(count)}.</p>
    <p style="${P}">${esc(line)}</p>
    ${button(`${APP_URL(brand)}#coach`, 'Talk to Skaiy about this week')}
    <p style="${P};font-size:14px;color:#56607A">You asked for this note. Turn it off any time under Tools, Applications.</p>`
  return { subject: 'Your week in applications', html: layout({ preheader: line, body, unsubscribe: null, brand }) }
}

// A new listing that fits, sent within the hour, for members who asked under Tools,
// Applications. At most three jobs, at most one email every six hours.
export function alertEmail({ name, alerts, brand }) {
  const first = esc((name || '').split(' ')[0]) || 'there'
  const ago = a => { if (!a.posted_at) return ''; const m = Math.max(1, Math.round((Date.now() - new Date(a.posted_at)) / 60000)); return m < 60 ? `posted ${m} minutes ago` : m < 1440 ? `posted ${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? '' : 's'} ago` : 'posted yesterday' }
  const row = a => `<li style="margin:0 0 14px"><b>${esc(a.title)}</b>${a.company ? `, ${esc(a.company)}` : ''}${a.location ? ` · ${esc(a.location)}` : ''}${a.salary ? ` · ${esc(a.salary)}` : ''}<br>
    <span style="color:#56607A;font-size:14px">${esc(ago(a))}</span><br>
    <span style="font-size:15px">${esc(a.fit?.verdict || '')}</span><br>
    <a href="${esc(a.url)}" style="font-size:14px">Open the ad</a> · <a href="${APP_URL(brand)}#today" style="font-size:14px">Tailor your resume</a></li>`
  const top = alerts[0]
  const body = `
    <p style="${P}">${first}, ${alerts.length === 1 ? 'a new job that looks like a fit' : `${alerts.length} new jobs that look like a fit`}, from the summary. The full ad decides.</p>
    <ul style="${P};padding-left:20px;list-style:none">${alerts.map(row).join('')}</ul>
    ${button(`${APP_URL(brand)}#today`, 'See them in the app')}
    <p style="${P};font-size:14px;color:#56607A">Early is the point: these are new today. You asked for these; turn them off any time under Tools, Applications.</p>`
  const subject = `New: ${top.title}${top.company ? ' at ' + top.company : ''}${top.location ? ', ' + top.location : ''}`.slice(0, 120)
  return { subject, html: layout({ preheader: top.fit?.verdict || top.title, body, unsubscribe: null, brand }) }
}
