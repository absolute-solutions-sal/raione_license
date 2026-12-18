import { useEffect, useState } from 'react';
import { NavLink, useLocation, useOutlet } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookUser,
  CalendarClock,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { ROLE_LABEL, type Role } from '../lib/types';
import { Aurora } from './Aurora';
import { cx } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles?: Role[];
}

const NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/licenses', label: 'Licenses', icon: KeyRound },
  { to: '/renewals', label: 'Renewals', icon: CalendarClock },
  { to: '/contacts', label: 'Contacts', icon: BookUser },
  { to: '/products', label: 'Products', icon: Package },
  { to: '/activity', label: 'Activity', icon: History, roles: ['admin'] },
  { to: '/users', label: 'Users', icon: Users, roles: ['admin'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['admin'] },
  { to: '/account', label: 'Account', icon: UserCog },
];

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useAuth();
  return (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {NAV.filter((n) => !n.roles || can(...n.roles)).map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cx(
              'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
              isActive ? 'text-fg' : 'text-fg-muted hover:bg-white/[0.04] hover:text-fg',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <motion.span
                  layoutId="nav-active"
                  className="absolute inset-0 rounded-xl border border-white/10 bg-gradient-to-r from-brand-blue/20 via-brand-indigo/15 to-brand-violet/10 shadow-[0_0_24px_-6px_rgba(85,114,252,0.6)]"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <item.icon className={cx('relative size-[18px] transition-colors', isActive ? 'text-brand-blue' : 'group-hover:text-fg')} aria-hidden />
              <span className="relative">{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function UserCard() {
  const { user, logout } = useAuth();
  if (!user) return null;
  const initials = user.name
    .replace(/[^\p{L}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
      <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-brand-blue to-brand-violet text-xs font-bold text-white">
        {initials}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-fg">{user.name}</p>
        <p className="truncate text-xs text-fg-subtle">{ROLE_LABEL[user.role]}</p>
      </div>
      <button
        onClick={() => void logout()}
        className="rounded-lg p-2 text-fg-muted transition-colors hover:bg-white/[0.06] hover:text-fg"
        title="Sign out"
        aria-label="Sign out"
      >
        <LogOut className="size-4" />
      </button>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="px-2 pt-2">
        <img src="/wordmark.png" alt="rAIone" className="h-9 w-auto drop-shadow-[0_0_18px_rgba(85,114,252,0.45)]" />
        <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-fg-subtle">License dashboard</p>
      </div>
      <Nav onNavigate={onNavigate} />
      <div className="mt-auto space-y-3">
        <p className="flex items-center gap-1.5 px-2 text-[11px] text-fg-subtle">
          <ShieldCheck className="size-3.5 text-good" aria-hidden /> Secure session · activity is logged
        </p>
        <UserCard />
      </div>
    </div>
  );
}

export function Layout() {
  const location = useLocation();
  const outlet = useOutlet();
  const [drawer, setDrawer] = useState(false);

  useEffect(() => setDrawer(false), [location.pathname]);

  return (
    <div className="relative min-h-dvh">
      <Aurora />

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-white/[0.06] bg-ink-900/60 backdrop-blur-xl lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-ink-950/70 px-4 py-3 backdrop-blur-xl lg:hidden">
        <img src="/wordmark.png" alt="rAIone" className="h-7 w-auto" />
        <button onClick={() => setDrawer(true)} className="rounded-lg p-2 text-fg-muted hover:bg-white/5" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
      </header>
      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawer(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="glass-strong absolute inset-y-0 left-0 w-72"
            >
              <button onClick={() => setDrawer(false)} className="absolute right-3 top-3 rounded-lg p-2 text-fg-muted hover:bg-white/5" aria-label="Close menu">
                <X className="size-5" />
              </button>
              <SidebarContent onNavigate={() => setDrawer(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="relative z-10 lg:pl-64">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
