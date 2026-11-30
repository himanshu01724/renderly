import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

function fixture(variant: 1 | 2) {
  execFileSync('python3', ['scripts/fixture_variant.py', String(variant)], { stdio: 'pipe' });
}

test('capture, approve, detect a change and promote the new immutable baseline', async ({ page }) => {
  fixture(1);
  const suffix = randomUUID().slice(0, 8);
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Visual QA');
  await page.getByLabel('Email address').fill(`qa-${suffix}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(`Visora-test-${suffix}!`);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.getByRole('link', { name: 'Create organization', exact: true }).click();
  await page.getByLabel('Organization name').fill(`QA Workspace ${suffix}`);
  await page.getByRole('button', { name: 'Create organization', exact: true }).click();
  await expect(page.getByText('Organization created. Your workspace is ready.')).toBeVisible();
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByLabel('Project name', { exact: true }).fill(`Fixture ${suffix}`);
  await page.getByLabel('Application base URL').fill('http://fixture:8080');
  await page.getByLabel('Readiness selector').fill('#ready');
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page).toHaveURL(/projects\/[a-f0-9-]+$/);
  const projectUrl = page.url();

  async function run(expected: 'NEW' | 'CHANGED' | 'UNCHANGED') {
    await page.goto(projectUrl);
    await page.getByRole('button', { name: 'Run visual test' }).click();
    await expect(page).toHaveURL(/builds\/[a-f0-9-]+$/);
    const review = page.getByRole('link', { name: 'Review screenshot' });
    await expect(review).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText(expected.toLowerCase(), { exact: true })).toBeVisible();
    await review.click();
    await expect(page).toHaveURL(/diffs\/[a-f0-9-]+$/);
    const current = page.getByAltText('Current capture', { exact: true });
    await expect(current).toBeVisible();
    await expect.poll(() => current.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    return page.url();
  }

  try {
    await run('NEW');
    await page.getByRole('button', { name: /Approve/ }).click();
    await expect(page.getByText('approved', { exact: true }).first()).toBeVisible();
    await run('UNCHANGED');
    fixture(2);
    const diffUrl = await run('CHANGED');
    for (const name of ['Overlay', 'Slider', 'Difference', 'Side by side']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await page.getByRole('button', { name: /Approve/ }).click();
    await expect(page.getByText('approved', { exact: true }).first()).toBeVisible();
    await run('UNCHANGED');
    await page.goto(diffUrl);
    await expect(page.getByText('approved', { exact: true }).first()).toBeVisible();
    await expect.poll(() => page.getByAltText('Current capture', { exact: true }).evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: '.var/qa-comparison.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    fixture(1);
  }
});

test('PostgreSQL serializes baseline approvals and API isolates tenants', async ({ request }) => {
  fixture(1);
  const suffix = randomUUID().slice(0, 8);
  const auth = await request.post('/api/v1/auth/register', { data: { email: `race-${suffix}@example.com`, name: 'Race reviewer', password: `Visora-race-${suffix}!` } });
  expect(auth.status()).toBe(201);
  const { access_token } = await auth.json();
  const headers = { Authorization: `Bearer ${access_token}` };
  const orgResponse = await request.post('/api/v1/organizations', { headers, data: { name: `Race ${suffix}` } });
  expect(orgResponse.status()).toBe(201);
  const organization = await orgResponse.json();
  const projectResponse = await request.post('/api/v1/projects', { headers, data: { organization_id: organization.id, name: 'Approval race', base_url: 'http://fixture:8080', ready_selector: '#ready' } });
  expect(projectResponse.status()).toBe(201);
  const project = await projectResponse.json();
  const builds = [];
  for (let index = 0; index < 2; index++) {
    const response = await request.post(`/api/v1/projects/${project.id}/builds`, { headers, data: { branch: 'main', idempotency_key: `race-${index}` } });
    expect(response.status()).toBe(201);
    builds.push(await response.json());
  }
  for (const build of builds) {
    await expect.poll(async () => {
      const response = await request.get(`/api/v1/builds/${build.id}`, { headers });
      return (await response.json()).status;
    }, { timeout: 120_000, intervals: [500, 1000, 2000] }).toBe('COMPLETED');
  }
  const diffs = [];
  for (const build of builds) {
    const response = await request.get(`/api/v1/builds/${build.id}/results`, { headers });
    const [diff] = await response.json();
    expect(diff.status).toBe('NEW');
    diffs.push(diff);
  }
  const approvals = await Promise.all(diffs.map(diff => request.post(`/api/v1/diffs/${diff.id}/approve`, { headers, data: { version: diff.version } })));
  expect(approvals.map(response => response.status()).sort()).toEqual([200, 409]);
  const baselineResponse = await request.get(`/api/v1/projects/${project.id}/baselines`, { headers });
  expect((await baselineResponse.json())).toHaveLength(1);
  const usageResponse = await request.get(`/api/v1/organizations/${organization.id}/usage`, { headers });
  expect((await usageResponse.json()).screenshots).toBe(2);

  const outsiderAuth = await request.post('/api/v1/auth/register', { data: { email: `outsider-${suffix}@example.com`, name: 'Other tenant', password: `Visora-other-${suffix}!` } });
  expect(outsiderAuth.status()).toBe(201);
  const outsider = { Authorization: `Bearer ${(await outsiderAuth.json()).access_token}` };
  for (const path of [`/projects/${project.id}`, `/builds/${builds[0].id}`, `/diffs/${diffs[0].id}/artifacts`]) {
    expect((await request.get(`/api/v1${path}`, { headers: outsider })).status()).toBe(404);
  }
  expect((await request.get(`/api/v1/projects/${project.id}`)).status()).toBe(401);
  const artifacts = await (await request.get(`/api/v1/diffs/${diffs[0].id}/artifacts`, { headers })).json();
  expect((await request.get(artifacts.current)).status()).toBe(200);
  const badUrl = new URL(artifacts.current, 'http://127.0.0.1:5173');
  badUrl.searchParams.set('token', 'tampered');
  expect((await request.get(badUrl.pathname + badUrl.search)).status()).toBe(403);
});
