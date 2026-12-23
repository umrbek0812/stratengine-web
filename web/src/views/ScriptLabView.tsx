import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { Play, RotateCcw, Save } from 'lucide-react';
import { getGameModel, saveGameModel } from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import { computeRouter } from '../lib/computeRouter';
import type { UGIRv2 } from '../lib/ugir';
import { PlotlyChart } from '../components/PlotlyChart';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';

const SCRIPT_TEMPLATES: Record<string, { label: string; code: string }> = {
  cournot: {
    label: '1. Custom Cournot / Stackelberg Payoff',
    code: `# Custom continuous payoff with nonlinear cost (runs inside Pyodide sandbox)
import numpy as np

a, c1, c2 = 12.0, 0.0, 0.5
q1 = np.linspace(0, 6, 40)
q2_br = np.maximum(0, (a - c2 - q1) / 2)
pi1_stackelberg = (a - q1 - q2_br - c1) * q1 - 0.1 * q1**2

best_idx = int(np.argmax(pi1_stackelberg))
print(f"Stackelberg optimal q1* = {q1[best_idx]:.3f}, profit = {pi1_stackelberg[best_idx]:.3f}")
emit_plot(
    [{"type": "scatter", "mode": "lines", "name": "Leader Profit", "x": q1.tolist(), "y": pi1_stackelberg.tolist()}],
    {"title": {"text": "Nonlinear Stackelberg Leader Profit"}, "xaxis": {"title": "q1"}, "yaxis": {"title": "Profit"}}
)
result = {"q1_star": float(q1[best_idx]), "profit": float(pi1_stackelberg[best_idx])}
`,
  },
  abm_strategies: {
    label: '2. Repeated ABM Strategy Tournament (TfT, Grim, Pavlov, GTfT)',
    code: `# Round-robin tournament in pure Python
PAYOFF = {('C','C'): 3, ('C','D'): 0, ('D','C'): 5, ('D','D'): 1}

class TitForTat:
    def move(self, my_h, opp_h): return 'C' if not opp_h else opp_h[-1]

class GrimTrigger:
    def move(self, my_h, opp_h): return 'D' if 'D' in opp_h else 'C'

class Pavlov:
    def move(self, my_h, opp_h):
        if not my_h: return 'C'
        return my_h[-1] if my_h[-1] == opp_h[-1] else ('D' if my_h[-1] == 'C' else 'C')

class GenerousTfT:
    def move(self, my_h, opp_h):
        if not opp_h: return 'C'
        return 'C' if opp_h[-1] == 'C' else ('C' if len(opp_h) % 5 == 0 else 'D')

strats = {"TfT": TitForTat, "Grim": GrimTrigger, "Pavlov": Pavlov, "GTfT": GenerousTfT}
scores = {k: 0 for k in strats}
for n1, c1 in strats.items():
    for n2, c2 in strats.items():
        s1, s2 = c1(), c2()
        h1, h2 = [], []
        for _ in range(50):
            m1, m2 = s1.move(h1, h2), s2.move(h2, h1)
            scores[n1] += PAYOFF[(m1, m2)]
            scores[n2] += PAYOFF[(m2, m1)]
            h1.append(m1); h2.append(m2)
for k, v in sorted(scores.items(), key=lambda kv: -kv[1]):
    print(f"{k:8s}: {v}")
emit_plot([{"type": "bar", "x": list(scores.keys()), "y": list(scores.values())}], {"title": {"text": "Tournament Scores"}})
result = scores
`,
  },
  sensitivity: {
    label: '3. Folk Theorem Sensitivity Sweep',
    code: `# Sensitivity sweep of minimum discount factor delta* across Cournot parameters
import numpy as np
from fractions import Fraction

deltas = np.linspace(0.1, 0.99, 50)
pi_m, pi_n, pi_d = 18.0, 16.0, 20.25  # a=12, c=0
delta_star = (pi_d - pi_m) / (pi_d - pi_n)
pv_collude = pi_m / (1 - deltas)
pv_deviate = pi_d + (deltas * pi_n) / (1 - deltas)
print(f"Exact Cournot delta* = {Fraction(9, 17)} ({delta_star:.6f})")
emit_plot(
    [
        {"type": "scatter", "mode": "lines", "name": "Collude PV", "x": deltas.tolist(), "y": pv_collude.tolist()},
        {"type": "scatter", "mode": "lines", "name": "Deviate PV", "x": deltas.tolist(), "y": pv_deviate.tolist()},
    ],
    {"title": {"text": "Grim Trigger Present Value vs Discount Factor δ"}, "xaxis": {"title": "δ"}, "yaxis": {"title": "PV"}}
)
result = {"delta_star": "9/17"}
`,
  },
};

export function ScriptLabView() {
  const { id } = useParams<{ id: string }>();
  const [ugir, setUgir] = useState<UGIRv2 | null>(null);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState(SCRIPT_TEMPLATES.cournot.code);
  const [timeoutMs, setTimeoutMs] = useState(5000);
  const [running, setRunning] = useState(false);
  const [stdout, setStdout] = useState('');
  const [stderr, setStderr] = useState('');
  const [errorLine, setErrorLine] = useState<number | undefined>(undefined);
  const [plots, setPlots] = useState<Array<{ data: unknown[]; layout?: Record<string, unknown> }>>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      let model = id ? await getGameModel(id) : undefined;
      if (!model && id) {
        const tpl = GOLDEN_TEMPLATES.find((t) => t.ugir.id === id);
        if (tpl) model = await saveGameModel(tpl.ugir, tpl.ugir.id);
      }
      if (model) {
        setUgir(model.ugir_payload);
        if (model.custom_script_py) setCode(model.custom_script_py);
      }
      setLoading(false);
    };
    void load();
  }, [id]);

  const handleSave = async () => {
    if (!ugir) return;
    const updated = { ...ugir, custom_script_py: code };
    await saveGameModel(updated, ugir.id);
    setUgir(updated);
    setStatusMsg('Script saved to IndexedDB alongside model.');
  };

  const handleRun = async () => {
    setRunning(true);
    setStdout('');
    setStderr('');
    setErrorLine(undefined);
    setPlots([]);
    setStatusMsg(null);
    const ev = await computeRouter.runUserScript(code, ugir || undefined, timeoutMs);
    setRunning(false);
    if (ev.type === 'SCRIPT_RESULT') {
      setStdout(ev.stdout || '');
      setStderr(ev.stderr || '');
      setErrorLine(ev.errorLine);
      setPlots(ev.plots || []);
      setStatusMsg(`Executed in ${ev.computeMs.toFixed(1)} ms inside browser WASM sandbox.`);
    } else if (ev.type === 'ERROR') {
      setStderr(`[${ev.code}] ${ev.message}`);
      setErrorLine(ev.errorLine);
    }
  };

  const handleResetWorker = () => {
    computeRouter.terminateAndRespawnPyodide();
    setStatusMsg('Python Worker terminated and respawned cleanly.');
  };

  if (loading) return <LoadingPanel title="Loading Script Lab…" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            In-Browser Python Script Lab
          </h1>
          <p className="text-xs text-slate-500">
            Sandboxed Pyodide execution with hard timeout termination and automatic worker respawn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Starter script template"
            onChange={(e) => {
              const t = SCRIPT_TEMPLATES[e.target.value];
              if (t) setCode(t.code);
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            defaultValue="cournot"
          >
            {Object.entries(SCRIPT_TEMPLATES).map(([k, t]) => (
              <option key={k} value={k}>{t.label}</option>
            ))}
          </select>
          <select
            aria-label="Execution timeout"
            value={timeoutMs}
            onChange={(e) => setTimeoutMs(Number(e.target.value))}
            className="rounded border border-slate-300 bg-white px-2 py-1.5 font-mono-math text-xs"
          >
            <option value={2000}>Timeout: 2s</option>
            <option value={5000}>Timeout: 5s</option>
            <option value={10000}>Timeout: 10s</option>
          </select>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
          <button
            onClick={handleResetWorker}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Kill &amp; Reset Worker
          </button>
          <button
            onClick={handleRun}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> {running ? 'Running…' : 'Run Script'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">{statusMsg}</div>
      )}
      {errorLine !== undefined && (
        <ErrorPanel title={`Python Error on Line ${errorLine}`} message={stderr} />
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="h-[520px] overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-7">
          <Editor
            height="520px"
            defaultLanguage="python"
            value={code}
            onChange={(val) => setCode(val || '')}
            options={{
              fontSize: 12,
              fontFamily: 'JetBrains Mono, monospace',
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
            }}
          />
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Console Output</h2>
            <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-950 p-3 font-mono-math text-[11px] text-emerald-300">
              {stdout || '# stdout appears here'}
            </pre>
            {stderr && errorLine === undefined && (
              <pre className="mt-2 max-h-40 overflow-auto rounded bg-red-950 p-3 font-mono-math text-[11px] text-red-200">
                {stderr}
              </pre>
            )}
          </div>

          {plots.map((p, idx) => (
            <div key={idx} className="rounded-lg border border-slate-200 bg-white p-3">
              <PlotlyChart data={p.data} layout={p.layout} height={260} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
