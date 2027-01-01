// Admin Overview: the numbers for Do With Life and AI Career Coach, from /api/newpage/insights.
// Charts are plain SVG/HTML (bars, one column chart) with tooltips and a table view.
const SITE = { all: 'Both sites', dwl: 'Do With Life', aicc: 'AI Career Coach' }
const COLOR = { dwl: '#E8590C', aicc: '#2F5DA8', one: '#15203B' }
const GA = 'https://analytics.google.com/analytics/web/#/a198098344p382810636/reports/intelligenthome'
const state = { brand: 'all', days: 30 }
try { Object.assign(state, JSON.parse(sessionStorage.getItem('np_admin_view') || '{}')) } catch {}

const el = (tag, text, attrs = {}, ...kids) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids.flat().filter(Boolean)); return e }
const money = c => '$' + (c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })
const num = n => (n == null ? '—' : n.toLocaleString('en-AU'))
const fmtDay = d => new Date(d + 'T00:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
const fmtWhen = iso => new Date(iso).toLocaleString('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
// Dates inside attention lines arrive as ISO strings; show them in Sydney time.
const humanise = t => t.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, m => fmtWhen(m))

export const currentSite = () => state.brand

let api, onSite
export function initInsights(apiFn, onSiteChange) {
  api = apiFn; onSite = onSiteChange
  const box = document.getElementById('overview')
  box.hidden = false
  const controls = document.getElementById('ov-controls')
  controls.replaceChildren(
    segmented('Site', 'brand', [['all', 'Both'], ['dwl', 'Do With Life'], ['aicc', 'AI Career Coach']]),
    segmented('Period', 'days', [[7, '7 days'], [30, '30 days'], [90, '90 days']])
  )
  load()
}

function segmented(label, key, options) {
  const g = el('div', null, { class: 'seg', role: 'group', 'aria-label': label })
  g.append(el('span', label, { class: 'seg-l' }))
  for (const [v, t] of options) {
    const b = el('button', t, { type: 'button', 'aria-pressed': String(state[key] === v) })
    b.addEventListener('click', () => {
      state[key] = v
      try { sessionStorage.setItem('np_admin_view', JSON.stringify(state)) } catch {}
      for (const x of g.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b))
      if (key === 'brand' && onSite) onSite(v)
      load()
    })
    g.append(b)
  }
  return g
}

async function load() {
  const out = document.getElementById('ov-body')
  out.setAttribute('aria-busy', 'true')
  out.replaceChildren(el('p', 'Loading the numbers…', { class: 'small muted' }))
  try {
    const d = await api('GET', null, `/api/newpage/insights?brand=${state.brand}&days=${state.days}`)
    out.replaceChildren(...render(d))
  } catch (e) { out.replaceChildren(el('p', e.message, { class: 'error' })) }
  out.removeAttribute('aria-busy')
}

function render(d) {
  const parts = []
  const h = d.headline, n = d.now
  const site = SITE[d.brand]
  for (const w of d.warnings || []) parts.push(el('p', w, { class: 'g-warn small' }))

  // Right now (not tied to the period)
  parts.push(el('h3', `Right now · ${site}`, { class: 'ov-h' }))
  parts.push(tiles([
    { label: 'Paying members', value: num(n.payingMembers), sub: `${money(n.mrrCents)} a month` },
    { label: 'On a free trial', value: num(n.onTrial), sub: n.onTrial ? `${money(n.trialMrrCents)} a month if they all stay` : 'none right now' },
    { label: 'Members with access', value: num(n.activeMembers), sub: `${num(n.signedInThisWeek)} signed in this week` },
    { label: 'Talked to Skaiy this week', value: num(n.talkedToSkaiyThisWeek), sub: n.neverSignedIn ? `${num(n.neverSignedIn)} never signed in` : 'everyone has signed in' }
  ]))

  // The period, compared with the one before
  parts.push(el('h3', `Last ${d.days} days · ${site}`, { class: 'ov-h' }), el('p', `Compared with the ${d.days} days before.`, { class: 'small muted ov-sub' }))
  const t = []
  if (h.quizResults) t.push({ label: 'Quiz results', ...delta(h.quizResults), hint: 'People who finished the Do With Life quiz' })
  t.push({ label: 'New leads', ...delta(h.leads), hint: 'Emails left after the quiz' })
  t.push({ label: 'New members', ...delta(h.newMembers), sub2: Object.entries(d.joinedBy).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ') })
  t.push({ label: 'Memberships started', ...delta(h.trialsStarted), hint: 'New Stripe memberships, trial or paid' })
  t.push({ label: 'Money taken', ...delta(h.revenueCents, money), sub2: Object.entries(d.revenueByKind).map(([k, v]) => `${k} ${money(v)}`).join(', ') })
  t.push({ label: 'Coach sessions booked', ...delta(h.sessionsBooked) })
  t.push({ label: 'Messages to Skaiy', ...delta(h.skaiyMessages), sub2: d.engagement.talkers ? `${d.engagement.talkers} people, about ${d.engagement.messagesPerTalker} each` : '' })
  parts.push(tiles(t))

  // Needs attention
  const att = el('section', null, { class: 'card ov-att' }, el('span', 'Needs your attention', { class: 'label' }))
  if (!d.attention.length) att.append(el('p', 'Nothing right now.', { class: 'small muted' }))
  for (const a of d.attention) {
    const row = el('div', null, { class: 'att ' + a.level })
    row.append(el('span', a.level === 'serious' ? '!' : a.level === 'warning' ? '◷' : 'i', { class: 'att-i', 'aria-hidden': 'true' }),
      el('span', (a.level === 'serious' ? 'Urgent: ' : '') + humanise(a.text), { class: 'att-t' }),
      d.brand === 'all' ? chip(a.brand) : null)
    if (a.memberId) {
      const b = el('button', 'Open', { type: 'button', class: 'btn btn-secondary att-b' })
      b.addEventListener('click', () => window.dispatchEvent(new CustomEvent('admin:open-member', { detail: a.memberId })))
      row.append(b)
    }
    att.append(row)
  }
  parts.push(att)

  // Funnels
  const fun = el('div', null, { class: 'ov-grid' })
  if (d.quiz) fun.append(funnelCard('Do With Life quiz', d.quiz.steps, COLOR.dwl, 'Each step counts people (browser sessions) in the period. Members can join later than they took the quiz.'))
  if (d.aicc) fun.append(funnelCard('AI Career Coach', d.aicc.steps, COLOR.aicc, null, el('p', null, { class: 'small muted' }, 'Visits to aicareercoach.net are counted in ', el('a', 'Google Analytics', { href: GA, target: '_blank', rel: 'noopener' }), ' (split by “brand”).')))
  if (d.whole) fun.append(funnelCard('The $1 Compass', d.whole.steps, COLOR.dwl, 'Offered after the email and after step 5. Someone who sees it in both places counts twice.'))
  if (d.compass) fun.append(funnelCard('The Compass, free half', d.compass.steps, COLOR.aicc, 'People with a free kit or a free chat. On Do With Life, what comes next is the $1 Compass.'))
  parts.push(fun)
  if (d.quiz && d.quiz.questions.length) parts.push(questionCard(d.quiz.questions, d.quiz.steps[1].n))

  // Daily trend + sources
  parts.push(dailyCard(d))
  parts.push(sourcesCard(d.sources))
  if (Object.keys(d.quadrants).length) parts.push(barList('Quiz results by stage', Object.entries(d.quadrants).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: QUAD[k] || k, n: v })), COLOR.one, 'From new leads in the period.'))
  parts.push(el('p', `Money taken is what the site recorded: memberships, top-ups, coaching hours and booked sessions. Stripe is the final word. Paying members and monthly revenue come straight from Stripe.`, { class: 'small muted' }))
  return parts
}
const QUAD = { recharge: 'Recharge', explore: 'Explore', unstick: 'Unstick', launch: 'Launch' }

function delta(m, fmt = num) {
  const value = fmt(m.n)
  if (m.prev === 0 && m.n === 0) return { value, sub: 'none before either' }
  if (m.change == null) return { value, sub: `up from 0`, dir: 'up' }
  const dir = m.change > 0 ? 'up' : m.change < 0 ? 'down' : 'flat'
  return { value, sub: `${dir === 'flat' ? 'same as' : (dir === 'up' ? '▲ ' : '▼ ') + Math.abs(m.change) + '% vs'} ${fmt(m.prev)} before`, dir }
}

function tiles(list) {
  const g = el('div', null, { class: 'tiles' })
  for (const t of list) {
    const c = el('div', null, { class: 'tile' })
    c.append(el('span', t.label, { class: 'tile-l' }), el('b', t.value, { class: 'tile-v' }))
    if (t.sub) c.append(el('span', t.sub, { class: 'tile-s' + (t.dir ? ' ' + t.dir : '') }))
    if (t.sub2) c.append(el('span', t.sub2, { class: 'tile-s2' }))
    if (t.hint) c.title = t.hint
    g.append(c)
  }
  return g
}

const chip = b => (b ? el('span', b === 'dwl' ? 'DWL' : 'AICC', { class: 'site-chip ' + b }) : null)

function funnelCard(title, steps, color, note, extra) {
  const c = el('section', null, { class: 'card' }, el('span', title, { class: 'label' }))
  const max = Math.max(1, ...steps.map(s => s.n))
  for (const [i, s] of steps.entries()) {
    const row = el('div', null, { class: 'fn-row', tabindex: '0' })
    const bar = el('div', null, { class: 'fn-bar' }); const fill = el('span', null, { style: `width:${Math.max(s.n ? 2 : 0, (s.n / max) * 100)}%;background:${color}` }); bar.append(fill)
    const conv = i && s.ofPrev != null ? `${s.ofPrev}% of the step before` : i ? '' : ''
    row.append(el('span', s.label, { class: 'fn-l' }), bar, el('b', num(s.n), { class: 'fn-n' }), el('span', conv, { class: 'fn-c' }))
    row.title = `${s.label}: ${num(s.n)}${conv ? ' (' + conv + ')' : ''}`
    c.append(row)
  }
  if (note) c.append(el('p', note, { class: 'small muted' }))
  if (extra) c.append(extra)
  return c
}

function questionCard(qs, started) {
  return barList('Where people stop in the quiz', qs.map(q => ({ label: `Question ${q.index}`, n: q.sessions, of: started })), COLOR.dwl, 'People who answered each question. A big drop between two questions is worth a look.')
}

function barList(title, rows, color, note) {
  const c = el('section', null, { class: 'card' }, el('span', title, { class: 'label' }))
  const max = Math.max(1, ...rows.map(r => r.of || r.n))
  for (const r of rows) {
    const row = el('div', null, { class: 'fn-row', tabindex: '0', title: `${r.label}: ${num(r.n)}${r.of ? ` of ${num(r.of)} who started` : ''}` })
    const bar = el('div', null, { class: 'fn-bar' }); bar.append(el('span', null, { style: `width:${Math.max(r.n ? 2 : 0, (r.n / max) * 100)}%;background:${color}` }))
    row.append(el('span', r.label, { class: 'fn-l' }), bar, el('b', num(r.n), { class: 'fn-n' }), el('span', r.of ? `${Math.round((r.n / r.of) * 100)}%` : '', { class: 'fn-c' }))
    c.append(row)
  }
  if (note) c.append(el('p', note, { class: 'small muted' }))
  return c
}

// Column chart of one daily measure, with a tooltip per day and a table view.
function dailyCard(d) {
  const c = el('section', null, { class: 'card' })
  const opts = []
  if (d.quiz) opts.push(['quizVisits', 'Quiz visits'])
  opts.push(['leads', 'New leads'], ['members', 'New members'])
  let pick = opts[0][0]
  const head = el('div', null, { class: 'row', style: 'justify-content:space-between' }, el('span', 'Day by day', { class: 'label' }))
  const sel = el('select', null, { 'aria-label': 'What to show', class: 'ov-sel' })
  for (const [v, t] of opts) sel.append(el('option', t, { value: v }))
  head.append(sel)
  const plot = el('div', null, { class: 'dchart' })
  const legend = el('div', null, { class: 'small muted dlegend' })
  const details = el('details', null, { class: 'mp-share' }, el('summary', 'Show as a table'))
  c.append(head, legend, plot, details)
  const draw = () => {
    const both = pick === 'members' && d.brand === 'all'
    const series = pick === 'members'
      ? (d.brand === 'dwl' ? [['dwlMembers', 'Do With Life', COLOR.dwl]] : d.brand === 'aicc' ? [['aiccMembers', 'AI Career Coach', COLOR.aicc]] : [['dwlMembers', 'Do With Life', COLOR.dwl], ['aiccMembers', 'AI Career Coach', COLOR.aicc]])
      : [[pick, opts.find(o => o[0] === pick)[1], pick === 'quizVisits' ? COLOR.dwl : COLOR.one]]
    legend.replaceChildren(...(both ? series.map(([, name, col]) => el('span', null, { class: 'lg' }, el('i', null, { style: `background:${col}` }), name)) : []))
    const totals = d.daily.map(x => series.reduce((t, [k]) => t + x[k], 0))
    const max = Math.max(1, ...totals)
    const W = 720, H = 160, pad = 26, bw = Math.min(24, (W - pad) / d.daily.length - 2)
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', `0 0 ${W} ${H + 22}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `${series.map(s => s[1]).join(' and ')} per day`)
    const ns = (t, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e }
    svg.append(ns('line', { x1: pad, x2: W, y1: H, y2: H, stroke: '#DCE3EE', 'stroke-width': 1 }))
    svg.append(ns('text', { x: pad - 6, y: 10, 'text-anchor': 'end', 'font-size': 11, fill: '#56607A' }), ns('text', { x: pad - 6, y: H, 'text-anchor': 'end', 'font-size': 11, fill: '#56607A' }))
    svg.children[1].textContent = String(max); svg.children[2].textContent = '0'
    svg.append(ns('line', { x1: pad, x2: W, y1: 6, y2: 6, stroke: '#EDF1F7', 'stroke-width': 1 }))
    const slot = (W - pad) / d.daily.length
    d.daily.forEach((x, i) => {
      const cx = pad + i * slot + (slot - bw) / 2
      let y = H
      for (const [k, name, col] of series) {
        const h = (x[k] / max) * (H - 6)
        if (h > 0) { y -= h; svg.append(ns('rect', { x: cx, y, width: bw, height: Math.max(0, h - (series.length > 1 ? 2 : 0)), rx: 2, fill: col })) }
      }
      const hit = ns('rect', { x: pad + i * slot, y: 0, width: slot, height: H, fill: 'transparent', tabindex: '0' })
      const tip = ns('title', {}); tip.textContent = `${fmtDay(x.day)}: ${series.map(([k, name]) => `${series.length > 1 ? name + ' ' : ''}${x[k]}`).join(', ')}`
      hit.append(tip); svg.append(hit)
      const every = Math.ceil(d.daily.length / 8)
      if (i % every === 0 || (i === d.daily.length - 1 && i % every >= every / 2)) { const tx = ns('text', { x: pad + i * slot + slot / 2, y: H + 16, 'text-anchor': 'middle', 'font-size': 11, fill: '#56607A' }); tx.textContent = fmtDay(x.day); svg.append(tx) }
    })
    plot.replaceChildren(svg)
    const tbl = el('table', null, { class: 'ov-table' })
    tbl.append(el('tr', null, {}, el('th', 'Day'), ...series.map(s => el('th', s[1]))))
    for (const x of [...d.daily].reverse()) tbl.append(el('tr', null, {}, el('td', fmtDay(x.day)), ...series.map(([k]) => el('td', String(x[k])))))
    details.replaceChildren(el('summary', 'Show as a table'), el('div', null, { class: 'ov-scroll' }, tbl))
  }
  sel.addEventListener('change', () => { pick = sel.value; draw() })
  draw()
  return c
}

function sourcesCard(rows) {
  const c = el('section', null, { class: 'card' }, el('span', 'Where people come from', { class: 'label' }))
  if (!rows.length) { c.append(el('p', 'No visits or leads in this period.', { class: 'small muted' })); return c }
  const t = el('table', null, { class: 'ov-table' })
  t.append(el('tr', null, {}, el('th', 'Source'), el('th', 'Quiz visits'), el('th', 'Results'), el('th', 'Leads'), el('th', 'Visit → lead')))
  for (const r of rows) t.append(el('tr', null, {}, el('td', r.label), el('td', num(r.visits)), el('td', num(r.results)), el('td', num(r.leads)), el('td', r.visits ? `${Math.round((r.leads / r.visits) * 100)}%` : '—')))
  c.append(el('div', null, { class: 'ov-scroll' }, t), el('p', 'Ads show as “Meta ads · campaign name” when the ad link carries utm tags. Visits from Facebook without tags are posts or shares, not ads.', { class: 'small muted' }))
  return c
}
