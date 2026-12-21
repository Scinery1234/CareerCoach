// One app, two brands. On dowithlife.com the sign-up, sign-in and app pages are the same
// files as on aicareercoach.net, shown as Do With Life: its colours, fonts, logo and name.
// Loaded as a plain script early in <head>, so the page never flashes the other brand.
(function () {
  var dwl = /(^|\.)dowithlife\.com$/i.test(location.hostname) || /[?&]brand=dwl\b/.test(location.search)
  window.BRAND = dwl
    ? { id: 'dwl', name: 'Do With Life', by: '' }
    : { id: 'aicc', name: 'AI Career Coach', by: 'Do With Life' }
  if (!dwl) return

  var root = document.documentElement
  // Lines only AI Career Coach shows, such as "AI Career Coach is by Do With Life": on Do With Life
  // they would read "Do With Life is by Do With Life", so they are hidden before the page paints.
  var hide = document.createElement('style'); hide.textContent = '[data-aicc-only]{display:none!important}'
  document.head.appendChild(hide)
  root.setAttribute('data-brand', 'dwl')
  var head = document.head
  function link(rel, href, extra) { var l = document.createElement('link'); l.rel = rel; l.href = href; if (extra) for (var k in extra) l.setAttribute(k, extra[k]); head.appendChild(l) }
  link('stylesheet', 'https://fonts.googleapis.com/css2?family=Archivo:wght@600;800&family=Inter:wght@400;500;600;700&display=swap')
  link('stylesheet', '/dwl/app-theme.css')
  var icon = document.querySelector('link[rel="icon"]')
  if (icon) icon.href = '/dwl/favicon.svg'
  var theme = document.querySelector('meta[name="theme-color"]')
  if (theme) theme.content = '#FFFFFF'

  // The name, wherever the page or the app writes it (including text the app adds later).
  var FROM = /AI Career Coach/g, TO = 'Do With Life'
  function fixText(node) {
    if (node.nodeType === 3) { if (node.nodeValue.indexOf('AI Career Coach') > -1) node.nodeValue = node.nodeValue.replace(FROM, TO); return }
    if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE' || node.tagName === 'TEXTAREA') return
    ;['aria-label', 'title', 'placeholder', 'alt'].forEach(function (a) { var v = node.getAttribute(a); if (v && v.indexOf('AI Career Coach') > -1) node.setAttribute(a, v.replace(FROM, TO)) })
    for (var c = node.firstChild; c; c = c.nextSibling) fixText(c)
  }
  // The AI Career Coach page mark becomes the Do With Life compass.
  var MARK = '<svg data-dwl="1" width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#ff6a13"/><circle cx="16" cy="16" r="10" fill="none" stroke="#141210" stroke-width="3"/><path d="M20.5 11.5l-2.6 6.4-6.4 2.6 2.6-6.4z" fill="#141210"/></svg>'
  function fixLogo() {
    var marks = document.querySelectorAll('a.brand > svg:not([data-dwl]), span.brand > svg:not([data-dwl])') // already swapped marks are skipped, or the swap would set off the observer forever
    for (var i = 0; i < marks.length; i++) { var t = document.createElement('span'); t.innerHTML = MARK; marks[i].replaceWith(t.firstChild) }
  }
  function fixTitle() { if (document.title.indexOf('AI Career Coach') > -1) document.title = document.title.replace(FROM, TO) }

  function start() {
    fixTitle(); fixLogo(); fixText(document.body)
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i]
        if (m.type === 'characterData') fixText(m.target)
        else for (var j = 0; j < m.addedNodes.length; j++) fixText(m.addedNodes[j])
      }
      fixLogo()
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
    new MutationObserver(fixTitle).observe(document.querySelector('title') || head, { childList: true, characterData: true, subtree: true })
  }
  fixTitle()
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
