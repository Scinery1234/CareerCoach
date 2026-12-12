import { sendMail } from '../../lib/newpage-mail.js'
import { supabase } from '../../lib/supabase.js'
import { followupEmail, dueDay, brandOf, brandFrom } from '../../lib/newpage-emails.js'
import { refreshContent } from '../../lib/newpage-content.js'
import { isExpired } from '../../lib/newpage-members.js'

const DAY = 24 * 60 * 60 * 1000

// Daily cron (vercel.json). Sends the quiz follow-up series, in the brand the person came from.
export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await refreshContent()
  const now = Date.now()
  const { data: leads, error } = await supabase.from('newpage_leads')
    .select('id, email, name, quadrant, personal, source, created_at, last_followup_day, unsubscribe_token')
    .eq('superseded', false).eq('opt_in', true).eq('struggling', false)
    .is('unsubscribed_at', null)
    .gte('created_at', new Date(now - 43 * DAY).toISOString())
    .limit(500)
  if (error) return res.status(500).json({ error: error.message })

  const sent = { total: 0, skipped: 0, failed: 0 }
  // People who have joined keep getting the series, with the app in place of the trial.
  const emails = [...new Set((leads || []).map(l => l.email))]
  const { data: members } = emails.length
    ? await supabase.from('newpage_members').select('email, status, access_until').in('email', emails)
    : { data: [] }
  const memberEmails = new Set((members || []).filter(m => m.status === 'active' && !isExpired(m, now)).map(m => m.email))
  for (const lead of leads || []) {
    const days = Math.floor((now - new Date(lead.created_at).getTime()) / DAY)
    const day = dueDay(days, lead.last_followup_day)
    if (!day) continue
    const B = brandOf(lead.source?.brand)
    const base = B.base()
    const mail = followupEmail({
      day, quadrant: lead.quadrant, name: lead.name, token: lead.unsubscribe_token, personal: lead.personal || {}, brand: B.id, member: memberEmails.has(lead.email),
      stayUrl: `${base}/api/newpage/unsubscribe?t=${lead.unsubscribe_token}&stay=1`
    })
    if (mail) {
      try {
        await sendMail({
          from: brandFrom(B),
          to: lead.email, reply_to: process.env.ADMIN_EMAIL,
          subject: mail.subject, html: mail.html,
          headers: { 'List-Unsubscribe': `<${base}/api/newpage/unsubscribe?t=${lead.unsubscribe_token}>` }
        })
        sent.total++
      } catch (err) {
        console.error('Quiz follow-up failed:', lead.id, err)
        sent.failed++
        continue
      }
    } else {
      sent.skipped++ // e.g. day 21 with no client story yet
    }
    await supabase.from('newpage_leads').update({ last_followup_day: day }).eq('id', lead.id)
  }
  res.json({ ok: true, ...sent })
}
