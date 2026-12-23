import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Save } from 'lucide-react';
import { getGameModel, saveGameModel } from '../lib/dexieDb';
import { GOLDEN_TEMPLATES } from '../lib/templates';
import type { UGIRv2 } from '../lib/ugir';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';

type TabKey = 'bayesian' | 'cooperative' | 'repeated' | 'mechanism';

export function AdvancedModelsView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [ugir, setUgir] = useState<UGIRv2 | null>(null);
  const [tab, setTab] = useState<TabKey>('cooperative');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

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
          setError(`Model "${id}" not found.`);
          return;
        }
        const u = model.ugir_payload;
        setUgir(u);
        if (u.paradigm === 'BAYESIAN') setTab('bayesian');
        else if (u.paradigm === 'REPEATED' || u.paradigm === 'STOCHASTIC') setTab('repeated');
        else if (u.paradigm === 'MECHANISM') setTab('mechanism');
        else setTab('cooperative');
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [id]);

  const handleSave = async () => {
    if (!ugir) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      await saveGameModel(ugir, ugir.id);
      setSavedNotice('Model parameters saved locally.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingPanel title="Loading Advanced Paradigm Studio…" />;
  if (!ugir) return <ErrorPanel message={error || 'No model loaded.'} />;

  const ensureRepeated = () =>
    ugir.repeated || {
      subtype: 'COURNOT_DUOPOLY' as const,
      discount_factor: '3/5',
      horizon: 'INFINITE' as const,
      strategy_profile: 'GRIM_TRIGGER' as const,
      cournot: { demand_intercept_a: '12', marginal_cost_c: '0', num_firms: 2 },
    };

  const ensureBayesian = () =>
    ugir.bayesian || {
      subtype: 'FIRST_PRICE_AUCTION' as const,
      auction: { num_bidders: 2, value_min: '0', value_max: '1', k_weight: '1/2', distribution: 'UNIFORM' as const },
    };

  const ensureCoop = () =>
    ugir.cooperative || {
      subtype: 'TU_GAME' as const,
      characteristic_fn: { '': '0', [ugir.players[0]]: '0' },
      bargaining: {
        threat_point: ['0', '0'],
        linear_frontier: { coeff_u1: '1', coeff_u2: '1', rhs: '10' },
        weights: ['1/2', '1/2'],
      },
    };

  const ensureMech = () =>
    ugir.mechanism || {
      subtype: 'VCG' as const,
      vcg: {
        agents: ['A', 'B', 'C'],
        outcomes: ['Build', 'Skip'],
        valuations: {
          A: { Build: '5', Skip: '0' },
          B: { Build: '4', Skip: '0' },
          C: { Build: '-6', Skip: '0' },
        },
      },
      principal_agent: {
        max_quantity: '10',
        types: [
          { id: 'Low', label: 'Efficient', prob: '1/2', cost_coeff: '1', value_coeff: '4', outside_option: '0' },
          { id: 'High', label: 'Inefficient', prob: '1/2', cost_coeff: '2', value_coeff: '4', outside_option: '0' },
        ],
      },
    };

  const rep = ensureRepeated();
  const bay = ensureBayesian();
  const coop = ensureCoop();
  const mech = ensureMech();

  const tabBtn = (k: TabKey, label: string) => (
    <button
      key={k}
      onClick={() => setTab(k)}
      className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
        tab === k
          ? 'bg-slate-900 text-white'
          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">{ugir.title}</h1>
          <p className="text-xs text-slate-500">
            Configure Bayesian priors/auctions, Cooperative v(S) & bargaining threat points, Repeated δ, and Mechanism IC/IR inputs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            onClick={async () => {
              await handleSave();
              navigate(`/model/${ugir.id || id}/solve`);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
          >
            Open Solver & Proofs <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && <ErrorPanel message={error} />}
      {savedNotice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {savedNotice}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {tabBtn('bayesian', 'Bayesian & Auctions')}
        {tabBtn('cooperative', 'Cooperative & Bargaining')}
        {tabBtn('repeated', 'Repeated & Folk Theorem')}
        {tabBtn('mechanism', 'Mechanism Design (IC/IR & VCG)')}
      </div>

      {tab === 'bayesian' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Subtype:</label>
            <select
              value={bay.subtype}
              onChange={(e) => setUgir({ ...ugir, bayesian: { ...bay, subtype: e.target.value as typeof bay.subtype } })}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="FIRST_PRICE_AUCTION">First-Price Symmetric Auction (U[0,1])</option>
              <option value="DOUBLE_AUCTION">Double Auction (k-double)</option>
              <option value="SIGNALING">Dynamic Signaling (PBE)</option>
              <option value="STATIC_HARSANYI">Static Harsanyi BNE</option>
            </select>
          </div>
          {(bay.subtype === 'FIRST_PRICE_AUCTION' || bay.subtype === 'DOUBLE_AUCTION') && (
            <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600">Number of Bidders (N)</label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={bay.auction?.num_bidders ?? 2}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      bayesian: {
                        ...bay,
                        auction: { ...(bay.auction || { value_min: '0', value_max: '1', k_weight: '1/2', distribution: 'UNIFORM' }), num_bidders: Number(e.target.value) },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">Valuation Lower Bound (exact)</label>
                <input
                  value={bay.auction?.value_min ?? '0'}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      bayesian: {
                        ...bay,
                        auction: { ...(bay.auction || { num_bidders: 2, value_max: '1', k_weight: '1/2', distribution: 'UNIFORM' }), value_min: e.target.value },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">Valuation Upper Bound (exact)</label>
                <input
                  value={bay.auction?.value_max ?? '1'}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      bayesian: {
                        ...bay,
                        auction: { ...(bay.auction || { num_bidders: 2, value_min: '0', k_weight: '1/2', distribution: 'UNIFORM' }), value_max: e.target.value },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">Double Auction Weight k</label>
                <input
                  value={bay.auction?.k_weight ?? '1/2'}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      bayesian: {
                        ...bay,
                        auction: { ...(bay.auction || { num_bidders: 2, value_min: '0', value_max: '1', distribution: 'UNIFORM' }), k_weight: e.target.value },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
            </div>
          )}
          {bay.subtype === 'SIGNALING' && (
            <p className="text-xs text-slate-600">
              Signaling game JSON definition is validated with exact Bayes-rule priors in the Solver & Proofs view.
            </p>
          )}
        </div>
      )}

      {tab === 'cooperative' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Subtype:</label>
            <select
              value={coop.subtype}
              onChange={(e) => setUgir({ ...ugir, cooperative: { ...coop, subtype: e.target.value as typeof coop.subtype } })}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="TU_GAME">TU Cooperative (Core, Shapley, Nucleolus)</option>
              <option value="NASH_BARGAINING">Nash Bargaining (Threat point d)</option>
              <option value="TTC">Top Trading Cycle (TTC)</option>
            </select>
          </div>
          {coop.subtype === 'TU_GAME' && coop.characteristic_fn && (
            <div>
              <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Characteristic Function v(S)
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-4">
                {Object.entries(coop.characteristic_fn).map(([k, val]) => (
                  <div key={k} className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2">
                    <span className="font-mono-math text-xs text-slate-700">{`v({${k || '∅'}})`}</span>
                    <input
                      value={val}
                      onChange={(e) =>
                        setUgir({
                          ...ugir,
                          cooperative: {
                            ...coop,
                            characteristic_fn: { ...coop.characteristic_fn, [k]: e.target.value },
                          },
                        })
                      }
                      className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono-math text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
          {coop.subtype === 'NASH_BARGAINING' && (
            <div className="grid max-w-xl gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600">Threat Point d₁</label>
                <input
                  value={coop.bargaining?.threat_point[0] ?? '0'}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      cooperative: {
                        ...coop,
                        bargaining: {
                          ...(coop.bargaining || { threat_point: ['0', '0'] }),
                          threat_point: [e.target.value, coop.bargaining?.threat_point[1] ?? '0'],
                        },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">Threat Point d₂</label>
                <input
                  value={coop.bargaining?.threat_point[1] ?? '0'}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      cooperative: {
                        ...coop,
                        bargaining: {
                          ...(coop.bargaining || { threat_point: ['0', '0'] }),
                          threat_point: [coop.bargaining?.threat_point[0] ?? '0', e.target.value],
                        },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'repeated' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="grid max-w-2xl gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">Discount Factor δ</label>
              <input
                value={rep.discount_factor}
                onChange={(e) => setUgir({ ...ugir, repeated: { ...rep, discount_factor: e.target.value } })}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Trigger Profile</label>
              <select
                value={rep.strategy_profile}
                onChange={(e) => setUgir({ ...ugir, repeated: { ...rep, strategy_profile: e.target.value as 'GRIM_TRIGGER' | 'TIT_FOR_TAT' } })}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="GRIM_TRIGGER">Grim Trigger</option>
                <option value="TIT_FOR_TAT">Tit-for-Tat</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Subtype</label>
              <select
                value={rep.subtype}
                onChange={(e) => setUgir({ ...ugir, repeated: { ...rep, subtype: e.target.value as typeof rep.subtype } })}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="COURNOT_DUOPOLY">Cournot Duopoly</option>
                <option value="STAGE_GAME">Repeated Stage Game</option>
                <option value="STOCHASTIC_MARKOV">Stochastic Markov</option>
              </select>
            </div>
          </div>
          {rep.subtype === 'COURNOT_DUOPOLY' && (
            <div className="grid max-w-md gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-600">Demand Intercept a</label>
                <input
                  value={rep.cournot?.demand_intercept_a ?? '12'}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      repeated: {
                        ...rep,
                        cournot: { ...(rep.cournot || { marginal_cost_c: '0', num_firms: 2 }), demand_intercept_a: e.target.value },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600">Marginal Cost c</label>
                <input
                  value={rep.cournot?.marginal_cost_c ?? '0'}
                  onChange={(e) =>
                    setUgir({
                      ...ugir,
                      repeated: {
                        ...rep,
                        cournot: { ...(rep.cournot || { demand_intercept_a: '12', num_firms: 2 }), marginal_cost_c: e.target.value },
                      },
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'mechanism' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Mechanism:</label>
            <select
              value={mech.subtype}
              onChange={(e) => setUgir({ ...ugir, mechanism: { ...mech, subtype: e.target.value as 'PRINCIPAL_AGENT' | 'VCG' } })}
              className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="VCG">VCG Clarke Pivot Auction</option>
              <option value="PRINCIPAL_AGENT">Principal–Agent IC/IR Contract Menu</option>
            </select>
          </div>
          {mech.subtype === 'VCG' && mech.vcg && (
            <div className="overflow-x-auto">
              <table className="data-table w-full text-left text-xs">
                <thead>
                  <tr>
                    <th className="px-3 py-2">Agent</th>
                    {mech.vcg.outcomes.map((o) => (
                      <th key={o} className="px-3 py-2">{o}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {mech.vcg.agents.map((ag) => (
                    <tr key={ag}>
                      <td className="px-3 py-2 font-semibold">{ag}</td>
                      {mech.vcg!.outcomes.map((oc) => (
                        <td key={oc} className="px-3 py-2">
                          <input
                            value={mech.vcg!.valuations[ag]?.[oc] ?? '0'}
                            onChange={(e) =>
                              setUgir({
                                ...ugir,
                                mechanism: {
                                  ...mech,
                                  vcg: {
                                    ...mech.vcg!,
                                    valuations: {
                                      ...mech.vcg!.valuations,
                                      [ag]: { ...(mech.vcg!.valuations[ag] || {}), [oc]: e.target.value },
                                    },
                                  },
                                },
                              })
                            }
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-mono-math text-xs"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {mech.subtype === 'PRINCIPAL_AGENT' && mech.principal_agent && (
            <p className="text-xs text-slate-600">
              Configured with {mech.principal_agent.types.length} agent types and max quantity {mech.principal_agent.max_quantity}. Click &quot;Open Solver & Proofs&quot; to optimize IC/IR contracts.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
