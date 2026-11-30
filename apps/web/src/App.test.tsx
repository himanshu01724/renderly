import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { SessionProvider } from './lib/session';
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});
function Location() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}
function setup() {
  sessionStorage.setItem('visora.token', 'test-session');
  sessionStorage.setItem('visora.organization', 'org-one');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/me'))
        return Response.json({
          id: 'user-1',
          email: 'ada@example.com',
          name: 'Ada',
        });
      if (url.endsWith('/organizations'))
        return Response.json([
          {
            id: 'org-one',
            name: 'Workspace One',
            role: 'OWNER',
            created_at: '2026-11-30T10:00:00Z',
          },
          {
            id: 'org-two',
            name: 'Workspace Two',
            role: 'OWNER',
            created_at: '2026-11-30T10:00:00Z',
          },
        ]);
      if (url.endsWith('/usage'))
        return Response.json({
          screenshots: 0,
          browser_minutes: 0,
          storage_bytes: 0,
        });
      if (url.endsWith('/builds')) return Response.json([]);
      if (url.includes('/projects?')) {
        const tenant = url.endsWith('org-one') ? 'One' : 'Two';
        return Response.json([
          {
            id: `project-${tenant}`,
            organization_id: `org-${tenant.toLowerCase()}`,
            name: `Project ${tenant}`,
            base_url: 'http://fixture:8080',
            route: '/',
            viewport_width: 1280,
            viewport_height: 800,
            threshold: 0.1,
            default_branch: 'main',
            created_at: '2026-11-30T10:00:00Z',
          },
        ]);
      }
      return new Response('{}', { status: 404 });
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <MemoryRouter initialEntries={['/projects']}>
          <Location />
          <App />
        </MemoryRouter>
      </SessionProvider>
    </QueryClientProvider>,
  );
  return client;
}
describe('workspace session and navigation', () => {
  it('returns to overview on organization switch and scopes the visible projects to the active organization', async () => {
    setup();
    expect(
      await screen.findByRole('heading', { name: 'Project One' }),
    ).toBeVisible();
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Active organization' }),
      { target: { value: 'org-two' } },
    );
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'),
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Projects' }));
    expect(
      await screen.findByRole('heading', { name: 'Project Two' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: 'Project One' }),
    ).not.toBeInTheDocument();
    expect(sessionStorage.getItem('visora.organization')).toBe('org-two');
  });
  it('clears the authenticated cache and organization when signing out', async () => {
    const client = setup();
    await screen.findByRole('heading', { name: 'Project One' });
    expect(client.getQueryData(['projects', 'org-one'])).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(
      await screen.findByRole('heading', { name: 'Welcome back' }),
    ).toBeVisible();
    expect(client.getQueryData(['projects', 'org-one'])).toBeUndefined();
    expect(sessionStorage.getItem('visora.token')).toBeNull();
    expect(sessionStorage.getItem('visora.organization')).toBeNull();
  });
});
