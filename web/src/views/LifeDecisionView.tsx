import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  analyzeLifeScenario,
  classifySituation,
  type ClassifierAnswers,
  type LifeAnalysisResult,
  type LifeDomain,
  type LifeScenario,
} from '../lib/lifeDecisionEngine';
import { createBlankScenario, LIFE_TEMPLATES } from '../lib/lifeTemplates';
import { getLifeScenario, saveLifeScenario } from '../lib/lifeStorage';
import { downloadLifeReportDocx, downloadLifeReportPdf } from '../lib/reportExport';
import { PlotlyChart } from '../components/PlotlyChart';

const DOMAIN_LABELS: Record<LifeDomain, string> = {
  BIZNES: 'Biznes va savdo',
  KARYERA: 'Ish va karyera',
  SHERIKLIK: 'Sheriklik',
  MOLIYA: 'Moliya va xarid',
  SHAXSIY: 'Shaxsiy kelishuv',
};

const BADGE_STYLES: Record<string, string> = {
  blue: 'border-blue-200 bg-blue-50 text-blue-900',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  rose: 'border-rose-200 bg-rose-50 text-rose-900',
  slate: 'border-slate-200 bg-slate-100 text-slate-900',
};

function ChoiceCard({
  active,
  title,
  desc,
  onClick,
}: {
  active: boolean;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border p-3.5 text-left transition-all ${
        active
          ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
      }`}
    >
      <div className={`text-xs font-semibold ${active ? 'text-blue-900' : 'text-slate-900'}`}>{title}</div>
      <div className="mt-1 text-[11px] leading-relaxed text-slate-600">{desc}</div>
    </button>
  );
}

export function LifeDecisionView() {
  const [searchParams] = useSearchParams();
  const [scenario, setScenario] = useState<LifeScenario>(LIFE_TEMPLATES[0]);
  const [step, setStep] = useState<1 | 2 | 3>(3);
  const [riskStyle, setRiskStyle] = useState(50);
  const [analysis, setAnalysis] = useState<LifeAnalysisResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [showMathDetails, setShowMathDetails] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const loadId = searchParams.get('id');
    if (loadId) {
      void getLifeScenario(loadId).then((saved) => {
        if (saved) {
          setScenario(saved);
          setStep(3);
        }
      });
    }
  }, [searchParams]);

  const classification = useMemo(() => classifySituation(scenario.answers), [scenario.answers]);

  useEffect(() => {
    let active = true;
    setBusy(true);
    void analyzeLifeScenario(scenario, riskStyle)
      .then((res) => {
        if (active) setAnalysis(res);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [scenario, riskStyle]);

  const setAnswer = <K extends keyof ClassifierAnswers>(key: K, value: ClassifierAnswers[K]) => {
    setScenario((prev) => ({ ...prev, answers: { ...prev.answers, [key]: value } }));
  };

  const handleSave = async () => {
    await saveLifeScenario(scenario);
    setNotice('Qaror "Mening qarorlarim" boʻlimiga saqlandi (oflayn xotira).');
    setTimeout(() => setNotice(null), 3500);
  };

  const chartData = useMemo(() => {
    const ch = analysis?.sensitivityChart;
    if (!ch) return null;
    const palette = ['#1D4ED8', '#059669', '#D97706', '#DC2626'];
    const traces: unknown[] = ch.series.map((s, idx) => ({
      type: 'scatter',
      mode: 'lines',
      name: s.name,
      x: ch.xValues,
      y: s.yValues,
      line: { color: palette[idx % palette.length], width: 2.5 },
    }));
    const shapes: unknown[] = [];
    if (ch.tippingX !== undefined) {
      shapes.push({
        type: 'line',
        x0: ch.tippingX,
        x1: ch.tippingX,
        y0: 0,
        y1: 1,
        yref: 'paper',
        line: { color: '#DC2626', width: 1.5, dash: 'dash' },
      });
    }
    if (ch.currentX !== undefined) {
      shapes.push({
        type: 'line',
        x0: ch.currentX,
        x1: ch.currentX,
        y0: 0,
        y1: 1,
        yref: 'paper',
        line: { color: '#0F172A', width: 1.5, dash: 'dot' },
      });
    }
    return {
      data: traces,
      layout: {
        title: { text: 'Ehtimollik oʻzgarganda natijalar qanday oʻzgaradi?', font: { size: 13 } },
        xaxis: { title: ch.xLabel, range: [0, 100] },
        yaxis: { title: ch.yLabel },
        shapes,
        legend: { orientation: 'h', y: -0.22 },
      },
    };
  }, [analysis]);

  const coalitionKeys = useMemo(() => {
    const ps = scenario.partnershipData.partners;
    const keys: string[][] = [];
    const total = 1 << ps.length;
    for (let mask = 1; mask < total; mask++) {
      const sub: string[] = [];
      for (let b = 0; b < ps.length; b++) {
        if ((mask & (1 << b)) !== 0) sub.push(ps[b]);
      }
      keys.push(sub.sort());
    }
    keys.sort((a, b) => a.length - b.length);
    return keys;
  }, [scenario.partnershipData.partners]);

  const partnershipChartData = useMemo(() => {
    const pa = analysis?.partnershipAnalysis;
    if (!pa) return null;
    const names = pa.partners.map((p) => p.name);
    const maxVal = Math.max(1, ...pa.partners.map((p) => Math.max(p.solo, p.shapley)));
    return {
      data: [
        {
          type: 'bar',
          name: 'Yolgʻiz qiymati',
          x: names,
          y: pa.partners.map((p) => p.solo),
          text: pa.partners.map((p) => `${p.solo}`),
          textposition: 'outside',
          marker: { color: '#94A3B8' },
        },
        {
          type: 'bar',
          name: 'Shapley adolatli ulushi',
          x: names,
          y: pa.partners.map((p) => p.shapley),
          text: pa.partners.map((p) => `${p.shapley} (${p.sharePct}%)`),
          textposition: 'outside',
          marker: { color: '#059669' },
        },
      ],
      layout: {
        barmode: 'group',
        title: { text: 'Yolgʻiz ishlash vs Adolatli Shapley ulushi', font: { size: 13 } },
        yaxis: {
          title: pa.unit || 'Qiymat',
          range: [0, maxVal * 1.28],
        },
        margin: { t: 42, r: 20, b: 48, l: 52 },
        legend: { orientation: 'h', y: -0.22 },
      },
    };
  }, [analysis]);

  const sequentialChartData = useMemo(() => {
    const sa = analysis?.sequentialAnalysis;
    if (!sa) return null;
    const labels = sa.branches.map((b) =>
      b.isSpeBranch ? `★ ${b.firstAction}` : b.firstAction,
    );
    const myVals = sa.branches.map((b) =>
      sa.firstMover === 'ME' ? b.firstPlayerResult : b.secondPlayerResult,
    );
    const otherVals = sa.branches.map((b) =>
      sa.firstMover === 'ME' ? b.secondPlayerResult : b.firstPlayerResult,
    );
    const allVals = [...myVals, ...otherVals, 1];
    const minVal = Math.min(0, ...allVals);
    const maxVal = Math.max(...allVals);
    return {
      data: [
        {
          type: 'bar',
          name: 'Menga (mantiqiy javobdan keyin)',
          x: labels,
          y: myVals,
          text: myVals.map((v) => `${v}`),
          textposition: 'outside',
          marker: { color: '#059669' },
        },
        {
          type: 'bar',
          name: 'Qarshi tomonga',
          x: labels,
          y: otherVals,
          text: otherVals.map((v) => `${v}`),
          textposition: 'outside',
          marker: { color: '#1D4ED8' },
        },
      ],
      layout: {
        barmode: 'group',
        title: { text: 'Har bir yurishning yakuniy natijasi (mantiqiy javob hisobga olinganda)', font: { size: 13 } },
        yaxis: {
          title: sa.unit || 'Natija',
          range: [minVal * 1.15, maxVal * 1.28],
        },
        margin: { t: 42, r: 20, b: 48, l: 52 },
        legend: { orientation: 'h', y: -0.22 },
      },
    };
  }, [analysis]);

  return (
    <div className="space-y-7">
      {/* Warm Uzbek hero */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Hayotiy Qaror Yordamchisi
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Vaziyatingizni 5 ta oddiy savol orqali tasniflang, variantlaringiz va taxminiy natijalarni kiriting —
              tizim har bir qaroringiz qanday oqibat berishini matematik model bilan oldindan hisoblab beradi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setScenario(createBlankScenario());
              setStep(1);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Oʻz vaziyatimni noldan tuzish
          </button>
        </div>

        {/* 6 real-life templates */}
        <div className="mt-5">
          <div className="mb-2.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Tayyor hayotiy misollar (1 bosishda sinab koʻring)
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {LIFE_TEMPLATES.map((tpl) => {
              const cls = classifySituation(tpl.answers);
              const active = scenario.id === tpl.id;
              return (
                <button
                  key={tpl.id}
                  id={`life-tpl-${tpl.id}`}
                  onClick={() => {
                    setScenario(JSON.parse(JSON.stringify(tpl)) as LifeScenario);
                    setStep(3);
                  }}
                  className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-all ${
                    active
                      ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-slate-50/40 hover:border-blue-300 hover:bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold tracking-wide text-blue-700 uppercase">
                      {DOMAIN_LABELS[tpl.domain]}
                    </span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                      {cls.titleUz.split(' ')[0]}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-slate-900">{tpl.title}</div>
                  <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{tpl.description}</div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {notice}
        </div>
      )}

      {/* Scenario title & 3-step stepper */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { num: 1 as const, label: '1. Holatni tasniflash' },
            { num: 2 as const, label: '2. Ma’lumot kiritish' },
            { num: 3 as const, label: '3. Matematik bashorat va tavsiya' },
          ].map((s) => (
            <button
              key={s.num}
              id={`step-btn-${s.num}`}
              onClick={() => setStep(s.num)}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                step === s.num
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className={`rounded-full border px-3 py-1 text-xs font-medium ${BADGE_STYLES[classification.badgeColor]}`}>
          Tasnif: <strong>{classification.titleUz}</strong>
        </div>
      </div>

      {/* STEP 1: 5-Question Situation Classifier */}
      {step === 1 && (
        <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Vaziyat nomi</label>
              <input
                value={scenario.title}
                onChange={(e) => setScenario({ ...scenario, title: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                placeholder="Masalan: Ishdan ketish yoki maosh oshirishni soʻrash"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Oʻlchov birligi</label>
              <input
                value={scenario.unitLabel}
                onChange={(e) => setScenario({ ...scenario, unitLabel: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                placeholder="mln so‘m, $, ball (0-10)"
              />
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <div className="mb-2 text-xs font-semibold text-slate-900">1-savol: Qarshi tomon kim?</div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <ChoiceCard
                  active={scenario.answers.who === 'ONE_OPPONENT'}
                  title="Bitta odam / kompaniya"
                  desc="Rahbar, mijoz, sotuvchi, raqobatchi yoki yaqin inson."
                  onClick={() => setAnswer('who', 'ONE_OPPONENT')}
                />
                <ChoiceCard
                  active={scenario.answers.who === 'MULTI_PARTNERS'}
                  title="Bir nechta sheriklar"
                  desc="3 va undan ortiq tomon foyda yoki masʼuliyatni boʻlishmoqda."
                  onClick={() => setAnswer('who', 'MULTI_PARTNERS')}
                />
                <ChoiceCard
                  active={scenario.answers.who === 'UNCERTAIN_WORLD'}
                  title="Noaniq bozor / vaziyat"
                  desc="Ataylab qarshi chiqadigan raqib yoʻq — natija kelajak holatiga bogʻliq."
                  onClick={() => setAnswer('who', 'UNCERTAIN_WORLD')}
                />
              </div>
            </div>

            {scenario.answers.who === 'ONE_OPPONENT' && (
              <>
                <div>
                  <div className="mb-2 text-xs font-semibold text-slate-900">2-savol: Qarorlar qanday qabul qilinadi?</div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <ChoiceCard
                      active={scenario.answers.timing === 'SIMULTANEOUS'}
                      title="Bir vaqtda (yoki bir-birini bilmay)"
                      desc="Har kim oʻz qarorini alohida chiqaradi."
                      onClick={() => setAnswer('timing', 'SIMULTANEOUS')}
                    />
                    <ChoiceCard
                      active={scenario.answers.timing === 'SEQUENTIAL'}
                      title="Navbatma-navbat"
                      desc="Avval bir tomon qadam tashlaydi, ikkinchisi shunga qarab javob beradi."
                      onClick={() => setAnswer('timing', 'SEQUENTIAL')}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-slate-900">3-savol: Bu munosabat davom etadimi?</div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <ChoiceCard
                      active={scenario.answers.horizon === 'ONE_SHOT'}
                      title="Bir martalik qaror"
                      desc="Hozir hal boʻladi va qayta takrorlanmaydi."
                      onClick={() => setAnswer('horizon', 'ONE_SHOT')}
                    />
                    <ChoiceCard
                      active={scenario.answers.horizon === 'REPEATED'}
                      title="Uzoq muddatli / takroriy"
                      desc="Bu odam yoki bozor bilan yana koʻp marta ishlaysiz."
                      onClick={() => setAnswer('horizon', 'REPEATED')}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-slate-900">4-savol: Manfaatlar qanday?</div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <ChoiceCard
                      active={scenario.answers.interest === 'MIXED_MOTIVE'}
                      title="Ikkalamiz ham yutishimiz mumkin"
                      desc="Hamkorlik qilsa hamma yutadi, lekin kelishmovchilik ham boʻlishi mumkin."
                      onClick={() => setAnswer('interest', 'MIXED_MOTIVE')}
                    />
                    <ChoiceCard
                      active={scenario.answers.interest === 'FAIR_SPLIT'}
                      title="Bitim / maosh / narx boʻlishish"
                      desc="Umumiy summani yoki shartni oʻzaro kelishib olish."
                      onClick={() => setAnswer('interest', 'FAIR_SPLIT')}
                    />
                    <ChoiceCard
                      active={scenario.answers.interest === 'ZERO_SUM'}
                      title="Qattiq raqobat"
                      desc="Biri qancha koʻp yutsa, ikkinchisi shuncha yutqazadi."
                      onClick={() => setAnswer('interest', 'ZERO_SUM')}
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <div className="mb-2 text-xs font-semibold text-slate-900">5-savol: Qarshi tomonning maqsadi/chegarasi maʼlummi?</div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <ChoiceCard
                  active={scenario.answers.info === 'KNOWN'}
                  title="Taxminan aniq"
                  desc="Ular nimani xohlashini yaxshi bilaman."
                  onClick={() => setAnswer('info', 'KNOWN')}
                />
                <ChoiceCard
                  active={scenario.answers.info === 'UNCERTAIN'}
                  title="Nomaʼlum / yashirin"
                  desc="Faqat ehtimol bilan taxmin qila olaman."
                  onClick={() => setAnswer('info', 'UNCERTAIN')}
                />
              </div>
            </div>
          </div>

          <div className={`rounded-lg border p-4 ${BADGE_STYLES[classification.badgeColor]}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold tracking-wider uppercase opacity-75">Avtomatik tasnif natijasi</div>
                <div className="mt-0.5 text-base font-semibold">{classification.titleUz}</div>
                <p className="mt-1 text-xs leading-relaxed opacity-90">{classification.whyThisModelUz}</p>
              </div>
              <button
                onClick={() => setStep(2)}
                className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Davom etish: Raqamlarni kiritish →
              </button>
            </div>
          </div>
        </section>
      )}

      {/* STEP 2: Dynamic Plain-Language Form */}
      {step === 2 && (
        <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{scenario.title}</h2>
              <p className="text-xs text-slate-500">
                Qiymatlarni oʻzingiz tushunadigan birlikda ({scenario.unitLabel}) kiriting — murakkab formulalarsiz.
              </p>
            </div>
            <button
              onClick={() => setStep(3)}
              className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
            >
              Natijani koʻrish →
            </button>
          </div>

          {/* NOANIQ_TANLOV */}
          {classification.type === 'NOANIQ_TANLOV' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {scenario.uncertaintyData.states.map((st, j) => (
                  <div key={j} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <input
                      value={st.name}
                      onChange={(e) => {
                        const states = scenario.uncertaintyData.states.map((s, idx) =>
                          idx === j ? { ...s, name: e.target.value } : s,
                        );
                        setScenario({ ...scenario, uncertaintyData: { ...scenario.uncertaintyData, states } });
                      }}
                      className="w-full bg-transparent text-xs font-semibold text-slate-900 focus:outline-none"
                    />
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-600">
                      <span>Ehtimollik:</span>
                      <span className="font-mono-math font-semibold">{st.probPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={st.probPct}
                      onChange={(e) => {
                        const states = scenario.uncertaintyData.states.map((s, idx) =>
                          idx === j ? { ...s, probPct: Number(e.target.value) } : s,
                        );
                        setScenario({ ...scenario, uncertaintyData: { ...scenario.uncertaintyData, states } });
                      }}
                      className="mt-1 w-full"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-3">
                {scenario.uncertaintyData.myOptions.map((opt, i) => (
                  <div key={i} className="rounded-lg border border-slate-200 p-4">
                    <input
                      value={opt}
                      onChange={(e) => {
                        const myOptions = scenario.uncertaintyData.myOptions.map((o, idx) => (idx === i ? e.target.value : o));
                        setScenario({ ...scenario, uncertaintyData: { ...scenario.uncertaintyData, myOptions } });
                      }}
                      className="mb-3 w-full max-w-sm rounded border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    />
                    <div className="grid gap-3 sm:grid-cols-3">
                      {scenario.uncertaintyData.states.map((st, j) => (
                        <div key={j}>
                          <label className="block text-[11px] text-slate-500">Agar "{st.name}" boʻlsa ({scenario.unitLabel}):</label>
                          <input
                            value={scenario.uncertaintyData.payoffs[i]?.[j] ?? '0'}
                            onChange={(e) => {
                              const payoffs = scenario.uncertaintyData.payoffs.map((row, ri) =>
                                ri === i ? row.map((v, ci) => (ci === j ? e.target.value : v)) : row,
                              );
                              setScenario({ ...scenario, uncertaintyData: { ...scenario.uncertaintyData, payoffs } });
                            }}
                            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono-math text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MUZOKARA_KELISHUV */}
          {classification.type === 'MUZOKARA_KELISHUV' && (
            <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Zaxira variantingiz — kelishuv boʻlmasa qancha olasiz? ({scenario.unitLabel})
                </label>
                <input
                  value={scenario.negotiationData.myBatna}
                  onChange={(e) => setScenario({ ...scenario, negotiationData: { ...scenario.negotiationData, myBatna: e.target.value } })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono-math text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Siz rozi boʻladigan minimal chegara ({scenario.unitLabel})
                </label>
                <input
                  value={scenario.negotiationData.myMinAcceptable}
                  onChange={(e) => setScenario({ ...scenario, negotiationData: { ...scenario.negotiationData, myMinAcceptable: e.target.value } })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono-math text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Qarshi tomon bera oladigan taxminiy maksimum ({scenario.unitLabel})
                </label>
                <input
                  value={scenario.negotiationData.dealTotalOrMax}
                  onChange={(e) => setScenario({ ...scenario, negotiationData: { ...scenario.negotiationData, dealTotalOrMax: e.target.value } })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono-math text-sm"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs font-medium text-slate-700">
                  <span>Sizning muzokara kuchingiz</span>
                  <span className="font-mono-math font-semibold">{scenario.negotiationData.myPowerPct}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  value={scenario.negotiationData.myPowerPct}
                  onChange={(e) => setScenario({ ...scenario, negotiationData: { ...scenario.negotiationData, myPowerPct: Number(e.target.value) } })}
                  className="mt-3 w-full"
                />
              </div>
            </div>
          )}

          {/* SHERIKLIK_TAQSIMOTI */}
          {classification.type === 'SHERIKLIK_TAQSIMOTI' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600">
                Har bir guruh alohida ishlasa qancha qiymat ({scenario.unitLabel}) yaratishini yozing — shunga qarab har bir sherikning aniq adolatli ulushi hisoblanadi.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {coalitionKeys.map((group) => {
                  const key = group.join(',');
                  return (
                    <div key={key} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-xs font-semibold text-slate-800">{group.join(' + ')}</div>
                      <input
                        value={scenario.partnershipData.coalitionValues[key] ?? '0'}
                        onChange={(e) =>
                          setScenario({
                            ...scenario,
                            partnershipData: {
                              ...scenario.partnershipData,
                              coalitionValues: { ...scenario.partnershipData.coalitionValues, [key]: e.target.value },
                            },
                          })
                        }
                        className="mt-2 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-math text-xs"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* KETMA_KET_YURISH */}
          {classification.type === 'KETMA_KET_YURISH' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-slate-700">Kim birinchi yuradi?</label>
                <select
                  value={scenario.sequentialData.firstMover}
                  onChange={(e) =>
                    setScenario({
                      ...scenario,
                      sequentialData: { ...scenario.sequentialData, firstMover: e.target.value as 'ME' | 'OTHER' },
                    })
                  }
                  className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="ME">Men birinchi qadam tashlayman</option>
                  <option value="OTHER">Avval qarshi tomon yuradi</option>
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {scenario.sequentialData.firstOptions.map((fOpt, i) =>
                  scenario.sequentialData.replyOptions.map((rOpt, j) => {
                    const cell = scenario.sequentialData.outcomes[i]?.[j] || { my: '0', other: '0' };
                    return (
                      <div key={`${i}-${j}`} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                        <div className="text-xs font-medium text-slate-800">
                          Agar birinchi yurish <strong>"{fOpt}"</strong> boʻlib, javob <strong>"{rOpt}"</strong> boʻlsa:
                        </div>
                        <div className="mt-2.5 grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] text-slate-500">Menga ({scenario.unitLabel})</label>
                            <input
                              value={cell.my}
                              onChange={(e) => {
                                const outcomes = scenario.sequentialData.outcomes.map((row, ri) =>
                                  ri === i ? row.map((c, ci) => (ci === j ? { ...c, my: e.target.value } : c)) : row,
                                );
                                setScenario({ ...scenario, sequentialData: { ...scenario.sequentialData, outcomes } });
                              }}
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-math text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500">Ularga ({scenario.unitLabel})</label>
                            <input
                              value={cell.other}
                              onChange={(e) => {
                                const outcomes = scenario.sequentialData.outcomes.map((row, ri) =>
                                  ri === i ? row.map((c, ci) => (ci === j ? { ...c, other: e.target.value } : c)) : row,
                                );
                                setScenario({ ...scenario, sequentialData: { ...scenario.sequentialData, outcomes } });
                              }}
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-math text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  }),
                )}
              </div>
            </div>
          )}

          {/* MATRIX TYPES: QARAMA_QARSHI_RAQOBAT, UZOQ_MUDDATLI_ISHONCH, YASHIRIN_NIYAT_VA_MUOZANAT */}
          {(classification.type === 'QARAMA_QARSHI_RAQOBAT' ||
            classification.type === 'UZOQ_MUDDATLI_ISHONCH' ||
            classification.type === 'YASHIRIN_NIYAT_VA_MUOZANAT') && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {scenario.matrixData.myOptions.map((myOpt, i) =>
                  scenario.matrixData.otherOptions.map((otOpt, j) => {
                    const cell = scenario.matrixData.cells[i]?.[j] || { my: '0', other: '0' };
                    return (
                      <div key={`${i}-${j}`} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                        <div className="text-xs text-slate-800">
                          Agar men <strong>"{myOpt}"</strong> tanlasam va ular <strong>"{otOpt}"</strong> qilsa:
                        </div>
                        <div className="mt-2.5 grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] text-slate-500">Menga ({scenario.unitLabel})</label>
                            <input
                              value={cell.my}
                              onChange={(e) => {
                                const cells = scenario.matrixData.cells.map((row, ri) =>
                                  ri === i ? row.map((c, ci) => (ci === j ? { ...c, my: e.target.value } : c)) : row,
                                );
                                setScenario({ ...scenario, matrixData: { ...scenario.matrixData, cells } });
                              }}
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-math text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500">Ularga ({scenario.unitLabel})</label>
                            <input
                              value={cell.other}
                              onChange={(e) => {
                                const cells = scenario.matrixData.cells.map((row, ri) =>
                                  ri === i ? row.map((c, ci) => (ci === j ? { ...c, other: e.target.value } : c)) : row,
                                );
                                setScenario({ ...scenario, matrixData: { ...scenario.matrixData, cells } });
                              }}
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-math text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  }),
                )}
              </div>
              <div className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Mening variantlarim (har birini tahrirlash mumkin)</label>
                  <div className="mt-2 space-y-2">
                    {scenario.matrixData.myOptions.map((o, idx) => (
                      <input
                        key={idx}
                        value={o}
                        onChange={(e) => {
                          const myOptions = scenario.matrixData.myOptions.map((x, k) => (k === idx ? e.target.value : x));
                          setScenario({ ...scenario, matrixData: { ...scenario.matrixData, myOptions } });
                        }}
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Qarshi tomonning ehtimoliy javoblari</label>
                  <div className="mt-2 space-y-2">
                    {scenario.matrixData.otherOptions.map((o, idx) => (
                      <input
                        key={idx}
                        value={o}
                        onChange={(e) => {
                          const otherOptions = scenario.matrixData.otherOptions.map((x, k) => (k === idx ? e.target.value : x));
                          setScenario({ ...scenario, matrixData: { ...scenario.matrixData, otherOptions } });
                        }}
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* STEP 3: Mathematical Prediction & Verdict */}
      {step === 3 && analysis && (
        <div className="space-y-6">
          {/* Verdict Banner */}
          <section className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-emerald-800 uppercase">
                  <Sparkles className="h-3.5 w-3.5" />
                  {analysis.classification.titleUz} · {analysis.verifiedExact ? 'Matematik tekshirilgan ✓' : 'Hisoblandi'}
                </div>
                <h2 className="mt-1.5 text-xl font-semibold text-slate-900">
                  {busy ? 'Hisoblanmoqda…' : analysis.verdictHeadlineUz}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{analysis.verdictExplanationUz}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  <Save className="h-3.5 w-3.5" /> Saqlash
                </button>
                <button
                  onClick={() => downloadLifeReportDocx(scenario.title, DOMAIN_LABELS[scenario.domain], analysis)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5" /> DOCX
                </button>
                <button
                  onClick={() => downloadLifeReportPdf(scenario.title, DOMAIN_LABELS[scenario.domain], analysis)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
              </div>
            </div>
          </section>

          {/* Warnings / Traps */}
          {analysis.warningsUz.length > 0 && (
            <div className="space-y-2.5">
              {analysis.warningsUz.map((w, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
                    w.severity === 'critical'
                      ? 'border-red-200 bg-red-50 text-red-950'
                      : w.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-950'
                        : 'border-blue-200 bg-blue-50 text-blue-950'
                  }`}
                >
                  {w.severity === 'info' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <div>
                    <div className="font-semibold">{w.title}</div>
                    <p className="mt-0.5 leading-relaxed opacity-90">{w.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Option Prediction Cards */}
          <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {analysis.optionCards.map((c) => (
              <div
                key={c.name}
                className={`flex flex-col rounded-xl border p-5 ${
                  c.rank === 1 ? 'border-emerald-400 bg-white ring-1 ring-emerald-200' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono-math text-[11px] font-bold text-slate-500">#{c.rank}-OʻRIN</span>
                    <h3 className="mt-0.5 text-base font-semibold text-slate-900">{c.name}</h3>
                  </div>
                  <div className="rounded-md bg-slate-100 px-2 py-1 font-mono-math text-xs font-bold text-slate-800">
                    {c.score} ball
                  </div>
                </div>

                {c.badgesUz.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {c.badgesUz.map((b) => (
                      <span key={b} className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                        {b}
                      </span>
                    ))}
                  </div>
                )}

                <p className="mt-3 text-xs leading-relaxed text-slate-700">{c.predictedReactionUz}</p>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                  <div>
                    <div className="text-[10px] text-slate-500">Eng yomon</div>
                    <div className="mt-0.5 font-mono-math text-xs font-semibold text-red-700">{c.worstCase}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Kutilma</div>
                    <div className="mt-0.5 font-mono-math text-xs font-bold text-slate-900">{c.expectedValue}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Eng yaxshi</div>
                    <div className="mt-0.5 font-mono-math text-xs font-semibold text-emerald-700">{c.bestCase}</div>
                  </div>
                </div>

                <p className="mt-3 text-[11px] leading-relaxed text-slate-500">{c.explanationUz}</p>
              </div>
            ))}
          </section>

          {/* Cooperative Partnership Dedicated Visuals (Shapley + Core Stability) */}
          {classification.type === 'SHERIKLIK_TAQSIMOTI' && analysis.partnershipAnalysis ? (
            <div className="space-y-5">
              <section className="grid gap-5 lg:grid-cols-12">
                {/* Live coalition value sliders */}
                <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Jonli jamoa qiymatlari (What-If)</h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Slayderlarni suring — har bir sherikning Shapley ulushi va Core barqarorligi darhol yangilanadi.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {coalitionKeys.map((group) => {
                      const key = group.join(',');
                      const isGrand = group.length === scenario.partnershipData.partners.length;
                      const rawNum = Number(String(scenario.partnershipData.coalitionValues[key] ?? '0').replace(',', '.'));
                      const curVal = Number.isFinite(rawNum) ? rawNum : 0;
                      const sliderMax = Math.max(
                        100,
                        Math.ceil((Math.max(analysis.partnershipAnalysis!.totalValue, curVal, 1) * 1.5) / 10) * 10,
                      );
                      return (
                        <div
                          key={key}
                          className={`rounded-lg border p-2.5 ${
                            isGrand ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-slate-50/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-800">
                              {group.join(' + ')}
                              {isGrand && (
                                <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  Toʻliq jamoa
                                </span>
                              )}
                            </span>
                            <span className="font-mono-math font-semibold text-slate-900">
                              {curVal} {scenario.unitLabel}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={sliderMax}
                            step={sliderMax > 500 ? 10 : 1}
                            value={Math.max(0, Math.min(sliderMax, curVal))}
                            onChange={(e) =>
                              setScenario({
                                ...scenario,
                                partnershipData: {
                                  ...scenario.partnershipData,
                                  coalitionValues: {
                                    ...scenario.partnershipData.coalitionValues,
                                    [key]: e.target.value,
                                  },
                                },
                              })
                            }
                            className="mt-1.5 w-full accent-emerald-600"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Shapley vs Solo chart + stacked percentage bar */}
                <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
                  {partnershipChartData && (
                    <PlotlyChart data={partnershipChartData.data} layout={partnershipChartData.layout} height={290} />
                  )}

                  {/* Stacked share bar */}
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                      <span>Umumiy foyda taqsimoti (100%)</span>
                      <span className="font-mono-math text-slate-500">
                        Jami: {analysis.partnershipAnalysis.totalValue} {analysis.partnershipAnalysis.unit}
                      </span>
                    </div>
                    <div className="flex h-7 w-full overflow-hidden rounded-md bg-slate-200">
                      {analysis.partnershipAnalysis.partners.map((p, idx) => {
                        const colors = ['bg-emerald-600', 'bg-blue-600', 'bg-amber-500', 'bg-violet-600'];
                        const width = Math.max(0, p.sharePct);
                        return (
                          <div
                            key={p.name}
                            style={{ width: `${width}%` }}
                            className={`${colors[idx % colors.length]} flex items-center justify-center overflow-hidden px-1 text-[10px] font-semibold text-white transition-all`}
                            title={`${p.name}: ${p.shapley} ${analysis.partnershipAnalysis!.unit} (${p.sharePct}%)`}
                          >
                            {width >= 14 ? `${p.sharePct}%` : ''}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-3 text-[11px] text-slate-700">
                      {analysis.partnershipAnalysis.partners.map((p, idx) => {
                        const dots = ['bg-emerald-600', 'bg-blue-600', 'bg-amber-500', 'bg-violet-600'];
                        return (
                          <div key={p.name} className="flex items-center gap-1.5">
                            <span className={`h-2.5 w-2.5 rounded-full ${dots[idx % dots.length]}`} />
                            <span className="font-medium">{p.name}:</span>
                            <span className="font-mono-math font-semibold">
                              {p.shapley} {analysis.partnershipAnalysis!.unit} ({p.sharePct}%)
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* Core Stability Visual Table */}
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Core barqarorlik tekshiruvi — Kim ajralib ketishi mumkin?
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Agar biror guruhning alohida topadigan qiymati (kulrang chiziq) jamoa ichidagi ulushidan (rangli chiziq) katta boʻlsa, ular chiqib ketishni xohlashi mumkin.
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                      analysis.partnershipAnalysis.isCoreStable
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    {analysis.partnershipAnalysis.isCoreStable ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Barqaror (Core ichida)
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5" /> Ajralish xavfi bor
                      </>
                    )}
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {analysis.partnershipAnalysis.coalitions.map((co) => {
                    const maxScale = Math.max(
                      1,
                      analysis.partnershipAnalysis!.totalValue,
                      co.standaloneValue,
                      co.shapleySum,
                    );
                    const soloWidth = Math.min(100, Math.max(0, (co.standaloneValue / maxScale) * 100));
                    const shapWidth = Math.min(100, Math.max(0, (co.shapleySum / maxScale) * 100));
                    return (
                      <div
                        key={co.key}
                        className={`rounded-lg border p-3.5 ${
                          co.stable ? 'border-slate-200 bg-slate-50/40' : 'border-amber-200 bg-amber-50/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-900">{co.label}</div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px]">
                            <span className="text-slate-600">
                              Alohida: <strong className="font-mono-math text-slate-900">{co.standaloneValue}</strong>
                            </span>
                            <span className="text-slate-600">
                              Ulushi: <strong className="font-mono-math text-slate-900">{co.shapleySum}</strong>
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-mono-math text-[10px] font-semibold ${
                                co.stable ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {co.stable ? `✓ Barqaror (+${co.margin})` : `⚠ Xavf (${co.margin})`}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2.5 space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="w-16 shrink-0 text-[10px] text-slate-500">Alohida ketsa</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-slate-500 transition-all"
                                style={{ width: `${soloWidth}%` }}
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-16 shrink-0 text-[10px] text-slate-500">Jamoa ulushi</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  co.stable ? 'bg-emerald-600' : 'bg-rose-500'
                                }`}
                                style={{ width: `${shapWidth}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : classification.type === 'KETMA_KET_YURISH' && analysis.sequentialAnalysis ? (
            /* Sequential Moves Dedicated Visuals (Decision Tree + Backward Induction + Bar Chart) */
            <div className="space-y-5">
              <section className="grid gap-5 lg:grid-cols-12">
                {/* Left: Live sequential controls */}
                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Jonli stsenariy sozlamalari (What-If)</h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Kim birinchi yurishini yoki yakuniy ballarni oʻzgartiring — qaror daraxti va eng oqilona yoʻl darhol qayta hisoblanadi.
                    </p>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-700">Kim birinchi qadam tashlaydi?</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setScenario({
                            ...scenario,
                            sequentialData: { ...scenario.sequentialData, firstMover: 'ME' },
                          })
                        }
                        className={`rounded-md border px-2.5 py-2 text-xs font-medium transition-colors ${
                          scenario.sequentialData.firstMover === 'ME'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Men birinchi
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setScenario({
                            ...scenario,
                            sequentialData: { ...scenario.sequentialData, firstMover: 'OTHER' },
                          })
                        }
                        className={`rounded-md border px-2.5 py-2 text-xs font-medium transition-colors ${
                          scenario.sequentialData.firstMover === 'OTHER'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Qarshi tomon birinchi
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {scenario.sequentialData.firstOptions.map((fOpt, i) =>
                      scenario.sequentialData.replyOptions.map((rOpt, j) => {
                        const cell = scenario.sequentialData.outcomes[i]?.[j] || { my: '0', other: '0' };
                        const rep = analysis.sequentialAnalysis!.branches[i]?.replies[j];
                        return (
                          <div
                            key={`${i}-${j}`}
                            className={`rounded-lg border p-2.5 ${
                              rep?.isOnSpePath
                                ? 'border-emerald-300 bg-emerald-50/50'
                                : rep?.isIncredibleThreat
                                  ? 'border-rose-200 bg-rose-50/40'
                                  : 'border-slate-200 bg-slate-50/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-800">
                              <span className="truncate">
                                {fOpt} <span className="text-slate-400">→</span> {rOpt}
                              </span>
                              {rep?.isOnSpePath && (
                                <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-800">
                                  SPE
                                </span>
                              )}
                              {rep?.isIncredibleThreat && (
                                <span className="shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-semibold text-rose-800">
                                  Poʻpisa
                                </span>
                              )}
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <label className="block text-[10px] text-slate-500">
                                Menga ({scenario.unitLabel})
                                <input
                                  value={cell.my}
                                  onChange={(e) => {
                                    const outcomes = scenario.sequentialData.outcomes.map((row, ri) =>
                                      ri === i ? row.map((c, ci) => (ci === j ? { ...c, my: e.target.value } : c)) : row,
                                    );
                                    setScenario({ ...scenario, sequentialData: { ...scenario.sequentialData, outcomes } });
                                  }}
                                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono-math text-xs text-slate-900"
                                />
                              </label>
                              <label className="block text-[10px] text-slate-500">
                                Ularga ({scenario.unitLabel})
                                <input
                                  value={cell.other}
                                  onChange={(e) => {
                                    const outcomes = scenario.sequentialData.outcomes.map((row, ri) =>
                                      ri === i ? row.map((c, ci) => (ci === j ? { ...c, other: e.target.value } : c)) : row,
                                    );
                                    setScenario({ ...scenario, sequentialData: { ...scenario.sequentialData, outcomes } });
                                  }}
                                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono-math text-xs text-slate-900"
                                />
                              </label>
                            </div>
                          </div>
                        );
                      }),
                    )}
                  </div>
                </div>

                {/* Right: Visual Decision Tree (Backward Induction) */}
                <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Qarorlar daraxti (Navbatma-navbat yurish)
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Oxiridan boshiga qarab hisoblash: avval 2-qadamda har bir javobning eng foydalisi tanlanadi, soʻng 1-qadam hal qilinadi.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800 ring-1 ring-emerald-200">
                        <span className="h-2 w-2 rounded-full bg-emerald-600" /> Optimal (SPE)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-blue-800 ring-1 ring-blue-200">
                        <span className="h-2 w-2 rounded-full bg-blue-600" /> Mantiqiy javob
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-rose-800 ring-1 ring-rose-200">
                        <span className="h-2 w-2 rounded-full bg-rose-500" /> Boʻsh poʻpisa
                      </span>
                    </div>
                  </div>

                  {/* Root node */}
                  <div className="flex flex-col items-center">
                    <div className="rounded-lg border-2 border-slate-900 bg-slate-900 px-4 py-2 text-center text-white shadow-xs">
                      <div className="text-[10px] font-medium tracking-wider text-slate-300 uppercase">
                        1-qadam (Boshlanishi)
                      </div>
                      <div className="text-xs font-semibold">{analysis.sequentialAnalysis.firstPlayerName}</div>
                    </div>
                    <div className="h-5 w-0.5 bg-slate-300" />
                  </div>

                  {/* Branches */}
                  <div
                    className={`grid gap-4 ${
                      analysis.sequentialAnalysis.branches.length >= 2 ? 'sm:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {analysis.sequentialAnalysis.branches.map((br, i) => (
                      <div
                        key={i}
                        className={`flex flex-col rounded-xl border-2 p-3.5 transition-all ${
                          br.isSpeBranch
                            ? 'border-emerald-500 bg-emerald-50/40'
                            : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div
                              className={`text-[10px] font-semibold uppercase tracking-wide ${
                                br.isSpeBranch ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {br.isSpeBranch ? '★ Eng oqilona tanlov' : 'Muqobil tanlov'}
                            </div>
                            <div className="mt-0.5 text-xs font-semibold text-slate-900">{br.firstAction}</div>
                          </div>
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-mono-math text-[10px] font-bold ${
                              br.isSpeBranch ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {br.firstPlayerResult}
                          </span>
                        </div>

                        <div className="my-2.5 flex items-center gap-2 text-[10px] font-medium text-slate-500">
                          <span className="h-px flex-1 bg-slate-200" />
                          <span>2-qadam: {analysis.sequentialAnalysis!.secondPlayerName}</span>
                          <span className="h-px flex-1 bg-slate-200" />
                        </div>

                        <div className="space-y-2">
                          {br.replies.map((rep, j) => (
                            <div
                              key={j}
                              className={`rounded-lg border p-2.5 transition-all ${
                                rep.isOnSpePath
                                  ? 'border-emerald-500 bg-white ring-1 ring-emerald-300'
                                  : rep.isBestReply
                                    ? 'border-blue-300 bg-white'
                                    : rep.isIncredibleThreat
                                      ? 'border-dashed border-rose-400 bg-rose-50/70'
                                      : 'border-dashed border-slate-200 bg-white/60 opacity-75'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-[11px] font-semibold text-slate-900">{rep.action}</span>
                                <span
                                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                                    rep.isOnSpePath
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : rep.isBestReply
                                        ? 'bg-blue-100 text-blue-800'
                                        : rep.isIncredibleThreat
                                          ? 'bg-rose-100 text-rose-800'
                                          : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {rep.isOnSpePath
                                    ? '✓ SPE yoʻli'
                                    : rep.isBestReply
                                      ? '✓ Mantiqiy javob'
                                      : rep.isIncredibleThreat
                                        ? '⚠ Boʻsh poʻpisa'
                                        : '✕ Tanlamaydi'}
                                </span>
                              </div>
                              <div className="mt-2 grid grid-cols-2 gap-1.5 rounded bg-slate-50 px-2 py-1 font-mono-math text-[10px]">
                                <div>
                                  <span className="text-slate-500">Men: </span>
                                  <strong className="text-slate-900">
                                    {rep.myPayoff} {analysis.sequentialAnalysis!.unit}
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-500">Ular: </span>
                                  <strong className="text-slate-900">
                                    {rep.otherPayoff} {analysis.sequentialAnalysis!.unit}
                                  </strong>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Backward induction mini-summary */}
                  <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs leading-relaxed text-blue-950">
                    <div className="font-semibold">Oxiridan boshiga qarab xulosa (Backward Induction):</div>
                    <p className="mt-0.5">
                      {analysis.sequentialAnalysis.branches.map((b, idx) => (
                        <span key={idx}>
                          Agar «<strong>{b.firstAction}</strong>» tanlansa, {analysis.sequentialAnalysis!.secondPlayerName} «
                          <strong>{b.replies[b.bestReplyIndex]?.action}</strong>» deb javob beradi (
                          {analysis.sequentialAnalysis!.firstPlayerName}: {b.firstPlayerResult} {analysis.sequentialAnalysis!.unit})
                          {idx < analysis.sequentialAnalysis!.branches.length - 1 ? '; ' : '.'}
                        </span>
                      ))}
                    </p>
                  </div>
                </div>
              </section>

              {/* Branch outcome comparison chart */}
              {sequentialChartData && (
                <section className="rounded-xl border border-slate-200 bg-white p-5">
                  <PlotlyChart data={sequentialChartData.data} layout={sequentialChartData.layout} height={280} />
                </section>
              )}
            </div>
          ) : (
            /* What-If Sliders & Sensitivity Chart (Other models) */
            <section className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                <h3 className="text-sm font-semibold text-slate-900">Jonli "Nima boʻlsa-chi?" (What-If)</h3>

                <div>
                  <div className="flex justify-between text-xs font-medium text-slate-700">
                    <span>Xavfga munosabatingiz</span>
                    <span className="font-mono-math">
                      {riskStyle < 35 ? 'Ehtiyotkor' : riskStyle > 65 ? 'Tavakkalchi' : 'Muvozanatli'} ({riskStyle}%)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={riskStyle}
                    onChange={(e) => setRiskStyle(Number(e.target.value))}
                    className="mt-1.5 w-full"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
                    <span>Xavfsizlik ustun</span>
                    <span>Maksimal foyda ustun</span>
                  </div>
                </div>

                {(classification.type === 'QARAMA_QARSHI_RAQOBAT' ||
                  classification.type === 'UZOQ_MUDDATLI_ISHONCH' ||
                  classification.type === 'YASHIRIN_NIYAT_VA_MUOZANAT') && (
                  <>
                    <div>
                      <div className="flex justify-between text-xs font-medium text-slate-700">
                        <span>"{scenario.matrixData.otherOptions[0]}" ehtimoli</span>
                        <span className="font-mono-math font-semibold">{scenario.matrixData.opponentBeliefPct[0]}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={scenario.matrixData.opponentBeliefPct[0]}
                        onChange={(e) => {
                          const p0 = Number(e.target.value);
                          setScenario({
                            ...scenario,
                            matrixData: { ...scenario.matrixData, opponentBeliefPct: [p0, 100 - p0] },
                          });
                        }}
                        className="mt-1.5 w-full"
                      />
                    </div>
                    {classification.type === 'UZOQ_MUDDATLI_ISHONCH' && (
                      <div>
                        <div className="flex justify-between text-xs font-medium text-slate-700">
                          <span>Aloqa davom etish ehtimoli</span>
                          <span className="font-mono-math font-semibold">{scenario.matrixData.continuityPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={99}
                          value={scenario.matrixData.continuityPct}
                          onChange={(e) =>
                            setScenario({
                              ...scenario,
                              matrixData: { ...scenario.matrixData, continuityPct: Number(e.target.value) },
                            })
                          }
                          className="mt-1.5 w-full"
                        />
                      </div>
                    )}
                  </>
                )}

                {analysis.tippingPointUz && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs leading-relaxed text-blue-950">
                    {analysis.tippingPointUz}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-7">
                {chartData ? (
                  <PlotlyChart data={chartData.data} layout={chartData.layout} height={310} />
                ) : (
                  <div className="flex h-[260px] flex-col items-center justify-center px-6 text-center text-xs text-slate-500">
                    <div className="font-semibold text-slate-700">Matematik model: {analysis.classification.mathModelNameUz}</div>
                    <p className="mt-1 max-w-md">{analysis.classification.whyThisModelUz}</p>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Collapsible Pro Math Details */}
          <div className="rounded-lg border border-slate-200 bg-white">
            <button
              onClick={() => setShowMathDetails((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>Matematik tafsilotlarni koʻrish ({analysis.classification.mathModelNameUz})</span>
              {showMathDetails ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {showMathDetails && (
              <div className="border-t border-slate-100 px-4 py-3 space-y-2">
                {analysis.mathDetailsUz.map((d, idx) => (
                  <div key={idx} className="flex flex-wrap justify-between gap-2 text-xs">
                    <span className="text-slate-600">{d.label}</span>
                    <span className="font-mono-math font-semibold text-slate-900">{d.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
