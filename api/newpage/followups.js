import { sendMail } from '../../lib/newpage-mail.js'
import { supabase } from '../../lib/supabase.js'
import { followupEmail, dueDay, brandOf, brandFrom, cleanBrand } from '../../lib/newpage-emails.js'
import { score } from '../../quiz-logic.js'
import { refreshContent } from '../../lib/newpage-content.js'
import { isExpired } from '../../lib/newpage-members.js'
import { signOptOut } from '../../lib/newpage-auth.js'
import { cleanCompass, compassForSky, COMPASS_LAST_STEP } from '../../lib/newpage-tools.js'
import { memberDailyEmail, memberLineFacts, memberDueDay, memberDay, AFTER_DAYS } from '../../lib/newpage-member-daily.js'
import { dailyEmail, seriesDay, SERIES_DAYS, lineFacts, writePersonalLine } from '../../lib/newpage-daily.js'
import { isSetStart, sydneyDay } from '../../content/start-dates.js'
import { onboardEmail, onboardBox, onboardDueDay, ONBOARD_DAYS } from '../../lib/newpage-onboarding.js'

const DAY = 24 * 60 * 60 * 1000
// After the daily series, people who haven't joined get these two last emails.
const AFTER_SERIES = [35, 42]

// Daily cron (vercel.json). Sends each person the email for where they are in their four weeks:
//   - people who took the quiz and opted in: one email a day for 28 days from the quiz,
//     then days 35 and 42, in the brand they came from;
//   - members: one email a day for 28 days from when their plan started (or their start date, for
//     the four-week program), following the Program in their app and what they've ticked off, then days 35, 42 and 56. No trial pitch.
//     On days 1, 3 and 5 that email carries a short "Getting started" box;
//   - members not in that series (no quiz or check-in yet): the three "Getting started"
//     emails on their own, on days 1, 3 and 5 after they joined.
// A missed run never sends a backlog: only today's email goes out.
export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  await refreshContent()
  const now = Date.now()
  const out = { leads: 0, members: 0, skipped: 0, failed: 0 }

  // Everyone active is handled as a member, never as a lead.
  const { data: members, error: mErr } = await supabase.from('newpage_members').select('*').eq('status', 'active').neq('source', 'demo')
  if (mErr) return res.status(500).json({ error: mErr.message })
  const active = (members || []).filter(m => !isExpired(m, now))
  const memberEmails = new Set(active.map(m => String(m.email).toLowerCase()))

  const jobs = []

  // ── Members: their own sequence, following the Program in their app ──
  const inSeries = active.filter(m => m.quadrant && m.plan_started_at && m.program_emails !== false)
    .map(m => ({ m, days: memberDay(m.plan_started_at, now) }))
    .filter(x => x.days >= 1 && x.days < AFTER_DAYS[AFTER_DAYS.length - 1] + 7)
  if (inSeries.length) {
    const ids = inSeries.map(x => x.m.id)
    const [{ data: sentRows }, { data: tools }, { data: tasks }, { data: progressRows }] = await Promise.all([
      supabase.from('newpage_member_emails').select('member_id, kind, sent_at').in('member_id', ids),
      supabase.from('newpage_tools').select('member_id, data').eq('tool', 'compass').in('member_id', ids),
      supabase.from('newpage_tasks').select('member_id, due, done').in('member_id', ids),
      supabase.from('newpage_progress').select('member_id, week, step').in('member_id', ids)
    ])
    const today = new Date(now).toISOString().slice(0, 10)
    for (const { m, days } of inSeries) {
      const rows = (sentRows || []).filter(r => r.member_id === m.id)
      const sent = new Set(rows.map(r => r.kind))
      // Someone whose four weeks have started again (they came back, or a $25 member who joined the
      // program) gets the daily emails again: only those sent since this start count.
      const since = new Date(m.plan_started_at).getTime() - DAY
      const day = memberDueDay(days, new Set(rows.filter(r => !r.sent_at || new Date(r.sent_at).getTime() >= since).map(r => r.kind)))
      if (!day) continue
      const raw = (tools || []).find(t => t.member_id === m.id)?.data
      const c = raw ? cleanCompass(raw) : null
      // Getting started rides along on days 1, 3 and 5, unless they already had that one on its own.
      const startBox = ONBOARD_DAYS.includes(day) && !sent.has(`onboard-${day}`)
      const mine = (tasks || []).filter(t => t.member_id === m.id && !t.done)
      const progress = {
        done: new Set((progressRows || []).filter(r => r.member_id === m.id).map(r => `${r.week}:${r.step}`)),
        compassStep: c ? c.step : null,
        compassDone: !!c && (c.done || c.step >= COMPASS_LAST_STEP),
        openTasks: mine.length,
        dueToday: mine.filter(t => t.due && t.due <= today).length
      }
      jobs.push(async () => {
        const personalLine = await writePersonalLine(memberLineFacts({ quadrant: m.quadrant, day, answers: m.answers || {}, personal: m.personal || {}, compass: c ? compassForSky(c) : '', progress }))
        const B = brandOf(cleanBrand(m.brand))
        const gettingStarted = startBox ? onboardBox(day, { brand: B.id, compass: c }) : ''
        const mail = memberDailyEmail({ day, quadrant: m.quadrant, name: m.name, progress, personalLine, brand: B.id, gettingStarted, severeBurnout: !!(m.answers && score(m.answers).severeBurnout), unsubscribe: `${B.base()}/api/newpage/optout?t=${encodeURIComponent(signOptOut(m.id))}` })
        if (!mail) return 'skipped'
        await sendMail({ from: brandFrom(B), to: m.email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
        await supabase.from('newpage_member_emails').upsert({ member_id: m.id, kind: `daily-${day}`, sent_at: new Date().toISOString() }, { onConflict: 'member_id,kind' })
        return 'members'
      })
    }
  }

  // ── Members not in the Program emails yet: "Getting started" on its own ──
  const seriesIds = new Set(inSeries.map(x => x.m.id))
  // Not on the morning their four weeks start: they get "starts today" then (api/newpage/programmail.js).
  const startsToday = m => isSetStart(m.plan_started_at) && sydneyDay(new Date(m.plan_started_at).getTime()) === sydneyDay(now)
  const fresh = active.filter(m => !seriesIds.has(m.id) && !m.quadrant && m.program_emails !== false && m.created_at && !startsToday(m))
    .map(m => ({ m, days: seriesDay(m.created_at, now) }))
    .filter(x => x.days >= 1 && x.days <= ONBOARD_DAYS[ONBOARD_DAYS.length - 1] + 1)
  if (fresh.length) {
    const ids = fresh.map(x => x.m.id)
    const [{ data: sentRows }, { data: tools }] = await Promise.all([
      supabase.from('newpage_member_emails').select('member_id, kind').in('member_id', ids),
      supabase.from('newpage_tools').select('member_id, data').eq('tool', 'compass').in('member_id', ids)
    ])
    for (const { m, days } of fresh) {
      const day = onboardDueDay(days, new Set((sentRows || []).filter(r => r.member_id === m.id).map(r => r.kind)))
      if (!day) continue
      const raw = (tools || []).find(t => t.member_id === m.id)?.data
      jobs.push(async () => {
        const B = brandOf(cleanBrand(m.brand))
        const mail = onboardEmail({ day, name: m.name, brand: B.id, compass: raw ? cleanCompass(raw) : null, unsubscribe: `${B.base()}/api/newpage/optout?t=${encodeURIComponent(signOptOut(m.id))}` })
        if (!mail) return 'skipped'
        await sendMail({ from: brandFrom(B), to: m.email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
        await supabase.from('newpage_member_emails').upsert({ member_id: m.id, kind: `onboard-${day}`, sent_at: new Date().toISOString() }, { onConflict: 'member_id,kind', ignoreDuplicates: true })
        return 'members'
      })
    }
  }

  // ── People who took the quiz and haven't joined ──
  const { data: leads, error } = await supabase.from('newpage_leads')
    .select('id, email, name, quadrant, answers, personal, source, created_at, last_followup_day, unsubscribe_token')
    .eq('superseded', false).eq('opt_in', true).eq('struggling', false)
    .is('unsubscribed_at', null)
    .gte('created_at', new Date(now - 43 * DAY).toISOString())
    .limit(1000)
  if (error) return res.status(500).json({ error: error.message })

  for (const lead of leads || []) {
    if (memberEmails.has(String(lead.email).toLowerCase())) continue
    const days = seriesDay(lead.created_at, now)
    const last = lead.last_followup_day || 0
    const day = days >= 1 && days <= SERIES_DAYS ? (days > last ? days : null) : dueDay(days, Math.max(last, SERIES_DAYS), AFTER_SERIES)
    if (!day) continue
    const B = brandOf(lead.source?.brand)
    const base = B.base()
    jobs.push(async () => {
      let mail
      if (day <= SERIES_DAYS) {
        const personalLine = await writePersonalLine(lineFacts({ quadrant: lead.quadrant, day, answers: lead.answers || {}, personal: lead.personal || {} }))
        mail = dailyEmail({ day, quadrant: lead.quadrant, name: lead.name, answers: lead.answers || {}, personal: lead.personal || {}, personalLine, token: lead.unsubscribe_token, brand: B.id })
      } else {
        mail = followupEmail({
          day, quadrant: lead.quadrant, name: lead.name, token: lead.unsubscribe_token, personal: lead.personal || {}, brand: B.id,
          stayUrl: `${base}/api/newpage/unsubscribe?t=${lead.unsubscribe_token}&stay=1`
        })
      }
      if (mail) {
        await sendMail({
          from: brandFrom(B),
          to: lead.email, reply_to: process.env.ADMIN_EMAIL,
          subject: mail.subject, html: mail.html,
          headers: { 'List-Unsubscribe': `<${base}/api/newpage/unsubscribe?t=${lead.unsubscribe_token}>` }
        })
      }
      await supabase.from('newpage_leads').update({ last_followup_day: day }).eq('id', lead.id)
      return mail ? 'leads' : 'skipped'
    })
  }

  // A few at a time, so the personal lines don't keep the run waiting.
  let i = 0
  const worker = async () => {
    while (i < jobs.length) {
      const job = jobs[i++]
      try { out[await job()]++ } catch (err) { console.error('Daily email failed:', err?.message || err); out.failed++ }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  res.json({ ok: true, ...out })
}
