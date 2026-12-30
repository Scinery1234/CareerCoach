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
const { nextStart, startDate } = await import('../content/start-dates.js')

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
  for (const f of ['dwl/index.html', 'dwl/quiz/index.html', 'dwl/quiz.js', 'dwl/compass/index.html', 'dwl/what-should-i-do-with-my-life/index.html', 'dwl/first-step.js', 'dwl/guides/index.html', 'dwl/guides/what-are-my-values/index.html', 'dwl/guides/career-decision-not-sure/index.html', 'dwl/guides/should-i-change-careers/index.html', 'dwl/guides/burnout-or-wrong-job/index.html']) {
    const text = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
    // The home page may show the program's old price beside the new one, and nothing else on the list.
    assert.ok(!HIDDEN.test(f === 'dwl/index.html' ? text.replaceAll('<i>was </i><s>$500</s>', '') : text), f)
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
  assert.deepEqual(at('https://dowithlife.com/quiz'), { rewrite: '/dwl/quiz' })
  assert.deepEqual(at('https://www.dowithlife.com/quiz'), { moved: 'https://dowithlife.com/quiz' }) // one address per page, see seo.test.js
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

test('the one question leads to the right plan, and older ten-question answers still work', async () => {
  const { validateAnswers, score, planTweaks, NEEDS } = await import('../quiz-logic.js')
  const plan = { start: 'unstick', job: 'launch', direction: 'explore', recover: 'recharge', other: 'explore' }
  for (const [need, quadrant] of Object.entries(plan)) {
    assert.deepEqual(validateAnswers({ need, junk: 1 }), { need })
    const r = score({ need })
    assert.equal(r.quadrant, quadrant); assert.equal(r.struggling, false)
    const m = planEmail({ name: '', quadrant, answers: { need }, personal: {}, token: 't', brand: 'dwl' })
    assert.ok(!/undefined|NaN/.test(m.html), need)
  }
  assert.equal(validateAnswers({ need: 'toString' }), null)
  assert.ok(planTweaks({ need: 'recover' }, {}, score({ need: 'recover' })).some(t => t.includes('13 11 14')))
  assert.ok(validateAnswers(ANSWERS))
  assert.equal(NEEDS.length, 5)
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

test('the plan email: result, one thing this week, the four weeks once, and the program for non-members only', async () => {
  const m = planEmail({ name: 'Ana Lee', quadrant: 'recharge', answers: { ...ANSWERS, sit: 'change', s4: 4 }, personal: {}, token: 't', brand: 'dwl' })
  const h = m.html
  assert.equal(m.subject, 'Ana, your Recharge plan, and one thing for this week')
  // Recharge: the burnout note right after the result, and the program once, at the end.
  const order = ['Your result is', 'burnt out', 'Your one thing for this week', 'Your four weeks', 'Week 1:', 'Week 4:', 'Do your four weeks with a human coach', 'See the program', 'a real person reads it']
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
  assert.equal((h.match(/program\.dowithlife\.com/g) || []).length, 1, 'only the box at the end')
  assert.ok(!h.includes('Want help with it?') && !h.includes('How Do With Life helps'), 'no nudge or per-week pitches while recharging')
  assert.ok(!/aicareercoach\.net/.test(h))
  const s = planEmail({ name: 'Ana', quadrant: 'recharge', answers: ANSWERS, personal: {}, token: 't', brand: 'dwl', struggling: true })
  assert.ok(s.html.includes('13 11 14') && !/\/join|program\.dowithlife|human coach/.test(s.html) && !s.html.includes('How Do With Life helps'))
  // Everyone else also gets one line under the first step, with the next start date.
  const lead = planEmail({ name: 'Ana', quadrant: 'explore', answers: ANSWERS, personal: {}, token: 't', brand: 'dwl' }).html
  assert.ok(lead.includes(`Do these four weeks with Skaiy and a session with a human coach. Next start: ${startDate(nextStart())}.`))
  assert.ok(!/free 7 days|free for 7/i.test(lead) && (lead.match(/program\.dowithlife\.com/g) || []).length === 2)
  const aicc = planEmail({ name: 'Ana', quadrant: 'explore', answers: ANSWERS, personal: {}, token: 't' }).html
  assert.ok(aicc.includes('Start your free 7 days') && !/program\.dowithlife/.test(aicc), 'AI Career Coach keeps the trial')
  // Members get the same plan, pointing at their app, with no offer.
  const mem = planEmail({ name: 'Ana', quadrant: 'unstick', answers: ANSWERS, personal: {}, token: 't', brand: 'dwl', member: true })
  assert.ok(!/\/join|free 7 days|free for 7|program\.dowithlife/i.test(mem.html), 'no offer for members')
  assert.ok(mem.html.includes('dowithlife.com/app') && mem.html.includes('In your app this week:'))
  for (const w of QUADRANTS.unstick.weeks) for (const st of w.steps) assert.ok(mem.html.includes(esc(st)), st.slice(0, 30))
  for (const day of FOLLOWUP_DAYS) for (const q of Object.keys(QUADRANTS)) {
    const f = followupEmail({ day, quadrant: q, name: 'Ana', token: 't', brand: 'dwl', member: true })
    if (f) assert.ok(!/\/join|free for 7/i.test(f.html), `${q} day ${day} has no trial for members`)
  }
})

// ── The quiz start screen, for people arriving from an ad ──
test('the quiz is one question', async () => {
  const { buildQuestions } = await import('../quiz-logic.js')
  assert.deepEqual(buildQuestions().map(q => q.key), ['need'])
})

test('the question and answers written into the pages match the code', async () => {
  const { NEEDS, NEED_QUESTION } = await import('../quiz-logic.js')
  const page = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
  const plain = t => t.replace(/<[^>]+>/g, '')
  const quiz = page('dwl/quiz/index.html'), tryPage = page('try/index.html')
  assert.equal(plain(quiz.match(/<h1>.*<\/h1>/)[0]), NEED_QUESTION)
  assert.deepEqual([...quiz.matchAll(/<button class="answer" type="button">([^<]+)<\/button>/g)].map(m => m[1]), NEEDS.map(n => n.l))
  // The AI Career Coach page asks its own way: the four job tools by name, and the other four answers.
  const tiles = [...tryPage.matchAll(/data-need="(\w+)"(?: data-part="(\w+)")?>/g)].map(m => [m[1], m[2]])
  assert.deepEqual(tiles.filter(t => t[0] === 'job').map(t => t[1]), ['resume', 'apply', 'cover', 'interview'])
  assert.deepEqual(tiles.filter(t => t[0] !== 'job').map(t => t[0]).sort(), NEEDS.map(n => n.v).filter(v => v !== 'job').sort())
  for (const line of ['Free · one question · no card', 'Tap one and get a free kit for it: the right tool, an AI coach and a 4-week plan.']) assert.ok(quiz.includes(line) && page('dwl/quiz.js').includes(line), line)
})

test('quiz events keep the ad tag, and robot visits are left out', async () => {
  db.rows('newpage_events').length = 0
  const { default: event } = await import('../api/newpage/event.js')
  const call = async ua => {
    const r = { code: 200, status(c) { r.code = c; return r }, json() { return r }, end() { return r } }
    await event({ method: 'POST', headers: { 'user-agent': ua, 'x-forwarded-for': '10.7.0.1' }, socket: {},
      body: { sessionId: 's1', event: 'view', source: { utm_source: 'meta', utm_campaign: 'dwl_creative_test', utm_content: 'compass' } } }, r)
    return r
  }
  await call('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0')
  await call('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)')
  await call('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/131.0 Safari/537.36')
  const rows = db.rows('newpage_events')
  assert.equal(rows.length, 1, 'only the real phone visit is saved')
  assert.equal(rows[0].utm_content, 'compass')
})
