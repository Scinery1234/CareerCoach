// The admin's "Check the system" button, over the real Python Word file builders. The builders look
// members up, and this check has no member, so it once called a working builder broken.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import http from 'node:http'
import jwt from 'jsonwebtoken'
import { fakeSupabase } from './helpers/fake-supabase.js'

Object.assign(process.env, { JWT_SECRET: 'health-test', SUPABASE_URL: 'http://x', SUPABASE_SERVICE_KEY: 'k', SUPABASE_ANON_KEY: 'k' })
delete process.env.ANTHROPIC_API_KEY // so the AI part of the check never leaves this machine
globalThis.__fakeSupabase = fakeSupabase({})
const { default: health } = await import('../api/newpage/health.js')

const python = process.env.PYTHON || 'python3'
const hasDocx = spawnSync(python, ['-c', 'import docx, PIL, pypdf, anthropic']).status === 0
const SERVE = `
import importlib.util, json, sys
from http.server import ThreadingHTTPServer
mods = {}
for n in ('docx', 'resume'):
    spec = importlib.util.spec_from_file_location('np_' + n, 'api/newpage/' + n + '.py'); mods[n] = importlib.util.module_from_spec(spec); spec.loader.exec_module(mods[n])
    mods[n].member_access = lambda mid: (False, 'Please sign in again.')  # nobody is found
class H(mods['docx'].handler):
    def do_POST(self): mods[self.path.rsplit('/', 1)[1]].handler.do_POST(self)
    def log_message(self, *a): pass
s = ThreadingHTTPServer(('127.0.0.1', 0), H); print(s.server_port, flush=True); s.serve_forever()`

async function run(host) {
  const out = {}
  const res = { status(c) { out.code = c; return res }, json(b) { out.body = b; return res }, end() { return res } }
  await health({ method: 'POST', headers: { host, authorization: `Bearer ${jwt.sign({ admin: true, role: 'admin' }, process.env.JWT_SECRET)}` } }, res)
  return Object.fromEntries(out.body.results.map(r => [r.name, r]))
}
const names = ['Resume Word file', 'Cover letter Word file']

test('the system check gets a real Word file from both builders', { skip: !hasDocx && 'needs the packages in requirements.txt' }, async () => {
  const py = spawn(python, ['-c', SERVE], { cwd: new URL('../', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    const port = String(await new Promise((resolve, reject) => { py.stdout.once('data', resolve); py.once('exit', c => reject(new Error('python stopped: ' + c))) })).trim()
    const r = await run(`127.0.0.1:${port}`)
    for (const n of names) { assert.equal(r[n].ok, true, r[n].detail); assert.match(r[n].detail, /Built a test (resume|letter) \([1-9]\d* KB\)/) }
  } finally { py.kill() }
})

test('a builder that is down is reported, with what it said', async () => {
  const s = http.createServer((q, a) => { a.writeHead(500, { 'content-type': 'application/json' }); a.end('{"error":"The test letter failed: no fonts"}') })
  await new Promise(r => s.listen(0, '127.0.0.1', r))
  try {
    const r = await run(`127.0.0.1:${s.address().port}`)
    for (const n of names) { assert.equal(r[n].ok, false); assert.match(r[n].detail, /HTTP 500: The test letter failed: no fonts/) }
  } finally { s.close() }
})
