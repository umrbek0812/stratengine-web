import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Cloud, Pause, Play, RotateCcw } from 'lucide-react';
import { getGameModel, saveGameModel } from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import { computeRouter } from '../lib/computeRouter';
import type { UGIRv2 } from '../lib/ugir';
import type { TheoremAuditReport } from '../types/protocol';
import { PlotlyChart } from '../components/PlotlyChart';
import { VerificationBanner } from '../components/VerificationBanner';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';

interface TickPoint {
  gen: number;
  shares: Record<string, number>;
}

export function AbmLabView() {
  const { id } = useParams<{ id: string }>();
  const [ugir, setUgir] = useState<UGIRv2 | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cloudHint, setCloudHint] = useState<string | null>(null);

  const [popN, setPopN] = useState(200);
  const [gensG, setGensG] = useState(300);
  const [roundsK, setRoundsK] = useState(5);
  const [mu, setMu] = useState(0.01);
  const [rho, setRho] = useState(0.2);
  const [topology, setTopology] = useState<'RANDOM' | 'SPATIAL'>('RANDOM');

  const [ticks, setTicks] = useState<TickPoint[]>([]);
  const [odeData, setOdeData] = useState<{ t: number[]; trajectories: Record<string, number[]> } | null>(null);
  const [essData, setEssData] = useState<{ is_ess: boolean; candidate: Record<string, number>; details: string[] } | null>(null);
  const [audit, setAudit] = useState<TheoremAuditReport | null>(null);
  const [theoShare, setTheoShare] = useState<Record<string, number> | null>(null);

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
        if (!model) {
          const hd = GOLDEN_TEMPLATES.find((t) => t.key === 'tf07-hawk-dove-abm')!;
          model = await saveGameModel(hd.ugir, hd.ugir.id);
        }
        if (!model.ugir_payload.normal) {
          setError('Evolutionary ABM requires a 2-player symmetric Normal Form payoff matrix. Open TF-07 Hawk–Dove.');
          setUgir(null);
        } else {
          setUgir(model.ugir_payload);
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [id]);

  const handleRun = async (preferredTier: 'AUTO' | 'CLOUD_BURST' = 'AUTO') => {
    if (!ugir) return;
    setRunning(true);
    setPaused(false);
    pausedRef.current = false;
    setError(null);
    setCloudHint(null);
    setTicks([]);

    const ev = await computeRouter.solve(
      {
        requestId: `abm-${Date.now()}`,
        ugir,
        solvers: preferredTier === 'CLOUD_BURST' ? ['ABM'] : ['ABM', 'REPLICATOR_ODE', 'ESS'],
        preferredTier,
        abmParams: {
          N: popN,
          G: gensG,
          K: roundsK,
          mu: String(mu),
          rho: String(rho),
          topology,
          seed: 42,
          tick_every: Math.max(1, Math.floor(gensG / 30)),
        },
      },
      (msg) => {
        if (msg.type === 'ABM_TICK' && !pausedRef.current) {
          setTicks((prev) => [...prev, { gen: msg.gen, shares: msg.shares }]);
        }
      },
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
      const abm = ev.exactResults.ABM as {
        generations: number[];
        shares_history: Record<string, number[]>;
        theoretical_share?: Record<string, number> | null;
      } | undefined;
      if (abm?.generations && abm.shares_history) {
        const names = Object.keys(abm.shares_history);
        setTicks(
          abm.generations.map((g, idx) => ({
            gen: g,
            shares: Object.fromEntries(names.map((nm) => [nm, abm.shares_history[nm][idx]])),
          })),
        );
        setTheoShare(abm.theoretical_share || null);
      }
      const ode = ev.exactResults.REPLICATOR_ODE as { t: number[]; trajectories: Record<string, number[]> } | undefined;
      if (ode) setOdeData(ode);
      const ess = ev.exactResults.ESS as { is_ess: boolean; candidate: Record<string, number>; details: string[] } | undefined;
      if (ess) setEssData(ess);
      setAudit(ev.verificationAudit);
    }
  };

  const handleReset = () => {
    setTicks([]);
    setOdeData(null);
    setEssData(null);
    setAudit(null);
    setTheoShare(null);
    setError(null);
    setCloudHint(null);
  };

  const abmPlot = useMemo(() => {
    if (ticks.length === 0) return null;
    const names = Object.keys(ticks[0].shares);
    const colors = ['#1D4ED8', '#059669', '#D97706', '#DC2626'];
    const traces: unknown[] = names.map((nm, idx) => ({
      type: 'scatter',
      mode: 'lines',
      name: `ABM ${nm}`,
      x: ticks.map((t) => t.gen),
      y: ticks.map((t) => t.shares[nm]),
      line: { color: colors[idx % colors.length], width: 2 },
    }));
    if (theoShare && names.length > 0 && theoShare[names[0]] !== undefined) {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: `Theoretical NE (${names[0]}=${theoShare[names[0]].toFixed(3)})`,
        x: [ticks[0].gen, ticks[ticks.length - 1].gen],
        y: [theoShare[names[0]], theoShare[names[0]]],
        line: { color: '#0F172A', width: 1.5, dash: 'dash' },
      });
    }
    return {
      data: traces,
      layout: {
        title: { text: 'Live ABM Population Strategy Shares', font: { size: 13 } },
        xaxis: { title: 'Generation (g)' },
        yaxis: { title: 'Share', range: [0, 1] },
      },
    };
  }, [ticks, theoShare]);

  const odePlot = useMemo(() => {
    if (!odeData) return null;
    const names = Object.keys(odeData.trajectories);
    const colors = ['#1D4ED8', '#059669', '#D97706', '#DC2626'];
    if (names.length === 3) {
      return {
        data: [
          {
            type: 'scatter3d',
            mode: 'lines',
            name: 'Simplex Trajectory',
            x: odeData.trajectories[names[0]],
            y: odeData.trajectories[names[1]],
            z: odeData.trajectories[names[2]],
            line: { color: '#1D4ED8', width: 4 },
          },
        ],
        layout: {
          title: { text: '3D Simplex Replicator Phase Portrait', font: { size: 13 } },
        },
      };
    }
    return {
      data: names.map((nm, idx) => ({
        type: 'scatter',
        mode: 'lines',
        name: `ODE ${nm}`,
        x: odeData.t,
        y: odeData.trajectories[nm],
        line: { color: colors[idx % colors.length], width: 2 },
      })),
      layout: {
        title: { text: 'Replicator Dynamics ODE Trajectory', font: { size: 13 } },
        xaxis: { title: 'Time (t)' },
        yaxis: { title: 'Share x_i(t)', range: [0, 1] },
      },
    };
  }, [odeData]);

  if (loading) return <LoadingPanel title="Loading Evolutionary ABM Lab…" />;
  if (!ugir) return <ErrorPanel message={error || 'Model unavailable.'} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Evolutionary ABM Lab — {ugir.title}
          </h1>
          <p className="text-xs text-slate-500">
            Vectorized NumPy simulation streaming live generation ticks, Replicator Dynamics ODE, and Maynard Smith ESS verification.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleRun('AUTO')}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> {running ? 'Simulating…' : 'Play Simulation'}
          </button>
          <button
            onClick={() => {
              pausedRef.current = !pausedRef.current;
              setPaused(pausedRef.current);
            }}
            disabled={!running}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Pause className="h-3.5 w-3.5" /> {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>

      {cloudHint && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <span className="text-xs text-amber-900">
            <strong>Cloud Burst Recommended:</strong> {cloudHint}
          </span>
          <button
            onClick={() => handleRun('CLOUD_BURST')}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
          >
            <Cloud className="h-3.5 w-3.5" /> Send to Cloud Burst
          </button>
        </div>
      )}

      {error && <ErrorPanel message={error} />}
      <VerificationBanner audit={audit} />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls */}
        <aside className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 lg:col-span-3">
          <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Parameters</h2>

          <div>
            <div className="flex justify-between text-xs">
              <span>Population N</span>
              <span className="font-mono-math font-semibold">{popN}</span>
            </div>
            <input type="range" min={20} max={2000} step={20} value={popN} onChange={(e) => setPopN(Number(e.target.value))} className="mt-1 w-full" />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span>Generations G</span>
              <span className="font-mono-math font-semibold">{gensG}</span>
            </div>
            <input type="range" min={50} max={15000} step={50} value={gensG} onChange={(e) => setGensG(Number(e.target.value))} className="mt-1 w-full" />
            {gensG > 10000 && <p className="mt-0.5 text-[10px] text-amber-700">&gt;10k gens routes to Tier 2 Cloud Burst.</p>}
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span>Rounds / Gen (K)</span>
              <span className="font-mono-math font-semibold">{roundsK}</span>
            </div>
            <input type="range" min={1} max={50} value={roundsK} onChange={(e) => setRoundsK(Number(e.target.value))} className="mt-1 w-full" />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span>Mutation μ</span>
              <span className="font-mono-math font-semibold">{mu.toFixed(3)}</span>
            </div>
            <input type="range" min={0} max={0.2} step={0.005} value={mu} onChange={(e) => setMu(Number(e.target.value))} className="mt-1 w-full" />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span>Replacement ρ</span>
              <span className="font-mono-math font-semibold">{rho.toFixed(2)}</span>
            </div>
            <input type="range" min={0.05} max={1.0} step={0.05} value={rho} onChange={(e) => setRho(Number(e.target.value))} className="mt-1 w-full" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Pairing Topology</label>
            <select
              value={topology}
              onChange={(e) => setTopology(e.target.value as 'RANDOM' | 'SPATIAL')}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
            >
              <option value="RANDOM">Well-Mixed Random</option>
              <option value="SPATIAL">Spatial 1D Ring</option>
            </select>
          </div>

          {essData && (
            <div className={`rounded-md border p-3 text-xs ${essData.is_ess ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
              <div className="font-semibold">ESS Status: {essData.is_ess ? 'STABLE (ESS)' : 'NOT ESS'}</div>
              <div className="mt-1 font-mono-math text-[11px]">
                {Object.entries(essData.candidate).map(([k, v]) => `${k}=${v}`).join(', ')}
              </div>
              <p className="mt-1 text-[11px] opacity-85">{essData.details[0]}</p>
            </div>
          )}
        </aside>

        {/* Live Charts */}
        <div className="space-y-4 lg:col-span-9">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            {abmPlot ? (
              <PlotlyChart data={abmPlot.data} layout={abmPlot.layout} height={310} />
            ) : (
              <div className="flex h-[310px] items-center justify-center text-xs text-slate-500">
                Adjust parameters and click <strong>Play Simulation</strong> to stream live ABM strategy convergence.
              </div>
            )}
          </div>
          {odePlot && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <PlotlyChart data={odePlot.data} layout={odePlot.layout} height={310} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
