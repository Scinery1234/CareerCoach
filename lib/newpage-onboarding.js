// Getting started: three short emails in a member's first week, one for each part of the app.
//   day 1  Meet Skaiy        what Skaiy is, how to start a conversation, what it remembers
//   day 3  Your Compass    the ten steps, how they work, what you end with
//   day 5  Your toolkit    planner, notes, Your context, the reports, a human coach
// Members in the daily Program emails get these as a "Getting started" box inside that day's
// email, so nobody gets two emails in a day. Everyone else gets them on their own.
import { COMPASS_STEP_NAMES } from './newpage-tools.js'
import { brandOf, esc, layout, P, APP_URL, button } from './newpage-emails.js'

export const ONBOARD_DAYS = [1, 3, 5]
const SOFT = '#F5F7FB', INK = '#15203B', MUTED = '#56607A'
const para = t => `<p style="${P}">${t}</p>`
const box = inner => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px"><tr><td style="background-color:${SOFT};border-radius:12px;padding:14px 18px;font-size:15px;line-height:1.55;color:${INK}">${inner}</td></tr></table>`
const link = (href, label) => `<a href="${href}" style="color:${INK};font-weight:700">${esc(label)} →</a>`
const list = items => `<ul style="margin:0 0 16px;padding-left:20px">${items.map(t => `<li style="font-size:15px;line-height:1.5;margin:0 0 6px;color:${INK}">${t}</li>`).join('')}</ul>`

// Where they are in the Compass, for the day-3 email: null (not started), a step number, or 'done'.
const compassAt = c => (!c ? null : c.done ? 'done' : c.step > 0 || c.started ? c.step : null)

export function onboardContent(day, { brand, compass = null } = {}) {
  const B = brandOf(brand)
  const app = APP_URL(B.id)
  if (day === 1) return {
    subject: 'Meet Skaiy, your AI coach',
    preheader: 'Talk it through. Skaiy remembers, so you never start from scratch.',
    title: 'Meet Skaiy',
    body: [
      para('Skaiy is your AI career coach. Talk to it the way you’d talk to a good coach: what’s going on, what you want, and what’s in the way. It asks questions, helps you think, and helps you decide on a next step.'),
      para('<b>Not sure what to say?</b> Try one of these:'),
      list(['“I don’t know where to start.”', '“I’m stuck between two options.”', '“Help me plan this week.”']),
      para('Skaiy keeps notes as you chat, so you never repeat yourself. You can see, edit or delete them under Tools, Your context. Add your resume there and Skaiy is up to speed in seconds.'),
      para(`<span style="color:${MUTED};font-size:14px">Skaiy is an AI, and it’s coaching, not therapy. If things get heavy, a helpline near you is at findahelpline.com, any time.</span>`)
    ],
    cta: [`${app}#coach`, 'Talk to Skaiy'],
    short: `<b>Meet Skaiy.</b> Your AI coach is in the Coach tab. Try “I don’t know where to start.” Skaiy remembers what you say, so you never start from scratch.<br>${link(`${app}#coach`, 'Talk to Skaiy')}`
  }
  if (day === 3) {
    const at = compassAt(compass)
    const steps = COMPASS_STEP_NAMES.map((n, i) => `${i + 1}. ${esc(n)}`).join(' · ')
    const where = at === 'done' ? 'You’ve already finished your Compass. Nice work. Next, turn it into your Career Direction Report under Tools.'
      : at != null ? `You’re on step ${at + 1}, ${esc(COMPASS_STEP_NAMES[at] || '')}. It’s saved, so pick up where you left off.`
        : 'Start with step 1, your values. It takes a few minutes.'
    return {
      subject: at === 'done' ? 'Your Compass, and what comes next' : 'Not sure where you’re heading? Try the Compass',
      preheader: 'Ten short steps from what matters to you to three first steps.',
      title: 'The Compass',
      body: [
        para('The Compass is for when you’re not sure what’s next. Ten short steps take you from what matters to you to three first steps you can actually take.'),
        box(`<b>The ten steps</b><br><span style="color:${MUTED}">${steps}</span>`),
        list(['Everything saves as you go. Do one step a day, or a few at once.', 'There are no wrong answers. Skip anything that doesn’t fit.', 'Skaiy sits beside you in every step, can see what you’ve written, and can suggest ideas when you’re stuck.']),
        para(`You finish with what matters most to you, a direction in one sentence, your best ideas and a plan with first steps in your calendar. ${where}`)
      ],
      cta: [at === 'done' ? `${app}#tools/report` : `${app}#tools/compass`, at === 'done' ? 'Create your report' : at != null ? 'Pick up your Compass' : 'Start the Compass'],
      short: `<b>Not sure where you’re heading?</b> The Compass is ten short steps from what matters to you to three first steps. ${where}<br>${link(at === 'done' ? `${app}#tools/report` : `${app}#tools/compass`, at === 'done' ? 'Create your report' : 'Open the Compass')}`
    }
  }
  if (day === 5) return {
    subject: 'Your toolkit, in two minutes',
    preheader: 'Planner, notes, your reports and a human coach when you want one.',
    title: 'Your toolkit',
    body: [
      para('Everything else lives under <b>Tools</b>. Here’s what each one is for:'),
      list([
        '<b>Planner</b>: tasks, time blocks and goals, with a morning reminder if you want one. Skaiy can see your tasks and help you plan.',
        '<b>Notes</b>: a private place to type and work things out.',
        '<b>Your context</b>: what Skaiy knows about you, your resume and other files, and what a human coach can see. You choose.',
        '<b>Career Direction Report</b>: one personal document from your Compass, check-ins and notes.',
        '<b>Progress Report</b>: what you did, what changed, and your next 30 days.',
        '<b>Book a session</b>: 60 minutes online with a human career coach, when you want a person.'
      ]),
      para('And under <b>Me</b>: retake the 2-minute check-in any time to see how far you’ve moved.')
    ],
    cta: [`${app}#tools`, 'Open your tools'],
    short: `<b>Your toolkit.</b> Under Tools: a planner, notes, Your context (what Skaiy knows and what a coach can see), your reports, and a human coach when you want one.<br>${link(`${app}#tools`, 'Open your tools')}`
  }
  return null
}

// The standalone email, for members who don't get the daily Program emails.
export function onboardEmail({ day, name, brand, compass = null, unsubscribe = null }) {
  const B = brandOf(brand)
  const c = onboardContent(day, { brand: B.id, compass })
  if (!c) return null
  const first = esc((name || '').split(' ')[0]) || 'there'
  const n = ONBOARD_DAYS.indexOf(day) + 1
  const body = `
    <p style="${P};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${MUTED}">Getting started · ${n} of ${ONBOARD_DAYS.length}</p>
    ${para(`Hi ${first},`)}
    ${c.body.join('\n')}
    ${button(c.cta[0], c.cta[1])}
    ${para('Any questions, just reply. A real person reads every reply.')}`
  return { subject: c.subject, html: layout({ preheader: c.preheader, body, unsubscribe, brand: B.id }) }
}

// The box inside a daily Program email on an onboarding day.
export function onboardBox(day, { brand, compass = null } = {}) {
  const c = onboardContent(day, { brand, compass })
  return c ? box(`<span style="font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${MUTED}">Getting started</span><br>${c.short}`) : ''
}

// Which onboarding email is due today: only today's, never a backlog (a day missed by up to one
// cron run is still sent the next day).
export function onboardDueDay(days, sentKinds) {
  for (const d of [...ONBOARD_DAYS].reverse()) {
    if (days >= d && days <= d + 1) return sentKinds.has(`onboard-${d}`) ? null : d
  }
  return null
}
