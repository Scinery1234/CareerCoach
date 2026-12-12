import { sendMail } from '../../lib/newpage-mail.js'
import { supabase } from '../../lib/supabase.js'
import { followupEmail, dueDay, brandOf, brandFrom, cleanBrand } from '../../lib/newpage-emails.js'
import { refreshContent } from '../../lib/newpage-content.js'
import { isExpired } from '../../lib/newpage-members.js'
import { signOptOut } from '../../lib/newpage-auth.js'
import { cleanCompass, compassForSky, COMPASS_LAST_STEP } from '../../lib/newpage-tools.js'
import { PROGRAM } from '../../content/program-content.js'
import { dailyEmail, seriesDay, SERIES_DAYS, lineFacts, writePersonalLine } from '../../lib/newpage-daily.js'

const DAY = 24 * 60 * 60 * 1000
// After the daily series, people who haven't joined get these two last emails.
const AFTER_SERIES = [35, 42]

// Daily cron (vercel.json). Sends each person the email for where they are in their four weeks:
//   - people who took the quiz and opted in: one email a day for 28 days from the quiz,
//     then days 35 and 42, in the brand they came from;
//   - members: one email a day for 28 days from when their plan started, shaped by their
//     progress in the app, with no trial pitch.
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

  // ── Members ──
  const inSeries = active.filter(m => m.quadrant && m.plan_started_at && m.program_emails !== false)
    .map(m => ({ m, day: seriesDay(m.plan_started_at, now) }))
    .filter(x => x.day >= 1 && x.day <= SERIES_DAYS)
  if (inSeries.length) {
    const ids = inSeries.map(x => x.m.id)
    const [{ data: sentRows }, { data: tools }, { data: tasks }, { data: progressRows }] = await Promise.all([
      supabase.from('newpage_member_emails').select('member_id, kind').in('member_id', ids),
      supabase.from('newpage_tools').select('member_id, data').eq('tool', 'compass').in('member_id', ids),
      supabase.from('newpage_tasks').select('member_id, due, done').in('member_id', ids),
      supabase.from('newpage_progress').select('member_id, week, step').in('member_id', ids)
    ])
    const today = new Date(now).toISOString().slice(0, 10)
    for (const { m, day } of inSeries) {
      const kind = `daily-${day}`
      if ((sentRows || []).some(r => r.member_id === m.id && r.kind === kind)) continue
      const raw = (tools || []).find(t => t.member_id === m.id)?.data
      const c = raw ? cleanCompass(raw) : null
      const mine = (tasks || []).filter(t => t.member_id === m.id && !t.done)
      const week = Math.min(4, Math.ceil(day / 7))
      const progress = {
        compassStep: c ? c.step : null,
        compassDone: !!c && (c.done || c.step >= COMPASS_LAST_STEP),
        openTasks: mine.length,
        dueToday: mine.filter(t => t.due && t.due <= today).length,
        weekDone: (progressRows || []).filter(r => r.member_id === m.id && r.week === week).length,
        weekTotal: PROGRAM[m.quadrant]?.[week - 1]?.tasks?.length || 0
      }
      jobs.push(async () => {
        const personalLine = await writePersonalLine(lineFacts({ quadrant: m.quadrant, day, answers: m.answers || {}, personal: m.personal || {}, member: true, compass: c ? compassForSky(c) : '', progress }))
        const B = brandOf(cleanBrand(m.brand))
        const mail = dailyEmail({
          day, quadrant: m.quadrant, name: m.name, answers: m.answers || {}, personal: m.personal || {}, member: true, progress, personalLine, brand: B.id,
          unsubscribe: `${B.base()}/api/newpage/optout?t=${encodeURIComponent(signOptOut(m.id))}`
        })
        if (!mail) return 'skipped'
        await sendMail({ from: brandFrom(B), to: m.email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
        await supabase.from('newpage_member_emails').upsert({ member_id: m.id, kind, sent_at: new Date().toISOString() }, { onConflict: 'member_id,kind', ignoreDuplicates: true })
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
