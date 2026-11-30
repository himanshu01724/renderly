/** Run inside the Compose browser container after browser/egress/fixture start:
 * docker compose exec -T browser node --input-type=module < tests/integration/browser-isolation.mjs
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const browser = await chromium.connect(process.env.BROWSER_WS_ENDPOINT ?? 'ws://127.0.0.1:3000', {timeout: 10000});
const proxy = {server: process.env.EGRESS_PROXY_URL ?? 'http://egress:3128', bypass:'<-loopback>'};
const fixtureUrl = process.env.FIXTURE_URL ?? 'http://fixture:8080/';
const options = {
  viewport:{width:1280,height:800},deviceScaleFactor:1,locale:'en-US',timezoneId:'UTC',
  colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false,
};

async function screenshot() {
  const context = await browser.newContext({...options,proxy});
  try {
    const page = await context.newPage();
    await page.clock.install({time:new Date('2025-01-01T12:00:00.000Z')});
    const response = await page.goto(fixtureUrl,{waitUntil:'domcontentloaded',timeout:10000});
    assert.equal(response.status(),200);
    await page.locator('#ready').waitFor({state:'visible'});
    await page.evaluate(() => document.fonts.ready);
    return await page.screenshot({type:'png',fullPage:true,animations:'disabled',caret:'hide',scale:'css'});
  } finally { await context.close(); }
}

async function deniedWithProxy(url) {
  const context = await browser.newContext({...options,proxy});
  try {
    const page = await context.newPage();
    const response = await page.goto(url,{timeout:3000,waitUntil:'domcontentloaded'});
    assert.equal(response.status(),403,`Proxy must reject ${url}`);
  } finally { await context.close(); }
}

async function deniedWithoutProxy(url) {
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    await assert.rejects(page.goto(url,{timeout:2000,waitUntil:'domcontentloaded'}),undefined,`Isolated browser must not directly reach ${url}`);
  } finally { await context.close(); }
}

try {
  const first = PNG.sync.read(await screenshot());
  const second = PNG.sync.read(await screenshot());
  assert.equal(first.width,second.width);
  assert.equal(first.height,second.height);
  const changed = pixelmatch(first.data,second.data,null,first.width,first.height,{threshold:0.1});
  assert.equal(changed,0,'Repeated fixture captures must be pixel-identical');
  await deniedWithProxy('http://169.254.169.254/latest/meta-data/');
  await deniedWithProxy('http://api:8000/health/ready');
  await deniedWithoutProxy('http://169.254.169.254/latest/meta-data/');
  await deniedWithoutProxy('http://api:8000/health/ready');
  await deniedWithoutProxy('http://example.com/');
  console.log(JSON.stringify({event:'browser_isolation_verified',width:first.width,height:first.height,changed_pixels:changed,proxied_private_targets_blocked:2,direct_targets_blocked:3}));
} finally { await browser.close(); }
