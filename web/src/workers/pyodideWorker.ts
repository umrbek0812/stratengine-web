import type { SolveRequest, WorkerEvent } from '../types/protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

type PyodideLike = {
  loadPackage: (names: string[]) => Promise<void>;
  runPythonAsync: (code: string) => Promise<unknown>;
  FS: {
    mkdirTree: (path: string) => void;
    writeFile: (path: string, data: string) => void;
  };
  globals: {
    set: (key: string, value: unknown) => void;
    delete: (key: string) => void;
  };
};

let pyodidePromise: Promise<PyodideLike> | null = null;
let pyodideReady = false;

interface ScriptRunMessage {
  type: 'RUN_SCRIPT';
  requestId: string;
  code: string;
  ugir?: unknown;
}

function emit(ev: WorkerEvent) {
  ctx.postMessage(ev);
}

async function initPyodide(): Promise<PyodideLike> {
  if (pyodidePromise) return pyodidePromise;
  pyodidePromise = (async () => {
    emit({ type: 'PYODIDE_BOOT', progressPct: 10, status: 'Python Engine yuklanmoqda (10%)...' });
    const basePath = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
    const origin = self.location?.origin || '';
    const baseUrl = new URL(basePath, origin).href;
    const rawLocalIndex = (import.meta.env?.VITE_PYODIDE_INDEX_URL as string | undefined) || `${basePath}wasm/pyodide/`;
    const localIndex = new URL(rawLocalIndex, origin).href;
    const allowCdnFallback = import.meta.env?.VITE_PYODIDE_CDN_FALLBACK === 'true';

    // Load self-hosted Pyodide ES module (zero external CDN requirement by default)
    let pyodideModule: { loadPyodide: (opts: { indexURL: string }) => Promise<PyodideLike> };
    try {
      pyodideModule = (await import(/* @vite-ignore */ `${localIndex}pyodide.mjs`)) as typeof pyodideModule;
    } catch (localErr) {
      if (!allowCdnFallback) {
        throw new Error(`Self-hosted Pyodide unavailable at ${localIndex}: ${(localErr as Error).message}`);
      }
      const cdnUrl = 'https://cdn.jsdelivr.net/pyodide/v0.27.8/full/pyodide.mjs';
      pyodideModule = (await import(/* @vite-ignore */ cdnUrl)) as typeof pyodideModule;
    }

    emit({ type: 'PYODIDE_BOOT', progressPct: 30, status: 'Python Engine yuklanmoqda (30%)...' });
    const py = await pyodideModule.loadPyodide({ indexURL: localIndex });

    emit({ type: 'PYODIDE_BOOT', progressPct: 50, status: 'NumPy & SciPy yuklanmoqda (50%)...' });
    await py.loadPackage(['numpy', 'scipy']);

    emit({ type: 'PYODIDE_BOOT', progressPct: 75, status: 'SymPy yuklanmoqda (75%)...' });
    await py.loadPackage(['sympy']);

    emit({ type: 'PYODIDE_BOOT', progressPct: 88, status: 'solver_core ulanmoqda (88%)...' });
    const manifestResp = await fetch(`${baseUrl}solver_core/manifest.json`);
    if (!manifestResp.ok) {
      throw new Error(`Could not load solver_core manifest (${manifestResp.status})`);
    }
    const manifest = (await manifestResp.json()) as { files: string[] };
    for (const relPath of manifest.files) {
      const fResp = await fetch(`${baseUrl}solver_core/${relPath}`);
      if (!fResp.ok) continue;
      const content = await fResp.text();
      const target = `/solver_core/${relPath}`;
      const dir = target.slice(0, target.lastIndexOf('/'));
      py.FS.mkdirTree(dir);
      py.FS.writeFile(target, content);
    }

    await py.runPythonAsync(`
import sys
if '/' not in sys.path:
    sys.path.insert(0, '/')
import json
import solver_core.runner
`);
    pyodideReady = true;
    emit({ type: 'PYODIDE_BOOT', progressPct: 100, status: 'Python Engine tayyor' });
    return py;
  })();

  pyodidePromise.catch(() => {
    pyodidePromise = null;
  });
  return pyodidePromise;
}

// Start warming up Pyodide in background on worker spawn (non-blocking for Tier 0)
void initPyodide().catch((err) => {
  emit({ type: 'PYODIDE_BOOT', progressPct: 100, status: `Python Engine offline: ${(err as Error).message}` });
});

ctx.onmessage = async (event: MessageEvent<SolveRequest | ScriptRunMessage | { type: 'PING' }>) => {
  const msg = event.data;
  if ('type' in msg && msg.type === 'PING') {
    emit({ type: 'PYODIDE_BOOT', progressPct: pyodideReady ? 100 : 10, status: pyodideReady ? 'Ready' : 'Booting' });
    return;
  }

  const t0 = performance.now();
  try {
    const py = await initPyodide();

    if ('type' in msg && msg.type === 'RUN_SCRIPT') {
      py.globals.set('__user_code__', msg.code);
      py.globals.set('__ugir_json__', JSON.stringify(msg.ugir || {}));
      const rawOut = await py.runPythonAsync(`
import io, json, sys, traceback
from fractions import Fraction
import numpy as np
import scipy
import sympy as sp

_stdout = io.StringIO()
_stderr = io.StringIO()
_plots = []
_result = None

def emit_plot(data, layout=None):
    _plots.append({"data": data, "layout": layout or {}})

_safe_globals = {
    "__name__": "__main__",
    "__builtins__": {k: v for k, v in __builtins__.items() if k not in ("open", "__import__", "eval", "exec", "compile")} if isinstance(__builtins__, dict) else {k: getattr(__builtins__, k) for k in dir(__builtins__) if k not in ("open", "__import__", "eval", "exec", "compile")},
    "ugir": json.loads(__ugir_json__),
    "np": np,
    "numpy": np,
    "scipy": scipy,
    "sp": sp,
    "sympy": sp,
    "Fraction": Fraction,
    "emit_plot": emit_plot,
    "result": None,
}
# Controlled safe import whitelist blocking 'js' bridge and OS access
_ALLOWED_IMPORTS = {"math", "fractions", "json", "itertools", "functools", "random", "statistics", "numpy", "scipy", "sympy", "solver_core"}
def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = name.split(".")[0]
    if root not in _ALLOWED_IMPORTS:
        raise ImportError(f"Module '{name}' is disabled inside the browser sandbox.")
    return __import__(name, globals, locals, fromlist, level)
_safe_globals["__builtins__"]["__import__"] = _safe_import

_err_line = None
_old_out, _old_err = sys.stdout, sys.stderr
sys.stdout, sys.stderr = _stdout, _stderr
try:
    _compiled = compile(__user_code__, "<script_lab>", "exec")
    exec(_compiled, _safe_globals)
    _result = _safe_globals.get("result")
except SyntaxError as se:
    _err_line = se.lineno
    _stderr.write(f"SyntaxError (line {se.lineno}): {se.msg}\\n")
except Exception:
    tb = traceback.extract_tb(sys.exc_info()[2])
    for fr in reversed(tb):
        if fr.filename == "<script_lab>":
            _err_line = fr.lineno
            break
    _stderr.write(traceback.format_exc())
finally:
    sys.stdout, sys.stderr = _old_out, _old_err

def _json_default(o):
    if hasattr(o, "tolist"):
        return o.tolist()
    return str(o)

json.dumps({
    "stdout": _stdout.getvalue(),
    "stderr": _stderr.getvalue(),
    "errorLine": _err_line,
    "plots": _plots,
    "result": _result,
}, default=_json_default)
`);
      py.globals.delete('__user_code__');
      py.globals.delete('__ugir_json__');
      const parsed = JSON.parse(String(rawOut)) as {
        stdout: string;
        stderr: string;
        errorLine?: number;
        plots: Array<{ data: unknown[]; layout?: Record<string, unknown> }>;
        result: unknown;
      };
      emit({
        type: 'SCRIPT_RESULT',
        requestId: msg.requestId,
        stdout: parsed.stdout,
        stderr: parsed.stderr,
        errorLine: parsed.errorLine ?? undefined,
        plots: parsed.plots,
        result: parsed.result,
        computeMs: Math.round((performance.now() - t0) * 100) / 100,
      });
      return;
    }

    // Standard SolveRequest
    const req = msg as SolveRequest;
    const onTickBridge = (gen: number, sharesJson: string) => {
      try {
        const shares = JSON.parse(sharesJson) as Record<string, number>;
        emit({ type: 'ABM_TICK', requestId: req.requestId, gen, shares });
      } catch {
        // ignore malformed tick
      }
    };
    py.globals.set('__req_json__', JSON.stringify(req));
    py.globals.set('__emit_tick_js__', onTickBridge);
    const outStr = await py.runPythonAsync(`
import json
import solver_core.runner as _runner

def _tick_cb(gen, shares):
    __emit_tick_js__(int(gen), json.dumps(shares))

_runner.solve_json(__req_json__, on_tick=_tick_cb)
`);
    py.globals.delete('__req_json__');
    py.globals.delete('__emit_tick_js__');
    const resultEvent = JSON.parse(String(outStr)) as WorkerEvent;
    emit(resultEvent);
  } catch (err) {
    const reqId = 'requestId' in msg ? msg.requestId : 'boot';
    emit({
      type: 'ERROR',
      requestId: reqId,
      code: 'RUNTIME_ERROR',
      message: (err as Error).message || 'Pyodide execution error',
    });
  }
};
