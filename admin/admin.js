// AI Career Coach admin: sign in with the Purposefields admin login, then send the
// launch email in batches.
import { initInsights, currentSite } from './insights.js'
const $ = id => document.getElementById(id)
let token = null
try { token = sessionStorage.getItem('np_admin_token') } catch {}

async function api(method, body, url = '/api/newpage/launch') {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) { signOut(); throw new Error('Please sign in again.') }
  if (!res.ok) throw new Error(data.error || 'Something went wrong.')
  return data
}

function signOut() {
  token = null
  try { sessionStorage.removeItem('np_admin_token') } catch {}
  $('overview').hidden = true
  $('members').hidden = true
  $('health').hidden = true
  $('demo').hidden = true
  $('codes').hidden = true
  $('launch').hidden = true
  $('login').hidden = false
}

async function showLaunch() {
  $('login').hidden = true
  initInsights(api, () => loadMembers())
  $('launch').hidden = false
  $('members').hidden = false
  $('health').hidden = false
  $('demo').hidden = false
  loadDemo()
  $('codes').hidden = false
  loadMembers()
  loadCodes()
  // From the "New booking" email: open that member's session prep straight away.
  const want = location.hash.match(/member=([0-9a-f-]{36})/i)
  if (want) { openMember(want[1]); history.replaceState(null, '', location.pathname) }
  try { $('waiting').textContent = (await api('GET')).waiting } catch (e) { $('status').textContent = e.message }
}

$('login-form').addEventListener('submit', async e => {
  e.preventDefault()
  $('login-error').hidden = true
  const res = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: $('ad-email').value.trim(), password: $('ad-pass').value })
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.token) {
    $('login-error').textContent = data.error || 'Sign in failed.'
    $('login-error').hidden = false
    return
  }
  token = data.token
  try { sessionStorage.setItem('np_admin_token', token) } catch {}
  showLaunch()
})

$('test-btn').addEventListener('click', async () => {
  $('status').textContent = 'Sending a test…'
  try { await api('POST', { mode: 'test', checkoutUrl: $('checkout').value.trim() || null }); $('status').textContent = 'Test sent to your admin email.' }
  catch (e) { $('status').textContent = e.message }
})

$('send-btn').addEventListener('click', () => {
  $('confirm-n').textContent = $('waiting').textContent
  $('confirm').hidden = false
})
$('confirm-no').addEventListener('click', () => { $('confirm').hidden = true })

$('confirm-yes').addEventListener('click', async () => {
  $('confirm').hidden = true
  $('send-btn').disabled = true
  let total = 0, failed = 0
  try {
    for (;;) {
      const r = await api('POST', { mode: 'send', checkoutUrl: $('checkout').value.trim() || null })
      total += r.sent; failed += r.failed
      $('status').textContent = `Sent ${total}${failed ? `, ${failed} failed` : ''}. ${r.remaining} to go…`
      if (r.remaining === 0 || r.sent === 0) break
    }
    $('status').textContent = `Done. Sent ${total}${failed ? `, ${failed} failed (they’ll be included if you send again)` : ''}.`
  } catch (e) {
    $('status').textContent = `Stopped: ${e.message} Sent ${total} so far. Sending again continues where it stopped.`
  }
  $('send-btn').disabled = false
  try { $('waiting').textContent = (await api('GET')).waiting } catch {}
})


// ── Members ──
const MEMBERS = '/api/newpage/members'
const el = (tag, text, attrs = {}, ...kids) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids.flat().filter(Boolean)); return e }

const fmtD = d => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtSlot = s => { const [d, t] = s.split(' '); const [hh, mm] = (t || '00:00').split(':').map(Number); return `${new Date(d + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}, ${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}` }
const btn = (text, cls = 'btn btn-secondary') => el('button', text, { type: 'button', class: cls, style: 'min-height:44px;font-size:14px;padding:6px 12px' })

async function loadMembers() {
  const box = $('member-list')
  try {
    const { members, encryption } = await api('GET', null, MEMBERS)
    const warn = $('enc-warn'); if (warn) warn.hidden = encryption !== false
    box.replaceChildren()
    if (!members.length) { box.append(el('p', 'No members yet.', { class: 'muted small' })); return }
    const today = Date.now()
    const soon = members.filter(m => m.next_session).sort((a, b) => a.next_session.localeCompare(b.next_session))
    if (soon.length) {
      const up = el('div', null, { class: 'mp-soon' }, el('b', 'Coming up: sessions with members'))
      for (const m of soon) {
        const r = el('div', null, { class: 'mrow' })
        const go = btn('Session prep', 'btn btn-primary'); go.addEventListener('click', () => openMember(m.id))
        r.append(el('div', null, { class: 'mwho' }, el('b', m.name || m.email), el('span', `${fmtSlot(m.next_session)} (Sydney)`, { class: 'small muted' })), go)
        up.append(r)
      }
      box.append(up)
    }
    const site = currentSite()
    const shown = site === 'all' ? members : members.filter(m => (m.brand === 'dwl' ? 'dwl' : 'aicc') === site)
    if (site !== 'all') box.append(el('p', `Showing ${shown.length} of ${members.length} members: ${site === 'dwl' ? 'Do With Life' : 'AI Career Coach'} only. Change “Site” in the Overview to see everyone.`, { class: 'small muted' }))
    for (const m of shown) {
      const ended = m.access_until && new Date(m.access_until).getTime() < today
      const access = m.access_until ? (ended ? `ended ${fmtD(m.access_until)}` : `until ${fmtD(m.access_until)}`) : 'no end date'
      const row = el('div', null, { class: 'mrow' })
      const who = el('div', null, { class: 'mwho' })
      who.append(el('b', m.name || m.email), el('span', m.name ? m.email : '', { class: 'small muted' }))
      const chips = el('div', null, { class: 'mchips' })
      chips.append(el('span', m.brand === 'dwl' ? 'Do With Life' : 'AI Career Coach', { class: 'mchip site-chip ' + (m.brand === 'dwl' ? 'dwl' : 'aicc') }))
      for (const t of [m.pass ? 'premium pass' : m.source === 'tools' ? 'paying member' : '', m.next_session ? `next session ${fmtSlot(m.next_session)}` : '', m.quadrant || 'no plan yet', `access ${access}`, `session ${m.sessions_used}/${m.sessions_included ?? 1}`, m.status !== 'active' ? m.status.toUpperCase() : '', m.memory_state && m.memory_state !== 'active' ? `memory ${m.memory_state === 'trash' ? 'in the Trash' : 'deleted'}` : '', m.last_login_at ? '' : 'never signed in']) if (t) chips.append(el('span', t, { class: 'mchip' + (t === m.status.toUpperCase() ? ' warn' : '') }))
      const open = btn('Open', 'btn btn-primary')
      open.addEventListener('click', () => openMember(m.id))
      row.append(who, chips, open)
      box.append(row)
    }
  } catch (e) { box.replaceChildren(el('p', e.message, { class: 'error' })) }
}

// ── One member: the coach panel ──
let panel = null
function closePanel() { panel?.remove(); panel = null; document.body.style.overflow = '' }

async function openMember(id) {
  closePanel()
  const wrap = el('div', null, { class: 'mp-wrap' })
  wrap.append(el('div', null, { class: 'mp-back' }))
  wrap.firstChild.addEventListener('click', closePanel)
  const aside = el('div', null, { class: 'mp', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Member' })
  wrap.append(aside)
  document.body.append(wrap); panel = wrap; document.body.style.overflow = 'hidden'
  aside.append(el('p', 'Loading…', { class: 'muted' }))
  const onKey = e => { if (e.key === 'Escape') { closePanel(); document.removeEventListener('keydown', onKey) } }
  document.addEventListener('keydown', onKey)
  try { await renderMember(aside, id) } catch (e) { aside.replaceChildren(el('p', e.message, { class: 'error' })) }
}

async function renderMember(aside, id, msg = '') {
  const d = await api('GET', null, `${MEMBERS}?detail=${id}`)
  const m = d.member
  const head = el('div', null, { class: 'mp-head' })
  const title = el('div'); title.append(el('h3', m.name || m.email), el('p', `${m.email}${m.name ? '' : ''}`, { class: 'small muted' }))
  const close = el('button', '×', { type: 'button', class: 'mp-x', 'aria-label': 'Close' }); close.addEventListener('click', closePanel)
  head.append(title, close)

  // Where they are
  const c = d.checkins[0]
  const where = el('div', null, { class: 'card' })
  where.append(el('span', 'Where they are', { class: 'label' }),
    el('p', m.quadrant ? `Plan: ${m.quadrant}. ${d.position.complete ? 'Finished the four weeks.' : d.position.startsAt ? `Starts ${new Date(d.position.startsAt).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' })}.` : `Week ${d.position.week}, day ${d.position.day}.`} ${d.stepsDone} program steps ticked off.` : 'No plan yet: they haven’t done the check-in.'),
    el('p', c ? `Latest check-in: clarity ${c.clarity}/16, capacity ${c.capacity}/16 (${c.quadrant}) on ${fmtD(c.created_at)}.` : 'No check-ins yet.', { class: 'small' }),
    el('p', `Last signed in: ${m.last_login_at ? fmtD(m.last_login_at) : 'never'}. Access: ${m.access_until ? 'until ' + fmtD(m.access_until) : 'no end date'}. Sessions: ${m.sessions_included ?? 1} included. Bought Skaiy messages left: ${m.message_credits || 0}. Site: ${m.brand === 'dwl' ? 'Do With Life' : 'AI Career Coach'}.`, { class: 'small muted' }))
  if (d.goals.length) { const ul = el('ul', null, { class: 'small' }); for (const g of d.goals) ul.append(el('li', `${g.done ? '✓ ' : ''}${g.title}${g.target ? ' (by ' + g.target + ')' : ''}`)); where.append(el('span', 'Their goals', { class: 'label' }), ul) }

  where.append(el('p', d.programEmails ? `Program emails sent: ${d.emails.length ? d.emails.map(x => `${x.kind} (${fmtD(x.sent_at)})`).join(', ') : 'none yet'}.` : 'They have turned program emails off.', { class: 'small muted' }))

  // Before a session: when, what they want to focus on, and what you have to read
  const prep = el('div', null, { class: 'card' })
  const upcoming = (d.sessions || []).filter(s => s.upcoming), past = (d.sessions || []).filter(s => !s.upcoming)
  prep.append(el('span', 'Session prep', { class: 'label' }))
  if (!(d.sessions || []).length) prep.append(el('p', 'No sessions booked yet.', { class: 'small muted' }))
  for (const s of upcoming) prep.append(el('p', null, {}, el('b', `${fmtSlot(`${s.date} ${s.time}`)} (Sydney)`), s.focus ? el('span', ` · They’d like to focus on: “${s.focus}”`) : el('span', ' · No focus note.', { class: 'muted' })))
  if (past.length) prep.append(el('p', `Earlier sessions: ${past.map(s => fmtSlot(`${s.date} ${s.time}`) + (s.focus ? ` (“${s.focus.slice(0, 80)}”)` : '')).join('; ')}.`, { class: 'small muted' }))
  const latestShare = (d.privacy.shares || []).find(s => s.kind === 'context')
  const readList = [
    m.quadrant && `their plan and check-ins (below)`,
    d.compass && 'their Compass (below)',
    d.briefAt && `the session brief Skaiy wrote with them on ${fmtD(d.briefAt)} (“View session brief” under Account)`,
    latestShare && `the context they shared on ${fmtD(latestShare.at)}`,
    d.privacy.chats && 'their chats, which they let you read'
  ].filter(Boolean)
  prep.append(el('p', readList.length ? `To read first: ${readList.join('; ')}.` : 'They haven’t shared anything beyond their plan yet. You could ask them to share their context from Your context in the app, or to write a session brief with Skaiy (Tools).', { class: 'small' }))
  if (!['share', 'all'].includes(d.privacy.level)) prep.append(el('p', 'They haven’t let you see their context. Only their plan, check-ins, goals and Compass show here.', { class: 'small muted' }))

  // Their Compass (program work; members are told their coach sees it)
  const cp = d.compass
  const compass = cp && el('div', null, { class: 'card' })
  if (cp) {
    const line = (label, v) => v && (Array.isArray(v) ? v.length : String(v).trim()) && compass.append(el('p', null, { class: 'small' }, el('b', label + ': '), el('span', Array.isArray(v) ? v.join(', ') : v)))
    compass.append(el('span', `Their Compass${cp.done ? ' (finished)' : ` (step ${cp.step + 1})`}${cp.updatedAt ? ' · updated ' + fmtD(cp.updatedAt) : ''}`, { class: 'label' }))
    line('Values', cp.values); line('I am', cp.iAm); line('North star', cp.north)
    line('What they know', cp.strengths.know); line('What they can do', cp.strengths.do); line('What they care about', cp.strengths.love); line('Other strengths', cp.strengths.other)
    line('What the work has to fit', Object.entries(cp.needs).map(([k, v]) => `${k} ${v}`))
    line('Ideas', cp.ideas); line('First choice', cp.first); line('Second choice', cp.second)
    line('Now', cp.plan.now); line('Building', cp.plan.building); line('The move', cp.plan.move); line('Longer term', cp.plan.longer)
    line('Next actions', cp.actions)
  }

  // Skaiy's memory: only what the member has let Coach see
  const pv = d.privacy
  const LEVEL = { private: 'Nothing: they keep their chats private', share: 'Only what they choose to share', all: 'All their chats' }
  const mem = el('div', null, { class: 'card' })
  mem.append(el('span', 'Skaiy memory and privacy', { class: 'label' }),
    el('p', `They let you see: ${pv.level ? LEVEL[pv.level] : 'nothing yet (they haven’t chosen)'}.`),
    el('p', pv.encryption ? 'Stored encrypted.' : 'Private storage isn’t set up, so nothing can be shared with you yet.', { class: 'small muted' }))
  if (pv.memoryState === 'trash') mem.append(el('p', `Their memory is in the Trash${pv.deleteOn ? ` and is permanently deleted on ${fmtD(pv.deleteOn)}` : ''}. You can’t see it.`, { class: 'small' }))
  else if (pv.trashOn) mem.append(el('p', `Their membership ended. Their memory moves to the Trash on ${fmtD(pv.trashOn)}.`, { class: 'small' }))
  const msgs = (arr, who) => { const ul = el('div', null, { class: 'mp-chat' }); for (const x of arr) ul.append(el('p', `${x.role === 'user' ? who : 'Skaiy'}${x.focus ? ' (' + x.focus + ')' : ''}: ${x.content}`, { class: x.role === 'user' ? 'me' : '' })); return ul }
  for (const sh of pv.shares) {
    const det = el('details', null, { class: 'mp-share' }, el('summary', `${sh.kind === 'chat' ? 'A chat' : 'Their context'} · shared ${fmtD(sh.at)}${sh.content.note ? ' · “' + sh.content.note.slice(0, 60) + '”' : ''}`))
    if (sh.kind === 'chat') det.append(msgs(sh.content.messages || [], m.name || 'Them'))
    else {
      for (const [k, v] of Object.entries(sh.content.about || {})) det.append(el('p', `${k}: ${v}`, { class: 'small' }))
      if ((sh.content.notes || []).length) { det.append(el('b', 'Notes Skaiy keeps')); const ul = el('ul'); for (const n of sh.content.notes) ul.append(el('li', n)); det.append(ul) }
      if (sh.content.resume) det.append(el('details', null, {}, el('summary', 'Their resume'), el('pre', sh.content.resume, { class: 'mp-pre' })))
      for (const f of sh.content.uploads || []) det.append(el('details', null, {}, el('summary', `Document: ${f.name}`), el('pre', f.text, { class: 'mp-pre' })))
    }
    mem.append(det)
  }
  if (pv.chats) {
    const det = el('details', null, { class: 'mp-share' }, el('summary', `Their chats and what Skaiy has learned (${pv.chats.messages.length} messages)`))
    det.append(msgs(pv.chats.messages, m.name || 'Them'))
    if (pv.chats.notes.length) { det.append(el('b', 'Notes Skaiy keeps')); const ul = el('ul'); for (const n of pv.chats.notes) ul.append(el('li', n)); det.append(ul) }
    for (const [k, v] of Object.entries(pv.chats.about)) det.append(el('p', `${k}: ${v}`, { class: 'small' }))
    if (pv.chats.resume) det.append(el('details', null, {}, el('summary', 'Their resume'), el('pre', pv.chats.resume, { class: 'mp-pre' })))
    for (const f of pv.chats.uploads || []) det.append(el('details', null, {}, el('summary', `Document: ${f.name}`), el('pre', f.text, { class: 'mp-pre' })))
    mem.append(det)
  }
  if (!pv.shares.length && !pv.chats) mem.append(el('p', 'Nothing has been shared with you.', { class: 'small muted' }))
  mem.append(el('p', 'Each time you open something here, it’s noted in the member’s own privacy log.', { class: 'small muted' }))

  // Add a task for them
  const add = el('form', null, { class: 'card', novalidate: '' })
  const tIn = el('input', null, { type: 'text', maxlength: '200', id: 'mp-title', placeholder: 'e.g. Ring two recruiters and note what they say' })
  const dIn = el('input', null, { type: 'date', id: 'mp-due', 'aria-label': 'Due date' })
  const sIn = el('input', null, { type: 'time', id: 'mp-start', 'aria-label': 'Start time' })
  const mIn = el('select', null, { id: 'mp-mins', 'aria-label': 'Length' })
  for (const n of [15, 30, 45, 60, 90, 120]) { const o = el('option', `${n} min`, { value: String(n) }); if (n === 30) o.selected = true; mIn.append(o) }
  const noteIn = el('textarea', null, { id: 'mp-note', rows: '2', maxlength: '500', placeholder: 'A short note for them (optional, goes in the email)' })
  const notify = el('input', null, { type: 'checkbox', id: 'mp-notify', checked: '' })
  const status = el('p', msg, { role: 'status', class: 'small' })
  const go = el('button', 'Add to their list', { type: 'submit', class: 'btn btn-primary' })
  const row = (label, input) => { const f = el('div', null, { class: 'field' }); const l = el('label', label, { for: input.id }); f.append(l, input); return f }
  const when = el('div', null, { class: 'mp-when' }); when.append(row('Date', dIn), row('Time (optional)', sIn), row('Length', mIn))
  const chk = el('label', null, { class: 'check', for: 'mp-notify' }); chk.append(notify, el('span', 'Email them about it'))
  add.append(el('span', 'Add a task for them', { class: 'label' }), row('Task', tIn), when, noteIn, chk, go, status)
  add.addEventListener('submit', async e => {
    e.preventDefault(); status.textContent = ''
    go.disabled = true
    try {
      const r = await api('POST', { id, addTask: { title: tIn.value, due: dIn.value || null, start: sIn.value || null, mins: mIn.value, notify: notify.checked, note: noteIn.value } }, MEMBERS)
      await renderMember(aside, id, `Added${dIn.value ? ' and scheduled' : ''}.${notify.checked ? (r.emailed ? ' Email sent.' : ` The email didn’t send (${r.emailError || 'unknown reason'}), but the task is on their list.`) : ''}`)
      return
    } catch (err) { status.textContent = err.message; status.className = 'small error' }
    go.disabled = false
  })

  // Their tasks
  const tasks = el('div', null, { class: 'card' })
  tasks.append(el('span', `Their tasks (${d.tasks.filter(t => !t.done).length} open)`, { class: 'label' }))
  if (!d.tasks.length) tasks.append(el('p', 'None yet.', { class: 'small muted' }))
  for (const t of d.tasks) {
    const r = el('div', null, { class: 'mp-task' + (t.done ? ' done' : '') })
    const when = [t.due ? fmtD(t.due) : '', t.block_start ? t.block_start.slice(0, 5) + (t.block_mins ? ` (${t.block_mins} min)` : '') : ''].filter(Boolean).join(' · ')
    r.append(el('span', `${t.done ? '✓ ' : ''}${t.title}`), el('small', [when, t.source === 'vik' ? 'from you' : t.source === 'coach' ? 'from Skaiy' : t.source === 'compass' ? 'Compass' : ''].filter(Boolean).join(' · '), { class: 'muted' }))
    if (t.source === 'vik') {
      const x = el('button', '×', { type: 'button', class: 'mp-x', 'aria-label': `Remove ${t.title}` })
      x.addEventListener('click', async () => { try { await api('POST', { id, deleteTask: t.id }, MEMBERS); await renderMember(aside, id) } catch (err) { alert(err.message) } })
      r.append(x)
    }
    tasks.append(r)
  }

  // Private notes
  const notes = el('div', null, { class: 'card' })
  const nIn = el('textarea', m.coach_notes || '', { rows: '5', maxlength: '10000', id: 'mp-notes', 'aria-label': 'Your private notes' })
  const nSave = btn('Save notes'); const nStat = el('span', '', { class: 'small muted', role: 'status' })
  nSave.addEventListener('click', async () => { try { await api('POST', { id, coachNotes: nIn.value }, MEMBERS); nStat.textContent = 'Saved.' } catch (err) { nStat.textContent = err.message } })
  notes.append(el('span', 'Your private notes', { class: 'label' }), el('p', 'Only you can see these. They never show in the member’s app.', { class: 'small muted' }), nIn, el('div', null, { class: 'row' }))
  notes.lastChild.append(nSave, nStat)

  // Account actions
  const acct = el('div', null, { class: 'card' })
  const sel = el('select', null, { 'aria-label': 'Status', style: 'min-height:44px;border:1.5px solid #C9D3E3;border-radius:10px;padding:6px 8px;background:#fff;font-size:15px' })
  for (const v of ['active', 'paused', 'ended']) { const o = el('option', v, { value: v }); if (v === m.status) o.selected = true; sel.append(o) }
  sel.addEventListener('change', async () => { try { await api('POST', { id, status: sel.value }, MEMBERS) } catch (e) { alert(e.message) } loadMembers(); renderMember(aside, id) })
  const renew = btn('Renewal paid: +1 month')
  renew.addEventListener('click', async () => { if (!confirm(`Add one month and one more session for ${m.email}? Only do this once they have paid for the renewal.`)) return; try { await api('POST', { id, renew: true }, MEMBERS) } catch (e) { alert(e.message) } loadMembers(); renderMember(aside, id) })
  const date = btn('Set end date')
  date.addEventListener('click', async () => { const v = prompt('Access ends on (YYYY-MM-DD), or leave blank for no end date:', m.access_until ? m.access_until.slice(0, 10) : ''); if (v === null) return; try { await api('POST', { id, accessUntil: v.trim() || null }, MEMBERS) } catch (e) { alert(e.message) } loadMembers(); renderMember(aside, id) })
  const more = btn('+1 session')
  more.addEventListener('click', async () => { try { await api('POST', { id, sessionsIncluded: (m.sessions_included ?? 1) + 1 }, MEMBERS) } catch (e) { alert(e.message) } loadMembers(); renderMember(aside, id) })
  const credits = btn('Set Skaiy credits')
  credits.addEventListener('click', async () => { const v = prompt(`Bought Skaiy messages left for ${m.email} (used after the monthly allowance):`, String(m.message_credits || 0)); if (v === null) return; try { await api('POST', { id, messageCredits: Number(v.trim()) }, MEMBERS) } catch (e) { alert(e.message) } loadMembers(); renderMember(aside, id) })
  const brief = btn('View session brief')
  brief.addEventListener('click', async () => {
    try {
      const { member, brief: b } = await api('GET', null, `${MEMBERS}?brief=${id}`)
      const view = $('brief-view'); view.replaceChildren()
      view.append(el('span', `Session brief: ${member?.name || member?.email || ''}`, { class: 'label' }))
      if (!b) view.append(el('p', 'No brief yet.')); else {
        const cc = b.content
        view.append(el('h3', cc.title || b.title), el('p', `Written ${new Date(b.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}`, { class: 'small muted' }))
        for (const sct of cc.sections || []) {
          view.append(el('h4', sct.heading))
          for (const p of sct.paragraphs || []) view.append(el('p', p))
          if ((sct.bullets || []).length) { const ul = el('ul'); for (const x of sct.bullets) ul.append(el('li', x)); view.append(ul) }
        }
      }
      view.hidden = false; closePanel(); view.scrollIntoView({ block: 'start' })
    } catch (e) { alert(e.message) }
  })
  const erase = btn('Delete Skaiy memory now')
  erase.addEventListener('click', async () => { if (!confirm(`Permanently delete everything Skaiy holds for ${m.email}: chats, notes, resume, answers and shares? This can’t be undone. Use it for a deletion request.`)) return; try { await api('POST', { id, eraseMemory: true }, MEMBERS) } catch (e) { alert(e.message) } loadMembers(); renderMember(aside, id) })
  const arow = el('div', null, { class: 'row' }); arow.append(sel, renew, date, more, credits, brief, erase)
  acct.append(el('span', 'Account', { class: 'label' }), arow)

  aside.replaceChildren(head, prep, where, compass, mem, add, tasks, notes, acct)
}

// The pass explainer and site choice only matter for a premium pass; "No end date" isn't a pass.
const passUi = () => { const pass = $('g-source').value === 'pass'; $('g-pass-note').hidden = !pass; $('g-site-field').hidden = !pass; $('g-access').querySelector('[value="none"]').disabled = pass; if (pass && $('g-access').value === 'none') $('g-access').value = '1m' }
$('g-source').addEventListener('change', passUi); passUi()
$('grant-form').addEventListener('submit', async e => {
  e.preventDefault()
  $('g-error').hidden = true
  $('g-status').textContent = ''
  const email = $('g-email').value.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('g-error').textContent = 'Enter a valid email.'; $('g-error').hidden = false; return }
  // A clear "working" state while the welcome email goes, then a confirmation box you can't miss.
  const go = $('g-go'), was = go.textContent
  go.disabled = true; go.textContent = 'Giving access…'
  $('g-status').className = ''
  try {
    const r = await api('POST', { email, name: $('g-name').value.trim(), source: $('g-source').value, welcome: $('g-welcome').checked, access: $('g-access').value, brand: $('g-site').value }, MEMBERS)
    const until = r.accessUntil ? ` until ${new Date(r.accessUntil).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''
    const what = r.pass ? `Premium pass given to ${email}${until}.` : `${r.restored ? 'Access restored for' : 'Access given to'} ${email}${until}.`
    const mail = r.welcomeSent ? ' Welcome email sent.' : $('g-welcome').checked ? ' But the welcome email failed to send: check the email settings.' : ' No email sent.'
    const plan = r.quadrant ? ` Their plan: ${r.quadrant}.` : ' No quiz result yet, so they start with the check-in.'
    $('g-status').textContent = '✓ ' + what + mail + plan
    $('g-status').className = r.welcomeSent || !$('g-welcome').checked ? 'g-ok' : 'g-warn'
    $('g-status').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    $('g-email').value = ''; $('g-name').value = ''
    loadMembers()
  } catch (err) { $('g-error').textContent = err.message; $('g-error').hidden = false }
  go.disabled = false; go.textContent = was
})

// ── Scholarship codes ──
const CODES = '/api/newpage/codes'
async function loadCodes(more) {
  const box = $('code-list')
  try {
    const { codes } = await api(more ? 'POST' : 'GET', more ? { action: 'more' } : null, CODES)
    box.replaceChildren()
    const free = codes.filter(c => !c.used_at).length
    box.append(el('p', `${free} unused · ${codes.length - free} used`, { class: 'small muted' }))
    for (const c of codes) {
      const row = el('div', null, { class: 'mem' })
      const info = el('span', `${c.code} · ${c.used_at ? 'used by ' + c.used_by_email + ' on ' + new Date(c.used_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : 'unused'}`)
      if (c.used_at) info.style.color = '#56607A'
      row.append(info)
      if (!c.used_at) {
        const copy = el('button', 'Copy link', { type: 'button', class: 'btn btn-secondary', style: 'min-height:44px;font-size:14px;padding:6px 12px' })
        copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(`${location.origin}/join?code=${c.code}`); copy.textContent = 'Copied' } catch { copy.textContent = 'Couldn’t copy' } setTimeout(() => { copy.textContent = 'Copy link' }, 1500) })
        row.append(copy)
      }
      box.append(row)
    }
  } catch (e) { box.replaceChildren(el('p', e.message, { class: 'error' })) }
}
$('more-codes').addEventListener('click', () => loadCodes(true))

if (token) showLaunch()


// ── System check ──
$('health-btn').addEventListener('click', async () => {
  const out = $('health-out'), b = $('health-btn')
  b.disabled = true; out.replaceChildren(el('p', 'Checking… this can take up to 20 seconds.', { class: 'small muted' }))
  try {
    const r = await api('POST', {}, '/api/newpage/health')
    out.replaceChildren(el('p', r.ok ? 'Everything is working.' : 'Some things need attention:', { class: r.ok ? 'small' : 'error' }))
    for (const c of r.results) {
      const row = el('div', null, { class: 'hc' + (c.ok ? '' : ' bad') })
      const t = el('div'); t.append(el('b', c.name), el('span', c.detail, { class: 'd' }))
      row.append(el('span', c.ok ? '✓' : '!', { class: 'dot', 'aria-label': c.ok ? 'Working' : 'Needs attention' }), t)
      out.append(row)
    }
  } catch (e) { out.replaceChildren(el('p', e.message, { class: 'error' })) }
  b.disabled = false
})


// ── Demo and feedback ──
// The free chats, each opened with a tap. Everything is written as text, never as page code.
function showChats(chats) {
  const box = $('chat-list'); box.replaceChildren()
  const replied = chats.filter(c => c.messages > 0)
  box.append(el('p', chats.length ? `${chats.length} started, ${replied.length} typed something, ${chats.filter(c => c.email).length} left an email.` : 'No free chats yet.', { class: 'small' }))
  for (const c of chats) {
    const wrap = document.createElement('details')
    wrap.append(el('summary', `${new Date(c.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${c.need || 'General demo'} · ${c.messages} message${c.messages === 1 ? '' : 's'}${c.email ? ' · ' + c.email : ''}${c.ad ? ' · ad: ' + c.ad : ''}`))
    wrap.addEventListener('toggle', async () => {
      if (!wrap.open || wrap.dataset.loaded) return
      wrap.dataset.loaded = '1'
      const out = el('div', 'Loading…', { class: 'small' }); wrap.append(out)
      try {
        const d = await api('GET', null, `/api/newpage/demo?chat=${encodeURIComponent(c.id)}`)
        out.replaceChildren(...d.messages.map(m => { const p = el('p', ''); p.style.whiteSpace = 'pre-wrap'; const who = document.createElement('b'); who.textContent = m.role === 'user' ? 'Them: ' : 'Skaiy: '; p.append(who, m.text); return p }))
        if (d.notes.length) out.append(el('p', `Skaiy noted: ${d.notes.join(' | ')}`, { class: 'muted' }))
      } catch (e) { delete wrap.dataset.loaded; out.replaceChildren(el('p', e.message, { class: 'error' })) }
    })
    box.append(wrap)
  }
}
async function loadDemo() {
  try {
    const d = await api('GET', null, '/api/newpage/demo')
    $('demo-stats').textContent = `Last 30 days: ${d.stats.visitors30d} demo visitors, ${d.stats.messages30d} Skaiy messages, ${d.stats.docs30d} documents. ${d.stats.feedbackTotal} pieces of feedback in total. Limits per visitor: ${d.caps.messages} messages, ${d.caps.docs} documents; across everyone per day: ${d.dailyCap.messages} messages, ${d.dailyCap.docs} documents.`
    const cb = $('demo-codes'); cb.replaceChildren()
    const active = d.codes.filter(c => c.active)
    cb.append(el('p', active.length ? `Invitation-only. Codes: ${active.map(c => `${c.code} (${c.uses}${c.max_uses ? ' of ' + c.max_uses : ''} used)`).join(', ')}. Share as /demo?code=THECODE.` : 'Open to anyone with the link.', { class: 'small' }))
    for (const c of active) { const b = btn(`Stop ${c.code}`); b.addEventListener('click', async () => { await api('POST', { action: 'code_off', code: c.code }, '/api/newpage/demo'); loadDemo() }); cb.append(b) }
    $('tester-about').textContent = `People on this list can use the test demo at ${location.origin}/demo/test: ${d.testCaps.messages} messages with Skaiy for ${d.testDays} days. They enter their email there and we email them a link. Their ${d.testDays} days start when they first open it. Adding someone again gives them a new one once theirs has ended.`
    const tl = $('tester-list'); tl.replaceChildren()
    if (!d.testers.length) tl.append(el('p', 'No testers yet.', { class: 'small muted' }))
    for (const t of d.testers) {
      const row = el('div', null, { class: 'mem' })
      const rm = btn('Remove'); rm.addEventListener('click', async () => { if (!confirm(`Take ${t.email} off the tester list? They won’t be able to get a new link.`)) return; try { await api('POST', { action: 'tester_remove', email: t.email }, '/api/newpage/demo') } catch (e) { alert(e.message) } loadDemo() })
      row.append(el('span', `${t.email} · ${t.started ? t.label || 'started' : 'not started yet'}`), rm)
      tl.append(row)
    }
    showChats(d.chats || [])
    const fb = $('demo-feedback'); fb.replaceChildren()
    if (!d.feedback.length) fb.append(el('p', 'None yet.', { class: 'small muted' }))
    for (const f of d.feedback) {
      const row = el('div', null, { class: 'mp-task' })
      row.append(el('span', `${f.rating ? '★'.repeat(f.rating) + ' ' : ''}${f.comment}`), el('small', [fmtD(f.created_at), f.screen ? 'on ' + f.screen : '', f.email || '', f.code ? 'code ' + f.code : ''].filter(Boolean).join(' · '), { class: 'muted' }))
      fb.append(row)
    }
  } catch (e) { $('demo-feedback').replaceChildren(el('p', e.message, { class: 'error' })) }
}
$('t-add').addEventListener('click', async () => {
  try { await api('POST', { action: 'tester_add', email: $('t-email').value.trim() }, '/api/newpage/demo'); $('t-email').value = ''; loadDemo() } catch (e) { alert(e.message) }
})
$('dc-add').addEventListener('click', async () => {
  try { await api('POST', { action: 'code', code: $('dc-code').value, maxUses: $('dc-max').value || null }, '/api/newpage/demo'); $('dc-code').value = ''; $('dc-max').value = ''; loadDemo() } catch (e) { alert(e.message) }
})

// The Overview's "Open" buttons open that member's coach panel.
window.addEventListener('admin:open-member', e => { $('members').scrollIntoView({ behavior: 'smooth' }); openMember(e.detail) })

// Overview: a key for the scheduled Claude task that sends the daily Ads and Usage summary.
$('report-key-btn').addEventListener('click', async () => {
  const out = $('report-key-out')
  out.textContent = 'Creating…'
  try {
    const { key } = await api('POST', null, '/api/newpage/report')
    const input = document.createElement('input')
    Object.assign(input, { type: 'text', readOnly: true, value: key })
    input.setAttribute('aria-label', 'Report key')
    input.style.cssText = 'width:100%;margin-top:10px;font-family:monospace;font-size:13px'
    const copy = document.createElement('button')
    Object.assign(copy, { type: 'button', className: 'btn', textContent: 'Copy' })
    copy.style.marginTop = '8px'
    copy.addEventListener('click', async () => { input.select(); try { await navigator.clipboard.writeText(key); copy.textContent = 'Copied' } catch { document.execCommand('copy') } })
    out.replaceChildren(input, copy)
  } catch (e) { out.textContent = e.message }
})
