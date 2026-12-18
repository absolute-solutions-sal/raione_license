import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { motion } from 'motion/react';
import { Compass, RefreshCw, WifiOff } from 'lucide-react';
import { useAuth } from './auth/AuthProvider';
import type { Role } from './lib/types';
import { Aurora } from './components/Aurora';
import { Layout } from './components/Layout';
import { Card, EmptyState } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { LicensesPage } from './pages/LicensesPage';
import { RenewalsPage } from './pages/RenewalsPage';
import { ActivityPage } from './pages/ActivityPage';
import { UsersPage } from './pages/UsersPage';
import { AccountPage } from './pages/AccountPage';
import { ContactsPage } from './pages/ContactsPage';
import { ProductsPage } from './pages/ProductsPage';
import { SettingsPage } from './pages/SettingsPage';

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <Aurora />
      <motion.img
        src="/wordmark.png"
        alt="rAIone"
        className="relative w-40"
        initial={{ opacity: 0.3, scale: 0.96 }}
        animate={{ opacity: [0.35, 1, 0.35], scale: 1 }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
      />
    </div>
  );
}

function ServerDown({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <Aurora />
      <Card className="relative w-full max-w-md">
        <EmptyState icon={WifiOff} title="Cannot reach the license server">
          <p>{message}</p>
          <button className="btn btn-ghost mt-4" onClick={onRetry}>
            <RefreshCw className="size-4" /> Try again
          </button>
        </EmptyState>
      </Card>
    </div>
  );
}

/** Only signed-in users get past here; everyone else goes to sign-in. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, error, retry } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (error) return <ServerDown message={error.message} onRetry={retry} />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}

/** UI guard for role-only pages. The API enforces the same rule on every request. */
function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { can } = useAuth();
  return can(...roles) ? <>{children}</> : <Navigate to="/" replace />;
}

function NotFound() {
  return (
    <Card className="mx-auto mt-10 max-w-md">
      <EmptyState icon={Compass} title="Page not found">
        <Link to="/" className="btn btn-ghost mt-4">
          Back to overview
        </Link>
      </EmptyState>
    </Card>
  );
}

function LoginRoute() {
  const { loading } = useAuth();
  return loading ? <Splash /> : <LoginPage />;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<OverviewPage />} />
          <Route path="licenses" element={<LicensesPage />} />
          <Route path="renewals" element={<RenewalsPage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route
            path="activity"
            element={
              <RequireRole roles={['admin']}>
                <ActivityPage />
              </RequireRole>
            }
          />
          <Route
            path="users"
            element={
              <RequireRole roles={['admin']}>
                <UsersPage />
              </RequireRole>
            }
          />
          <Route
            path="settings"
            element={
              <RequireRole roles={['admin']}>
                <SettingsPage />
              </RequireRole>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
