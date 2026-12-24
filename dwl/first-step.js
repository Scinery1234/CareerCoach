// The free first step of the Compass, on "What should I do with my life?": pick five values, say
// which matters most, see three directions worth a look. Nothing is sent or saved until they
// choose to open the Compass, which starts the same free 24 hours the quiz does.
import { h } from '/app/ui.js'
import { VALUES, VALUE_COUNT, directionsForValues } from '/content/values.js'
import { adSource, createChat, openChat } from '/try/start.js'

const root = document.getElementById('first-step')
const S = { picked: [], phase: 'pick', busy: false, error: '' }
const track = (name, p) => window.track?.(name, p)

function draw(moved) {
  root.replaceChildren(...screens[S.phase]())
  if (moved) {
    const t = root.querySelector('h2')
    t.tabIndex = -1
    t.focus({ preventScroll: true })
    root.scrollIntoView({ block: 'start' })
  }
}
const go = phase => { S.phase = phase; S.error = ''; draw(true) }

function toggle(v) {
  S.picked = S.picked.includes(v) ? S.picked.filter(x => x !== v) : [...S.picked, v]
  if (S.picked.length === 1) track('FirstStepStart')
  draw()
  root.querySelector(`[data-v="${v}"]`)?.focus({ preventScroll: true })
}

async function openCompass() {
  S.busy = true; S.error = ''; draw()
  try {
    const session = await createChat('direction', { ...adSource(), values: S.picked })
    track('FirstStepCompass')
    openChat(session, 'tools/compass')
  } catch (e) { S.busy = false; S.error = e.message; draw() }
}

const screens = {
  pick: () => {
    const left = VALUE_COUNT - S.picked.length
    return [
      h('p', { class: 'label' }, 'Free · 2 minutes · no sign-up'),
      h('h2', {}, 'Start here: what matters most to you?'),
      h('p', { class: 'muted' }, 'Tap the five that feel most like you. Go on instinct. There are no right answers.'),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Pick five values' }, VALUES.map(v => {
        const on = S.picked.includes(v)
        return h('button', { class: 'chip', type: 'button', 'data-v': v, 'aria-pressed': String(on), disabled: !on && left === 0, onclick: () => toggle(v) }, v)
      })),
      h('button', { class: 'btn btn-main', type: 'button', disabled: left > 0, onclick: () => go('top') }, left ? `Pick ${left} more` : 'Next')
    ]
  },
  top: () => [
    h('p', { class: 'label' }, 'One more question'),
    h('h2', {}, 'If you could only keep one, which would it be?'),
    h('p', { class: 'muted' }, 'This one counts the most.'),
    h('div', { class: 'answers', role: 'group', 'aria-label': 'Your top value' }, S.picked.map(v => h('button', { class: 'answer', type: 'button', onclick: () => {
      S.picked = [v, ...S.picked.filter(x => x !== v)]
      track('FirstStepDone')
      go('result')
    } }, v))),
    h('button', { class: 'link-btn', type: 'button', onclick: () => go('pick') }, '← Change my five')
  ],
  result: () => {
    const [top, ...rest] = S.picked
    return [
      h('p', { class: 'label' }, 'Your top value'),
      h('h2', {}, top),
      h('p', {}, `Then ${rest.slice(0, -1).join(', ')} and ${rest.at(-1)}. For any path you’re considering, ask: would an ordinary week have more of these in it, or less?`),
      h('h3', {}, 'Three directions worth a look'),
      h('div', { class: 'dirs' }, directionsForValues(S.picked).map(d => h('div', { class: 'dir' }, h('b', {}, d.title), h('span', {}, d.text), h('small', {}, 'Could make room for: ' + d.fits.join(', '))))),
      h('p', { class: 'muted small' }, 'These are ideas to test, not a verdict. They come from your values alone. The full Compass adds your strengths, what you need from work and your own ideas.'),
      S.error && h('p', { class: 'error', role: 'alert' }, S.error),
      h('div', { class: 'actions' }, h('button', { class: 'btn btn-main', type: 'button', disabled: S.busy, onclick: openCompass }, S.busy ? 'Opening the Compass…' : 'Carry on in the Compass, free for 24 hours')),
      h('p', { class: 'small muted' }, 'No sign-up or card. Your five values and these ideas come with you. Our team may read free chats to improve Skaiy, and we delete them after 90 days. ', h('a', { href: '/privacy' }, 'Privacy')),
      h('button', { class: 'link-btn', type: 'button', onclick: () => go('pick') }, '← Change my five')
    ].filter(Boolean)
  }
}
draw()
