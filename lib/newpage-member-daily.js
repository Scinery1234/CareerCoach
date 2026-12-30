// The members' daily emails: one a day for their four weeks, following the Program in their
// app (content/program-content.js) and what they've ticked off, then three emails to keep
// them going. Day 0 is the day their plan started (joining, or their first check-in). People who
// joined the program for a start date get day 1 on that date, so each week's email lands on the
// day the week starts in their app.
//   day 1, 8, 15, 22   the week starts: what it's for, what they'll have by the end, its tasks
//   days 2 to 6        one task a day in order, with a reading on days 2 to 4 and a template
//                      after that; a task they've already ticked off points to the next one
//   day 7, 14, 21      the week's reflection question, how many tasks they ticked, next week
//   day 28             the month in one place: their reports, their check-in, the next 30 days
//   day 35, 42, 56     after the four weeks: the weekly review, a check-in, two months on
// No trial or prices: they're members. Every link goes to the right place in their app.
import { PROGRAM } from '../content/program-content.js'
import { QUADRANTS, BURNOUT_SUPPORT, BURNOUT_REMINDER } from '../quiz-logic.js'
import { COMPASS_STEP_NAMES } from './newpage-tools.js'
import { brandOf, esc, layout, P, APP_URL, insightBlock } from './newpage-emails.js'
import { seriesDay } from './newpage-daily.js'
import { isSetStart, sydneyDay } from '../content/start-dates.js'

export const MEMBER_DAYS = 28
export const AFTER_DAYS = [35, 42, 56]
// Which day of their emails a member is on: 1 or more once they've begun.
export const memberDay = (startedAt, now = Date.now()) => (isSetStart(startedAt) ? sydneyDay(now) - sydneyDay(new Date(startedAt).getTime()) + 1 : seriesDay(startedAt, now))
const SOFT = '#F5F7FB', INK = '#15203B', MUTED = '#56607A'
const COACH_NAMES = { career: 'Talk to Skaiy', recovery: 'Open Skaiy’s Recovery focus', action: 'Open Skaiy’s Action focus', exec: 'Open Skaiy’s Executive function focus', charge: 'Open Reducing the charge', cbt: 'Open Skaiy’s CBT focus', clarity: 'Open Skaiy’s Clarity compass focus' }
const TOOL_OPEN = { compass: 'Open the Compass', planner: 'Open your planner', report: 'Create your Career Direction Report', progress: 'Create your Progress Report', session: 'Book your session', brief: 'Fill in your session brief' }

// Which task (by index) and extra a weekday covers. Days 2 to 6 take the tasks in order;
// day 6 takes any left over. Readings go with days 2 to 4, templates with days 5 and 6.
export function dayPlan(week, dow) {
  const k = dow - 2
  const n = week.tasks.length
  const tasks = k < 4 ? (k < n ? [k] : []) : Array.from({ length: Math.max(0, n - 4) }, (_, i) => 4 + i)
  return { tasks, lesson: k < 3 ? week.lessons[k] || null : null, template: k >= 3 ? week.templates[k - 3] || null : null }
}

// What a member email covers on a day, for the subject and the personal line.
export function memberTopic(quadrant, day) {
  const weeks = PROGRAM[quadrant]
  if (!weeks) return null
  if (AFTER_DAYS.includes(day)) return { kind: 'after', subject: { 35: 'Keep your weekly review going', 42: 'Six weeks on: where are you now?', 56: 'Two months on' }[day], about: 'keeping going after the four weeks' }
  if (day < 1 || day > MEMBER_DAYS) return null
  const wi = Math.min(3, Math.ceil(day / 7) - 1), dow = ((day - 1) % 7) + 1
  const w = weeks[wi]
  if (day === MEMBER_DAYS) return { kind: 'end', week: wi, subject: 'Your four weeks: look how far you’ve come', about: 'the end of the four weeks and the next 30 days' }
  if (dow === 1) return { kind: 'week', week: wi, subject: `Week ${wi + 1}: ${w.title}`, about: w.goal }
  if (dow === 7) return { kind: 'reflect', week: wi, subject: `Week ${wi + 1} done: one question`, about: w.reflect }
  const plan = dayPlan(w, dow)
  const first = w.tasks[plan.tasks[0]]
  return { kind: 'day', week: wi, dow, plan, subject: first ? `Today: ${shortTask(first.text)}` : `Week ${wi + 1}: catch up`, about: first ? first.text : 'catching up on the week' }
}

// A task's first sentence, trimmed for a subject line.
const shortTask = t => { const s = String(t).split(/(?<=[.:])\s/)[0].replace(/[.:]$/, ''); return s.length > 60 ? s.slice(0, 57).replace(/\s+\S*$/, '') + '…' : s }

const para = t => `<p style="${P}">${t}</p>`
const box = inner => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background-color:${SOFT};border-radius:12px;padding:14px 18px;font-size:15px;line-height:1.55;color:${INK}">${inner}</td></tr></table>`
const link = (B, href, label) => `<a href="${href}" style="color:${B.link || INK};font-weight:700">${esc(label)} →</a>`
const button = (B, href, label) => `<a href="${href}" style="display:inline-block;background-color:${B.spark || INK};color:${B.id === 'dwl' ? '#141210' : '#FFFFFF'};text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:10px;margin:0 0 18px">${esc(label)}</a>`

// Where a task opens in the app.
function taskLink(B, t) {
  const app = APP_URL(B.id)
  if (t.tool) return { href: `${app}#tools/${t.tool}`, label: TOOL_OPEN[t.tool] || 'Open it in the app' }
  if (t.coach) return { href: `${app}#coach`, label: COACH_NAMES[t.coach] || 'Talk to Skaiy' }
  return { href: `${app}#plan`, label: 'Tick it off in your Program' }
}

function compassLine(progress) {
  if (!progress) return ''
  if (progress.compassDone) return 'You’ve finished the Compass, so Skaiy already knows your values, North Star and plan.'
  if (progress.compassStep == null) return 'You haven’t opened the Compass yet. It starts with Values, and saves as you go.'
  return `You’re on step ${progress.compassStep + 1} of ${COMPASS_STEP_NAMES.length} in the Compass: ${COMPASS_STEP_NAMES[progress.compassStep]}.`
}

// progress: { done: Set of 'week:step' ticked in the Program, compassStep, compassDone, openTasks, dueToday }
export function memberDailyEmail({ day, quadrant, name, progress = {}, personalLine = '', unsubscribe = null, brand, severeBurnout = false, gettingStarted = '' }) {
  const B = brandOf(brand)
  const T = memberTopic(quadrant, day)
  if (!T) return null
  const weeks = PROGRAM[quadrant]
  const app = APP_URL(B.id)
  const first = esc((name || '').split(' ')[0]) || 'there'
  const done = progress.done || new Set()
  const isDone = (wi, i) => done.has(`${wi + 1}:${i}`)
  const parts = [para(`Hi ${first},`)]
  if (personalLine) parts.push(para(esc(personalLine)))
  // Severe burnout on their quiz or check-in: real help comes before the Program.
  if (severeBurnout && day === 1) parts.push(box(`<b>First, look after yourself.</b> Your answers show a lot of burnout. ${esc(BURNOUT_SUPPORT)}`))
  if (severeBurnout && (day === 7 || day === 14)) parts.push(box(esc(BURNOUT_REMINDER)))

  if (T.kind === 'week') {
    const w = weeks[T.week]
    parts.push(para(`Week ${T.week + 1} of your ${esc(QUADRANTS[quadrant].name)} program starts today: <b>${esc(w.title)}</b>.`))
    parts.push(para(esc(w.goal)))
    parts.push(para('By the end of the week you’ll have:'))
    parts.push(`<ul style="margin:0 0 16px;padding-left:20px">${w.deliverables.map(d => `<li style="font-size:15px;line-height:1.5;margin:0 0 5px;color:${INK}">${esc(d)}</li>`).join('')}</ul>`)
    parts.push(para(`There are ${w.tasks.length} tasks this week, about ${Math.round(w.tasks.reduce((n, t) => n + (t.minutes || 0), 0) / 5) * 5} minutes in all. We’ll take you through them one a day, starting tomorrow.`))
    if (w.tool === 'compass') parts.push(box(`This is your Compass week. ${esc(compassLine(progress))}`))
    parts.push(button(B, `${app}#plan`, 'Open this week'))
  } else if (T.kind === 'day') {
    const w = weeks[T.week]
    const todays = T.plan.tasks
    const open = todays.filter(i => !isDone(T.week, i))
    if (todays.length && !open.length) {
      // Already done: say so, and point to the next task they haven't ticked.
      const next = w.tasks.findIndex((_, i) => !isDone(T.week, i))
      parts.push(para(`Today’s task was “${esc(shortTask(w.tasks[todays[0]].text))}”, and you’ve already ticked it off. Nice work.`))
      if (next >= 0) {
        const t = w.tasks[next], L = taskLink(B, t)
        parts.push(box(`<b>Next on your list:</b> ${esc(t.text)}<br><span style="color:${MUTED}">About ${t.minutes} minutes.</span><br>${link(B, L.href, L.label)}`))
      } else parts.push(para('In fact, you’ve done every task this week. Take the rest of it easy, or read ahead in your Program.'))
    } else if (todays.length) {
      parts.push(para(todays.length > 1 ? 'Today, the last tasks of the week:' : 'Today’s task:'))
      for (const i of todays) {
        const t = w.tasks[i], L = taskLink(B, t)
        parts.push(box(`${isDone(T.week, i) ? '<b>Done:</b> ' : ''}${esc(t.text)}<br><span style="color:${MUTED}">About ${t.minutes} minutes.</span>${t.tool === 'compass' && compassLine(progress) ? `<br><span style="color:${MUTED}">${esc(compassLine(progress))}</span>` : ''}${t.tool === 'planner' && progress.dueToday ? `<br><span style="color:${MUTED}">You have ${progress.dueToday} due today in your planner.</span>` : ''}<br>${link(B, L.href, L.label)}`))
      }
      parts.push(para('When it’s done, tick it off in your Program so Skaiy knows.'))
    } else {
      const left = w.tasks.map((t, i) => (isDone(T.week, i) ? null : t)).filter(Boolean)
      parts.push(para(left.length ? `No new task today. A good day to catch up: you have ${left.length} left this week.` : 'No new task today, and you’ve done everything this week. Well done.'))
      if (left.length) parts.push(box(`${esc(left[0].text)}<br>${link(B, `${app}#plan`, 'Open this week')}`))
    }
    if (T.plan.lesson) parts.push(para(`<b>Today’s reading:</b> ${esc(T.plan.lesson.title)}, ${T.plan.lesson.minutes} minutes. ${link(B, `${app}#lesson/${T.plan.lesson.id}`, 'Read it')}`))
    if (T.plan.template) parts.push(para(`<b>A template to help:</b> “${esc(T.plan.template.title)}”, under this week in your Program. Copy it and fill it in.`))
    const insight = insightBlock(quadrant, day, B)
    if (insight) parts.push(insight)
  } else if (T.kind === 'reflect') {
    const w = weeks[T.week]
    const ticked = w.tasks.filter((_, i) => isDone(T.week, i)).length
    parts.push(para(`That’s week ${T.week + 1} done. You ticked off ${ticked} of ${w.tasks.length} tasks.${ticked < w.tasks.length ? ' Whatever you did counts, and you can still come back to the rest.' : ' Every one of them. That’s brilliant.'}`))
    parts.push(box(`<b>One question to sit with:</b> ${esc(w.reflect)}<br><span style="color:${MUTED}">Talk it through with Skaiy, or hit reply and tell us. A real person reads every reply.</span><br>${link(B, `${app}#coach`, 'Talk to Skaiy')}`))
    const next = weeks[T.week + 1]
    if (next) parts.push(para(`Tomorrow, week ${T.week + 2} starts: <b>${esc(next.title)}</b>.`))
  } else if (T.kind === 'end') {
    const total = weeks.reduce((n, w) => n + w.tasks.length, 0)
    const ticked = weeks.reduce((n, w, wi) => n + w.tasks.filter((_, i) => isDone(wi, i)).length, 0)
    parts.push(para(`That’s your four weeks. You ticked off ${ticked} of ${total} tasks in your Program.`))
    parts.push(para('Three things to finish the month well:'))
    parts.push(`<ol style="margin:0 0 16px;padding-left:20px">${[
      `Retake your check-in and see where your dot has moved. ${link(B, `${app}#today`, 'Check in')}`,
      `Create your Progress Report: what you did, what changed, and your next 30 days. ${link(B, `${app}#tools/progress`, 'Create it')}`,
      `Put your next three steps in your planner, with dates. ${link(B, `${app}#tools/planner`, 'Open your planner')}`
    ].map(x => `<li style="font-size:15px;line-height:1.55;margin:0 0 8px;color:${INK}">${x}</li>`).join('')}</ol>`)
    parts.push(para('Skaiy remembers everything from this month, so you can pick up any time.'))
  } else {
    const lines = {
      35: ['A week after your four weeks, the habit that keeps things moving is a 20-minute weekly review: what’s moving, what’s stuck, and what’s next?', `Put it in your planner at the same time each week, like a meeting with yourself. ${link(B, `${app}#tools/planner`, 'Open your planner')}`],
      42: ['It’s been six weeks since your plan started. It’s worth checking in again: your energy and direction may well have shifted.', `${link(B, `${app}#today`, 'Retake your check-in')} If your result has changed, ask Skaiy what the next step looks like from here.`],
      56: ['Two months on. However things are going, Skaiy still remembers what you’ve worked out: your values, your North Star and your plan.', `If you’ve stalled, tell Skaiy where you’re at and it will help you find the smallest next step. ${link(B, `${app}#coach`, 'Talk to Skaiy')}`, 'And if something has changed for you, hit reply and tell us. We’d love to hear.']
    }[day]
    for (const l of lines) parts.push(para(l))
    const insight = insightBlock(quadrant, day, B)
    if (insight) parts.push(insight)
  }

  // In their first week, a short "Getting started" box (lib/newpage-onboarding.js) instead of a second email.
  if (gettingStarted) parts.push(gettingStarted)
  parts.push(para('Go gently,<br>The ' + esc(B.name) + ' team'))
  return { subject: T.subject, html: layout({ preheader: String(T.about).slice(0, 140), body: parts.join('\n'), unsubscribe, brand: B.id }) }
}

// The facts the personal line is written from, for a member.
export function memberLineFacts({ quadrant, day, answers = {}, personal = {}, compass = '', progress = {} }) {
  const T = memberTopic(quadrant, day)
  const weeks = PROGRAM[quadrant] || []
  const wi = T?.week ?? 3
  const ticked = (weeks[wi]?.tasks || []).filter((_, i) => progress.done?.has(`${wi + 1}:${i}`)).length
  return [
    `Their result: ${QUADRANTS[quadrant]?.name}`,
    day <= MEMBER_DAYS ? `Day ${day} of their 4-week program, week ${wi + 1}: ${weeks[wi]?.title}` : `Day ${day}, after their 4-week program`,
    `Today's email: "${T?.subject}". It is about: ${String(T?.about || '').slice(0, 300)}`,
    day <= MEMBER_DAYS ? `Tasks ticked off this week so far: ${ticked} of ${weeks[wi]?.tasks.length}` : '',
    compass ? `Their Compass so far: ${String(compass).slice(0, 600)}` : '',
    progress.openTasks ? `Open tasks in their planner: ${progress.openTasks}` : '',
    answers.sit ? `Their situation: ${answers.sit}` : '',
    personal.block ? `What they said is most in the way: ${personal.block}` : ''
  ].filter(Boolean).join('\n')
}

// The member email due today, if any: the day of their four weeks, or the latest
// after-email reached and not yet sent. Never a backlog.
export function memberDueDay(days, sentKinds) {
  if (days >= 1 && days <= MEMBER_DAYS) return sentKinds.has(`daily-${days}`) ? null : days
  const due = AFTER_DAYS.filter(d => d <= days && days < d + 7 && !sentKinds.has(`daily-${d}`))
  return due.length ? due[due.length - 1] : null
}
