import { describe, expect, it, vi } from 'vitest';
import { ComputeRouter } from '../../lib/computeRouter';
import { generateDecisionDocxBytes, generateDecisionPdfBytes } from '../../lib/reportExport';
import { GOLDEN_TEMPLATES } from '../../lib/templates';
import type { DecisionSynthesisResult, TheoremAuditReport, WorkerEvent } from '../../types/protocol';

describe('Phase 3 Mandatory Exit Gate — Script Lab Safety & Offline Export', () => {
  it('Script Lab terminates infinite-loop worker after timeout and recovers cleanly on respawn', async () => {
    let spawnCount = 0;
    const terminatedFlags: boolean[] = [];

    const mockWorkerFactory = () => {
      const idx = spawnCount++;
      terminatedFlags.push(false);
      const mock = {
        onmessage: null as ((ev: MessageEvent<WorkerEvent>) => void) | null,
        onerror: null as ((ev: ErrorEvent) => void) | null,
        terminate: vi.fn(() => {
          terminatedFlags[idx] = true;
        }),
        postMessage: (msg: { type?: string; requestId: string; code?: string }) => {
          if (msg.type === 'RUN_SCRIPT' && msg.code?.includes('while True')) {
            // Simulate hung worker — never replies
            return;
          }
          setTimeout(() => {
            mock.onmessage?.({
              data: {
                type: 'SCRIPT_RESULT',
                requestId: msg.requestId,
                stdout: 'recovered ok\n',
                stderr: '',
                plots: [],
                result: 42,
                computeMs: 5,
              },
            } as unknown as MessageEvent<WorkerEvent>);
          }, 10);
        },
      };
      return mock as unknown as Worker;
    };

    const router = new ComputeRouter(mockWorkerFactory);
    const timeoutRes = await router.runUserScript('while True: pass', undefined, 100, 'hang-1');
    expect(timeoutRes.type).toBe('ERROR');
    if (timeoutRes.type === 'ERROR') {
      expect(timeoutRes.code).toBe('TIMEOUT');
    }
    expect(terminatedFlags[0]).toBe(true);
    expect(spawnCount).toBe(2);

    // Subsequent script runs cleanly on the freshly respawned worker
    const okRes = await router.runUserScript('print("recovered ok")', undefined, 1000, 'ok-2');
    expect(okRes.type).toBe('SCRIPT_RESULT');
    if (okRes.type === 'SCRIPT_RESULT') {
      expect(okRes.stdout).toContain('recovered ok');
    }
  });

  it('Offline DOCX export generates valid ZIP package containing word/document.xml', async () => {
    const bos = GOLDEN_TEMPLATES.find((t) => t.key === 'tf01-battle-of-sexes')!.ugir;
    const synthesis: DecisionSynthesisResult = {
      recommendedStrategy: 'Opera',
      summary: 'Balanced coordination choice.',
      weights: { payoff: 0.4, risk: 0.35, fairness: 0.25 },
      matrix: [
        {
          strategy: 'Opera',
          player: 'P1',
          payoffScore: 80,
          riskScore: 70,
          fairnessScore: 90,
          robustnessScore: 85,
          compositeScore: 79.0,
          rank: 1,
          tags: ['PURE_NE', 'PARETO'],
          notes: 'Pure coordination equilibrium',
        },
      ],
      alerts: [{ severity: 'info', title: 'Multiple Equilibria', detail: 'Two pure NE exist.' }],
      paradigmHighlights: { 'Nash Equilibria': '3 found' },
    };
    const audit: TheoremAuditReport = {
      status: 'VERIFIED_EXACT',
      passed: true,
      max_deviation: '0',
      epsilon_used: '0',
      solver: 'SOLVER_CORE_PY',
      checks: [{ name: 'NE deviation', passed: true, expected: '<= 0', actual: '0' }],
    };

    const bytes = await generateDecisionDocxBytes(bos, synthesis, audit);
    expect(bytes.length).toBeGreaterThan(1000);
    // Verify ZIP magic bytes: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // Check that ZIP central directory / local headers contain 'word/document.xml'
    const ascii = new TextDecoder('latin1').decode(bytes);
    expect(ascii).toContain('word/document.xml');
  });

  it('Offline PDF export generates valid PDF bytes with %PDF- header', () => {
    const bos = GOLDEN_TEMPLATES.find((t) => t.key === 'tf01-battle-of-sexes')!.ugir;
    const synthesis: DecisionSynthesisResult = {
      recommendedStrategy: 'Opera',
      summary: 'Balanced coordination choice.',
      weights: { payoff: 0.4, risk: 0.35, fairness: 0.25 },
      matrix: [
        {
          strategy: 'Opera',
          player: 'P1',
          payoffScore: 80,
          riskScore: 70,
          fairnessScore: 90,
          robustnessScore: 85,
          compositeScore: 79.0,
          rank: 1,
          tags: ['PURE_NE'],
          notes: 'Pure coordination NE',
        },
      ],
      alerts: [],
      paradigmHighlights: {},
    };
    const audit: TheoremAuditReport = {
      status: 'VERIFIED_EXACT',
      passed: true,
      max_deviation: '0',
      epsilon_used: '0',
      solver: 'SOLVER_CORE_PY',
      checks: [],
    };
    const bytes = generateDecisionPdfBytes(bos, synthesis, audit);
    const header = new TextDecoder('latin1').decode(bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(500);
  });
});
