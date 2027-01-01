// The $1 step for free visitors (see lib/newpage-passes.js): before a cover letter is written, and
// for the Word file of a resume they have already seen. Members and testers never see it.
import { h } from './ui.js'

const KEY = 'np-pay-draft'
const P = { busy: '', err: '', wants: null, wantsFor: '', pending: null, back: null }

const passOf = (ctx, kind) => ctx.S.me?.member?.demo?.passes?.[kind] || null
export const mustPay = (ctx, kind) => { const p = passOf(ctx, kind); return !!p && p.left < 1 }
export const isPaying = (ctx, kind) => !!passOf(ctx, kind)
// The document is written: the next one needs its own payment.
export function passSpent(ctx, kind) { const p = passOf(ctx, kind); if (p) p.left = Math.max(0, p.left - 1) }
export function passRefused(ctx, kind, err) { const p = passOf(ctx, kind); if (p && err.code === 'needs_pass') p.left = 0; return !!p && err.code === 'needs_pass' }

// What they are working on is kept with their account, so it is there after paying, in another tab
// or on another phone. This tab holds a copy in case that save fails.
export const saveDraft = (ctx, kind, draft) => ctx.call('/api/newpage/app', { action: 'draft_save', doc: kind, draft })
async function stash(ctx, kind, draft) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ kind, draft })) } catch { /* private mode, or too big */ }
  await saveDraft(ctx, kind, draft).catch(() => {})
}
export async function takeDraft(ctx, kind) {
  const kept = await ctx.call('/api/newpage/app', { action: 'draft_get', doc: kind }).then(d => d.draft, () => null)
  let here = null
  try { const d = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (d?.kind === kind) { here = d.draft; sessionStorage.removeItem(KEY) } } catch { /* private mode */ }
  const d = kept || here
  return d && Object.keys(d).length ? d : null
}
// A payment that hasn't landed yet, and what went wrong with one (whole.js).
export const pendingPass = kind => (P.pending?.kind === kind ? P.pending.sid : null)
export const passError = kind => (P.errFor === kind ? P.err : '')
// True once, after a payment for this kind has come through.
export function justPaid(kind) { if (P.back !== kind) return false; P.back = null; return true }

export const paidNote = (ctx, kind) => isPaying(ctx, kind) && !mustPay(ctx, kind) && h('p', { class: 'small pass-paid', role: 'status' }, h('b', {}, 'Paid. '), kind === 'resume' ? 'One Word file, with 3 rounds of changes.' : 'One finished cover letter, with up to 3 rounds of changes.')

// Back from Stripe. Its own message to the server may still be on its way, so ask a few times. Until
// it lands the pay button stays away, so nobody pays twice.
export async function claimPass(ctx, kind, sid, tries = 4) {
  P.pending = { kind, sid }; P.err = ''; P.errFor = kind
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise(r => setTimeout(r, 1500))
    try {
      const d = await ctx.call('/api/newpage/app', { action: 'doc_claim', sid })
      const demo = ctx.S.me?.member.demo // not loaded yet when they are back to open a Compass that had closed
      if (d.passes && demo) demo.passes = d.passes
      if (d.until && demo) demo.until = d.until
      if (d.paid && (!d.passes || d.passes[kind].left > 0)) { P.pending = null; P.back = kind; if (d.count) window.trackSale?.(sid, 'Purchase', { value: d.amountCents / 100, currency: 'AUD', what: kind }); return }
    } catch (e) { if (e.status === 400 || e.status === 404) { P.pending = null; P.err = e.message; return } }
  }
}

// o: job (the ad so far), ready() → a message when something is missing, draft() → what to keep
export function payCard(ctx, kind, o) {
  const file = kind === 'resume', again = passOf(ctx, kind).bought > 0
  const go = (key, fn) => async () => {
    if (P.busy) return
    P.busy = key; P.err = ''; ctx.render()
    try { await fn() } catch (e) { P.err = e.message }
    P.busy = ''; ctx.render()
  }
  const pay = go('pay', async () => {
    const missing = o.ready()
    if (missing) throw new Error(missing)
    const d = await ctx.call('/api/newpage/app', { action: 'doc_checkout', doc: kind })
    await stash(ctx, kind, o.draft())
    location.href = d.url
    await new Promise(() => {}) // the page is leaving
  })
  const look = go('look', async () => {
    const ad = o.job().trim()
    P.wants = (await ctx.call('/api/newpage/demo', { action: 'job_ad', token: ctx.token(), ad })).wants; P.wantsFor = ad
  })
  if (P.pending?.kind === kind) return h('div', { class: 'next-card pass-card', role: 'status' },
    h('h3', {}, 'Your payment is coming through'), h('p', {}, 'This usually takes a few seconds. You won’t need to pay again.'),
    h('button', { class: 'btn btn-primary', type: 'button', disabled: !!P.busy, onclick: go('claim', () => claimPass(ctx, kind, P.pending.sid, 2)) }, P.busy === 'claim' ? 'Checking…' : 'Check again'))
  let justSaw = false // on the page before this one (try/steps.js)
  try { justSaw = sessionStorage.getItem('np-ad-seen') === o.job().trim() } catch { /* private mode */ }
  const seen = P.wants && P.wantsFor === o.job().trim()
  return h('div', { class: 'next-card pass-card' },
    h('h3', {}, file ? 'Happy with it? Get the Word file.' : again ? 'Want another cover letter?' : 'Your letter is one step away'),
    seen && h('div', { class: 'pass-wants' }, h('b', {}, 'What this employer wants most'), h('ol', {}, P.wants.map(w => h('li', {}, w.want)))),
    !file && !seen && !again && !justSaw && h('button', { class: 'link-btn blue', type: 'button', disabled: !!P.busy, onclick: () => (o.job().trim().length < 120 ? (P.err = 'Paste the whole job ad first.', ctx.render()) : look()) }, P.busy === 'look' ? 'Reading the ad…' : 'See what this employer wants most, free'),
    h('p', {}, file ? 'Yours to edit, send and use again, with 3 rounds of changes. One payment, no subscription.' : 'One finished cover letter as a Word file, with up to 3 rounds of changes. One payment, no subscription.'),
    P.err && h('p', { class: 'error', role: 'alert' }, P.err),
    h('button', { class: 'btn btn-primary', type: 'button', disabled: !!P.busy, onclick: pay }, P.busy === 'pay' ? 'Taking you to Stripe…' : `${file ? 'Get the Word file' : 'Just this one'}: $${ctx.S.me.prices.docCents / 100}`),
    h('p', {}, 'Or get Skaiy, the Compass, 20 resumes and 10 cover letters a month.'),
    h('button', { class: 'btn btn-secondary', type: 'button', disabled: !!P.busy, onclick: () => { stash(ctx, kind, o.draft()); ctx.keep() } }, 'Start 7 days free, then $25 a month'))
}
