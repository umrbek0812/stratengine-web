import React, { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { saveGameModel } from '../lib/dexieDb';
import { validateUgir, type UGIRv2 } from '../lib/ugir';

interface NlResponse {
  draft_ugir: UGIRv2;
  extracted_papi: Record<string, unknown>;
  assumptions: string[];
}

export function AiScenarioModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [lang, setLang] = useState<'uz' | 'en' | 'ru'>('uz');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<NlResponse | null>(null);

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setBusy(true);
    setError(null);
    setDraft(null);
    const apiBase = (import.meta.env?.VITE_CLOUD_BURST_URL as string | undefined) || '';
    if (!apiBase) {
      setBusy(false);
      setError('Cloud Burst endpoint (VITE_CLOUD_BURST_URL) is not configured — Local Browser Mode remains fully active.');
      return;
    }

    try {
      const token = (globalThis as { __STRATENGINE_JWT__?: string }).__STRATENGINE_JWT__ || '';
      const resp = await fetch(`${apiBase.replace(/\/$/, '')}/api/v2/cloud/nl-to-ugir`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ prompt, lang }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => resp.statusText);
        setError(`HTTP ${resp.status}: ${text}`);
        return;
      }
      const data = (await resp.json()) as NlResponse;
      const check = validateUgir(data.draft_ugir);
      if (!check.valid) {
        setError(`Generated draft failed validation: ${check.errors.map((e) => e.message).join('; ')}`);
        return;
      }
      setDraft(data);
    } catch (err) {
      setError(`Cloud Burst unreachable (Local Browser Mode active): ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenDraft = async () => {
    if (!draft) return;
    const saved = await saveGameModel(draft.draft_ugir);
    onClose();
    if (saved.paradigm === 'EXTENSIVE') navigate(`/model/${saved.id}/tree`);
    else navigate(`/model/${saved.id}/matrix`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-xl rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-700" />
            <h3 className="text-base font-semibold text-slate-900">AI Scenario Builder (NL → UGIR)</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Converts a natural-language strategic scenario into a validated UGIR v2.0 draft. Equilibria are always computed mathematically — never by the LLM.
        </p>

        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-700">Language:</label>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as 'uz' | 'en' | 'ru')}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            >
              <option value="uz">Oʻzbekcha (uz)</option>
              <option value="en">English (en)</option>
              <option value="ru">Русский (ru)</option>
            </select>
          </div>
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe players, actions, payoffs, and timing/information structure…"
            className="w-full rounded-md border border-slate-300 p-2.5 text-sm focus:border-blue-600 focus:outline-none"
          />
          {error && (
            <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">{error}</div>
          )}
          {draft && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-2">
              <div className="font-semibold text-emerald-900">Validated Draft Ready: {draft.draft_ugir.title}</div>
              <div>
                <span className="font-semibold">Assumptions:</span>
                <ul className="mt-1 list-disc pl-4 text-slate-700">
                  {draft.assumptions.map((a, idx) => (
                    <li key={idx}>{a}</li>
                  ))}
                </ul>
              </div>
              <button
                onClick={handleOpenDraft}
                className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                Open Draft in Studio
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            onClick={handleGenerate}
            disabled={busy || !prompt.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" /> {busy ? 'Extracting UGIR…' : 'Generate UGIR Draft'}
          </button>
        </div>
      </div>
    </div>
  );
}
