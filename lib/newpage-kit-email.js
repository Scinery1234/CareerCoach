// The free kit, by email: everything the screen promised, in the same order, each part with its own
// button straight into the visitor's own chat and tools (a signed link, so no sign-in). What is in
// each kit lives in content/kits.js. No call with a coach, no trial pitch: the kit is the offer.
import { WHOLE } from '../content/compass.js'
import { brandOf, esc, layout, button, weekList, unsubscribeUrl, weekOneICS, cleanTz, tzLabel, P, DEFAULT_TZ } from './newpage-emails.js'
import { chatUrl } from './newpage-funnel.js'
import { kitOf, KIT_MESSAGES } from '../content/kits.js'
import { SHARED_LIBRARY } from '../content/program-library-shared.js'
import { LIBRARY } from '../content/program-library-types.js'
import { QUADRANTS } from '../quiz-logic.js'

const SOFT = '#F5F7FB', INK = '#15203B', MUTED = '#56607A'
const SMALL = `margin:0;font-size:14px;line-height:1.55;color:${MUTED}`

export const guideById = id => [...SHARED_LIBRARY, ...Object.values(LIBRARY).flat()].find(g => g.id === id) || null

// "Friday 1 January", where they are.
export const dayName = (iso, tz = DEFAULT_TZ) => new Intl.DateTimeFormat('en-AU', { timeZone: cleanTz(tz), weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso)).replace(',', '')

// The library's own light markup: "## heading", "- item", **bold**, *italic*.
const inline = t => esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>')
export function guideHtml(guide) {
  let out = '', list = false
  const close = () => { if (list) { out += '</ul>'; list = false } }
  for (const raw of guide.body) {
    // Written for members, whose Skaiy has an Interview focus.
    const line = raw.replace('Skaiy’s Interview focus', 'Skaiy')
    if (line.startsWith('- ')) {
      if (!list) { out += '<ul style="margin:0 0 14px;padding-left:20px">'; list = true }
      out += `<li style="font-size:15px;line-height:1.55;margin:0 0 6px;color:${INK}">${inline(line.slice(2))}</li>`
      continue
    }
    close()
    out += line.startsWith('## ') ? `<p style="margin:18px 0 6px;font-size:16px;font-weight:700;color:${INK}">${esc(line.slice(3))}</p>` : `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${INK}">${inline(line)}</p>`
  }
  close()
  return out
}

export function kitEmail({ need, focus, made, values, quadrant, token, brand, tz = DEFAULT_TZ, until, link }) {
  const B = brandOf(brand), Q = QUADRANTS[quadrant], kit = kitOf(need, focus), guide = guideById(kit.guide.id)
  const open = where => `${B.base()}/app?t=${encodeURIComponent(link)}#${where}`
  const calm = need === 'recover', day = dayName(until, tz)
  let n = 0
  const heading = title => `<p style="margin:0 0 6px;font-family:${B.head};font-weight:700;font-size:20px;line-height:1.3;color:${INK}">${++n}. ${esc(title).replace('1 to 5', '1\u00a0to\u00a05')}</p>`
  const box = html => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px"><tr><td style="background-color:${SOFT};border-radius:14px;padding:18px 20px">${html}</td></tr></table>`
  const plain = html => `<div style="margin:26px 0 0">${html}</div>`

  // What they just worked out comes first.
  const first = made ? box(`${heading(`What ${made.company || 'this employer'} wants most`)}
    ${made.role ? `<p style="${SMALL};margin:0 0 12px">${esc(made.role)}</p>` : ''}
    ${made.wants.map((w, i) => `<p style="margin:0 0 10px;font-size:16px;line-height:1.5;color:${INK}"><b>${i + 1}. ${esc(w.want)}</b>${w.why ? `<br>${esc(w.why)}` : ''}</p>`).join('')}
    <p style="${SMALL}">Show all three in the top half of page one of your resume, and in your cover letter if you send one.</p>`) : ''

  const TEXT = {
    // Their direction comes out of the Compass. We never put one in this email.
    compass: `${values ? `You’ve started step 1 with ${values.slice(0, -1).join(', ')} and ${values.at(-1)}. They’re waiting for you.` : 'It starts with what matters to you.'} Steps 1 to 5 are yours now: your values, who you are, your North Star, what you need from work, and your strengths. It saves as you go. Steps 6 to 10 turn that into a direction and a plan. ${B.id === 'dwl' ? calm ? '' : `If you’d like all ten and your report now, they’re $${WHOLE.price}. It’s one payment, and nothing renews.` : 'They come with membership, free for 7 days and then $25 a month.'}`,
    skaiy: `Your AI coach is ready to carry on from what you told it. Ask it anything about work, day or night. Your kit comes with ${KIT_MESSAGES} messages.`,
    resume: 'No resume yet? It builds one with you, one question at a time. Got one? It shapes it for the job you want. See it finished for free. The Word file is $1.',
    cover: 'Paste the job ad and your resume, and it drafts a letter from your own examples. You change every word you like. $1 for a finished letter.'
  }
  // Do With Life's Compass kit opens with a short note from Vik (email 1 of lib/newpage-funnel.js): one thing
  // to do, and the rest of the kit under it.
  const letter = B.id === 'dwl' && need === 'direction' && values
  const tools = kit.tools.filter(t => !(letter && t.id === 'compass')).map(t => box(`${heading(t.id === 'skaiy' ? 'Skaiy, your AI coach' : t.title)}<p style="margin:0 0 6px;font-size:15px;line-height:1.6;color:${INK}">${esc(TEXT[t.id])}</p>${button(open(t.where), t.button)}`)).join('')

  const intro = letter ? `
    <p style="${P}">Hi,</p>
    <p style="${P}">Your Compass is open, and your five values are saved in it: ${esc(`${values.slice(0, -1).join(', ')} and ${values.at(-1)}`)}. You can do one step at a time and come back whenever you like.</p>
    <p style="margin:0 0 8px">${button(open('tools/compass'), 'Open my Compass')}</p>
    <p style="${P}">If you’d like all ten steps and your report now, they’re $${WHOLE.price}. It’s one payment, and nothing renews. <a href="${chatUrl(B, link, 'offer')}">Get the whole Compass</a></p>
    <p style="${P}">Vik</p>
    <p style="margin:30px 0 16px;padding-top:22px;border-top:1px solid #DCE3EE;font-family:${B.head};font-weight:700;font-size:20px;line-height:1.3;color:${INK}">Also in your kit</p>` : `
    <p style="${P}">Hi there,</p>
    <p style="${P}">Here’s your ${esc(kit.name)}. Every part opens from this email, on any device, with no password.</p>`
  const body = `${intro}
    ${calm ? box(`<p style="margin:0;font-size:15px;line-height:1.6;color:${INK}"><b>There’s no rush with any of this.</b> If things feel heavy, talking to a person helps. In Australia, Lifeline is on <a href="tel:131114">13 11 14</a>, day or night. Anywhere else, <a href="https://findahelpline.com">findahelpline.com</a>.</p>`) : ''}
    ${first}
    ${tools}
    <p style="${SMALL};margin:0 0 4px">Skaiy and the tools stay open until <b>${day}</b>. There’s no card, so nothing is charged. ${B.id === 'dwl' ? calm ? '' : `If you want longer, $${WHOLE.price} keeps it all open for ${WHOLE.days} days and adds the whole Compass.` : 'If you want to keep going after that, it’s $25 a month and the first 7 days are free.'} Keep this email to yourself: anyone with the links can open your chat.</p>

    ${plain(`${heading('Your 4-week plan')}
      <p style="${P}">${esc(Q.meaning)}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px"><tr><td style="border:2px solid ${B.spark || INK};border-radius:14px;padding:18px 20px">
        <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${B.link || INK}">Your one thing for this week</p>
        <p style="margin:0 0 10px;font-size:17px;line-height:1.55;color:${INK}">${esc(Q.week1)}</p>
        <p style="${SMALL}">There’s a calendar invite attached for 9am tomorrow, ${esc(tzLabel(tz))}. Move it to whatever time suits you.</p>
      </td></tr></table>
      <p style="${SMALL};margin:0 0 4px">Starting in the next day or two, we’ll send you one short email a day for these four weeks, each with one small thing to do. Here’s the whole plan to keep.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${weekList({ ...Q, weeks: Q.weeks.map(w => ({ ...w, steps: w.steps.filter(s => !s.startsWith('Retake the quiz')) })) }, B, 'quiet')}</table>`)}

    ${plain(`${heading(`Your guide: ${guide.title}`)}<p style="${SMALL};margin:0 0 12px">From the members’ library. A ${guide.minutes}-minute read.</p>${guideHtml(guide)}`)}

    <p style="${P};margin-top:24px">If you hit reply, a real person reads it.</p>
    <p style="${P};margin-bottom:4px">${calm ? 'Take care,' : 'Go gently,'}</p>
    <p style="${P}">The ${esc(B.name)} team</p>`

  const subject = made ? `What ${made.company || 'that employer'} wants most, and your ${kit.name}` : letter ? 'Your Compass is open' : values ? 'Your Compass is open, with step 1 started' : calm ? `Your ${kit.name}, for whenever you’re ready` : `Your ${kit.name} is open: Skaiy, the Compass and your guide`
  return {
    subject, fromVik: !!letter,
    html: layout({ preheader: `Every part opens from this email, until ${day}.`, body, unsubscribe: token ? unsubscribeUrl(token, B.id) : null, brand: B.id }),
    ics: weekOneICS(Q, new Date(), B, tz)
  }
}
