import crypto from 'node:crypto'
import { sendMail } from '../../lib/newpage-mail.js'
import { supabase } from '../../lib/supabase.js'
import { rateLimit, isBot } from '../../lib/security.js'
import { planEmail } from '../../lib/newpage-emails.js'
import { refreshContent } from '../../lib/newpage-content.js'
import { validateAnswers, score, offersIntroCall, TIMEFRAMES, BLOCKERS, COACH } from '../../quiz-logic.js'
import { brandOf, brandFrom } from '../../lib/newpage-emails.js'
import { readToken, signChatLink } from '../../lib/newpage-auth.js'
import { kitEmail } from '../../lib/newpage-kit-email.js'
import { vikFrom } from '../../lib/newpage-funnel.js'
import { openKit } from '../../lib/newpage-demo.js'
import { cleanFocus } from '../../lib/newpage-demo-config.js'
import { cleanValues } from '../../content/values.js'
import { cleanJobAd } from '../../lib/newpage-jobad.js'
import { isExpired } from '../../lib/newpage-members.js'

// The quiz lead: scores the answers on the server, saves the lead, and emails the 4-week plan in
// the brand the person came from (Do With Life or AI Career Coach). With `token` (the free chat
// just made for them) it is the free kit: the chat and tools stay open for a week, and the email
// is the whole kit, with links straight into them (lib/newpage-kit-email.js). Calls with a coach aren't
// open yet, so anyone who asks for one goes on the call list: intent 'waitlist' and
// wants_program true on the lead, and a 'call-waitlist' tag on the client.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const pickEnum = (v, list) => (list.some(o => o.v === v) ? v : null)
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : null)

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).end()
  const body = req.body || {}
  // Taps on the confirmation screen have their own, looser limit.
  if (body.update) {
    if (!rateLimit(req, res, { max: 60, windowMs: 60 * 60 * 1000, key: 'np-lead-update' })) return
    return updateLead(body, res)
  }
  // Phones on one mobile network often share an address, so this leaves room for several people.
  if (!rateLimit(req, res, { max: 25, windowMs: 60 * 60 * 1000, key: 'np-lead' })) return
  if (isBot(body)) return res.json({ ok: true }) // silent reject

  const answers = validateAnswers(body.answers)
  if (!answers) return res.status(400).json({ error: 'Some quiz answers are missing. Please retake the quiz.' })

  const email = clip(body.email, 200)?.toLowerCase()
  if (!email || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'Add your email so we can send your plan.' })

  const name = clip(body.name, 80) || ''
  const personal = cleanPersonal(body.personal)
  const B = brandOf(body.brand)
  const optIn = body.optIn === true
  const result = score(answers)
  // The five values they started the Compass with, and what an employer wants, from our own signed
  // reading of the ad: what goes at the top of the email.
  const values = answers.need === 'direction' ? cleanValues(body.values) : null
  const jobAd = answers.need === 'job' ? cleanJobAd({ is_job_ad: true, ...readToken(body.made, 'jobad')?.ad }) : null
  const made = jobAd ? { kind: 'job', ...jobAd } : null
  const chat = body.token ? await freeChat(body.token) : null
  if (body.token && !chat) return res.status(400).json({ error: 'That took a while. Refresh the page and try again.' })
  const introCall = offersIntroCall(personal, result)
  const intent = body.intent === 'waitlist' || introCall ? 'waitlist' : 'plan'

  const s = body.source || {}
  const source = {
    utm_source: clip(s.utm_source, 100), utm_medium: clip(s.utm_medium, 100),
    utm_campaign: clip(s.utm_campaign, 100), utm_content: clip(s.utm_content, 100), ref: clip(s.ref, 200), brand: B.id, ...(s.me === true ? { me: true } : {})
  }
  const token = crypto.randomBytes(16).toString('hex')

  // A retake replaces earlier leads for the same email, so only the latest
  // result gets follow-up emails.
  await supabase.from('newpage_leads').update({ superseded: true }).eq('email', email).eq('superseded', false)

  const { data: lead, error } = await supabase.from('newpage_leads').insert({
    email, name: name || null, answers: values ? { ...answers, values } : jobAd ? { ...answers, job: { role: jobAd.role, wants: jobAd.wants.map(w => w.want) } } : answers, personal,
    quadrant: result.quadrant, clarity: result.clarity, capacity: result.capacity,
    burnout: result.burnout, low_mood: result.lowMood, struggling: result.struggling,
    intro_call_offered: introCall, intent, wants_program: intent === 'waitlist',
    opt_in: optIn && !result.struggling, source, session_id: clip(body.sessionId, 64),
    unsubscribe_token: token
  }).select('id').single()
  if (error) {
    console.error('Quiz lead insert failed:', error)
    return res.status(500).json({ error: 'We couldn’t save your result. Please try again.' })
  }

  // At most three of these to one address a day, whoever is typing it in.
  const { data: sentToday } = await supabase.from('newpage_leads').select('id').eq('email', email).gte('plan_sent_at', new Date(Date.now() - 864e5).toISOString())
  const enough = (sentToday || []).length >= 3

  let kit = null
  if (chat) {
    try { kit = await openKit(chat, email) } catch (err) {
      console.error('Opening the kit failed:', err)
      return res.status(500).json({ error: 'We couldn’t open your kit just then. Please try again.' })
    }
  }

  await upsertClient({ email, name, quadrant: result.quadrant, optIn, brand: B, call: intent === 'waitlist' }).catch(err => console.error('Client upsert failed:', err))
  if (optIn) {
    await supabase.from('subscribers').upsert(
      { email, name: name || null, source: 'quiz' },
      { onConflict: 'email', ignoreDuplicates: true }
    )
  }

  if (enough) return kit ? res.json({ ok: true, mailed: false, leadId: lead.id }) : res.status(429).json({ error: 'We’ve already sent your plan to that address today. Look in your inbox, and in junk.' })
  try {
    await refreshContent()
    // Members already have the tools, so their plan comes without the trial pitch.
    const member = await isMember(email)
    const mail = kit ? kitEmail({ need: answers.need, focus: cleanFocus(answers.need, body.focus), made, values, quadrant: result.quadrant, token, brand: B.id, tz: body.tz, until: kit.access_until, link: signChatLink(kit.id) }) : planEmail({ name, quadrant: result.quadrant, answers, personal, introCall, token, struggling: result.struggling, member, daily: optIn && !result.struggling, brand: B.id, tz: body.tz, made })
    await sendMail({
      from: mail.fromVik ? vikFrom(B.id) : brandFrom(B),
      to: email,
      reply_to: process.env.ADMIN_EMAIL,
      subject: mail.subject,
      html: mail.html,
      attachments: [{ filename: 'first-step.ics', content: Buffer.from(mail.ics).toString('base64'), type: 'text/calendar' }]
    })
    await supabase.from('newpage_leads').update({ plan_sent_at: new Date().toISOString() }).eq('id', lead.id)
  } catch (err) {
    console.error('Quiz plan email failed:', err)
    // They gave their email, so their kit opens on screen whether or not the email went.
    if (kit) return res.json({ ok: true, mailed: false, leadId: lead.id })
    return res.status(502).json({ error: 'Your result is saved, but the email didn’t send. Please try again in a minute.' })
  }

  res.json({ ok: true, introCall, leadId: lead.id })
}

// The free chat this browser has just started, or null.
async function freeChat(token) {
  const id = readToken(token, 'session')?.sub
  const { data: m } = id ? await supabase.from('newpage_members').select('*').eq('id', id).maybeSingle() : { data: null }
  return m?.source === 'demo' && new Date(m.access_until).getTime() > Date.now() ? m : null
}

// An active member with this email (a free trial counts).
export async function isMember(email) {
  const { data } = await supabase.from('newpage_members').select('status, access_until').eq('email', email).maybeSingle()
  return !!data && data.status === 'active' && !isExpired(data)
}

function cleanPersonal(p) {
  return {
    time: pickEnum(p?.time, TIMEFRAMES),
    block: pickEnum(p?.block, BLOCKERS),
    coach: pickEnum(p?.coach, COACH)
  }
}

// Changes after the plan is sent, from the confirmation screen:
//   update: 'personal'  the optional taps (timeframe, blocker, coach)
//   update: 'waitlist'  "I'd like a call with a coach" (the call list)
// The lead id comes from the earlier response; the email must match it.
async function updateLead(body, res) {
  const id = typeof body.leadId === 'string' && /^[0-9a-f-]{36}$/i.test(body.leadId) ? body.leadId : null
  const email = clip(body.email, 200)?.toLowerCase()
  if (!id || !email) return res.status(400).json({ error: 'Missing lead' })

  const { data: lead } = await supabase.from('newpage_leads').select('id, answers').eq('id', id).eq('email', email).maybeSingle()
  if (!lead) return res.status(404).json({ error: 'Lead not found' })

  if (body.update === 'waitlist') {
    await supabase.from('newpage_leads').update({ wants_program: true, intent: 'waitlist' }).eq('id', id)
    await tagClient(email, 'call-waitlist').catch(err => console.error('Client tag failed:', err))
    return res.json({ ok: true })
  }
  if (body.update === 'personal') {
    const personal = cleanPersonal(body.personal)
    const introCall = offersIntroCall(personal, score(lead.answers))
    await supabase.from('newpage_leads').update({ personal, intro_call_offered: introCall, ...(introCall ? { wants_program: true, intent: 'waitlist' } : {}) }).eq('id', id)
    if (introCall) await tagClient(email, 'call-waitlist').catch(err => console.error('Client tag failed:', err))
    return res.json({ ok: true, introCall })
  }
  return res.status(400).json({ error: 'Unknown update' })
}

// Add the person to the client list as a lead, tagged with their quadrant.
// Existing clients keep their status; tags are merged.
async function upsertClient({ email, name, quadrant, optIn, brand, call }) {
  const tags = [`${brand.id}-quiz`, `quadrant-${quadrant}`, ...(call ? ['call-waitlist'] : [])]
  const { data: existing } = await supabase.from('clients').select('id, tags, mailing_opt_in').eq('email', email).maybeSingle()
  if (existing) {
    const merged = [...new Set([...(existing.tags || []).filter(t => !t.startsWith('quadrant-')), ...tags])]
    await supabase.from('clients').update({
      tags: merged, mailing_opt_in: existing.mailing_opt_in || optIn, updated_at: new Date().toISOString()
    }).eq('id', existing.id)
  } else {
    await supabase.from('clients').insert({
      name: name || email.split('@')[0], email, status: 'lead', primary_service: brand.name, tags, mailing_opt_in: optIn
    })
  }
}

// Add one tag to an existing client.
async function tagClient(email, tag) {
  const { data: c } = await supabase.from('clients').select('id, tags').eq('email', email).maybeSingle()
  if (!c || (c.tags || []).includes(tag)) return
  await supabase.from('clients').update({ tags: [...(c.tags || []), tag], updated_at: new Date().toISOString() }).eq('id', c.id)
}
