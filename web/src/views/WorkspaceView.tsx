import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, FileUp, GitBranch, Grid3x3, Plus, Trash2 } from 'lucide-react';
import {
  deleteGameModel,
  exportModelJson,
  exportWorkspaceJson,
  importWorkspaceJson,
  listGameModels,
  saveGameModel,
  type StoredGameModel,
} from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import type { Paradigm, UGIRv2 } from '../lib/ugir';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';

function routeForParadigm(model: { id: string; paradigm: Paradigm }): string {
  switch (model.paradigm) {
    case 'EXTENSIVE':
      return `/model/${model.id}/tree`;
    case 'BAYESIAN':
    case 'REPEATED':
    case 'COOPERATIVE':
    case 'MECHANISM':
      return `/model/${model.id}/advanced`;
    case 'CONTINUOUS':
      return `/model/${model.id}/abm`;
    default:
      return `/model/${model.id}/matrix`;
  }
}

export function WorkspaceView({ extraToolbar }: { extraToolbar?: React.ReactNode }) {
  const navigate = useNavigate();
  const [models, setModels] = useState<StoredGameModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newParadigm, setNewParadigm] = useState<Paradigm>('NORMAL');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      let list = await listGameModels();
      if (list.length === 0) {
        // Seed initial core templates once on first launch
        for (const tpl of GOLDEN_TEMPLATES.slice(0, 4)) {
          await saveGameModel(tpl.ugir, tpl.ugir.id);
        }
        list = await listGameModels();
      }
      setModels(list);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleLaunchTemplate = async (ugir: UGIRv2) => {
    try {
      const saved = await saveGameModel(ugir, ugir.id);
      await load();
      navigate(routeForParadigm(saved));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const handleCreateModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    let draft: UGIRv2;
    if (newParadigm === 'EXTENSIVE') {
      draft = {
        ugir_version: '2.0',
        title: newTitle.trim(),
        paradigm: 'EXTENSIVE',
        players: ['Player 1', 'Player 2'],
        extensive: {
          root_id: 'n0',
          nodes: [
            {
              id: 'n0',
              type: 'DECISION',
              player_id: 'Player 1',
              label: 'Start',
              position: { x: 260, y: 40 },
              edges: [
                { action: 'Left', to: 't1' },
                { action: 'Right', to: 't2' },
              ],
            },
            { id: 't1', type: 'TERMINAL', label: 'Left', position: { x: 120, y: 200 }, payoffs: { 'Player 1': '1', 'Player 2': '1' } },
            { id: 't2', type: 'TERMINAL', label: 'Right', position: { x: 400, y: 200 }, payoffs: { 'Player 1': '2', 'Player 2': '0' } },
          ],
          info_sets: [],
        },
      };
    } else if (newParadigm === 'COOPERATIVE') {
      draft = {
        ugir_version: '2.0',
        title: newTitle.trim(),
        paradigm: 'COOPERATIVE',
        players: ['A', 'B', 'C'],
        cooperative: {
          subtype: 'TU_GAME',
          characteristic_fn: { '': '0', A: '0', B: '0', C: '0', 'A,B': '1', 'A,C': '1', 'B,C': '0', 'A,B,C': '1' },
        },
      };
    } else {
      draft = {
        ugir_version: '2.0',
        title: newTitle.trim(),
        paradigm: newParadigm,
        players: ['Player 1', 'Player 2'],
        normal: {
          actions: [
            ['A1', 'A2'],
            ['B1', 'B2'],
          ],
          matrix: [
            [['2', '2'], ['0', '3']],
            [['3', '0'], ['1', '1']],
          ],
        },
      };
    }
    const saved = await saveGameModel(draft);
    setShowNewModal(false);
    setNewTitle('');
    await load();
    navigate(routeForParadigm(saved));
  };

  const handleDelete = async (id: string) => {
    await deleteGameModel(id);
    await load();
  };

  const handleExportAll = async () => {
    const json = await exportWorkspaceJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stratengine-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Exported workspace JSON.');
  };

  const handleExportOne = async (id: string, title: string) => {
    const json = await exportModelJson(id);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ugir.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    const text = await file.text();
    const res = await importWorkspaceJson(text);
    if (res.errors.length > 0) {
      setError(`Import warnings: ${res.errors.join(' | ')}`);
    }
    if (res.imported.length > 0) {
      setNotice(`Imported ${res.imported.length} model(s) cleanly.`);
      await load();
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-8">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Workspace & Templates</h1>
          <p className="mt-1 text-sm text-slate-600">
            Exact rational game modeling, equilibrium proofs, evolutionary simulation, and decision synthesis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {extraToolbar}
          <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImportFile} />
          <button
            id="btn-import-json"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileUp className="h-3.5 w-3.5" />
            Import JSON
          </button>
          <button
            id="btn-export-json"
            onClick={handleExportAll}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            id="btn-new-model"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Model
          </button>
        </div>
      </div>

      {error && <ErrorPanel title="Workspace Error" message={error} />}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Preloaded Golden Fixture Templates */}
      <section>
        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          Canonical Models & Golden Fixtures (TF-01 – TF-07)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {GOLDEN_TEMPLATES.map((tpl) => (
            <button
              key={tpl.key}
              id={`tpl-${tpl.key}`}
              onClick={() => handleLaunchTemplate(tpl.ugir)}
              className="group flex flex-col items-start rounded-lg border border-slate-200 bg-white p-4 text-left transition-all hover:border-blue-400 hover:shadow-sm"
            >
              <span className="font-mono-math text-[10px] font-semibold tracking-wide text-blue-700 uppercase">
                {tpl.badge}
              </span>
              <span className="mt-1.5 text-sm font-semibold text-slate-900 group-hover:text-blue-800">
                {tpl.ugir.title}
              </span>
              <span className="mt-1 text-xs leading-relaxed text-slate-500">{tpl.subtitle}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Saved Workspace Models */}
      <section>
        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          Saved Models ({models.length})
        </h2>
        {loading ? (
          <LoadingPanel title="Loading saved models…" />
        ) : models.length === 0 ? (
          <EmptyPanel
            title="No models saved yet"
            description="Launch one of the canonical templates above or create a new model to begin."
            action={
              <button
                onClick={() => setShowNewModal(true)}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Create First Model
              </button>
            }
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="data-table w-full border-collapse text-left text-sm">
              <thead>
                <tr>
                  <th className="px-4 py-2.5">Title</th>
                  <th className="px-4 py-2.5">Paradigm</th>
                  <th className="px-4 py-2.5">Players</th>
                  <th className="px-4 py-2.5">SHA-256</th>
                  <th className="px-4 py-2.5">Updated</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {models.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <button
                        onClick={() => navigate(routeForParadigm(m))}
                        className="text-left hover:text-blue-700 hover:underline"
                      >
                        {m.title}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono-math text-[10px] font-medium text-slate-700">
                        {m.paradigm}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{m.ugir_payload.players.join(', ')}</td>
                    <td className="px-4 py-3 font-mono-math text-[11px] text-slate-500">
                      {m.canonical_sha256.slice(0, 10)}…
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(m.updated_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => navigate(`/model/${m.id}/matrix`)}
                          title="Open Matrix Studio"
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Grid3x3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => navigate(`/model/${m.id}/tree`)}
                          title="Open Kuhn Tree"
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <GitBranch className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleExportOne(m.id, m.title)}
                          title="Export UGIR JSON"
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(m.id)}
                          title="Delete model"
                          className="rounded border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* New model modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleCreateModel}
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-semibold text-slate-900">Create Strategic Model</h3>
            <p className="mt-1 text-xs text-slate-500">Saved locally first with exact rational string formatting.</p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Title</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Duopoly Price Competition"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Paradigm</label>
                <select
                  value={newParadigm}
                  onChange={(e) => setNewParadigm(e.target.value as Paradigm)}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="NORMAL">Normal Form (Matrix)</option>
                  <option value="EXTENSIVE">Extensive Form (Kuhn Tree)</option>
                  <option value="REPEATED">Repeated / Stochastic</option>
                  <option value="BAYESIAN">Bayesian / Auction / Signaling</option>
                  <option value="COOPERATIVE">Cooperative / Bargaining / TTC</option>
                  <option value="MECHANISM">Mechanism Design (IC/IR & VCG)</option>
                  <option value="CONTINUOUS">Continuous & Evolutionary ABM</option>
                </select>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Create & Open
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
