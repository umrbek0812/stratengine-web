import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, Download, FileText, Play } from 'lucide-react';
import { getGameModel, saveGameModel } from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import { computeRouter } from '../lib/computeRouter';
import { downloadDecisionDocx, downloadDecisionPdf } from '../lib/reportExport';
import type { UGIRv2 } from '../lib/ugir';
import type { DecisionSynthesisResult, DecisionWeights, SolverName, TheoremAuditReport } from '../types/protocol';
import { VerificationBanner } from '../components/VerificationBanner';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';

function solversForSynthesis(ugir: UGIRv2): SolverName[] {
  const s: SolverName[] = [];
  if (ugir.normal) s.push('NASH_EXACT', 'MAXMIN', 'PARETO', 'ESS');
  if (ugir.extensive) s.push('SPE');
  if (ugir.repeated) s.push('FOLK_DELTA');
  if (ugir.cooperative?.characteristic_fn) s.push('CORE_LP', 'SHAPLEY');
  if (ugir.bayesian?.subtype === 'FIRST_PRICE_AUCTION') s.push('AUCTION_FPA');
  s.push('SYNTHESIZE');
  return Array.from(new Set(s));
}

export function DecisionSynthesizerView() {
  const { id } = useParams<{ id: string }>();
  const [ugir, setUgir] = useState<UGIRv2 | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [synthesis, setSynthesis] = useState<DecisionSynthesisResult | null>(null);
  const [audit, setAudit] = useState<TheoremAuditReport | null>(null);
  const [weights, setWeights] = useState<DecisionWeights>({ payoff: 40, risk: 35, fairness: 25 });
  const [exportMsg, setExportMsg] = useState<string | null>(null);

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
        if (model) setUgir(model.ugir_payload);
        else setError(`Model "${id}" not found.`);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [id]);

  const runSynthesis = async () => {
    if (!ugir) return;
    setRunning(true);
    setError(null);
    const ev = await computeRouter.solve(
      {
        requestId: `synth-${Date.now()}`,
        ugir,
        solvers: solversForSynthesis(ugir),
        weights: {
          payoff: weights.payoff / 100,
          risk: weights.risk / 100,
          fairness: weights.fairness / 100,
        },
      },
      undefined,
      { skipCache: true },
    );
    setRunning(false);
    if (ev.type === 'ERROR') {
      setError(ev.message);
      return;
    }
    if (ev.type === 'VERIFIED_RESULT') {
      setSynthesis((ev.exactResults.SYNTHESIZE as DecisionSynthesisResult) || null);
      setAudit(ev.verificationAudit);
    }
  };

  // Live re-ranking when user drags weight sliders
  const liveSynthesis = useMemo<DecisionSynthesisResult | null>(() => {
    if (!synthesis) return null;
    const sum = Math.max(1, weights.payoff + weights.risk + weights.fairness);
    const wp = weights.payoff / sum;
    const wr = weights.risk / sum;
    const wf = weights.fairness / sum;
    const reranked = synthesis.matrix
      .map((r) => ({
        ...r,
        compositeScore: Math.round((wp * r.payoffScore + wr * r.riskScore + wf * r.fairnessScore) * 10) / 10,
      }))
      .sort((a, b) => b.compositeScore - a.compositeScore)
      .map((r, idx) => ({ ...r, rank: idx + 1 }));
    return {
      ...synthesis,
      weights: { payoff: wp, risk: wr, fairness: wf },
      matrix: reranked,
      recommendedStrategy: reranked[0]?.strategy || synthesis.recommendedStrategy,
      summary: `Weighted synthesis (Payoff ${(wp * 100).toFixed(0)}%, Risk ${(wr * 100).toFixed(0)}%, Fairness ${(wf * 100).toFixed(0)}%) ranks '${reranked[0]?.strategy || 'N/A'}' #1.`,
    };
  }, [synthesis, weights]);

  const handleExportDocx = async () => {
    if (!ugir || !liveSynthesis) return;
    await downloadDecisionDocx(ugir, liveSynthesis, audit);
    setExportMsg('DOCX decision report generated offline.');
  };

  const handleExportPdf = () => {
    if (!ugir || !liveSynthesis) return;
    downloadDecisionPdf(ugir, liveSynthesis, audit);
    setExportMsg('PDF decision report generated offline.');
  };

  if (loading) return <LoadingPanel title="Loading Decision Synthesizer…" />;
  if (!ugir) return <ErrorPanel message={error || 'Model unavailable.'} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Decision Synthesizer — {ugir.title}
          </h1>
          <p className="text-xs text-slate-500">
            Cross-model decision matrix integrating NE, Maxmin, SPE, Folk δ*, Shapley/Core, and ESS with offline PDF/DOCX export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-run-synthesis"
            onClick={runSynthesis}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> {running ? 'Synthesizing…' : 'Synthesize Decision'}
          </button>
          <button
            id="btn-export-docx"
            onClick={handleExportDocx}
            disabled={!liveSynthesis}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <FileText className="h-3.5 w-3.5" /> Export DOCX
          </button>
          <button
            id="btn-export-pdf"
            onClick={handleExportPdf}
            disabled={!liveSynthesis}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {error && <ErrorPanel message={error} />}
      {exportMsg && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
          {exportMsg}
        </div>
      )}
      <VerificationBanner audit={audit} />

      {/* Decision Weight Sliders */}
      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div>
          <div className="flex justify-between text-xs font-medium text-slate-700">
            <span>Expected Payoff Weight</span>
            <span className="font-mono-math">{weights.payoff}%</span>
          </div>
          <input type="range" min={0} max={100} value={weights.payoff} onChange={(e) => setWeights({ ...weights, payoff: Number(e.target.value) })} className="mt-1.5 w-full" />
        </div>
        <div>
          <div className="flex justify-between text-xs font-medium text-slate-700">
            <span>Risk Aversion / Security Weight</span>
            <span className="font-mono-math">{weights.risk}%</span>
          </div>
          <input type="range" min={0} max={100} value={weights.risk} onChange={(e) => setWeights({ ...weights, risk: Number(e.target.value) })} className="mt-1.5 w-full" />
        </div>
        <div>
          <div className="flex justify-between text-xs font-medium text-slate-700">
            <span>Fairness / Cooperation Weight</span>
            <span className="font-mono-math">{weights.fairness}%</span>
          </div>
          <input type="range" min={0} max={100} value={weights.fairness} onChange={(e) => setWeights({ ...weights, fairness: Number(e.target.value) })} className="mt-1.5 w-full" />
        </div>
      </section>

      {liveSynthesis ? (
        <div className="space-y-5">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4">
            <div className="text-[11px] font-semibold tracking-wider text-blue-800 uppercase">Top Recommendation</div>
            <div className="mt-1 text-lg font-semibold text-slate-900">{liveSynthesis.recommendedStrategy}</div>
            <p className="mt-1 text-xs text-slate-700">{liveSynthesis.summary}</p>
            {Object.keys(liveSynthesis.paradigmHighlights).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {Object.entries(liveSynthesis.paradigmHighlights).map(([k, v]) => (
                  <span key={k} className="rounded border border-blue-200 bg-white px-2 py-1 font-mono-math text-[11px] text-slate-800">
                    <strong>{k}:</strong> {v}
                  </span>
                ))}
              </div>
            )}
          </div>

          {liveSynthesis.alerts.length > 0 && (
            <div className="space-y-2">
              {liveSynthesis.alerts.map((al, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
                    al.severity === 'critical'
                      ? 'border-red-200 bg-red-50 text-red-900'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold">{al.title}</div>
                    <p className="mt-0.5">{al.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="data-table w-full border-collapse text-left text-xs">
              <thead>
                <tr>
                  <th className="px-4 py-2.5">Rank</th>
                  <th className="px-4 py-2.5">Strategy</th>
                  <th className="px-4 py-2.5">Payoff</th>
                  <th className="px-4 py-2.5">Risk Security</th>
                  <th className="px-4 py-2.5">Fairness</th>
                  <th className="px-4 py-2.5">Composite</th>
                  <th className="px-4 py-2.5">Tags</th>
                </tr>
              </thead>
              <tbody>
                {liveSynthesis.matrix.map((r) => (
                  <tr key={r.strategy} className={r.rank === 1 ? 'bg-emerald-50/40' : ''}>
                    <td className="px-4 py-3 font-mono-math font-bold">#{r.rank}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{r.strategy}</div>
                      <div className="text-[11px] text-slate-500">{r.notes}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-math">{r.payoffScore.toFixed(1)}</td>
                    <td className="px-4 py-3 font-mono-math">{r.riskScore.toFixed(1)}</td>
                    <td className="px-4 py-3 font-mono-math">{r.fairnessScore.toFixed(1)}</td>
                    <td className="px-4 py-3 font-mono-math font-bold text-blue-800">{r.compositeScore.toFixed(1)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {r.tags.map((t) => (
                          <span key={t} className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono-math text-[10px] font-medium text-slate-700">
                            {t}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
          Click <strong>Synthesize Decision</strong> to aggregate all applicable paradigms into a ranked Decision Matrix ready for offline DOCX/PDF export.
        </div>
      )}
    </div>
  );
}
