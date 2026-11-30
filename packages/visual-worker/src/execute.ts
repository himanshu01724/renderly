import type { CaptureJob } from '../../shared-types/src/index.js';
import type { WorkerApi } from './api.js';
import { capture, type CaptureOptions } from './capture.js';
import { comparePng } from './compare.js';

export async function execute(
  job: CaptureJob,
  api: Pick<WorkerApi, 'baseline' | 'upload' | 'complete'>,
  options: CaptureOptions,
  takeScreenshot: typeof capture = capture,
): Promise<void> {
  const start = performance.now();
  const current = await takeScreenshot(job, options);
  await api.upload(job, 'current', current);
  const baseline = job.baseline_url ? await api.baseline(job.baseline_url) : null;
  const result = comparePng(current, baseline, job.threshold);
  if (result.diff) await api.upload(job, 'diff', result.diff);
  await api.complete(job, {
    status: result.status,
    changed_pixels: result.changed_pixels,
    changed_percentage: result.changed_percentage,
    duration_ms: Math.round(performance.now() - start),
    ...(result.error ? { error: result.error } : {}),
  });
}
