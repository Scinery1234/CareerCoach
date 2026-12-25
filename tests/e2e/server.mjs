// Serves the member app from the repo and routes /api/newpage/app to the real handler over
// the fake database, seeded with a member, a base and a tailored resume, and one alert.
// Serves the member app from the repo and routes /api/newpage/app to the real handler over the fake database.
import http from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fakeSupabase } from '../helpers/fake-supabase.js'
process.env.JWT_SECRET = 'e2e'; process.env.SUPABASE_URL = 'http://x'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.SUPABASE_ANON_KEY = 'k'; process.env.RESEND_API_KEY = 're'; process.env.STRIPE_SECRET_KEY = 'sk'
process.env.NEWPAGE_MEMORY_KEY ||= Buffer.from(Array.from({ length: 32 }, (_, i) => i * 7 % 256)).toString('base64') // member data is only stored encrypted
process.env.ANTHROPIC_API_KEY = 'sk-ant-e2e'  // Skaiy is scripted below; nothing leaves this machine
process.env.STRIPE_SECRET_KEY ||= 'sk_test_e2e'
process.env.FROM_EMAIL ||= 'hello@example.com'
process.env.NEXT_PUBLIC_URL = 'http://localhost:4173'
const ME = { id: '11111111-1111-4111-8111-111111111111', email: 'sam@example.com', name: 'Sam Lee', status: 'active', source: 'tools', plan_started_at: new Date().toISOString(), sessions_included: 0 }
const now = new Date().toISOString()
const RES = { id: '33333333-3333-4333-8333-333333333333', member_id: ME.id, kind: 'resume', title: 'Resume: Aged Care Worker', created_at: now, content: { format: 'au-ats-v1', filename: 'r.docx', target_title: 'Aged Care Worker', job_description: '', resume: { candidate: { full_name: 'Sam Lee', generic_job_title: 'Aged Care Worker', location: 'Geelong', phone: '0400', email: 'sam@example.com', linkedin: '' }, professional_summary: 'Carer.', key_skills: ['Personal Care', 'Medication Support', 'Documentation', 'Teamwork', 'Empathy'], professional_experience: [{ job_title: 'Carer', employer: 'Home', location: '', start_date: 'March 2022', end_date: 'Present', scope_statement: '', achievements: ['Cared well'] }], education_and_training: [], awards: [], certifications: [], technical_skills: [], additional_information: [] } } }
const TAIL = { ...RES, id: '44444444-4444-4444-8444-444444444444', title: 'Resume: Aged Care Worker at Harbour', created_at: now, content: { ...RES.content, tailored: { base_id: RES.id, role: 'Aged Care Worker', company: 'Harbour Aged Care', summary: 'I moved the care work up.', changes: [{ section: 'professional_summary', kind: 'rewritten', what: 'Rewritten', before: 'a', after: 'b' }], match: [{ requirement: 'Cert III', status: 'strong', evidence: 'Has it', note: '' }, { requirement: 'Forklift', status: 'missing', evidence: '', note: 'Add if true' }] } } }
const db = fakeSupabase({ newpage_members: [ME], newpage_docs: [RES, TAIL], newpage_content: [],
  newpage_alerts: [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', member_id: ME.id, external_id: 'x1', title: 'Aged Care Worker - Nights', company: 'Harbour Aged Care', location: 'Geelong', salary: '$60,000', url: 'https://www.seek.com.au/job/1', board: 'seek', posted_at: now, state: 'new', fit: { score: 86, verdict: 'Morning shifts near home, which you said you need.', reasons: ['Cert III'], concerns: [] }, created_at: now }] })
globalThis.__fakeSupabase = db
const realFetch = globalThis.fetch
globalThis.fetch = async (url, opts) => {
  if (String(url).startsWith('https://api.resend.com')) { const mail = JSON.parse(opts.body); globalThis.__mail = mail; (globalThis.__mails ||= []).push(mail); return new Response(JSON.stringify({ id: 'mail' }), { status: 200, headers: { 'content-type': 'application/json' } }) }
  if (!String(url).startsWith('https://api.anthropic.com')) return realFetch(url, opts)
  const body = JSON.parse(opts.body)
  const last = body.messages.at(-1)
  const ok = o => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } })
  if (String(last.content).includes('<ad>')) return ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ is_job_ad: true, role: 'Operations Manager', company: 'Harbour Community', wants: [{ want: 'Running several projects at once', why: 'It is the first thing the ad asks for' }, { want: 'Keeping stakeholders informed', why: 'Mentioned three times' }, { want: 'Budget reporting', why: 'Listed as essential' }] }) }] })
  // The writers, from their answer shape: the ad, the gaps, a letter, the hiring manager's read, a resume.
  if (String(last.content).includes('<kind>')) return ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ tasks: ['Cooked and served meals', 'Managed appointments and transport', 'Kept track of medication', 'Did the shopping and budget', 'Kept the home clean and safe', 'Sorted out paperwork and forms', 'Helped with showering and dressing', 'Dealt with services over the phone'], questions: ['About how many hours a week?', 'What were you proud of?'] }) }] })
  const shape = JSON.stringify(body.output_config || {}), json = o => ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(o) }] }), KEYS = ['Several projects at once', 'Keeping stakeholders informed', 'Budget reporting']
  if (shape.includes('requirements')) return json({ themes: KEYS.map(k => ({ keyword: k, wants: 'Someone who has done it before' })), requirements: ['Budget reporting'] })
  if (shape.includes('verdict')) return json({ score: 7, verdict: 'Clear, and it answers the ad.', strengths: ['Opens with a result'], issues: [], questions: [] })
  if (shape.includes('paragraphs')) return json({ subject: 'Operations Manager', greeting: 'Dear Hiring Manager', paragraphs: ['At Harbour Retail I ran the monthly budget for three sites and reported on it to the state manager.', 'I kept three teams informed through a short weekly note, and moved two sites without closing either.'], closing: 'I would welcome a conversation.', signoff: 'Sam Lee' })
  if (shape.includes('gaps')) return json({ gaps: KEYS.map(k => ({ keyword: k, status: 'partial', resume: 'Ran the budget', question: 'How many projects at once?' })) })
  if (/rate again/.test(last.content)) return ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Take a few slow breaths. From 1 to 10, how strong is it now?' }] })
  if (body.tools?.some(t => t.name === 'save_card') && /someone I know|two interviews/.test(last.content)) return ok({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tc1', name: 'save_card', input: /interviews/.test(last.content) ? { a: 'I’ll never get hired again', b: 'This is slow, and I’ve still had two interviews' } : { a: 'Fear of being judged', b: 'Message someone I know' } }] })
  if (Array.isArray(last.content) && last.content[0]?.type === 'tool_result') return ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Good to meet you, Sam. Four years in aged care is real experience. What would a good change look like for you?' }] })
  if (body.tools?.some(t => t.name === 'save_memory') && !body.messages.some(m => Array.isArray(m.content))) return ok({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu1', name: 'save_memory', input: { note: 'Is called Sam and has worked in aged care for four years.' } }] })
  return ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Thanks. Tell me more.' }] })
}
const { setStripe } = await import('../../lib/newpage-stripe.js')
const paySessions = new Map() // $1 documents: /__stripe shows a Pay button that comes back the way Stripe does
setStripe({ checkout: { sessions: {
  create: async p => {
    const id = 'cs_test_e2e' + String(paySessions.size + 1).padStart(10, '0')
    if (p.metadata.kind !== 'newpage_doc') {
      paySessions.set(id, { id, created: Math.floor(Date.now() / 1000), metadata: p.metadata, payment_status: 'unpaid', customer: 'cus_' + id, subscription: 'sub_' + id, customer_email: p.customer_email, back: p.success_url.replace(/^https?:\/\/[^/]+/, '').replace('{CHECKOUT_SESSION_ID}', id) })
      return { url: 'http://localhost:4173/__stripe?demo=' + (p.metadata.demo_member || '') + '&email=' + encodeURIComponent(p.customer_email) + '&doc=' + id }
    }
    paySessions.set(id, { id, created: Math.floor(Date.now() / 1000), metadata: p.metadata, amount_total: p.line_items[0].price_data.unit_amount, payment_status: 'unpaid', customer_details: { email: `buyer${paySessions.size}@example.com` }, back: p.success_url.replace(/^https?:\/\/[^/]+/, '').replace('{CHECKOUT_SESSION_ID}', id) })
    return { url: 'http://localhost:4173/__stripe?doc=' + id }
  },
  retrieve: async id => paySessions.get(id)
} } })
const { signSession } = await import('../../lib/newpage-auth.js')
const handlers = {
  '/api/newpage/app': (await import('../../api/newpage/app.js')).default,
  '/api/newpage/demo': (await import('../../api/newpage/demo.js')).default,
  '/api/newpage/auth': (await import('../../api/newpage/auth.js')).default,
  '/api/newpage/lead': (await import('../../api/newpage/lead.js')).default,
  '/api/newpage/event': (await import('../../api/newpage/event.js')).default,
  '/api/newpage/checkout': (await import('../../api/newpage/checkout.js')).default
}
// The resume writer is Python (tests/py runs the real one). Here: the same answers, over the real picture.
const { needsPass } = await import('../../lib/newpage-passes.js')
const { readToken } = await import('../../lib/newpage-auth.js')
const APPROVED = JSON.parse(readFileSync(new URL('../py/fixtures/approved_resume.json', import.meta.url)))
const { execFileSync } = await import('node:child_process')
const PAGES = JSON.parse(execFileSync('python3', ['-c', `import sys, json
sys.path.insert(0, 'api/_py')
from resume_agent.execute import generate_document
import resume_image
print(json.dumps(resume_image.data_urls(generate_document(json.load(open('tests/py/fixtures/approved_resume.json')), visual=False)['docx'])))`], { cwd: new URL('../../', import.meta.url).pathname, maxBuffer: 2e7 }))
handlers['/api/newpage/resume'] = async ({ body: b }, res) => {
  const member = db.rows('newpage_members').find(m => m.id === readToken(b.token, 'session')?.sub), free = needsPass(member)
  const n = k => db.rows('newpage_usage').find(r => r.member_id === member.id && r.kind === k)?.count || 0
  globalThis.__materials = b.materials || globalThis.__materials
  const add = k => { const r = db.rows('newpage_usage').find(x => x.member_id === member.id && x.kind === k); if (r) r.count++; else db.rows('newpage_usage').push({ member_id: member.id, month: 'once', kind: k, count: 1 }) }
  const id = b.session || 's' + Date.now()
  if (b.action === 'reply' && /^(yes|try again)$/i.test(b.message)) {
    if (free && !n('did_resume_id' + id)) { if (n('did_resume_file') >= n('pass_resume')) return res.status(402).json({ error: 'The Word file is $1.', code: 'needs_pass' }); add('did_resume_file'); add('did_resume_id' + id) }
    return res.json({ session: id, state: 'COMPLETED', unlocked: true, resume: APPROVED, messages: [{ kind: 'result', ok: true, filename: 'resume.docx', docx: 'UEs=', message: 'resume.docx successfully generated.' }] })
  }
  if (b.action === 'reply' && free) { if (n('did_resume_change') >= 1 + 3 * n('pass_resume')) return res.status(402).json({ error: 'That was your free change. The $1 Word file comes with 3 more, and you can edit it yourself.', code: 'free_used' }); add('did_resume_change') }
  const unlocked = n('did_resume_id' + id) > 0
  res.json({ session: id, state: unlocked && b.action === 'show' ? 'COMPLETED' : 'AWAITING_CONTENT_APPROVAL', ...(free ? { unlocked, resume: null } : { resume: APPROVED }), messages: [free ? { kind: 'draft', pages: PAGES, notes: ['Check the year you finished at Coastline.'] } : { kind: 'draft', text: 'JORDAN SMITH', prompt: 'Approve content?' }] })
}
// The Word file builder is Python too: a plain page, or a failure the first time each visitor asks.
const docxFailed = new Set()
handlers['/api/newpage/docx'] = async ({ body: b }, res) => { if (!docxFailed.has(b.token)) { docxFailed.add(b.token); return res.status(500).json({ error: 'down' }) } res.json({ docx: 'UEs=', html: `<div style="padding:24px;font:16px sans-serif">${(b.data?.paragraphs || []).map(x => `<p>${x}</p>`).join('')}</div>` }) }
const ROOT = new URL('../../', import.meta.url).pathname
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
http.createServer(async (req, res) => {
  const api = Object.keys(handlers).find(k => req.url.split('?')[0] === k)
  if (api) {
    let body = ''; for await (const c of req) body += c
    const r = { code: 200, status(c) { r.code = c; return r }, setHeader() { return r }, json(b) { res.writeHead(r.code, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); return r }, end() { res.writeHead(r.code); res.end(); return r } }
    try { await handlers[api]({ method: req.method, headers: req.headers, query: Object.fromEntries(new URL(req.url, 'http://x').searchParams), body: JSON.parse(body || '{}') }, r) } catch (e) { console.error('HANDLER THREW', e); res.writeHead(500); res.end(JSON.stringify({ error: e.message })) }
    return
  }
  const doc = paySessions.get(new URL(req.url, 'http://x').searchParams.get('doc'))
  if (doc && req.url.startsWith('/__stripe')) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<h1>${doc.amount_total ? `Stripe (stub): $${doc.amount_total / 100}` : 'Stripe checkout (stub)'}</h1><a id="pay" href="/__paid?doc=${doc.id}">Pay</a>`); return }
  if (doc) { if (!req.url.includes('late')) doc.payment_status = doc.subscription ? 'no_payment_required' : 'paid'; res.writeHead(302, { location: doc.back }); res.end(); return }
  if (req.url === '/__materials') { res.end(globalThis.__materials || ''); return }
  if (req.url === '/__settle') { for (const s of paySessions.values()) s.payment_status = 'paid'; res.end('ok'); return }
  if (req.url.startsWith('/__stripe')) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<h1>Stripe checkout (stub)</h1>'); return }
  if (req.url === '/__token') { res.end(signSession(ME.id)); return }
  // Open http://localhost:4173/__login in a browser to click around as the seeded member.
  if (req.url === '/__login') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><script>localStorage.setItem('np_app_session', ${JSON.stringify(signSession(ME.id))}); location.replace('/app/index.html#today')</script>`); return }
  let p = decodeURIComponent(req.url.split('?')[0].split('#')[0])
  if (p === '/app' || p === '/app/') p = '/app/index.html'
  if (req.url === '/__mails') { res.end(JSON.stringify(globalThis.__mails || [])); return }
  if (req.url === '/__mail') { res.end(JSON.stringify(globalThis.__mail || null)); return }
  if (req.url.startsWith('/__expire?')) { const who = new URL(req.url, 'http://x').searchParams.get('email'); for (const m of db.rows('newpage_members')) if (m.source === 'demo' && m.demo_email === who) m.access_until = new Date(Date.now() - 1000).toISOString(); res.end('ok'); return }
  if (p !== '/' && existsSync(join(ROOT, p, 'index.html'))) p = join(p, 'index.html')
  const f = join(ROOT, p)
  if (existsSync(f) && !f.endsWith('/')) { res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f)); return }
  res.writeHead(404); res.end('nope ' + p)
}).listen(4173, () => console.log('ready: open http://localhost:4173/__login to use the app as the seeded member (no AI key: Skaiy and the writers are off, everything else works)'))
