import { describe, expect, it, vi } from 'vitest';
import { PNG } from 'pngjs';
import type { CaptureJob } from '../../shared-types/src/index.js';
import { WorkerApi } from '../src/api.js';
import { execute } from '../src/execute.js';

const job: CaptureJob = { id:'job',lease_token:'lease',attempt:1,build_id:'build',diff_id:'diff',url:'https://example.com',viewport_width:1280,viewport_height:720,threshold:0,ready_selector:'#ready',mask_selectors:[],baseline_url:null,navigation_timeout_ms:30000,readiness_timeout_ms:15000 };
const options = { requireProxy: false, allowedPrivateOrigins: new Set<string>() };
function screenshot(): Buffer {
  const png = new PNG({width:20,height:20});
  png.data.fill(255);
  return PNG.sync.write(png);
}

describe('trusted worker orchestration', () => {
  it('uploads before completing a NEW result', async () => {
    const order: string[] = [];
    const api = {
      upload: vi.fn(async () => {order.push('upload');}),
      baseline: vi.fn(),
      complete: vi.fn(async () => {order.push('complete');}),
    };
    await execute(job, api, options, async () => screenshot());
    expect(order).toEqual(['upload','complete']);
    expect(api.baseline).not.toHaveBeenCalled();
    expect(api.complete).toHaveBeenCalledWith(job, expect.objectContaining({status:'NEW'}));
  });
  it('does not report success when an artifact upload fails', async () => {
    const api = {
      upload: vi.fn().mockRejectedValue(new Error('Storage unavailable')),
      baseline: vi.fn(),
      complete: vi.fn(),
    };
    await expect(execute(job, api, options, async () => screenshot())).rejects.toThrow('Storage unavailable');
    expect(api.complete).not.toHaveBeenCalled();
  });
  it('propagates a capture timeout without uploading an empty artifact', async () => {
    const api = {upload:vi.fn(),baseline:vi.fn(),complete:vi.fn()};
    await expect(execute(job, api, options, async () => {throw new Error('Capture timed out');})).rejects.toThrow('timed out');
    expect(api.upload).not.toHaveBeenCalled();
    expect(api.complete).not.toHaveBeenCalled();
  });
  it('downloads the approved baseline and uploads the generated diff', async () => {
    const api = {upload:vi.fn(),baseline:vi.fn().mockResolvedValue(screenshot()),complete:vi.fn()};
    const existing = {...job, baseline_url:'/api/v1/artifacts/base?token=secret'};
    await execute(existing, api, options, async () => screenshot());
    expect(api.upload).toHaveBeenCalledTimes(2);
    expect(api.upload).toHaveBeenLastCalledWith(existing, 'diff', expect.any(Buffer));
    expect(api.complete).toHaveBeenCalledWith(existing, expect.objectContaining({status:'UNCHANGED'}));
  });
});

describe('worker API safety', () => {
  it('never follows a baseline URL off the trusted API origin', async () => {
    const request = vi.fn();
    const api = new WorkerApi('http://api:8000','worker-secret',request);
    await expect(api.baseline('http://169.254.169.254/latest/meta-data')).rejects.toThrow('API origin');
    await expect(api.baseline('https://external.example/image.png')).rejects.toThrow('API origin');
    expect(request).not.toHaveBeenCalled();
  });
  it('rejects baseline redirects and binds upload authorization to the lease', async () => {
    const request = vi.fn().mockResolvedValue(new Response('{}', {status:200}));
    const api = new WorkerApi('http://api:8000','worker-secret',request);
    await api.upload(job,'current',screenshot());
    const init = request.mock.calls[0]![1] as RequestInit;
    expect(init.redirect).toBe('error');
    expect(init.headers).toMatchObject({'X-Worker-Token':'worker-secret','X-Lease-Token':'lease','Content-Type':'image/png'});
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it('rejects oversized or non-PNG baseline responses before comparison', async () => {
    const request = vi.fn().mockResolvedValue(new Response('not png', {headers:{'Content-Type':'text/html'}}));
    const api = new WorkerApi('http://api:8000','worker-secret',request);
    await expect(api.baseline('/api/v1/artifacts/id')).rejects.toThrow('not a PNG');
    request.mockResolvedValue(new Response('data', {headers:{'Content-Type':'image/png','Content-Length':'999999999'}}));
    await expect(api.baseline('/api/v1/artifacts/id')).rejects.toThrow('download limit');
  });
  it('accepts a signed baseline from the API and returns raw PNG bytes', async () => {
    const png = screenshot();
    const request = vi.fn().mockResolvedValue(new Response(new Uint8Array(png), {headers:{'Content-Type':'image/png'}}));
    const api = new WorkerApi('http://api:8000','worker-secret',request);
    expect(await api.baseline('/api/v1/artifacts/id?token=signed')).toEqual(png);
  });
});
