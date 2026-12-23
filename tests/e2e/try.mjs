// The two pages the ads open, on a phone: /try (Skaiy) and /dwl/quiz (one question). Start the server first:
//   node tests/e2e/server.mjs &   then   node tests/e2e/try.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const base = 'http://localhost:4173'
const b = await chromium.launch()
let failed = 0; const errors = []
const shots = process.env.SHOTS || new URL('./shots', import.meta.url).pathname
async function visit(label, fn) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(label)) return
  const ctx = await b.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(process.env.SCALE) || 1, extraHTTPHeaders: { 'x-forwarded-for': label } }); const p = await ctx.newPage(); p.setDefaultTimeout(8000)
  await p.route(/fonts\.g|facebook|_vercel/, r => r.abort())
  p.on('pageerror', e => errors.push(`[${label}] ` + e.message))
  p.on('response', r => { if (r.status() >= 400 && !(label === 'try-other' && r.status() === 403) && !(label === 'pay-cover' && r.status() === 500 && r.url().includes('/docx')) && r.url().includes('/api/')) errors.push(`[${label}] ${r.status()} ${r.url()}`) })
  const shot = n => p.screenshot({ path: `${shots}/${label}-${n}.png` })
  const fits = async () => { const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 376) throw new Error('page is wider than the phone: ' + w) }
  const has = async t => { await p.waitForFunction(x => document.body.innerText.includes(x), t, { timeout: 8000 }).catch(() => { throw new Error('missing: ' + t) }) }
  const say = async t => { const n = await p.locator('.msg.assistant').count(); await p.fill('#coach-box', t); await p.click('#coach-send'); await p.waitForFunction(k => document.querySelectorAll('.msg.assistant:not(.typing)').length > k && !document.querySelector('.typing'), n, { timeout: 8000 }) }
  try { await fn({ p, shot, fits, has, say }); console.log('ok   ' + label) } catch (e) { failed++; console.log(`FAIL ${label}: ${e.message.split('\n')[0]}`); await shot('fail').catch(() => {}) }
  await ctx.close()
}
const lastBottom = (p, sel) => p.$$eval(sel, els => els.at(-1).getBoundingClientRect().bottom)
const inChat = async (p, name) => { await p.waitForURL(/\/app/); await p.waitForSelector('.demo-screen'); if (name) await p.waitForFunction(n => document.querySelector('.demobar').innerText.includes(n), name) }
const uncut = async p => { if (!(await p.evaluate(() => { const q = [...document.querySelectorAll('.msg.assistant, .starters, .rate')].at(-1).getBoundingClientRect(), d = document.querySelector('.demo-dock').getBoundingClientRect(); return q.bottom <= d.top + 2 && document.querySelector('.msg').getBoundingClientRect().top >= 0 }))) throw new Error('Skaiy’s question or its replies are cut off') }
const mailsTo = async (p, to) => (await (await p.request.get(base + '/__mails')).json()).filter(m => [m.to].flat().includes(to))
const email = async ({ p, has }, to, title, button) => { await has(title); await p.fill('#save-email', to); await p.click('text=' + button); await has('Check your email'); return mailsTo(p, to) }
const AD = 'Operations Manager at Harbour Community. You will run several projects at once, keep stakeholders informed, and report on budgets each month. Essential: budget reporting.'
// Every path from both pages: the Skaiy page and the quiz give the same help.
for (const from of ['try', 'quiz']) {
  const quiz = from === 'quiz', nth = { start: 1, job: 2, direction: 3, recover: 4, other: 5 }
  const open = async ({ p, shot, fits }, need) => {
    await p.goto(base + (quiz ? '/dwl/quiz/index.html' : '/try/index.html?utm_content=p1')); await fits()
    const sel = quiz ? `.answer:nth-child(${nth[need]}):not(#static-start *)` : `[data-need="${need}"]`; await p.waitForSelector(sel)
    const y = await lastBottom(p, quiz ? '.answer' : '.need'); if (y > (quiz ? 640 : 600)) throw new Error('answers fall below the fold: ' + y)
    await shot('1-page'); await p.click(sel)
  }
  await visit(from + '-start', async t => { const { p, shot, fits, has, say } = t
    await open(t, 'start'); await inChat(p, 'Action'); await has('keep not starting'); await fits(); await uncut(p); await shot('2-chat')
    await say('Messaging people'); if (await p.$('.next-card, .work-card')) throw new Error('a card shows too early')
    await say('Starting with someone I know'); await has('Fear of being judged'); await fits(); await p.waitForTimeout(200); await shot('3-card')
    const mails = await email(t, from + '@example.com', 'Keep your card', 'Email me my card'); await shot('4-sent')
    if (!mails.some(m => m.html.includes('Fear of being judged') && /link back/.test(m.subject))) throw new Error('the card is not in the email')
    await p.waitForTimeout(300); const plan = (await mailsTo(p, from + '@example.com')).some(m => /Unstick plan/.test(m.subject)); if (plan !== quiz) throw new Error('plan email: ' + plan)
    const link = mails.find(m => /link back/.test(m.subject)).html.match(/href="([^"]*\/app\?t=[^"]+)"/)[1].replace(/&amp;/g, '&')
    await p.evaluate(() => localStorage.clear()); await p.goto(link); await has('Fear of being judged')
  })
  await visit(from + '-charge', async t => { const { p, shot, fits, has, say } = t
    await open(t, 'recover'); await has('13 11 14'); await fits(); await p.waitForTimeout(300); await shot('2-support')
    await p.click('[data-focus="charge"]'); await inChat(p, 'Reducing the charge'); await uncut(p); await fits(); await shot('3-chat')
    await p.click('.rate button:nth-child(9)'); await has('You can talk to a person now'); await p.waitForFunction(() => !document.querySelector('.typing')); await p.waitForTimeout(200); await shot('4-nine'); await fits(); if (!(await p.evaluate(() => { const b = document.querySelector('.support-box').getBoundingClientRect(); return b.top >= 0 && b.bottom <= document.querySelector('.demo-dock').getBoundingClientRect().top + 2 }))) throw new Error('the support numbers are cut off')
    await say('rate again'); await p.waitForSelector('.rate'); await p.click('.rate button:nth-child(5)'); await p.waitForFunction(() => !document.querySelector('.typing') && !document.querySelector('.rate')); await has('Keep what you’ve started')
    if (await p.$$eval('.support-box', x => x.length) !== 1) throw new Error('support should show once, for the nine')
  })
  await visit(from + '-cbt', async t => { const { p, shot, fits, has, say } = t
    await open(t, 'recover'); await p.click('[data-focus="cbt"]'); await inChat(p, 'CBT'); await uncut(p); await shot('3-chat')
    await say('I’ll never get hired again'); await say('I did get two interviews'); await has('A fairer version'); await fits(); await p.waitForTimeout(200); await shot('4-card')
  })
  for (const part of ['resume', 'cover']) await visit(`${from}-job-${part}`, async t => { const { p, shot, fits, has } = t
    const cover = part === 'cover'
    await open(t, 'job'); await has('Which part is hardest'); await fits(); await p.waitForTimeout(300); await shot('2-part')
    const y = await lastBottom(p, '.s-choice'); if (y > 640) throw new Error('the parts fall below the fold: ' + y)
    await p.click('[data-part="resume"]'); await p.click('text=Pick a different part'); await p.click(`[data-part="${part}"]`); await p.waitForSelector('#s-ad'); await fits(); await p.waitForTimeout(300); await shot('3-paste')
    await p.fill('#s-ad', 'https://seek.com.au/job/1'); await p.click('text=Show me what they want'); await has('can’t open links')
    await p.fill('#s-ad', AD); await p.click('text=Show me what they want'); await has('Budget reporting'); await fits(); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${from}-job-${part}-4-wants.png`, fullPage: true })
    if (!cover) { // not a good match: up to two more, and back to one they liked better
      await p.click('text=Try another job (2 left)'); await has('Paste a different job ad'); await p.click('text=Go back to'); await has('What this employer wants most')
      for (const left of ['Try another job (2 left)', 'Try another job (1 left)']) { await p.click('text=' + left); if (await p.inputValue('#s-ad')) throw new Error('the last ad is still in the box'); await p.fill('#s-ad', AD); await p.click('text=Show me what they want'); await has('What this employer wants most') }
      await has('None of these feel right?'); await fits(); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${from}-job-${part}-4b-third.png`, fullPage: true }); await p.click('.s-other .s-link')
    }
    const to = from + part + '@example.com'; await p.fill('#s-email', to); await p.click('text=Email me this list'); await has('On its way to')
    const m = (await mailsTo(p, to)).at(-1); if (!m.html.includes('Budget reporting') || !/Harbour Community wants most/.test(m.subject)) throw new Error('list not in the email')
    await p.click(cover ? 'text=Write my cover letter for this job' : 'text=Build my resume for this job'); await p.waitForURL(new RegExp('#tools/' + part))
    if (!cover) { await has('Do you have a resume already?'); await fits(); await p.waitForTimeout(300); await shot('5-choice'); await p.click('[data-path="have"]') }
    await p.waitForFunction(() => [...document.querySelectorAll('textarea')].some(x => x.value.includes('Harbour')), null, { timeout: 8000 }).catch(() => { throw new Error('the ad did not carry over') }); await p.waitForTimeout(300); await fits(); await shot('5-tool')
  })
  await visit(from + '-job-apply', async t => { const { p, shot, fits, has, say } = t
    await open(t, 'job'); await p.click('[data-part="apply"]'); await inChat(p); await has('hear nothing back?'); await uncut(p); await fits(); await shot('3-chat'); await say('I’m not sending them'); if (await p.$('text=Write my resume')) throw new Error('the resume card should not show here')
  })
  await visit(from + '-job-interview', async t => { const { p, shot, fits, has, say } = t
    await open(t, 'job'); await p.click('[data-part="interview"]'); await inChat(p); await has('What job is the interview for'); await uncut(p); await fits(); await shot('3-chat'); await say('Team leader')
  })
  await visit(from + '-job-unsure', async t => { const { p, has } = t; await open(t, 'job'); await p.click('text=Not sure? Talk to Skaiy'); await inChat(p); await has('the hardest part right now') })
  await visit(from + '-direction', async t => { const { p, shot, fits, has } = t
    await open(t, 'direction'); await p.waitForSelector('.s-pick'); for (const v of ['people', 'flexible', 'learning']) await p.click('#pick-' + v); await fits(); await p.waitForTimeout(300); await shot('2-picks')
    await p.click('text=Show me three directions'); await has('Three directions worth a look'); await fits(); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${from}-direction-3-list.png`, fullPage: true })
    await p.fill('#s-email', from + 'dir@example.com'); await p.click('text=Email me my directions'); await has('On its way to')
    const m = (await mailsTo(p, from + 'dir@example.com')).at(-1); if (!/Three directions/.test(m.subject)) throw new Error('directions not in the email')
    await p.click('text=Narrow it down in the Compass'); await p.waitForURL(/#tools\/compass/); await p.waitForTimeout(700); await fits(); await shot('4-compass')
  })
}
// $1 for one document, start to finish: nothing is written before paying, and what they typed is still there after.
const RESUME = 'Sam Lee. Operations coordinator at Harbour Retail for four years. Ran the monthly budget for three sites and kept three teams informed.'
const toWriter = async (p, part) => {
  await p.goto(base + '/try/index.html'); await p.click('[data-need="job"]'); await p.click(`[data-part="${part}"]`); await p.fill('#s-ad', AD); await p.click('text=Show me what they want')
  await p.click(part === 'cover' ? 'text=Write my cover letter for this job' : 'text=Build my resume for this job'); await p.waitForSelector(part === 'cover' ? '.pass-card' : '.bd-start')
}
const card = async (p, name) => { await p.waitForTimeout(300); await p.locator('.screen.docs').screenshot({ path: `${shots}/${name}.png` }) }
await visit('pay-cover', async ({ p, shot, fits, has }) => {
  let docxCalls = 0; p.on('request', r => { if (r.url().includes('/docx')) docxCalls++ })
  await toWriter(p, 'cover'); await fits(); if (await p.$('text=Read the ad and check my resume')) throw new Error('the writer is open before paying')
  await p.click('text=Just this one: $1'); await has('Add your resume first')
  await p.click('text=Or paste it'); await p.fill('#cv-res', RESUME); if (await p.$('text=See what this employer wants most, free')) throw new Error('offers the list they just saw')
  await p.fill('#cv-job', AD + ' Apply by Friday.'); await p.evaluate(() => window.__npCtx.render()); await p.click('text=See what this employer wants most, free'); await has('What this employer wants most'); await fits(); await card(p, 'pay-cover-1-choices')
  await p.click('text=Just this one: $1'); await p.waitForURL(/__stripe\?doc=/); await has('$1'); await p.click('#pay')
  await has('Paid. One finished cover letter'); if (/paid=|sid=/.test(p.url())) throw new Error('the payment id is still in the address')
  if ((await p.inputValue('#cv-res')) !== RESUME || !(await p.inputValue('#cv-job')).includes('Harbour')) throw new Error('what they typed was lost')
  await fits(); await p.locator('.pass-paid').scrollIntoViewIfNeeded(); await shot('2-paid')
  await p.click('text=Read the ad and check my resume'); await has('How many projects at once?'); await fits(); await shot('3-questions')
  await p.click('text=Continue'); await p.click('text=Write my cover letter'); await has('Your letter is saved'); await p.waitForTimeout(500); if (docxCalls !== 1) throw new Error('the Word file is retried by itself: ' + docxCalls)
  await p.click('text=Try again'); await p.waitForSelector('text=Download Word file >> visible=true'); await p.waitForFunction(() => !document.querySelector('.doc-actions .btn-primary').disabled); await fits(); await p.waitForTimeout(300); await p.evaluate(() => { document.querySelectorAll('.demobar, .sky-fab, nav').forEach(x => { x.style.position = 'static' }) }); if (await p.$('text=Did you apply?')) throw new Error('the applications log is off'); await p.locator('#doc-result').screenshot({ path: `${shots}/pay-cover-4-letter.png` })
  await p.reload(); await p.waitForSelector('.pass-card'); await has('Want another cover letter?'); await shot('5-another')
})
// No resume at all: one question at a time, then the finished resume free, then $1 for the Word file.
await visit('build-resume', async ({ p, shot, fits, has }) => {
  await toWriter(p, 'resume'); await p.click('[data-path="build"]'); const next = () => p.click('.bd-next'), snap = async n => { await fits(); await p.waitForTimeout(250); await p.locator('#bd').screenshot({ path: `${shots}/build-${n}.png` }) }
  await has('What job do you want this resume for?'); if ((await p.inputValue('#bd-target')) !== 'Operations Manager') throw new Error('the job is not filled in from the ad'); await snap('1-job'); await next()
  await next(); await has('Tap at least one'); await p.click('#bd-k-family'); await p.click('#bd-k-casual'); await snap('2-kinds'); await next()
  await has('1 of 2'); await p.fill('#bd-title', ''); await next(); await has('Add a few words'); await p.fill('#bd-title', 'Food delivery driver'); await p.selectOption('#bd-from', '2023'); await p.selectOption('#bd-to', '2020'); await next(); await has('finish year is before'); await p.selectOption('#bd-to', ''); await snap('3-role'); await next()
  await has('Which of these did you do?'); await next(); await has('Tick at least one'); await p.click('#bd-t0'); await p.click('#bd-t3'); await snap('4-tasks'); await next()
  await has('About how many hours'); await p.fill('#bd-fact0', 'About 20'); await snap('5-facts'); await next()
  await has('2 of 2'); if ((await p.inputValue('#bd-title')) !== 'Family carer') throw new Error('family carer is not filled in'); await next(); await p.click('#bd-t1'); await next(); await next(); await has('Anything else you’ve done?'); await snap('6-more')
  // Close the tab halfway: it is all still there.
  await p.waitForTimeout(300); await p.reload(); await has('Anything else you’ve done?'); await has('Food delivery driver'); await next()
  await p.click('text=+ Year 12'); await p.fill('#bd-where0', 'North High'); await snap('7-study'); await next(); await p.click('text=Driver licence'); await snap('8-tickets'); await next(); await p.click('text=Email'); await snap('9-skills'); await next()
  await next(); await has('Add your name'); await p.fill('#bd-name', 'Sam Lee'); await p.fill('#bd-phone', '0400 111 222'); await snap('10-you'); await next(); await has('That’s everything we need'); await snap('11-check')
  await p.click('#bd-finish'); await p.waitForSelector('.ra-pages img'); await has('Get the Word file: $1'); await fits(); await p.waitForTimeout(400); await p.locator('.screen.docs').screenshot({ path: `${shots}/build-12-resume.png` })
  const sent = await (await p.request.get(base + '/__materials')).text(); if (!sent.includes('Cooked and served meals') || !sent.includes('About 20') || sent.includes('Kept track of medication')) throw new Error('wrong notes sent: ' + sent)
  if (await p.evaluate(() => /JORDAN|12 years/.test(document.body.innerText))) throw new Error('the words of the resume are on the page')
  await p.click('text=Make it bigger to read'); await fits(); await p.click('text=Fit to screen')
  await p.fill('#ra-reply', 'Mention I work weekends'); await p.click('text=Change it'); await p.waitForFunction(() => document.querySelectorAll('.ra-pages').length === 2)
})
await visit('pay-resume', async ({ p, shot, fits, has }) => {
  await toWriter(p, 'resume'); await p.click('[data-path="have"]'); await p.click('text=/^Or paste it/'); await p.fill('#res-text', RESUME); await fits(); await card(p, 'pay-resume-1-form')
  await p.click('text=Make my resume, free'); await p.waitForSelector('.ra-pages img'); await p.waitForTimeout(300); await p.locator('.pass-card').scrollIntoViewIfNeeded(); await shot('2-draft')
  await p.click('text=Get the Word file: $1'); await p.waitForURL(/__stripe\?doc=/); const pay = p.url().replace('__stripe', '__paid') + '&late=1'
  await p.evaluate(() => sessionStorage.clear()) // what they made must come from their account, not this tab
  await p.goto(pay); await has('Your payment is coming through'); await p.waitForTimeout(300); if (await p.$('text=Get the Word file: $1')) throw new Error('asks them to pay twice'); await p.waitForSelector('.ra-pages img'); await fits(); await p.locator('.pass-card').scrollIntoViewIfNeeded(); await shot('3-pending')
  await p.request.get(base + '/__settle'); await p.click('text=Check again'); await p.waitForSelector('text=Download Word file'); if (await p.$('.pass-card')) throw new Error('still asks them to pay'); await fits(); await p.waitForTimeout(500); await shot('4-word')
  await p.reload(); await p.waitForSelector('.ra-pages img'); await p.click('text=Get my Word file'); await p.waitForSelector('text=Download Word file')
  await p.click('text=Back to the writer'); await has('Open one to change it'); const v = await p.inputValue('#res-job'); if (!v.includes('Harbour')) throw new Error('the job ad was lost')
})
await visit('pay-trial', async ({ p, shot, fits, has }) => {
  await toWriter(p, 'cover'); await p.click('text=Start 7 days free, then $25 a month'); await p.waitForSelector('#keep-name'); await has('Start my free 7 days'); await p.waitForTimeout(300); await fits(); await shot('1-form')
  await p.fill('#keep-name', 'V'); await p.fill('#keep-email', 'trial@example.com'); await p.click('.keep-form .btn-primary'); await p.waitForURL(/__stripe\?demo=.+/)
})
await visit('this-is-me', async ({ p, has }) => {
  const sent = []; p.on('request', r => { if (/event|google|facebook/.test(r.url())) sent.push(r.url()) })
  let body; p.on('request', r => { if (r.url().endsWith('/api/newpage/demo') && r.postDataJSON()?.action === 'start') body = r.postDataJSON() })
  await p.goto(base + '/try/index.html?me=on'); await has('your visits here aren’t counted'); await p.click('[data-need="job"]'); await p.click('[data-part="apply"]'); await inChat(p)
  if (body?.source?.me !== true) throw new Error('the chat is not marked'); if (sent.some(u => !/fonts/.test(u))) throw new Error('counted: ' + sent)
})
await visit('try-other', async ({ p, shot, fits, has, say }) => {
  await p.goto(base + '/try/index.html'); await p.click('[data-need="other"]'); await inChat(p); await say('one'); await say('two'); if (await p.$('#save-email')) throw new Error('email asked too early')
  await say('three'); await has('Keep what you’ve started')
  await p.request.get(base + '/__expire'); await p.reload(); await has('Carry on with Skaiy'); await fits(); await shot('6-ended')
  await p.fill('#keep-name', 'V'); await p.fill('#keep-email', 'visitor@example.com'); await p.click('text=Start my free 7 days'); await p.waitForURL(/__stripe\?demo=.+/)
})
await visit('quiz-else', async ({ p, shot, fits, has }) => { await p.goto(base + '/dwl/quiz/index.html'); await p.click('.answer:nth-child(5)'); await has('Tell Skaiy in your own words'); await fits(); await shot('1'); await p.click('text=Talk to Skaiy'); await p.waitForURL(/\/app/); await p.waitForSelector('.demo-screen') })
console.log('errors:', errors.length ? errors : 'none'); await b.close(); process.exit(failed || errors.length ? 1 : 0)
