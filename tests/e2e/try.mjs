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
  const ctx = await b.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, extraHTTPHeaders: { 'x-forwarded-for': label } }); const p = await ctx.newPage(); p.setDefaultTimeout(8000)
  await p.route(/fonts\.g|facebook|_vercel/, r => r.abort())
  p.on('pageerror', e => errors.push(`[${label}] ` + e.message))
  p.on('response', r => { if (r.status() >= 400 && !(label === 'try-other' && r.status() === 403) && r.url().includes('/api/')) errors.push(`[${label}] ${r.status()} ${r.url()}`) })
  const shot = n => p.screenshot({ path: `${shots}/${label}-${n}.png` })
  const fits = async () => { const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 376) throw new Error('page is wider than the phone: ' + w) }
  const has = async t => { await p.waitForFunction(x => document.body.innerText.includes(x), t, { timeout: 8000 }).catch(() => { throw new Error('missing: ' + t) }) }
  const say = async t => { const n = await p.locator('.msg.assistant').count(); await p.fill('#coach-box', t); await p.click('#coach-send'); await p.waitForFunction(k => document.querySelectorAll('.msg.assistant:not(.typing)').length > k && !document.querySelector('.typing'), n, { timeout: 8000 }) }
  try { await fn({ p, shot, fits, has, say }); console.log('ok   ' + label) } catch (e) { failed++; console.log(`FAIL ${label}: ${e.message.split('\n')[0]}`); await shot('fail').catch(() => {}) }
  await ctx.close()
}
const lastBottom = (p, sel) => p.$$eval(sel, els => els.at(-1).getBoundingClientRect().bottom)
const tools = { start: 'Your first-step card', job: 'A resume for a job you want', direction: 'Find your direction', recover: 'Rest is part of the work', other: null }
for (const [need, card] of Object.entries(tools)) await visit('try-' + need, async ({ p, shot, fits, has, say }) => {
  await p.goto(base + '/try/index.html?utm_content=p1'); await fits()
  const y = await lastBottom(p, '.need'); if (y > 600) throw new Error('answers fall below the fold: ' + y)
  await shot('1-page'); await p.click(`[data-need="${need}"]`); await p.waitForURL(/\/app/); await p.waitForSelector('.demo-screen')
  await fits(); await shot('2-chat')
  const seen = await p.evaluate(() => { const q = [...document.querySelectorAll('.msg.assistant, .starters')].at(-1).getBoundingClientRect(), d = document.querySelector('.demo-dock').getBoundingClientRect(); return q.bottom <= d.top + 2 && document.querySelector('.msg').getBoundingClientRect().top >= 0 }); if (!seen) throw new Error('Skaiy’s question or its replies are cut off')
  if (await p.$('.next-card')) throw new Error('a card shows before they have said anything')
  await say('Applying for jobs'); if (card) await has(card); await fits(); await p.waitForTimeout(200); await shot('3-tool')
  if (need === 'start') {
    await p.click('.next-card .btn'); await has('The 15-minute rule'); await p.fill('#sc-first', 'Open a new email'); await p.fill('#sc-when', 'Tomorrow 7:30'); await p.click('.step-card .btn'); await has('Saved in your planner'); await fits(); await shot('4-card')
  }
  if (need === 'job' || need === 'direction') { await p.click('.next-card .btn'); await p.waitForFunction(() => /#tools\/(resume|compass)/.test(location.hash)); await p.waitForTimeout(400); await fits(); await shot('4-in-tool'); if (await p.isVisible('text=Skip')) await p.click('text=Skip'); await p.click('#tabbar .tab >> text=Skaiy'); await p.waitForSelector('.demo-screen') }
  await say('two'); if (await p.$('#save-email')) throw new Error('email asked too early')
  await say('three'); await has('Keep what you’ve started'); await fits()
  await p.fill('#save-email', 'visitor@example.com'); await p.locator('#save-email').scrollIntoViewIfNeeded(); await shot('5-email'); await p.click('text=Email me my link'); await has('Check your email')
  const mail = await (await p.request.get(base + '/__mail')).json()
  const link = mail.html.match(/href="([^"]*\/app\?t=[^"]+)"/)[1].replace(/&amp;/g, '&')
  await p.evaluate(() => localStorage.clear()); await p.goto(link); await has('three')
  if (need !== 'other') return
  await p.request.get(base + '/__expire'); await p.reload(); await has('Carry on with Skaiy'); await fits(); await shot('6-ended')
  await p.fill('#keep-name', 'V'); await p.fill('#keep-email', 'visitor@example.com'); await p.click('text=Start my free 7 days'); await p.waitForURL(/__stripe\?demo=.+/)
})
const names = { 1: 'Unstick', 2: 'Launch', 3: 'Explore', 4: 'Recharge' }
for (const [n, name] of Object.entries(names)) await visit('quiz-' + name, async ({ p, shot, fits, has }) => {
  await p.goto(base + '/dwl/quiz/index.html'); await fits(); await p.waitForSelector('.answer')
  const y = await lastBottom(p, '.answer'); if (y > 640) throw new Error('answers fall below the fold: ' + y)
  await shot('1-page'); await p.click(`.answer:nth-child(${n})`); await has('Your starting point'); await has(name); await fits(); await p.waitForTimeout(400); await shot('2-result')
  await p.click('text=Send my free 4-week plan'); await has('Add your email'); await p.fill('#dwl-email', `q${n}@example.com`); await p.click('text=Send my free 4-week plan'); await has('Your plan is on its way'); await fits(); await shot('3-sent')
})
await visit('quiz-else', async ({ p, shot, fits, has }) => { await p.goto(base + '/dwl/quiz/index.html'); await p.click('.answer:nth-child(5)'); await has('Tell Skaiy in your own words'); await fits(); await shot('1'); await p.click('text=Talk to Skaiy'); await p.waitForURL(/\/app/); await p.waitForSelector('.demo-screen') })
console.log('errors:', errors.length ? errors : 'none'); await b.close(); process.exit(failed || errors.length ? 1 : 0)
