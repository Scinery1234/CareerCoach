// Fair-use limits for the $25-a-month Skaiy and tools membership. Program
// members ($500) have no limits. Counted per calendar month, Sydney time.
import { supabase } from './supabase.js'
import { CREDITS_PACK, PRICE } from './newpage-pricing.js'

// resumes: full resumes written from scratch. tailored: a saved resume adjusted for one ad (one short call).
export const TOOLS_CAPS = { messages: 300, resumes: 3, tailored: 150, covers: 100, fit: 600, answers: 300 }
export const isTools = member => member?.source === 'tools'

export const monthKey = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit' }).format(now).slice(0, 7)

const WHY = {
  messages: `You’ve used this month’s ${TOOLS_CAPS.messages} messages with Skaiy. They reset on the 1st, or you can get ${CREDITS_PACK} more for $${PRICE.creditsCents / 100} now. Extra messages don’t expire.`,
  resumes: `Your membership includes ${TOOLS_CAPS.resumes} resumes a month, and you’ve used them. They reset on the 1st.`,
  tailored: `Your membership includes ${TOOLS_CAPS.tailored} tailored resumes a month, and you’ve used them. They reset on the 1st. Reply to any email from us if you need more.`,
  covers: `Your membership includes ${TOOLS_CAPS.covers} cover letters a month, and you’ve used them. They reset on the 1st.`,
  fit: `Your membership includes ${TOOLS_CAPS.fit} job fit checks a month, and you’ve used them. They reset on the 1st.`,
  answers: `Your membership includes ${TOOLS_CAPS.answers} drafted application answers a month, and you’ve used them. They reset on the 1st.`
}

export async function usageFor(memberId, now = new Date()) {
  const { data } = await supabase.from('newpage_usage').select('kind, count').eq('member_id', memberId).eq('month', monthKey(now))
  const out = { messages: 0, resumes: 0, tailored: 0, covers: 0, fit: 0, answers: 0 }
  for (const r of data || []) if (r.kind in out) out[r.kind] = r.count
  return out
}

// { ok, used, cap, why } for a tools member about to use `kind`.
export async function usageAllowance(member, kind, now = new Date()) {
  if (!isTools(member)) return { ok: true, unlimited: true }
  const used = (await usageFor(member.id, now))[kind] || 0
  const cap = TOOLS_CAPS[kind]
  if (used < cap) return { ok: true, used, cap }
  // Skaiy messages past the allowance come out of top-up credits, if there are any.
  const credits = kind === 'messages' ? creditsOf(member) : 0
  if (credits > 0) return { ok: true, used, cap, credits, fromCredits: true }
  return { ok: false, used, cap, why: WHY[kind], ...(kind === 'messages' ? { topup: true } : {}) }
}

export const creditsOf = member => Math.max(0, Number(member?.message_credits) || 0)

// Takes one credit. Conditional on the balance it read, so two replies at once can't both spend the same one.
async function spendCredit(memberId) {
  for (let i = 0; i < 3; i++) {
    const { data: m } = await supabase.from('newpage_members').select('message_credits').eq('id', memberId).maybeSingle()
    const have = Number(m?.message_credits) || 0
    if (have < 1) return false
    const { data } = await supabase.from('newpage_members').update({ message_credits: have - 1 }).eq('id', memberId).eq('message_credits', have).select('id')
    if (data?.length) return true
  }
  return false
}

export async function usageSpend(member, kind, now = new Date()) {
  if (!isTools(member)) return
  const month = monthKey(now)
  if (kind === 'messages') {
    const used = (await usageFor(member.id, now)).messages || 0
    if (used >= TOOLS_CAPS.messages && await spendCredit(member.id)) return
  }
  const { data } = await supabase.from('newpage_usage').select('count').eq('member_id', member.id).eq('month', month).eq('kind', kind).maybeSingle()
  await supabase.from('newpage_usage').upsert({ member_id: member.id, month, kind, count: (data?.count || 0) + 1 }, { onConflict: 'member_id,month,kind' })
}
