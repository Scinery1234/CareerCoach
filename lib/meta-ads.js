// Yesterday's Meta ad results, per campaign, for the daily report. Optional: only runs when
// META_ADS_TOKEN (a read-only Marketing API token with ads_read) and META_AD_ACCOUNT_ID
// (one or more ad account ids, comma separated, with or without "act_") are set.
const GRAPH = 'https://graph.facebook.com/v21.0'

// Which site a campaign is for, from its name. Name campaigns with "DWL" or "AICC" to be sure.
export function campaignBrand(name = '') {
  const n = String(name).toLowerCase()
  if (/\bdwl\b|dwl_|do ?with ?life/.test(n)) return 'dwl'
  if (/\baicc\b|aicc_|career/.test(n)) return 'aicc'
  return 'other'
}

const count = (actions, re) => (actions || []).filter(a => re.test(a.action_type)).reduce((t, a) => t + Number(a.value || 0), 0)

// Graph API rows in, one tidy row per campaign out.
export function tidyCampaigns(rows = []) {
  return rows.map(r => ({
    campaign: r.campaign_name || 'Unnamed campaign',
    brand: campaignBrand(r.campaign_name),
    spendCents: Math.round(Number(r.spend || 0) * 100),
    currency: r.account_currency || null,
    impressions: Number(r.impressions || 0),
    clicks: Number(r.inline_link_clicks || r.clicks || 0),
    leads: Math.max(count(r.actions, /^lead$/), count(r.actions, /fb_pixel_lead$/)),
    trials: Math.max(count(r.actions, /^start_trial_total$/), count(r.actions, /fb_pixel_start_trial$/))
  }))
}

export async function metaAdsYesterday({ fetchFn = fetch, env = process.env } = {}) {
  const token = env.META_ADS_TOKEN
  const accounts = String(env.META_AD_ACCOUNT_ID || '').split(',').map(s => s.trim()).filter(Boolean)
  if (!token || !accounts.length) return { connected: false, campaigns: [] }
  const campaigns = []
  try {
    for (const a of accounts) {
      const id = a.startsWith('act_') ? a : `act_${a}`
      const url = `${GRAPH}/${id}/insights?level=campaign&date_preset=yesterday&fields=campaign_name,spend,impressions,clicks,inline_link_clicks,actions,account_currency&limit=200`
      const r = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } })
      const body = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(body?.error?.message || `Meta answered ${r.status}`)
      campaigns.push(...tidyCampaigns(body.data))
    }
    return { connected: true, campaigns }
  } catch (err) {
    console.error('Meta ads failed:', err.message)
    return { connected: true, campaigns, error: `Couldn’t read Meta ads: ${err.message}` }
  }
}
