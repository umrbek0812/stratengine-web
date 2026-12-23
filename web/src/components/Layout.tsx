import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Code2,
  Compass,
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
  syncBadge = { mode: 'local', label: 'Oflayn xotira (brauzer)' },
  extraHeaderAction,
}: LayoutProps) {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const activeId = id || 'tpl-tf01-bos';

  const isProMode = location.pathname.startsWith('/pro') || location.pathname.startsWith('/model/');

  const proNavItems = [
    { to: '/pro', label: 'Workspace', icon: LayoutGrid, exact: true },
    { to: `/model/${activeId}/matrix`, label: 'Matrix Studio', icon: Grid3x3 },
    { to: `/model/${activeId}/tree`, label: 'Kuhn Tree', icon: GitBranch },
    { to: `/model/${activeId}/advanced`, label: 'Bayesian & Coop', icon: SlidersHorizontal },
    { to: `/model/${activeId}/solve`, label: 'Solver & Proofs', icon: ShieldCheck },
    { to: `/model/${activeId}/abm`, label: 'ABM Lab', icon: Activity },
    { to: `/model/${activeId}/decision`, label: 'Decision Matrix', icon: Scale },
    { to: `/model/${activeId}/script`, label: 'Script Lab', icon: Code2 },
  ];

  const isProActive = (to: string, exact?: boolean) => {
    if (exact) return location.pathname === '/pro';
    return location.pathname.endsWith(to.split('/').pop() || '');
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F9FA] text-[#0F172A]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 text-slate-900 no-underline">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-xs font-bold tracking-tight text-white">
                SE
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-semibold tracking-tight">StratEngine</span>
                <span className="block text-[10px] font-medium tracking-wider text-slate-500 uppercase">
                  {isProMode ? 'Pro Laboratoriya' : 'Hayotiy Qaror Yordamchisi'}
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {isProMode && pyodideStatus && pyodideStatus.progressPct < 100 && (
              <div
                id="pyodide-boot-status"
                className="hidden items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-medium text-blue-800 md:flex"
              >
                <span>{pyodideStatus.status || `Python Engine yuklanmoqda (${pyodideStatus.progressPct}%)...`}</span>
              </div>
            )}

            <div
              id="sync-status-badge"
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:flex ${
                syncBadge.mode === 'synced'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-slate-100 text-slate-700'
              }`}
            >
              {syncBadge.mode === 'local' && <WifiOff className="h-3 w-3 text-slate-500" />}
              <span>{syncBadge.mode === 'local' ? 'Oflayn xotira' : syncBadge.label}</span>
            </div>

            {isProMode ? (
              <Link
                to="/"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Qaror Yordamchisi
              </Link>
            ) : (
              <Link
                to="/pro"
                id="btn-open-pro"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Pro Laboratoriya
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}

            {isProMode && extraHeaderAction}
          </div>
        </div>

        {/* Navigation strip */}
        <nav className="border-t border-slate-100 bg-slate-50/70">
          <div className="mx-auto flex max-w-[1440px] items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
            {isProMode ? (
              proNavItems.map((item) => {
                const Icon = item.icon;
                const active = isProActive(item.to, item.exact);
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
              })
            ) : (
              <>
                <Link
                  to="/"
                  className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    location.pathname === '/'
                      ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                      : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" />
                  <span>Qaror Yordamchisi</span>
                </Link>
                <Link
                  to="/my-decisions"
                  className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    location.pathname === '/my-decisions'
                      ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                      : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                  }`}
                >
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  <span>Mening qarorlarim</span>
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
