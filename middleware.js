// Do With Life: one codebase, switched by domain. On dowithlife.com, the homepage and the
// quiz are the Do With Life pages in dwl/. Sign-up, sign-in and the app are the shared pages,
// shown in Do With Life colours by /brand.js. Only the admin lives on aicareercoach.net.
// Every other domain (aicareercoach.net) passes straight through.
//
// The four-week program has its own address, program.dowithlife.com. Only that page and the one its
// ads open (/start, not for search engines) live there: joining, signing in and everything else it links to goes to dowithlife.com, so people
// stay signed in to one place. dowithlife.com/program sends people to it.
//
// Search engines need one address per page, so this also:
// - sends the public pages on www.dowithlife.com to dowithlife.com (the app and sign-up stay
//   put, so nobody signed in on www is signed out);
// - sends the raw /dwl paths on aicareercoach.net to dowithlife.com. Not on dowithlife.com
//   itself, where / is served from /dwl: a redirect there could loop. Its canonical link covers it;
// - answers 404 for /lib, which is server code and has no business being a public file.
//
// This is Routing Middleware rather than vercel.json rewrites because it runs before files
// are matched: a vercel.json rewrite can never replace the root index.html.
import { rewrite, next } from '@vercel/functions'

const DWL_HOME = 'https://dowithlife.com'
const PROGRAM_HOME = 'https://program.dowithlife.com/'
const PROGRAM_HOST = /^program\.dowithlife\.com$/i
const AICC_HOST = /^(www\.)?aicareercoach\.net$/i
const DWL_HOST = /^(www\.)?dowithlife\.com$/i
const APP = 'https://aicareercoach.net'
const PAGES = { '/': '/dwl', '/quiz': '/dwl/quiz', '/compass': '/dwl/compass', '/program': '/dwl/program', '/what-should-i-do-with-my-life': '/dwl/what-should-i-do-with-my-life', '/guides': '/dwl/guides',
  '/guides/what-are-my-values': '/dwl/guides/what-are-my-values', '/guides/career-decision-not-sure': '/dwl/guides/career-decision-not-sure', '/guides/should-i-change-careers': '/dwl/guides/should-i-change-careers', '/guides/burnout-or-wrong-job': '/dwl/guides/burnout-or-wrong-job',
  '/robots.txt': '/dwl/robots.txt', '/sitemap.xml': '/dwl/sitemap.xml' }
const RAW = Object.fromEntries(Object.entries(PAGES).filter(([p]) => !p.includes('.')).map(([p, file]) => [file, p]))
const ONE_ADDRESS = new Set(['/', '/quiz', '/book', '/privacy', '/terms', ...Object.keys(PAGES).filter(p => !p.includes('.'))])
const PREVIEW = /^\/(guides|compass|program|what-should-i-do-with-my-life)(\/|$)/
// Every page on the matcher below is sent from program.dowithlife.com to dowithlife.com, except these.
const ON_PROGRAM = { '/': '/dwl/program', '/start': '/dwl/program/start', '/robots.txt': '/dwl/robots.txt' }
const TO_APP = /^\/admin(\/.*)?$/

export const config = {
  matcher: ['/', '/start', '/dwl/program/start', '/guides/:path*', '/dwl/guides/:path*', '/quiz', '/compass', '/program', '/join', '/app', '/what-should-i-do-with-my-life', '/dwl/compass', '/dwl/program', '/dwl/what-should-i-do-with-my-life', '/admin/:path*', '/book', '/privacy', '/terms', '/robots.txt', '/sitemap.xml', '/dwl', '/dwl/quiz', '/lib/:path*']
}

// Where a request should go: { rewrite: path } for a DWL page, { redirect: url } for the
// admin on aicareercoach.net, { moved: url } for a page whose real address is elsewhere,
// { gone: true } for a file that isn't public, or null to leave it alone. Separate from the handler so it can be tested.
export function route(url) {
  if (/^\/lib(\/|$)/.test(url.pathname)) return { gone: true }
  if (PROGRAM_HOST.test(url.hostname)) {
    if (ON_PROGRAM[url.pathname]) return { rewrite: ON_PROGRAM[url.pathname] }
    // The page's own file is left alone: / is served from it, so a redirect there could loop. So are plain files.
    if (url.pathname === '/dwl/program' || url.pathname === '/dwl/program/start' || (/\.\w+$/.test(url.pathname) && url.pathname !== '/sitemap.xml')) return null
    return { redirect: url.pathname === '/program' ? PROGRAM_HOME + url.search : DWL_HOME + url.pathname + url.search }
  }
  const dwl = DWL_HOST.test(url.hostname)
  const raw = RAW[url.pathname.replace(/\/$/, '')]
  if ((dwl && url.pathname === '/program') || (raw === '/program' && AICC_HOST.test(url.hostname))) return { moved: PROGRAM_HOME + url.search }
  if (raw && AICC_HOST.test(url.hostname)) return { moved: DWL_HOME + raw + url.search }
  // On a preview there is no dowithlife.com, so its own pages answer here too and their links work.
  if (/\.vercel\.app$/i.test(url.hostname) && PREVIEW.test(url.pathname) && PAGES[url.pathname]) return { rewrite: PAGES[url.pathname] }
  if (!dwl) return null
  if (/^www\./i.test(url.hostname) && ONE_ADDRESS.has(url.pathname)) return { moved: DWL_HOME + url.pathname + url.search }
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
  if (r?.gone) return new Response('Not found', { status: 404 })
  if (r?.moved) return Response.redirect(r.moved, 308)
  if (r?.redirect) return Response.redirect(r.redirect, 307)
  return next()
}
