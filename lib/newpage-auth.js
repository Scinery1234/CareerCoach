// Sign-in for the AI Career Coach member app: an emailed link (valid 15 minutes)
// that swaps for a 30-day session token.
//
// Member tokens are signed with a secret derived from JWT_SECRET, never
// JWT_SECRET itself. The admin check (lib/auth.js requireAdmin) accepts any
// token signed with JWT_SECRET, so a member token signed with it would open
// the admin area.
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { supabase } from './supabase.js'
import { restoreMemoryAccess } from './newpage-memory-store.js'

const secret = () => crypto.createHmac('sha256', process.env.JWT_SECRET || '').update('newpage-member-v1').digest('hex')

export function signMagic(email, ttl = '15m') {
  return jwt.sign({ typ: 'magic', email }, secret(), { expiresIn: ttl })
}

// A link to the memory page for someone whose membership has ended (they can't sign in).
export function signMemory(memberId, ttl = '60d') {
  return jwt.sign({ typ: 'memory', sub: memberId }, secret(), { expiresIn: ttl })
}

// One-click "stop these emails" link in program emails.
export function signOptOut(memberId) {
  return jwt.sign({ typ: 'optout', sub: memberId }, secret(), { expiresIn: '400d' })
}

// The browser helper (extension): a short-lived access token, minted from a pairing
// token by api/newpage/extension.js. Never accepted where a session is required.
export function signExt(memberId) {
  return jwt.sign({ typ: 'ext', sub: memberId }, secret(), { expiresIn: '15m' })
}

// The test demo's emailed link: proves the tester owns the email on the tester list.
export function signTestDemo(email, ttl = '60m') {
  return jwt.sign({ typ: 'testdemo', email }, secret(), { expiresIn: ttl })
}

// The link emailed to someone who saved their free chat: opens that chat on any device.
export function signChatLink(memberId, ttl = '90d') {
  return jwt.sign({ typ: 'chatlink', sub: memberId }, secret(), { expiresIn: ttl })
}

// What we worked out from a pasted job ad, signed, so the emailed copy can only ever hold what our
// own reader wrote and never text someone else chose.
export function signJobAd(ad) {
  return jwt.sign({ typ: 'jobad', ad }, secret(), { expiresIn: '2d' })
}

// "Check the system" in the admin area: lets the server ask its own Word file builders for a test
// document. It belongs to no member and opens nothing else.
export function signCheck() {
  return jwt.sign({ typ: 'check' }, secret(), { expiresIn: '5m' })
}

// `link`: opened from the emailed link to a free chat. It ends when that chat becomes a paid account
// (see requireMember), because whoever holds that email link isn't necessarily the person who paid.
export function signSession(memberId, { link = false } = {}) {
  return jwt.sign({ typ: 'session', sub: memberId, ...(link ? { link: true } : {}) }, secret(), { expiresIn: '30d' })
}

export function readToken(token, typ) {
  try {
    const p = jwt.verify(token, secret())
    return p.typ === typ ? p : null
  } catch {
    return null
  }
}

// Loads the signed-in member, or sends the right error and returns null.
// `lapsed`: also lets in someone whose membership has run out, for the one thing they still need: fixing their card.
// `buying`: the same for a free visitor whose time is up but whose chat is still held, so they can pay to open it again.
export async function requireMember(req, res, { lapsed = false, buying = false } = {}) {
  const auth = req.headers.authorization
  const payload = auth?.startsWith('Bearer ') ? readToken(auth.slice(7), 'session') : null
  if (!payload) { res.status(401).json({ error: 'Please sign in again.', code: 'signed_out' }); return null }
  const { data: member } = await supabase.from('newpage_members').select('*').eq('id', payload.sub).maybeSingle()
  if (!member || (payload.link && member.source !== 'demo')) { res.status(401).json({ error: 'Please sign in again.', code: 'signed_out' }); return null }
  if (member.status !== 'active') {
    res.status(403).json({ error: member.status === 'paused' ? 'Your access is paused. Reply to any email from us to sort it out.' : 'Your AI Career Coach membership has ended.', code: member.status })
    return null
  }
  if (member.access_until && new Date(member.access_until).getTime() < Date.now()) {
    if (buying && member.source === 'demo' && new Date(member.demo_keep_until || 0).getTime() > Date.now()) return member
    if (member.source === 'demo') { res.status(403).json({ error: member.demo_keep_until ? 'Your free time with Skaiy is up. Start the free trial and carry on right where you left off.' : 'This demo has finished. You can start a fresh one, or join AI Career Coach.', code: 'demo_over', kept: !!member.demo_keep_until }); return null }
    if (lapsed && member.stripe_customer_id) return member
    res.status(403).json({ error: member.source === 'tools' ? 'Your access has ended. If a payment didn’t go through, change your card. Or join again, and everything you made is still here.' : 'Your AI Career Coach access has ended. Reply to any email from us to renew.', code: 'expired', join: member.source === 'tools', card: member.source === 'tools' && !!member.stripe_customer_id })
    return null
  }
  // Back after a gap (renewed, rejoined, or restored by your coach): Skaiy's memory comes back with them.
  if (member.access_ended_at || (member.memory_state && member.memory_state !== 'active')) {
    const { restored } = await restoreMemoryAccess(member)
    member.memoryRestored = restored
  }
  return member
}
