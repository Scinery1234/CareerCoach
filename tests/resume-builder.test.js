// Building a resume with no resume to start from: only what they typed or ticked reaches the writer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newBuild, buildText } from '../app/build.js'
import { cleanTasks, cleanRole, tasksPrompt } from '../lib/newpage-resume-tasks.js'

const role = o => ({ kind: 'casual', title: 'Food delivery driver', place: '', from: '', to: '', ideas: [], did: [], own: '', qs: [], as: [], ...o })

test('ticked and typed answers are in the notes; suggestions they left alone are not', () => {
  const B = newBuild('Warehouse worker'); B.you = { name: 'Sam Lee', place: 'Geelong, VIC', phone: '0400 111 222', email: '' }
  B.roles.push(role({ from: '2023', ideas: ['Delivered meals on time', 'Trained new drivers'], did: ['Delivered meals on time'], own: 'Kept my own books', qs: ['How many a night?', 'Any awards?'], as: ['About 20', ''] }))
  B.study.push({ level: 'Year 12', what: '', where: 'North High', year: '2015' }); B.tickets.push('Driver licence')
  const t = buildText(B)
  for (const x of ['Sam Lee', '0400 111 222', 'Delivered meals on time', 'Kept my own books', 'How many a night? About 20', '2023 to Present', 'Year 12, North High, finished 2015', 'Driver licence']) assert.ok(t.includes(x), x)
  for (const x of ['Trained new drivers', 'Any awards?', 'undefined', 'null', 'false', 'no paid work']) assert.ok(!t.includes(x), x)
})

test('with no jobs and no study it says so, so the writer does not ask or make it up', () => {
  const B = newBuild(''); B.you.name = 'Ari'; B.you.email = 'a@example.com'
  const t = buildText(B); assert.match(t, /no paid work to list\. Do not ask/); assert.match(t, /no study to list/); assert.ok(t.length >= 80)
})

test('suggested tasks are tidied, and too few is a failure, not a blank screen', () => {
  const o = cleanTasks({ tasks: ['Served customers.', 'Served customers', 'Opened the shop', 'Counted the till', '', 7], questions: ['How many a day?', 'How long?', 'Third?'] })
  assert.deepEqual(o, { tasks: ['Served customers', 'Opened the shop', 'Counted the till'], questions: ['How many a day?', 'How long?'] })
  assert.throws(() => cleanTasks({ tasks: ['One thing only'] }))
  assert.match(tasksPrompt(cleanRole({ kind: 'nope', title: ' Barista ', target: 'Cafe manager' })), /<role>Barista<\/role>\n<kind>a paid job/)
})
