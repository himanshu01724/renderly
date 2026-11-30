export interface User {
  id: string;
  email: string;
  name: string;
}
export type Role = 'OWNER' | 'ADMIN' | 'DEVELOPER' | 'VIEWER';
export interface Organization {
  id: string;
  name: string;
  role?: Role;
  created_at: string;
}
export interface Project {
  id: string;
  organization_id: string;
  name: string;
  base_url: string;
  route: string;
  viewport_width: number;
  viewport_height: number;
  threshold: number;
  ready_selector: string | null;
  mask_selectors: string[];
  default_branch: string;
  created_at: string;
}
export interface Build {
  id: string;
  project_id: string;
  branch: string;
  commit_sha: string | null;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'ERROR';
  created_at: string;
  changed_count: number;
  error_count: number;
  total_count: number;
}
export interface Diff {
  id: string;
  build_id: string;
  status: 'NEW' | 'UNCHANGED' | 'CHANGED' | 'ERROR';
  changed_pixels: number;
  changed_percentage: number;
  review_status: 'PENDING' | 'APPROVED' | 'REJECTED';
  error: string | null;
  version: number;
}
export interface Artifacts {
  baseline: string | null;
  current: string | null;
  diff: string | null;
}
export interface Baseline {
  id: string;
  branch: string;
  revision?: number;
  version?: number;
  created_at: string;
  approved_by?: string;
}
export interface Usage {
  screenshots: number;
  browser_minutes: number;
  storage_bytes: number;
}
export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}
const apiBase = import.meta.env.VITE_API_URL ?? '/api/v1';
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function readToken() {
  return sessionStorage.getItem('visora.token');
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = readToken();
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const body: unknown = await response.json();
      if (typeof body === 'object' && body !== null) {
        const detail = (
          body as { detail?: unknown; error?: { message?: string } }
        ).detail;
        if (typeof detail === 'string') message = detail;
        else if (Array.isArray(detail))
          message = detail
            .map((item: { msg?: string }) => item.msg ?? 'Invalid input')
            .join('. ');
        else {
          const error = (body as { error?: { message?: string } }).error;
          if (error?.message) message = error.message;
        }
      }
    } catch {
      /* Preserve HTTP error if response has no JSON body. */
    }
    if (response.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('visora:unauthorized'));
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
export function post<T>(path: string, data: unknown) {
  return api<T>(path, { method: 'POST', body: JSON.stringify(data) });
}
export function artifactUrl(path: string | null) {
  if (!path) return undefined;
  if (path.startsWith('/api/') && apiBase.startsWith('http'))
    return new URL(path, apiBase).href;
  return path;
}
export function shortId(id: string) {
  return id.slice(0, 8);
}
export function formatDate(value: string) {
  return new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
