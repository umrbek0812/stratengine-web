import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Cloud, Play } from 'lucide-react';
import { getGameModel, saveGameModel } from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import { computeRouter } from '../lib/computeRouter';
import type { UGIRv2 } from '../lib/ugir';
import type { ProofStep, SolverName, TheoremAuditReport } from '../types/protocol';
import { VerificationBanner } from '../components/VerificationBanner';
import { KaTeXBlock } from '../components/KaTeXBlock';
import { PlotlyChart } from '../components/PlotlyChart';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';

function applicableSolvers(ugir: UGIRv2): SolverName[] {
  const out: SolverName[] = [];
  if (ugir.normal) {
    out.push('IESDS', 'NASH_EXACT', 'MAXMIN', 'PARETO', 'CORRELATED_EQ');
    if (ugir.normal.is_zero_sum) out.push('MINIMAX_LP');
  }
  if (ugir.extensive) {
    out.push('SPE', 'EXTENSIVE_TO_NORMAL');
  }
  if (ugir.repeated) {
    if (ugir.repeated.subtype === 'STOCHASTIC_MARKOV') out.push('MARKOV_VI');
    else out.push('FOLK_DELTA');
  }
  if (ugir.bayesian) {
    if (ugir.bayesian.subtype === 'FIRST_PRICE_AUCTION') out.push('AUCTION_FPA');
    else if (ugir.bayesian.subtype === 'DOUBLE_AUCTION') out.push('AUCTION_DOUBLE');
    else if (ugir.bayesian.subtype === 'SIGNALING') out.push('PBE');
    else out.push('BNE_STATIC');
  }
  if (ugir.cooperative) {
    if (ugir.cooperative.subtype === 'TU_GAME' && ugir.cooperative.characteristic_fn) {
      out.push('CORE_LP', 'SHAPLEY', 'NUCLEOLUS');
    } else if (ugir.cooperative.subtype === 'NASH_BARGAINING') {
      out.push('NASH_BARGAINING');
    } else if (ugir.cooperative.subtype === 'TTC') {
      out.push('TTC');
    }
  }
  if (ugir.mechanism) {
    out.push(ugir.mechanism.subtype === 'VCG' ? 'VCG' : 'PRINCIPAL_AGENT');
  }
  return Array.from(new Set(out));
}

export function SolverInspectorView() {
  const { id } = useParams<{ id: string }>();
  const [ugir, setUgir] = useState<UGIRv2 | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, unknown>>({});
  const [audit, setAudit] = useState<TheoremAuditReport | null>(null);
  const [tier, setTier] = useState<string | undefined>(undefined);
  const [computeMs, setComputeMs] = useState<number | undefined>(undefined);
  const [proofSteps, setProofSteps] = useState<ProofStep[]>([]);
  const [cloudHint, setCloudHint] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        let model = id ? await getGameModel(id) : undefined;
        if (!model && id) {
          const tpl = GOLDEN_TEMPLATES.find((t) => t.ugir.id === id);
          if (tpl) model = await saveGameModel(tpl.ugir, tpl.ugir.id);
        }
        if (model) {
          setUgir(model.ugir_payload);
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
  }, [id]);

  const solvers = useMemo(() => (ugir ? applicableSolvers(ugir) : []), [ugir]);

  const runAll = async (preferredTier: 'AUTO' | 'BROWSER_ONLY' | 'CLOUD_BURST' = 'AUTO') => {
    if (!ugir) return;
    setRunning(true);
    setError(null);
    setCloudHint(null);
    const ev = await computeRouter.solve(
      {
        requestId: `inspect-${Date.now()}`,
        ugir,
        solvers,
        preferredTier,
      },
      undefined,
      { skipCache: true },
    );
    setRunning(false);
    if (ev.type === 'ERROR') {
      if (ev.code === 'CLOUD_REQUIRED') {
        setCloudHint(ev.message);
      } else {
        setError(ev.message);
      }
      return;
    }
    if (ev.type === 'VERIFIED_RESULT') {
      setResults(ev.exactResults);
      setAudit(ev.verificationAudit);
      setTier(ev.tier);
      setComputeMs(ev.computeMs);
      setProofSteps(ev.proofSteps || []);
    }
  };

  const paretoChart = useMemo(() => {
    const pareto = results.PARETO as { all_points?: Array<{ label: string; x: number; y: number }>; frontier?: Array<{ payoffs: Record<string, string>; strategy_labels: Record<string, string> }> } | undefined;
    if (!pareto?.all_points || !ugir) return null;
    const p0 = ugir.players[0];
    const p1 = ugir.players[1];
    const fPoints = (pareto.frontier || []).map((f) => ({
      x: Number(evalFracSafe(f.payoffs[p0])),
      y: Number(evalFracSafe(f.payoffs[p1])),
      label: `(${Object.values(f.strategy_labels).join(',')})`,
    }));
    return {
      data: [
        {
          type: 'scatter',
          mode: 'markers+text',
          name: 'Outcomes',
          x: pareto.all_points.map((p) => p.x),
          y: pareto.all_points.map((p) => p.y),
          text: pareto.all_points.map((p) => p.label),
          textposition: 'top center',
          marker: { size: 9, color: '#64748B' },
        },
        {
          type: 'scatter',
          mode: 'markers',
          name: 'Pareto Frontier',
          x: fPoints.map((p) => p.x),
          y: fPoints.map((p) => p.y),
          marker: { size: 12, color: '#059669', symbol: 'diamond' },
        },
      ],
      layout: {
        title: { text: 'Outcome Space & Pareto Frontier', font: { size: 13 } },
        xaxis: { title: `${p0} Payoff` },
        yaxis: { title: `${p1} Payoff` },
      },
    };
  }, [results, ugir]);

  if (loading) return <LoadingPanel title="Loading Solver & Proof Inspector…" />;
  if (!ugir) return <ErrorPanel message={error || 'Model unavailable.'} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Solver & Math Proof Inspector — {ugir.title}
          </h1>
          <p className="text-xs text-slate-500">
            Executes applicable solvers ({solvers.join(', ')}) gated by the independent Theorem Verifier.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            id="btn-run-all-solvers"
            onClick={() => runAll('AUTO')}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Running & Auditing…' : 'Run All Solvers'}
          </button>
        </div>
      </div>

      {cloudHint && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <div className="text-xs text-amber-900">
            <strong>Cloud Burst Recommended:</strong> {cloudHint}
          </div>
          <button
            onClick={() => runAll('CLOUD_BURST')}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
          >
            <Cloud className="h-3.5 w-3.5" /> Send to Cloud Burst
          </button>
        </div>
      )}

      {error && <ErrorPanel message={error} />}
      <VerificationBanner audit={audit} tier={tier} computeMs={computeMs} />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: KaTeX Proofs & Charts */}
        <div className="space-y-4 lg:col-span-7">
          {proofSteps.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Step-by-Step Mathematical Proofs (KaTeX)
              </h2>
              {proofSteps.map((st, idx) => (
                <div key={idx} className="rounded-md border border-slate-100 bg-slate-50/70 p-3.5">
                  <div className="text-xs font-semibold text-slate-800">{st.title}</div>
                  <div className="my-2">
                    <KaTeXBlock latex={st.latex} />
                  </div>
                  {st.explanation && <p className="text-[11px] text-slate-600">{st.explanation}</p>}
                </div>
              ))}
            </div>
          )}

          {paretoChart && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <PlotlyChart data={paretoChart.data} layout={paretoChart.layout} height={340} />
            </div>
          )}

          {Object.keys(results).length === 0 && !running && (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              Click <strong>Run All Solvers</strong> to execute exact calculations, Theorem Verifier checks, and KaTeX proofs.
            </div>
          )}
        </div>

        {/* Right: Structured Results */}
        <div className="space-y-3 lg:col-span-5">
          {Object.entries(results).map(([solverName, payload]) => (
            <div key={solverName} className="rounded-lg border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-semibold tracking-wider text-blue-800 uppercase">{solverName}</h3>
              <pre className="mt-2 max-h-64 overflow-auto rounded bg-slate-50 p-2.5 font-mono-math text-[11px] text-slate-800">
                {JSON.stringify(payload, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function evalFracSafe(s: string): number {
  if (!s) return 0;
  if (s.includes('/')) {
    const [a, b] = s.split('/');
    return Number(a) / Number(b);
  }
  return Number(s);
}
