import { chromium, type Browser } from 'playwright';
import type { CaptureJob } from '../../shared-types/src/index.js';
import { MAX_PIXELS, readPng } from './compare.js';
import { validateTarget, type NetworkPolicy } from './security.js';

export interface CaptureOptions extends NetworkPolicy {
  browserWsEndpoint?: string;
  proxyUrl?: string;
  requireProxy: boolean;
}

export function validateJob(job: CaptureJob): void {
  if (!job.id || !job.lease_token || !job.build_id || !job.diff_id) throw new Error('Incomplete capture job');
  if (!Number.isInteger(job.viewport_width) || job.viewport_width < 320 || job.viewport_width > 2560 ||
      !Number.isInteger(job.viewport_height) || job.viewport_height < 240 || job.viewport_height > 2160) {
    throw new Error('Viewport exceeds limits');
  }
  for (const value of [job.navigation_timeout_ms, job.readiness_timeout_ms]) {
    if (!Number.isInteger(value) || value < 100 || value > 30000) throw new Error('Invalid capture timeout');
  }
  if (!Array.isArray(job.mask_selectors) || job.mask_selectors.length > 20 ||
      job.mask_selectors.some((selector) => typeof selector !== 'string' || selector.length > 512)) {
    throw new Error('Invalid mask selectors');
  }
  if (job.ready_selector && job.ready_selector.length > 512) throw new Error('Invalid readiness selector');
  if (!Number.isFinite(job.threshold) || job.threshold < 0 || job.threshold > 100) throw new Error('Invalid threshold');
}

export async function capture(job: CaptureJob, options: CaptureOptions): Promise<Buffer> {
  validateJob(job);
  await validateTarget(job.url, options);
  if (options.requireProxy && (!options.proxyUrl || !options.browserWsEndpoint)) {
    throw new Error('Isolated remote browser and egress proxy are required');
  }
  let browser: Browser | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    browser = options.browserWsEndpoint
      ? await chromium.connect(options.browserWsEndpoint, { timeout: 15000 })
      : await chromium.launch({ headless: true, args: ['--disable-dev-shm-usage', '--disable-background-networking'] });
    deadline = setTimeout(() => { void browser?.close(); }, 75000);
    const context = await browser.newContext({
      viewport: { width: job.viewport_width, height: job.viewport_height },
      deviceScaleFactor: 1,
      locale: 'en-US',
      timezoneId: 'UTC',
      colorScheme: 'light',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      acceptDownloads: false,
      javaScriptEnabled: true,
      ignoreHTTPSErrors: false,
      ...(options.proxyUrl ? { proxy: { server: options.proxyUrl, bypass: '<-loopback>' } } : {}),
    });
    context.setDefaultTimeout(job.readiness_timeout_ms);
    context.setDefaultNavigationTimeout(job.navigation_timeout_ms);
    let requests = 0;
    await context.route('**/*', async (route) => {
      try {
        if (++requests > 250) throw new Error('Request count exceeded');
        await validateTarget(route.request().url(), options);
        await route.continue();
      } catch {
        await route.abort('blockedbyclient');
      }
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    const page = await context.newPage();
    page.on('dialog', (dialog) => { void dialog.dismiss(); });
    page.on('popup', (popup) => { void popup.close(); });
    await page.clock.install({ time: new Date('2025-01-01T12:00:00.000Z') });
    const response = await page.goto(job.url, { waitUntil: 'domcontentloaded' });
    if (!response || !response.ok()) throw new Error('Target returned an unsuccessful HTTP response');
    await validateTarget(page.url(), options);
    if (job.ready_selector) await page.locator(job.ready_selector).first().waitFor({ state: 'visible' });
    else await page.locator('body').waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    const dimensions = await page.evaluate(() => ({
      width: Math.max(document.documentElement.scrollWidth, window.innerWidth),
      height: Math.max(document.documentElement.scrollHeight, window.innerHeight),
    }));
    if (dimensions.width * dimensions.height > MAX_PIXELS || dimensions.width > 4096 || dimensions.height > 16384) {
      throw new Error('Rendered page dimensions exceed screenshot limits');
    }
    const screenshot = await page.screenshot({
      type: 'png',
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      mask: job.mask_selectors.map((selector) => page.locator(selector)),
      maskColor: '#707070',
      timeout: job.readiness_timeout_ms,
    });
    readPng(screenshot);
    return screenshot;
  } finally {
    clearTimeout(deadline);
    await browser?.close();
  }
}
