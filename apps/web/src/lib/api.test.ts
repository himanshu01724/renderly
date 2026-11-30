import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
describe('API client', () => {
  it('uses the authenticated session and surfaces structured validation errors', async () => {
    sessionStorage.setItem('visora.token', 'test-session');
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ detail: [{ msg: 'Project URL is invalid' }] }),
          { status: 422 },
        ),
      );
    vi.stubGlobal('fetch', fetcher);
    await expect(api('/projects')).rejects.toThrow('Project URL is invalid');
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/projects',
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-session' },
      }),
    );
  });
  it('announces an expired session when a protected request returns 401', async () => {
    const listener = vi.fn();
    window.addEventListener('visora:unauthorized', listener);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ detail: 'Session expired' }), {
            status: 401,
          }),
        ),
    );
    await expect(api('/me')).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener('visora:unauthorized', listener);
  });
  it('does not expire the active session for rejected login credentials', async () => {
    const listener = vi.fn();
    window.addEventListener('visora:unauthorized', listener);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 401 })),
    );
    await expect(api('/auth/login')).rejects.toBeInstanceOf(ApiError);
    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener('visora:unauthorized', listener);
  });
});
