import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  Check,
  CheckCheck,
  Columns2,
  GitBranch,
  ImageOff,
  Layers2,
  LoaderCircle,
  RefreshCw,
  SlidersHorizontal,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  api,
  artifactUrl,
  formatDate,
  post,
  shortId,
  type Artifacts,
  type Build,
  type Diff,
} from '../lib/api';
import { Button } from '../components/ui/button';
import {
  ErrorNotice,
  Field,
  Loading,
  PageHeading,
  Status,
} from '../components/common';
type Mode = 'side-by-side' | 'overlay' | 'slider' | 'diff';
interface Review {
  id: string;
  reviewer_id: string;
  status: string;
  comment: string | null;
  created_at: string;
}
const modes: { id: Mode; label: string; icon: typeof Columns2 }[] = [
  { id: 'side-by-side', label: 'Side by side', icon: Columns2 },
  { id: 'overlay', label: 'Overlay', icon: Layers2 },
  { id: 'slider', label: 'Slider', icon: SlidersHorizontal },
  { id: 'diff', label: 'Difference', icon: ImageOff },
];
export function ComparisonViewer({
  artifacts,
  refresh,
}: {
  artifacts: Artifacts;
  refresh: () => void;
}) {
  const [mode, setMode] = useState<Mode>('side-by-side');
  const [zoom, setZoom] = useState(100);
  const [position, setPosition] = useState(50);
  const [imageFailed, setImageFailed] = useState(false);
  function screenshot(source: string | null, label: string) {
    return source ? (
      <img
        src={artifactUrl(source)}
        alt={label}
        onError={() => setImageFailed(true)}
        draggable={false}
      />
    ) : (
      <div className="image-placeholder">
        <ImageOff size={26} />
        <strong>
          {label === 'Approved baseline'
            ? 'No baseline yet'
            : 'No image available'}
        </strong>
        <span>
          {label === 'Approved baseline'
            ? 'Approve this capture to create the first revision.'
            : 'The worker did not produce this artifact.'}
        </span>
      </div>
    );
  }
  const hasPair = !!artifacts.baseline && !!artifacts.current;
  return (
    <section className="panel comparison-panel">
      <div className="viewer-toolbar">
        <div className="mode-switch" role="group" aria-label="Comparison mode">
          {modes.map((item) => (
            <button
              key={item.id}
              className={mode === item.id ? 'active' : ''}
              aria-pressed={mode === item.id}
              disabled={
                item.id === 'diff'
                  ? !artifacts.diff
                  : item.id !== 'side-by-side' && !hasPair
              }
              onClick={() => {
                setMode(item.id);
                setImageFailed(false);
              }}
            >
              <item.icon size={15} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <div className="zoom-control">
          <ZoomIn size={15} />
          <label className="sr-only" htmlFor="zoom">
            Image zoom
          </label>
          <select
            id="zoom"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          >
            {[50, 75, 100, 150, 200].map((value) => (
              <option key={value} value={value}>
                {value}%{value === 100 ? ' fit' : ''}
              </option>
            ))}
          </select>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh image access"
            title="Refresh signed image links"
            onClick={() => {
              setImageFailed(false);
              refresh();
            }}
          >
            <RefreshCw size={15} />
          </Button>
        </div>
      </div>
      {imageFailed && (
        <ErrorNotice
          error={
            new Error(
              'An image could not be loaded. Refresh image access to request a new signed link.',
            )
          }
          retry={() => {
            setImageFailed(false);
            refresh();
          }}
        />
      )}
      <div className="comparison-labels">
        {mode === 'diff' ? (
          <span>
            <span className="legend-dot difference" />
            Changed pixels
          </span>
        ) : (
          <>
            <span>
              <span className="legend-dot baseline" />
              Approved baseline
            </span>
            <span>
              <span className="legend-dot current" />
              Current capture
            </span>
          </>
        )}
      </div>
      <div className="image-scroll">
        <div
          className={`comparison-canvas mode-${mode}`}
          style={{
            width: `${zoom}%`,
            minWidth: zoom <= 100 ? undefined : '100%',
          }}
        >
          {mode === 'side-by-side' ? (
            <>
              <div className="image-pane">
                {screenshot(artifacts.baseline, 'Approved baseline')}
              </div>
              <div className="image-pane">
                {screenshot(artifacts.current, 'Current capture')}
              </div>
            </>
          ) : mode === 'diff' ? (
            <div className="image-pane">
              {screenshot(artifacts.diff, 'Visual difference')}
            </div>
          ) : (
            <div className="layered-images">
              <div className="base-layer">
                {screenshot(artifacts.baseline, 'Approved baseline')}
              </div>
              <div
                className="top-layer"
                style={
                  mode === 'overlay'
                    ? { opacity: position / 100 }
                    : { clipPath: `inset(0 ${100 - position}% 0 0)` }
                }
              >
                {screenshot(artifacts.current, 'Current capture')}
              </div>
              {mode === 'slider' && (
                <div
                  className="slider-divider"
                  style={{ left: `${position}%` }}
                >
                  <span>
                    <Columns2 size={15} />
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {(mode === 'overlay' || mode === 'slider') && (
        <div className="comparison-slider">
          <label htmlFor="comparison-position">
            {mode === 'overlay' ? 'Current opacity' : 'Before / after position'}
          </label>
          <input
            id="comparison-position"
            type="range"
            min={0}
            max={100}
            value={position}
            onChange={(event) => setPosition(Number(event.target.value))}
          />
          <span>{position}%</span>
        </div>
      )}
      <div className="viewer-footnote">
        <span>Immutable artifacts · Short-lived signed access</span>
        <span>
          {mode === 'overlay'
            ? 'Use opacity to inspect alignment'
            : mode === 'slider'
              ? 'Drag to reveal the current capture'
              : 'Scroll to inspect the full capture'}
        </span>
      </div>
    </section>
  );
}
export function DiffPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const [comment, setComment] = useState('');
  const [notice, setNotice] = useState('');
  const diff = useQuery({
    queryKey: ['diff', id],
    queryFn: () => api<Diff>(`/diffs/${id}`),
  });
  const build = useQuery({
    queryKey: ['build', diff.data?.build_id],
    queryFn: () => api<Build>(`/builds/${diff.data!.build_id}`),
    enabled: !!diff.data,
  });
  const artifacts = useQuery({
    queryKey: ['artifacts', id],
    queryFn: () => api<Artifacts>(`/diffs/${id}/artifacts`),
    staleTime: 60_000,
    refetchInterval: 120_000,
  });
  const reviews = useQuery({
    queryKey: ['reviews', id],
    queryFn: () => api<Review[]>(`/diffs/${id}/reviews`),
  });
  const review = useMutation({
    mutationFn: (decision: 'approve' | 'reject') =>
      post<Diff>(`/diffs/${id}/${decision}`, {
        version: diff.data!.version,
        comment: comment.trim() || null,
      }),
    onSuccess: async (_, decision) => {
      setNotice(
        decision === 'approve'
          ? 'Change approved. A new baseline revision is ready for the next build.'
          : 'Change rejected. The approved baseline is preserved.',
      );
      setComment('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['diff', id] }),
        client.invalidateQueries({ queryKey: ['reviews', id] }),
        client.invalidateQueries({ queryKey: ['baselines'] }),
        client.invalidateQueries({ queryKey: ['results'] }),
      ]);
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: ['diff', id] });
    },
  });
  if (diff.isPending) return <Loading label="Loading comparison" />;
  if (diff.error) return <ErrorNotice error={diff.error} />;
  const canReview =
    build.data?.status === 'COMPLETED' &&
    diff.data.review_status === 'PENDING' &&
    ['NEW', 'CHANGED'].includes(diff.data.status);
  return (
    <>
      <Link className="back-link" to={`/builds/${diff.data.build_id}`}>
        Back to build {shortId(diff.data.build_id)}
      </Link>
      <PageHeading
        eyebrow="VISUAL COMPARISON"
        title={
          diff.data.status === 'NEW'
            ? 'A new perspective'
            : diff.data.status === 'UNCHANGED'
              ? 'Looking consistent'
              : diff.data.status === 'ERROR'
                ? 'Capture needs attention'
                : 'A change worth a closer look'
        }
        description="Inspect the pixels. Approve the intention."
        action={
          <div className="inline-statuses">
            <Status value={diff.data.status} />
            <Status value={diff.data.review_status} />
          </div>
        }
      />
      <div className="comparison-meta">
        <div>
          <span>Changed pixels</span>
          <strong>{diff.data.changed_pixels.toLocaleString()}</strong>
        </div>
        <div>
          <span>Visual difference</span>
          <strong
            className={diff.data.status === 'CHANGED' ? 'text-amber' : ''}
          >
            {diff.data.changed_percentage.toFixed(3)}
            <small>%</small>
          </strong>
        </div>
        <div>
          <span>Build branch</span>
          <strong className="branch-value">
            <GitBranch size={15} />
            {build.data?.branch ?? '…'}
          </strong>
        </div>
        <div>
          <span>Comparison</span>
          <strong className="mono-value">{shortId(diff.data.id)}</strong>
        </div>
      </div>
      {diff.data.error && <ErrorNotice error={new Error(diff.data.error)} />}{' '}
      {build.error && <ErrorNotice error={build.error} />}{' '}
      {artifacts.isPending ? (
        <Loading label="Loading screenshot artifacts" />
      ) : artifacts.error ? (
        <ErrorNotice
          error={artifacts.error}
          retry={() => void artifacts.refetch()}
        />
      ) : (
        <ComparisonViewer
          artifacts={artifacts.data}
          refresh={() => void artifacts.refetch()}
        />
      )}
      <div className="review-layout">
        <section className="panel form-panel">
          <div className="run-title">
            <CheckCheck size={19} />
            <h2>Review this change</h2>
          </div>
          <p className="muted">
            Approval creates a versioned baseline for this build’s branch.
            Rejection keeps the approved baseline intact.
          </p>
          {notice && (
            <div className="success-notice" role="status">
              <Check size={17} />
              {notice}
            </div>
          )}
          {canReview ? (
            <>
              <Field
                label="Review comment"
                hint="Optional. Record why this change is intentional or needs attention."
              >
                <textarea
                  rows={3}
                  maxLength={2000}
                  placeholder="What changed, and why?"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                />
              </Field>
              {review.error && <ErrorNotice error={review.error} />}
              <div className="review-actions">
                <Button
                  variant="outline"
                  disabled={review.isPending}
                  onClick={() => review.mutate('reject')}
                >
                  <X size={16} />
                  Reject change
                </Button>
                <Button
                  disabled={review.isPending}
                  onClick={() => review.mutate('approve')}
                >
                  {review.isPending ? (
                    <LoaderCircle className="spin" size={16} />
                  ) : (
                    <Check size={16} />
                  )}
                  Approve baseline
                </Button>
              </div>
            </>
          ) : (
            <div className="review-closed">
              {diff.data.review_status !== 'PENDING'
                ? `This comparison has been ${diff.data.review_status.toLowerCase()}.`
                : diff.data.status === 'UNCHANGED'
                  ? 'The current capture matches the approved baseline within the project threshold.'
                  : diff.data.status === 'ERROR'
                    ? 'Resolve the capture error and run a new build before reviewing.'
                    : 'Review is available after the build completes.'}
            </div>
          )}
        </section>
        <section className="panel form-panel">
          <h2>Review history</h2>
          <p className="muted">An auditable record of this comparison.</p>
          {reviews.isPending ? (
            <Loading label="Loading reviews" />
          ) : reviews.error ? (
            <ErrorNotice error={reviews.error} />
          ) : reviews.data.length ? (
            <ol className="review-timeline">
              {reviews.data.map((item) => (
                <li key={item.id}>
                  <span className={`review-event ${item.status.toLowerCase()}`}>
                    {item.status === 'APPROVED' ? (
                      <Check size={15} />
                    ) : (
                      <X size={15} />
                    )}
                  </span>
                  <div>
                    <strong>
                      {item.status
                        .toLowerCase()
                        .replace(/^./, (char) => char.toUpperCase())}{' '}
                      by {shortId(item.reviewer_id)}
                    </strong>
                    <p>{formatDate(item.created_at)}</p>
                    {item.comment && <blockquote>{item.comment}</blockquote>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="small-empty">
              No review yet. Your decision will appear here.
            </div>
          )}
        </section>
      </div>
    </>
  );
}
