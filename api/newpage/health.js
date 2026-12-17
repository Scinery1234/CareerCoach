import { supabase } from '../../lib/supabase.js'
import { requireAdmin } from '../../lib/auth.js'
import { signSession } from '../../lib/newpage-auth.js'
import { cryptoReady } from '../../lib/newpage-crypto.js'
import { COACH_MODEL } from '../../lib/newpage-coach.js'
import { featureOn } from '../../features.js'

// Admin only. "Check the system": runs each thing AI Career Coach depends on and says,
// in plain words, what is working and what isn't. Nothing is sent or changed.
const TABLES = ['newpage_members', 'newpage_notes', 'newpage_content', 'newpage_shares', 'newpage_access_log', 'newpage_codes', 'newpage_docs', 'newpage_applications', 'newpage_alerts', 'newpage_extension_tokens',
  // The quiz on dowithlife.com (sql/newpage.sql) and the client list it adds to (sql/schema.sql).
  'newpage_leads', 'newpage_events', 'clients', 'subscribers']

// Which Supabase project the site talks to: the ID in the project address (https://<id>.supabase.co).
// The address isn't a secret (the keys are), and it tells the admin which project to run SQL in.
export function supabaseProject(url = process.env.SUPABASE_URL) {
  const m = /^https:\/\/([a-z0-9-]+)\.supabase\.(co|in)\/?$/i.exec(String(url || '').trim())
  return m ? m[1] : null
}
const where = () => { const id = supabaseProject(); return id ? ` (Supabase project ${id})` : '' }

const check = async (name, fn) => {
  const t = Date.now()
  try { const r = await fn(); return { name, ok: r.ok !== false, detail: r.detail || '', ms: Date.now() - t } } catch (e) { return { name, ok: false, detail: String(e.message || e).slice(0, 300), ms: Date.now() - t } }
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (!requireAdmin(req, res)) return
  if (req.method !== 'POST') return res.status(405).end()

  const host = req.headers['x-forwarded-host'] || req.headers.host
  const proto = req.headers['x-forwarded-proto'] || (/^(localhost|127\.)/.test(String(host)) ? 'http' : 'https')
  const origin = `${proto}://${host}`

  const results = await Promise.all([
    check('Database', async () => {
      const missing = []
      for (const t of TABLES) { const { error } = await supabase.from(t).select('*', { head: true, count: 'exact' }).limit(1); if (error) missing.push(t) }
      if (missing.length) return { ok: false, detail: `These tables are missing or unreadable: ${missing.join(', ')}. Run the AI Career Coach SQL in Supabase${where()}.` }
      // Newer columns the code writes. Each one that is missing means a block of the SQL has not been run.
      const cols = ['access_until', 'sessions_included', 'coach_notes', 'data_key', 'privacy', 'learn', 'memory_state', 'program_emails', 'demo_messages', 'demo_code', 'message_credits', 'brand']
      const gone = []
      for (const c of cols) { const { error } = await supabase.from('newpage_members').select(c, { head: true }).limit(1); if (error) gone.push(c) }
      if (gone.length) return { ok: false, detail: `The members table is missing these columns: ${gone.join(', ')}. Run the AI Career Coach SQL (the combined file) in Supabase${where()}, then try again. Until then members can't be created and the demo won't start.` }
      // The source rule must allow 'demo', or the demo cannot start.
      const probe = await supabase.from('newpage_members').insert({ email: `health-${Date.now()}@demo.newpage.invalid`, source: 'demo', status: 'ended', access_until: new Date(0).toISOString() }).select('id').single()
      if (probe.error) return { ok: false, detail: `A demo member can't be created: ${probe.error.message}. The members table's "source" rule probably doesn't allow 'demo' yet. Run the AI Career Coach SQL in Supabase.` }
      // The usage table's kind rule must allow 'tailored', or tailored resumes are never counted.
      const u = await supabase.from('newpage_usage').insert({ member_id: probe.data.id, month: '1970-01', kind: 'tailored', count: 0 })
      await supabase.from('newpage_members').delete().eq('id', probe.data.id)
      if (u.error) return { ok: false, detail: `The usage table doesn't accept tailored resumes yet: ${u.error.message}. Run the "tailored resumes" SQL block in Supabase${where()}.` }
      // The payments rule must allow 'credits', or a paid top-up can't be recorded and the member gets no messages.
      const sid = `health_${Date.now()}`
      const pay = await supabase.from('newpage_payments').insert({ stripe_session_id: sid, kind: 'credits', amount_cents: 0 })
      await supabase.from('newpage_payments').delete().eq('stripe_session_id', sid)
      if (pay.error) return { ok: false, detail: `Skaiy message top-ups can't be recorded yet: ${pay.error.message}. Run the "Skaiy message top-ups" SQL block in Supabase${where()}.` }
      return { detail: `All AI Career Coach tables and columns are there, a demo member can be created, and top-ups can be recorded${where()}.` }
    }),
    check('AI (Skaiy, writers, Compass)', async () => {
      if (!process.env.ANTHROPIC_API_KEY) return { ok: false, detail: 'ANTHROPIC_API_KEY is not set in Vercel.' }
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: COACH_MODEL(), max_tokens: 16, messages: [{ role: 'user', content: 'Say OK.' }] }) })
      if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, detail: `The AI service refused the test (HTTP ${r.status}): ${j?.error?.message || 'no reason given'}. Model: ${COACH_MODEL()}.` } }
      return { detail: `Answered using ${COACH_MODEL()}.` }
    }),
    check('Word-file builder (resume and cover letter)', async () => {
      // With the cover letter writer switched off, ask for the template list instead: it still proves the Python builder runs.
      if (!featureOn('cover')) {
        const r = await fetch(`${origin}/api/newpage/docx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'templates', token: signSession('00000000-0000-0000-0000-000000000000') }) })
        const j = await r.json().catch(() => null)
        return r.ok && j?.templates ? { detail: 'The builder is running (the cover letter writer is switched off in features.js).' } : { ok: false, detail: `The builder answered HTTP ${r.status}. Check the deploy log for api/newpage/docx.py.` }
      }
      const r = await fetch(`${origin}/api/newpage/docx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'cover', token: signSession('00000000-0000-0000-0000-000000000000'), data: { name: 'Test Person', contact: {}, paragraphs: ['A test paragraph.'], recipient: ['Hiring Manager'], date: '1 January 2027' } }) })
      const text = await r.text()
      if (!r.ok) return { ok: false, detail: `The builder answered HTTP ${r.status}: ${text.slice(0, 160).replace(/\s+/g, ' ')}. If this is a 404 or 500, check the deploy log for api/newpage/docx.py.` }
      let j; try { j = JSON.parse(text) } catch { return { ok: false, detail: `The builder answered, but not in the expected form: ${text.slice(0, 120)}` } }
      return j.docx ? { detail: `Built a test document (${Math.round(j.docx.length * 0.75 / 1024)} KB).` } : { ok: false, detail: 'It answered but returned no document.' }
    }),
    check('Email (Resend)', async () => {
      const miss = ['RESEND_API_KEY', 'FROM_EMAIL', 'ADMIN_EMAIL'].filter(k => !process.env[k])
      return miss.length ? { ok: false, detail: `Not set in Vercel: ${miss.join(', ')}.` } : { detail: `Settings are present, sending from ${process.env.FROM_EMAIL}, and Do With Life from ${process.env.DWL_FROM_EMAIL || `${process.env.FROM_EMAIL} (set DWL_FROM_EMAIL to send from a dowithlife.com address)`}. (A test email isn’t sent here. Use “Send a test to me” below.)` }
    }),
    check('Private storage (encryption key)', async () => (cryptoReady() ? { detail: 'NEWPAGE_MEMORY_KEY is set.' } : { ok: false, detail: 'NEWPAGE_MEMORY_KEY is not set (or isn’t 32 bytes in base64). Skaiy can’t keep notes until it is.' })),
    check('Payments (Stripe)', async () => {
      const miss = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'].filter(k => !process.env[k])
      return miss.length ? { ok: false, detail: `Not set in Vercel: ${miss.join(', ')}.` } : { detail: 'Keys are present.' }
    }),
    check('Web address', async () => (process.env.NEXT_PUBLIC_URL === 'https://aicareercoach.net' ? { detail: 'NEXT_PUBLIC_URL is https://aicareercoach.net.' } : { ok: false, detail: `NEXT_PUBLIC_URL is “${process.env.NEXT_PUBLIC_URL || 'not set'}”. Email links use it, so it should be https://aicareercoach.net.` })),
    check('Daily jobs', async () => (process.env.CRON_SECRET ? { detail: 'CRON_SECRET is set.' } : { ok: false, detail: 'CRON_SECRET is not set, so the daily reminder and memory jobs can’t run.' }))
  ])
  res.json({ ok: results.every(r => r.ok), results })
}
