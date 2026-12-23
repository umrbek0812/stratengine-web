import { computeCanonicalSha256, sha256Hex, validateUgir, type UGIRv2 } from './ugir';
import { getCachedSolverResult, saveSolverResult } from './dexieDb';
import { runTier0Bundle } from './tier0Solvers';
import type { AbmParams, SolveRequest, SolverName, WorkerEvent } from '../types/protocol';

const TIER0_SOLVERS = new Set<SolverName>([
  'IESDS',
  'PURE_NE',
  'MINIMAX_LP',
  'SPE',
  'EXTENSIVE_TO_NORMAL',
  'TTC',
]);

export function canRunInTier0(ugir: UGIRv2, solvers: SolverName[]): boolean {
  if (solvers.length === 0) return false;
  for (const s of solvers) {
    if (TIER0_SOLVERS.has(s)) continue;
    if (s === 'NASH_EXACT') {
      if (
        ugir.players.length === 2 &&
        ugir.normal?.actions?.[0]?.length === 2 &&
        ugir.normal?.actions?.[1]?.length === 2
      ) {
        continue;
      }
      return false;
    }
    if (s === 'SHAPLEY' && ugir.players.length <= 12) {
      continue;
    }
    return false;
  }
  return true;
}

export function detectComputeTier(
  ugir: UGIRv2,
  solvers: SolverName[],
  abmParams?: AbmParams,
): { tier: 'TIER0_TS' | 'TIER1_PYODIDE' | 'TIER2_CLOUD'; reason?: string } {
  if (solvers.includes('NASH_EXACT') && ugir.players.length >= 4) {
    return {
      tier: 'TIER2_CLOUD',
      reason: `${ugir.players.length}-player mixed Nash equilibrium exceeds browser limits; send to Cloud Burst (PyGambit C++).`,
    };
  }
  if (solvers.includes('ABM') && abmParams && abmParams.G > 10000) {
    return {
      tier: 'TIER2_CLOUD',
      reason: `ABM run with G=${abmParams.G.toLocaleString()} generations exceeds browser budget (10,000); send to Cloud Burst (Numba).`,
    };
  }
  if (canRunInTier0(ugir, solvers)) {
    return { tier: 'TIER0_TS' };
  }
  return { tier: 'TIER1_PYODIDE' };
}

export type WorkerFactory = () => Worker;

export interface PyodideBootState {
  progressPct: number;
  status: string;
}

export class ComputeRouter {
  private tier0Worker: Worker | null = null;
  private pyodideWorker: Worker | null = null;
  private pyodideWorkerFactory: WorkerFactory;
  private bootListeners = new Set<(state: PyodideBootState) => void>();
  private bootState: PyodideBootState = { progressPct: 0, status: 'Python Engine kutmoqda...' };
  private pending = new Map<
    string,
    {
      resolve: (ev: WorkerEvent) => void;
      listeners: Array<(ev: WorkerEvent) => void>;
    }
  >();

  constructor(pyodideFactory?: WorkerFactory) {
    this.pyodideWorkerFactory =
      pyodideFactory ||
      (() => new Worker(new URL('../workers/pyodideWorker.ts', import.meta.url), { type: 'module' }));
  }

  getPyodideBootState(): PyodideBootState {
    return this.bootState;
  }

  subscribePyodideBoot(listener: (state: PyodideBootState) => void): () => void {
    this.bootListeners.add(listener);
    listener(this.bootState);
    return () => this.bootListeners.delete(listener);
  }

  warmupPyodide(): void {
    if (typeof Worker !== 'undefined') {
      this.getPyodideWorker();
    }
  }

  private emitBoot(state: PyodideBootState) {
    this.bootState = state;
    this.bootListeners.forEach((fn) => fn(state));
  }

  private getTier0Worker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.tier0Worker) {
      try {
        this.tier0Worker = new Worker(new URL('../workers/tsFastWorker.ts', import.meta.url), {
          type: 'module',
        });
        this.attachWorkerListeners(this.tier0Worker, () => {
          this.tier0Worker = null;
        });
      } catch {
        return null;
      }
    }
    return this.tier0Worker;
  }

  private getPyodideWorker(): Worker | null {
    if (typeof Worker === 'undefined' && this.pyodideWorkerFactory === undefined) return null;
    if (!this.pyodideWorker) {
      try {
        this.pyodideWorker = this.pyodideWorkerFactory();
        this.attachWorkerListeners(this.pyodideWorker, () => {
          this.pyodideWorker = null;
        });
      } catch {
        return null;
      }
    }
    return this.pyodideWorker;
  }

  terminateAndRespawnPyodide(): void {
    if (this.pyodideWorker) {
      try {
        this.pyodideWorker.terminate();
      } catch {
        // ignore terminate error
      }
      this.pyodideWorker = null;
    }
    this.emitBoot({ progressPct: 0, status: 'Python Engine qayta ishga tushirilmoqda...' });
    try {
      this.pyodideWorker = this.pyodideWorkerFactory();
      this.attachWorkerListeners(this.pyodideWorker, () => {
        this.pyodideWorker = null;
      });
    } catch {
      this.pyodideWorker = null;
    }
  }

  private attachWorkerListeners(worker: Worker, onReset: () => void) {
    worker.onmessage = (e: MessageEvent<WorkerEvent>) => {
      const ev = e.data;
      if (ev.type === 'PYODIDE_BOOT') {
        this.emitBoot({ progressPct: ev.progressPct, status: ev.status });
        return;
      }
      if (!('requestId' in ev)) return;
      const entry = this.pending.get(ev.requestId);
      if (!entry) return;
      entry.listeners.forEach((fn) => fn(ev));
      if (ev.type === 'VERIFIED_RESULT' || ev.type === 'SCRIPT_RESULT' || ev.type === 'ERROR') {
        this.pending.delete(ev.requestId);
        entry.resolve(ev);
      }
    };
    worker.onerror = (err) => {
      for (const [reqId, entry] of this.pending.entries()) {
        const ev: WorkerEvent = {
          type: 'ERROR',
          requestId: reqId,
          code: 'RUNTIME_ERROR',
          message: err.message || 'Web Worker crashed',
        };
        entry.listeners.forEach((fn) => fn(ev));
        entry.resolve(ev);
      }
      this.pending.clear();
      onReset();
    };
  }

  async solve(
    req: SolveRequest,
    onEvent?: (ev: WorkerEvent) => void,
    options?: { skipCache?: boolean },
  ): Promise<WorkerEvent> {
    const validation = validateUgir(req.ugir);
    if (!validation.valid) {
      const ev: WorkerEvent = {
        type: 'ERROR',
        requestId: req.requestId,
        code: 'VALIDATION_422',
        message: validation.errors.map((e) => `${e.field}: ${e.message}`).join(' | '),
        fieldErrors: validation.errors,
      };
      onEvent?.(ev);
      return ev;
    }

    const decision = detectComputeTier(req.ugir, req.solvers, req.abmParams);
    if (decision.tier === 'TIER2_CLOUD' && req.preferredTier !== 'CLOUD_BURST') {
      const ev: WorkerEvent = {
        type: 'ERROR',
        requestId: req.requestId,
        code: 'CLOUD_REQUIRED',
        message: decision.reason || 'This computation exceeds browser limits.',
      };
      onEvent?.(ev);
      return ev;
    }

    const canon = await computeCanonicalSha256(req.ugir);
    const cacheKey = await sha256Hex(
      `${canon}::${[...req.solvers].sort().join(',')}::${JSON.stringify(req.abmParams || {})}::${JSON.stringify(req.weights || {})}`,
    );

    if (!options?.skipCache && typeof indexedDB !== 'undefined' && !req.solvers.includes('ABM')) {
      try {
        const cached = await getCachedSolverResult(cacheKey);
        if (cached) {
          const ev: WorkerEvent = {
            type: 'VERIFIED_RESULT',
            requestId: req.requestId,
            tier: cached.compute_tier,
            exactResults: cached.exact_results,
            verificationAudit: cached.verification_audit,
            computeMs: cached.compute_ms,
          };
          onEvent?.(ev);
          return ev;
        }
      } catch {
        // Ignore IDB errors in restricted contexts.
      }
    }

    let ev: WorkerEvent;
    if (decision.tier === 'TIER0_TS' && req.preferredTier !== 'CLOUD_BURST') {
      ev = await this.dispatchTier0(req, onEvent);
    } else if (req.preferredTier === 'CLOUD_BURST') {
      ev = await this.dispatchCloudBurst(req, onEvent);
    } else {
      ev = await this.dispatchTier1(req, onEvent);
    }

    if (ev.type === 'VERIFIED_RESULT' && req.ugir.id && typeof indexedDB !== 'undefined') {
      try {
        await saveSolverResult(
          req.ugir.id,
          cacheKey,
          ev.tier,
          ev.exactResults,
          ev.verificationAudit,
          ev.computeMs,
        );
      } catch {
        // ignore persistence errors
      }
    }
    return ev;
  }

  private async dispatchTier0(req: SolveRequest, onEvent?: (ev: WorkerEvent) => void): Promise<WorkerEvent> {
    const worker = this.getTier0Worker();
    if (!worker) {
      try {
        const { exactResults, verificationAudit, computeMs } = await runTier0Bundle(req.ugir, req.solvers);
        const ev: WorkerEvent = {
          type: 'VERIFIED_RESULT',
          requestId: req.requestId,
          tier: 'TIER0_TS',
          exactResults,
          verificationAudit,
          computeMs,
        };
        onEvent?.(ev);
        return ev;
      } catch (err) {
        const e = err as Error & { fieldErrors?: Array<{ field: string; code: string; message: string }> };
        const ev: WorkerEvent = {
          type: 'ERROR',
          requestId: req.requestId,
          code: e.fieldErrors ? 'VALIDATION_422' : 'RUNTIME_ERROR',
          message: e.message,
          fieldErrors: e.fieldErrors,
        };
        onEvent?.(ev);
        return ev;
      }
    }
    return new Promise<WorkerEvent>((resolve) => {
      this.pending.set(req.requestId, { resolve, listeners: onEvent ? [onEvent] : [] });
      worker.postMessage(req);
    });
  }

  private async dispatchTier1(req: SolveRequest, onEvent?: (ev: WorkerEvent) => void): Promise<WorkerEvent> {
    const worker = this.getPyodideWorker();
    if (!worker) {
      const ev: WorkerEvent = {
        type: 'ERROR',
        requestId: req.requestId,
        code: 'RUNTIME_ERROR',
        message: 'Pyodide Web Worker is unavailable in this environment.',
      };
      onEvent?.(ev);
      return ev;
    }
    return new Promise<WorkerEvent>((resolve) => {
      this.pending.set(req.requestId, { resolve, listeners: onEvent ? [onEvent] : [] });
      worker.postMessage(req);
    });
  }

  /**
   * Execute arbitrary user Python inside the isolated Pyodide Web Worker
   * with a strict hard timeout that terminates and respawns the worker on infinite loops.
   */
  async runUserScript(
    code: string,
    ugir: UGIRv2 | undefined,
    timeoutMs = 5000,
    requestId = `script-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  ): Promise<WorkerEvent> {
    const worker = this.getPyodideWorker();
    if (!worker) {
      return {
        type: 'ERROR',
        requestId,
        code: 'RUNTIME_ERROR',
        message: 'Pyodide Worker is unavailable.',
      };
    }

    return new Promise<WorkerEvent>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.pending.delete(requestId);
        this.terminateAndRespawnPyodide();
        resolve({
          type: 'ERROR',
          requestId,
          code: 'TIMEOUT',
          message: `Script execution exceeded hard timeout (${timeoutMs} ms). Worker terminated and respawned safely.`,
        });
      }, timeoutMs);

      this.pending.set(requestId, {
        resolve: (ev) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(ev);
        },
        listeners: [],
      });

      worker.postMessage({
        type: 'RUN_SCRIPT',
        requestId,
        code,
        ugir,
      });
    });
  }

  private async dispatchCloudBurst(req: SolveRequest, onEvent?: (ev: WorkerEvent) => void): Promise<WorkerEvent> {
    const apiBase = (import.meta.env?.VITE_CLOUD_BURST_URL as string | undefined) || '';
    if (!apiBase) {
      const ev: WorkerEvent = {
        type: 'ERROR',
        requestId: req.requestId,
        code: 'RUNTIME_ERROR',
        message: 'Cloud Burst endpoint (VITE_CLOUD_BURST_URL) is not configured — continuing in Local Browser Mode (IndexedDB).',
      };
      onEvent?.(ev);
      return ev;
    }

    try {
      const token = (globalThis as { __STRATENGINE_JWT__?: string }).__STRATENGINE_JWT__ || '';
      const resp = await fetch(`${apiBase.replace(/\/$/, '')}/api/v2/cloud/solve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(req),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => resp.statusText);
        const ev: WorkerEvent = {
          type: 'ERROR',
          requestId: req.requestId,
          code: 'RUNTIME_ERROR',
          message: `Cloud Burst HTTP ${resp.status}: ${errText}`,
        };
        onEvent?.(ev);
        return ev;
      }
      const data = (await resp.json()) as WorkerEvent;
      onEvent?.(data);
      return data;
    } catch (err) {
      const ev: WorkerEvent = {
        type: 'ERROR',
        requestId: req.requestId,
        code: 'RUNTIME_ERROR',
        message: `Cloud Burst unreachable (Local Browser Mode active): ${(err as Error).message}`,
      };
      onEvent?.(ev);
      return ev;
    }
  }
}

export const computeRouter = new ComputeRouter();
