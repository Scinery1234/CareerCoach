// The daily Ads and Usage summary: per-site numbers, Meta campaigns split by name, and a key that only reads the report.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildReport } from '../lib/daily-report.js'
import { campaignBrand, tidyCampaigns, metaAdsYesterday } from '../lib/meta-ads.js'
import { signReportKey, verifyReportKey } from '../lib/report-key.js'
import { verifyToken } from '../lib/auth.js'

const NOW = Date.UTC(2027, 1, 15, 20) // 16 Feb 2027, 7am Sydney
const ago = h => new Date(NOW - h * 36e5).toISOString()
const rows = {
  events: [
    { session_id: 'a', event: 'view', utm_source: 'meta', utm_campaign: 'dwl_test', created_at: ago(3) },
    { session_id: 'a', event: 'result', created_at: ago(3) },
    { session_id: 'b', event: 'view', created_at: ago(30) }
  ],
  leads: [{ id: 1, source: { brand: 'dwl', utm_source: 'meta', utm_campaign: 'dwl_test' }, created_at: ago(3) }],
  members: [
    { id: 'm1', name: 'Ana', email: 'ana@x.co', brand: 'dwl', source: 'tools', status: 'active', created_at: ago(2), last_login_at: ago(1) },
    { id: 'm2', name: 'Ben', email: 'ben@x.co', brand: 'aicc', source: 'tools', status: 'active', created_at: ago(100), last_login_at: ago(5) }
  ],
  payments: [{ kind: 'tools_month', member_id: 'm2', amount_cents: 2500, created_at: ago(4) }],
  bookings: [],
  messages: [{ member_id: 'm2', role: 'user', created_at: ago(2) }, { member_id: 'm2', role: 'user', created_at: ago(26) }],
  scholarships: [],
  subscriptions: []
}

test('splits the last 24 hours by site', () => {
  const r = buildReport({ now: NOW, rows })
  const [dwl, aicc] = r.sites
  assert.equal(dwl.brand, 'dwl'); assert.equal(aicc.brand, 'aicc')
  assert.equal(dwl.usage.newMembers.n, 1)
  assert.equal(dwl.usage.quizResults.n, 1)
  assert.equal(dwl.ads.onSite.metaVisits, 1)
  assert.equal(dwl.ads.onSite.metaLeads, 1)
  assert.equal(aicc.usage.revenueCents.n, 2500)
  assert.equal(aicc.usage.skaiyMessages.n, 1)
  assert.equal(aicc.usage.skaiyMessages.prev, 1)
  assert.equal(aicc.usage.quizResults, null)
  assert.equal(dwl.ads.meta, null)
  assert.match(r.warnings.join(' '), /META_ADS_TOKEN/)
  assert.match(r.text, /== Do With Life ==/)
  assert.match(r.text, /== AI Career Coach ==/)
  assert.match(r.text, /Revenue: \$25/)
})

test('Meta campaigns: brand from the name, spend and pixel results', () => {
  assert.equal(campaignBrand('DWL | Quiz | Broad'), 'dwl')
  assert.equal(campaignBrand('Do With Life retarget'), 'dwl')
  assert.equal(campaignBrand('AICC trial'), 'aicc')
  assert.equal(campaignBrand('Brand awareness'), 'other')
  const c = tidyCampaigns([{ campaign_name: 'DWL quiz', spend: '12.34', impressions: '1000', inline_link_clicks: '40', actions: [{ action_type: 'offsite_conversion.fb_pixel_lead', value: '3' }, { action_type: 'lead', value: '3' }] }])
  assert.deepEqual(c[0], { campaign: 'DWL quiz', brand: 'dwl', spendCents: 1234, currency: null, impressions: 1000, clicks: 40, leads: 3, trials: 0 })
  const ads = { connected: true, campaigns: [...c, ...tidyCampaigns([{ campaign_name: 'Mystery', spend: '1' }])] }
  const r = buildReport({ now: NOW, rows, ads })
  assert.equal(r.sites[0].ads.meta.spendCents, 1234)
  assert.equal(r.sites[1].ads.meta.spendCents, 0)
  assert.match(r.text, /Meta spend \$12\.34 .* 3 leads .* \$4\.11 per lead/)
  assert.match(r.warnings.join(' '), /Mystery/)
})

test('Meta: not connected without a token; an error is reported, not thrown', async () => {
  assert.deepEqual(await metaAdsYesterday({ env: {} }), { connected: false, campaigns: [] })
  const bad = await metaAdsYesterday({ env: { META_ADS_TOKEN: 't', META_AD_ACCOUNT_ID: '123' }, fetchFn: async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'Invalid token' } }) }) })
  assert.match(bad.error, /Invalid token/)
  let url
  await metaAdsYesterday({ env: { META_ADS_TOKEN: 't', META_AD_ACCOUNT_ID: '123' }, fetchFn: async u => { url = u; return { ok: true, json: async () => ({ data: [] }) } } })
  assert.match(url, /act_123\/insights\?level=campaign&date_preset=yesterday/)
})

test('a report key reads the report but is not an admin token', () => {
  process.env.JWT_SECRET ||= 'test-secret'
  const key = signReportKey()
  assert.equal(verifyReportKey(`Bearer ${key}`), true)
  assert.equal(verifyToken(key), null)
  assert.equal(verifyReportKey(`Bearer nonsense`), false)
  assert.equal(verifyReportKey(undefined), false)
})

test('your own accounts are left out of the report', () => {
  const mine = { ...rows, members: [...rows.members.map(m => m.id === 'm2' ? { ...m, stripe_subscription_id: 'sub_me' } : m)], subscriptions: [{ id: 'sub_me', status: 'past_due', created: 1, metadata: { kind: 'newpage_tools', brand: 'aicc' }, items: { data: [] } }] }
  const all = buildReport({ now: NOW, rows: mine })
  assert.equal(all.sites[1].usage.revenueCents.n, 2500)
  assert.match(all.text, /Ben: membership payment failed/)
  const r = buildReport({ now: NOW, rows: mine, excludeEmails: [' BEN@x.co '] })
  assert.equal(r.sites[1].usage.revenueCents.n, 0)
  assert.equal(r.sites[1].usage.skaiyMessages.n, 0)
  assert.doesNotMatch(r.text, /Ben/)
  assert.equal(r.sites[0].usage.newMembers.n, 1)
})
