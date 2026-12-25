import { supabase } from '../../lib/supabase.js'
import { needOf } from '../../quiz-logic.js'
import { KEEP_CHAT_DAYS, CARD_LABELS, cleanCard, cleanFocus, demoCaps } from '../../lib/newpage-demo-config.js'
import { cleanPicks, directionsFor, picksText, pickOf } from '../../content/directions.js'
import { cleanValues, directionsForValues } from '../../content/values.js'
import { AD_MIN, AD_MAX, JOB_AD_SCHEMA, JOB_AD_SYSTEM, jobAdPrompt, cleanJobAd, adTitle } from '../../lib/newpage-jobad.js'
import { askJson, IDEAS_MODEL } from '../../lib/newpage-coach.js'
import { cleanCompass } from '../../lib/newpage-tools.js'
import { rateLimit, isBot, cronAuthorised } from '../../lib/security.js'
import { requireAdmin } from '../../lib/auth.js'
import { readToken, signTestDemo, signSession, signChatLink, signJobAd } from '../../lib/newpage-auth.js'
import { createDemoMember, openKit, demoAllowance, demoSpend, DEMO, TEST_DEMO, sweepDemos, TESTER_PREFIX, isTesterRow, testerDemoEmail } from '../../lib/newpage-demo.js'
import { sendMail } from '../../lib/newpage-mail.js'
import { dayName } from '../../lib/newpage-kit-email.js'
import { layout, button, esc, brandOfReq, brandOf, brandFrom } from '../../lib/newpage-emails.js'
import { openVault, openText, openJson, sealText } from '../../lib/newpage-vault.js'

const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// Which ad or link brought them. No personal details.
function cleanSource(s, req, need) {
  const out = { brand: brandOfReq(req) }
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ref']) if (clip(s?.[k], 100)) out[k] = clip(s[k], 100)
  if (s?.me === true) out.me = true
  if (s?.via === 'quiz') out.via = 'quiz'
  if (cleanFocus(need, s?.focus)) out.focus = s.focus
  const picks = cleanPicks(s?.picks)
  if (picks) out.picks = picks
  const values = cleanValues(s?.values)
  if (values && !picks) out.values = values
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
//   POST { action: 'job_ad', token, ad }            what an employer wants most, from a pasted ad
//   POST { action: 'save_email', token, email }     keeps their chat open for a week and emails a link back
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
      chats: (live.data || []).filter(readable).map(v => ({ id: v.id, at: v.created_at, need: [needOf(v.demo_need)?.l, { resume: 'resume', apply: 'applications', cover: 'cover letters', interview: 'interviews' }[v.demo_source?.focus]].filter(Boolean).join(': ') || null, messages: v.demo_messages || 0, docs: v.demo_docs || 0, email: v.demo_email || null, ad: v.demo_source?.utm_content || null })),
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
      const made = await createDemoMember({ code, seal: null, hours: test ? TEST_DEMO.hours : DEMO.hours, email: b.demoEmail || null, need: test ? null : clip(b.need, 12), source: test ? null : cleanSource(b.source, req, b.need) })
      if (b.testerEmail) await supabase.from('newpage_demo_codes').update({ uses: 1, label: `started ${new Date().toISOString().slice(0, 10)}` }).eq('code', TESTER_PREFIX + b.testerEmail)
      const { data: m } = await supabase.from('newpage_members').select('*').eq('id', made.id).maybeSingle()
      const vault = m ? await openVault(m, { create: true }) : null
      if (vault) {
        const { data: notes } = await supabase.from('newpage_memory').select('id, note').eq('member_id', made.id)
        for (const n of notes || []) await supabase.from('newpage_memory').update({ note: vault.text('mem', n.note) }).eq('id', n.id)
        const { data: msgs } = await supabase.from('newpage_messages').select('id, content').eq('member_id', made.id)
        for (const x of msgs || []) await supabase.from('newpage_messages').update({ content: vault.text('msg', x.content) }).eq('id', x.id)
      }
      // What they'd hate to lose: noted for Skaiy, and waiting in the Compass with the directions we showed.
      const picks = m?.demo_need === 'direction' ? cleanPicks(m.demo_source?.picks) : null
      if (picks) {
        await supabase.from('newpage_memory').insert({ member_id: m.id, note: sealText(vault, 'mem', `Would hate to lose these at work: ${picksText(picks)}.`) })
        await supabase.from('newpage_tools').upsert({ member_id: m.id, tool: 'compass', data: cleanCompass({ v: 3, values: picks.map(p => pickOf(p).value), ideas: directionsFor(picks).map(d => d.title) }), updated_at: new Date().toISOString() }, { onConflict: 'member_id,tool' })
      }
      // The five values from the free first step on dowithlife.com, most important first.
      const values = m?.demo_need === 'direction' ? cleanValues(m.demo_source?.values) : null
      if (values) {
        await supabase.from('newpage_memory').insert({ member_id: m.id, note: sealText(vault, 'mem', `Their five values, most important first: ${values.join(', ')}.`) })
        await supabase.from('newpage_tools').upsert({ member_id: m.id, tool: 'compass', data: cleanCompass({ v: 3, values, ideas: directionsForValues(values).map(d => d.title) }), updated_at: new Date().toISOString() }, { onConflict: 'member_id,tool' })
      }
      return res.json({ session: made.session, hours: test ? TEST_DEMO.hours : DEMO.hours, caps: test ? TEST_DEMO.caps : DEMO.caps })
    } catch (err) {
      console.error('Demo start failed:', err)
      const dbish = /column|constraint|relation|violates|does not exist/i.test(String(err.message))
      return res.status(500).json({ error: dbish ? 'The demo isn’t set up yet on this site. Please let us know.' : 'The demo couldn’t start just now. Please try again in a minute.' })
    }
  }

  // A pasted job ad: the three things that employer wants most. Counts as one of their messages, so
  // the same limits hold the cost down, and Skaiy knows about it when the chat opens.
  if (b.action === 'job_ad') {
    if (!available) return res.status(503).json({ error: 'Skaiy isn’t available right now. Please try again a little later.' })
    const ad = clip(b.ad, AD_MAX)
    if (ad.length < AD_MIN) return res.status(400).json({ error: /^(https?:|www\.)/i.test(ad) ? 'We can’t open links. Paste the words of the ad instead.' : 'Paste a bit more of the ad, so there’s enough to go on.' })
    const p = readToken(b.token, 'session')
    const { data: m } = p?.sub ? await supabase.from('newpage_members').select('*').eq('id', p.sub).maybeSingle() : { data: null }
    if (!m || m.source !== 'demo' || new Date(m.access_until).getTime() < Date.now()) return res.status(400).json({ error: 'That took a while. Refresh the page and try again.' })
    const allowed = await demoAllowance(m.id, 'messages')
    if (!allowed.ok) return res.status(429).json({ error: allowed.why })
    await demoSpend(m.id, 'messages')
    let found
    try {
      found = cleanJobAd(await askJson({ system: JOB_AD_SYSTEM, prompt: jobAdPrompt(ad), schema: JOB_AD_SCHEMA, model: IDEAS_MODEL(), effort: 'low', think: false, maxTokens: 700 }))
    } catch (err) { console.error('Job ad reading failed:', err); return res.status(502).json({ error: 'We couldn’t read that just now. Please try again in a minute.' }) }
    if (!found) return res.status(422).json({ error: 'That doesn’t look like a job ad. Paste the whole ad, including what they’re asking for.' })
    const vault = await openVault(m, { create: true })
    const wants = found.wants.map(w => w.want)
    // They looked at another ad because the last one wasn't right: Skaiy shouldn't still think they want it.
    if (b.instead === true) {
      const { data: old } = await supabase.from('newpage_memory').select('id, note').eq('member_id', m.id)
      for (const n of old || []) if (/^Wants a job like /.test(openText(vault, 'mem', n.note) || '')) await supabase.from('newpage_memory').delete().eq('id', n.id)
    }
    await supabase.from('newpage_memory').insert({ member_id: m.id, note: sealText(vault, 'mem', `Wants a job like ${adTitle(found)}. That ad asks most for: ${wants.join('; ')}.`) })
    for (const [role, text] of [['user', b.instead === true ? `That one isn’t a good match for me. Here’s another job ad: ${adTitle(found)}` : `I pasted a job ad: ${adTitle(found)}`], ['assistant', `Thanks. That employer wants three things most: ${wants.join('; ')}. Which of those is hardest to show from what you’ve done so far?`]]) await supabase.from('newpage_messages').insert({ member_id: m.id, coach: 'career', role, content: sealText(vault, 'msg', text) })
    return res.json({ ...found, title: adTitle(found), made: signJobAd(found) })
  }

  // "Keep what you've started": saves their email with the chat and sends a link back to it.
  if (b.action === 'save_email') {
    if (!rateLimit(req, res, { max: 6, windowMs: 60 * 60 * 1000, key: 'np-demo-email' })) return
    const p = readToken(b.token, 'session')
    const email = clip(b.email, 200).toLowerCase()
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email doesn’t look right.' })
    const { data: m } = p?.sub ? await supabase.from('newpage_members').select('*').eq('id', p.sub).maybeSingle() : { data: null }
    if (!m || m.source !== 'demo' || new Date(m.access_until).getTime() < Date.now()) return res.status(400).json({ error: 'This chat has ended, so there’s nothing left to save.' })
    let kept
    try { kept = await openKit(m, email) } catch { return res.status(500).json({ error: 'We couldn’t save that. Please try again.' }) }
    const B = brandOf(brandOfReq(req))
    const link = `${B.base()}/app?t=${encodeURIComponent(signChatLink(m.id))}`
    // Their card, in the email itself, so they have it whether or not they come back.
    const { data: held } = await supabase.from('newpage_tools').select('data').eq('member_id', m.id).eq('tool', 'card').maybeSingle()
    const saved = held ? openJson(await openVault(m), 'tool:card', held.data) : null
    const card = cleanCard(saved?.coach, saved), L = card && CARD_LABELS[card.coach]
    const cardHtml = card ? `<div style="background:#F4F1ED;border-radius:14px;padding:18px 20px;margin:0 0 18px"><p style="font-size:14px;font-weight:600;margin:0 0 8px">${L.title}</p><p style="font-size:14px;margin:0;color:#56607A">${L.a}</p><p style="font-size:18px;font-weight:700;line-height:1.35;margin:0 0 10px">${esc(card.a)}</p><p style="font-size:14px;margin:0;color:#56607A">${L.b}</p><p style="font-size:18px;font-weight:700;line-height:1.35;margin:0">${esc(card.b)}</p></div>` : ''
    const body = `${cardHtml}<p style="font-size:16px;line-height:1.6;margin:0 0 12px">Here’s your link back to your chat with Skaiy, and anything you’ve started in the tools. It opens on any device.</p>${button(link, 'Carry on with Skaiy')}<p style="font-size:14px;line-height:1.6;color:#56607A;margin:0">Your free chat stays open until ${dayName(kept.access_until, b.tz)}. To carry on after that, start the free trial from the same link: nothing to pay for 7 days, then $25 a month, cancel any time.</p><p style="font-size:14px;line-height:1.6;color:#56607A;margin:12px 0 0">Keep this email to yourself: anyone with the link can open the chat.</p>`
    try { await sendMail({ from: brandFrom(B), to: email, reply_to: process.env.ADMIN_EMAIL, subject: card ? `${L.title}, and your link back to Skaiy` : 'Your link back to Skaiy', html: layout({ preheader: 'Pick up your chat where you left off', body, brand: B.id }) }) } catch (err) { console.error('Chat link email failed:', err); return res.status(502).json({ error: 'We couldn’t send the email just now. Please try again in a minute.' }) }
    return res.json({ ok: true, until: kept.access_until, caps: demoCaps(kept) })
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
