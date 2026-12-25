// The two pages the ads open, on a phone: /try (AI Career Coach) and /dwl/quiz (one question). Both take an
// answer, one small step and an email, then open the free kit. Start the server first:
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
  await p.route(/fonts\.g|googletagmanager|google-analytics|facebook|_vercel/, r => r.abort())
  p.on('pageerror', e => errors.push(`[${label}] ` + e.message))
  p.on('response', r => { if (r.status() >= 400 && !(label === 'demo-door' && r.status() === 403) && !(label === 'pay-cover' && r.status() === 500 && r.url().includes('/docx')) && r.url().includes('/api/')) errors.push(`[${label}] ${r.status()} ${r.url()}`) })
  const shot = n => p.screenshot({ path: `${shots}/${label}-${n}.png` })
  const fits = async () => { const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 376) throw new Error('page is wider than the phone: ' + w) }
  const has = async t => { await p.waitForFunction(x => document.body?.innerText.includes(x), t, { timeout: 8000 }).catch(() => { throw new Error('missing: ' + t) }) }
  const say = async t => { const n = await p.locator('.msg.assistant').count(); await p.fill('#coach-box', t); await p.click('#coach-send'); await p.waitForFunction(k => document.querySelectorAll('.msg.assistant:not(.typing)').length > k && !document.querySelector('.typing'), n, { timeout: 8000 }) }
  try { await fn({ p, shot, fits, has, say }); console.log('ok   ' + label) } catch (e) { failed++; console.log(`FAIL ${label}: ${e.message.split('\n')[0]}`); await shot('fail').catch(() => {}) }
  await ctx.close()
}
const lastBottom = (p, sel) => p.$$eval(sel, els => els.at(-1).getBoundingClientRect().bottom)
const inChat = async (p, name) => { await p.waitForURL(/\/app/); await p.waitForSelector('.demo-screen'); if (name) await p.waitForFunction(n => document.querySelector('.demobar').innerText.includes(n), name) }
const uncut = async p => { if (!(await p.evaluate(() => { const q = [...document.querySelectorAll('.msg.assistant, .starters, .rate')].at(-1).getBoundingClientRect(), d = document.querySelector('.demo-dock').getBoundingClientRect(); return q.bottom <= d.top + 2 && document.querySelector('.msg').getBoundingClientRect().top >= 0 }))) throw new Error('Skaiy’s question or its replies are cut off') }
const mailsTo = async (p, to) => (await (await p.request.get(base + '/__mails')).json()).filter(m => [m.to].flat().includes(to))
// The email screen: the box and its button are on the first phone screen, and an answer comes before anything opens.
const giveEmail = async ({ p, shot, fits, has }, to, { title, first, button = 'Open my kit' }) => {
  await has(title); await has('Where should we send it?'); { const top = await p.$eval('.s-kit li.mine', x => x.innerText); if (!top.includes(first) || top.includes('“”')) throw new Error('the first row says: ' + top) } await fits(); await p.waitForTimeout(250); await shot('3-email')
  const y = await p.$eval('.s-email .s-btn', x => x.getBoundingClientRect().bottom); if (y > 640) throw new Error('the button falls below the fold: ' + y)
  if (await p.evaluate(() => /Two more|1:1|call with/i.test(document.querySelector('.step').innerText))) throw new Error('promises something else')
  await p.fill('#s-email', 'nope'); await p.click('text=' + button); await has('doesn’t look right'); await p.fill('#s-email', to); await p.click('text=' + button)
}
const kitMail = async (p, to, ...words) => { const m = (await mailsTo(p, to)).at(-1); if (!m) throw new Error('no kit email'); for (const w of ['4-week plan', 'tools/compass', '#coach', ...words]) if (!m.html.includes(w)) throw new Error('not in the kit email: ' + w); return m }
const linkIn = (m, where) => m.html.match(new RegExp(`href="([^"]*/app\\?t=[^"]+#${where})"`))[1].replace(/&amp;/g, '&').replace(/^https?:\/\/[^/]+/, base) // never the live site
const AD = 'Operations Manager at Harbour Community. You will run several projects at once, keep stakeholders informed, and report on budgets each month. Essential: budget reporting.'
// Every path from both pages.
for (const from of ['try', 'quiz']) {
  const quiz = from === 'quiz', nth = { start: 1, job: 2, direction: 3, recover: 4, other: 5 }
  // The quiz asks which part of the job hunt; the AI Career Coach page has a button for each.
  const open = async ({ p, shot, fits, has }, need, part) => {
    await p.goto(base + (quiz ? '/dwl/quiz/index.html' : '/try/index.html?utm_content=p1')); await fits()
    const sel = quiz ? `.answer:nth-child(${nth[need]}):not(#static-start *)` : `[data-need="${need}"]${part ? `[data-part="${part}"]` : ''}`; await p.waitForSelector(sel)
    const y = await lastBottom(p, quiz ? '.answer' : '.need'); if (y > 640) throw new Error('answers fall below the fold: ' + y)
    await shot('1-page'); await p.click(sel)
    if (quiz && part) { await has('Which part is hardest'); await fits(); await p.waitForTimeout(300); await shot('2-part'); const z = await lastBottom(p, '.s-choice'); if (z > 640) throw new Error('the parts fall below the fold: ' + z); await p.click(`[data-part="${part}"]`) }
  }
  await visit(from + '-start', async t => { const { p, shot, fits, has, say } = t, to = from + '@example.com'
    await open(t, 'start'); await has('keep not starting'); await fits(); await p.waitForTimeout(300); await shot('2-ask')
    await p.click('text=Messaging someone'); await giveEmail(t, to, { title: 'Your Get Moving Kit is ready', first: '“Messaging someone”' })
    // Their answer is already in the chat, and Skaiy has replied to it.
    await inChat(p, 'Action'); await p.waitForFunction(() => document.querySelectorAll('.msg.assistant:not(.typing)').length > 1 && !document.querySelector('.typing')); await has('Messaging someone'); await fits(); await shot('4-chat')
    if (await p.$('#save-email')) throw new Error('asks for the email twice')
    await say('Starting with someone I know'); await say('Not yet'); await has('In your kit'); await has('Open my Compass'); await fits(); await p.waitForTimeout(200); await shot('5-card')
    const m = await kitMail(p, to, 'Ten tactics when you can’t start')
    await p.evaluate(() => localStorage.clear()); await p.goto(linkIn(m, 'coach')); await has('Starting with someone I know')
    await p.reload(); await p.waitForTimeout(400); if ((await p.locator('.msg.user').allInnerTexts()).filter(x => x.includes('Messaging someone')).length !== 1) throw new Error('their answer was sent twice')
  })
  await visit(from + '-charge', async t => { const { p, shot, fits, has, say } = t
    await open(t, 'recover'); await has('13 11 14'); await fits(); await p.waitForTimeout(300); await shot('2-support'); if (await p.$('#s-email')) throw new Error('the support numbers must come before any email')
    await p.click('[data-focus="charge"]'); await has('Call Lifeline on 13 11 14'); await giveEmail(t, from + 'charge@example.com', { title: 'whenever you’re ready', first: 'Reducing the charge' }); await inChat(p, 'Reducing the charge'); await uncut(p); await fits(); await shot('4-chat')
    await p.click('.rate button:nth-child(9)'); await has('You can talk to a person now'); await p.waitForFunction(() => !document.querySelector('.typing')); await p.waitForTimeout(200); await shot('5-nine'); await fits(); if (!(await p.evaluate(() => { const b = document.querySelector('.support-box').getBoundingClientRect(); return b.top >= 0 && b.bottom <= document.querySelector('.demo-dock').getBoundingClientRect().top + 2 }))) throw new Error('the support numbers are cut off')
    await say('rate again'); await p.waitForSelector('.rate'); await p.click('.rate button:nth-child(5)'); await p.waitForFunction(() => !document.querySelector('.typing') && !document.querySelector('.rate')); await p.waitForTimeout(200); if (await p.$('text=In your kit')) throw new Error('a tool is pushed at someone recovering')
    if (await p.$$eval('.support-box', x => x.length) !== 1) throw new Error('support should show once, for the nine')
    await kitMail(p, from + 'charge@example.com', '13 11 14', 'Your energy audit')
  })
  await visit(from + '-cbt', async t => { const { p, shot, fits, has, say } = t
    await open(t, 'recover'); await p.click('[data-focus="cbt"]'); await giveEmail(t, from + 'cbt@example.com', { title: 'whenever you’re ready', first: 'A fairer thought' }); await inChat(p, 'CBT'); await uncut(p); await shot('4-chat')
    await say('I’ll never get hired again'); await say('I did get two interviews'); await has('A fairer version'); await fits(); await p.waitForTimeout(200); await shot('5-card')
  })
  for (const part of ['resume', 'cover']) await visit(`${from}-job-${part}`, async t => { const { p, shot, fits, has } = t, cover = part === 'cover', to = from + part + '@example.com'
    await open(t, 'job', part); if (quiz) { await p.click('text=Pick a different part'); await p.click(`[data-part="${part}"]`) } await p.waitForSelector('#s-ad'); await fits(); await p.waitForTimeout(300); await shot('2-paste')
    await p.fill('#s-ad', 'https://seek.com.au/job/1'); await p.click('text=Show me what they want'); await has('can’t open links')
    await p.fill('#s-ad', AD); await p.click('text=Show me what they want'); await giveEmail(t, to, { title: 'Your Job Move Kit is ready', first: 'What Harbour Community wants most' })
    await has('Budget reporting'); await has('on its way to ' + to); await fits(); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${from}-job-${part}-4-kit.png`, fullPage: true })
    if (!cover) { // not a good match: up to two more, and back to one they liked better, with no second email
      await p.click('text=Try another job (2 left)'); await has('Paste a different job ad'); await p.click('text=Go back to'); await has('What this employer wants most')
      for (const left of ['Try another job (2 left)', 'Try another job (1 left)']) { await p.click('text=' + left); if (await p.inputValue('#s-ad')) throw new Error('the last ad is still in the box'); await p.fill('#s-ad', AD); await p.click('text=Show me what they want'); await has('What this employer wants most') }
      await has('None of these feel right?'); await fits(); await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/${from}-job-${part}-4b-third.png`, fullPage: true }); await p.click('.s-other .s-link')
    }
    const m = await kitMail(p, to, 'Budget reporting', 'tools/' + part); if (!/Harbour Community wants most/.test(m.subject)) throw new Error('subject: ' + m.subject)
    await p.click(cover ? 'text=Write my cover letter for this job' : 'text=Build my resume for this job'); await p.waitForURL(new RegExp('#tools/' + part))
    if (!cover) { await has('Do you have a resume already?'); await fits(); await p.waitForTimeout(300); await shot('5-choice'); await p.click('[data-path="have"]') }
    await p.waitForFunction(() => [...document.querySelectorAll('textarea')].some(x => x.value.includes('Harbour')), null, { timeout: 8000 }).catch(() => { throw new Error('the ad did not carry over') }); await p.waitForTimeout(300); await fits(); await shot('5-tool')
  })
  await visit(from + '-job-noad', async t => { const { p, has } = t; await open(t, 'job', 'resume'); await p.click('text=No ad handy? Start without one'); await giveEmail(t, from + 'noad@example.com', { title: 'Your Job Move Kit is ready', first: 'The resume writer' }); await p.waitForURL(/#tools\/resume/); await has('Do you have a resume already?') })
  await visit(from + '-job-apply', async t => { const { p, shot, fits, has } = t
    await open(t, 'job', 'apply'); await has('hear nothing back?'); await p.waitForTimeout(300); await shot('2-ask'); await p.click('text=I’m not sending them'); await giveEmail(t, from + 'apply@example.com', { title: 'Your Job Move Kit is ready', first: 'I’m not sending them' }); await inChat(p); await p.waitForFunction(() => document.querySelectorAll('.msg.assistant:not(.typing)').length > 1 && !document.querySelector('.typing')); await fits(); await shot('4-chat'); if (await p.$('text=Write my resume')) throw new Error('the resume card should not show here')
  })
  await visit(from + '-job-interview', async t => { const { p, shot, fits, has } = t
    await open(t, 'job', 'interview'); await has('What job is the interview for'); await p.click('text=Get Skaiy’s answer'); await has('Write a few words first'); await p.fill('#s-say', 'Team leader at a council library'); await fits(); await shot('2-ask'); await p.click('text=Get Skaiy’s answer')
    await giveEmail(t, from + 'int@example.com', { title: 'Your Interview Kit is ready', first: 'Team leader at a council library' }); await inChat(p); await has('Team leader at a council library'); await fits(); await shot('4-chat'); if ((await kitMail(p, from + 'int@example.com', 'Interview questions')).html.includes('council library')) throw new Error('their words are in the email')
  })
  // "I don't know what I want" starts the Compass. We never name a direction or a job.
  await visit(from + '-direction', async t => { const { p, shot, fits, has } = t, to = from + 'dir@example.com'
    await open(t, 'direction'); await has('What matters most to you?'); for (const v of ['Balance', 'Learning', 'Family', 'Making a difference', 'Calm']) await p.click(`.s-pick >> text="${v}"`); await fits(); await p.waitForTimeout(300); await shot('2-values')
    { const y = await p.$eval('.step .s-btn', x => x.getBoundingClientRect().bottom); if (y > 640) throw new Error('the button falls below the fold: ' + y) }
    await p.click('.step .s-btn'); await giveEmail(t, to, { title: 'Your Compass Kit is ready', first: 'The Compass, steps 1 to 5', button: 'Open my Compass' })
    await p.waitForURL(/#tools\/compass/); await p.waitForSelector('.cp-body'); await p.waitForTimeout(700); await fits(); await shot('4-compass'); for (let n = 0; n < 5 && await p.$('text=Skip'); n++) { await p.click('text=Skip'); await p.waitForTimeout(300) } await has('5 of 10 chosen'); await shot('5-step1')
    if (await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), a = r('.sky-fab'), b = r('.cp-footer'); return a.bottom > b.top && a.left < b.right })) throw new Error('Skaiy’s button covers Next')
    const html = (await kitMail(p, to, 'Balance, Learning, Family, Making a difference and Calm')).html; if (/worth a look|Learning and development/.test(html)) throw new Error('the email suggests a direction')
    // Steps 1 to 5 in their own words, then the door to step 6.
    await has('steps 1 to 5 are free'); const next = async heading => { await p.click('#cp-next'); await has(heading) }
    await next('Put your values in order'); await next('Who are you?'); for (const v of ['a team leader', 'a parent', 'curious']) { await p.fill('#cp-iam', v); await p.press('#cp-iam', 'Enter') } await p.waitForTimeout(200); await shot('6-step2')
    await next('Put them in order'); await next('Your North Star'); await p.fill('#cp-north', 'To do work that helps families like mine, in a small team I like, and to be home in time for dinner most nights.')
    await next('What do you need from work?'); await p.fill('#cp-pay', '80000'); await p.fill('#cp-hours', '38'); await p.click('.chip >> text="Some"'); await p.click('.chip >> text="Don’t mind"')
    await next('Three groups'); for (const [k, vs] of Object.entries({ know: ['Rosters', 'Aged care', 'NDIS'], do: ['Train new staff', 'Write clearly', 'Calm people down'], love: ['Fair work', 'Older people', 'My town'] })) for (const v of vs) { await p.fill('#cp-s-' + k, v); await p.press('#cp-s-' + k, 'Enter') } await p.waitForTimeout(200); await shot('7-step5')
    await next('You’ve done the first half'); for (const w of ['Balance, Learning, Family', 'helps families like mine', 'Mix ideas', 'Career Direction Report', 'We’ll use ' + to, 'After 7 days it’s $25 a month']) await has(w)
    await fits(); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await shot('8-door'); await p.screenshot({ path: `${shots}/${from}-direction-8-door-all.png`, fullPage: true })
    await p.reload(); await has('You’ve done the first half')
    await p.click('.join-card .btn-primary'); await has('Add your name first'); await p.fill('#join-name', 'Sam Lee'); await p.click('.join-card .btn-primary'); await p.waitForURL(/__stripe\?demo=.+/); if (!p.url().includes(encodeURIComponent(to))) throw new Error('not the email they gave: ' + p.url())
    // Back from Stripe: signed in, the same Compass, step 6 open.
    await p.click('#pay'); await has('Carry on with step 6'); await has('Nothing has been charged, and you’re signed in.'); await p.waitForTimeout(200); await shot('9-joined'); await p.click('#done-go'); await p.waitForURL(/#tools\/compass/); await p.waitForSelector('.cp-body'); for (let n = 0; n < 8 && await p.$('text=Skip'); n++) { await p.click('text=Skip'); await p.waitForTimeout(300) } await has('Step 6 of 10'); if (await p.$('.join-card')) throw new Error('a member still sees the door'); await fits(); await shot('10-step6')
  })
  // Someone in danger gets the numbers straight away, and can go on with no email.
  await visit(from + '-crisis', async t => { const { p, shot, fits, has } = t
    await open(t, 'other'); await p.waitForSelector('#s-say'); await p.waitForTimeout(300); await shot('2-ask'); await p.fill('#s-say', 'I just want to die'); await p.click('text=Get Skaiy’s answer'); await has('Please talk to someone now'); await has('13 11 14'); if (await p.$('#s-email')) throw new Error('asks for an email'); await fits(); await p.waitForTimeout(300); await shot('3-support')
    await p.click('text=I’m safe right now'); await inChat(p); await has('findahelpline.com')
  })
}
// $1 for one document, start to finish: nothing is written before paying, and what they typed is still there after.
const RESUME = 'Sam Lee. Operations coordinator at Harbour Retail for four years. Ran the monthly budget for three sites and kept three teams informed.'
const toWriter = async (p, part) => {
  await p.goto(base + '/try/index.html'); await p.click(`[data-part="${part}"]`); await p.fill('#s-ad', AD); await p.click('text=Show me what they want'); await p.fill('#s-email', `writer-${part}@example.com`); await p.click('text=Open my kit')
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
  await p.goto(base + '/try/index.html?me=on'); await has('your visits here aren’t counted'); await p.click('[data-part="apply"]'); await p.click('text=A bit of both'); await p.fill('#s-email', 'me@example.com'); await p.click('text=Open my kit'); await inChat(p)
  if (body?.source?.me !== true) throw new Error('the chat is not marked'); if (sent.some(u => !/fonts/.test(u))) throw new Error('counted: ' + sent)
})
await visit('demo-door', async ({ p, shot, fits, has, say }) => {
  // The open front door (/demo) still starts a chat with no email, and offers to keep it after three replies.
  await p.goto(base + '/demo/index.html'); await p.click('#d-start'); await inChat(p); await say('one'); await say('two'); if (await p.$('#save-email')) throw new Error('email asked too early')
  await say('three'); await has('Keep what you’ve started'); await has('it stays open for 7 days'); await shot('4-offer'); await p.fill('#save-email', 'door@example.com'); await p.press('#save-email', 'Enter'); await has('Check your email'); await has('closes in 7 days')
  await p.request.get(base + '/__expire?email=door@example.com'); await p.reload(); await has('Carry on with Skaiy'); await fits(); await shot('6-ended')
  await p.fill('#keep-name', 'V'); await p.fill('#keep-email', 'visitor@example.com'); await p.click('text=Start my free 7 days'); await p.waitForURL(/__stripe\?demo=.+/)
})
await visit('quiz-else', async t => { const { p, shot, fits, has } = t
  await p.goto(base + '/dwl/quiz/index.html'); await p.click('.answer:nth-child(5)'); await has('What’s on your mind about work'); await fits(); await p.fill('#s-say', 'My team was cut and I don’t know what to do next'); await p.click('text=Get Skaiy’s answer')
  await giveEmail(t, 'else@example.com', { title: 'Your Next Step Kit is ready', first: 'My team was cut' }); await inChat(p); await has('My team was cut and I don’t know what to do next'); await kitMail(p, 'else@example.com', 'Scripts for hard work conversations') })
console.log('errors:', errors.length ? errors : 'none'); await b.close(); process.exit(failed || errors.length ? 1 : 0)
