// A member's emails follow the site they use, and the task and session emails carry their brand.
import test from 'node:test'
import assert from 'node:assert/strict'
import { siteOfReq, followSite } from '../lib/newpage-emails.js'

const req = host => ({ headers: { host } })
const fakeDb = () => { const ups = []; return { ups, from: () => ({ update: v => ({ eq: (k, id) => { ups.push({ id, ...v }); return Promise.resolve({ error: null }) } }) }) } }

test('only the two live sites count, never a preview or localhost', () => {
  assert.equal(siteOfReq(req('dowithlife.com')), 'dwl')
  assert.equal(siteOfReq(req('www.dowithlife.com')), 'dwl')
  assert.equal(siteOfReq(req('aicareercoach.net')), 'aicc')
  assert.equal(siteOfReq(req('career-coach-abc.vercel.app')), null)
  assert.equal(siteOfReq(req('localhost:3000')), null)
})

test('using Do With Life moves an AI Career Coach member to Do With Life emails, once', async () => {
  const db = fakeDb()
  const m = await followSite(db, { id: 'm1', brand: 'aicc', source: 'tools' }, req('dowithlife.com'))
  assert.equal(m.brand, 'dwl'); assert.deepEqual(db.ups, [{ id: 'm1', brand: 'dwl' }])
  await followSite(db, m, req('dowithlife.com'))
  assert.equal(db.ups.length, 1, 'no write when it already matches')
  await followSite(db, m, req('career-coach-x.vercel.app'))
  assert.equal(db.ups.length, 1, 'a preview never changes it')
  await followSite(db, { id: 'd1', brand: 'aicc', source: 'demo' }, req('dowithlife.com'))
  assert.equal(db.ups.length, 1, 'demos are left alone')
})
