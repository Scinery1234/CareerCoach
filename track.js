// Ad conversion tracking. Put your IDs here and the tags load; leave them empty and nothing
// loads. Events: 'cta' when a start button is pressed, 'start_trial' on the thank-you page, and
// 'Purchase' when the $1 for a resume or cover letter has come through.
// Google Ads conversions: set ga4 to your GA4 id and import the GA4 events into Google Ads,
// or set gadsLabel to 'AW-XXXXXXXX/yyyyyyy' to fire a conversion directly.
// Google Analytics 4 runs on every public page of both sites (aicareercoach.net and dowithlife.com);
// each hit carries `brand` (dwl or aicc), and GA's hostname splits the two as well.
window.ACC = window.ACC || { ga4: 'G-5MZ4MWCVXR', meta: '518822054055645', gadsLabel: '' }
;(function () {
  const A = window.ACC
  // "This is me": open any page with ?me=on once on each of your devices (and each site) and
  // nothing from that browser is counted: no Google Analytics, no Meta Pixel, no quiz tracking.
  // ?me=off counts it again. Stored in this browser only (localStorage 'acc_me').
  const meParam = new URLSearchParams(location.search).get('me')
  try {
    if (meParam === 'on') localStorage.setItem('acc_me', '1')
    if (meParam === 'off') localStorage.removeItem('acc_me')
  } catch {}
  let isMe = false
  try { isMe = localStorage.getItem('acc_me') === '1' } catch {}
  if (meParam === 'on' || meParam === 'off') {
    const note = () => {
      const d = document.createElement('div')
      d.setAttribute('role', 'status')
      d.textContent = isMe ? 'This browser is you: your visits here aren’t counted.' : 'This browser is counted again.'
      d.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#15203B;color:#fff;padding:12px 18px;border-radius:12px;font:15px/1.4 system-ui,sans-serif;z-index:99999;box-shadow:0 6px 24px rgba(0,0,0,.25)'
      document.body.append(d)
      setTimeout(() => d.remove(), 5000)
    }
    if (document.body) note(); else document.addEventListener('DOMContentLoaded', note)
  }
  // Vercel's page counter loads by itself, so tell it to send nothing.
  if (isMe) { window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments) }; window.va('beforeSend', () => null) }
  if (isMe) { window.ACC_ME = true; window.track = function () {}; return }
  const add = (src, cb) => { const s = document.createElement('script'); s.async = true; s.src = src; s.onload = cb; document.head.append(s) }
  const brand = /(^|\.)dowithlife\.com$/i.test(location.hostname) ? 'dwl' : 'aicc'
  // The page address sent to Google keeps only campaign tags. Email links can carry sign-in
  // tokens and other private values, and those must never leave the site.
  const KEEP = /^(utm_[a-z]+|v|ref|gclid|fbclid)$/
  const clean = new URL(location.href)
  for (const k of [...clean.searchParams.keys()]) if (!KEEP.test(k)) clean.searchParams.delete(k)
  clean.hash = ''
  if (A.ga4 || A.gadsLabel) {
    window.dataLayer = window.dataLayer || []
    window.gtag = function () { window.dataLayer.push(arguments) }
    gtag('js', new Date())
    gtag('set', { brand })
    if (A.ga4) gtag('config', A.ga4, { page_location: clean.toString(), brand })
    if (A.gadsLabel) gtag('config', A.gadsLabel.split('/')[0])
    add('https://www.googletagmanager.com/gtag/js?id=' + (A.ga4 || A.gadsLabel.split('/')[0]))
  }
  if (A.meta) {
    !(function (f, b, e, v, n, t) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; f._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = true; t.src = v
      // Meta's script reads the page address itself, so it waits until any sign-in link or checkout id has
      // been taken out of it. On a page that keeps one, it never loads.
      const go = () => (/[?&](t|sid|token)=/.test(f.location.search) ? setTimeout(go, 300) : b.head.append(t))
      go() })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
    fbq('set', 'autoConfig', false, A.meta) // only the events below: no button labels or page details
    fbq('init', A.meta); fbq('track', 'PageView')
  }
  const META_STANDARD = new Set(['InitiateCheckout', 'StartTrial', 'Lead', 'Purchase', 'CompleteRegistration', 'Subscribe', 'Contact', 'Schedule', 'ViewContent'])
  // Which ad angle brought them, kept for the thank-you page.
  const v = new URLSearchParams(location.search).get('v')
  if (v) { try { sessionStorage.setItem('acc_v', v) } catch {} }
  window.track = function (name, params = {}) {
    let variant = v; try { variant = variant || sessionStorage.getItem('acc_v') } catch {}
    const p = { ...params, variant: variant || 'default', brand }
    if (window.gtag) {
      gtag('event', name === 'cta' ? 'begin_checkout' : name === 'start_trial' || name === 'Purchase' ? 'purchase' : name, p)
      if (A.gadsLabel && name === 'start_trial') gtag('event', 'conversion', { send_to: A.gadsLabel, value: p.value || 0, currency: p.currency || 'AUD' })
    }
    if (window.fbq) {
      const fbName = name === 'cta' ? 'InitiateCheckout' : name === 'start_trial' ? 'StartTrial' : name
      // Meta's own event names go through 'track'; our own (such as QuizStart) through 'trackCustom'.
      fbq(META_STANDARD.has(fbName) ? 'track' : 'trackCustom', fbName, p)
    }
  }
  // A trial or a payment, counted once per checkout, so a reload doesn't count it twice. The checkout
  // id stays in this browser; it is never sent.
  window.trackSale = function (sid, name, params) {
    try {
      const seen = JSON.parse(localStorage.getItem('acc_sales') || '[]')
      if (seen.includes(sid)) return
      localStorage.setItem('acc_sales', JSON.stringify([...seen, sid].slice(-20)))
    } catch { /* private mode: count it */ }
    window.track(name, params)
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-track]')
    if (a) window.track(a.dataset.track, { place: a.dataset.place || '' })
  })
})()
