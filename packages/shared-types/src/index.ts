/** Wire contracts for the trusted API-to-worker boundary. */
export type ComparisonStatus = 'NEW' | 'UNCHANGED' | 'CHANGED' | 'ERROR';

export interface CaptureJob {
  id: string;
  lease_token: string;
  attempt: number;
  build_id: string;
  diff_id: string;
  url: string;
  viewport_width: number;
  viewport_height: number;
  threshold: number;
  ready_selector: string | null;
  mask_selectors: string[];
  baseline_url: string | null;
  navigation_timeout_ms: number;
  readiness_timeout_ms: number;
}

export interface Completion {
  lease_token: string;
  status: ComparisonStatus;
  changed_pixels: number;
  changed_percentage: number;
  duration_ms: number;
  error?: string;
}
