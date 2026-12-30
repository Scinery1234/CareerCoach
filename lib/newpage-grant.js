import { sendMail } from './newpage-mail.js'
import { supabase } from './supabase.js'
import { memberWelcomeEmail, toolsWelcomeEmail, APP_URL, brandFrom, cleanBrand } from './newpage-emails.js'
import { signMagic } from './newpage-auth.js'
import { ACCESS, joinDates } from './newpage-members.js'
import { DEMO } from './newpage-demo-config.js'
import { randomUUID } from 'node:crypto'

// A free chat is not an account, so it never holds an email someone is joining with. Any that does
// gets a made-up address instead, and stays a free chat.
export async function releaseEmail(email) {
  const { data } = await supabase.from('newpage_members').select('id').eq('email', email).eq('source', 'demo')
  for (const m of data || []) await supabase.from('newpage_members').update({ email: `demo-${randomUUID()}@${DEMO.domain}` }).eq('id', m.id)
}

// Gives someone access to AI Career Coach. Used by the admin page, by a scholarship
// code, and by a paid checkout. Safe to call twice for the same person.
//   sessionsIncluded: how many 1:1 sessions come with this grant
//   startsAt: the program start they joined for, in milliseconds (left out = it starts now)
//   addToExisting: for someone already a member, add those sessions (false = leave their sessions alone)
// Returns { ok, quadrant, restored, welcomeSent, startsAt } or { error }.
export async function grantMember({ email, name = '', source = 'manual', access = '4w', sessionsIncluded = 1, addToExisting = true, welcome = true, plan = 'program', trialDays = 0, brand, pass = false, startsAt = null }) {
  const { data: lead } = await supabase.from('newpage_leads')
    .select('id, name, quadrant, answers, personal').eq('email', email).eq('superseded', false)
    .order('created_at', { ascending: false }).limit(1).maybeSingle()

  await releaseEmail(email)
  // select('*'): the brand column may not exist yet in an older database.
  const { data: existing } = await supabase.from('newpage_members').select('*').eq('email', email).maybeSingle()
  // A premium pass is a free paid membership: never put one over someone who is paying.
  if (pass && existing?.stripe_customer_id && existing.source === 'tools' && existing.status === 'active' && (!existing.access_until || new Date(existing.access_until).getTime() > Date.now())) return { error: 'They already have a paid membership, so a pass isn’t needed.' }
  const dates = startsAt ? joinDates(startsAt, existing) : null
  const until = dates ? dates.access_until : ACCESS[access] ? new Date(Date.now() + ACCESS[access]).toISOString() : null
  let error
  if (existing) {
    // Re-joining restores access without wiping their progress, and adds to their sessions.
    // Coming back after access ended starts their four weeks (and the daily emails) again;
    // a renewal while still active carries on where they are.
    const lapsed = existing.status !== 'active' || (existing.access_until && new Date(existing.access_until).getTime() < Date.now())
    const restart = dates ? { plan_started_at: dates.plan_started_at } : lapsed ? { plan_started_at: new Date().toISOString() } : {}
    const fromLead = !existing.quadrant && lead?.quadrant ? { quadrant: lead.quadrant, answers: lead.answers || null, personal: lead.personal || {}, lead_id: lead.id } : {}
    ;({ error } = await supabase.from('newpage_members').update({ ...restart, ...fromLead, status: 'active', access_ended_at: null, memory_reminder: 0, memory_state: 'active', memory_trashed_at: null, source, name: name || lead?.name || null, access_until: until, sessions_included: addToExisting ? (existing.sessions_included ?? 0) + sessionsIncluded : (existing.sessions_included ?? 1) }).eq('id', existing.id))
  } else {
    ;({ error } = await supabase.from('newpage_members').insert({
      email, name: name || lead?.name || null, source, status: 'active',
      quadrant: lead?.quadrant || null, answers: lead?.answers || null, personal: lead?.personal || {}, lead_id: lead?.id || null,
      plan_started_at: dates?.plan_started_at || new Date().toISOString(), access_until: until, sessions_included: sessionsIncluded
    }))
  }
  if (error) { console.error('Grant failed:', error); return { error: 'Could not save the member.' } }
  // Which site they joined on (dowithlife.com or aicareercoach.net). Kept for an existing member when not given.
  // Written on its own, so a database without the brand column still lets people join.
  const B = cleanBrand(brand || existing?.brand)
  if (brand) {
    const { error: brandErr } = await supabase.from('newpage_members').update({ brand: B }).eq('email', email)
    if (brandErr) console.error('Could not save the member’s brand (run the Do With Life SQL):', brandErr.message)
  }
  if (lead) await supabase.from('newpage_leads').update({ converted_at: new Date().toISOString() }).eq('id', lead.id)
  await supabase.from('clients').update({ status: 'active', updated_at: new Date().toISOString() }).eq('email', email)

  let welcomeSent = false
  if (welcome) {
    const link = `${APP_URL(B)}?t=${encodeURIComponent(signMagic(email, '7d'))}`
    const mail = plan === 'tools' ? toolsWelcomeEmail({ name: name || lead?.name, link, hasPlan: !!lead?.quadrant, trialDays, passUntil: pass ? until : null, brand: B }) : memberWelcomeEmail({ name: name || lead?.name, link, hasPlan: !!(existing?.quadrant || lead?.quadrant), brand: B, startsAt: dates?.plan_started_at, midway: dates?.midway })
    try {
      await sendMail({ from: brandFrom(B), to: email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
      welcomeSent = true
    } catch (err) { console.error('Welcome email failed:', err) }
  }
  return { ok: true, quadrant: lead?.quadrant || null, restored: !!existing, created: !existing, welcomeSent, startsAt: dates?.plan_started_at || null }
}
