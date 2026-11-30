import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider } from '../lib/session';
import { AuthPage } from './Auth';
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
function renderAuth(signup = false) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<AuthPage signup={signup} />} />
            <Route path="/dashboard" element={<p>Authenticated workspace</p>} />
          </Routes>
        </MemoryRouter>
      </SessionProvider>
    </QueryClientProvider>,
  );
}
describe('authentication forms', () => {
  it('validates the password before requesting a session', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    renderAuth();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'developer@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'short' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Use at least 12 characters.',
    );
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('posts only login contract fields and preserves backend errors', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ detail: 'Invalid credentials' }), {
          status: 401,
        }),
      );
    vi.stubGlobal('fetch', fetcher);
    renderAuth();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'developer@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'development-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid credentials',
    );
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/auth/login',
      expect.objectContaining({
        body: JSON.stringify({
          email: 'developer@example.com',
          password: 'development-password',
        }),
      }),
    );
  });
  it('registers a user and stores a session only after a successful API response', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          access_token: 'local-test-session',
          token_type: 'bearer',
          user: { id: 'user-1', name: 'Ada', email: 'ada@example.com' },
        }),
      );
    vi.stubGlobal('fetch', fetcher);
    renderAuth(true);
    fireEvent.change(screen.getByLabelText('Your name'), {
      target: { value: 'Ada' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'ada@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'development-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(screen.getByText('Authenticated workspace')).toBeVisible(),
    );
    expect(sessionStorage.getItem('visora.token')).toBe('local-test-session');
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/auth/register',
      expect.objectContaining({
        body: JSON.stringify({
          email: 'ada@example.com',
          password: 'development-password',
          name: 'Ada',
        }),
      }),
    );
  });
});
