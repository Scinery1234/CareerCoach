// The daily Ads and Usage summary for Do With Life and AI Career Coach.
// buildReport() is pure (rows in, report out) so it can be tested; api/newpage/report.js gathers the rows.
import { summarise, BRANDS } from './admin-insights.js'

const NAME = { dwl: 'Do With Life', aicc: 'AI Career Coach' }
const money = c => '$' + (c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })
const delta = m => (m.change == null ? '' : ` (${m.change >= 0 ? '+' : ''}${m.change}%)`)

function site(brand, rows, now, ads) {
  const day = summarise({ ...rows, now, days: 1, brand })
  const week = summarise({ ...rows, now, days: 7, brand })
  const camps = ads.campaigns.filter(c => c.brand === brand)
  const sum = k => camps.reduce((t, c) => t + c[k], 0)
  const metaVisits = (day.sources || []).filter(s => /^Meta ads/.test(s.label)).reduce((t, s) => t + s.visits, 0)
  const metaLeads = (day.sources || []).filter(s => /^Meta ads/.test(s.label)).reduce((t, s) => t + s.leads, 0)
  return {
    brand, name: NAME[brand],
    usage: {
      newMembers: day.headline.newMembers, trialsStarted: day.headline.trialsStarted, leads: day.headline.leads,
      revenueCents: day.headline.revenueCents, sessionsBooked: day.headline.sessionsBooked, skaiyMessages: day.headline.skaiyMessages,
      quizResults: day.headline.quizResults,
      talkers: day.engagement.talkers,
      week: { newMembers: week.headline.newMembers.n, trialsStarted: week.headline.trialsStarted.n, revenueCents: week.headline.revenueCents.n, skaiyMessages: week.headline.skaiyMessages.n }
    },
    now: day.now,
    ads: {
      meta: ads.connected ? { spendCents: sum('spendCents'), impressions: sum('impressions'), clicks: sum('clicks'), leads: sum('leads'), trials: sum('trials'), campaigns: camps } : null,
      onSite: { metaVisits, metaLeads, sources: (day.sources || []).slice(0, 5) }
    },
    attention: (day.attention || []).filter(a => a.level !== 'info').slice(0, 5)
  }
}

// Leave your own member account(s) out: their messages, payments, bookings and subscriptions too.
export function withoutMembers(rows, emails = []) {
  const out = new Set(emails.map(e => String(e).trim().toLowerCase()).filter(Boolean))
  if (!out.size) return rows
  const gone = (rows.members || []).filter(m => out.has(String(m.email || '').toLowerCase()))
  const ids = new Set(gone.map(m => m.id))
  const subs = new Set(gone.map(m => m.stripe_subscription_id).filter(Boolean))
  const custs = new Set(gone.map(m => m.stripe_customer_id).filter(Boolean))
  return {
    ...rows,
    members: (rows.members || []).filter(m => !ids.has(m.id)),
    leads: (rows.leads || []).filter(l => !out.has(String(l.email || '').toLowerCase())),
    messages: (rows.messages || []).filter(x => !ids.has(x.member_id)),
    payments: (rows.payments || []).filter(p => !ids.has(p.member_id) && !out.has(String(p.email || '').toLowerCase())),
    bookings: (rows.bookings || []).filter(b => !ids.has(b.newpage_member_id)),
    subscriptions: (rows.subscriptions || []).filter(x => !subs.has(x.id) && !custs.has(typeof x.customer === 'string' ? x.customer : x.customer?.id))
  }
}

export function buildReport({ now = Date.now(), rows: allRows, ads = { connected: false, campaigns: [] }, warnings = [], excludeEmails = [] }) {
  const rows = withoutMembers(allRows, excludeEmails)
  const sites = BRANDS.map(b => site(b, rows, now, ads))
  const other = ads.campaigns.filter(c => c.brand === 'other')
  const warn = [...warnings, ...(ads.error ? [ads.error] : [])]
  if (!ads.connected) warn.push('Meta ad spend isn’t connected (set META_ADS_TOKEN and META_AD_ACCOUNT_ID in Vercel). Ad numbers below come from the site’s own tracking.')
  if (other.length) warn.push(`${other.length} Meta campaign${other.length === 1 ? '' : 's'} didn’t say DWL or AICC in the name: ${other.map(c => c.campaign).join(', ')}`)
  const report = { generatedAt: new Date(now).toISOString(), period: 'last 24 hours, compared with the 24 hours before', sites, otherCampaigns: other, warnings: warn }
  report.text = toText(report)
  return report
}

export function toText(r) {
  const lines = [`Daily Ads and Usage summary · ${new Date(r.generatedAt).toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', weekday: 'long', day: 'numeric', month: 'long' })}`, `(${r.period})`, '']
  for (const s of r.sites) {
    const u = s.usage
    lines.push(`== ${s.name} ==`)
    lines.push('Ads')
    if (s.ads.meta) {
      const m = s.ads.meta
      lines.push(`  Meta spend ${money(m.spendCents)} · ${m.impressions.toLocaleString('en-AU')} impressions · ${m.clicks} link clicks · ${m.leads} leads · ${m.trials} trials${m.leads ? ` · ${money(Math.round(m.spendCents / m.leads))} per lead` : ''}`)
    }
    lines.push(`  Visits from Meta ads (site tracking): ${s.ads.onSite.metaVisits} · leads from Meta ads: ${s.ads.onSite.metaLeads}`)
    lines.push('Usage')
    if (u.quizResults) lines.push(`  Quiz results: ${u.quizResults.n}${delta(u.quizResults)}`)
    lines.push(`  Leads: ${u.leads.n}${delta(u.leads)} · new members: ${u.newMembers.n}${delta(u.newMembers)} · trials started: ${u.trialsStarted.n}${delta(u.trialsStarted)}`)
    lines.push(`  Revenue: ${money(u.revenueCents.n)}${delta(u.revenueCents)} · sessions booked: ${u.sessionsBooked.n}`)
    lines.push(`  Skaiy: ${u.skaiyMessages.n} messages${delta(u.skaiyMessages)} from ${u.talkers} member${u.talkers === 1 ? '' : 's'}`)
    lines.push(`  Now: ${s.now.payingMembers} paying · ${s.now.onTrial} on trial · ${money(s.now.mrrCents)} MRR · ${s.now.signedInThisWeek} signed in this week`)
    lines.push(`  Last 7 days: ${u.week.newMembers} new members · ${u.week.trialsStarted} trials · ${money(u.week.revenueCents)} revenue · ${u.week.skaiyMessages} Skaiy messages`)
    for (const a of s.attention) lines.push(`  ! ${a.text.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, t => new Date(t).toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short' }))}`)
    lines.push('')
  }
  for (const w of r.warnings) lines.push(`Note: ${w}`)
  return lines.join('\n').trim()
}
