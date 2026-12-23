import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Code2,
  GitBranch,
  Grid3x3,
  LayoutGrid,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';

interface LayoutProps {
  children: React.ReactNode;
  pyodideStatus?: { progressPct: number; status: string };
  syncBadge?: { mode: 'local' | 'synced' | 'syncing'; label: string };
  extraHeaderAction?: React.ReactNode;
}

export function Layout({
  children,
  pyodideStatus,
  syncBadge = { mode: 'local', label: 'Local Browser Mode (IndexedDB)' },
  extraHeaderAction,
}: LayoutProps) {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const activeId = id || 'tpl-tf01-bos';

  const navItems = [
    { to: '/', label: 'Workspace', icon: LayoutGrid, exact: true },
    { to: `/model/${activeId}/matrix`, label: 'Matrix Studio', icon: Grid3x3 },
    { to: `/model/${activeId}/tree`, label: 'Kuhn Tree', icon: GitBranch },
    { to: `/model/${activeId}/advanced`, label: 'Bayesian & Coop', icon: SlidersHorizontal },
    { to: `/model/${activeId}/solve`, label: 'Solver & Proofs', icon: ShieldCheck },
    { to: `/model/${activeId}/abm`, label: 'ABM Lab', icon: Activity },
    { to: `/model/${activeId}/decision`, label: 'Decision Matrix', icon: Scale },
    { to: `/model/${activeId}/script`, label: 'Script Lab', icon: Code2 },
  ];

  const isActive = (to: string, exact?: boolean) => {
    if (exact) return location.pathname === '/';
    return location.pathname.startsWith(to.replace(activeId, id || activeId)) && location.pathname.endsWith(to.split('/').pop() || '');
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F9FA] text-[#0F172A]">
      {/* Top operational bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 text-slate-900 no-underline">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-xs font-bold tracking-tight text-white">
                SE
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-semibold tracking-tight">StratEngine</span>
                <span className="block text-[10px] font-medium tracking-wider text-slate-500 uppercase">
                  Strategic Decision Workbench
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2.5">
            {pyodideStatus && pyodideStatus.progressPct < 100 && (
              <div
                id="pyodide-boot-status"
                className="hidden items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-medium text-blue-800 sm:flex"
              >
                <span>{pyodideStatus.status || `Python Engine yuklanmoqda (${pyodideStatus.progressPct}%)...`}</span>
                <div className="h-1.5 w-14 overflow-hidden rounded-full bg-blue-200">
                  <div
                    className="h-full bg-blue-700 transition-all duration-300"
                    style={{ width: `${pyodideStatus.progressPct}%` }}
                  />
                </div>
              </div>
            )}

            <div
              id="sync-status-badge"
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                syncBadge.mode === 'synced'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-slate-100 text-slate-700'
              }`}
            >
              {syncBadge.mode === 'local' ? (
                <WifiOff className="h-3 w-3 text-slate-500" />
              ) : (
                <BookOpen className="h-3 w-3 text-emerald-600" />
              )}
              <span>{syncBadge.label}</span>
            </div>

            {extraHeaderAction}
          </div>
        </div>

        {/* Route navigation bar */}
        <nav className="border-t border-slate-100 bg-slate-50/70">
          <div className="mx-auto flex max-w-[1600px] items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.to, item.exact);
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                      : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
