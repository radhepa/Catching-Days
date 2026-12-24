'use strict';
// The two little local servers, run for real on a spare port with a copy of nothing but themselves.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const python = ['python3', 'python'].find(p => spawnSync(p, ['--version']).status === 0);
const freePort = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

function ask(port, method, p, { headers = {}, body } = {}) {
  return new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers }, res => {
      let t = ''; res.on('data', c => { t += c; }); res.on('end', () => ok({ status: res.statusCode, text: t }));
    });
    r.on('error', no); r.end(body);
  });
}

for (const [name, cmd, file] of [['server.js', process.execPath, 'server.js'], ['server.py', python, 'server.py']]) {
  test(name, { skip: !cmd && 'no Python here' }, async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-server-'));
    fs.copyFileSync(path.join(ROOT, file), path.join(dir, file));
    const port = await freePort(), child = spawn(cmd, [file, String(port)], { cwd: dir, stdio: 'ignore' });
    t.after(() => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
    for (let i = 0; i < 60; i++) { try { await ask(port, 'GET', '/none'); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }

    const data = JSON.stringify({ sessions: [], assignments: [] });
    assert.equal((await ask(port, 'GET', '/focus-data.json')).status, 404, 'no save file yet');
    assert.equal((await ask(port, 'POST', '/focus-data.json', { body: data })).status, 200);
    assert.equal((await ask(port, 'GET', '/focus-data.json')).text, data);
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.tmp')), [], 'no leftovers beside the file');

    const from = o => ({ headers: { Origin: o }, body: '{}' });
    assert.equal((await ask(port, 'POST', '/focus-data.json', from(`http://localhost:${port}`))).status, 200);
    assert.equal((await ask(port, 'POST', '/focus-data.json', from('https://evil.example'))).status, 403, 'another website');
    assert.equal((await ask(port, 'GET', '/focus-data.json', { headers: { Host: 'evil.example' } })).status, 403, 'another name for this computer');
    for (const p of ['/../x.json', '/a/b.json', '/server.js']) assert.equal((await ask(port, 'POST', p, { body: '{}' })).status, 400, p);

    await ask(port, 'GET', '/%').catch(() => {});
    assert.equal((await ask(port, 'GET', '/focus-data.json')).status, 200, 'still answering after a malformed address');
  });
}
