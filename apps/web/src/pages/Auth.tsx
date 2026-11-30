import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, LoaderCircle, ScanLine, ShieldCheck } from 'lucide-react';
import { post, type AuthResponse } from '../lib/api';
import { useSession } from '../lib/session';
import { Button } from '../components/ui/button';
import { ErrorNotice, Field } from '../components/common';
const schema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(12, 'Use at least 12 characters.'),
  name: z.string(),
});
type Values = z.infer<typeof schema>;
export function AuthPage({ signup = false }: { signup?: boolean }) {
  const session = useSession();
  const navigate = useNavigate();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', name: '' },
  });
  const mutation = useMutation({
    mutationFn: (values: Values) =>
      post<AuthResponse>(
        signup ? '/auth/register' : '/auth/login',
        signup ? values : { email: values.email, password: values.password },
      ),
    onSuccess: (data) => {
      session.setToken(data.access_token);
      navigate('/dashboard');
    },
  });
  if (session.token) return <Navigate to="/dashboard" replace />;
  return (
    <main className="auth-layout">
      <section className="auth-story">
        <Link className="brand" to="/login">
          <span className="brand-icon">
            <ScanLine size={24} />
          </span>
          visora<span className="brand-dot">.</span>
        </Link>
        <div className="auth-message">
          <span className="eyebrow">
            <span className="tiny-line" /> BUILT FOR THE DETAILS
          </span>
          <h1>
            Ship changes.
            <br />
            <span>Keep confidence.</span>
          </h1>
          <p>
            Catch unexpected visual changes before your users do. Every screen,
            every release.
          </p>
          <div className="auth-illustration" aria-hidden="true">
            <div className="illustration-bar">
              <i />
              <i />
              <i />
              <span>visual-check / main</span>
            </div>
            <div className="illustration-content">
              <div className="illustration-shape" />
              <div className="illustration-lines">
                <i />
                <i />
                <i />
              </div>
              <div className="illustration-check">
                <Eye size={24} />
                Ready for review
              </div>
            </div>
          </div>
        </div>
        <p className="auth-foot">Visual confidence in every release.</p>
      </section>
      <section className="auth-form-wrap">
        <div className="auth-form">
          <span className="pill">
            <ShieldCheck size={14} /> Local development workspace
          </span>
          <h2>{signup ? 'Create your account' : 'Welcome back'}</h2>
          <p className="muted">
            {signup
              ? 'Start your first visual testing workflow.'
              : 'Sign in to your Visora workspace.'}
          </p>
          <form
            onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
          >
            {signup && (
              <Field
                label="Your name"
                error={form.formState.errors.name?.message}
              >
                <input
                  autoComplete="name"
                  required
                  minLength={1}
                  maxLength={100}
                  {...form.register('name')}
                />
              </Field>
            )}
            <Field
              label="Email address"
              error={form.formState.errors.email?.message}
            >
              <input
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                {...form.register('email')}
              />
            </Field>
            <Field
              label="Password"
              error={form.formState.errors.password?.message}
              hint={signup ? 'Use at least 12 characters.' : undefined}
            >
              <input
                type="password"
                autoComplete={signup ? 'new-password' : 'current-password'}
                {...form.register('password')}
              />
            </Field>
            {mutation.error && <ErrorNotice error={mutation.error} />}
            <Button className="full-width" disabled={mutation.isPending}>
              {mutation.isPending && (
                <LoaderCircle className="spin" size={16} />
              )}{' '}
              {signup ? 'Create account' : 'Sign in'}
            </Button>
          </form>
          <p className="auth-switch">
            {signup ? 'Already have an account?' : 'New to Visora?'}{' '}
            <Link to={signup ? '/login' : '/signup'}>
              {signup ? 'Sign in' : 'Create account'}
            </Link>
          </p>
          <p className="auth-adapter-note">
            Development authentication is a local adapter. Configure your
            managed OIDC provider before production use.
          </p>
        </div>
      </section>
    </main>
  );
}
