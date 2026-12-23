import { describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComputeRouter, detectComputeTier } from '../../lib/computeRouter';
import { reconcileModelPair, resetToLocalMode, syncWorkspaceWithCloud } from '../../lib/supabaseSync';
import { GOLDEN_TEMPLATES } from '../../lib/templates';
import type { UGIRv2 } from '../../lib/ugir';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('Phase 4 Mandatory Exit Gate — Offline Resilience, Routing & RLS Verification', () => {
  it('Offline mode produces zero uncaught promise rejections and keeps Tier 0 100% functional', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    // Mock Supabase client whose network calls always fail (corporate firewall / offline)
    const brokenClient = {
      auth: {
        getSession: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      },
      from: vi.fn(),
    } as unknown as SupabaseClient;

    const status = await syncWorkspaceWithCloud(brokenClient);
    expect(status.mode).toBe('local');
    expect(status.label).toBe('Local Browser Mode (IndexedDB)');

    // Cloud Burst fetch rejection also degrades gracefully without throwing
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Network unreachable'));
    const router = new ComputeRouter();
    const bos = GOLDEN_TEMPLATES.find((t) => t.key === 'tf01-battle-of-sexes')!.ugir;
    const tier0Res = await router.solve({ requestId: 'off-t0', ugir: bos, solvers: ['NASH_EXACT'] });
    expect(tier0Res.type).toBe('VERIFIED_RESULT');
    if (tier0Res.type === 'VERIFIED_RESULT') {
      expect(tier0Res.tier).toBe('TIER0_TS');
      expect(tier0Res.verificationAudit.status).toBe('VERIFIED_EXACT');
    }
    globalThis.fetch = origFetch;

    resetToLocalMode();
    process.off('unhandledRejection', onUnhandled);
    expect(unhandled.length).toBe(0);
  });

  it('detectComputeTier routes 4-player mixed NE and G > 10,000 ABM to TIER2_CLOUD', () => {
    const fourPlayer: UGIRv2 = {
      ugir_version: '2.0',
      title: '4-Player Coordination',
      paradigm: 'NORMAL',
      players: ['P1', 'P2', 'P3', 'P4'],
      normal: {
        actions: [['A', 'B'], ['A', 'B'], ['A', 'B'], ['A', 'B']],
        payoffs_flat: Array.from({ length: 16 }, () => ['1', '1', '1', '1']),
      },
    };
    const r4 = detectComputeTier(fourPlayer, ['NASH_EXACT']);
    expect(r4.tier).toBe('TIER2_CLOUD');
    expect(r4.reason).toContain('PyGambit');

    const hd = GOLDEN_TEMPLATES.find((t) => t.key === 'tf07-hawk-dove-abm')!.ugir;
    const rAbm = detectComputeTier(hd, ['ABM'], { N: 200, G: 100000, K: 5, mu: '0.01', rho: '0.2' });
    expect(rAbm.tier).toBe('TIER2_CLOUD');
    expect(rAbm.reason).toContain('Numba');
  });

  it('Bidirectional sync conflict reconciliation detects diverged canonical SHA-256', () => {
    const base = {
      id: 'm1',
      title: 'Test',
      paradigm: 'NORMAL' as const,
      ugir_version: '2.0' as const,
      ugir_payload: GOLDEN_TEMPLATES[0].ugir,
      canonical_sha256: 'a'.repeat(64),
      updated_at: '2026-12-23T08:00:00Z',
      sync_status: 'pending' as const,
    };
    const sameRemote = { ...base, user_id: 'u1' };
    expect(reconcileModelPair(base, sameRemote).action).toBe('noop');

    const newerRemote = { ...sameRemote, canonical_sha256: 'b'.repeat(64), updated_at: '2026-12-23T09:00:00Z' };
    expect(reconcileModelPair(base, newerRemote).action).toBe('conflict_pull');

    const olderRemote = { ...sameRemote, canonical_sha256: 'c'.repeat(64), updated_at: '2026-12-23T07:00:00Z' };
    expect(reconcileModelPair(base, olderRemote).action).toBe('conflict_push');
  });

  it('Supabase schema enforces strict RLS (auth.uid() = user_id) on both tables', () => {
    const schemaPath = resolve(__dirname, '../../../../supabase/schema.sql');
    const sql = readFileSync(schemaPath, 'utf8');
    expect(sql).toContain('ALTER TABLE public.game_models ENABLE ROW LEVEL SECURITY;');
    expect(sql).toContain('ALTER TABLE public.solver_results ENABLE ROW LEVEL SECURITY;');
    expect(sql).toMatch(/ON public\.game_models[\s\S]*FOR SELECT USING \(auth\.uid\(\) = user_id\)/);
    expect(sql).toMatch(/ON public\.game_models[\s\S]*FOR INSERT WITH CHECK \(auth\.uid\(\) = user_id\)/);
    expect(sql).toMatch(/ON public\.game_models[\s\S]*FOR UPDATE USING \(auth\.uid\(\) = user_id\) WITH CHECK \(auth\.uid\(\) = user_id\)/);
    expect(sql).toMatch(/ON public\.game_models[\s\S]*FOR DELETE USING \(auth\.uid\(\) = user_id\)/);
    expect(sql).toMatch(/ON public\.solver_results[\s\S]*FOR SELECT USING \(auth\.uid\(\) = user_id\)/);
    expect(sql).toMatch(/ON public\.solver_results[\s\S]*FOR INSERT WITH CHECK \(auth\.uid\(\) = user_id\)/);
    expect(sql).toMatch(/ON public\.solver_results[\s\S]*FOR UPDATE USING \(auth\.uid\(\) = user_id\) WITH CHECK \(auth\.uid\(\) = user_id\)/);
    expect(sql).toMatch(/ON public\.solver_results[\s\S]*FOR DELETE USING \(auth\.uid\(\) = user_id\)/);
  });
});
