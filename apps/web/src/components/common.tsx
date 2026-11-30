import {
  AlertCircle,
  Check,
  Clock3,
  LoaderCircle,
  ScanLine,
  TriangleAlert,
} from 'lucide-react';
import { cloneElement, isValidElement, useId, type ReactNode } from 'react';
import { Button } from './ui/button';
export function Status({ value }: { value: string }) {
  return (
    <span className={`status status-${value.toLowerCase()}`}>
      {['UNCHANGED', 'APPROVED', 'COMPLETED'].includes(value) ? (
        <Check size={13} />
      ) : value === 'ERROR' || value === 'REJECTED' ? (
        <TriangleAlert size={13} />
      ) : value === 'RUNNING' ? (
        <LoaderCircle className="spin" size={13} />
      ) : (
        <Clock3 size={13} />
      )}{' '}
      {value.toLowerCase().replaceAll('_', ' ')}
    </span>
  );
}
export function ErrorNotice({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="error-notice">
      <AlertCircle size={18} />
      <span>
        {error instanceof Error
          ? error.message
          : 'Something went wrong. Please try again.'}
      </span>
      {retry && (
        <Button variant="outline" size="sm" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}
export function Loading({ label = 'Loading workspace' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={22} />
      {label}…
    </div>
  );
}
export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <ScanLine size={27} />
      </div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Field({
  label,
  error,
  children,
  hint,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  hint?: string;
}) {
  const id = useId();
  const child = isValidElement<{
    id?: string;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
  }>(children)
    ? cloneElement(children, {
        id: children.props.id ?? id,
        'aria-describedby': hint || error ? `${id}-help` : undefined,
        'aria-invalid': !!error,
      })
    : children;
  return (
    <div className="field">
      <label
        htmlFor={
          isValidElement<{ id?: string }>(children)
            ? (children.props.id ?? id)
            : id
        }
      >
        {label}
      </label>
      {child}
      {(error || hint) && (
        <small
          id={`${id}-help`}
          className={error ? 'field-error' : undefined}
          role={error ? 'alert' : undefined}
        >
          {error ?? hint}
        </small>
      )}
    </div>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
      </div>
      {action}
    </div>
  );
}
