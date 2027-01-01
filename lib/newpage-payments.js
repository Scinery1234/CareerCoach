import { supabase } from './supabase.js'
import { grantMember, releaseEmail } from './newpage-grant.js'
import { renewedUntil, hasAccess, hasMembership } from './newpage-members.js'
import { stripe } from './newpage-stripe.js'
import { cleanHours, CREDITS_PACK } from './newpage-pricing.js'
import { sendMail, fromAddress } from './newpage-mail.js'
import { grantPass, PASS_KINDS } from './newpage-passes.js'
import { WHOLE } from '../content/compass.js'
import { signChatLink } from './newpage-auth.js'
import { receiptEmail } from './newpage-program-mail.js'
import { nextStart } from '../content/start-dates.js'
import { trialEndingEmail, paymentFailedEmail, cancelledEmail, brandFrom, brandOf } from './newpage-emails.js'

const KINDS = { newpage_program: 'join', newpage_renew: 'renew', newpage_hours: 'hours', newpage_tools: 'tools', newpage_credits: 'credits', newpage_doc: 'doc' }

const idOf = v => (typeof v === 'string' ? v : v?.id) || null

// Ends a Stripe subscription. One that has already ended is fine.
async function endSubscription(id) {
  try { await stripe().subscriptions.cancel(id) } catch (err) { if (err?.code !== 'resource_missing') throw err }
}

// The start date a buyer was shown when they paid. If it's missing, or already well past
// (Stripe can retry for days), they get the next one instead.
export function paidStart(starts, now = Date.now()) {
  const t = Date.parse(starts || '')
  return t > now - 2 * 24 * 3600e3 && t < now + 60 * 24 * 3600e3 ? t : nextStart(now)
}

// The program includes everything in the $25 membership, so someone who had one stops paying for
// it. Ours is let go first, so Stripe's "subscription ended" doesn't shorten the access they have;
// if Stripe can't end it, it's put back and this throws, before anything has been given.
export async function stopMembership(email) {
  const { data: m } = await supabase.from('newpage_members').select('id, stripe_subscription_id').eq('email', email).maybeSingle()
  if (!m?.stripe_subscription_id) return false
  await supabase.from('newpage_members').update({ stripe_subscription_id: null, cancel_at: null }).eq('id', m.id)
  try { await endSubscription(m.stripe_subscription_id) } catch (err) {
    await supabase.from('newpage_members').update({ stripe_subscription_id: m.stripe_subscription_id }).eq('id', m.id)
    throw err
  }
  return true
}

// How long a free visitor's access stays open after paying for one document. The whole Compass has longer.
export const DOC_DAYS = 7
const PASS_WHAT = { cover: 'One finished cover letter, with up to 3 rounds of changes', resume: 'One finished resume, with up to 3 rounds of changes', compass: WHOLE.name }

// Acts on a paid Stripe Checkout session: gives access, adds a month, or adds hours.
// Stripe may send the same event more than once; each session is acted on once.
// Throws if it fails, so Stripe tries again.
export async function applyCheckout(session) {
  const m = session.metadata || {}
  const kind = KINDS[m.kind]
  // A membership that starts with a free trial is 'no_payment_required' at checkout: the card is saved, nothing is charged yet.
  const trialStart = kind === 'tools' && session.payment_status === 'no_payment_required' && Number(m.trial) > 0
  if (!kind || (session.payment_status !== 'paid' && !trialStart)) return { ignored: true }

  const hours = cleanHours(m.hours) || 0
  const { data: claimed } = await supabase.from('newpage_payments')
    .upsert({ stripe_session_id: session.id, kind, email: (m.email || session.customer_email || '').toLowerCase() || null, amount_cents: session.amount_total ?? null, hours }, { onConflict: 'stripe_session_id', ignoreDuplicates: true })
    .select('id')
  if (!claimed || !claimed.length) return { duplicate: true }

  try {
    if (kind === 'tools') {
      const email = (m.email || session.customer_email || '').toLowerCase()
      if (!email) throw new Error('No email on the payment')
      const trialDays = trialStart ? Number(m.trial) : 0
      const subId = idOf(session.subscription)
      await releaseEmail(email)
      const { data: before } = await supabase.from('newpage_members').select('*').eq('email', email).maybeSingle()
      // They already have a membership (two tabs, or someone else used their email): keep the one they have and
      // stop this one, so nobody pays twice or loses time. If this one was paid for, its month is added on.
      if (hasMembership(before) && before.stripe_subscription_id !== subId) {
        if (subId) await endSubscription(subId)
        if (!trialStart && before.access_until) await supabase.from('newpage_members').update({ access_until: renewedUntil(before.access_until) }).eq('id', before.id)
        await supabase.from('newpage_payments').update({ member_id: before.id }).eq('stripe_session_id', session.id)
        return { already: before.id, kind }
      }
      // A demo visitor keeping what Skaiy knows: give the demo member the paid email and plan first, so the grant below
      // finds and updates that same member and everything Skaiy learned about them stays. If the demo is already gone, or
      // the email belongs to someone else, this simply joins as a new member, as before.
      if (m.demo_member && /^[0-9a-f-]{36}$/i.test(m.demo_member)) {
        const { data: kept, error: keepErr } = await supabase.from('newpage_members')
          .update({ email, name: m.name || null, source: 'tools', demo_messages: 0, demo_docs: 0, demo_code: null, demo_need: null, demo_source: null, demo_email: null, demo_keep_until: null, program_emails: true, reminders: true })
          .eq('id', m.demo_member).eq('source', 'demo').select('id')
        if (keepErr) console.error('Could not carry the demo over, joining as a new member instead:', keepErr.message)
        else if (!kept?.length) console.warn('Demo to keep was already gone or converted:', m.demo_member)
      }
      const r = await grantMember({ email, name: m.name || '', source: 'tools', access: '1m', sessionsIncluded: 0, addToExisting: false, welcome: true, plan: 'tools', trialDays, brand: m.brand === 'dwl' ? 'dwl' : 'aicc' })
      if (r.error) throw new Error(r.error)
      // A trial runs to its end plus a day of grace; the first invoice.paid extends it when the card works.
      const trialUntil = trialStart ? { access_until: new Date(Date.now() + (trialDays + 1) * 24 * 3600e3).toISOString() } : {}
      await supabase.from('newpage_members').update({ stripe_customer_id: idOf(session.customer), stripe_subscription_id: subId, cancel_at: null, ...trialUntil }).eq('email', email)
      // Joining never takes away access they already had (a scholarship, a pass, or no end date).
      if (hasAccess(before)) {
        const { data: now } = await supabase.from('newpage_members').select('access_until').eq('email', email).maybeSingle()
        if (!before.access_until || new Date(before.access_until) > new Date(now?.access_until || 0)) await supabase.from('newpage_members').update({ access_until: before.access_until }).eq('email', email)
      }
      // Back after their access ended: an old subscription Stripe is still trying to charge must not run beside this one.
      if (before?.stripe_subscription_id && before.stripe_subscription_id !== subId) await endSubscription(before.stripe_subscription_id).catch(err => console.error('Could not end their old subscription:', err.message))
      if (!trialStart) await sendReceipt({ session, email, name: m.name, what: 'AI Career Coach monthly membership (first month)', until: (await supabase.from('newpage_members').select('access_until').eq('email', email).maybeSingle()).data?.access_until })
      return { granted: email, kind, trial: trialDays }
    }
    if (kind === 'credits') {
      const add = Number(m.messages) || CREDITS_PACK
      const { data: member } = await supabase.from('newpage_members').select('id, email, name, message_credits').eq('id', m.memberId).maybeSingle()
      if (!member) throw new Error('No member for the top-up')
      const { error } = await supabase.from('newpage_members').update({ message_credits: (member.message_credits || 0) + add }).eq('id', member.id)
      if (error) throw error
      await supabase.from('newpage_payments').update({ member_id: member.id }).eq('stripe_session_id', session.id)
      await sendReceipt({ session, email: member.email, name: member.name, what: `${add} more messages with Skaiy` })
      return { updated: member.id, kind, credits: add }
    }
    if (kind === 'doc') {
      if (!PASS_KINDS.includes(m.doc)) throw new Error('Unknown document on the payment')
      const { data: member } = await supabase.from('newpage_members').select('*').eq('id', m.memberId).maybeSingle()
      if (!member) throw new Error('No member for the document')
      const email = (session.customer_details?.email || session.customer_email || member.demo_email || '').toLowerCase()
      // They've paid, so their free chat stays open for longer: time to finish it and change it.
      const end = new Date(Date.now() + (m.doc === 'compass' ? WHOLE.days : DOC_DAYS) * 864e5)
      const until = new Date(member.access_until || 0) > end ? member.access_until : end.toISOString()
      const { error } = await supabase.from('newpage_members').update({ access_until: until, ...(email && !member.demo_email ? { demo_email: email } : {}) }).eq('id', member.id)
      if (error) throw error
      await grantPass(member.id, m.doc) // last of the steps that can fail, so a retry never gives two
      await supabase.from('newpage_payments').update({ member_id: member.id, email: email || null, ...(member.uncounted ? { uncounted: true } : {}) }).eq('stripe_session_id', session.id)
      if (email) await sendReceipt({ session, email, name: member.name, brand: m.brand === 'dwl' ? 'dwl' : 'aicc', what: PASS_WHAT[m.doc], until, link: `/app?t=${encodeURIComponent(signChatLink(member.id))}#tools/${m.doc}` })
      return { updated: member.id, kind, doc: m.doc }
    }
    if (kind === 'join') {
      const email = (m.email || session.customer_email || '').toLowerCase()
      if (!email) throw new Error('No email on the payment')
      await stopMembership(email)
      const r = await grantMember({ email, name: m.name || '', source: 'purchase', access: '4w', sessionsIncluded: 1 + hours, welcome: true, brand: 'dwl', startsAt: paidStart(m.starts) })
      if (r.error) throw new Error(r.error)
      await carryCompass(email).catch(err => console.error('Could not bring their Compass across:', err.message)) // they've joined either way
      await sendReceipt({ session, email, name: m.name, brand: 'dwl', what: 'The four-week program and a 1:1 session with a human coach' + (hours ? `, plus ${hours} extra session${hours === 1 ? '' : 's'}` : ''), until: (await supabase.from('newpage_members').select('access_until').eq('email', email).maybeSingle()).data?.access_until })
      return { granted: email }
    }
    const { data: member } = await supabase.from('newpage_members').select('id, access_until, sessions_included').eq('id', m.memberId).maybeSingle()
    if (!member) throw new Error('Unknown member on the payment')
    const patch = kind === 'renew'
      ? { access_until: renewedUntil(member.access_until), sessions_included: (member.sessions_included ?? 1) + 1, status: 'active', access_ended_at: null, memory_reminder: 0, memory_state: 'active', memory_trashed_at: null }
      : { sessions_included: (member.sessions_included ?? 1) + hours }
    const { error } = await supabase.from('newpage_members').update(patch).eq('id', member.id)
    if (error) throw error
    await supabase.from('newpage_payments').update({ member_id: member.id }).eq('stripe_session_id', session.id)
    const { data: who } = await supabase.from('newpage_members').select('email, name, access_until').eq('id', member.id).maybeSingle()
    if (who) await sendReceipt({ session, email: who.email, name: who.name, what: kind === 'renew' ? 'AI Career Coach: one more month and a 1:1 session with a human coach' : `${hours} hour${hours === 1 ? '' : 's'} with a human career coach`, until: kind === 'renew' ? who.access_until : null })
    return { updated: member.id, kind }
  } catch (err) {
    await supabase.from('newpage_payments').delete().eq('stripe_session_id', session.id)
    throw err
  }
}

// Someone who did the Compass in a free chat and then joins the program with the same email keeps it,
// and any reports they made. It's copied, never moved: the free chat itself stays separate, because
// whoever opened it may not be the person who owns this address, and must not end up inside their account.
export async function carryCompass(email) {
  const { data: me } = await supabase.from('newpage_members').select('id').eq('email', email).maybeSingle()
  if (!me) return false
  const { data: mine } = await supabase.from('newpage_tools').select('data').eq('member_id', me.id).eq('tool', 'compass').maybeSingle()
  if (mine) return false // they have one already, and it stays as it is
  const { data: chats } = await supabase.from('newpage_members').select('id').eq('source', 'demo').eq('demo_email', email).order('created_at', { ascending: false }).limit(5)
  for (const c of chats || []) {
    const { data: theirs } = await supabase.from('newpage_tools').select('data').eq('member_id', c.id).eq('tool', 'compass').maybeSingle()
    if (!theirs?.data) continue
    const { error } = await supabase.from('newpage_tools').upsert({ member_id: me.id, tool: 'compass', data: theirs.data, updated_at: new Date().toISOString() }, { onConflict: 'member_id,tool' })
    if (error) throw new Error(error.message)
    const { data: reports } = await supabase.from('newpage_docs').select('kind, title, content, created_at').eq('member_id', c.id).eq('kind', 'report').limit(10)
    if (reports?.length) await supabase.from('newpage_docs').insert(reports.map(d => ({ member_id: me.id, kind: d.kind, title: d.title, content: d.content, created_at: d.created_at })))
    return true
  }
  return false
}

// A receipt is a courtesy: if it can't be sent, the payment still stands.
// The brand is the member's own, looked up by email unless the caller knows it. `what`
// may name AI Career Coach; a Do With Life member sees their own brand instead.
async function sendReceipt({ session, email, name, what, until, brand, link }) {
  try {
    if (!brand) brand = (await supabase.from('newpage_members').select('brand').eq('email', email).maybeSingle()).data?.brand
    const B = brandOf(brand)
    const mail = receiptEmail({ name, what: String(what).replace(/AI Career Coach/g, B.name), amountCents: session.amount_total ?? 0, date: new Date().toISOString(), ref: String(session.id).slice(-12), accessUntil: until, brand: B.id, link: link ? B.base() + link : null })
    await sendMail({ from: B.id === 'dwl' ? brandFrom(B.id) : fromAddress(), to: email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
  } catch (err) { console.error('Receipt email failed:', err.message) }
}

// Stripe charged another month of the tools membership: extend access to the end of the period Stripe says.
export async function applyInvoicePaid(invoice) {
  const subId = typeof invoice.subscription === 'string' ? invoice.subscription : invoice.subscription?.id
  if (!subId || invoice.billing_reason === 'subscription_create') return { ignored: true } // the first month is handled at checkout
  const { data: member } = await supabase.from('newpage_members').select('id, email, name, access_until').eq('stripe_subscription_id', subId).maybeSingle()
  if (!member) return { ignored: true, why: 'no member for subscription' }
  const { data: claimed } = await supabase.from('newpage_payments').upsert({ stripe_session_id: `inv_${invoice.id}`, kind: 'tools_month', email: member.email, member_id: member.id, amount_cents: invoice.amount_paid ?? null }, { onConflict: 'stripe_session_id', ignoreDuplicates: true }).select('id')
  if (!claimed || !claimed.length) return { duplicate: true }
  const periodEnd = invoice.lines?.data?.[0]?.period?.end
  const until = periodEnd ? new Date(periodEnd * 1000 + 24 * 3600e3) : new Date(Math.max(Date.now(), new Date(member.access_until || 0).getTime()) + 31 * 24 * 3600e3)
  await supabase.from('newpage_members').update({ access_until: until.toISOString(), status: 'active', cancel_at: null, access_ended_at: null, memory_reminder: 0, memory_state: 'active', memory_trashed_at: null }).eq('id', member.id)
  await sendReceipt({ session: { amount_total: invoice.amount_paid, id: invoice.id }, email: member.email, name: member.name, what: 'AI Career Coach monthly membership', until: until.toISOString() })
  return { extended: member.id }
}

// Three days before a free trial ends, Stripe says so. Tell the member what happens next, plainly.
export async function applyTrialWillEnd(subscription) {
  const { data: member } = await supabase.from('newpage_members').select('*').eq('stripe_subscription_id', subscription.id).maybeSingle()
  if (!member) return { ignored: true }
  const ends = subscription.trial_end ? new Date(subscription.trial_end * 1000) : null
  const { data: already } = await supabase.from('newpage_payments').upsert({ stripe_session_id: `trialend_${subscription.id}`, kind: 'tools_month', email: member.email, member_id: member.id, amount_cents: 0 }, { onConflict: 'stripe_session_id', ignoreDuplicates: true }).select('id')
  if (!already || !already.length) return { duplicate: true }
  try {
    const mail = trialEndingEmail({ name: member.name, ends, brand: member.brand })
    await sendMail({ from: brandFrom(member.brand), to: member.email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
  } catch (err) { console.error('Trial-ending email failed:', err.message) }
  return { told: member.id }
}

// A renewal charge failed (Stripe keeps retrying): tell the member how to fix it, once per invoice.
export async function applyPaymentFailed(invoice) {
  const subId = typeof invoice.subscription === 'string' ? invoice.subscription : invoice.subscription?.id
  if (!subId) return { ignored: true }
  const { data: member } = await supabase.from('newpage_members').select('*').eq('stripe_subscription_id', subId).maybeSingle()
  if (!member) return { ignored: true, why: 'no member for subscription' }
  const { data: claimed } = await supabase.from('newpage_payments').upsert({ stripe_session_id: `failed_${invoice.id}`, kind: 'tools_month', email: member.email, member_id: member.id, amount_cents: 0 }, { onConflict: 'stripe_session_id', ignoreDuplicates: true }).select('id')
  if (!claimed || !claimed.length) return { duplicate: true }
  try {
    const mail = paymentFailedEmail({ name: member.name, until: member.access_until, brand: member.brand })
    await sendMail({ from: brandFrom(member.brand), to: member.email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
  } catch (err) { console.error('Payment-failed email failed:', err.message) }
  return { told: member.id }
}

// They cancelled (or Stripe gave up charging): access runs to the end of what they paid for, then stops.
export async function applySubscriptionEnded(subscription) {
  const { data: member } = await supabase.from('newpage_members').select('id, access_until').eq('stripe_subscription_id', subscription.id).maybeSingle()
  if (!member) return { ignored: true }
  const end = subscription.current_period_end ? new Date(subscription.current_period_end * 1000) : new Date()
  const until = member.access_until && new Date(member.access_until) < end ? member.access_until : end.toISOString()
  await supabase.from('newpage_members').update({ cancel_at: until, access_until: until }).eq('id', member.id)
  return { cancelled: member.id }
}

// They asked Stripe to cancel at the end of the period (or changed their mind).
export async function applySubscriptionUpdated(subscription) {
  const { data: member } = await supabase.from('newpage_members').select('*').eq('stripe_subscription_id', subscription.id).maybeSingle()
  if (!member) return { ignored: true }
  const cancelAt = subscription.cancel_at_period_end && subscription.current_period_end ? new Date(subscription.current_period_end * 1000).toISOString() : null
  await supabase.from('newpage_members').update({ cancel_at: cancelAt }).eq('id', member.id)
  if (cancelAt && !member.cancel_at) {
    try {
      const mail = cancelledEmail({ name: member.name, until: cancelAt, brand: member.brand })
      await sendMail({ from: brandFrom(member.brand), to: member.email, reply_to: process.env.ADMIN_EMAIL, subject: mail.subject, html: mail.html })
    } catch (err) { console.error('Cancellation email failed:', err.message) }
  }
  return { updated: member.id, cancelAt }
}
