import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  Activity,
  Box,
  CheckCheck,
  Clock3,
  Code2,
  GitBranch,
  Globe,
  Image,
  Layers3,
  LoaderCircle,
  Monitor,
  Play,
  Plus,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  api,
  post,
  formatDate,
  shortId,
  type Baseline,
  type Build,
  type Diff,
  type Organization,
  type Project,
  type Usage,
} from '../lib/api';
import { useSession } from '../lib/session';
import { Button } from '../components/ui/button';
import {
  Empty,
  ErrorNotice,
  Field,
  Loading,
  PageHeading,
  Status,
} from '../components/common';
export function useProjects() {
  const { organizationId } = useSession();
  return useQuery({
    queryKey: ['projects', organizationId],
    queryFn: () =>
      api<Project[]>(`/projects?organization_id=${organizationId}`),
    enabled: !!organizationId,
  });
}
function NoOrganization() {
  return (
    <Empty
      title="A home for your visual tests"
      action={
        <Button asChild>
          <Link to="/organizations">
            <Plus size={16} />
            Create organization
          </Link>
        </Button>
      }
    >
      Create an organization to bring your projects, builds, and reviews
      together.
    </Empty>
  );
}
function BuildTable({
  builds,
  projects,
}: {
  builds: Build[];
  projects?: Project[];
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Build</th>
            {projects && <th>Project</th>}
            <th>Branch</th>
            <th>Status</th>
            <th>Changes</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {builds.map((build) => (
            <tr key={build.id}>
              <td>
                <Link className="build-id" to={`/builds/${build.id}`}>
                  <ScanLine size={15} />
                  {shortId(build.id)}
                </Link>
              </td>
              {projects && (
                <td>
                  {projects.find((project) => project.id === build.project_id)
                    ?.name ?? shortId(build.project_id)}
                </td>
              )}
              <td>
                <span className="branch">
                  <GitBranch size={13} />
                  {build.branch}
                </span>
              </td>
              <td>
                <Status value={build.status} />
              </td>
              <td>
                <span className={build.changed_count ? 'text-amber' : 'muted'}>
                  {build.changed_count} changed
                  {build.error_count > 0 && ` · ${build.error_count} failed`}
                </span>
              </td>
              <td className="muted nowrap">{formatDate(build.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Dashboard() {
  const session = useSession();
  const projects = useProjects();
  const usage = useQuery({
    queryKey: ['usage', session.organizationId],
    queryFn: () => api<Usage>(`/organizations/${session.organizationId}/usage`),
    enabled: !!session.organizationId,
  });
  const builds = useQuery({
    queryKey: [
      'recent-builds',
      session.organizationId,
      projects.data?.map((project) => project.id).join(','),
    ],
    queryFn: async () =>
      (
        await Promise.all(
          (projects.data ?? []).map((project) =>
            api<Build[]>(`/projects/${project.id}/builds`),
          ),
        )
      )
        .flat()
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    enabled: !!projects.data,
    refetchInterval: 5000,
  });
  if (!session.organizationId) return <NoOrganization />;
  if (projects.isPending) return <Loading />;
  if (projects.error)
    return (
      <ErrorNotice
        error={projects.error}
        retry={() => void projects.refetch()}
      />
    );
  const recent = builds.data?.slice(0, 8) ?? [];
  return (
    <>
      <PageHeading
        eyebrow="YOUR WORKSPACE, AT A GLANCE"
        title="Overview"
        description="Every visual change. One clear picture."
        action={
          <Button asChild>
            <Link to="/projects?new=1">
              <Plus size={16} />
              New project
            </Link>
          </Button>
        }
      />
      <div className="overview-banner">
        <div className="banner-icon">
          <ScanLine size={25} />
        </div>
        <div>
          <h2>Confidence starts with a baseline.</h2>
          <p>
            Capture your UI, review what changed, and ship with a clear view of
            every pixel.
          </p>
        </div>
        <span className="banner-tag">
          <ShieldCheck size={14} />
          Human-reviewed changes
        </span>
      </div>
      <section className="stats-grid" aria-label="Workspace statistics">
        <Stat
          label="Projects"
          value={projects.data.length}
          icon={<Layers3 size={18} />}
          sub="In this organization"
        />
        <Stat
          label="Screenshots captured"
          value={usage.data?.screenshots ?? '—'}
          icon={<Image size={18} />}
          sub="Recorded by the worker"
        />
        <Stat
          label="Changed screenshots"
          value={
            builds.data?.reduce((sum, build) => sum + build.changed_count, 0) ??
            '—'
          }
          icon={<Activity size={18} />}
          sub="Across loaded build history"
        />
        <Stat
          label="Browser minutes"
          value={usage.data?.browser_minutes.toFixed(2) ?? '—'}
          icon={<Clock3 size={18} />}
          sub="Metered execution time"
        />
      </section>
      {usage.error && (
        <ErrorNotice error={usage.error} retry={() => void usage.refetch()} />
      )}
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>
              Recent builds <span className="count">{recent.length}</span>
            </h2>
            <p>A live view of your latest visual test runs.</p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link to="/projects">View projects</Link>
          </Button>
        </div>
        {builds.error ? (
          <ErrorNotice
            error={builds.error}
            retry={() => void builds.refetch()}
          />
        ) : builds.isPending ? (
          <Loading label="Loading builds" />
        ) : recent.length ? (
          <BuildTable builds={recent} projects={projects.data} />
        ) : (
          <Empty
            title="Your first build starts here"
            action={
              <Button asChild variant="outline">
                <Link to="/projects">Set up a project</Link>
              </Button>
            }
          >
            Connect an application URL and capture your first screenshot to
            establish a baseline.
          </Empty>
        )}
      </section>
      <div className="bottom-cards">
        <section className="panel info-card">
          <div className="info-icon">
            <Code2 size={20} />
          </div>
          <h3>Built around your workflow</h3>
          <p>
            Test a route on your application with a fixed Chromium viewport,
            then review intentional changes before approving a baseline.
          </p>
        </section>
        <section className="panel info-card">
          <div className="info-icon mint">
            <CheckCheck size={20} />
          </div>
          <h3>Every approval leaves a trail</h3>
          <p>
            Baseline revisions are immutable. Branch-aware selection and
            explicit reviews keep approved screenshots under your control.
          </p>
        </section>
      </div>
    </>
  );
}
function Stat({
  label,
  value,
  icon,
  sub,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  sub: string;
}) {
  return (
    <div className="stat-card">
      <div>
        <span>{label}</span>
        {icon}
      </div>
      <strong>{value}</strong>
      <p>{sub}</p>
    </div>
  );
}
export function OrganizationsPage() {
  const session = useSession();
  const client = useQueryClient();
  const organizations = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api<Organization[]>('/organizations'),
  });
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () =>
      post<Organization>('/organizations', { name: name.trim() }),
    onSuccess: async (organization) => {
      session.setOrganizationId(organization.id);
      setName('');
      await client.invalidateQueries({ queryKey: ['organizations'] });
    },
  });
  return (
    <>
      <PageHeading
        eyebrow="WORKSPACE MANAGEMENT"
        title="Organizations"
        description="Keep your projects and visual baselines in the right workspace."
      />
      <div className="two-column">
        <section className="panel">
          <div className="panel-heading">
            <h2>Your organizations</h2>
          </div>
          {organizations.isPending ? (
            <Loading />
          ) : organizations.error ? (
            <ErrorNotice error={organizations.error} />
          ) : organizations.data.length ? (
            <div className="organization-list">
              {organizations.data.map((org) => (
                <div key={org.id} className="organization-row">
                  <span className="workspace-avatar">
                    {org.name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <h3>{org.name}</h3>
                    <p>
                      {org.role?.toLowerCase() ?? 'Member'} · Created{' '}
                      {formatDate(org.created_at)}
                    </p>
                  </div>
                  <Button
                    variant={
                      session.organizationId === org.id ? 'ghost' : 'outline'
                    }
                    size="sm"
                    disabled={session.organizationId === org.id}
                    onClick={() => session.setOrganizationId(org.id)}
                  >
                    {session.organizationId === org.id ? 'Active' : 'Switch'}
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="Create your first organization">
              A dedicated workspace for your team and projects.
            </Empty>
          )}
        </section>
        <section className="panel form-panel">
          <div className="section-icon">
            <Box size={21} />
          </div>
          <h2>Create organization</h2>
          <p className="muted">You’ll become the owner of the new workspace.</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate();
            }}
          >
            <Field label="Organization name">
              <input
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Acme Engineering"
              />
            </Field>
            {create.error && <ErrorNotice error={create.error} />}
            <Button disabled={create.isPending || name.trim().length < 2}>
              {create.isPending ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Plus size={16} />
              )}
              Create organization
            </Button>
            {create.isSuccess && (
              <p role="status" className="success-text">
                Organization created. Your workspace is ready.
              </p>
            )}
          </form>
        </section>
      </div>
    </>
  );
}
const projectSchema = z.object({
  name: z.string().min(2, 'Use at least 2 characters.').max(100),
  base_url: z.url('Enter a complete URL.'),
  route: z
    .string()
    .startsWith('/', 'Start the route with /.')
    .refine(
      (value) => !value.startsWith('//'),
      'Use a route on the configured origin.',
    ),
  viewport_width: z.number().int().min(320).max(1920),
  viewport_height: z.number().int().min(320).max(1080),
  threshold: z.number().min(0).max(100),
  ready_selector: z.string(),
  masks: z.string(),
  default_branch: z.string().min(1).max(100),
});
type ProjectValues = z.infer<typeof projectSchema>;
function CreateProject({ close }: { close: () => void }) {
  const { organizationId } = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const form = useForm<ProjectValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      name: '',
      base_url: 'http://fixture:8080',
      route: '/',
      viewport_width: 1280,
      viewport_height: 800,
      threshold: 0.1,
      ready_selector: '#ready',
      masks: '',
      default_branch: 'main',
    },
  });
  const create = useMutation({
    mutationFn: ({ masks, ...values }: ProjectValues) =>
      post<Project>('/projects', {
        ...values,
        organization_id: organizationId,
        ready_selector: values.ready_selector || 'body',
        mask_selectors: masks
          .split('\n')
          .map((value) => value.trim())
          .filter(Boolean),
      }),
    onSuccess: async (project) => {
      await client.invalidateQueries({ queryKey: ['projects'] });
      navigate(`/projects/${project.id}`);
    },
  });
  const errors = form.formState.errors;
  return (
    <section className="panel form-panel create-project">
      <div className="panel-heading compact">
        <div>
          <h2>New project</h2>
          <p>
            Start with a single route. Every build uses this capture
            configuration.
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Cancel project creation"
          onClick={close}
        >
          <X size={18} />
        </Button>
      </div>
      <form onSubmit={form.handleSubmit((values) => create.mutate(values))}>
        <div className="form-grid">
          <Field label="Project name" error={errors.name?.message}>
            <input {...form.register('name')} placeholder="Web application" />
          </Field>
          <Field
            label="Application base URL"
            error={errors.base_url?.message}
            hint="The local fixture is available at http://fixture:8080 in Docker Compose."
          >
            <input {...form.register('base_url')} />
          </Field>
          <Field label="Route" error={errors.route?.message}>
            <input {...form.register('route')} placeholder="/" />
          </Field>
          <Field label="Default branch" error={errors.default_branch?.message}>
            <input {...form.register('default_branch')} />
          </Field>
          <Field label="Viewport width" error={errors.viewport_width?.message}>
            <input
              type="number"
              {...form.register('viewport_width', { valueAsNumber: true })}
            />
          </Field>
          <Field
            label="Viewport height"
            error={errors.viewport_height?.message}
          >
            <input
              type="number"
              {...form.register('viewport_height', { valueAsNumber: true })}
            />
          </Field>
          <Field
            label="Allowed changed pixels (%)"
            error={errors.threshold?.message}
          >
            <input
              type="number"
              step="0.01"
              {...form.register('threshold', { valueAsNumber: true })}
            />
          </Field>
          <Field
            label="Readiness selector"
            hint="The worker waits until this element is visible."
          >
            <input {...form.register('ready_selector')} />
          </Field>
        </div>
        <Field
          label="Mask selectors"
          hint="One CSS selector per line for dynamic regions."
        >
          <textarea
            rows={2}
            {...form.register('masks')}
            placeholder=".timestamp"
          />
        </Field>
        {create.error && <ErrorNotice error={create.error} />}
        <div className="form-actions">
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button disabled={create.isPending}>
            {create.isPending && <LoaderCircle className="spin" size={16} />}
            Create project
          </Button>
        </div>
      </form>
    </section>
  );
}
export function ProjectsPage() {
  const { organizationId } = useSession();
  const projects = useProjects();
  const [search] = useSearchParams();
  const [creating, setCreating] = useState(search.has('new'));
  if (!organizationId) return <NoOrganization />;
  return (
    <>
      <PageHeading
        eyebrow="YOUR VISUAL TEST SUITE"
        title="Projects"
        description="A clear view of every application you ship."
        action={
          <Button onClick={() => setCreating(true)} disabled={creating}>
            <Plus size={16} />
            New project
          </Button>
        }
      />
      {creating && <CreateProject close={() => setCreating(false)} />}{' '}
      {projects.isPending ? (
        <Loading />
      ) : projects.error ? (
        <ErrorNotice
          error={projects.error}
          retry={() => void projects.refetch()}
        />
      ) : projects.data.length ? (
        <div className="project-grid">
          {projects.data.map((project) => (
            <Link
              to={`/projects/${project.id}`}
              className="panel project-card"
              key={project.id}
            >
              <div className="project-card-top">
                <span className="project-icon">
                  <Layers3 size={20} />
                </span>
                <span className="pill">Chromium</span>
              </div>
              <h2>{project.name}</h2>
              <p className="project-url">
                {project.base_url}
                {project.route}
              </p>
              <div className="project-card-meta">
                <span>
                  <GitBranch size={14} />
                  {project.default_branch}
                </span>
                <span>
                  <Monitor size={14} />
                  {project.viewport_width} × {project.viewport_height}
                </span>
              </div>
              <div className="project-card-footer">
                <span>View builds & baselines</span>
                <span>{formatDate(project.created_at)}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        !creating && (
          <section className="panel">
            <Empty
              title="Your next release, in focus"
              action={
                <Button onClick={() => setCreating(true)}>
                  <Plus size={16} />
                  Create your first project
                </Button>
              }
            >
              Add your application URL to start capturing and reviewing visual
              changes.
            </Empty>
          </section>
        )
      )}
    </>
  );
}
export function ProjectPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [branch, setBranch] = useState('');
  const [tab, setTab] = useState<'builds' | 'baselines'>('builds');
  const project = useQuery({
    queryKey: ['project', id],
    queryFn: () => api<Project>(`/projects/${id}`),
  });
  const builds = useQuery({
    queryKey: ['builds', id],
    queryFn: () => api<Build[]>(`/projects/${id}/builds`),
    refetchInterval: 3000,
  });
  const baselines = useQuery({
    queryKey: ['baselines', id],
    queryFn: () => api<Baseline[]>(`/projects/${id}/baselines`),
  });
  const submit = useMutation({
    mutationFn: () =>
      post<Build>(`/projects/${id}/builds`, {
        branch: branch || project.data?.default_branch || 'main',
        idempotency_key: crypto.randomUUID(),
      }),
    onSuccess: async (build) => {
      await client.invalidateQueries({ queryKey: ['builds', id] });
      navigate(`/builds/${build.id}`);
    },
  });
  if (project.isPending) return <Loading label="Loading project" />;
  if (project.error) return <ErrorNotice error={project.error} />;
  return (
    <>
      <Link className="back-link" to="/projects">
        All projects
      </Link>
      <PageHeading
        eyebrow="PROJECT"
        title={project.data.name}
        description={`${project.data.base_url}${project.data.route}`}
      />
      <div className="project-config">
        <span>
          <Globe size={15} />
          Chromium
        </span>
        <span>
          <Monitor size={15} />
          {project.data.viewport_width} × {project.data.viewport_height}
        </span>
        <span>
          <GitBranch size={15} />
          {project.data.default_branch}
        </span>
        <span>Threshold {project.data.threshold}%</span>
      </div>
      <section className="panel run-panel">
        <div>
          <div className="run-title">
            <Play size={17} />
            <h2>Capture a new build</h2>
          </div>
          <p>
            Compare your current UI with the approved baseline for this branch.
          </p>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit.mutate();
          }}
        >
          <label className="sr-only" htmlFor="branch">
            Build branch
          </label>
          <div className="branch-input">
            <GitBranch size={15} />
            <input
              id="branch"
              required
              maxLength={100}
              placeholder={project.data.default_branch}
              value={branch || project.data.default_branch}
              onChange={(event) => setBranch(event.target.value)}
            />
          </div>
          <Button disabled={submit.isPending}>
            {submit.isPending ? (
              <LoaderCircle className="spin" size={15} />
            ) : (
              <Play size={15} />
            )}
            Run visual test
          </Button>
        </form>
      </section>
      {submit.error && <ErrorNotice error={submit.error} />}
      <div className="tabs" aria-label="Project views">
        <button
          className={tab === 'builds' ? 'active' : ''}
          onClick={() => setTab('builds')}
        >
          Build history <span>{builds.data?.length ?? 0}</span>
        </button>
        <button
          className={tab === 'baselines' ? 'active' : ''}
          onClick={() => setTab('baselines')}
        >
          Baselines <span>{baselines.data?.length ?? 0}</span>
        </button>
      </div>
      <section className="panel">
        {tab === 'builds' ? (
          builds.isPending ? (
            <Loading />
          ) : builds.error ? (
            <ErrorNotice error={builds.error} />
          ) : builds.data.length ? (
            <BuildTable builds={builds.data} />
          ) : (
            <Empty title="Ready for your first capture">
              Run a visual test to capture the configured route and create a
              reviewable result.
            </Empty>
          )
        ) : baselines.isPending ? (
          <Loading />
        ) : baselines.error ? (
          <ErrorNotice error={baselines.error} />
        ) : baselines.data.length ? (
          <BaselineList baselines={baselines.data} />
        ) : (
          <Empty title="No approved baselines yet">
            Approve a completed screenshot to establish an immutable baseline
            revision.
          </Empty>
        )}
      </section>
    </>
  );
}
function BaselineList({ baselines }: { baselines: Baseline[] }) {
  const [selected, setSelected] = useState<string>('');
  const history = useQuery({
    queryKey: ['baseline-history', selected],
    queryFn: () => api<Baseline[]>(`/baselines/${selected}/history`),
    enabled: !!selected,
  });
  return (
    <div className="baseline-list">
      {baselines.map((baseline) => (
        <div className="baseline-row" key={baseline.id}>
          <span className="project-icon">
            <Image size={18} />
          </span>
          <div>
            <strong>{shortId(baseline.id)}</strong>
            <p>
              <GitBranch size={13} />
              {baseline.branch} · Revision{' '}
              {baseline.revision ?? baseline.version ?? '—'}
            </p>
          </div>
          <span className="muted">{formatDate(baseline.created_at)}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setSelected(selected === baseline.id ? '' : baseline.id)
            }
          >
            {selected === baseline.id ? 'Hide history' : 'View history'}
          </Button>
        </div>
      ))}
      {selected && (
        <div className="history-panel">
          <h3>Baseline history</h3>
          {history.isPending ? (
            <Loading />
          ) : history.error ? (
            <ErrorNotice error={history.error} />
          ) : (
            <ol className="review-timeline">
              {history.data.map((item) => (
                <li key={item.id}>
                  <CheckCheck size={16} />
                  <div>
                    <strong>
                      Revision {item.revision ?? item.version ?? '—'}
                    </strong>
                    <p>
                      {formatDate(item.created_at)} · {shortId(item.id)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
export function BuildPage() {
  const { id } = useParams();
  const build = useQuery({
    queryKey: ['build', id],
    queryFn: () => api<Build>(`/builds/${id}`),
    refetchInterval: (query) =>
      ['QUEUED', 'RUNNING'].includes(query.state.data?.status ?? '')
        ? 1500
        : false,
  });
  const results = useQuery({
    queryKey: ['results', id, build.data?.status],
    queryFn: () => api<Diff[]>(`/builds/${id}/results`),
    enabled: !!build.data,
    refetchInterval: ['QUEUED', 'RUNNING'].includes(build.data?.status ?? '')
      ? 1500
      : false,
  });
  if (build.isPending) return <Loading label="Loading build" />;
  if (build.error) return <ErrorNotice error={build.error} />;
  const running = ['QUEUED', 'RUNNING'].includes(build.data.status);
  return (
    <>
      <Link className="back-link" to={`/projects/${build.data.project_id}`}>
        Project build history
      </Link>
      <PageHeading
        eyebrow="VISUAL TEST RUN"
        title={`Build ${shortId(build.data.id)}`}
        description={`Created ${formatDate(build.data.created_at)}`}
        action={<Status value={build.data.status} />}
      />
      <div className="project-config">
        <span>
          <GitBranch size={15} />
          {build.data.branch}
        </span>
        <span>
          <Image size={15} />
          {build.data.total_count} screenshot
          {build.data.total_count === 1 ? '' : 's'}
        </span>
        <span className="text-amber">{build.data.changed_count} changed</span>
        <span>{build.data.error_count} failed</span>
        {build.data.commit_sha && <code>{shortId(build.data.commit_sha)}</code>}
      </div>
      {running && (
        <div className="running-notice" role="status">
          <LoaderCircle className="spin" size={19} />
          <div>
            <strong>
              {build.data.status === 'QUEUED'
                ? 'Waiting for a worker'
                : 'Capturing and comparing your UI'}
            </strong>
            <p>
              This view updates automatically as the worker reports results.
            </p>
          </div>
        </div>
      )}
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Screenshot results</h2>
            <p>
              Open a completed result to inspect changes and review the
              baseline.
            </p>
          </div>
        </div>
        {results.isPending ? (
          <Loading />
        ) : results.error ? (
          <ErrorNotice error={results.error} />
        ) : results.data?.length ? (
          <div className="results-list">
            {results.data.map((result) => (
              <div className="result-row" key={result.id}>
                <span className="project-icon">
                  <Monitor size={21} />
                </span>
                <div className="result-info">
                  <h3>
                    Route screenshot <code>{shortId(result.id)}</code>
                  </h3>
                  <p>
                    {result.error ??
                      (running
                        ? 'Result available after capture completes.'
                        : `${result.changed_percentage.toFixed(3)}% changed · ${result.changed_pixels.toLocaleString()} pixels`)}
                  </p>
                </div>
                <Status value={running ? build.data.status : result.status} />
                {!running && <Status value={result.review_status} />}
                {running ? (
                  <Button variant="outline" size="sm" disabled>
                    Capturing…
                  </Button>
                ) : (
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/diffs/${result.id}`}>Review screenshot</Link>
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty title="No screenshot results">
            The worker has not reported any results for this build.
          </Empty>
        )}
      </section>
    </>
  );
}
export function SettingsPage() {
  const { organizationId } = useSession();
  const organizations = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api<Organization[]>('/organizations'),
  });
  const organization = organizations.data?.find(
    (item) => item.id === organizationId,
  );
  return (
    <>
      <PageHeading
        eyebrow="WORKSPACE PREFERENCES"
        title="Settings"
        description="Your current workspace configuration and development environment."
      />
      <section className="panel settings-panel">
        <h2>Organization</h2>
        <dl>
          <div>
            <dt>Name</dt>
            <dd>{organization?.name ?? 'No organization selected'}</dd>
          </div>
          <div>
            <dt>Your role</dt>
            <dd>{organization?.role?.toLowerCase() ?? '—'}</dd>
          </div>
          <div>
            <dt>Organization ID</dt>
            <dd>
              <code>{organizationId || '—'}</code>
            </dd>
          </div>
          <div>
            <dt>Capture engine</dt>
            <dd>Chromium / Playwright</dd>
          </div>
          <div>
            <dt>Billing</dt>
            <dd>Disabled in local development</dd>
          </div>
        </dl>
        <Button asChild variant="outline">
          <Link to="/organizations">Manage organizations</Link>
        </Button>
      </section>
      <div className="configuration-note">
        <ShieldCheck size={20} />
        <div>
          <h3>Local development environment</h3>
          <p>
            Managed OIDC, production hosting, subscription billing, and full
            membership administration require their subsequent implementation
            milestones. This workspace uses the explicit local authentication
            adapter.
          </p>
        </div>
      </div>
    </>
  );
}
