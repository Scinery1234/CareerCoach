import { supabase } from '../../lib/supabase.js'
import { needOf } from '../../quiz-logic.js'
import { KEEP_CHAT_DAYS } from '../../lib/newpage-demo-config.js'
import { rateLimit, isBot, cronAuthorised } from '../../lib/security.js'
import { requireAdmin } from '../../lib/auth.js'
import { readToken, signTestDemo, signSession, signChatLink } from '../../lib/newpage-auth.js'
import { createDemoMember, DEMO, TEST_DEMO, sweepDemos, TESTER_PREFIX, isTesterRow, testerDemoEmail } from '../../lib/newpage-demo.js'
import { sendMail } from '../../lib/newpage-mail.js'
import { layout, button, brandOfReq, brandOf, brandFrom } from '../../lib/newpage-emails.js'
import { openVault, openText } from '../../lib/newpage-vault.js'

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Which ad or link brought them. No personal details.
function cleanSource(s, req) {
  const out = { brand: brandOfReq(req) }
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ref']) if (clip(s?.[k], 100)) out[k] = clip(s[k], 100)
  return out
}

// A free chat the team may read: a visitor's, never a member's, and only from after the privacy page said so.
// Test demos never have demo_keep_until.
const readable = m => !!m?.demo_keep_until

async function readChat(id, res) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Unknown chat.' })
  const { data: m } = await supabase.from('newpage_members').select('*').eq('id', id).eq('source', 'demo').maybeSingle()
  if (!m || !readable(m)) return res.status(404).json({ error: 'That chat isn’t here any more. If they started the trial, it’s theirs now and private.' })
  const vault = await openVault(m)
  const [msgs, notes] = await Promise.all([
    supabase.from('newpage_messages').select('id, coach, role, content, created_at').eq('member_id', id).order('id', { ascending: true }).limit(200),
    supabase.from('newpage_memory').select('id, note').eq('member_id', id).order('created_at', { ascending: true }).limit(60)
  ])
  return res.json({
    messages: (msgs.data || []).map(x => ({ role: x.role, at: x.created_at, text: openText(vault, 'msg', x.content) })),
    notes: (notes.data || []).map(n => openText(vault, 'mem', n.note))
  })
}

// The public demo. The hourly limits are per internet address, and phones on one mobile network
// often share an address, so they leave room for several people arriving from an ad at once.
//   POST { action: 'info' }                         does the demo need a code? what are the limits?
//   POST { action: 'start', code?, need?, source? } a 24-hour demo member -> { session }
//   POST { action: 'save_email', token, email }     emails them a link back to their chat
//   POST { action: 'feedback', token, screen, rating?, comment, email? }
//   GET  (admin)                                    feedback, demo numbers and the list of free chats
//   GET  ?chat=<id> (admin)                         one free chat, to read
//   POST { action: 'code', code, label?, maxUses? } (admin) add an invite code; { action: 'code_off', code } to stop one
// The test demo (/demo/test, 200 messages, 14 days) is only for emails on the tester list:
//   POST { action: 'tester_add' | 'tester_remove', email }  (admin)
//   POST { action: 'test_link', email }      emails a tester their link (valid 60 minutes)
//   POST { action: 'start', test: true, t }  starts their test demo from that link, or reopens it
export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method === 'GET') {
    if (!requireAdmin(req, res)) return
    if (req.query?.chat) return readChat(String(req.query.chat), res)
    const since = new Date(Date.now() - 30 * 864e5).toISOString()
    const [fb, live, codes, all] = await Promise.all([
      supabase.from('newpage_feedback').select('id, demo_id, screen, rating, comment, email, code, created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('newpage_members').select('id, created_at, demo_messages, demo_docs, last_login_at, demo_code, demo_need, demo_source, demo_email, demo_keep_until').eq('source', 'demo').gte('created_at', new Date(Date.now() - KEEP_CHAT_DAYS * 864e5).toISOString()).order('created_at', { ascending: false }),
      supabase.from('newpage_demo_codes').select('*').order('created_at', { ascending: false }),
      supabase.from('newpage_feedback').select('demo_id', { count: 'exact', head: true })
    ])
    const visitors = (live.data || []).filter(v => v.created_at >= since)
    return res.json({
      // Only chats started since the privacy page said the team may read them (demo_keep_until).
      chats: (live.data || []).filter(readable).map(v => ({ id: v.id, at: v.created_at, need: needOf(v.demo_need)?.l || null, messages: v.demo_messages || 0, docs: v.demo_docs || 0, email: v.demo_email || null, ad: v.demo_source?.utm_content || null })),
      feedback: fb.data || [], codes: (codes.data || []).filter(c => !isTesterRow(c)),
      testers: (codes.data || []).filter(c => isTesterRow(c) && c.active).map(c => ({ email: c.code.slice(TESTER_PREFIX.length), started: c.uses > 0, label: c.label, added: c.created_at })),
      testCaps: TEST_DEMO.caps, testDays: TEST_DEMO.hours / 24, caps: DEMO.caps, dailyCap: DEMO.dailyCap,
      stats: { visitors30d: visitors.length, messages30d: visitors.reduce((t, v) => t + (v.demo_messages || 0), 0), docs30d: visitors.reduce((t, v) => t + (v.demo_docs || 0), 0), feedbackTotal: all.count || 0 }
    })
  }
  if (req.method !== 'POST') return res.status(405).end()
  const b = req.body || {}

  if (b.action === 'tester_add' || b.action === 'tester_remove') {
    if (!requireAdmin(req, res)) return
    const email = clip(b.email, 200).toLowerCase()
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email.' })
    if (b.action === 'tester_remove') { await supabase.from('newpage_demo_codes').delete().eq('code', TESTER_PREFIX + email); return res.json({ ok: true }) }
    // Adding someone again gives them a fresh test demo once their last one has ended.
    const { error } = await supabase.from('newpage_demo_codes').upsert({ code: TESTER_PREFIX + email, label: 'not started', max_uses: null, uses: 0, active: true }, { onConflict: 'code' })
    if (error) return res.status(500).json({ error: 'Could not add the tester.' })
    return res.json({ ok: true })
  }

  if (b.action === 'code' || b.action === 'code_off') {
    if (!requireAdmin(req, res)) return
    const code = clip(b.code, 40).toUpperCase().replace(/[^A-Z0-9-]/g, '')
    if (code.length < 4) return res.status(400).json({ error: 'A code needs at least 4 letters or numbers.' })
    if (b.action === 'code_off') { await supabase.from('newpage_demo_codes').update({ active: false }).eq('code', code); return res.json({ ok: true }) }
    const maxUses = Number.isInteger(Number(b.maxUses)) && Number(b.maxUses) > 0 ? Number(b.maxUses) : null
    const { error } = await supabase.from('newpage_demo_codes').upsert({ code, label: clip(b.label, 80) || null, max_uses: maxUses, active: true }, { onConflict: 'code' })
    if (error) return res.status(500).json({ error: 'Could not save the code.' })
    return res.json({ ok: true, code })
  }

  if (!rateLimit(req, res, { max: 120, windowMs: 60 * 60 * 1000, key: 'np-demo' })) return
  if (isBot(b)) return res.json({ ok: true })

  const { data: activeRows } = await supabase.from('newpage_demo_codes').select('code, uses, max_uses').eq('active', true)
  const activeCodes = (activeRows || []).filter(c => !isTesterRow(c)) // testers don't make the public demo invite-only
  const needsCode = (activeCodes || []).length > 0

  // A demo with a dead chat is worse than no demo: say so up front, and don't make a member.
  const available = !!process.env.ANTHROPIC_API_KEY
  // The test demo (/demo/test) skips the public demo's invite codes and lasts longer.
  const test = b.test === true
  const testerRow = async email => (await supabase.from('newpage_demo_codes').select('code, uses, label, active').eq('code', TESTER_PREFIX + email).eq('active', true).maybeSingle()).data

  if (b.action === 'test_link') {
    if (!rateLimit(req, res, { max: 6, windowMs: 60 * 60 * 1000, key: 'np-demo-test' })) return
    const email = clip(b.email, 200).toLowerCase()
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email doesn’t look right.' })
    if (!(await testerRow(email))) return res.status(403).json({ error: 'That email isn’t on the tester list. Ask the person who invited you to add it.', code: 'not_tester' })
    const B = brandOf(brandOfReq(req))
    const link = `${B.base()}/demo/test?t=${encodeURIComponent(signTestDemo(email))}`
    const body = `<p style="font-size:16px;line-height:1.6;margin:0 0 12px">Here’s your link to the ${B.name} test demo: ${TEST_DEMO.caps.messages} messages with Skaiy, for ${TEST_DEMO.hours / 24} days from when you start.</p>${button(link, 'Open the test demo')}<p style="font-size:14px;line-height:1.6;color:#56607A;margin:0">The link works for 60 minutes. Need it again later, or on another device? Ask for a new one on the test demo page with this email, and you’ll pick up where you left off.</p>`
    try { await sendMail({ from: brandFrom(B), to: email, subject: `Your ${B.name} test demo`, html: layout({ preheader: 'Your link to the test demo', body, brand: B.id }) }) } catch (err) { console.error('Test demo email failed:', err); return res.status(502).json({ error: 'We couldn’t send the email just now. Please try again in a minute.' }) }
    return res.json({ ok: true })
  }

  if (b.action === 'info') return res.json({ needsCode: needsCode && !test, available, caps: test ? TEST_DEMO.caps : DEMO.caps, hours: test ? TEST_DEMO.hours : DEMO.hours })

  if (b.action === 'start') {
    if (!available) return res.status(503).json({ error: 'The demo is being set up and Skaiy isn’t switched on yet. Please check back soon.', code: 'unavailable' })
    if (!rateLimit(req, res, { max: 25, windowMs: 60 * 60 * 1000, key: 'np-demo-start' })) return
    let code = null
    if (test) {
      // Only from the emailed link: a tester's demo is started once, then reopened from any device.
      const p = readToken(b.t, 'testdemo')
      if (!p?.email) return res.status(403).json({ error: 'That link has expired. Enter your email below for a new one.', code: 'link' })
      const row = await testerRow(p.email)
      if (!row) return res.status(403).json({ error: 'That email isn’t on the tester list any more.', code: 'not_tester' })
      const demoEmail = testerDemoEmail(p.email)
      const { data: mine } = await supabase.from('newpage_members').select('id, access_until').eq('email', demoEmail).maybeSingle()
      if (mine && new Date(mine.access_until).getTime() > Date.now()) return res.json({ session: signSession(mine.id), resumed: true, hours: TEST_DEMO.hours, caps: TEST_DEMO.caps })
      // Re-added after their last one ended: clear the old one away and start fresh.
      if (mine && row.uses === 0) await supabase.from('newpage_members').delete().eq('id', mine.id).eq('source', 'demo')
      else if (mine || row.uses > 0) return res.status(410).json({ error: `Your ${TEST_DEMO.hours / 24}-day test demo has ended. Ask the person who invited you if you’d like another.`, code: 'ended' })
      code = TEST_DEMO.marker
      b.testerEmail = p.email
      b.demoEmail = demoEmail
    } else if (needsCode) {
      code = clip(b.code, 40).toUpperCase().replace(/[^A-Z0-9-]/g, '')
      const row = (activeCodes || []).find(c => c.code === code)
      if (!row) return res.status(403).json({ error: 'That code isn’t right. The demo needs an invite code at the moment.', code: 'code' })
      if (row.max_uses && row.uses >= row.max_uses) return res.status(403).json({ error: 'That code has been used up.', code: 'code' })
      await supabase.from('newpage_demo_codes').update({ uses: row.uses + 1 }).eq('code', code)
    }
    try {
      // Skaiy's opening message is encrypted like a real member's, when encryption is on.
      const made = await createDemoMember({ code, seal: null, hours: test ? TEST_DEMO.hours : DEMO.hours, email: b.demoEmail || null, need: test ? null : clip(b.need, 12), source: test ? null : cleanSource(b.source, req) })
      if (b.testerEmail) await supabase.from('newpage_demo_codes').update({ uses: 1, label: `started ${new Date().toISOString().slice(0, 10)}` }).eq('code', TESTER_PREFIX + b.testerEmail)
      const { data: m } = await supabase.from('newpage_members').select('*').eq('id', made.id).maybeSingle()
      const vault = m ? await openVault(m, { create: true }) : null
      if (vault) {
        const { data: notes } = await supabase.from('newpage_memory').select('id, note').eq('member_id', made.id)
        for (const n of notes || []) await supabase.from('newpage_memory').update({ note: vault.text('mem', n.note) }).eq('id', n.id)
        const { data: msgs } = await supabase.from('newpage_messages').select('id, content').eq('member_id', made.id)
        for (const x of msgs || []) await supabase.from('newpage_messages').update({ content: vault.text('msg', x.content) }).eq('id', x.id)
      }
      return res.json({ session: made.session, hours: test ? TEST_DEMO.hours : DEMO.hours, caps: test ? TEST_DEMO.caps : DEMO.caps })
    } catch (err) {
      console.error('Demo start failed:', err)
      const dbish = /column|constraint|relation|violates|does not exist/i.test(String(err.message))
      return res.status(500).json({ error: dbish ? 'The demo isn’t set up yet on this site. Please let us know.' : 'The demo couldn’t start just now. Please try again in a minute.' })
    }
  }

  // "Keep what you've started": saves their email with the chat and sends a link back to it.
  if (b.action === 'save_email') {
    if (!rateLimit(req, res, { max: 6, windowMs: 60 * 60 * 1000, key: 'np-demo-email' })) return
    const p = readToken(b.token, 'session')
    const email = clip(b.email, 200).toLowerCase()
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email doesn’t look right.' })
    const { data: m } = p?.sub ? await supabase.from('newpage_members').select('id, source, access_until').eq('id', p.sub).maybeSingle() : { data: null }
    if (!m || m.source !== 'demo' || new Date(m.access_until).getTime() < Date.now()) return res.status(400).json({ error: 'This chat has ended, so there’s nothing left to save.' })
    const { error } = await supabase.from('newpage_members').update({ demo_email: email }).eq('id', m.id).eq('source', 'demo')
    if (error) return res.status(500).json({ error: 'We couldn’t save that. Please try again.' })
    const B = brandOf(brandOfReq(req))
    const link = `${B.base()}/app?t=${encodeURIComponent(signChatLink(m.id))}`
    const body = `<p style="font-size:16px;line-height:1.6;margin:0 0 12px">Here’s your link back to your chat with Skaiy, and anything you’ve started in the tools. It opens on any device.</p>${button(link, 'Carry on with Skaiy')}<p style="font-size:14px;line-height:1.6;color:#56607A;margin:0">Your free chat is open for 24 hours from when you started. To carry on after that, start the free trial from the same link: nothing to pay for 7 days, then $25 a month, cancel any time.</p><p style="font-size:14px;line-height:1.6;color:#56607A;margin:12px 0 0">Keep this email to yourself: anyone with the link can open the chat.</p>`
    try { await sendMail({ from: brandFrom(B), to: email, reply_to: process.env.ADMIN_EMAIL, subject: 'Your link back to Skaiy', html: layout({ preheader: 'Pick up your chat where you left off', body, brand: B.id }) }) } catch (err) { console.error('Chat link email failed:', err); return res.status(502).json({ error: 'We couldn’t send the email just now. Please try again in a minute.' }) }
    return res.json({ ok: true })
  }

  if (b.action === 'feedback') {
    const p = readToken(b.token, 'session')
    const comment = clip(b.comment, 2000)
    if (comment.length < 2) return res.status(400).json({ error: 'Write a few words first.' })
    const email = clip(b.email, 200).toLowerCase()
    if (email && !EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email doesn’t look right.' })
    const rating = Number.isInteger(Number(b.rating)) && Number(b.rating) >= 1 && Number(b.rating) <= 5 ? Number(b.rating) : null
    let code = null
    if (p?.sub) { const { data: m } = await supabase.from('newpage_members').select('demo_code, source').eq('id', p.sub).maybeSingle(); code = m?.source === 'demo' ? m.demo_code : null }
    const { error } = await supabase.from('newpage_feedback').insert({ demo_id: p?.sub || null, screen: clip(b.screen, 60) || null, rating, comment, email: email || null, code })
    if (error) { console.error('Feedback save failed:', error); return res.status(500).json({ error: 'We couldn’t save that. Please try again.' }) }
    return res.json({ ok: true })
  }

  if (b.action === 'sweep') {
    if (!cronAuthorised(req)) return res.status(401).json({ error: 'Unauthorized' })
    return res.json({ ok: true, removed: await sweepDemos() })
  }
  res.status(400).json({ error: 'Unknown action.' })
}
