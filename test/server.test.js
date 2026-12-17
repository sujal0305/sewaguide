// Run with:  node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server/server.js');

const root = path.join(__dirname, '..');

async function startServer() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sewaguide-server-'));
  const server = createServer({
    webRoot: path.join(root, 'web'),
    contentDir: path.join(root, 'content'),
    dataDir,
    engineFile: path.join(root, 'src', 'core', 'engine.js'),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const stop = () => new Promise((resolve) => {
    server.close(() => {
      fs.rmSync(dataDir, { recursive: true, force: true });
      resolve();
    });
    server.closeAllConnections(); // do not wait for idle keep-alive connections
  });
  return { base, dataDir, stop };
}

function post(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('health check works', async () => {
  const { base, stop } = await startServer();
  const response = await fetch(base + '/api/health');
  assert.strictEqual(response.status, 200);
  assert.deepStrictEqual(await response.json(), { status: 'ok' });
  await stop();
});

test('the service list and one service are public content', async () => {
  const { base, stop } = await startServer();

  const list = await (await fetch(base + '/api/services')).json();
  assert.ok(list.some((s) => s.id === 'sample-service'));

  const service = await (await fetch(base + '/api/services/sample-service')).json();
  assert.strictEqual(service.id, 'sample-service');
  assert.ok(Array.isArray(service.documents));
  await stop();
});

test('an unknown or badly named service is not found', async () => {
  const { base, stop } = await startServer();
  assert.strictEqual((await fetch(base + '/api/services/does-not-exist')).status, 404);
  assert.strictEqual((await fetch(base + '/api/services/UPPER')).status, 404);
  await stop();
});

test('the website and the shared engine are served', async () => {
  const { base, stop } = await startServer();

  const page = await fetch(base + '/');
  assert.strictEqual(page.status, 200);
  assert.ok((await page.text()).includes('SewaGuide'));

  const engine = await fetch(base + '/shared/engine.js');
  assert.strictEqual(engine.status, 200);
  assert.ok((await engine.text()).includes('buildChecklist'));
  await stop();
});

test('files outside the web folder cannot be read', async () => {
  const { base, stop } = await startServer();
  for (const url of ['/../package.json', '/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json']) {
    const response = await fetch(base + url);
    const text = await response.text();
    assert.notStrictEqual(response.status, 200, url);
    assert.ok(!text.includes('"name": "sewaguide"'), url);
  }
  await stop();
});

test('security headers are sent', async () => {
  const { base, stop } = await startServer();
  const response = await fetch(base + '/');
  assert.ok(response.headers.get('content-security-policy').includes("default-src 'self'"));
  assert.strictEqual(response.headers.get('x-content-type-options'), 'nosniff');
  assert.strictEqual(response.headers.get('referrer-policy'), 'no-referrer');
  await stop();
});

test('a problem report stores only the service and the comment', async () => {
  const { base, dataDir, stop } = await startServer();
  const response = await post(base + '/api/report', { serviceId: 'sample-service', comment: 'Fee looks old' });
  assert.strictEqual(response.status, 201);

  const lines = fs.readFileSync(path.join(dataDir, 'reports.jsonl'), 'utf8').trim().split('\n');
  assert.strictEqual(lines.length, 1);
  const saved = JSON.parse(lines[0]);
  assert.deepStrictEqual(Object.keys(saved).sort(), ['comment', 'serviceId', 'time']);
  assert.strictEqual(saved.comment, 'Fee looks old');
  await stop();
});

test('bad reports are refused', async () => {
  const { base, stop } = await startServer();
  assert.strictEqual((await post(base + '/api/report', { serviceId: 'sample-service', comment: '' })).status, 400);
  assert.strictEqual((await post(base + '/api/report', { serviceId: 'sample-service', comment: 'x'.repeat(501) })).status, 400);
  assert.strictEqual((await post(base + '/api/report', { serviceId: '../etc', comment: 'hi' })).status, 400);
  assert.strictEqual((await post(base + '/api/report', 'not json')).status, 400);
  assert.strictEqual((await post(base + '/api/report', { serviceId: 'sample-service', comment: 'y'.repeat(5000) })).status, 400);
  await stop();
});
