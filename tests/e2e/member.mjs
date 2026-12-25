// A new member from the join page to signing out, on both brands, at a phone and a computer width: the things a
// person does that the unit tests can't see. Start the server first:
//   node tests/e2e/server.mjs &   then   node tests/e2e/member.mjs
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const HOSTS = { aicc: 'http://www.aicareercoach.net:4173', dwl: 'http://dowithlife.com:4173' } // both names answer from this machine
const b = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP *:4173 127.0.0.1:4173'] })
let failed = 0; const errors = []

async function run(brand, phone) {
  const base = HOSTS[brand], label = `${brand}-${phone ? 'phone' : 'computer'}`, mail = label + '@example.com'
  const ctx = await b.newContext({ viewport: phone ? { width: 375, height: 740 } : { width: 1280, height: 850 }, hasTouch: phone, isMobile: phone, extraHTTPHeaders: { 'x-forwarded-for': label } })
  const p = await ctx.newPage(); p.setDefaultTimeout(8000)
  await p.route(/fonts\.g|_vercel|facebook|googletag/, r => r.abort())
  p.on('pageerror', e => errors.push(`[${label}] ${e.message}`))
  const text = () => p.evaluate(() => document.body.innerText)
  const has = t => p.waitForFunction(x => document.body?.innerText.includes(x), t).catch(() => { throw new Error('missing: ' + t) })
  const here = u => u.replace(/^https?:\/\/[^/]+/, base) // the stub Stripe and the emails point at other addresses
  const go = async (tab, tool) => { await p.evaluate(([a, c]) => window.__npCtx.go(a, c), [tab, tool]); await p.waitForTimeout(450); const s = p.locator('.ob-wrap.open .ob-skip'); if (await s.count()) { await s.click(); await p.waitForTimeout(300) } }
  const step = async (name, fn) => {
    try {
      await fn()
      if (brand === 'dwl' && /AI Career Coach/.test(await text()) && !/privacy|terms/.test(p.url())) throw new Error('says AI Career Coach')
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) throw new Error('wider than the screen by ' + over)
      console.log(`ok   [${label}] ${name}`)
    } catch (e) { failed++; console.log(`FAIL [${label}] ${name}: ${e.message.split('\n')[0]}`) }
  }
  const start = async () => { await p.goto(base + '/join/index.html'); await p.fill('#j-name', 'Alex Taylor'); await p.fill('#j-email', mail); await p.click('#j-submit') }

  await step('join, pay, and land in the app signed in', async () => { await start(); await p.waitForURL(/__stripe/); await p.goto(here(p.url())); await p.click('#pay'); await p.waitForSelector('#done-go:not([hidden])'); await p.click('#done-go'); await p.waitForSelector('.ob-skip'); await go('today'); await has('Hi Alex') })
  await step('a new note is blank, and typing during a slow save is kept', async () => {
    await go('tools', 'notes'); await p.click('text=New note'); await p.waitForSelector('#note-body')
    if (await p.inputValue('#note-title') + await p.inputValue('#note-body')) throw new Error('a new note has text in it: ' + await p.inputValue('#note-body'))
    let slow = true
    await p.route('**/api/newpage/app', async r => { if (slow && /note_save/.test(r.request().postData() || '')) { slow = false; await new Promise(z => setTimeout(z, 900)) } await r.continue() })
    await p.locator('#note-body').pressSequentially('first '); await p.waitForTimeout(1200); await p.locator('#note-body').pressSequentially('second'); await p.waitForTimeout(2200); await p.unroute('**/api/newpage/app')
    await p.reload(); await p.waitForSelector('.note-item'); await p.click('.note-item'); const v = await p.inputValue('#note-body'); if (v !== 'first second') throw new Error('saved: ' + v)
  })
  await step('a date typed on the keyboard is the date they typed', async () => {
    await go('tools', 'planner'); await p.fill('#pl-title', 'Buy boots'); const d = p.locator('.plan-add input[type=date]'); await d.click({ position: { x: 14, y: 14 } }); await p.keyboard.type('12302026', { delay: 40 })
    if (await d.inputValue() !== '2026-12-30') throw new Error(await d.inputValue())
    await p.locator('.plan-add input[type=time]').fill('09:30'); if (!await p.locator('.plan-add select').first().isVisible()) throw new Error('no length'); await p.click('text="Add task"'); await has('09:30–10:00')
  })
  await step('a first step changed after seeing step 10 reaches the planner as changed', async () => {
    await p.evaluate(async () => { const c = window.__npCtx, { data } = await c.call('/api/newpage/app', { action: 'tool_get', tool: 'compass' }); await c.call('/api/newpage/app', { action: 'tool_save', tool: 'compass', data: { ...data, step: 8, values: ['Calm', 'Care', 'Fun', 'Family', 'Learning'], ideas: ['Trainer'], first: 'Trainer', actions: ['Call Jo', 'Call Sam', 'Call Kim'] } }) })
    await p.reload(); await p.waitForSelector('#tabbar .tab'); await go('tools', 'compass'); await p.waitForSelector('#cp-a-0'); await p.click('#cp-next'); await has('Put it in your planner'); await p.click('.cp-footer >> text=Back')
    await p.fill('#cp-a-0', 'Write to Jo'); await p.click('#cp-next'); await p.click('text=Add to my planner'); await p.click('text=Open the planner'); await has('Write to Jo'); if (/Call Jo/.test(await text())) throw new Error('the old wording is there')
  })
  await step('pasted work history can be saved', async () => { await go('tools', 'context'); await p.fill('#cx-resume', 'Nurse at Bayside, 2018 to 2024.'); await p.click('#cx-resume-save'); await has('Resume saved') })
  await step('Back and Forward move between screens', async () => {
    await go('today'); await go('tools'); await go('tools', 'planner'); await p.goBack(); await has('Career Direction Report'); await p.goBack(); await has('Hi Alex'); await p.goForward(); await p.goForward(); await p.waitForSelector('#pl-title')
  })
  await step('the check-in says what’s missing, stops once it isn’t, and saves', async () => {
    await go('me'); await p.click('text=Save my check-in'); await has('Please answer all eight'); const q = p.locator('form.card .chip', { hasText: 'Mostly like me' }); for (let i = 0; i < 8; i++) await q.nth(i).click()
    if (/Please answer all eight/.test(await text())) throw new Error('the error stayed'); await p.click('text=Save my check-in'); await has('Back to today')
  })
  await step('sign out, and back in from the email', async () => {
    await p.click('#signout'); await p.fill('input[type=email]', mail); await p.keyboard.press('Enter'); await p.waitForTimeout(600)
    const m = (await (await fetch('http://localhost:4173/__mails')).json()).filter(x => [x.to].flat().includes(mail)).at(-1); if (brand === 'dwl' && /AI Career Coach/.test(m.subject + m.html)) throw new Error('the email is from the other brand')
    await p.goto(here(m.html.match(/href="([^"]*\?t=[^"]+)"/)[1].replace(/&amp;/g, '&'))); await has('Hi Alex')
  })
  await step('joining twice with the same email is stopped before Stripe', async () => { await start(); await has('You already have a membership') })
  await step('the privacy page and terms name each site once', async () => { for (const u of ['privacy', 'terms']) { await p.goto(`${base}/${u}/index.html`); await p.waitForTimeout(200); const t = await p.innerText('[data-both-brands]'); if (!/AI Career Coach/.test(t) || !/Do With Life/.test(t)) throw new Error(u + ': ' + t.slice(0, 90)) } })
  await ctx.close()
}
await Promise.all([['aicc', true], ['aicc', false], ['dwl', true], ['dwl', false]].map(a => run(...a)))
console.log('\nerrors:', errors.length ? errors : 'none')
await b.close()
process.exit(failed || errors.length ? 1 : 0)
