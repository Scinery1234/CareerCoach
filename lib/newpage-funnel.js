// The emails that lead from the free Compass to the $1 one, then a call, then the four-week program.
// Do With Life only, and signed by Vik. Each one goes out in place of that day's small-step email
// (lib/newpage-daily.js), so nobody gets two in a day. Email 1 is the top of the kit (newpage-kit-email.js).
// Nobody who told us they've had a big setback gets any of them. Buying the Compass stops the $1 ones;
// joining stops them all, because members have their own emails (api/newpage/followups.js).
import { brandOf, brandFrom, esc, layout, button, unsubscribeUrl, P, DEFAULT_TZ } from './newpage-emails.js'
import { PRICE } from './newpage-pricing.js'
import { COMPASS_STEP_NAMES } from './newpage-tools.js'
import { FREE_STEPS, WHOLE, CALL_URL } from '../content/compass.js'
import { nextStart, startDate } from '../content/start-dates.js'

export const FUNNEL_DAYS = [2, 4, 6, 9, 13]
export const TALK = 'https://www.youtube.com/watch?v=WD440CY2Vs0' // "Why We Procrastinate"
const ONE = `$${WHOLE.price}`, RENEWS = 'It’s one payment, and nothing renews.'
const MUTED = '#56607A'

// Who these are for. Old quiz answers have no `need`; they keep the emails they have.
export const inFunnel = lead => lead?.source?.brand === 'dwl' && !!lead.answers?.need && lead.answers.need !== 'recover'
export const vikFrom = brand => brandFrom(brandOf(brand)).replace(/^[^<]*/, 'Vik from Do With Life ')
// Straight into their own chat and Compass, with no sign-in. 'offer' opens the $1 screen.
export const chatUrl = (B, link, where = 'tools/compass') => `${B.base()}/app?t=${encodeURIComponent(link)}${where === 'offer' ? '&offer=1#tools/compass' : `#${where}`}`
const dayOf = (iso, tz) => new Intl.DateTimeFormat('en-AU', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso)).replace(',', '')

// The words. A string is a paragraph; { go } is the button; { link } is a quieter link.
// c: day, values (they started with the Compass), step (0 to 9, where they're up to), done, bought,
//    until (when their free time ends), now, tz. Returns null when the usual daily email should go instead.
export function funnelWords(c) {
  const talk = { link: ['Watch “Why We Procrastinate”', TALK], before: 'I gave a TEDx talk on putting things off. It’s here if you’d like it:' }
  if (c.day === 2) return c.values && {
    subject: 'The value that’s missing', pre: 'One question, and three things to write down.',
    body: ['When you looked at your five values, did one stand out as missing?',
      'Try this. Think of the last time you had plenty of it. Where were you, what were you doing, and who was there? Write down three things you notice. They’re a clue to what to look for next.',
      'Step 4, What I need, is the place to use it.', { go: ['Carry on with my Compass', 'tools/compass'] }]
  }
  if (c.day === 4) {
    if (!c.values || c.done) return null
    if (c.step >= FREE_STEPS && !c.bought) return {
      subject: 'You’ve done the first half', pre: 'What the next five steps do.',
      body: ['You’ve done all five free steps. You know what matters to you, what you need and what you bring.',
        `The next five turn that into a direction and a plan. They’re ${ONE}, with your report. ${RENEWS}`, { go: [`Finish my Compass for ${ONE}`, 'offer'] }]
    }
    if (c.step > 0) return {
      subject: 'One step today', pre: `You’re up to step ${c.step + 1}.`,
      body: [`You’re up to step ${c.step + 1} of the Compass, ${COMPASS_STEP_NAMES[c.step]}. You don’t have to finish it all in one go.`,
        'Do that one today, then stop. One is enough.', { go: [`Do step ${c.step + 1}`, 'tools/compass'] }, talk]
    }
    return {
      subject: 'One step is enough', pre: 'If you haven’t started yet, that’s fine.',
      body: ['If you opened the Compass and closed it again, that’s fine. Lots of things get put off because they feel too big.',
        'So do one step today, then stop. One is enough.', { go: ['Do one step', 'tools/compass'] }, talk]
    }
  }
  if (c.day === 6) {
    if (c.bought || !c.until) return null
    const left = new Date(c.until).getTime() - c.now, on = dayOf(c.until, c.tz)
    if (left > 3 * 864e5) return null // they have longer than the free week
    const ends = left > 0
    return {
      subject: ends ? `Your free week ends on ${on}` : 'Your free week has ended', pre: 'Everything you’ve written is saved.',
      body: c.values
        ? [ends ? `Your Compass closes on ${on}. For ${ONE} you can keep it open for ${WHOLE.days} days, and get steps 6 to 10 as well.` : `Your Compass is closed for now, with everything you wrote still in it. ${ONE} opens it again for ${WHOLE.days} days, with steps 6 to 10 as well.`,
            'That’s where it turns into a decision. You mix your strengths into ideas, choose one, and put three first steps in your calendar. Then you get a report with everything in one place.',
            RENEWS, { go: [`Finish my Compass for ${ONE}`, 'offer'] }]
        : [ends ? `Your free week ends on ${on}. For ${ONE} everything stays open for ${WHOLE.days} days, and you get the whole Compass as well.` : `Your free week has ended, but everything you made is saved. ${ONE} opens it again for ${WHOLE.days} days, with the whole Compass as well.`,
            'The Compass is ten short steps for working out what you want. You start with what matters to you, mix your strengths into ideas, choose one, and put three first steps in your calendar. Then you get a report with everything in one place.',
            RENEWS, { go: [`Get the whole Compass for ${ONE}`, 'offer'] }]
    }
  }
  if (c.day === 9) return c.call ? {
    subject: 'Want to talk it through?', pre: 'Fifteen minutes, free.',
    body: ['I keep a few 15-minute calls free each week. Tell me where you’re stuck, and I’ll tell you what I’d do next. It’s free, and you don’t have to buy anything.', { go: ['Pick a time', c.call] }]
  } : null
  if (c.day === 13) {
    const start = startDate(nextStart(c.now))
    return {
      subject: `The next start is ${start}`, pre: 'Four weeks, with someone beside you.',
      body: [`If you’d like to do this with someone beside you, the next four-week program starts on ${start}.`,
        `It takes about two hours a week, from home. You get a plan for each week and an hour with me, one to one. It’s $${PRICE.programCents / 100}, and if it isn’t for you, tell me within 7 days of paying and I’ll refund all of it.`,
        ...(c.step > 0 || c.bought ? ['Join with this email address and your Compass comes with you.'] : []),
        { go: ['See the program', c.program] }, 'If it isn’t what you need, reply and tell me what would help.']
    }
  }
  return null
}

// One email, or null. lead: the quiz row. chat: their free chat (newpage_members), or null if it's gone.
// compass: cleaned, or null. link: signed, opens that chat.
export function funnelEmail({ day, lead, chat = null, compass = null, bought = false, link = '', now = Date.now(), tz = DEFAULT_TZ, call = CALL_URL }) {
  if (!FUNNEL_DAYS.includes(day) || !inFunnel(lead)) return null
  if (day <= 6 && !(chat && link)) return null // these open their Compass, so there has to be one
  const B = brandOf('dwl')
  const words = funnelWords({ day, values: lead.answers.need === 'direction', step: compass?.step || 0, done: !!compass?.done, bought, until: chat?.access_until, now, tz, call, program: B.program })
  if (!words) return null
  const href = where => (/^https?:/.test(where) ? where : chatUrl(B, link, where))
  const html = ['Hi,', ...words.body, 'Vik'].map(x => typeof x === 'string' ? `<p style="${P}">${esc(x)}</p>`
    : x.go ? `<p style="margin:0 0 8px">${button(href(x.go[1]), x.go[0])}</p>`
      : `<p style="${P}">${esc(x.before)} <a href="${href(x.link[1])}">${esc(x.link[0])}</a></p>`).join('\n')
  const own = words.body.some(x => x.go && !/^https?:/.test(x.go[1]))
  const foot = `<p style="margin:22px 0 14px;font-size:13px;line-height:1.55;color:${MUTED}">${own ? 'The button opens your own Compass, so please don’t forward this email. ' : ''}Reply any time and it comes to me.</p>`
  return { subject: words.subject, html: layout({ preheader: words.pre, body: html + foot, unsubscribe: unsubscribeUrl(lead.unsubscribe_token, B.id), brand: B.id }) }
}
