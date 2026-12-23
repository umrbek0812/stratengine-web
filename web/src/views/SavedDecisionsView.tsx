import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import { deleteLifeScenario, listLifeScenarios } from '../lib/lifeStorage';
import type { StoredLifeScenario } from '../lib/dexieDb';
import { EmptyPanel, LoadingPanel } from '../components/StatePanels';

export function SavedDecisionsView() {
  const navigate = useNavigate();
  const [items, setItems] = useState<StoredLifeScenario[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      setItems(await listLifeScenarios());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading) return <LoadingPanel title="Saqlangan qarorlar yuklanmoqda…" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Mening qarorlarim</h1>
          <p className="mt-1 text-sm text-slate-600">
            Brauzeringiz xotirasida saqlangan shaxsiy tahlillaringiz (internetsiz ham ishlaydi).
          </p>
        </div>
        <button
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" /> Yangi qaror tahlili
        </button>
      </div>

      {items.length === 0 ? (
        <EmptyPanel
          title="Hozircha saqlangan qaror yoʻq"
          description="Qaror Yordamchisi boʻlimida vaziyatingizni kiriting va 'Saqlash' tugmasini bosing."
          action={
            <button
              onClick={() => navigate('/')}
              className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Qaror Yordamchisiga oʻtish
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it) => (
            <div key={it.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800 uppercase">
                    {it.domain}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {new Date(it.updated_at).toLocaleDateString()}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-slate-900">{it.title}</h3>
                <p className="mt-1 font-mono-math text-[11px] text-slate-500">{it.situation_type}</p>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => navigate(`/?id=${encodeURIComponent(it.id)}`)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                >
                  Ochish <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={async () => {
                    await deleteLifeScenario(it.id);
                    await load();
                  }}
                  className="rounded border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                  title="Oʻchirish"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
