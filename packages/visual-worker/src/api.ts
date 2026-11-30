import type { CaptureJob, Completion } from '../../shared-types/src/index.js';
import { MAX_ARTIFACT_BYTES } from './compare.js';

export class WorkerApi {
  private readonly base: URL;
  constructor(baseUrl: string, private readonly token: string, private readonly request: typeof fetch = fetch) {
    this.base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
    if (!['http:', 'https:'].includes(this.base.protocol) || this.base.username || this.base.password || !token) {
      throw new Error('Valid API URL and worker token are required');
    }
  }

  private async send(path: string, init: RequestInit): Promise<Response> {
    const response = await this.request(new URL(path, this.base), {
      ...init,
      headers: { 'X-Worker-Token': this.token, ...init.headers },
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`Worker API returned HTTP ${response.status}`);
    return response;
  }

  async claim(): Promise<CaptureJob | null> {
    const response = await this.send('/api/v1/internal/jobs/claim', { method: 'POST' });
    if (response.status === 204) return null;
    return await response.json() as CaptureJob | null;
  }

  async upload(job: CaptureJob, kind: 'current' | 'diff', png: Buffer): Promise<void> {
    if (png.length > MAX_ARTIFACT_BYTES) throw new Error('Artifact exceeds upload limit');
    await this.send(`/api/v1/internal/jobs/${encodeURIComponent(job.id)}/artifacts/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', 'X-Lease-Token': job.lease_token },
      body: new Uint8Array(png),
    });
  }

  async baseline(path: string): Promise<Buffer> {
    const url = new URL(path, this.base);
    if (url.origin !== this.base.origin || !url.pathname.startsWith('/api/v1/')) {
      throw new Error('Baseline URL must belong to the API origin');
    }
    const response = await this.send(`${url.pathname}${url.search}`, { method: 'GET' });
    const type = response.headers.get('content-type')?.split(';')[0];
    if (type !== 'image/png') throw new Error('Baseline response is not a PNG');
    const declaredSize = Number(response.headers.get('content-length'));
    if (declaredSize > MAX_ARTIFACT_BYTES) throw new Error('Baseline exceeds download limit');
    if (!response.body) throw new Error('Empty baseline response');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ARTIFACT_BYTES) {
        await reader.cancel();
        throw new Error('Baseline exceeds download limit');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }

  async complete(job: CaptureJob, result: Omit<Completion, 'lease_token'>): Promise<void> {
    await this.send(`/api/v1/internal/jobs/${encodeURIComponent(job.id)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...result, lease_token: job.lease_token }),
    });
  }

  async fail(job: CaptureJob, error: string): Promise<void> {
    await this.send(`/api/v1/internal/jobs/${encodeURIComponent(job.id)}/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lease_token: job.lease_token, error }),
    });
  }
}
