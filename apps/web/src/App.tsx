import { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  Box,
  ChevronDown,
  CircleHelp,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  ScanLine,
  Settings2,
  Sun,
  X,
} from 'lucide-react';
import { api, type Organization, type User } from './lib/api';
import { useSession } from './lib/session';
import { Button } from './components/ui/button';
import { ErrorNotice, Loading } from './components/common';
const AuthPage = lazy(() =>
  import('./pages/Auth').then((module) => ({ default: module.AuthPage })),
);
const Dashboard = lazy(() =>
  import('./pages/Workspace').then((module) => ({ default: module.Dashboard })),
);
const OrganizationsPage = lazy(() =>
  import('./pages/Workspace').then((module) => ({
    default: module.OrganizationsPage,
  })),
);
const ProjectsPage = lazy(() =>
  import('./pages/Workspace').then((module) => ({
    default: module.ProjectsPage,
  })),
);
const ProjectPage = lazy(() =>
  import('./pages/Workspace').then((module) => ({
    default: module.ProjectPage,
  })),
);
const BuildPage = lazy(() =>
  import('./pages/Workspace').then((module) => ({ default: module.BuildPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/Workspace').then((module) => ({
    default: module.SettingsPage,
  })),
);
const DiffPage = lazy(() =>
  import('./pages/Diff').then((module) => ({ default: module.DiffPage })),
);
function Shell() {
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState(
    () => localStorage.getItem('visora.theme') ?? 'dark',
  );
  const user = useQuery({
    queryKey: ['me'],
    queryFn: () => api<User>('/me'),
    enabled: !!session.token,
  });
  const orgs = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api<Organization[]>('/organizations'),
    enabled: !!session.token,
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('visora.theme', theme);
  }, [theme]);
  useEffect(() => {
    if (
      orgs.data?.length &&
      !orgs.data.some((org) => org.id === session.organizationId)
    )
      session.setOrganizationId(orgs.data[0].id);
  }, [orgs.data, session.organizationId, session.setOrganizationId]);
  useEffect(() => setMobileOpen(false), [location.pathname]);
  if (!session.token) return <Navigate to="/login" replace />;
  const current = orgs.data?.find((org) => org.id === session.organizationId);
  return (
    <div className="app-layout">
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <Link to="/dashboard" className="brand">
            <span className="brand-icon">
              <ScanLine size={22} />
            </span>
            visora<span className="brand-dot">.</span>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="mobile-only"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </Button>
        </div>
        <div className="workspace-select">
          <span className="workspace-avatar">
            {current?.name.charAt(0).toUpperCase() ?? 'W'}
          </span>
          <select
            aria-label="Active organization"
            value={current?.id ?? ''}
            onChange={(event) => {
              session.setOrganizationId(event.target.value);
              navigate('/dashboard');
            }}
          >
            {!orgs.data?.length && <option value="">Your workspace</option>}
            {orgs.data?.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>
        <Link className="workspace-manage" to="/organizations">
          <Plus size={13} /> Manage organizations
        </Link>
        <p className="nav-label">WORKSPACE</p>
        <nav aria-label="Main navigation">
          <NavLink to="/dashboard">
            <LayoutDashboard size={18} />
            Overview
          </NavLink>
          <NavLink to="/projects">
            <Layers3 size={18} />
            Projects
          </NavLink>
          <NavLink to="/organizations">
            <Box size={18} />
            Organizations
          </NavLink>
          <NavLink to="/settings">
            <Settings2 size={18} />
            Settings
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          <div className="local-status">
            <span />
            Local workspace<p>Chromium · URL-based testing</p>
          </div>
          <a
            href="https://playwright.dev/docs/test-snapshots"
            target="_blank"
            rel="noreferrer"
            className="help-link"
          >
            <CircleHelp size={16} />
            Visual testing guide
          </a>
          <div className="user-row">
            <span className="user-avatar">
              {user.data?.name?.charAt(0).toUpperCase() ?? 'U'}
            </span>
            <div>
              <strong>{user.data?.name ?? 'Your account'}</strong>
              <span>{user.data?.email ?? 'Authenticating…'}</span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              title="Sign out"
              aria-label="Sign out"
              onClick={() => session.setToken(null)}
            >
              <LogOut size={16} />
            </Button>
          </div>
        </div>
      </aside>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-only"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </Button>
            <span>{current?.name ?? 'Workspace'}</span>
            <span className="slash">/</span>
            <strong>
              {location.pathname.startsWith('/diffs')
                ? 'Visual review'
                : location.pathname.startsWith('/builds')
                  ? 'Build details'
                  : location.pathname
                      .split('/')[1]
                      ?.replace(/^./, (match) => match.toUpperCase())}
            </strong>
          </div>
          <div className="topbar-actions">
            <span className="pill local-pill">Development</span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </Button>
          </div>
        </header>
        <main className="main-content">
          {user.isPending || orgs.isPending ? (
            <Loading />
          ) : user.error || orgs.error ? (
            <ErrorNotice
              error={user.error ?? orgs.error}
              retry={() => {
                void user.refetch();
                void orgs.refetch();
              }}
            />
          ) : (
            <Outlet />
          )}
        </main>
        <footer className="app-footer">
          <span>Visora · Visual confidence in every release.</span>
          <span>Local development</span>
        </footer>
      </div>
    </div>
  );
}
export function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<AuthPage />} />
        <Route path="/signup" element={<AuthPage signup />} />
        <Route element={<Shell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/organizations" element={<OrganizationsPage />} />
          <Route path="/onboarding" element={<OrganizationsPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/projects/:id/builds" element={<ProjectPage />} />
          <Route path="/builds/:id" element={<BuildPage />} />
          <Route path="/diffs/:id" element={<DiffPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/members" element={<SettingsPage />} />
          <Route path="/settings/billing" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
