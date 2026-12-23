// Logic for the AI Career Coach member app, kept apart from the API handlers so it
// can be tested without a database.
import { QUADRANTS, STATEMENTS, FEELINGS, SITUATIONS, score, planTweaks } from '../quiz-logic.js'
import { coachList } from './newpage-coaches.js'
import { cryptoReady } from './newpage-crypto.js'
import { PRICE } from './newpage-pricing.js'
import { demoCaps, isTestDemo, demoNeed, DEMO_NEEDS } from './newpage-demo-config.js'
import { PROGRAM } from '../content/program-content.js'
import { libraryFor } from '../content/program-library.js'
import { cleanEarly } from '../features.js'

const DAY = 24 * 60 * 60 * 1000
export const PROGRAM_WEEKS = 4

// The short guided module a free chat can open, for the two answers a module fits best.
const DEMO_MODULES = { start: ['unstick', ['u1-why', 'u1-fifteen']], recover: ['recharge', ['r1-rest', 'r1-choose']] }
function demoModule(member) {
  const [quadrant, ids] = DEMO_MODULES[demoNeed(member)] || []
  if (!quadrant) return null
  const lessons = PROGRAM[quadrant][0].lessons.filter(l => ids.includes(l.id))
  return { lessons, minutes: lessons.reduce((t, l) => t + l.minutes, 0), card: quadrant === 'unstick' }
}

// Week 1 starts on the day the plan starts. After day 28 the program is
// "complete": the app keeps showing week 4 and says so.
export function programPosition(startedAt, now = Date.now()) {
  const start = new Date(startedAt).getTime()
  const days = Math.max(0, Math.floor((now - start) / DAY))
  const week = Math.min(PROGRAM_WEEKS, Math.floor(days / 7) + 1)
  return { day: days + 1, week, complete: days >= PROGRAM_WEEKS * 7, daysLeft: Math.max(0, PROGRAM_WEEKS * 7 - days) }
}

// Self-check-in: the eight statements are required; situation and feeling
// fall back to neutral values when the member hasn't been asked.
export function cleanCheckin(raw) {
  if (!raw || typeof raw !== 'object') return null
  const out = {}
  for (const s of STATEMENTS) {
    const v = raw[s.key]
    if (!(Number.isInteger(v) && v >= 1 && v <= 4)) return null
    out[s.key] = v
  }
  out.sit = SITUATIONS.some(o => o.v === raw.sit) ? raw.sit : 'other'
  out.feel = Number.isInteger(raw.feel) && raw.feel >= 1 && raw.feel <= FEELINGS.length ? raw.feel : 3
  if (Number.isInteger(raw.sat) && raw.sat >= 1 && raw.sat <= 4) out.sat = raw.sat
  return out
}

// Whole phrases only, so "live in Sydney" and "overdose on coffee" don't trip it, while
// "never wake up" and "better off without me" do.
const CRISIS = [
  'suicide', 'suicidal', 'kill myself', 'end my life', 'take my life', 'want to die', 'wish i was dead', 'wish i were dead',
  'dont want to live(?!\\s+(?:in|at|with|near|on|by|around)\\b)', 'do not want to live(?!\\s+(?:in|at|with|near|on|by|around)\\b)',
  'dont want to be alive', 'no reason to live', 'not worth living', 'better off dead', 'better off without me',
  'never wake up', 'end it all', 'ending it all', 'thinking about ending it',
  'self[- ]?harm', 'hurt myself', 'cut myself', 'cutting myself(?!\\s+off)', 'harm myself', 'starve myself',
  'overdose(?!\\s+on\\s+(?:coffee|caffeine|sugar|chocolate|carbs))'
]
const CRISIS_RE = new RegExp('\\b(?:' + CRISIS.join('|') + ')\\b', 'i')

// Runs on every message the member sends, whatever the model would say.
export function detectCrisis(text) {
  const t = String(text || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/don't/g, 'dont')
  return CRISIS_RE.test(t)
}

export const CRISIS_REPLY = 'It sounds like things may be really hard right now. Please reach out to someone who can help today: your local emergency number if you’re in immediate danger, or a helpline near you at findahelpline.com (in Australia, Lifeline on 13 11 14, any time). Your career can wait. I’m here when you’re ready.'

// The paid program for this member's type. The free emailed plan (plans.js)
// is a short outline; what members work through is the full program.
export function planFor(member) {
  const Q = member.quadrant ? QUADRANTS[member.quadrant] : null
  if (!Q) return null
  const answers = member.answers || {}
  const known = !!(answers.s1 || answers.need)
  const result = known ? score(answers) : { burnout: false }
  return {
    quadrant: member.quadrant, name: Q.name, tag: Q.tag, color: Q.color, tint: Q.tint, meaning: Q.meaning, week1: Q.week1,
    weeks: PROGRAM[member.quadrant].map(w => ({
      title: w.title, goal: w.goal, why: w.goal, deliverables: w.deliverables, lessons: w.lessons, tasks: w.tasks,
      steps: w.tasks.map(t => t.text), templates: w.templates, reflect: w.reflect, tool: w.tool || null
    })),
    library: libraryFor(member.quadrant, { brand: member.brand === 'dwl' ? 'dwl' : 'aicc', severeBurnout: !!result.severeBurnout }),
    tweaks: known ? planTweaks(answers, member.personal || {}, result) : []
  }
}

// Everything the app screens need, in one payload.
export function buildMe({ member, progress, tasks, goals = [], checkins, memory, messages, sessions = null, now = Date.now(), coachOn = false, pipeline = null, applySettings = null, apply = null, alerts = null }) {
  const plan = planFor(member)
  const latest = checkins.length ? checkins[checkins.length - 1] : null
  const position = programPosition(member.plan_started_at, now)
  const done = new Set(progress.map(p => `${p.week}-${p.step}`))
  const stepsThisWeek = plan ? plan.weeks[position.week - 1].steps : []
  const doneThisWeek = stepsThisWeek.filter((_, i) => done.has(`${position.week}-${i}`)).length
  // Latest check-in, or their quiz result if they haven't checked in since.
  const from = latest || (member.answers?.s1 ? score(member.answers) : null)
  const pos = from ? { x: Math.round(((from.capacity - 4) / 12) * 100), y: Math.round(((from.clarity - 4) / 12) * 100) } : null
  return {
    member: { name: member.name || '', email: member.email, source: member.source, startedAt: member.plan_started_at, quadrant: member.quadrant, sessionBooked: !!member.session_booked, accessUntil: member.access_until || null, canBuy: ['purchase', 'manual', 'tools'].includes(member.source), plan: ['tools', 'demo'].includes(member.source) ? 'tools' : 'program', cancelAt: member.cancel_at || null, pass: member.source === 'tools' && !member.stripe_customer_id, reminders: member.reminders !== false, programEmails: member.program_emails !== false, privacy: member.privacy || null, learn: member.learn !== false, memoryRestored: !!member.memoryRestored, features: cleanEarly(member.early_features), demo: member.source === 'demo' ? { until: member.access_until, messagesUsed: member.demo_messages || 0, docsUsed: member.demo_docs || 0, caps: demoCaps(member), test: isTestDemo(member), need: demoNeed(member), emailed: !!member.demo_email, starters: DEMO_NEEDS[demoNeed(member)]?.starters || null, module: demoModule(member) } : null },
    program: { ...position, doneThisWeek, totalThisWeek: stepsThisWeek.length, sessionWindow: position.week === 2 || position.week === 3 },
    plan,
    progress: [...done],
    tasks,
    goals,
    prices: PRICE,
    sessions: sessions || { included: 1, used: 0, remaining: 1, upcoming: [] },
    coaches: coachList(),
    checkins: checkins.map(c => ({ clarity: c.clarity, capacity: c.capacity, quadrant: c.quadrant, at: c.created_at })),
    position: pos,
    memory,
    messages,
    coachOn, memoryReady: cryptoReady(),
    alerts,
    pipeline, applySettings, apply: apply ? { stage: apply.stage, decision: apply.decision, offer: apply.offer, emails: apply.emails, patterns: apply.patterns.map(p => p.key) } : null,
    sessionUrl: '/book'
  }
}
