// Do With Life: the quiz lead in the DWL brand, the call list, the follow-up emails,
// the pages themselves, and the dowithlife.com routing in vercel.json.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.SUPABASE_URL = 'http://supabase.test'
process.env.SUPABASE_SERVICE_KEY = 'k'
process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY = 're_test'
process.env.FROM_EMAIL = 'hello@example.com'
process.env.FROM_NAME = 'AI Career Coach'

const db = fakeSupabase({ newpage_leads: [], clients: [], subscribers: [], newpage_content: [] })
globalThis.__fakeSupabase = db

const sent = []
const realFetch = globalThis.fetch
globalThis.fetch = async (url, opts) => {
  if (String(url).startsWith('https://api.resend.com')) {
    sent.push(JSON.parse(opts.body))
    return new Response(JSON.stringify({ id: 'em_1' }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return realFetch(url, opts)
}

const { default: lead } = await import('../api/newpage/lead.js')
const { followupEmail, planEmail, FOLLOWUP_DAYS, esc } = await import('../lib/newpage-emails.js')
const { QUADRANTS } = await import('../quiz-logic.js')

const HIDDEN = /resume|cover letter|interview|linkedin|chrome extension|job alert|scholarship|new page|\$500|1:1/i
const ANSWERS = { s1: 3, s2: 3, s3: 3, s4: 3, s5: 3, s6: 3, s7: 3, s8: 3, sit: 'between', feel: 2 }

async function post(body, ip = '10.0.0.1') {
  const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }
  await lead({ method: 'POST', headers: { 'x-forwarded-for': ip }, socket: {}, body }, r)
  return r
}

test('a DWL quiz lead is saved with its brand and gets the plan from Do With Life', async () => {
  const r = await post({ brand: 'dwl', answers: ANSWERS, name: 'Ana Lee', email: 'Ana@Example.com', optIn: true, intent: 'plan', source: { ref: 'x' } })
  assert.equal(r.code, 200, JSON.stringify(r.body))
  const row = db.rows("newpage_leads").at(-1)
  assert.equal(row.email, 'ana@example.com')
  assert.equal(row.source.brand, 'dwl')
  assert.equal(row.intent, 'plan')
  const client = db.rows("clients").find(c => c.email === 'ana@example.com')
  assert.ok(client.tags.includes('dwl-quiz') && !client.tags.includes('call-waitlist'))
  assert.equal(client.primary_service, 'Do With Life')
  const mail = sent.at(-1)
  assert.match(mail.from, /^Do With Life </)
  assert.match(mail.html, /dowithlife\.com/)
  assert.ok(!HIDDEN.test(mail.html.replace(/<[^>]+>/g, ' ')), 'no hidden features or old program in the plan email')
})

test('asking for a coach puts the person on the call list, then and later', async () => {
  const r = await post({ brand: 'dwl', answers: ANSWERS, email: 'jo@example.com', optIn: true, personal: { coach: 'yes' } }, '10.0.0.2')
  assert.equal(r.code, 200)
  const row = db.rows("newpage_leads").at(-1)
  assert.equal(row.intent, 'waitlist')
  assert.equal(row.wants_program, true)
  assert.ok(db.rows("clients").find(c => c.email === 'jo@example.com').tags.includes('call-waitlist'))
  assert.match(sent.at(-1).html, /dowithlife\.com\/book"/)

  const u = await post({ update: 'waitlist', leadId: db.rows("newpage_leads")[0].id, email: 'ana@example.com' }, '10.0.0.3')
  assert.equal(u.code, 200)
  assert.equal(db.rows("newpage_leads")[0].wants_program, true)
  assert.ok(db.rows("clients").find(c => c.email === 'ana@example.com').tags.includes('call-waitlist'))
})

test('every DWL follow-up is in the DWL brand, with no hidden features', () => {
  for (const quadrant of Object.keys(QUADRANTS)) {
    for (const day of FOLLOWUP_DAYS) {
      const m = followupEmail({ day, quadrant, name: 'Ana', token: 't', brand: 'dwl', personal: { block: 'decide' } })
      if (!m) continue
      const text = m.html.replace(/<[^>]+>/g, ' ')
      assert.ok(!HIDDEN.test(text) && !HIDDEN.test(m.subject), `${quadrant} day ${day}`)
      assert.ok(!/\{(retake|join|product|stay)\}/.test(m.html), `${quadrant} day ${day} has no raw tokens`)
      assert.match(m.html, /Do With Life/)
    }
  }
  const aicc = planEmail({ name: 'Ana', quadrant: 'explore', answers: ANSWERS, personal: {}, token: 't' })
  assert.match(aicc.html, /AI Career Coach/, 'the default brand is still AI Career Coach')
})

test('the DWL pages offer exploration and decisions only, and post as the DWL brand', () => {
  for (const f of ['dwl/index.html', 'dwl/quiz/index.html', 'dwl/quiz.js']) {
    const text = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
    assert.ok(!HIDDEN.test(text), f)
  }
  const quiz = readFileSync(new URL('../dwl/quiz.js', import.meta.url), 'utf8')
  assert.match(quiz, /brand: BRAND/)
  assert.match(quiz, /const BRAND = 'dwl'/)
  for (const q of Object.values(QUADRANTS)) assert.ok(!/\bpage\b/i.test(q.tag), q.tag)
})

test('dowithlife.com serves its own home, quiz, sign-up and app; only the admin goes to aicareercoach.net', async () => {
  const { route, config } = await import('../middleware.js')
  const at = u => route(new URL(u))
  assert.deepEqual(at('https://dowithlife.com/'), { rewrite: '/dwl' })
  assert.deepEqual(at('https://www.dowithlife.com/quiz'), { rewrite: '/dwl/quiz' })
  for (const p of ['/join', '/demo', '/app', '/memory', '/app/x', '/privacy']) assert.equal(at(`https://dowithlife.com${p}`), null, p)
  assert.ok(at('https://dowithlife.com/admin').redirect.startsWith('https://aicareercoach.net/admin?'))
  for (const u of ['https://aicareercoach.net/', 'https://aicareercoach.net/quiz', 'https://aicareercoach.net/join', 'https://notdowithlife.com/']) assert.equal(at(u), null, u)
  for (const p of ['/', '/quiz', '/admin/:path*']) assert.ok(config.matcher.includes(p), p)
  const v = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  assert.ok(!v.rewrites && !v.redirects, 'the domain switch lives only in middleware.js')
  assert.ok(v.crons.some(c => c.path === '/api/newpage/followups'))
})

test('the shared sign-up, sign-in and app pages load the brand switch first', () => {
  for (const f of ['app', 'join', 'demo', 'memory', 'privacy', 'terms']) {
    const html = readFileSync(new URL(`../${f}/index.html`, import.meta.url), 'utf8')
    const b = html.indexOf('src="/brand.js"'), css = html.indexOf('href="/styles.css"')
    assert.ok(b > 0 && (css < 0 || b < css), f)
  }
  const quiz = readFileSync(new URL('../dwl/quiz.js', import.meta.url), 'utf8')
  assert.ok(!quiz.includes('aicareercoach.net'), 'the Do With Life quiz keeps people on dowithlife.com')
})
test('Do With Life sends from DWL_FROM_EMAIL when it is set, and from FROM_EMAIL until then', async () => {
  const { brandFrom } = await import('../lib/newpage-emails.js')
  delete process.env.DWL_FROM_EMAIL
  assert.equal(brandFrom('dwl'), 'Do With Life <hello@example.com>')
  process.env.DWL_FROM_EMAIL = 'hello@dowithlife.example'
  try {
    assert.equal(brandFrom('dwl'), 'Do With Life <hello@dowithlife.example>')
    assert.equal(brandFrom('aicc'), 'AI Career Coach <hello@example.com>', 'AI Career Coach is unchanged')
  } finally { delete process.env.DWL_FROM_EMAIL }
})

test('the quiz asks about work, not about life in general', async () => {
  const { buildQuestions } = await import('../quiz-logic.js')
  const qs = buildQuestions({ sit: 'employed' })
  const text = qs.map(q => q.text).join(' ')
  assert.ok(!/in life|overall\?/i.test(text), text)
  assert.match(qs.find(q => q.key === 'feel').text, /your work or career/)
  assert.match(qs.find(q => q.key === 's4').text, /burnt out by my work/)
})

// ── Signing in and joining on dowithlife.com ──
test('a sign-in requested on dowithlife.com is a Do With Life email with a dowithlife.com link', async () => {
  process.env.JWT_SECRET = 'test-secret'
  db.rows('newpage_members').push({ id: 'dwl-m1', email: 'sam@example.com', name: 'Sam Lee', status: 'active', source: 'tools', brand: 'dwl' })
  const { default: auth } = await import('../api/newpage/auth.js')
  const call = async host => {
    const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }
    await auth({ method: 'POST', headers: { 'x-forwarded-for': `10.9.${sent.length}.1`, host }, socket: {}, body: { action: 'request', email: 'sam@example.com' } }, r)
    return r
  }
  assert.equal((await call('dowithlife.com')).body.ok, true)
  let mail = sent.at(-1)
  assert.match(mail.from, /^Do With Life </)
  assert.match(mail.subject, /Do With Life/)
  assert.match(mail.html, /https:\/\/dowithlife\.com\/app\?t=/)
  assert.ok(!/AI Career Coach|aicareercoach\.net/.test(mail.html))
  await call('aicareercoach.net')
  mail = sent.at(-1)
  assert.match(mail.subject, /AI Career Coach/)
  assert.ok(!/dowithlife\.com/.test(mail.html))
})

test('joining on dowithlife.com: Stripe returns people to dowithlife.com and the brand reaches the welcome email', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_x'
  const { toolsSessionParams, creditsSessionParams } = await import('../lib/newpage-stripe.js')
  const p = toolsSessionParams({ email: 'a@b.co', name: 'A', brand: 'dwl' })
  assert.match(p.success_url, /^https:\/\/dowithlife\.com\/join\?done=1/)
  assert.match(p.cancel_url, /^https:\/\/dowithlife\.com\//)
  assert.equal(p.metadata.brand, 'dwl')
  assert.match(p.line_items[0].price_data.product_data.name, /Do With Life/)
  assert.ok(!toolsSessionParams({ email: 'a@b.co', name: 'A' }).success_url.includes('dowithlife'))
  assert.match(creditsSessionParams({ member: { id: 'x', email: 'a@b.co', brand: 'dwl' } }).success_url, /^https:\/\/dowithlife\.com\/app/)

  const { grantMember } = await import('../lib/newpage-grant.js')
  const before = sent.length
  const r = await grantMember({ email: 'new@example.com', name: 'New Person', source: 'tools', access: '1m', sessionsIncluded: 0, plan: 'tools', trialDays: 7, brand: 'dwl' })
  assert.equal(r.ok, true)
  assert.equal(db.rows('newpage_members').find(m => m.email === 'new@example.com').brand, 'dwl')
  const mail = sent.slice(before).at(-1)
  assert.match(mail.from, /^Do With Life </)
  assert.match(mail.subject, /Welcome to Do With Life/)
  assert.match(mail.html, /https:\/\/dowithlife\.com\/app\?t=/)
  assert.match(mail.html, /\/app\?t=[^"#]+"/, 'no tool asked for: the usual first screen')
})

test('a premium pass email can open straight on the Compass, and only on a known tool', async () => {
  const { grantMember } = await import('../lib/newpage-grant.js')
  await grantMember({ email: 'tester@example.com', source: 'tools', pass: true, access: '1m', sessionsIncluded: 0, plan: 'tools', brand: 'dwl', openOn: 'compass' })
  assert.match(sent.at(-1).html, /https:\/\/dowithlife\.com\/app\?t=[^"#]+#tools\/compass"/)
  await grantMember({ email: 'tester2@example.com', source: 'tools', pass: true, access: '1m', sessionsIncluded: 0, plan: 'tools', brand: 'dwl', openOn: '"><script>' })
  assert.match(sent.at(-1).html, /\/app\?t=[^"#]+"/)
  assert.doesNotMatch(sent.at(-1).html, /<script>/)
})

test('rejoining after access ended starts the four weeks again; renewing while active does not', async () => {
  const { grantMember } = await import('../lib/newpage-grant.js')
  const old = '2020-01-01T00:00:00.000Z'
  db.rows('newpage_members').push(
    { id: 'lapsed1', email: 'lapsed@example.com', status: 'ended', plan_started_at: old, quadrant: null, access_until: old },
    { id: 'active1', email: 'active@example.com', status: 'active', plan_started_at: old, quadrant: 'explore', access_until: new Date(Date.now() + 864e5).toISOString() }
  )
  db.rows('newpage_leads').push({ id: 'lead-lapsed', email: 'lapsed@example.com', quadrant: 'unstick', answers: {}, personal: {}, superseded: false, created_at: new Date().toISOString() })
  await grantMember({ email: 'lapsed@example.com', source: 'tools', access: '1m', sessionsIncluded: 0, welcome: false })
  await grantMember({ email: 'active@example.com', source: 'tools', access: '1m', sessionsIncluded: 0, welcome: false })
  const lapsed = db.rows('newpage_members').find(m => m.id === 'lapsed1')
  assert.notEqual(lapsed.plan_started_at, old, 'restarted')
  assert.equal(lapsed.quadrant, 'unstick', 'picks up their quiz result')
  assert.equal(db.rows('newpage_members').find(m => m.id === 'active1').plan_started_at, old, 'a renewal carries on')
})

test('brand.js shows the shared pages as Do With Life only on dowithlife.com', () => {
  const js = readFileSync(new URL('../brand.js', import.meta.url), 'utf8')
  assert.match(js, /dowithlife\\\.com/)
  assert.match(js, /\/dwl\/app-theme\.css/)
  assert.match(js, /Do With Life/)
})

test('the plan email: result, one thing this week, the four weeks once, and the trial for non-members only', async () => {
  const m = planEmail({ name: 'Ana Lee', quadrant: 'recharge', answers: { ...ANSWERS, sit: 'change', s4: 4 }, personal: {}, token: 't', brand: 'dwl' })
  const h = m.html
  assert.equal(m.subject, 'Ana, your Recharge plan, and one thing for this week')
  // Recharge: the burnout note right after the result, and the membership once, at the end.
  const order = ['Your result is', 'burnt out', 'Your one thing for this week', 'Your four weeks', 'Week 1:', 'Week 4:', 'Recharge with someone in your corner', 'Start your free 7 days', 'a real person reads it']
  const at = order.map(t => h.indexOf(t))
  assert.ok(at.every(i => i > 0), JSON.stringify(at))
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'in this order')
  for (const w of QUADRANTS.recharge.weeks) {
    assert.equal(h.split(`: ${w.title.replace(/’/g, '’')}`).length - 1, 1, `${w.title} appears once`)
    for (const s of w.steps) assert.ok(h.includes(s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')), s.slice(0, 40))
  }
  assert.ok(/burnt out/.test(h), 'burnout note kept')
  assert.ok(!/coffee chat/.test(h), 'no coffee chats while recharging')
  assert.ok(!/writing-mode|linear-gradient|text-transform:uppercase/.test(h), 'nothing Gmail mangles, no shouty labels')
  assert.equal((h.match(/dowithlife\.com\/join/g) || []).length, 1, 'only the invitation at the end')
  assert.ok(!h.includes('Want help with it?') && !h.includes('How Do With Life helps'), 'no nudge or per-week pitches while recharging')
  assert.ok(!/aicareercoach\.net/.test(h))
  const s = planEmail({ name: 'Ana', quadrant: 'recharge', answers: ANSWERS, personal: {}, token: 't', brand: 'dwl', struggling: true })
  assert.ok(s.html.includes('13 11 14') && !s.html.includes('/join') && !s.html.includes('Start your free') && !s.html.includes('How Do With Life helps'))
  // Members get the same plan, pointing at their app, with no trial.
  const mem = planEmail({ name: 'Ana', quadrant: 'unstick', answers: ANSWERS, personal: {}, token: 't', brand: 'dwl', member: true })
  assert.ok(!/\/join|free 7 days|free for 7/i.test(mem.html), 'no trial for members')
  assert.ok(mem.html.includes('dowithlife.com/app') && mem.html.includes('In your app this week:'))
  for (const w of QUADRANTS.unstick.weeks) for (const st of w.steps) assert.ok(mem.html.includes(esc(st)), st.slice(0, 30))
  for (const day of FOLLOWUP_DAYS) for (const q of Object.keys(QUADRANTS)) {
    const f = followupEmail({ day, quadrant: q, name: 'Ana', token: 't', brand: 'dwl', member: true })
    if (f) assert.ok(!/\/join|free for 7/i.test(f.html), `${q} day ${day} has no trial for members`)
  }
})
