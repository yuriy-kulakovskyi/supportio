import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { toast, ToastContainer } from 'react-toastify';

import { useBusinessStore } from '@features/business/model/business-store';
import { useSession } from '@features/auth/model/session-context';
import { initials } from '@shared/lib/format';
import { BrandMark } from '@shared/ui/brand-mark';
import { secondaryButton } from '@shared/ui/button';
import {
  BookIcon,
  BotIcon,
  BuildingIcon,
  CallsIcon,
  CheckCircleIcon,
  CodeIcon,
  KeyIcon,
  LogOutIcon,
  OverviewIcon,
  PhoneIcon,
  SidebarIcon,
  UsersIcon,
} from '@shared/ui/icons';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
}

const NAV_GROUPS: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { to: '/', label: 'Overview', icon: OverviewIcon },
      { to: '/phone-numbers', label: 'Phone numbers', icon: PhoneIcon },
      { to: '/agents', label: 'Agents', icon: BotIcon },
      { to: '/knowledge', label: 'Knowledge', icon: BookIcon },
      { to: '/calls', label: 'Calls', icon: CallsIcon },
      { to: '/caller-profiles', label: 'Caller profiles', icon: UsersIcon },
      { to: '/resolved-cases', label: 'Resolved cases', icon: CheckCircleIcon },
    ],
  },
  {
    label: 'Developers',
    items: [
      { to: '/embed-components', label: 'Embed components', icon: CodeIcon },
      { to: '/api-keys', label: 'API keys', icon: KeyIcon },
    ],
  },
  {
    label: 'Account',
    items: [{ to: '/profile', label: 'Business profile', icon: BuildingIcon }],
  },
];

const COLLAPSED_KEY = 'supportio:sidebar-collapsed';

// A per-browser convenience: losing it only reopens the sidebar.
function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, String(collapsed));
  } catch {
    // Storage is blocked (private mode, policy): the choice just isn't kept.
  }
}

export function AppShell() {
  const { logout } = useSession();
  const business = useBusinessStore((state) => state.business);
  const loadBusiness = useBusinessStore((state) => state.load);
  const clearBusiness = useBusinessStore((state) => state.clear);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    void loadBusiness();
  }, [loadBusiness]);

  const toggleSidebar = () => {
    setCollapsed((current) => {
      writeCollapsed(!current);
      return !current;
    });
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      clearBusiness();
    } catch {
      toast.error('Could not sign out. Please try again.');
      setSigningOut(false);
    }
  };

  // Collapsing applies to the wide layout only; on a phone the sidebar
  // wraps above the page instead.
  const hideWhenCollapsed = collapsed ? 'lg:sr-only' : '';

  return (
    <div className="flex min-h-screen flex-col bg-white font-sans text-ink lg:flex-row">
      <ToastContainer
        autoClose={5000}
        closeOnClick
        newestOnTop
        position="top-right"
        theme="light"
      />
      <aside
        className={`flex flex-col gap-6 border-b border-line px-3 py-5 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:transition-[width] ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-[232px]'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 px-1 ${
            collapsed ? 'lg:flex-col lg:gap-4' : ''
          }`}
        >
          <Link aria-label="Supportio overview" to="/">
            <BrandMark labelClassName={hideWhenCollapsed} />
          </Link>
          <button
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden size-8 place-items-center rounded-lg text-muted transition hover:bg-subtle hover:text-ink lg:grid"
            onClick={toggleSidebar}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            type="button"
          >
            <SidebarIcon size={18} />
          </button>
        </div>

        <nav
          aria-label="Portal"
          className="flex flex-wrap gap-0.5 lg:flex-col lg:flex-nowrap"
        >
          {NAV_GROUPS.map((group) => (
            <div
              className="contents lg:flex lg:flex-col lg:gap-0.5"
              key={group.label ?? 'main'}
            >
              {group.label &&
                (collapsed ? (
                  <span
                    aria-hidden="true"
                    className="mx-3 my-3 hidden border-t border-line lg:block"
                  />
                ) : null)}
              {group.label && (
                <span
                  className={`w-full px-3 pb-1.5 pt-[18px] text-[11px] font-semibold uppercase tracking-[0.06em] text-muted ${
                    collapsed ? 'lg:hidden' : ''
                  }`}
                >
                  {group.label}
                </span>
              )}
              {group.items.map(({ to, label, icon: Icon }) => (
                <NavLink
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-lg px-3 py-[9px] text-sm font-medium transition ${
                      collapsed ? 'lg:justify-center lg:px-0' : ''
                    } ${
                      isActive
                        ? 'bg-accent-soft text-accent'
                        : 'text-body hover:bg-subtle hover:text-ink'
                    }`
                  }
                  end={to === '/'}
                  key={to}
                  title={collapsed ? label : undefined}
                  to={to}
                >
                  <Icon className="shrink-0" />
                  <span className={hideWhenCollapsed}>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div
          className={`flex flex-col gap-1 rounded-xl border border-line p-3.5 lg:mt-auto ${
            collapsed ? 'lg:hidden' : ''
          }`}
        >
          <span className="text-xs text-muted">Balance</span>
          <span className="text-[22px] font-bold">
            {business ? business.balance.toLocaleString() : '—'}{' '}
            <span className="text-[13px] font-medium text-muted">credits</span>
          </span>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-end gap-3 px-5 pt-5 sm:px-10">
          {business && (
            <Link
              className="hidden max-w-60 truncate text-sm font-medium text-body hover:text-ink sm:block"
              to="/profile"
            >
              {business.name || business.email}
            </Link>
          )}
          <button
            className={secondaryButton}
            disabled={signingOut}
            onClick={() => void handleLogout()}
            type="button"
          >
            <LogOutIcon size={16} />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
          <span
            aria-hidden="true"
            className="grid size-10 place-items-center rounded-full bg-subtle text-[13px] font-semibold text-[#374151]"
          >
            {business ? initials(business.name, business.email) : ''}
          </span>
        </div>
        <main className="flex min-w-0 flex-1 flex-col gap-7 px-5 pb-12 pt-2 sm:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
