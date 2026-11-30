import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createProxy, isPublicAddress, resolveDestination } from './proxy.mjs';

test('denies internal, metadata, mapped IPv4, multicast, reserved and loopback addresses', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '172.16.1.1', '192.168.1.1', '169.254.169.254', '0.0.0.0', '::1', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1', '224.0.0.1', '100.64.0.1', '192.0.0.1', 'bad']) {
    assert.equal(isPublicAddress(address), false, address);
  }
  assert.equal(isPublicAddress('93.184.216.34'), true);
});

test('rejects mixed DNS answers and pins a validated public IP', async () => {
  await assert.rejects(resolveDestination('https://rebind.example/', null, async () => [
    { address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 },
  ]));
  const destination = await resolveDestination('https://public.example/', null, async () => [{ address: '93.184.216.34', family: 4 }]);
  assert.equal(destination.address, '93.184.216.34');
  await assert.rejects(resolveDestination('https://user:pass@public.example/'));
  await assert.rejects(resolveDestination('http://127.1/'));
  await assert.rejects(resolveDestination('file:///etc/passwd'));
  await assert.rejects(resolveDestination('https://public.example:5432/'));
});

test('local exception is exact origin and proxy rejects redirected private destinations', async (t) => {
  const fixture = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }).end();
    } else res.end('fixture');
  });
  fixture.listen(0, '127.0.0.1'); await once(fixture, 'listening');
  t.after(() => fixture.close());
  const fixtureOrigin = `http://127.0.0.1:${fixture.address().port}`;
  const proxy = createProxy({ fixtureOrigin });
  proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
  t.after(() => proxy.close());
  const request = (path) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: proxy.address().port, path }, (res) => {
      let body = ''; res.on('data', (data) => body += data); res.on('end', () => resolve({ status: res.statusCode, body, ...(res.headers.location ? { location: res.headers.location } : {}) }));
    }).on('error', reject);
  });
  assert.deepEqual(await request(fixtureOrigin), { status: 200, body: 'fixture' });
  assert.equal((await request('http://169.254.169.254/latest/meta-data/')).status, 403);
  assert.equal((await request('http://127.0.0.1:5432/')).status, 403);
  const redirected = await request(`${fixtureOrigin}/redirect`);
  assert.equal(redirected.status, 302);
  assert.equal((await request(redirected.location)).status, 403);
  await assert.rejects(resolveDestination(`http://localhost:${fixture.address().port}/`, fixtureOrigin));
});

test('absolute request deadline stops slow trickles rather than resetting per chunk', async (t) => {
  const fixture = http.createServer((_req, res) => {
    res.writeHead(200);
    res.write('first');
    const interval = setInterval(() => res.write('.'), 10);
    res.on('close', () => clearInterval(interval));
  });
  fixture.listen(0, '127.0.0.1'); await once(fixture, 'listening');
  t.after(() => fixture.close());
  const proxy = createProxy({ fixtureOrigin: `http://127.0.0.1:${fixture.address().port}`, timeout: 80 });
  proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
  t.after(() => proxy.close());
  const started = Date.now();
  await new Promise((resolve, reject) => {
    const request = http.get({ host: '127.0.0.1', port: proxy.address().port, path: `http://127.0.0.1:${fixture.address().port}` }, (res) => {
      res.resume();
      res.on('close', resolve);
      res.on('error', () => {});
    });
    request.on('error', reject);
  });
  assert.ok(Date.now() - started < 1000);
});

test('DNS resolution is covered by the request deadline', async (t) => {
  const proxy = createProxy({ resolver: async () => new Promise(() => {}), timeout: 50 });
  proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
  t.after(() => proxy.close());
  await assert.rejects(new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: proxy.address().port, path: 'http://never-resolves.example/' }, resolve).on('error', reject);
  }), { code: 'ECONNRESET' });
});
