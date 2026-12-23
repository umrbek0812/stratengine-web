import { runTier0Bundle } from '../lib/tier0Solvers';
import { validateUgir } from '../lib/ugir';
import type { SolveRequest, WorkerEvent } from '../types/protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<SolveRequest>) => {
  const req = event.data;
  try {
    const validation = validateUgir(req.ugir);
    if (!validation.valid) {
      const errMsg: WorkerEvent = {
        type: 'ERROR',
        requestId: req.requestId,
        code: 'VALIDATION_422',
        message: validation.errors.map((e) => `${e.field}: ${e.message}`).join(' | '),
        fieldErrors: validation.errors,
      };
      ctx.postMessage(errMsg);
      return;
    }

    const progressMsg: WorkerEvent = {
      type: 'SOLVER_PROGRESS',
      requestId: req.requestId,
      solver: req.solvers.join(','),
      pct: 25,
    };
    ctx.postMessage(progressMsg);

    const { exactResults, verificationAudit, computeMs } = await runTier0Bundle(req.ugir, req.solvers);

    const doneMsg: WorkerEvent = {
      type: 'VERIFIED_RESULT',
      requestId: req.requestId,
      tier: 'TIER0_TS',
      exactResults,
      verificationAudit,
      computeMs,
    };
    ctx.postMessage(doneMsg);
  } catch (err) {
    const e = err as Error & { fieldErrors?: Array<{ field: string; code: string; message: string }> };
    const errMsg: WorkerEvent = {
      type: 'ERROR',
      requestId: req.requestId,
      code: e.fieldErrors ? 'VALIDATION_422' : 'RUNTIME_ERROR',
      message: e.message || 'Unknown Tier 0 solver error',
      fieldErrors: e.fieldErrors,
    };
    ctx.postMessage(errMsg);
  }
};
