import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 8080);
const adminToken = process.env.FIXTURE_ADMIN_TOKEN;
let variant = 1;

function authorized(token) {
  if (!adminToken || typeof token !== 'string') return false;
  const expected = Buffer.from(adminToken);
  const supplied = Buffer.from(token);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  const path = new URL(request.url ?? '/', 'http://fixture').pathname;
  if (request.method === 'GET' && path === '/health') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ status: 'ok', variant }));
    return;
  }
  if (request.method === 'POST' && path === '/__admin/variant') {
    if (!authorized(request.headers['x-fixture-token'])) {
      response.writeHead(403).end();
      return;
    }
    let body = '';
    for await (const chunk of request) {
      body += chunk.toString();
      if (body.length > 128) { response.writeHead(413).end(); return; }
    }
    try {
      const input = JSON.parse(body);
      if (input.variant !== 1 && input.variant !== 2) throw new Error('Invalid variant');
      variant = input.variant;
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ variant }));
    } catch {
      response.writeHead(422).end();
    }
    return;
  }
  if (request.method !== 'GET' || path !== '/') {
    response.writeHead(404).end();
    return;
  }
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Visora deterministic fixture</title><style>
*{box-sizing:border-box}body{margin:0;background:#f6f7fb;color:#182238;font:16px Arial,sans-serif}nav{height:80px;background:white;border-bottom:1px solid #e2e6ef;display:flex;align-items:center;justify-content:space-between;padding:0 7%}.brand{font-size:24px;font-weight:700;letter-spacing:-1px}.brand span{color:#635bff}nav p{color:#626d83;font-size:14px}main{max-width:1100px;margin:72px auto;padding:0 28px}.eyebrow{color:#635bff;font-size:13px;font-weight:700;letter-spacing:2px;text-transform:uppercase}h1{font-size:48px;line-height:1.1;letter-spacing:-2px;margin:18px 0}header p{color:#626d83;line-height:1.7;max-width:540px}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;margin-top:42px}.card{padding:28px;background:white;border:1px solid #e2e6ef;border-radius:14px;min-height:160px}.card p{font-size:14px;color:#626d83}.value{font-size:32px;font-weight:700;letter-spacing:-1px}.accent{height:8px;width:48px;border-radius:8px;background:${variant === 1 ? '#635bff' : '#e24b73'};margin-bottom:22px}.panel{margin-top:28px;background:white;border:1px solid #e2e6ef;border-radius:14px;padding:30px;display:flex;align-items:center;justify-content:space-between}.panel h2{font-size:20px;margin:0 0 10px}.panel p{color:#626d83;font-size:14px}.button{background:${variant === 1 ? '#635bff' : '#e24b73'};color:white;font-weight:700;padding:15px 22px;border-radius:9px;border:0;font-size:14px}footer{margin-top:36px;color:#8490a3;font-size:12px}@media(max-width:650px){.cards{grid-template-columns:1fr}h1{font-size:36px}main{margin:40px auto}.panel{align-items:flex-start;gap:20px;flex-direction:column}}
</style></head><body><nav><div class="brand"><span>◈</span> Acme Studio</div><p>Workspace / Overview</p></nav><main id="ready"><header><div class="eyebrow">Your workspace, at a glance</div><h1>Make room for great work.</h1><p>A calm place to plan your next release. Bring your team, projects, and progress together.</p></header><section class="cards"><article class="card"><div class="accent"></div><div class="value">12</div><p>Active projects</p></article><article class="card"><div class="accent"></div><div class="value">98.4%</div><p>Checks passing</p></article><article class="card"><div class="accent"></div><div class="value">24</div><p>Team members</p></article></section><section class="panel"><div><h2>Ready for your next release?</h2><p>Everything your team needs to ship with confidence.</p></div><button class="button">Create a project</button></section><footer>Deterministic local capture fixture · Revision ${variant}</footer></main></body></html>`);
}).listen(port, host, () => {
  process.stdout.write(`${JSON.stringify({ service: 'fixture', event: 'listening', host, port })}\n`);
});
