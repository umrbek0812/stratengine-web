import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Minus, Play, Plus, Save, ShieldAlert, TriangleAlert } from 'lucide-react';
import { getGameModel, saveGameModel } from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import { computeRouter } from '../lib/computeRouter';
import { isValidRationalStr } from '../lib/rational';
import type { UGIRv2 } from '../lib/ugir';
import type { EquilibriumProfile, IESDSResult, ZeroSumLPResult } from '../lib/tier0Solvers';
import type { TheoremAuditReport } from '../types/protocol';
import { DisabledNotice, EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';

export function MatrixStudioView() {
  const { id } = useParams<{ id: string }>();
  const [ugir, setUgir] = useState<UGIRv2 | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [solving, setSolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Array<{ field: string; code: string; message: string }>>([]);
  const [iesds, setIesds] = useState<IESDSResult | null>(null);
  const [nash, setNash] = useState<EquilibriumProfile[]>([]);
  const [zeroSum, setZeroSum] = useState<ZeroSumLPResult | null>(null);
  const [audit, setAudit] = useState<TheoremAuditReport | null>(null);
  const [computeMs, setComputeMs] = useState<number>(0);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        let model = id ? await getGameModel(id) : undefined;
        if (!model && id) {
          const tpl = GOLDEN_TEMPLATES.find((t) => t.ugir.id === id);
          if (tpl) {
            model = await saveGameModel(tpl.ugir, tpl.ugir.id);
          }
        }
        if (model) {
          // Ensure normal form exists for display
          if (!model.ugir_payload.normal) {
            setUgir(null);
            setError('This model does not define a 2-player Normal Form matrix. Switch to its paradigm tab or initialize a matrix.');
          } else {
            setUgir(model.ugir_payload);
            await runInstantSolve(model.ugir_payload);
          }
        } else {
          setError(`Model "${id}" not found.`);
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const runInstantSolve = async (draft: UGIRv2) => {
    if (!draft.normal || draft.players.length !== 2) return;
    setSolving(true);
    setError(null);
    setFieldErrors([]);
    const solvers: Array<'IESDS' | 'PURE_NE' | 'NASH_EXACT' | 'MINIMAX_LP'> = ['IESDS'];
    const m = draft.normal.actions[0].length;
    const n = draft.normal.actions[1].length;
    solvers.push(m === 2 && n === 2 ? 'NASH_EXACT' : 'PURE_NE');
    if (draft.normal.is_zero_sum) {
      solvers.push('MINIMAX_LP');
    }

    const ev = await computeRouter.solve(
      {
        requestId: `matrix-${Date.now()}`,
        ugir: draft,
        solvers,
      },
      undefined,
      { skipCache: true },
    );

    setSolving(false);
    if (ev.type === 'ERROR') {
      setError(ev.message);
      setFieldErrors(ev.fieldErrors || []);
      return;
    }
    if (ev.type === 'VERIFIED_RESULT') {
      setIesds((ev.exactResults.IESDS as IESDSResult) || null);
      setNash((ev.exactResults.NASH_EXACT as EquilibriumProfile[]) || (ev.exactResults.PURE_NE as EquilibriumProfile[]) || []);
      setZeroSum((ev.exactResults.MINIMAX_LP as ZeroSumLPResult) || null);
      setAudit(ev.verificationAudit);
      setComputeMs(ev.computeMs);
    }
  };

  const updateCell = (r: number, c: number, p: number, val: string) => {
    if (!ugir?.normal?.matrix) return;
    const nextMatrix = ugir.normal.matrix.map((row, ri) =>
      row.map((cell, ci) => (ri === r && ci === c ? cell.map((v, pi) => (pi === p ? val : v)) : cell)),
    );
    const next: UGIRv2 = {
      ...ugir,
      normal: { ...ugir.normal, matrix: nextMatrix },
    };
    setUgir(next);
    if (isValidRationalStr(val)) {
      void runInstantSolve(next);
    }
  };

  const updateActionLabel = (playerIdx: number, actionIdx: number, label: string) => {
    if (!ugir?.normal) return;
    const actions = ugir.normal.actions.map((arr, pi) =>
      pi === playerIdx ? arr.map((a, ai) => (ai === actionIdx ? label : a)) : arr,
    );
    setUgir({ ...ugir, normal: { ...ugir.normal, actions } });
  };

  const addRow = () => {
    if (!ugir?.normal?.matrix) return;
    const n = ugir.normal.actions[1].length;
    const newRow = Array.from({ length: n }, () => ['0', '0']);
    const next: UGIRv2 = {
      ...ugir,
      normal: {
        ...ugir.normal,
        actions: [[...ugir.normal.actions[0], `R${ugir.normal.actions[0].length + 1}`], ugir.normal.actions[1]],
        matrix: [...ugir.normal.matrix, newRow],
      },
    };
    setUgir(next);
    void runInstantSolve(next);
  };

  const removeRow = () => {
    if (!ugir?.normal?.matrix || ugir.normal.actions[0].length <= 2) return;
    const next: UGIRv2 = {
      ...ugir,
      normal: {
        ...ugir.normal,
        actions: [ugir.normal.actions[0].slice(0, -1), ugir.normal.actions[1]],
        matrix: ugir.normal.matrix.slice(0, -1),
      },
    };
    setUgir(next);
    void runInstantSolve(next);
  };

  const addCol = () => {
    if (!ugir?.normal?.matrix) return;
    const next: UGIRv2 = {
      ...ugir,
      normal: {
        ...ugir.normal,
        actions: [ugir.normal.actions[0], [...ugir.normal.actions[1], `C${ugir.normal.actions[1].length + 1}`]],
        matrix: ugir.normal.matrix.map((row) => [...row, ['0', '0']]),
      },
    };
    setUgir(next);
    void runInstantSolve(next);
  };

  const removeCol = () => {
    if (!ugir?.normal?.matrix || ugir.normal.actions[1].length <= 2) return;
    const next: UGIRv2 = {
      ...ugir,
      normal: {
        ...ugir.normal,
        actions: [ugir.normal.actions[0], ugir.normal.actions[1].slice(0, -1)],
        matrix: ugir.normal.matrix.map((row) => row.slice(0, -1)),
      },
    };
    setUgir(next);
    void runInstantSolve(next);
  };

  const toggleZeroSum = () => {
    if (!ugir?.normal) return;
    const next: UGIRv2 = {
      ...ugir,
      normal: { ...ugir.normal, is_zero_sum: !ugir.normal.is_zero_sum },
    };
    setUgir(next);
    void runInstantSolve(next);
  };

  const handleSave = async () => {
    if (!ugir) return;
    setSaving(true);
    try {
      await saveGameModel(ugir, ugir.id);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingPanel title="Loading Matrix Studio…" />;
  if (!ugir || !ugir.normal?.matrix) {
    return (
      <div className="space-y-4">
        {error && <ErrorPanel title="Matrix Unavailable" message={error} fieldErrors={fieldErrors} />}
        <EmptyPanel
          title="No Normal Form Matrix"
          description="Use the Kuhn Tree or Bayesian & Coop views for this paradigm, or create a Normal Form model."
        />
      </div>
    );
  }

  const m = ugir.normal.actions[0].length;
  const n = ugir.normal.actions[1].length;
  const pureSet = new Set(nash.filter((eq) => eq.type === 'PURE').map((eq) => `${eq.rowIdx},${eq.colIdx}`));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">{ugir.title}</h1>
          <p className="text-xs text-slate-500">
            Exact rational payoff strings supported (e.g., <code className="font-mono-math">3/5</code>, <code className="font-mono-math">-2</code>, <code className="font-mono-math">1.25</code>).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleZeroSum}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
              ugir.normal.is_zero_sum
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {ugir.normal.is_zero_sum ? 'Zero-Sum LP: ON' : 'Zero-Sum LP: OFF'}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            onClick={() => runInstantSolve(ugir)}
            disabled={solving}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {solving ? 'Solving…' : 'Solve Instant'}
          </button>
        </div>
      </div>

      {error && <ErrorPanel message={error} fieldErrors={fieldErrors} />}

      {/* Split Pane */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Matrix Editor */}
        <section className="space-y-4 lg:col-span-8">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Payoff Bimatrix ({m} × {n})
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={addRow} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <Plus className="h-3 w-3" /> Row
                </button>
                <button onClick={removeRow} disabled={m <= 2} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                  <Minus className="h-3 w-3" /> Row
                </button>
                <button onClick={addCol} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <Plus className="h-3 w-3" /> Col
                </button>
                <button onClick={removeCol} disabled={n <= 2} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                  <Minus className="h-3 w-3" /> Col
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="w-36 border border-slate-200 bg-slate-50 p-2 text-left text-[11px] font-medium text-slate-500">
                      {ugir.players[0]} \ {ugir.players[1]}
                    </th>
                    {ugir.normal.actions[1].map((colLabel, j) => {
                      const elim = iesds?.eliminatedCols.includes(j);
                      return (
                        <th
                          key={j}
                          className={`border border-slate-200 p-2 text-center ${
                            elim ? 'bg-red-50/70 line-through opacity-60' : 'bg-slate-50'
                          }`}
                        >
                          <input
                            value={colLabel}
                            onChange={(e) => updateActionLabel(1, j, e.target.value)}
                            className="w-full bg-transparent text-center text-xs font-semibold text-slate-800 focus:outline-none"
                          />
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {ugir.normal.actions[0].map((rowLabel, i) => {
                    const rowElim = iesds?.eliminatedRows.includes(i);
                    return (
                      <tr key={i}>
                        <td
                          className={`border border-slate-200 p-2 ${
                            rowElim ? 'bg-red-50/70 line-through opacity-60' : 'bg-slate-50'
                          }`}
                        >
                          <input
                            value={rowLabel}
                            onChange={(e) => updateActionLabel(0, i, e.target.value)}
                            className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
                          />
                        </td>
                        {ugir.normal!.matrix![i].map((cell, j) => {
                          const colElim = iesds?.eliminatedCols.includes(j);
                          const isPure = pureSet.has(`${i},${j}`);
                          const p0Bad = !isValidRationalStr(cell[0]);
                          const p1Bad = !isValidRationalStr(cell[1]);
                          return (
                            <td
                              key={j}
                              className={`border p-2.5 transition-colors ${
                                isPure
                                  ? 'border-emerald-400 bg-emerald-50/60'
                                  : rowElim || colElim
                                    ? 'border-slate-200 bg-slate-100/70 opacity-60'
                                    : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-center gap-1.5">
                                <input
                                  aria-label={`Payoff P1 row ${i} col ${j}`}
                                  value={cell[0]}
                                  onChange={(e) => updateCell(i, j, 0, e.target.value)}
                                  className={`w-16 rounded border px-1.5 py-1 text-center font-mono-math text-xs focus:outline-none ${
                                    p0Bad ? 'border-red-500 bg-red-50 text-red-900' : 'border-slate-200 bg-white text-slate-900 focus:border-blue-500'
                                  }`}
                                />
                                <span className="text-slate-300">,</span>
                                <input
                                  aria-label={`Payoff P2 row ${i} col ${j}`}
                                  value={cell[1]}
                                  onChange={(e) => updateCell(i, j, 1, e.target.value)}
                                  className={`w-16 rounded border px-1.5 py-1 text-center font-mono-math text-xs focus:outline-none ${
                                    p1Bad ? 'border-red-500 bg-red-50 text-red-900' : 'border-slate-200 bg-white text-slate-900 focus:border-blue-500'
                                  }`}
                                />
                              </div>
                              {isPure && (
                                <div className="mt-1 text-center text-[10px] font-semibold tracking-wide text-emerald-700 uppercase">
                                  Pure NE
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {!(m === 2 && n === 2) && !ugir.normal.is_zero_sum && (
              <div className="mt-4">
                <DisabledNotice reason="General m×n mixed Nash equilibria use Support Enumeration / Lemke-Howson in the Solver & Proofs view." />
              </div>
            )}
          </div>
        </section>

        {/* Live Solve Panel */}
        <aside className="space-y-4 lg:col-span-4">
          {/* Verification badge */}
          {audit && (
            <div
              id="matrix-verifier-badge"
              className={`rounded-lg border p-3.5 ${
                audit.status === 'VERIFIED_EXACT'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : audit.status === 'NUMERICAL_EPSILON'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {audit.status === 'VERIFIED_EXACT' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : audit.status === 'NUMERICAL_EPSILON' ? (
                    <TriangleAlert className="h-4 w-4 text-amber-600" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-red-600" />
                  )}
                  <span>{audit.status}</span>
                </div>
                <span className="font-mono-math text-[11px] opacity-80">{computeMs.toFixed(1)} ms</span>
              </div>
              <p className="mt-1 font-mono-math text-[11px] opacity-80">
                max_deviation = {audit.max_deviation} · checks = {audit.checks.length}
              </p>
            </div>
          )}

          {/* Nash Equilibria */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Nash Equilibria ({nash.length})
            </h2>
            <div className="mt-3 space-y-2.5">
              {nash.length === 0 ? (
                <p className="text-xs text-slate-500">No pure NE found. Open Solver & Proofs for mixed support enumeration.</p>
              ) : (
                nash.map((eq, idx) => (
                  <div key={idx} className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-800">
                        NE #{idx + 1} · {eq.type}
                      </span>
                      <span className="font-mono-math text-[11px] text-slate-600">
                        ({Object.values(eq.payoffs).join(', ')})
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-1 font-mono-math text-[11px] text-slate-700">
                      {Object.entries(eq.players).map(([pl, probs]) => (
                        <div key={pl}>
                          <span className="font-semibold">{pl}:</span> ({probs.join(', ')})
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Zero-Sum LP Saddle Point */}
          {zeroSum && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4">
              <h2 className="text-xs font-semibold tracking-wider text-blue-800 uppercase">
                Zero-Sum Minimax LP (HiGHS)
              </h2>
              <div className="mt-2.5 space-y-1.5 font-mono-math text-xs text-slate-900">
                <div>Value v* = <strong>{zeroSum.value}</strong></div>
                <div>X* (Row) = ({zeroSum.rowStrategy.join(', ')})</div>
                <div>Y* (Col) = ({zeroSum.colStrategy.join(', ')})</div>
                <div className="pt-1 text-[11px] text-blue-900">
                  Saddle Check: {zeroSum.saddleVerified ? 'PASS' : 'FAIL'} ({zeroSum.status})
                </div>
              </div>
            </div>
          )}

          {/* IESDS Log */}
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              IESDS Elimination Log
            </h2>
            {iesds && iesds.steps.length > 0 ? (
              <ol className="mt-2.5 space-y-1.5 text-xs text-slate-700">
                {iesds.steps.map((s) => (
                  <li key={s.round} className="rounded bg-slate-50 px-2.5 py-1.5">
                    <span className="font-mono-math font-semibold text-slate-500">R{s.round}:</span>{' '}
                    {s.playerName} drops <strong className="text-red-700">{s.eliminatedAction}</strong> (dominated by{' '}
                    <strong className="text-emerald-700">{s.dominatedBy}</strong>)
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-xs text-slate-500">No strictly dominated strategies eliminated.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
