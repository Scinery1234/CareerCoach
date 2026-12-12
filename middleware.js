// Do With Life: one codebase, switched by domain. On dowithlife.com, the homepage and the
// quiz are the Do With Life pages in dwl/. Sign-up, sign-in and the app are the shared pages,
// shown in Do With Life colours by /brand.js. Only the admin lives on aicareercoach.net.
// Every other domain (aicareercoach.net) passes straight through.
//
// This is Routing Middleware rather than vercel.json rewrites because it runs before files
// are matched: a vercel.json rewrite can never replace the root index.html.
import { rewrite, next } from '@vercel/functions'

const DWL_HOST = /^(www\.)?dowithlife\.com$/i
const APP = 'https://aicareercoach.net'
const PAGES = { '/': '/dwl', '/quiz': '/dwl/quiz' }
const TO_APP = /^\/admin(\/.*)?$/

export const config = {
  matcher: ['/', '/quiz', '/admin/:path*']
}

// Where a request should go: { rewrite: path } for a DWL page, { redirect: url } for the
// admin on aicareercoach.net, or null to leave it alone. Separate from the handler so it can be tested.
export function route(url) {
  if (!DWL_HOST.test(url.hostname)) return null
  if (PAGES[url.pathname]) return { rewrite: PAGES[url.pathname] }
  if (TO_APP.test(url.pathname)) {
    const to = new URL(url.pathname + url.search, APP)
    if (!to.searchParams.has('ref')) to.searchParams.set('ref', 'dowithlife')
    return { redirect: to.toString() }
  }
  return null
}

export default function middleware(request) {
  const url = new URL(request.url)
  const r = route(url)
  if (r?.rewrite) return rewrite(new URL(r.rewrite + url.search, url))
  if (r?.redirect) return Response.redirect(r.redirect, 307)
  return next()
}
