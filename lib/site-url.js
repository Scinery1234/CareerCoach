// The address of each site, for links in emails and for where Stripe sends people back.
// NEXT_PUBLIC_URL is AI Career Coach's address. If it is ever set to Do With Life's by mistake it is
// ignored: people who paid on one site were being sent back to the other, signed out of their work.
const AICC = 'https://aicareercoach.net'
export const DWL_URL = 'https://dowithlife.com'
export const aiccUrl = () => {
  const u = String(process.env.NEXT_PUBLIC_URL || '').trim().replace(/\/+$/, '')
  return u && !/(^|[./])dowithlife\.com$/i.test(u) ? u : AICC
}
export const siteUrl = brand => (brand === 'dwl' ? DWL_URL : aiccUrl())
// The exact address the visitor is on, www or not, so what this browser is holding is still there
// when they come back. null for anything that isn't one of the two live sites.
export function originOf(req) {
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim().split(':')[0].toLowerCase()
  return /^(www\.)?(dowithlife\.com|aicareercoach\.net)$/.test(host) ? `https://${host}` : null
}
