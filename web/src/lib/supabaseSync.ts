import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { db, type StoredGameModel } from './dexieDb';
import type { UGIRv2 } from './ugir';

export interface SyncStatus {
  mode: 'local' | 'synced' | 'syncing';
  label: string;
  configured: boolean;
  userEmail?: string | null;
  lastError?: string | null;
  conflicts?: number;
}

const SUPABASE_URL = (import.meta.env?.VITE_SUPABASE_URL as string | undefined) || '';
const SUPABASE_ANON_KEY = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) || '';

let client: SupabaseClient | null = null;
const statusListeners = new Set<(s: SyncStatus) => void>();

let currentStatus: SyncStatus = {
  mode: 'local',
  label: 'Local Browser Mode (IndexedDB)',
  configured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY),
  userEmail: null,
  lastError: null,
  conflicts: 0,
};

function notify(next: SyncStatus) {
  currentStatus = next;
  statusListeners.forEach((fn) => fn(next));
}

export function getSyncStatus(): SyncStatus {
  return currentStatus;
}

export function subscribeSyncStatus(fn: (s: SyncStatus) => void): () => void {
  statusListeners.add(fn);
  fn(currentStatus);
  return () => statusListeners.delete(fn);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  if (!client) {
    try {
      client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    } catch {
      return null;
    }
  }
  return client;
}

export function resetToLocalMode(reason?: string): SyncStatus {
  const next: SyncStatus = {
    mode: 'local',
    label: 'Local Browser Mode (IndexedDB)',
    configured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY),
    userEmail: null,
    lastError: reason || null,
    conflicts: 0,
  };
  notify(next);
  return next;
}

export async function signInMagicLink(email: string): Promise<{ ok: boolean; message: string }> {
  const sb = getSupabaseClient();
  if (!sb) {
    resetToLocalMode('Supabase env vars not configured');
    return { ok: false, message: 'Cloud Sync is not configured — continuing in Local Browser Mode (IndexedDB).' };
  }
  try {
    const { error } = await sb.auth.signInWithOtp({ email });
    if (error) {
      resetToLocalMode(error.message);
      return { ok: false, message: error.message };
    }
    return { ok: true, message: 'Magic link sent. Check your email inbox.' };
  } catch (err) {
    resetToLocalMode((err as Error).message);
    return { ok: false, message: 'Network unreachable — staying in Local Browser Mode (IndexedDB).' };
  }
}

export async function signInOAuth(provider: 'github' | 'google'): Promise<{ ok: boolean; message: string }> {
  const sb = getSupabaseClient();
  if (!sb) {
    resetToLocalMode('Supabase env vars not configured');
    return { ok: false, message: 'Cloud Sync is not configured — continuing in Local Browser Mode (IndexedDB).' };
  }
  try {
    const { error } = await sb.auth.signInWithOAuth({ provider });
    if (error) {
      resetToLocalMode(error.message);
      return { ok: false, message: error.message };
    }
    return { ok: true, message: `Redirecting to ${provider}…` };
  } catch (err) {
    resetToLocalMode((err as Error).message);
    return { ok: false, message: 'Network unreachable — staying in Local Browser Mode (IndexedDB).' };
  }
}

export async function signOutCloud(): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.auth.signOut();
    } catch {
      // ignore offline signout error
    }
  }
  (globalThis as { __STRATENGINE_JWT__?: string }).__STRATENGINE_JWT__ = undefined;
  resetToLocalMode();
}

export interface RemoteModelRow {
  id: string;
  user_id: string;
  title: string;
  paradigm: StoredGameModel['paradigm'];
  ugir_version: '2.0';
  ugir_payload: UGIRv2;
  custom_script_py?: string | null;
  canonical_sha256: string;
  is_perfect_recall?: boolean | null;
  updated_at: string;
}

/**
 * Resolve bidirectional diff between a local IndexedDB model and remote Supabase row
 * using updated_at and canonical_sha256 conflict detection.
 */
export function reconcileModelPair(
  local: StoredGameModel | undefined,
  remote: RemoteModelRow | undefined,
): { action: 'noop' | 'push' | 'pull' | 'conflict_pull' | 'conflict_push' } {
  if (local && !remote) return { action: 'push' };
  if (!local && remote) return { action: 'pull' };
  if (!local || !remote) return { action: 'noop' };

  if (local.canonical_sha256 === remote.canonical_sha256) {
    return { action: 'noop' };
  }
  const lTime = Date.parse(local.updated_at) || 0;
  const rTime = Date.parse(remote.updated_at) || 0;
  if (rTime > lTime) {
    return { action: 'conflict_pull' };
  }
  return { action: 'conflict_push' };
}

/**
 * Bidirectional offline-first sync between Dexie (IndexedDB) and Supabase.
 * Guaranteed zero uncaught promise rejections even when offline or firewall-blocked.
 */
export async function syncWorkspaceWithCloud(customClient?: SupabaseClient | null): Promise<SyncStatus> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return resetToLocalMode('Browser offline');
  }
  const sb = customClient !== undefined ? customClient : getSupabaseClient();
  if (!sb) {
    return resetToLocalMode('Supabase not configured');
  }

  notify({ ...currentStatus, mode: 'syncing', label: 'Syncing with Cloud…' });
  try {
    const { data: sessionData, error: sessErr } = await sb.auth.getSession();
    if (sessErr || !sessionData?.session?.user) {
      return resetToLocalMode(sessErr?.message || 'Not signed in');
    }
    const user = sessionData.session.user;
    (globalThis as { __STRATENGINE_JWT__?: string }).__STRATENGINE_JWT__ = sessionData.session.access_token;

    const { data: remoteRows, error: fetchErr } = await sb
      .from('game_models')
      .select('*')
      .eq('user_id', user.id);

    if (fetchErr) {
      return resetToLocalMode(fetchErr.message);
    }

    const remoteMap = new Map<string, RemoteModelRow>();
    for (const r of (remoteRows || []) as RemoteModelRow[]) {
      remoteMap.set(r.id, r);
    }

    const localRows = await db.game_models.toArray();
    const localMap = new Map<string, StoredGameModel>();
    for (const l of localRows) localMap.set(l.id, l);

    const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);
    let conflicts = 0;

    for (const id of allIds) {
      const local = localMap.get(id);
      const remote = remoteMap.get(id);
      const { action } = reconcileModelPair(local, remote);

      if (action === 'push' || action === 'conflict_push') {
        if (!local) continue;
        if (action === 'conflict_push') conflicts++;
        await sb.from('game_models').upsert({
          id: local.id,
          user_id: user.id,
          title: local.title,
          paradigm: local.paradigm,
          ugir_version: '2.0',
          ugir_payload: local.ugir_payload,
          custom_script_py: local.custom_script_py || null,
          canonical_sha256: local.canonical_sha256,
          is_perfect_recall: local.is_perfect_recall ?? null,
          updated_at: local.updated_at,
        });
        await db.game_models.update(local.id, { sync_status: action === 'conflict_push' ? 'conflict' : 'synced' });
      } else if (action === 'pull' || action === 'conflict_pull') {
        if (!remote) continue;
        if (action === 'conflict_pull') conflicts++;
        await db.game_models.put({
          id: remote.id,
          title: remote.title,
          paradigm: remote.paradigm,
          ugir_version: '2.0',
          ugir_payload: remote.ugir_payload,
          custom_script_py: remote.custom_script_py || undefined,
          canonical_sha256: remote.canonical_sha256,
          is_perfect_recall: remote.is_perfect_recall ?? undefined,
          updated_at: remote.updated_at,
          sync_status: action === 'conflict_pull' ? 'conflict' : 'synced',
          remote_user_id: user.id,
          ...(action === 'conflict_pull' && local ? { conflict_snapshot: local.ugir_payload } : {}),
        });
      } else if (local && remote) {
        await db.game_models.update(local.id, { sync_status: 'synced' });
      }
    }

    const next: SyncStatus = {
      mode: 'synced',
      label: conflicts > 0 ? `Cloud Synced (${conflicts} conflict)` : 'Cloud Synced',
      configured: true,
      userEmail: user.email || user.id,
      lastError: null,
      conflicts,
    };
    notify(next);
    return next;
  } catch (err) {
    // Graceful offline degradation — never leave unhandled rejection
    return resetToLocalMode((err as Error).message || 'Cloud sync unreachable');
  }
}
