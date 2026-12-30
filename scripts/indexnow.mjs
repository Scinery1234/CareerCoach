// Tells Bing and the other IndexNow search engines about every page in both sitemaps.
// Run it after a deploy that adds or changes public pages:  node scripts/indexnow.mjs
// Add --dry to see what would be sent. Google doesn't take part in IndexNow; it reads the sitemaps.
// The key is public by design: the file /<key>.txt on each site proves the sites are ours.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const KEY = 'a5a84e844c93d0c7e8b1208732a7f2d2'

export function payloads() {
  const urls = ['sitemap.xml', 'dwl/sitemap.xml'].flatMap(f => [...readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]))
  // One list per address: a site can only send its own pages, and the program has its own.
  return [...new Set(urls.map(u => new URL(u).origin))].map(origin => ({
    host: new URL(origin).host, key: KEY, keyLocation: `${origin}/${KEY}.txt`, urlList: urls.filter(u => new URL(u).origin === origin)
  }))
}

async function main() {
  const dry = process.argv.includes('--dry')
  for (const p of payloads()) {
    if (dry) { console.log(JSON.stringify(p, null, 2)); continue }
    // The search engines check the key file, so don't ask them to before it is live.
    const live = await fetch(p.keyLocation)
    if (!live.ok || (await live.text()).trim() !== KEY) { console.error(`${p.host}: the key file isn't live yet (${live.status}). Deploy first.`); process.exitCode = 1; continue }
    const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(p) })
    console.log(`${p.host}: ${p.urlList.length} pages sent, answer ${r.status}`)
    if (!r.ok) process.exitCode = 1
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
