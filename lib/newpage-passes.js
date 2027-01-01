// The $1 documents. A free visitor pays once for one finished cover letter, or for the Word file of one
// resume, with up to three rounds of changes. Members don't need one: the writers are in their membership.
// Resumes are written and shown as a picture for free first; api/_py/np_usage.py counts those steps.
// Counted in newpage_usage under the month 'once':
//   pass_<kind>          how many they have bought
//   did_<kind>_<step>    steps that worked: these are what a payment covers
//   try_<kind>_<step>    steps started, whether or not they worked. A failed or cut-off call never
//                        uses up what they paid for, but it can't be repeated for ever either.
// The whole Compass (content/compass.js) is the third one: it opens steps 6 to 10 and covers the report.
import { supabase } from './supabase.js'
import { isFreeVisitor } from './newpage-demo-config.js'
import { WHOLE } from '../content/compass.js'

export const PASS_STEPS = {
  cover: { read: 2, gaps: 2, draft: 2, write: 1, review: 3, change: 3 },
  compass: { report: WHOLE.reports }
}
export const PASS_KINDS = ['resume', 'cover', 'compass']
export const SPARE_TRIES = 3 // extra goes per step, for calls that fail
const FINISH = { resume: 'file', cover: 'write' } // the step that hands over the document
const NAME = { cover: 'cover letter' }

export const needsPass = isFreeVisitor

async function countsFor(memberId) {
  const { data, error } = await supabase.from('newpage_usage').select('kind, count').eq('member_id', memberId).eq('month', 'once')
  if (error) throw new Error(error.message)
  return Object.fromEntries((data || []).map(r => [r.kind, r.count]))
}

// Adds one. Conditional on the count it read, so two at once can't both write the same number.
async function addOne(memberId, kind) {
  await supabase.from('newpage_usage').upsert({ member_id: memberId, month: 'once', kind, count: 0 }, { onConflict: 'member_id,month,kind', ignoreDuplicates: true })
  for (let i = 0; i < 6; i++) {
    const { data: r } = await supabase.from('newpage_usage').select('count').eq('member_id', memberId).eq('month', 'once').eq('kind', kind).maybeSingle()
    if (!r) break
    const { data } = await supabase.from('newpage_usage').update({ count: r.count + 1 }).eq('member_id', memberId).eq('month', 'once').eq('kind', kind).eq('count', r.count).select('count')
    if (data?.length) return r.count + 1
  }
  throw new Error(`Could not count ${kind}`)
}

export const grantPass = (memberId, kind) => addOne(memberId, `pass_${kind}`)

// Whether this free visitor has bought the whole Compass. Put on the member once per request, so the
// checks further down don't each ask the database (compassLocked in newpage-demo-config.js).
export async function markCompass(member) {
  if (needsPass(member)) member.compass_open = ((await countsFor(member.id)).pass_compass || 0) > 0
  return member
}
// Counted before anyone is sent to pay. It also proves the database can record this kind of pass: if it
// can't, this throws and nobody is charged for something we couldn't then give them.
export const startCompassPay = memberId => addOne(memberId, 'try_compass_pay')

// What the app shows: how many paid documents are still to come. null when none are needed.
export async function passesFor(member) {
  if (!needsPass(member)) return null
  const c = await countsFor(member.id)
  return Object.fromEntries(PASS_KINDS.map(k => [k, { bought: c[`pass_${k}`] || 0, left: Math.max(0, (c[`pass_${k}`] || 0) - (c[`did_${k}_${FINISH[k]}`] || 0)) }]))
}

const payFirst = kind => ({ ok: false, status: 402, code: 'needs_pass', why: `A finished ${NAME[kind]} is $1, or it’s in the free 7-day trial.` })

// May this visitor take this step? Counts the try before any AI runs.
export async function passStart(member, kind, step) {
  const c = await countsFor(member.id)
  const bought = c[`pass_${kind}`] || 0, finished = c[`did_${kind}_${FINISH[kind]}`] || 0
  if (!bought) return payFirst(kind)
  // The document this payment covers is written, so getting ready for another one needs another.
  if (!['change', 'review', 'answer'].includes(step) && finished >= bought) return payFirst(kind)
  const cap = PASS_STEPS[kind][step] * bought
  if ((c[`did_${kind}_${step}`] || 0) >= cap) {
    return { ok: false, status: 429, code: 'pass_used', why: kind === 'compass' ? `You’ve made the ${WHOLE.reports} reports that come with your Compass. They’re all still here to read and download.` : step === 'change' ? `You’ve used the 3 rounds of changes that come with this ${NAME[kind]}. You can still edit the words yourself and download it.` : `That’s as many times as this ${NAME[kind]} covers. Carry on with what you have.` }
  }
  if ((c[`try_${kind}_${step}`] || 0) >= cap + SPARE_TRIES * bought) return { ok: false, status: 429, code: 'pass_stuck', why: 'This keeps going wrong, and that’s on us. Reply to your receipt and we’ll fix it or refund you.' }
  await addOne(member.id, `try_${kind}_${step}`)
  return { ok: true }
}
export const passDone = (member, kind, step) => addOne(member.id, `did_${kind}_${step}`)

// Which paid step an app action is, if any.
export function passStep(b, member) {
  if (member?.compass_open && b.action === 'doc_generate' && b.kind === 'report') return ['compass', 'report']
  if (b.action === 'doc_generate' && b.kind === 'cover') return ['cover', 'write']
  const step = { cover_analyse: 'read', cover_gaps: 'gaps', cover_draft: 'draft', cover_review: 'review', cover_revise: 'change' }[b.action]
  return step ? ['cover', step] : null
}
