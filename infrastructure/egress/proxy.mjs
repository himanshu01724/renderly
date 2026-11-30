import http from 'node:http';
import net from 'node:net';
import { lookup } from 'node:dns/promises';
import { pathToFileURL } from 'node:url';
import ipaddr from 'ipaddr.js';

const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT = 45_000;
const PUBLIC_PORTS = new Set([80, 443]);

export function isPublicAddress(address) {
  try {
    const parsed = ipaddr.process(address);
    return parsed.range() === 'unicast';
  } catch { return false; }
}

// Resolve once, validate every answer, and connect to that literal address.
// A later DNS change therefore cannot redirect this connection to private space.
export async function resolveDestination(raw, fixtureOrigin, resolver = lookup) {
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error('Invalid destination');
  }
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  const fixture = fixtureOrigin && url.origin === new URL(fixtureOrigin).origin;
  if (!fixture && !PUBLIC_PORTS.has(port)) throw new Error('Port denied');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = net.isIP(hostname)
    ? [{ address: hostname, family: net.isIP(hostname) }]
    : await resolver(hostname, { all: true, verbatim: true });
  if (!addresses.length || (!fixture && addresses.some(({ address }) => !isPublicAddress(address)))) {
    throw new Error('Address denied');
  }
  return { url, port, address: addresses[0].address, family: addresses[0].family };
}

function cleanHeaders(headers) {
  const blocked = new Set(['connection', 'proxy-authorization', 'proxy-connection', 'keep-alive', 'te', 'trailer', 'transfer-encoding', 'upgrade']);
  for (const name of String(headers.connection || '').split(',')) blocked.add(name.trim().toLowerCase());
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !blocked.has(name.toLowerCase())));
}

export function createProxy({ fixtureOrigin, resolver = lookup, timeout = TIMEOUT } = {}) {
  let active = 0;
  const server = http.createServer({ maxHeaderSize: 16_384 }, async (req, res) => {
    if (active >= 64) { res.writeHead(503).end(); return; }
    active++;
    let upstream;
    const timer = setTimeout(() => { upstream?.destroy(); res.destroy(); }, timeout);
    res.once('close', () => { active--; clearTimeout(timer); upstream?.destroy(); });
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    try {
      const target = await resolveDestination(req.url, fixtureOrigin, resolver);
      if (res.destroyed) return;
      if (target.url.protocol !== 'http:') throw new Error('Use CONNECT for HTTPS');
      upstream = http.request({
        hostname: target.address, family: target.family, port: target.port,
        path: target.url.pathname + target.url.search, method: req.method,
        headers: { ...cleanHeaders(req.headers), host: target.url.host }, agent: false,
      }, (response) => {
        res.writeHead(response.statusCode || 502, cleanHeaders(response.headers));
        let bytes = 0;
        response.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > MAX_BYTES) { upstream.destroy(); res.destroy(); }
        });
        response.pipe(res);
      });
      upstream.setTimeout(timeout, () => upstream.destroy());
      upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      upstream.end();
    } catch { res.writeHead(403).end('Destination denied'); }
  });
  server.on('connect', async (req, client, head) => {
    if (active >= 64) { client.end('HTTP/1.1 503 Busy\r\n\r\n'); return; }
    active++;
    let upstream;
    const timer = setTimeout(() => { upstream?.destroy(); client.destroy(); }, timeout);
    client.on('error', () => upstream?.destroy());
    client.once('close', () => { active--; clearTimeout(timer); upstream?.destroy(); });
    try {
      if (!req.url || !/^[a-zA-Z0-9.[\]:-]+$/.test(req.url)) throw new Error('Invalid CONNECT');
      const target = await resolveDestination(`https://${req.url}`, undefined, resolver);
      if (client.destroyed) return;
      if (target.port !== 443) throw new Error('Port denied');
      upstream = net.connect({ host: target.address, port: target.port, family: target.family });
      let bytes = head.length;
      const count = (chunk) => {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) { upstream.destroy(); client.destroy(); }
      };
      upstream.once('connect', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length) upstream.write(head);
        client.on('data', count).pipe(upstream);
        upstream.on('data', count).pipe(client);
      });
      upstream.on('error', () => client.destroy());
      upstream.on('close', () => client.destroy());
    } catch { client.end('HTTP/1.1 403 Forbidden\r\n\r\n'); }
  });
  server.on('upgrade', (_req, socket) => socket.destroy());
  server.headersTimeout = 10_000;
  server.requestTimeout = TIMEOUT;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fixtureOrigin = process.env.LOCAL_FIXTURE_ORIGIN;
  if (fixtureOrigin && process.env.NODE_ENV !== 'development') throw new Error('Fixture exception requires development');
  const server = createProxy({ fixtureOrigin });
  server.listen(Number(process.env.PORT || 3128), process.env.HOST || '0.0.0.0', () => {
    console.log(JSON.stringify({ event: 'egress_proxy_ready' }));
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close());
}
