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
import { ComparisonViewer, DiffPage } from './Diff';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe('comparison viewer', () => {
  it('keeps missing-baseline modes disabled and explains how to establish a baseline', () => {
    render(
      <ComparisonViewer
        artifacts={{ current: '/current.png', baseline: null, diff: null }}
        refresh={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Overlay' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Slider' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Difference' })).toBeDisabled();
    expect(screen.getByText('No baseline yet')).toBeVisible();
    expect(screen.getByAltText('Current capture')).toHaveAttribute(
      'src',
      '/current.png',
    );
  });
  it('switches modes and connects the opacity and zoom controls', () => {
    const refresh = vi.fn();
    render(
      <ComparisonViewer
        artifacts={{
          current: '/current.png',
          baseline: '/baseline.png',
          diff: '/diff.png',
        }}
        refresh={refresh}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Overlay' }));
    expect(screen.getByRole('button', { name: 'Overlay' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.change(screen.getByRole('slider', { name: 'Current opacity' }), {
      target: { value: '75' },
    });
    expect(screen.getByAltText('Current capture').parentElement).toHaveStyle({
      opacity: '0.75',
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Image zoom' }), {
      target: { value: '200' },
    });
    expect(document.querySelector('.comparison-canvas')).toHaveStyle({
      width: '200%',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Difference' }));
    expect(screen.getByAltText('Visual difference')).toHaveAttribute(
      'src',
      '/diff.png',
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Refresh image access' }),
    );
    expect(refresh).toHaveBeenCalledOnce();
  });
});
function setupReview(reject = false) {
  let approved = false;
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/approve')) {
      if (reject)
        return new Response(
          JSON.stringify({
            detail: 'Your role cannot approve protected baselines.',
          }),
          { status: 403 },
        );
      approved = true;
      return Response.json({});
    }
    if (url.endsWith('/artifacts'))
      return Response.json({
        baseline: '/baseline.png',
        current: '/current.png',
        diff: '/diff.png',
      });
    if (url.endsWith('/reviews'))
      return Response.json(
        approved
          ? [
              {
                id: 'review-1',
                reviewer_id: 'reviewer-1',
                status: 'APPROVED',
                comment: 'Intentional update',
                created_at: '2026-11-30T10:00:00Z',
              },
            ]
          : [],
      );
    if (url.includes('/builds/'))
      return Response.json({
        id: 'build-1',
        status: 'COMPLETED',
        branch: 'main',
      });
    if (options?.method !== 'POST')
      return Response.json({
        id: 'diff-1',
        build_id: 'build-1',
        status: 'CHANGED',
        changed_pixels: 42,
        changed_percentage: 0.42,
        review_status: approved ? 'APPROVED' : 'PENDING',
        version: approved ? 2 : 1,
      });
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={['/diffs/diff-1']}>
        <Routes>
          <Route path="/diffs/:id" element={<DiffPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetcher;
}
describe('review workflow', () => {
  it('sends the expected version and comment, then refreshes the recorded decision', async () => {
    const fetcher = setupReview();
    const button = await screen.findByRole('button', {
      name: 'Approve baseline',
    });
    fireEvent.change(screen.getByRole('textbox', { name: /Review comment/ }), {
      target: { value: 'Intentional update' },
    });
    fireEvent.click(button);
    await screen.findByText('This comparison has been approved.');
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/diffs/diff-1/approve',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ version: 1, comment: 'Intentional update' }),
      }),
    );
    expect(await screen.findByText('Intentional update')).toBeVisible();
  });
  it('shows a backend authorization failure without reporting an approval', async () => {
    setupReview(true);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Approve baseline' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Your role cannot approve protected baselines.',
      ),
    );
    expect(
      screen.queryByText('This comparison has been approved.'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Approve baseline' }),
    ).toBeEnabled();
  });
});
