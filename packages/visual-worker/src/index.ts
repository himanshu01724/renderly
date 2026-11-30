import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkerApi } from './api.js';
import { execute } from './execute.js';
import type { CaptureOptions } from './capture.js';

const apiUrl = process.env.API_BASE_URL ?? 'http://127.0.0.1:8000';
const token = process.env.WORKER_TOKEN;
if (!token || token.length < 32) throw new Error('WORKER_TOKEN must contain at least 32 characters');
const api = new WorkerApi(apiUrl, token);
const options: CaptureOptions = {
  browserWsEndpoint: process.env.BROWSER_WS_ENDPOINT || undefined,
  proxyUrl: process.env.EGRESS_PROXY_URL || undefined,
  requireProxy: process.env.REQUIRE_EGRESS_PROXY !== 'false',
  allowedPrivateOrigins: new Set((process.env.ALLOWED_PRIVATE_ORIGINS ?? '').split(',').filter(Boolean).map((value) => new URL(value).origin)),
};
if (process.env.NODE_ENV === 'production' && (!options.requireProxy || options.allowedPrivateOrigins.size > 0)) {
  throw new Error('Production capture requires isolated proxy egress without private-origin exceptions');
}
let stopping = false;
process.once('SIGTERM', () => { stopping = true; });
process.once('SIGINT', () => { stopping = true; });
const healthFile = process.env.WORKER_HEALTH_FILE ?? '/tmp/visora-worker-health';
function log(event: string, extra: Record<string, unknown> = {}): void {
  process.stdout.write(`${JSON.stringify({ timestamp: new Date().toISOString(), service: 'visual-worker', event, ...extra })}\n`);
}
log('started');
while (!stopping) {
  try {
    await writeFile(healthFile, new Date().toISOString());
    const job = await api.claim();
    if (!job) {
      await delay(1000);
      continue;
    }
    log('job_started', { job_id: job.id, build_id: job.build_id, attempt: job.attempt });
    try {
      await execute(job, api, options);
      log('job_completed', { job_id: job.id, build_id: job.build_id });
    } catch (error) {
      // Browser errors can contain target URLs or page content. Keep them out of logs
      // and the database; the trusted error category is sufficient for retry triage.
      const category = error instanceof Error && error.name === 'TimeoutError' ? 'Capture timed out' : 'Visual execution failed';
      await api.fail(job, category);
      log('job_failed', { job_id: job.id, build_id: job.build_id, category });
    }
  } catch {
    log('api_unavailable');
    await delay(3000);
  }
}
log('stopped');
