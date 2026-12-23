import React, { useState } from 'react';
import { Cloud, RefreshCw, X } from 'lucide-react';
import {
  signInMagicLink,
  signInOAuth,
  signOutCloud,
  syncWorkspaceWithCloud,
  type SyncStatus,
} from '../lib/supabaseSync';

export function CloudSyncControl({ status }: { status: SyncStatus }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
      >
        <Cloud className="h-3.5 w-3.5" /> Sync
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-72 rounded-lg border border-slate-200 bg-white p-4 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Cloud Sync</span>
            <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-700">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-600">{status.label}</p>
          {status.lastError && <p className="mt-1 text-[10px] text-amber-700">{status.lastError}</p>}

          {status.userEmail ? (
            <div className="mt-3 space-y-2">
              <div className="rounded bg-slate-50 px-2.5 py-1.5 font-mono-math text-[11px] text-slate-700">
                {status.userEmail}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    const s = await syncWorkspaceWithCloud();
                    setFeedback(s.label);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
                >
                  <RefreshCw className="h-3 w-3" /> Sync Now
                </button>
                <button
                  onClick={async () => {
                    await signOutCloud();
                    setFeedback('Signed out.');
                  }}
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Magic link email"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <button
                onClick={async () => {
                  const r = await signInMagicLink(email);
                  setFeedback(r.message);
                }}
                className="w-full rounded bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
              >
                Send Magic Link
              </button>
              <button
                onClick={async () => {
                  const r = await signInOAuth('github');
                  setFeedback(r.message);
                }}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Continue with GitHub
              </button>
            </div>
          )}

          {feedback && <p className="mt-2 text-[10px] text-blue-700">{feedback}</p>}
        </div>
      )}
    </div>
  );
}
