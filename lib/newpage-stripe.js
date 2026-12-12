import Stripe from 'stripe'
import { PRICE, hoursTotalCents, TRIAL_DAYS, CREDITS_PACK } from './newpage-pricing.js'

let client = null
export const stripe = () => (client ||= new Stripe(process.env.STRIPE_SECRET_KEY))
export const setStripe = c => { client = c } // for tests

const base = () => process.env.NEXT_PUBLIC_URL || 'https://aicareercoach.net'
const line = (name, cents, quantity = 1) => ({ quantity, price_data: { currency: 'aud', unit_amount: cents, product_data: { name } } })

// What Stripe Checkout is asked to charge. Built here from the fixed prices only.
export function joinSessionParams({ email, name, hours }) {
  const meta = { kind: 'newpage_join', email, name: name || '', hours: String(hours) }
  return {
    mode: 'payment', customer_email: email,
    line_items: [line('AI Career Coach: 4 weeks with a coach in your corner', PRICE.programCents), ...(hours ? [line('Extra 1:1 hour with your coach', PRICE.hourCents, hours)] : [])],
    metadata: meta, payment_intent_data: { metadata: meta, description: 'AI Career Coach' },
    success_url: `${base()}/join?done=1&sid={CHECKOUT_SESSION_ID}`, cancel_url: `${base()}/join?cancelled=1`
  }
}

export function renewSessionParams({ member }) {
  const meta = { kind: 'newpage_renew', memberId: member.id }
  return {
    mode: 'payment', customer_email: member.email,
    line_items: [line('AI Career Coach: one more month, with a 1:1 session', PRICE.renewCents)],
    metadata: meta, payment_intent_data: { metadata: meta, description: 'AI Career Coach renewal' },
    success_url: `${base()}/app?paid=renew`, cancel_url: `${base()}/app`
  }
}

export function hoursSessionParams({ member, hours }) {
  const meta = { kind: 'newpage_hours', memberId: member.id, hours: String(hours) }
  return {
    mode: 'payment', customer_email: member.email,
    line_items: [line('Session with a human career coach (per hour)', PRICE.hourCents, hours)],
    metadata: meta, payment_intent_data: { metadata: meta, description: 'AI Career Coach: sessions with a human coach' },
    success_url: `${base()}/app?paid=hours`, cancel_url: `${base()}/app`
  }
}

// A one-off top-up of Pip messages. With a customer on file Stripe offers the saved card.
export function creditsSessionParams({ member }) {
  const meta = { kind: 'newpage_credits', memberId: member.id, messages: String(CREDITS_PACK) }
  return {
    mode: 'payment', ...(member.stripe_customer_id ? { customer: member.stripe_customer_id } : { customer_email: member.email }),
    line_items: [line(`${CREDITS_PACK} more messages with Pip`, PRICE.creditsCents)],
    metadata: meta, payment_intent_data: { metadata: meta, description: 'AI Career Coach: Pip message top-up' },
    success_url: `${base()}/app?paid=credits#coach`, cancel_url: `${base()}/app#coach`
  }
}

// Pip and the tools, $25 a month, as a Stripe subscription. The first month is
// charged at checkout; Stripe charges each month after that and tells us by webhook.
// With a trial, the card is taken now and the first $25 is charged when the trial ends.
export function toolsSessionParams({ email, name, demoMember = '' }) {
  const trial = TRIAL_DAYS()
  // demo_member: a demo visitor keeping what Pip knows. The paid checkout turns that same member into the paid one.
  const meta = { kind: 'newpage_tools', email, name: name || '', trial: String(trial), ...(demoMember ? { demo_member: demoMember } : {}) }
  return {
    mode: 'subscription', customer_email: email,
    line_items: [{ quantity: 1, price_data: { currency: 'aud', unit_amount: PRICE.toolsCents, recurring: { interval: 'month' }, product_data: { name: 'AI Career Coach monthly membership' } } }],
    metadata: meta, subscription_data: { metadata: meta, ...(trial ? { trial_period_days: trial } : {}) },
    ...(trial ? { payment_method_collection: 'always' } : {}),
    allow_promotion_codes: true,
    success_url: `${base()}/join?done=1&sid={CHECKOUT_SESSION_ID}`, cancel_url: demoMember ? `${base()}/app#coach` : `${base()}/?cancelled=1`
  }
}

// Stripe's own page for changing a card or cancelling.
export async function billingPortalUrl(customerId) {
  const s = await stripe().billingPortal.sessions.create({ customer: customerId, return_url: `${base()}/app#me` })
  return s.url
}

export { hoursTotalCents }
