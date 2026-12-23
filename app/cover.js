// Cover letter writer, in three steps. Step 1: your resume and the job ad. The ad is
// read on its own for the competencies the employer will assess; then your resume
// is checked against that list for gaps. Step 2: one pointed question per
// competency, built from those gaps, answered with real examples. Step 3: about
// you. The letter is written from that evidence only, in Australian format.
import { h, copyText } from './ui.js'
import { templatePicker, pagePreview, saveB64, DOCX_TYPE, safeName, fileToB64, resumeFileProblem } from './docfiles.js'
import { appliedCard } from './apply.js'
import { mustPay, isPaying, passSpent, passRefused, takeDraft, saveDraft, paidNote, payCard } from './pass.js'

const L = {
  step: 1, job: '', role: '', company: '', themes: [], reqs: [], ev: {}, openKw: 0, addKw: '',
  name: '', currentTitle: '', years: '', why: '', unique: '', phone: '', location: '', linkedin: '', template: 'modern',
  resume: '', resumeFile: '', savedResume: null, resumeId: '', handed: false, applied: {}, profileText: '', pasteOpen: false, uploading: false, quick: false,
  busy: false, analysing: '', err: '', cur: null, files: {}, docs: null, loading: false, draft: null, saving: false, note: '', review: null, reviewing: false, base: null, revising: false, replies: {}, revNote: ''
}

export const coverText = c => [c.greeting, '', ...c.paragraphs.flatMap(p => [p, '']), c.closing, '', c.signoff].join('\n').trim()

const contactOf = r => (r.content.resume?.candidate ? { name: r.content.resume.candidate.full_name, phone: r.content.resume.candidate.phone, location: r.content.resume.candidate.location, linkedin: r.content.resume.candidate.linkedin, title: r.content.resume.candidate.generic_job_title }
  : { name: r.content.name, phone: r.content.contact?.phone, location: r.content.contact?.location, linkedin: r.content.contact?.linkedin, title: r.content.experience?.[0]?.title })

async function load(ctx) {
  if (L.docs !== null || L.loading) return
  L.loading = true
  try {
    const [p, d] = await Promise.all([ctx.call('/api/newpage/app', { action: 'tool_get', tool: 'profile' }), ctx.call('/api/newpage/app', { action: 'doc_list' })])
    L.docs = d.docs
    L.profileText = p.data.text || ''
    // Back from paying: what they had typed or uploaded.
    const kept = await takeDraft(ctx, 'cover')
    if (kept) { Object.assign(L, kept); L.pasteOpen = ownResume() }
    // Handed over from the Resume writer: the ad and the resume tailored for it.
    let hand = null
    try { hand = JSON.parse(sessionStorage.getItem('np-cover-handoff') || 'null'); sessionStorage.removeItem('np-cover-handoff') } catch { /* private mode */ }
    if (hand && (hand.resume_id || hand.job)) { // or just the ad they pasted before the chat (try/steps.js)
      L.job = hand.job || L.job; L.role = hand.role || L.role; L.company = hand.company || L.company; L.resumeId = hand.resume_id || L.resumeId; L.handed = !!hand.resume_id
      L.step = 1; L.themes = []; L.cur = null; L.resume = ''; L.resumeFile = ''
    }
    const r = (L.resumeId && d.docs.find(x => x.id === L.resumeId && x.kind === 'resume')) || d.docs.find(x => x.kind === 'resume')
    L.savedResume = r || null
    if (r) {
      const c = contactOf(r)
      L.name = L.name || c.name || ''
      L.phone = L.phone || c.phone || ''
      L.location = L.location || c.location || ''
      L.linkedin = L.linkedin || c.linkedin || ''
      L.template = r.content.template || L.template
      L.currentTitle = L.currentTitle || c.title || ''
    }
    const c = d.docs.find(x => x.kind === 'cover')
    if (c && !L.cur) L.cur = c
  } catch (e) { L.docs = []; L.err = e.message }
  L.loading = false
  ctx.render()
}

// The resume we read the ad against: what you add here, else the one approved in the Resume writer, else the text saved there.
const ownResume = () => L.resume.trim().length >= 80
const hasResume = () => ownResume() || !!L.savedResume || L.profileText.trim().length >= 80
function resumeSource() {
  if (ownResume()) return L.resumeFile ? `Using ${L.resumeFile}.` : 'Using the resume you pasted.'
  if (L.savedResume && L.resumeId === L.savedResume.id && L.savedResume.content?.tailored) return `Using "${L.savedResume.title}", tailored for this job.`
  if (L.savedResume) return `Using "${L.savedResume.title}", made in the Resume writer on ${new Date(L.savedResume.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}.`
  if (L.profileText.trim().length >= 80) return 'Using the resume text you uploaded earlier.'
  return ''
}

async function upload(ctx, file) {
  if (!file) return
  const problem = resumeFileProblem(file)
  if (problem) { L.err = problem; ctx.render(); return }
  L.uploading = true; L.err = ''; ctx.render()
  try {
    const d = await ctx.call('/api/newpage/docx', { token: ctx.token(), action: 'extract', filename: file.name, file: await fileToB64(file) })
    L.resume = d.text; L.resumeFile = file.name; L.pasteOpen = true
  } catch (e) { L.err = e.message }
  L.uploading = false; ctx.render()
}

const key = d => d && d.id + ':' + (d.content.template || 'modern') + ':' + JSON.stringify(d.content).length
async function ensureFiles(ctx) {
  const d = L.cur, k = key(d)
  if (!d || L.files[k] || L.files['busy:' + k] || L.files['failed:' + k]) return
  L.files['busy:' + k] = true
  try { L.files[k] = await ctx.call('/api/newpage/docx', { token: ctx.token(), action: 'cover', data: d.content, template: d.content.template || 'modern' }) } catch { L.files['failed:' + k] = true } // shown with a Try again button; never retried by itself
  delete L.files['busy:' + k]
  ctx.render()
}

// A recruiter's read of the finished letter: score, what works, what weakens the case,
// and the questions whose answers would fix it. The answers go into step 2.
function reviewCard(ctx, cur) {
  const r = L.review && L.review.id === cur.id ? L.review.data : null
  const run = async () => {
    if (L.reviewing) return
    L.reviewing = true; L.err = ''; ctx.render()
    try {
      const evidence = L.themes.map(t => ({ keyword: t.keyword, ...(L.ev[t.keyword] || {}) }))
      const d = await ctx.call('/api/newpage/app', { action: 'cover_review', id: cur.id, job: L.job, keywords: L.themes.map(t => t.keyword), evidence, resume: ownResume() ? L.resume : '', resume_id: L.resumeId })
      L.review = { id: cur.id, data: d.review }
    } catch (e) { L.err = e.code === 'coach_off' ? 'The writer isn’t switched on yet.' : e.message }
    L.reviewing = false; ctx.render()
    document.getElementById('cv-review')?.scrollIntoView({ block: 'nearest' })
  }
  const btn = h('button', { class: 'btn btn-secondary', type: 'button', disabled: L.reviewing, onclick: run }, L.reviewing ? 'Reading it as a recruiter…' : r ? 'Review it again' : 'Review this letter')
  if (!r) return h('div', { class: 'field' }, btn, h('p', { class: 'small muted' }, 'A recruiter’s read: does this letter make your case, and what would make it stronger.'))
  return h('div', { id: 'cv-review', class: 'review' },
    h('div', { class: 'row review-head' }, h('span', { class: 'label' }, 'Recruiter’s read'), r.score != null && h('span', { class: 'score' }, `${r.score} / 10`)),
    r.verdict && h('p', {}, r.verdict),
    r.strengths.length > 0 && h('div', {}, h('b', {}, 'What works'), h('ul', {}, r.strengths.map(x => h('li', {}, x)))),
    r.issues.length > 0 && h('div', {}, h('b', {}, 'What weakens the case'), h('ul', {}, r.issues.map(i => h('li', {}, i.paragraph > 0 && h('span', { class: 'para' }, `Paragraph ${i.paragraph}. `), i.problem, i.fix && h('span', { class: 'fix' }, ' ' + i.fix))))),
    r.questions.length > 0 && h('div', {}, h('b', {}, 'Questions that would strengthen it'), h('ul', {}, r.questions.map(q => h('li', {}, q.keyword && h('b', {}, q.keyword + ': '), q.question)))),
    reviseForm(ctx, cur, r),
    btn)
}

// Respond to the review here: new information against each point, anything else to change,
// then the letter is revised from those responses alone.
function reviseForm(ctx, cur, r) {
  const points = [...r.issues.map((i, n) => ({ id: 'i' + n, label: (i.paragraph > 0 ? `Paragraph ${i.paragraph}: ` : '') + i.problem, hint: i.fix })),
    ...r.questions.map((q, n) => ({ id: 'q' + n, label: (q.keyword ? q.keyword + ': ' : '') + q.question, hint: '' }))]
  const revise = async () => {
    if (L.revising) return
    const answers = points.map(p => ({ about: p.label, answer: (L.replies[p.id] || '').trim() })).filter(a => a.answer)
    if (!answers.length && !L.revNote.trim()) { L.err = 'Respond to at least one point first.'; ctx.render(); return }
    L.revising = true; L.err = ''; ctx.render()
    try {
      const d = await ctx.call('/api/newpage/app', { action: 'cover_revise', id: cur.id, answers, note: L.revNote, job: L.job, resume: ownResume() ? L.resume : '', resume_id: L.resumeId })
      L.cur = d.doc; L.docs = L.docs.map(x => (x.id === d.doc.id ? d.doc : x)); L.draft = null; L.review = null; L.replies = {}; L.revNote = ''; L.note = 'Revised. Review it again to see where it stands now.'
    } catch (e) { L.err = e.code === 'coach_off' ? 'The writer isn’t switched on yet.' : e.message }
    L.revising = false; ctx.render()
    document.getElementById('doc-result')?.scrollIntoView({ block: 'start' })
  }
  return h('div', { class: 'revise' },
    h('b', {}, 'Respond to the review'),
    h('p', { class: 'small muted' }, 'Add the facts, figures or examples each point asks for, or say what to change. Only what you write here goes into the revision. Leave a point blank to leave that part as it is.'),
    points.map(p => h('div', { class: 'field' }, h('label', { for: 'rv-' + p.id }, p.label), p.hint && h('p', { class: 'small muted' }, p.hint),
      h('textarea', { id: 'rv-' + p.id, rows: '2', maxlength: '1200', placeholder: 'New information, or what to change', oninput: e => { L.replies[p.id] = e.target.value } }, L.replies[p.id] || ''))),
    h('div', { class: 'field' }, h('label', { for: 'rv-note' }, 'Anything else to change'), h('textarea', { id: 'rv-note', rows: '2', maxlength: '2000', oninput: e => { L.revNote = e.target.value } }, L.revNote)),
    L.err && h('p', { class: 'error', role: 'alert' }, L.err),
    h('button', { class: 'btn btn-primary', type: 'button', disabled: L.revising, onclick: revise }, L.revising ? 'Revising the letter…' : 'Revise the letter with this'))
}

const steps = ['Resume and job', 'Your proof', 'About you']
const stepper = () => h('ol', { class: 'stepper', 'aria-label': 'Steps' }, steps.map((s, i) => h('li', { class: i + 1 === L.step ? 'on' : i + 1 < L.step ? 'past' : '', ...(i + 1 === L.step ? { 'aria-current': 'step' } : {}) }, h('span', {}, i + 1), s)))

const STATUS = { strong: ['In your resume', 'ok'], partial: ['Thin in your resume', 'part'], missing: ['Not in your resume', 'gap'], added: ['You added this', 'part'] }

export function coverScreen(ctx) {
  load(ctx)
  ensureFiles(ctx)
  const head = h('div', {}, h('button', { class: 'link-btn back', type: 'button', onclick: () => ctx.go('tools') }, '← Tools'), h('h2', {}, 'Cover letter writer'),
    h('p', { class: 'muted' }, 'A strong letter is built on proof. We read the job ad for the competencies the employer will assess, check your resume against them for gaps, then ask you pointed questions about what you have actually done. The letter is written from your answers, in Australian format.'))
  if (L.docs === null) return h('section', { class: 'screen' }, head, h('p', { class: 'loading' }, 'Loading…'))

  const errText = e => (e.code === 'coach_off' ? 'The writer isn’t switched on yet.' : e.message)

  // Pass 1 reads the ad alone; pass 2 checks the resume against what it found.
  const analyse = async () => {
    if (L.analysing) return
    L.err = ''
    if (!hasResume()) { L.err = 'Add your resume first. The questions on the next step are built from it.'; ctx.render(); return }
    if (L.job.trim().length < 60) { L.err = 'Paste the whole job ad.'; ctx.render(); return }
    const resume = ownResume() ? L.resume : ''
    if (resume) ctx.call('/api/newpage/app', { action: 'tool_save', tool: 'profile', data: { text: resume } }).catch(() => {})
    L.analysing = 'Reading the ad for what the employer will assess…'; ctx.render()
    try {
      const a = await ctx.call('/api/newpage/app', { action: 'cover_analyse', job: L.job })
      L.analysing = 'Checking your resume against it…'; ctx.render()
      const g = await ctx.call('/api/newpage/app', { action: 'cover_gaps', themes: a.themes, resume, resume_id: L.resumeId })
      L.analysing = 'Drafting a first letter from your resume alone…'; ctx.render()
      const d = await ctx.call('/api/newpage/app', { action: 'cover_draft', job: L.job, role: L.role, company: L.company, keywords: a.themes.map(t => t.keyword), requirements: a.requirements, resume, resume_id: L.resumeId, name: L.name, currentTitle: L.currentTitle })
      L.base = d.draft; L.themes = g.themes; L.reqs = a.requirements; L.ev = {}; L.openKw = 0; L.step = 2; L.cur = null; L.review = null
    } catch (e) { L.err = passRefused(ctx, 'cover', e) ? '' : errText(e) }
    L.analysing = ''; ctx.render()
  }

  const generate = async () => {
    if (L.busy) return
    L.busy = true; L.err = ''; ctx.render()
    try {
      const evidence = L.themes.map(t => ({ keyword: t.keyword, resume: t.resume, ...(L.ev[t.keyword] || {}) }))
      const d = await ctx.call('/api/newpage/app', {
        action: 'doc_generate', kind: 'cover', job: L.job, role: L.role, company: L.company, keywords: L.themes.map(t => t.keyword), requirements: L.reqs, evidence, draft: L.base ? L.base.paragraphs : null,
        name: L.name, currentTitle: L.currentTitle, years: L.years, why: L.why, unique: L.unique, resume: ownResume() ? L.resume : '', resume_id: L.resumeId, template: L.template,
        contact: { phone: L.phone, location: L.location, linkedin: L.linkedin }
      })
      L.cur = d.doc; L.docs = [d.doc, ...L.docs.filter(x => x.id !== d.doc.id)]; L.draft = null; L.review = null; L.note = ''
      if (isPaying(ctx, 'cover')) { passSpent(ctx, 'cover'); L.step = 1; saveDraft(ctx, 'cover', {}).catch(() => {}) }
    } catch (e) { L.err = passRefused(ctx, 'cover', e) ? '' : errText(e) }
    L.busy = false; ctx.render()
    if (L.cur && !L.err) document.getElementById('doc-result')?.scrollIntoView({ block: 'start' })
  }

  // The quick path: one pass from the resume and the ad, no questions. The three steps make a stronger letter.
  const quick = async () => {
    if (L.quick || L.analysing) return
    L.err = ''
    if (!hasResume()) { L.err = 'Add your resume first.'; ctx.render(); return }
    if (L.job.trim().length < 60) { L.err = 'Paste the whole job ad.'; ctx.render(); return }
    const resume = ownResume() ? L.resume : ''
    if (resume) ctx.call('/api/newpage/app', { action: 'tool_save', tool: 'profile', data: { text: resume } }).catch(() => {})
    L.quick = true; ctx.render()
    try {
      const d = await ctx.call('/api/newpage/app', {
        action: 'doc_generate', kind: 'cover', job: L.job, role: L.role, company: L.company, keywords: [], requirements: [], evidence: [],
        name: L.name, currentTitle: L.currentTitle, resume, resume_id: L.resumeId, template: L.template, contact: { phone: L.phone, location: L.location, linkedin: L.linkedin }
      })
      L.cur = d.doc; L.docs = [d.doc, ...L.docs.filter(x => x.id !== d.doc.id)]; L.draft = null; L.review = null; L.themes = []; L.note = 'A quick letter from your resume alone. Review it below to see where it stands, or go through the three steps for a stronger one.'
    } catch (e) { L.err = errText(e) }
    L.quick = false; ctx.render()
    if (L.cur && !L.err) document.getElementById('doc-result')?.scrollIntoView({ block: 'start' })
  }

  const inp = (id, label, prop, attrs = {}) => h('div', { class: 'field' }, h('label', { for: id }, label), h('input', { id, type: 'text', maxlength: '160', value: L[prop], oninput: e => { L[prop] = e.target.value }, ...attrs }))
  const area = (id, label, prop, rows, hint) => h('div', { class: 'field' }, h('label', { for: id }, label), hint && h('p', { class: 'small muted' }, hint), h('textarea', { id, rows: String(rows), maxlength: '2000', oninput: e => { L[prop] = e.target.value } }, L[prop]))

  let body
  if (L.step === 1) {
    const fileInput = h('input', { type: 'file', id: 'cv-file', class: 'sr-only', onchange: e => { upload(ctx, e.target.files[0]); e.target.value = '' } })
    const src = resumeSource()
    body = [
      h('div', { class: 'doc-step' }, h('span', { class: 'num' }, '1'), h('div', {}, h('b', {}, 'Your resume'), h('p', { class: 'small muted' }, 'This comes first. We check it against the job ad, and the questions on the next step come from where it is strong, thin or silent.'))),
      src && h('p', { class: 'small' }, src),
      h('div', { class: 'row' }, fileInput,
        h('label', { for: 'cv-file', class: 'btn btn-secondary', role: 'button', tabindex: '0', onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click() } } }, L.uploading ? 'Reading your file…' : src ? 'Use a different file' : 'Upload your resume'),
        !L.pasteOpen && h('button', { class: 'link-btn blue', type: 'button', onclick: () => { L.pasteOpen = true; ctx.render() } }, src ? 'Or paste a different one' : 'Or paste it'),
        !L.savedResume && h('button', { class: 'link-btn blue', type: 'button', onclick: () => ctx.go('tools', 'resume') }, 'Write one in the Resume writer')),
      L.pasteOpen && h('div', { class: 'field' }, h('label', { for: 'cv-res', class: 'sr-only' }, 'Your resume text'),
        h('textarea', { id: 'cv-res', rows: '8', maxlength: '20000', placeholder: 'Roles, employers, dates, what you achieved, qualifications…', oninput: e => { L.resume = e.target.value; L.resumeFile = '' } }, L.resume)),
      h('div', { class: 'doc-step' }, h('span', { class: 'num' }, '2'), h('div', {}, h('b', {}, 'The job ad'), h('p', { class: 'small muted' }, 'Paste the whole thing, including what they require.'))),
      h('div', { class: 'field' }, h('label', { for: 'cv-job', class: 'sr-only' }, 'The job ad'), h('textarea', { id: 'cv-job', rows: '9', maxlength: '12000', oninput: e => { L.job = e.target.value } }, L.job)),
      h('div', { class: 'two' }, inp('cv-role', 'Role', 'role', { placeholder: 'e.g. Operations Coordinator' }), inp('cv-co', 'Organisation', 'company')),
      L.err && h('p', { class: 'error', role: 'alert' }, L.err),
      paidNote(ctx, 'cover'),
      mustPay(ctx, 'cover') ? payCard(ctx, 'cover', {
        job: () => L.job,
        ready: () => (!hasResume() ? 'Add your resume first. The letter is built from it.' : L.job.trim().length < 60 ? 'Paste the whole job ad first.' : ''),
        draft: () => Object.fromEntries(['resume', 'resumeFile', 'resumeId', 'job', 'role', 'company'].map(k => [k, L[k]]))
      }) : h('div', { class: 'row' },
        h('button', { class: 'btn btn-primary', type: 'button', disabled: !!L.analysing || L.uploading || L.quick, onclick: analyse }, L.analysing || 'Read the ad and check my resume'),
        !isPaying(ctx, 'cover') && h('button', { class: 'btn btn-secondary', type: 'button', disabled: !!L.analysing || L.uploading || L.quick, onclick: quick }, L.quick ? 'Writing a quick letter…' : 'Quick letter from my resume')),
      L.analysing && h('p', { class: 'small muted', 'aria-live': 'polite' }, 'Three passes: the ad on its own, then your resume against it, then a first draft from your resume alone.'),
      !L.analysing && !isPaying(ctx, 'cover') && h('p', { class: 'small muted' }, 'The three steps ask you for proof and make the stronger letter. The quick letter is one pass from your resume and the ad, about half a minute, for when the resume already says it all.')
    ]
  } else if (L.step === 2) {
    const missing = L.themes.filter(t => t.status === 'missing').length
    body = [
      L.base && h('p', { class: 'small muted' }, 'Your first draft, from your resume alone, is ready to read. It is built from your strongest achievements; where the resume was silent on something, the draft leaves it out. The questions below fill those gaps. An answer only goes into the final letter if it adds a figure, a scale, your own part, or covers something the resume could not.'),
      h('p', {}, 'These are the competencies the employer will assess, most important first. Where your resume touches on one, we quote it, but that is often not your best example. For each one, think about the time you demonstrated it most clearly, in any role, paid or unpaid: your part in it, not the team’s, how big it was, and what changed because of you. Answer the ones you can. Leave the rest blank, and never guess a number.'),
      missing > 0 && h('p', { class: 'small muted' }, `${missing} of ${L.themes.length} are not in your resume. Those are where an honest example matters most, or where it is fine to say nothing.`),
      L.reqs.length > 0 && h('details', { class: 'reqs' }, h('summary', {}, `What the ad asks for (${L.reqs.length})`), h('ul', {}, L.reqs.map(r => h('li', {}, r)))),
      h('div', { class: 'kw-list' }, L.themes.map((t, i) => {
        const e = L.ev[t.keyword] || (L.ev[t.keyword] = { situation: '', result: '', award: '' })
        const done = !!(e.situation || e.result || e.award)
        const [label, cls] = done ? ['Added', 'ok'] : STATUS[t.status] || STATUS.missing
        return h('details', { class: 'kw', open: i === L.openKw ? '' : null },
          h('summary', {}, h('b', {}, t.keyword), h('span', { class: 'st ' + cls }, label)),
          t.wants && h('p', { class: 'small muted' }, h('b', {}, 'What they want: '), t.wants),
          h('p', { class: 'small' }, h('b', {}, t.resume ? 'One example in your resume: ' : 'Your resume: '), t.resume || 'Nothing on this yet.'),
          t.question && h('p', { class: 'ask' }, t.question),
          h('div', { class: 'field' }, h('label', { for: `ev-s-${i}` }, t.resume ? 'Your best example of this, from any role: that one or a stronger one' : 'Your example: when, where, and what you did'), h('textarea', { id: `ev-s-${i}`, rows: '3', maxlength: '600', oninput: ev => { e.situation = ev.target.value; const s = ev.target.closest('details').querySelector('summary .st'); s.textContent = 'Added'; s.className = 'st ok' } }, e.situation)),
          h('div', { class: 'field' }, h('label', { for: `ev-r-${i}` }, 'The result (a number, %, $, time saved)'), h('input', { id: `ev-r-${i}`, type: 'text', maxlength: '400', value: e.result, oninput: ev => { e.result = ev.target.value } })),
          h('div', { class: 'field' }, h('label', { for: `ev-a-${i}` }, 'Praise, award or promotion (optional)'), h('input', { id: `ev-a-${i}`, type: 'text', maxlength: '300', value: e.award, oninput: ev => { e.award = ev.target.value } })),
          h('button', { class: 'link-btn kw-drop', type: 'button', onclick: () => { L.themes = L.themes.filter(x => x !== t); delete L.ev[t.keyword]; ctx.render() } }, 'Not relevant to this letter'))
      })),
      h('div', { class: 'field' }, h('label', { for: 'cv-add' }, 'Something the ad asks for that we missed? Add it'),
        h('div', { class: 'row' }, h('input', { id: 'cv-add', type: 'text', maxlength: '60', value: L.addKw, placeholder: 'e.g. grant writing', oninput: e => { L.addKw = e.target.value } }),
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => {
            const k = L.addKw.trim()
            if (!k || L.themes.some(t => t.keyword.toLowerCase() === k.toLowerCase())) return
            L.themes.push({ keyword: k, wants: '', resume: '', status: 'added', question: `When have you actually done this? Name the employer, your part in it, how big it was, and what the result was.` })
            L.addKw = ''; L.openKw = L.themes.length - 1; ctx.render()
          } }, 'Add'))),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { L.step = 1; ctx.render() } }, 'Back'), h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { L.step = 3; ctx.render() } }, 'Continue'))
    ]
  } else {
    body = [
      h('div', { class: 'two' }, inp('cv-name', 'Your name', 'name'), inp('cv-title', 'Your current job title', 'currentTitle')),
      h('div', { class: 'two' }, inp('cv-years', 'Years of experience', 'years', { maxlength: '20' }), inp('cv-loc', 'Suburb and state', 'location', { placeholder: 'e.g. Parramatta, NSW' })),
      h('div', { class: 'two' }, inp('cv-phone', 'Phone', 'phone', { maxlength: '40' }), inp('cv-li', 'LinkedIn (optional)', 'linkedin')),
      area('cv-why', 'Why do you want this role?', 'why', 4),
      area('cv-unique', 'What sets you apart from other applicants?', 'unique', 4),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Style (matches your resume)'), templatePicker(L.template, id => { L.template = id; ctx.render() })),
      L.err && h('p', { class: 'error', role: 'alert' }, L.err),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { L.step = 2; ctx.render() } }, 'Back'), h('button', { class: 'btn btn-primary', type: 'button', disabled: L.busy, onclick: generate }, L.busy ? 'Writing your letter… up to a minute' : 'Write my cover letter')),
      h('p', { class: 'small muted' }, 'Written by an AI from your resume and your examples. It’s told never to invent anything, but check every line before you send it.')
    ]
  }
  const form = h('div', { class: 'card doc-form' }, stepper(), body)

  const cur = L.cur
  const files = cur && L.files[key(cur)]
  const noFile = cur && L.files['failed:' + key(cur)]
  const d = cur && (L.draft || (L.draft = { subject: cur.content.subject, greeting: cur.content.greeting, paragraphs: [...cur.content.paragraphs], closing: cur.content.closing, signoff: cur.content.signoff }))
  const fresh = cur && L.docs[0]?.id === cur.id && L.step === 1 && !L.themes.length
  const reset = () => { L.cur = null; L.draft = null; L.review = null; L.base = null; L.replies = {}; L.revNote = ''; L.step = 1; L.themes = []; L.reqs = []; L.ev = {}; L.job = ''; L.role = ''; L.company = ''; L.err = ''; ctx.render(); document.querySelector('.doc-form')?.scrollIntoView({ block: 'start' }) }
  const result = cur && h('div', { id: 'doc-result', class: 'card doc-result' },
    h('div', { class: 'row review-head' }, h('span', { class: 'label' }, (fresh ? 'Your last letter: ' : '') + cur.title),
      h('button', { class: 'link-btn blue', type: 'button', onclick: reset }, 'Start a new letter')),
    L.note && h('p', { class: 'small', role: 'status' }, L.note),
    fresh && h('p', { class: 'small muted' }, 'This is the letter you made last time. To write a new one, fill in the steps, or start fresh.'),
    files ? pagePreview(files.html) : noFile
      ? h('div', { role: 'alert' }, h('p', { class: 'error' }, 'We couldn’t make the Word file just now. Your letter is saved.'), h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => { delete L.files['failed:' + key(cur)]; ctx.render() } }, 'Try again'))
      : h('p', { class: 'loading small' }, 'Building the preview…'),
    h('div', { class: 'row doc-actions' },
      h('button', { class: 'btn btn-primary', type: 'button', disabled: !files, onclick: () => saveB64(`${safeName(cur.title)}.docx`, files.docx, DOCX_TYPE) }, 'Download Word file'),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: e => copyText(coverText(cur.content), e.currentTarget) }, 'Copy text')),
    !fresh && appliedCard(ctx, { title: cur.content.role || L.role || '', company: cur.content.company || L.company || '', url: '', job: cur.content.job || L.job || '', cover_doc_id: cur.id, resume_doc_id: L.savedResume?.content?.tailored ? L.resumeId : undefined }, (L.applied[cur.id] ||= {})),
    h('div', { class: 'field' }, h('span', { class: 'label' }, 'Style'),
      templatePicker(cur.content.template || 'modern', async id => {
        try { const r = await ctx.call('/api/newpage/app', { action: 'doc_template', id: cur.id, template: id }); L.cur = r.doc; L.docs = L.docs.map(x => (x.id === r.doc.id ? r.doc : x)); L.template = id } catch (e) { L.err = e.message }
        ctx.render()
      })),
    reviewCard(ctx, cur),
    h('details', { class: 'edit-text' }, h('summary', {}, 'Edit the words'),
      h('div', { class: 'field' }, h('label', { for: 'ed-sub' }, 'Subject line'), h('input', { id: 'ed-sub', type: 'text', maxlength: '160', value: d.subject, oninput: e => { d.subject = e.target.value } })),
      d.paragraphs.map((p, i) => h('div', { class: 'field' }, h('label', { for: `ed-p${i}`, class: 'sr-only' }, `Paragraph ${i + 1}`), h('textarea', { id: `ed-p${i}`, rows: '5', maxlength: '1800', oninput: e => { d.paragraphs[i] = e.target.value } }, p))),
      h('button', { class: 'btn btn-secondary', type: 'button', disabled: L.saving, onclick: async () => {
        L.saving = true; L.err = ''; ctx.render()
        try { const r = await ctx.call('/api/newpage/app', { action: 'doc_save', id: cur.id, content: d }); L.cur = r.doc; L.docs = L.docs.map(x => (x.id === r.doc.id ? r.doc : x)); L.draft = null; L.note = 'Saved.'; } catch (e) { L.err = e.message }
        L.saving = false; ctx.render()
      } }, L.saving ? 'Saving…' : 'Save my changes')))

  const mine = L.docs.filter(x => x.kind === 'cover' && (!cur || x.id !== cur.id))
  const saved = mine.length > 0 && h('div', { class: 'card' }, h('span', { class: 'label' }, 'Saved letters'),
    mine.map(x => h('div', { class: 'mem' }, h('button', { class: 'link-btn blue', type: 'button', onclick: () => { L.cur = x; L.draft = null; L.review = null; L.note = ''; ctx.render(); document.getElementById('doc-result')?.scrollIntoView({ block: 'start' }) } }, `${x.title} · ${new Date(x.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}`),
      h('button', { class: 'x', type: 'button', 'aria-label': `Delete ${x.title}`, onclick: async () => { try { await ctx.call('/api/newpage/app', { action: 'doc_delete', id: x.id }); L.docs = L.docs.filter(y => y.id !== x.id); if (L.cur?.id === x.id) L.cur = null } catch (e) { L.err = e.message } ctx.render() } }, '×'))))

  const base = !cur && L.base && L.step > 1 && h('div', { class: 'card doc-result' },
    h('span', { class: 'label' }, 'First draft, from your resume alone'),
    h('p', { class: 'small muted' }, 'Built from your strongest achievements before any question was asked. Your answers in step 2 only change it where they add something the resume could not.'),
    h('div', { class: 'base-draft' }, L.base.subject && h('p', {}, h('b', {}, L.base.subject)), h('p', {}, L.base.greeting), L.base.paragraphs.map(p => h('p', {}, p)), h('p', {}, L.base.closing), h('p', {}, L.base.signoff)))
  return h('section', { class: 'screen docs' }, head, h('div', { class: 'docs-cols' }, h('div', {}, form), h('div', {}, result || base || h('div', { class: 'docs-empty muted small' }, 'Your letter appears here.'), saved)))
}
