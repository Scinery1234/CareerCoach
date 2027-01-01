// One finished resume or cover letter for $1: paid before the AI runs, counted once, and never
// used up by a failure. Runs the real endpoint over the in-memory database.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

Object.assign(process.env, { JWT_SECRET: 'test-secret', SUPABASE_URL: 'http://supabase.test', SUPABASE_SERVICE_KEY: 'k', SUPABASE_ANON_KEY: 'k', RESEND_API_KEY: 're_test', STRIPE_SECRET_KEY: 'sk_test', ANTHROPIC_API_KEY: 'sk-ant-test', NEXT_PUBLIC_URL: 'https://app.test', FROM_EMAIL: 'hello@example.com', NEWPAGE_MEMORY_KEY: randomBytes(32).toString('base64') })
const db = globalThis.__fakeSupabase = fakeSupabase({ newpage_members: [], newpage_content: [] })
const { default: demoApi } = await import('../api/newpage/demo.js')
const { default: app } = await import('../api/newpage/app.js')
const { setStripe } = await import('../lib/newpage-stripe.js')
const { applyCheckout } = await import('../lib/newpage-payments.js')
const { readToken } = await import('../lib/newpage-auth.js')

const mails = []; let ai = 0, down = false
const WANTS = ['Stakeholders', 'Budgets', 'Projects']
globalThis.fetch = async (url, o) => {
  const ok = x => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } })
  if (String(url).includes('resend')) { mails.push(JSON.parse(o.body)); return ok({ id: 'm' }) }
  assert.match(String(url), /anthropic/); ai++
  if (down) return new Response('{"error":{"message":"overloaded"}}', { status: 400 })
  const schema = JSON.stringify(JSON.parse(o.body).output_config || {})
  const j = schema.includes('requirements') ? { themes: WANTS.map(k => ({ keyword: k, wants: 'x' })), requirements: ['Budget reporting'] }
    : schema.includes('verdict') ? { score: 7, verdict: 'Good', strengths: ['Clear'], issues: [], questions: [] }
      : schema.includes('paragraphs') ? { subject: 'Application', greeting: 'Dear Hiring Manager', paragraphs: ['I ran budgets for four years at Harbour.', 'I kept three teams informed each week.'], closing: 'Yours sincerely', signoff: 'Sam' }
        : { themes: WANTS.map(k => ({ keyword: k, resume: '', status: 'missing', question: 'When?' })) }
  return ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(j) }] })
}
const sessions = new Map(); let made = null
setStripe({ checkout: { sessions: { create: async p => { made = p; return { url: 'https://stripe.test' } }, retrieve: async id => sessions.get(id) } } })

const res = () => { const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; return r }
let n = 0
async function visitor() {
  const r = res(); await demoApi({ method: 'POST', headers: { 'x-forwarded-for': `10.9.0.${++n}` }, body: { action: 'start', need: 'job', source: { focus: 'cover' }, website: '' } }, r)
  const s = r.body.session, id = readToken(s, 'session').sub
  return { id, row: () => db.rows('newpage_members').find(m => m.id === id), act: async b => { const x = res(); await app({ method: 'POST', headers: { authorization: `Bearer ${s}` }, body: b }, x); return x } }
}
const paid = (v, doc = 'cover', id = `cs_test_${doc}0000000${++n}`) => { const s = { id, payment_status: 'paid', amount_total: 100, customer_details: { email: 'Visitor@Example.com' }, metadata: { kind: 'newpage_doc', memberId: v.id, doc, brand: 'aicc' } }; sessions.set(id, s); return s }
const AD = 'Operations Manager. You will run several projects, keep stakeholders informed and report on budgets each month.', RESUME = 'Sam Lee. Operations coordinator at Harbour for four years. Ran the budget and three teams. '.repeat(2)
const write = { action: 'doc_generate', kind: 'cover', job: AD, resume: RESUME, role: 'Operations Manager', company: 'Harbour' }

test('before paying: every writing step is refused and no AI runs', async () => {
  const v = await visitor(), before = ai
  for (const b of [{ action: 'cover_analyse', job: AD }, { action: 'cover_gaps', themes: [] }, { action: 'cover_draft', job: AD }, write, { action: 'cover_review', id: v.id }, { action: 'cover_revise', id: v.id }]) {
    const r = await v.act(b); assert.deepEqual([r.code, r.body.code], [402, 'needs_pass'], b.action)
  }
  assert.equal(ai, before)
  assert.deepEqual((await v.act({ action: 'me' })).body.member.demo.passes, { resume: { bought: 0, left: 0 }, cover: { bought: 0, left: 0 }, compass: { bought: 0, left: 0 } })
})

test('the checkout is a one-off $1, and their made-up address never reaches Stripe', async () => {
  const v = await visitor()
  assert.equal((await v.act({ action: 'doc_checkout', doc: 'cover', price: 1 })).body.url, 'https://stripe.test')
  assert.equal(made.mode, 'payment'); assert.deepEqual([made.line_items[0].price_data.unit_amount, made.line_items[0].price_data.currency], [100, 'aud'])
  assert.equal(made.customer_email, undefined); assert.equal(made.metadata.memberId, v.id)
  assert.match(made.success_url, /paid=cover&sid=\{CHECKOUT_SESSION_ID\}#tools\/cover$/)
  assert.equal((await v.act({ action: 'doc_checkout', doc: 'linkedin' })).code, 400)
})

test('one payment counts once, keeps them in for a week and emails a receipt with a way back', async () => {
  const v = await visitor(), s = paid(v)
  await applyCheckout(s); assert.equal((await applyCheckout(s)).duplicate, true)
  const r = await v.act({ action: 'doc_claim', sid: s.id })
  assert.deepEqual([r.body.paid, r.body.passes.cover], [true, { bought: 1, left: 1 }]); assert.equal(r.body.passes.resume.left, 0)
  assert.deepEqual([r.body.count, r.body.amountCents], [true, 100]) // reported to the ads, unless it's one of our own
  v.row().uncounted = true; assert.equal((await v.act({ action: 'doc_claim', sid: s.id })).body.count, false)
  assert.ok(Math.abs(new Date(v.row().access_until) - Date.now() - 7 * 864e5) < 60000); assert.equal(v.row().demo_email, 'visitor@example.com')
  const m = mails.at(-1); assert.equal([m.to].flat()[0], 'visitor@example.com'); assert.match(m.html, /\$1\.00 AUD/); assert.match(m.html, /\/app\?t=.+#tools\/cover/)
  assert.equal(mails.filter(x => /receipt/i.test(x.subject)).length, 1)
})

test('someone else’s payment, an unpaid one, or another kind gives nothing', async () => {
  const v = await visitor(), other = await visitor(), theirs = paid(other)
  assert.equal((await v.act({ action: 'doc_claim', sid: theirs.id })).code, 404)
  const un = paid(v); un.payment_status = 'unpaid'
  const r = await v.act({ action: 'doc_claim', sid: un.id }); assert.deepEqual([r.body.paid, r.body.passes.cover.left], [false, 0])
  assert.equal((await v.act({ action: 'doc_claim', sid: 'nope' })).code, 400)
})

test('$1 covers one letter, start to finish, with three rounds of changes; the next needs another $1', async () => {
  const v = await visitor(); await applyCheckout(paid(v))
  const a = await v.act({ action: 'cover_analyse', job: AD }); assert.equal(a.code, 200, JSON.stringify(a.body))
  assert.equal((await v.act({ action: 'cover_gaps', themes: a.body.themes, resume: RESUME })).code, 200)
  assert.equal((await v.act({ ...write, action: 'cover_draft' })).code, 200)
  const w = await v.act(write); assert.equal(w.code, 200, JSON.stringify(w.body))
  assert.equal((await v.act(write)).body.code, 'needs_pass'); assert.equal((await v.act({ action: 'cover_analyse', job: AD })).body.code, 'needs_pass')
  assert.equal((await v.act({ action: 'cover_review', id: w.body.doc.id, job: AD })).code, 200)
  const change = () => v.act({ action: 'cover_revise', id: w.body.doc.id, note: 'Shorter please', job: AD, resume: RESUME })
  for (let i = 0; i < 3; i++) assert.equal((await change()).code, 200)
  const over = await change(); assert.deepEqual([over.code, over.body.code], [429, 'pass_used'])
  await applyCheckout(paid(v)); assert.equal((await v.act(write)).code, 200, 'a second payment, a second letter')
  assert.deepEqual((await v.act({ action: 'me' })).body.member.demo.passes.resume, { bought: 0, left: 0 }, 'a letter payment is not a resume payment')
})

test('when the writer fails they keep what they paid for, but can’t fail for ever', async () => {
  const v = await visitor(); await applyCheckout(paid(v))
  down = true; try { assert.equal((await v.act(write)).code, 502) } finally { down = false }
  assert.equal((await v.act({ action: 'me' })).body.member.demo.passes.cover.left, 1)
  assert.equal((await v.act(write)).code, 200)
  const u = await visitor(); await applyCheckout(paid(u))
  down = true; try { const codes = []; for (let i = 0; i < 5; i++) codes.push((await u.act(write)).code); assert.deepEqual(codes, [502, 502, 502, 502, 429]) } finally { down = false }
})

test('a resume payment is one Word file; tailoring a saved resume is for members', async () => {
  const v = await visitor(); await applyCheckout(paid(v, 'resume'))
  const left = async () => (await v.act({ action: 'me' })).body.member.demo.passes.resume.left
  db.rows('newpage_usage').push({ member_id: v.id, month: 'once', kind: 'did_resume_start', count: 1 })
  assert.equal(await left(), 1, 'seeing the resume doesn’t use up the payment')
  db.rows('newpage_usage').push({ member_id: v.id, month: 'once', kind: 'did_resume_file', count: 1 })
  assert.equal(await left(), 0)
  const before = ai; assert.equal((await v.act({ action: 'resume_tailor', id: v.id, job: AD })).body.code, 'members'); assert.equal(ai, before)
})

test('what they are working on is kept with their account, sealed, and only for them', async () => {
  const v = await visitor(), u = await visitor(), draft = { job: AD, build: { target: 'Baker' }, drafts: [] }
  assert.equal((await v.act({ action: 'draft_save', doc: 'resume', draft })).code, 200)
  assert.deepEqual((await v.act({ action: 'draft_get', doc: 'resume' })).body.draft, draft)
  assert.equal((await u.act({ action: 'draft_get', doc: 'resume' })).body.draft, null)
  assert.ok(!JSON.stringify(db.rows('newpage_tools')).includes('Baker'), 'not readable in the database')
  assert.equal((await v.act({ action: 'draft_save', doc: 'other', draft })).code, 400)
  assert.equal((await v.act({ action: 'draft_save', doc: 'resume', draft: { text: 'x'.repeat(500000) } })).code, 413)
})

test('Stripe charges Australian dollars and sends people back to the site they paid on', async () => {
  const v = await visitor(), { originOf, aiccUrl } = await import('../lib/site-url.js'), was = process.env.NEXT_PUBLIC_URL
  await v.act({ action: 'doc_checkout', doc: 'resume' })
  assert.deepEqual(made.adaptive_pricing, { enabled: false }); assert.equal(made.line_items[0].price_data.currency, 'aud')
  const { docSessionParams, toolsSessionParams } = await import('../lib/newpage-stripe.js'), at = host => originOf({ headers: { 'x-forwarded-host': host } })
  const member = { id: v.id, email: 'x@demo.invalid' }
  for (const host of ['www.aicareercoach.net', 'aicareercoach.net', 'www.dowithlife.com', 'dowithlife.com']) {
    for (const p of [docSessionParams({ member, doc: 'resume', origin: at(host) }), toolsSessionParams({ email: 'a@b.co', name: 'A', demoMember: v.id, origin: at(host) })]) {
      assert.ok(p.success_url.startsWith(`https://${host}/`) && p.cancel_url.startsWith(`https://${host}/`), p.success_url); assert.equal(p.adaptive_pricing.enabled, false)
    }
  }
  for (const bad of ['evil.example', 'dowithlife.com.evil.example', 'x-git-main.vercel.app', '']) assert.equal(at(bad), null, bad)
  // The setting that caused it: AI Career Coach's address set to the other site.
  try { process.env.NEXT_PUBLIC_URL = 'https://dowithlife.com'; assert.equal(aiccUrl(), 'https://aicareercoach.net'); assert.match(docSessionParams({ member, doc: 'resume' }).success_url, /^https:\/\/aicareercoach\.net/) } finally { process.env.NEXT_PUBLIC_URL = was }
})

test('the letterhead has their name and their own email, never the made-up address', async () => {
  const letter = async resume => { const v = await visitor(); await applyCheckout(paid(v)); return (await v.act({ ...write, resume })).body.doc.content }
  const fromResume = await letter('Sam Lee\nsam.lee@example.org | 0400 000 000\n' + RESUME)
  assert.deepEqual([fromResume.name, fromResume.contact.email], ['Sam Lee', 'sam.lee@example.org'])
  // Nothing at the top of the resume: the email they paid with, and the name the letter is signed with.
  const plain = await letter(RESUME.padEnd(900, ' .') + '\nReferee: boss@example.net')
  assert.deepEqual([plain.name, plain.contact.email], ['Sam', 'visitor@example.com'])
  const { cleanCover, letterEmail } = await import('../lib/newpage-cover.js')
  assert.equal(cleanCover({ signoff: '[Your name]' }).name, '')
  assert.equal(letterEmail({ source: 'demo', email: 'demo-x@demo.newpage.invalid' }), '')
  assert.equal(letterEmail({ source: 'tools', email: 'member@example.com' }, 'other@example.com'), 'member@example.com')
})
