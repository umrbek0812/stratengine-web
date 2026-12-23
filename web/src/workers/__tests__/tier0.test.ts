import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { GOLDEN_TEMPLATES } from '../../lib/templates';
import { computeCanonicalSha256, validateUgir, type UGIRv2 } from '../../lib/ugir';
import {
  extensiveToNormal,
  runTier0Bundle,
  solve2x2MixedNE,
  solveExtensiveSPE,
  solveIESDS,
  solveZeroSumLP,
  verifyTier0Result,
} from '../../lib/tier0Solvers';
import { exportWorkspaceJson, importWorkspaceJson, listGameModels, saveGameModel } from '../../lib/dexieDb';

describe('Phase 1 Mandatory Exit Gate — Tier 0 Golden Fixtures', () => {
  it('TF-01 (Battle of the Sexes 2x2): finds all 3 NE including exact mixed (1/3, 2/3) & (2/3, 1/3) + Verifier PASS', async () => {
    const bos = GOLDEN_TEMPLATES.find((t) => t.key === 'tf01-battle-of-sexes')!.ugir;
    const val = validateUgir(bos);
    expect(val.valid).toBe(true);

    const nes = solve2x2MixedNE(bos);
    expect(nes.length).toBe(3);

    const pures = nes.filter((e) => e.type === 'PURE');
    expect(pures.some((e) => e.rowIdx === 0 && e.colIdx === 0)).toBe(true);
    expect(pures.some((e) => e.rowIdx === 1 && e.colIdx === 1)).toBe(true);

    const mixed = nes.find((e) => e.type === 'MIXED')!;
    expect(mixed).toBeDefined();
    expect(mixed.players.P1).toEqual(['1/3', '2/3']);
    expect(mixed.players.P2).toEqual(['2/3', '1/3']);
    expect(mixed.payoffs.P1).toBe('2/3');
    expect(mixed.payoffs.P2).toBe('2/3');

    const audit = verifyTier0Result(bos, { nashEquilibria: nes });
    expect(audit.passed).toBe(true);
    expect(audit.status).toBe('VERIFIED_EXACT');
    expect(audit.max_deviation).toBe('0');
  });

  it('TF-02 (Zero-Sum 2x3 Rectangular Game): v = 8/5, X* = (3/5, 2/5), Y* = (4/5, 0, 1/5) + Saddle-Point PASS', async () => {
    const zs = GOLDEN_TEMPLATES.find((t) => t.key === 'tf02-zerosum-2x3')!.ugir;
    const result = await solveZeroSumLP(zs);

    expect(result.value).toBe('8/5');
    expect(result.rowStrategy).toEqual(['3/5', '2/5']);
    expect(result.colStrategy).toEqual(['4/5', '0', '1/5']);
    expect(result.saddleVerified).toBe(true);
    expect(result.status).toBe('VERIFIED_EXACT');

    const bundle = await runTier0Bundle(zs, ['MINIMAX_LP']);
    expect(bundle.verificationAudit.status).toBe('VERIFIED_EXACT');
    expect(bundle.verificationAudit.passed).toBe(true);
  });

  it('TF-03 (Microsoft-Google Browser Game): 3 NF NE ({A,AA}, {A,AJ}, {J,JJ}), unique SPE {A,AJ}, flags {J,JJ} incredible threat', () => {
    const speGame = GOLDEN_TEMPLATES.find((t) => t.key === 'tf03-msft-google-spe')!.ugir;
    const val = validateUgir(speGame);
    expect(val.valid).toBe(true);
    expect(val.is_perfect_recall).toBe(true);

    const nf = extensiveToNormal(speGame);
    expect(nf.actions[0]).toEqual(['A', 'J']);
    expect(nf.actions[1]).toEqual(['AA', 'AJ', 'JA', 'JJ']);

    const spe = solveExtensiveSPE(speGame);
    const neLabels = spe.normalFormPureNE.map((e) => `{${e.strategyLabels!.Microsoft},${e.strategyLabels!.Google}}`);
    expect(neLabels.sort()).toEqual(['{A,AA}', '{A,AJ}', '{J,JJ}']);

    expect(spe.speProfiles.length).toBe(1);
    expect(spe.speProfiles[0].strategyLabels).toEqual({ Microsoft: 'A', Google: 'AJ' });

    const jj = spe.incredibleThreats.find(
      (e) => e.strategyLabels!.Microsoft === 'J' && e.strategyLabels!.Google === 'JJ',
    );
    expect(jj).toBeDefined();
    expect(jj!.incredible_threat).toBe(true);
    expect(jj!.failing_subgame).toBe('n1');

    const audit = verifyTier0Result(speGame, { spe });
    expect(audit.passed).toBe(true);
    expect(audit.status).toBe('VERIFIED_EXACT');
  });

  it("IESDS eliminates Prisoner's Dilemma strictly dominated Cooperate strategy", () => {
    const pd = GOLDEN_TEMPLATES.find((t) => t.key === 'prisoners-dilemma')!.ugir;
    const iesds = solveIESDS(pd);
    expect(iesds.survivingRows).toEqual([1]);
    expect(iesds.survivingCols).toEqual([1]);
    expect(iesds.steps.length).toBe(2);
  });

  it('UGIR Validator rejects cycles, Nature probabilities != 1, and flags imperfect recall', () => {
    // 1. Cycle detection
    const cyclic: UGIRv2 = {
      ugir_version: '2.0',
      title: 'Cyclic Game',
      paradigm: 'EXTENSIVE',
      players: ['P1', 'P2'],
      extensive: {
        root_id: 'n0',
        nodes: [
          { id: 'n0', type: 'DECISION', player_id: 'P1', edges: [{ action: 'go', to: 'n1' }] },
          { id: 'n1', type: 'DECISION', player_id: 'P2', edges: [{ action: 'back', to: 'n0' }] },
        ],
        info_sets: [],
      },
    };
    const rCyclic = validateUgir(cyclic);
    expect(rCyclic.valid).toBe(false);
    expect(rCyclic.errors.some((e) => e.code === 'TREE_CYCLE')).toBe(true);

    // 2. Nature probabilities != 1
    const badNature: UGIRv2 = {
      ugir_version: '2.0',
      title: 'Bad Nature',
      paradigm: 'EXTENSIVE',
      players: ['P1', 'P2'],
      extensive: {
        root_id: 'c0',
        nodes: [
          {
            id: 'c0',
            type: 'CHANCE',
            edges: [
              { action: 'H', to: 't1', probability: '1/3' },
              { action: 'T', to: 't2', probability: '1/3' },
            ],
          },
          { id: 't1', type: 'TERMINAL', payoffs: { P1: '1', P2: '0' } },
          { id: 't2', type: 'TERMINAL', payoffs: { P1: '0', P2: '1' } },
        ],
        info_sets: [],
      },
    };
    const rNature = validateUgir(badNature);
    expect(rNature.valid).toBe(false);
    expect(rNature.errors.some((e) => e.code === 'NATURE_PROB_SUM')).toBe(true);

    // 3. Imperfect Recall (absent-minded driver style: ancestor and descendant in same info set)
    const absentMinded: UGIRv2 = {
      ugir_version: '2.0',
      title: 'Imperfect Recall',
      paradigm: 'EXTENSIVE',
      players: ['Driver', 'NatureDummy'],
      extensive: {
        root_id: 'd1',
        nodes: [
          {
            id: 'd1',
            type: 'DECISION',
            player_id: 'Driver',
            edges: [
              { action: 'Exit', to: 't1' },
              { action: 'Cont', to: 'd2' },
            ],
          },
          {
            id: 'd2',
            type: 'DECISION',
            player_id: 'Driver',
            edges: [
              { action: 'Exit', to: 't2' },
              { action: 'Cont', to: 't3' },
            ],
          },
          { id: 't1', type: 'TERMINAL', payoffs: { Driver: '0', NatureDummy: '0' } },
          { id: 't2', type: 'TERMINAL', payoffs: { Driver: '4', NatureDummy: '0' } },
          { id: 't3', type: 'TERMINAL', payoffs: { Driver: '1', NatureDummy: '0' } },
        ],
        info_sets: [{ id: 'I_D', player_id: 'Driver', node_ids: ['d1', 'd2'], actions: ['Exit', 'Cont'] }],
      },
    };
    const rRecall = validateUgir(absentMinded);
    expect(rRecall.valid).toBe(true);
    expect(rRecall.is_perfect_recall).toBe(false);
  });

  it('Canonical SHA-256 ignores display title and Dexie export/import roundtrips cleanly', async () => {
    const bos = GOLDEN_TEMPLATES.find((t) => t.key === 'tf01-battle-of-sexes')!.ugir;
    const h1 = await computeCanonicalSha256(bos);
    const h2 = await computeCanonicalSha256({ ...bos, title: 'Renamed BoS', id: 'other-id' });
    expect(h1).toBe(h2);
    expect(h1.length).toBe(64);

    await saveGameModel(bos, 'test-bos-id');
    const list = await listGameModels();
    expect(list.some((m) => m.id === 'test-bos-id')).toBe(true);

    const exported = await exportWorkspaceJson();
    const res = await importWorkspaceJson(exported);
    expect(res.errors.length).toBe(0);
    expect(res.imported.length).toBeGreaterThanOrEqual(1);
  });
});
