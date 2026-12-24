import Fraction from 'fraction.js';
import {
  fracGt,
  fracGte,
  fracLt,
  fracOne,
  fracZero,
  parseRational,
  sumFractions,
  toExactString,
} from './rational';
import {
  solve2x2MixedNE,
  solveExtensiveSPE,
  solveIESDS,
  solvePureNE,
  solveShapleyExact,
  solveZeroSumLP,
} from './tier0Solvers';
import type { UGIRv2 } from './ugir';

export type LifeDomain = 'BIZNES' | 'KARYERA' | 'SHERIKLIK' | 'MOLIYA' | 'SHAXSIY';

export type SituationType =
  | 'NOANIQ_TANLOV'
  | 'SHERIKLIK_TAQSIMOTI'
  | 'MUZOKARA_KELISHUV'
  | 'KETMA_KET_YURISH'
  | 'QARAMA_QARSHI_RAQOBAT'
  | 'UZOQ_MUDDATLI_ISHONCH'
  | 'YASHIRIN_NIYAT_VA_MUOZANAT';

export interface ClassifierAnswers {
  who: 'ONE_OPPONENT' | 'MULTI_PARTNERS' | 'UNCERTAIN_WORLD';
  timing: 'SIMULTANEOUS' | 'SEQUENTIAL';
  horizon: 'ONE_SHOT' | 'REPEATED';
  interest: 'ZERO_SUM' | 'MIXED_MOTIVE' | 'FAIR_SPLIT';
  info: 'KNOWN' | 'UNCERTAIN';
}

export interface SituationClassification {
  type: SituationType;
  titleUz: string;
  shortDescUz: string;
  whyThisModelUz: string;
  mathModelNameUz: string;
  badgeColor: 'blue' | 'emerald' | 'amber' | 'slate' | 'rose';
}

export interface MatrixScenarioData {
  myName: string;
  otherName: string;
  myOptions: string[];
  otherOptions: string[];
  cells: Array<Array<{ my: string; other: string }>>;
  opponentBeliefPct: number[]; // probabilities summing to 100
  continuityPct: number; // 0..99% probability the interaction continues
}

export interface SequentialScenarioData {
  firstMover: 'ME' | 'OTHER';
  myName: string;
  otherName: string;
  firstOptions: string[];
  replyOptions: string[];
  outcomes: Array<Array<{ my: string; other: string }>>; // [firstIdx][replyIdx]
}

export interface NegotiationScenarioData {
  myName: string;
  otherName: string;
  myBatna: string; // my best alternative if no deal (d1)
  otherBatna: string; // counterparty fallback value (kept for context)
  dealTotalOrMax: string; // max value counterparty can concede / total pie
  myMinAcceptable: string; // minimum I accept
  myPowerPct: number; // bargaining leverage weight 10..90%
}

export interface PartnershipScenarioData {
  partners: string[];
  coalitionValues: Record<string, string>; // key: sorted partner names joined by ','
}

export interface UncertaintyScenarioData {
  myOptions: string[];
  states: Array<{ name: string; probPct: number }>;
  payoffs: string[][]; // [optionIdx][stateIdx]
}

export interface LifeScenario {
  id: string;
  title: string;
  description: string;
  domain: LifeDomain;
  unitLabel: string;
  answers: ClassifierAnswers;
  updatedAt: string;
  matrixData: MatrixScenarioData;
  sequentialData: SequentialScenarioData;
  negotiationData: NegotiationScenarioData;
  partnershipData: PartnershipScenarioData;
  uncertaintyData: UncertaintyScenarioData;
}

export interface LifeOptionCard {
  name: string;
  predictedReactionUz: string;
  expectedValue: string;
  expectedNumeric: number;
  worstCase: string;
  bestCase: string;
  score: number;
  rank: number;
  badgesUz: string[];
  explanationUz: string;
}

export interface LifeWarning {
  severity: 'warning' | 'critical' | 'info';
  title: string;
  detail: string;
}

export interface LifeSensitivityChart {
  xLabel: string;
  yLabel: string;
  xValues: number[];
  series: Array<{ name: string; yValues: number[] }>;
  tippingX?: number;
  currentX?: number;
}

export interface PartnershipCoalitionCheck {
  label: string;
  key: string;
  members: string[];
  size: number;
  standaloneValue: number;
  shapleySum: number;
  margin: number;
  stable: boolean;
}

export interface PartnershipAnalysis {
  totalValue: number;
  unit: string;
  isCoreStable: boolean;
  partners: Array<{
    name: string;
    solo: number;
    shapley: number;
    gain: number;
    sharePct: number;
  }>;
  coalitions: PartnershipCoalitionCheck[];
}

export interface SequentialBranchReply {
  action: string;
  myPayoff: number;
  otherPayoff: number;
  followerPayoff: number;
  isBestReply: boolean;
  isOnSpePath: boolean;
  isIncredibleThreat: boolean;
}

export interface SequentialAnalysis {
  firstMover: 'ME' | 'OTHER';
  firstPlayerName: string;
  secondPlayerName: string;
  unit: string;
  incredibleThreatCount: number;
  branches: Array<{
    firstAction: string;
    isSpeBranch: boolean;
    bestReplyIndex: number;
    firstPlayerResult: number;
    secondPlayerResult: number;
    replies: SequentialBranchReply[];
  }>;
}

export interface LifeAnalysisResult {
  classification: SituationClassification;
  recommendedOption: string;
  verdictHeadlineUz: string;
  verdictExplanationUz: string;
  verifiedExact: boolean;
  optionCards: LifeOptionCard[];
  warningsUz: LifeWarning[];
  tippingPointUz?: string;
  folkThreshold?: {
    deltaStarPct: number;
    deltaStarExact: string;
    currentPct: number;
    sustainable: boolean;
    explanationUz: string;
  };
  sensitivityChart?: LifeSensitivityChart;
  partnershipAnalysis?: PartnershipAnalysis;
  sequentialAnalysis?: SequentialAnalysis;
  mathDetailsUz: Array<{ label: string; value: string }>;
}

export function classifySituation(answers: ClassifierAnswers): SituationClassification {
  if (answers.who === 'UNCERTAIN_WORLD') {
    return {
      type: 'NOANIQ_TANLOV',
      titleUz: 'Noaniq sharoitda tanlov',
      shortDescUz: 'Qarshi tomon — raqib emas, balki bozor, iqtisodiy vaziyat yoki tasodifiy stsenariylar.',
      whyThisModelUz:
        'Ataylab sizga qarshi oʻynaydigan raqib boʻlmagani uchun kutilayotgan foyda, eng yomon holat xavfsizligi (Maximin) va "afsuslanishni kamaytirish" (Minimax Regret) formulalari eng toʻgʻri bashoratni beradi.',
      mathModelNameUz: 'Kutilayotgan qiymat + Wald Maximin + Savage Regret + Hurwicz',
      badgeColor: 'amber',
    };
  }
  if (answers.who === 'MULTI_PARTNERS') {
    return {
      type: 'SHERIKLIK_TAQSIMOTI',
      titleUz: 'Sheriklik va foydani adolatli bo‘lishish',
      shortDescUz: 'Bir nechta sherik birgalikda qiymat yaratmoqda — asosiy savol: kimga qancha ulush tegishi adolatli va barqaror?',
      whyThisModelUz:
        'Har bir sherikning qoʻshgan aniq hissasini (Shapley qiymati) va biror kishi ajralib chiqib alohida ketmasligi shartini (Core barqarorligi) hisoblaymiz.',
      mathModelNameUz: 'Kooperativ nazariya (Shapley qiymati va Core barqarorligi)',
      badgeColor: 'emerald',
    };
  }
  if (answers.who === 'ONE_OPPONENT' && answers.interest === 'FAIR_SPLIT') {
    return {
      type: 'MUZOKARA_KELISHUV',
      titleUz: 'Muzokara va kelishuv nuqtasi',
      shortDescUz: 'Ikki tomon umumiy qiymatni yoki shartni (maosh, narx, muddat) kelishib olmoqchi.',
      whyThisModelUz:
        'Ikkala tomonning muqobil variantlari (BATNA) va muzokara kuchi asosida eng muvozanatli kelishuv nuqtasi (Nash Bargaining) hamda kelishuv zonasi (ZOPA) topiladi.',
      mathModelNameUz: 'Nash Bargaining yechimi va ZOPA tahlili',
      badgeColor: 'blue',
    };
  }
  if (answers.timing === 'SEQUENTIAL') {
    return {
      type: 'KETMA_KET_YURISH',
      titleUz: 'Navbatma-navbat strategik yurish',
      shortDescUz: 'Bir tomon avval qaror qiladi, ikkinchi tomon buni koʻrib javob beradi.',
      whyThisModelUz:
        'Oxiridan boshiga qarab hisoblash (Backward Induction) orqali har bir yurishingizga raqibning eng mantiqiy javobini aniqlaymiz va boʻsh poʻpisalarni (incredible threat) fosh qilamiz.',
      mathModelNameUz: 'Extensive Kuhn daraxti va SPE (Subgame Perfect Equilibrium)',
      badgeColor: 'rose',
    };
  }
  if (answers.interest === 'ZERO_SUM') {
    return {
      type: 'QARAMA_QARSHI_RAQOBAT',
      titleUz: 'Qattiq raqobat (Qarama-qarshi manfaatlar)',
      shortDescUz: 'Bir tomon yutgan narsa ikkinchi tomon uchun toʻgʻridan-toʻgʻri yoʻqotish.',
      whyThisModelUz:
        'Raqib sizning yurishingizni oldindan bilib qolsa ham yutqazmaslik uchun kafolatlangan eng yaxshi himoya (Minimax LP) va aralashtirilgan strategiya ulushlari hisoblanadi.',
      mathModelNameUz: 'Zero-Sum Minimax LP (HiGHS WASM) va Egar nuqtasi teoremasi',
      badgeColor: 'rose',
    };
  }
  if (answers.horizon === 'REPEATED' && answers.interest === 'MIXED_MOTIVE') {
    return {
      type: 'UZOQ_MUDDATLI_ISHONCH',
      titleUz: 'Uzoq muddatli ishonch va hamkorlik',
      shortDescUz: 'Aloqa yana davom etadi — bugungi aldash ertangi hamkorlikni yoʻqotishga arziydimi?',
      whyThisModelUz:
        'Bir martalik muvozanat bilan birga munosabat davom etish ehtimoli chegara qiymati (Folk Theorem δ*) hisoblanadi — qachon hamkorlik barqaror ekanini aniq foizda koʻrasiz.',
      mathModelNameUz: 'Takroriy oʻyin (Grim Trigger Folk Theorem) + Nash + Maxmin',
      badgeColor: 'emerald',
    };
  }
  return {
    type: 'YASHIRIN_NIYAT_VA_MUOZANAT',
    titleUz: 'Bir vaqtdagi strategik tanlov',
    shortDescUz: 'Ikki tomon bir vaqtda qaror qiladi va natija ikkalasining tanlovi kombinatsiyasiga bogʻliq.',
    whyThisModelUz:
      'Zaif variantlarni chiqarib tashlash (IESDS), barqaror muvozanat (Nash), ehtimol boʻyicha kutilayotgan natija va burilish nuqtasi (tipping point) birga hisoblanadi.',
    mathModelNameUz: 'Normal-form Nash muvozanati + IESDS + Bayes ehtimolligi',
    badgeColor: 'blue',
  };
}

function safeFrac(raw: string, fallback = '0'): Fraction {
  try {
    const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
    if (!cleaned) return parseRational(fallback);
    return parseRational(cleaned);
  } catch {
    return parseRational(fallback);
  }
}

function fmtNum(val: number, unit = ''): string {
  const rounded = Math.abs(val - Math.round(val)) < 1e-6 ? String(Math.round(val)) : val.toFixed(2);
  return unit ? `${rounded} ${unit}` : rounded;
}

function fmtFracShort(f: Fraction, unit = ''): string {
  const n = f.valueOf();
  return fmtNum(n, unit);
}

function normalizeScore(vals: number[]): number[] {
  if (vals.length === 0) return [];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  if (Math.abs(hi - lo) < 1e-12) return vals.map(() => 75);
  return vals.map((v) => ((v - lo) / (hi - lo)) * 100);
}

function coalitionKey(list: string[]): string {
  return [...list].sort().join(',');
}

function normalizeProbs(probs: number[]): number[] {
  const clean = probs.map((p) => Math.max(0, Number.isFinite(p) ? p : 0));
  const sum = clean.reduce((a, b) => a + b, 0);
  if (sum <= 0) return clean.map(() => 1 / clean.length);
  return clean.map((p) => p / sum);
}

function buildSensitivitySeries(
  myOptions: string[],
  payoffs: number[][],
  otherNames: string[],
  currentP0Pct: number,
  unit: string,
): { chart: LifeSensitivityChart; tippingPointUz?: string } | undefined {
  if (otherNames.length < 2 || myOptions.length < 2) return undefined;
  const xs = Array.from({ length: 51 }, (_, i) => i * 2); // 0..100 step 2
  const series = myOptions.map((opt, i) => ({
    name: opt,
    yValues: xs.map((pPct) => {
      const p = pPct / 100;
      const v0 = payoffs[i][0];
      const vRest =
        payoffs[i].length === 2
          ? payoffs[i][1]
          : payoffs[i].slice(1).reduce((a, b) => a + b, 0) / (payoffs[i].length - 1);
      return Number((p * v0 + (1 - p) * vRest).toFixed(3));
    }),
  }));

  // Find exact tipping point between best options across [0,1]
  let tippingX: number | undefined;
  let tippingPointUz: string | undefined;
  const bestAt0 = series.reduce((bi, s, idx) => (s.yValues[0] > series[bi].yValues[0] ? idx : bi), 0);
  const bestAt100 = series.reduce((bi, s, idx) => (s.yValues[50] > series[bi].yValues[50] ? idx : bi), 0);
  if (bestAt0 !== bestAt100) {
    const a0 = payoffs[bestAt0][0];
    const a1 =
      payoffs[bestAt0].length === 2
        ? payoffs[bestAt0][1]
        : payoffs[bestAt0].slice(1).reduce((a, b) => a + b, 0) / (payoffs[bestAt0].length - 1);
    const b0 = payoffs[bestAt100][0];
    const b1 =
      payoffs[bestAt100].length === 2
        ? payoffs[bestAt100][1]
        : payoffs[bestAt100].slice(1).reduce((a, b) => a + b, 0) / (payoffs[bestAt100].length - 1);
    const denom = a0 - a1 - (b0 - b1);
    if (Math.abs(denom) > 1e-12) {
      const pStar = (b1 - a1) / denom;
      if (pStar > 0 && pStar < 1) {
        tippingX = Math.round(pStar * 1000) / 10;
        const valAtTip = pStar * a0 + (1 - pStar) * a1;
        tippingPointUz = `Burilish nuqtasi: Agar "${otherNames[0]}" ehtimoli ${tippingX}% dan yuqori boʻlsa — "${myOptions[bestAt100]}" ustun; ${tippingX}% dan past boʻlsa — "${myOptions[bestAt0]}" foydaliroq (kesishish qiymati: ${fmtNum(valAtTip, unit)}).`;
      }
    }
  }

  return {
    chart: {
      xLabel: `"${otherNames[0]}" ehtimoli (%)`,
      yLabel: `Kutilayotgan natija (${unit})`,
      xValues: xs,
      series,
      tippingX,
      currentX: Math.round(currentP0Pct),
    },
    tippingPointUz,
  };
}

export async function analyzeLifeScenario(
  scenario: LifeScenario,
  riskStyle: number = 50,
): Promise<LifeAnalysisResult> {
  const classification = classifySituation(scenario.answers);
  const unit = scenario.unitLabel || '';
  const alpha = Math.max(0, Math.min(1, riskStyle / 100)); // 0 = cautious (Maxmin), 1 = bold (Maximax)

  // 1. UNCERTAINTY (Decision Theory / Games against Nature)
  if (classification.type === 'NOANIQ_TANLOV') {
    const ud = scenario.uncertaintyData;
    const probs = normalizeProbs(ud.states.map((s) => s.probPct));
    const numMat = ud.myOptions.map((_, i) => ud.states.map((__, j) => safeFrac(ud.payoffs[i]?.[j] ?? '0').valueOf()));

    // Column maxes for Savage Minimax Regret
    const colMax = ud.states.map((_, j) => Math.max(...numMat.map((row) => row[j])));
    const maxRegrets = numMat.map((row) => Math.max(...row.map((v, j) => colMax[j] - v)));

    const evs = numMat.map((row) => row.reduce((acc, v, j) => acc + v * probs[j], 0));
    const mins = numMat.map((row) => Math.min(...row));
    const maxs = numMat.map((row) => Math.max(...row));
    const hurwicz = mins.map((mn, i) => (1 - alpha) * mn + alpha * maxs[i]);

    const normEv = normalizeScore(evs);
    const normRisk = normalizeScore(mins);
    const normHurw = normalizeScore(hurwicz);
    const normRegret = normalizeScore(maxRegrets.map((r) => -r));

    const wEv = 0.45;
    const wRisk = (1 - alpha) * 0.4;
    const wBold = alpha * 0.35;
    const wReg = 0.15;
    const wSum = wEv + wRisk + wBold + wReg;

    const cards: LifeOptionCard[] = ud.myOptions.map((name, i) => {
      const score = Math.round(((wEv * normEv[i] + wRisk * normRisk[i] + wBold * normHurw[i] + wReg * normRegret[i]) / wSum) * 10) / 10;
      const badges: string[] = [];
      if (i === evs.indexOf(Math.max(...evs))) badges.push('Eng yuqori oʻrtacha');
      if (i === mins.indexOf(Math.max(...mins))) badges.push('Eng xavfsiz');
      if (i === maxRegrets.indexOf(Math.min(...maxRegrets))) badges.push('Minimal afsuslanish');

      return {
        name,
        predictedReactionUz: `Stsenariylar ehtimoli: ${ud.states.map((s, j) => `${s.name} ${Math.round(probs[j] * 100)}%`).join(', ')}`,
        expectedValue: fmtNum(evs[i], unit),
        expectedNumeric: evs[i],
        worstCase: fmtNum(mins[i], unit),
        bestCase: fmtNum(maxs[i], unit),
        score,
        rank: 0,
        badgesUz: badges,
        explanationUz: `Oʻrtacha kutilma ${fmtNum(evs[i], unit)}, maksimal afsuslanish (regret) ${fmtNum(maxRegrets[i], unit)}.`,
      };
    });

    cards.sort((a, b) => b.score - a.score);
    cards.forEach((c, idx) => (c.rank = idx + 1));

    const sens = buildSensitivitySeries(
      ud.myOptions,
      numMat,
      ud.states.map((s) => s.name),
      probs[0] * 100,
      unit,
    );

    const best = cards[0];
    const warnings: LifeWarning[] = [];
    const safeIdx = mins.indexOf(Math.max(...mins));
    const evIdx = evs.indexOf(Math.max(...evs));
    if (safeIdx !== evIdx) {
      warnings.push({
        severity: 'warning',
        title: 'Daromad va xavfsizlik qarama-qarshiligi',
        detail: `Oʻrtacha qiymat boʻyicha "${ud.myOptions[evIdx]}" yuqori, lekin eng yomon holatdan himoya boʻyicha "${ud.myOptions[safeIdx]}" xavfsizroq. Pastdagi xavf slayderini surib koʻring.`,
      });
    }

    return {
      classification,
      recommendedOption: best.name,
      verdictHeadlineUz: `Tavsiya: "${best.name}"`,
      verdictExplanationUz: `Sizning risk uslubingiz (${riskStyle}%) va stsenariy ehtimollari boʻyicha "${best.name}" eng optimal muvozanatni beryapti (kutilayotgan natija: ${best.expectedValue}, eng yomon holat: ${best.worstCase}).`,
      verifiedExact: true,
      optionCards: cards,
      warningsUz: warnings,
      tippingPointUz: sens?.tippingPointUz,
      sensitivityChart: sens?.chart,
      mathDetailsUz: [
        { label: 'Wald Maximin (eng xavfsiz)', value: `${ud.myOptions[safeIdx]} (${fmtNum(mins[safeIdx], unit)})` },
        { label: 'Eng yuqori Expected Value', value: `${ud.myOptions[evIdx]} (${fmtNum(evs[evIdx], unit)})` },
        {
          label: 'Savage Minimax Regret',
          value: `${ud.myOptions[maxRegrets.indexOf(Math.min(...maxRegrets))]} (max regret: ${fmtNum(Math.min(...maxRegrets), unit)})`,
        },
        { label: 'Hurwicz koeffitsiyenti (α)', value: alpha.toFixed(2) },
      ],
    };
  }

  // 2. PARTNERSHIP / COOPERATIVE (Shapley Value + Core Stability)
  if (classification.type === 'SHERIKLIK_TAQSIMOTI') {
    const pd = scenario.partnershipData;
    const ugir: UGIRv2 = {
      ugir_version: '2.0',
      title: scenario.title,
      paradigm: 'COOPERATIVE',
      players: pd.partners,
      cooperative: {
        subtype: 'TU_GAME',
        characteristic_fn: pd.coalitionValues,
      },
    };
    const sh = solveShapleyExact(ugir);
    const totalVal = safeFrac(pd.coalitionValues[coalitionKey(pd.partners)] ?? '0');

    // Check Core inequalities for Shapley allocation and collect every proper coalition
    const warnings: LifeWarning[] = [];
    const coalitions: PartnershipCoalitionCheck[] = [];
    const n = pd.partners.length;
    for (let mask = 1; mask < (1 << n) - 1; mask++) {
      const subset: string[] = [];
      for (let b = 0; b < n; b++) {
        if ((mask & (1 << b)) !== 0) subset.push(pd.partners[b]);
      }
      const key = coalitionKey(subset);
      const vSub = safeFrac(pd.coalitionValues[key] ?? '0');
      const allocSub = sumFractions(subset.map((p) => safeFrac(sh.values[p])));
      const margin = allocSub.sub(vSub);
      const stable = fracGte(allocSub, vSub);
      coalitions.push({
        label: subset.join(' + '),
        key,
        members: subset,
        size: subset.length,
        standaloneValue: Number(vSub.valueOf().toFixed(2)),
        shapleySum: Number(allocSub.valueOf().toFixed(2)),
        margin: Number(margin.valueOf().toFixed(2)),
        stable,
      });
      if (fracGt(vSub, allocSub)) {
        const gap = vSub.sub(allocSub);
        warnings.push({
          severity: 'warning',
          title: `Ajralib chiqish xavfi: {${subset.join(' + ')}}`,
          detail: `Shapley taqsimotida ular jami ${fmtFracShort(allocSub, unit)} oladi, lekin alohida ketishsa ${fmtFracShort(vSub, unit)} topishi mumkin (farq: ${fmtFracShort(gap, unit)}). Ularning ulushini kamida shunga yetkazish barqarorlikni oshiradi.`,
        });
      }
    }
    coalitions.sort((a, b) => a.size - b.size || Number(a.stable) - Number(b.stable));

    // Check standalone individual values for worstCase / bestCase context
    const partnerRows: PartnershipAnalysis['partners'] = pd.partners.map((p) => {
      const phi = safeFrac(sh.values[p]);
      const solo = safeFrac(pd.coalitionValues[coalitionKey([p])] ?? '0');
      const sharePct = totalVal.valueOf() > 0 ? Number(((phi.valueOf() / totalVal.valueOf()) * 100).toFixed(1)) : 0;
      const gainOverSolo = phi.sub(solo);
      return {
        name: p,
        solo: Number(solo.valueOf().toFixed(2)),
        shapley: Number(phi.valueOf().toFixed(2)),
        gain: Number(gainOverSolo.valueOf().toFixed(2)),
        sharePct,
      };
    });

    const cards: LifeOptionCard[] = pd.partners.map((p, idx) => {
      const phi = safeFrac(sh.values[p]);
      const solo = safeFrac(pd.coalitionValues[coalitionKey([p])] ?? '0');
      const sharePct = partnerRows[idx].sharePct.toFixed(1);
      const gainOverSolo = phi.sub(solo);
      return {
        name: `${p}: ${fmtFracShort(phi, unit)} (${sharePct}%)`,
        predictedReactionUz: `Yolgʻiz ishlaganda: ${fmtFracShort(solo, unit)} → Sheriklikdan sof foyda: ${gainOverSolo.valueOf() >= 0 ? '+' : ''}${fmtFracShort(gainOverSolo, unit)}`,
        expectedValue: `${fmtFracShort(phi, unit)} (${sharePct}%)`,
        expectedNumeric: phi.valueOf(),
        worstCase: fmtFracShort(solo, unit),
        bestCase: fmtFracShort(totalVal, unit),
        score: Number(sharePct),
        rank: 0,
        badgesUz: ['Adolatli ulush (Shapley)', ...(fracGte(phi, solo) ? ['Qatnashish foydali'] : [])],
        explanationUz: `Barcha mumkin boʻlgan jamoa kombinatsiyalarida "${p}" qoʻshgan oʻrtacha qiymat: ${toExactString(phi)} ${unit}.`,
      };
    });
    cards.sort((a, b) => b.expectedNumeric - a.expectedNumeric);
    cards.forEach((c, idx) => (c.rank = idx + 1));

    const isCoreStable = coalitions.every((c) => c.stable);
    if (isCoreStable) {
      warnings.push({
        severity: 'info',
        title: 'Taqsimot barqaror (Core ichida)',
        detail: 'Hech bir sherik yoki kichik guruh alohida chiqib ketib koʻproq foyda ololmaydi — bu taqsimot uzoq muddatda adolatli va mustahkam.',
      });
    }

    return {
      classification,
      recommendedOption: pd.partners.map((p) => `${p}: ${fmtFracShort(safeFrac(sh.values[p]), unit)}`).join(' · '),
      verdictHeadlineUz: `Adolatli taqsimot (Jami: ${fmtFracShort(totalVal, unit)})`,
      verdictExplanationUz: `Har bir sherikning qoʻshgan haqiqiy hissasi boʻyicha aniq taqsimot hisoblandi. Jami yigʻindi: ${toExactString(safeFrac(sh.efficiencySum))} ${unit} (100% mos).`,
      verifiedExact: true,
      optionCards: cards,
      warningsUz: warnings,
      partnershipAnalysis: {
        totalValue: Number(totalVal.valueOf().toFixed(2)),
        unit,
        isCoreStable,
        partners: partnerRows,
        coalitions,
      },
      mathDetailsUz: [
        { label: 'Jami sheriklik qiymati v(N)', value: `${toExactString(totalVal)} ${unit}` },
        { label: 'Shapley aniq kasrlar', value: pd.partners.map((p) => `${p}=${sh.values[p]}`).join(', ') },
        { label: 'Core barqarorlik tekshiruvi', value: isCoreStable ? 'Barqaror (PASS)' : 'Ajralish xavfi bor' },
      ],
    };
  }

  // 3. NEGOTIATION (Nash Bargaining Solution + ZOPA)
  if (classification.type === 'MUZOKARA_KELISHUV') {
    const nd = scenario.negotiationData;
    const d1 = safeFrac(nd.myBatna);
    const maxOther = safeFrac(nd.dealTotalOrMax);
    const myMin = safeFrac(nd.myMinAcceptable);
    const effectiveFloor = fracGt(myMin, d1) ? myMin : d1;
    const w1 = parseRational(`${Math.round(nd.myPowerPct)}/100`);
    const zopa = maxOther.sub(effectiveFloor);
    const warnings: LifeWarning[] = [];

    if (fracLt(zopa, fracZero())) {
      warnings.push({
        severity: 'critical',
        title: 'Kelishuv zonasi (ZOPA) mavjud emas!',
        detail: `Sizning minimal chegarangiz (${fmtFracShort(effectiveFloor, unit)}) qarshi tomonning maksimal imkoniyatidan (${fmtFracShort(maxOther, unit)}) yuqori. Bunday holda muqobil variantga (${fmtFracShort(d1, unit)}) oʻtish yoki muzokaraga no-pul qiymat (bonus, moslashuvchanlik) qoʻshish kerak.`,
      });
      return {
        classification,
        recommendedOption: `Muqobil variant (BATNA: ${fmtFracShort(d1, unit)})`,
        verdictHeadlineUz: 'Kelishuv chiqmaydi — shartni oʻzgartiring',
        verdictExplanationUz: `Hozirgi raqamlar bilan ikki tomon ham rozi boʻladigan nuqta yoʻq (kamomad: ${fmtFracShort(zopa.neg(), unit)}).`,
        verifiedExact: true,
        optionCards: [
          {
            name: 'Shartga qoʻshimcha qiymat qoʻshib davom etish',
            predictedReactionUz: 'Qarshi tomon faqat puldan tashqari imtiyoz yoki boshqa shart bilan kelishishi mumkin.',
            expectedValue: fmtFracShort(d1, unit),
            expectedNumeric: d1.valueOf(),
            worstCase: fmtFracShort(d1, unit),
            bestCase: fmtFracShort(maxOther, unit),
            score: 80,
            rank: 1,
            badgesUz: ['Tavsiya'],
            explanationUz: 'Narx/maoshdan tashqari omillarni (muddat, bonus, kafolat) muzokaraga kiriting.',
          },
          {
            name: 'Muqobil variantni (BATNA) tanlash',
            predictedReactionUz: 'Muzokara tugaydi, oʻz zaxira rejangizga oʻtasiz.',
            expectedValue: fmtFracShort(d1, unit),
            expectedNumeric: d1.valueOf(),
            worstCase: fmtFracShort(d1, unit),
            bestCase: fmtFracShort(d1, unit),
            score: 70,
            rank: 2,
            badgesUz: ['Xavfsiz zaxira'],
            explanationUz: 'Kamida kafolatlangan qiymatingizni saqlab qolasiz.',
          },
        ],
        warningsUz: warnings,
        mathDetailsUz: [
          { label: 'ZOPA (kelishuv oraligʻi)', value: `Boʻsh (${fmtFracShort(effectiveFloor)} > ${fmtFracShort(maxOther)})` },
          { label: 'Sizning BATNA (d1)', value: fmtFracShort(d1, unit) },
        ],
      };
    }

    const nashDeal = d1.add(w1.mul(maxOther.sub(d1)));
    const clampedNash = fracLt(nashDeal, myMin) ? myMin : fracGt(nashDeal, maxOther) ? maxOther : nashDeal;
    const softOffer = effectiveFloor.add(parseRational('3/10').mul(zopa));
    const boldOffer = effectiveFloor.add(parseRational('85/100').mul(zopa));

    const acceptSoft = 0.92;
    const acceptNash = 0.78 + (alpha - 0.5) * 0.08;
    const acceptBold = Math.max(0.25, 0.42 + (nd.myPowerPct - 50) * 0.005);

    const postures = [
      {
        name: `Yumshoq taklif: ${fmtFracShort(softOffer, unit)}`,
        offer: softOffer,
        acceptProb: acceptSoft,
        reaction: `Tez kelishiladi (~${Math.round(acceptSoft * 100)}% ehtimol), lekin koʻp qiymat stolda qoladi.`,
        badge: 'Tez kelishuv',
      },
      {
        name: `Muvozanatli Nash taklifi: ${fmtFracShort(clampedNash, unit)}`,
        offer: clampedNash,
        acceptProb: acceptNash,
        reaction: `Eng adolatli va asosli taklif (~${Math.round(acceptNash * 100)}% rozi boʻlish ehtimoli).`,
        badge: 'Eng maqbul (Nash)',
      },
      {
        name: `Qattiq talab: ${fmtFracShort(boldOffer, unit)}`,
        offer: boldOffer,
        acceptProb: acceptBold,
        reaction: `Yutsa koʻp olasiz, lekin rad etish va buzilish xavfi yuqori (~${Math.round((1 - acceptBold) * 100)}%).`,
        badge: 'Yuqori tavakkal',
      },
    ];

    const cards: LifeOptionCard[] = postures.map((p) => {
      const ev = p.acceptProb * p.offer.valueOf() + (1 - p.acceptProb) * d1.valueOf();
      const score = (0.55 + alpha * 0.25) * (ev / Math.max(1e-6, maxOther.valueOf())) * 100 + (1 - alpha) * p.acceptProb * 35;
      return {
        name: p.name,
        predictedReactionUz: p.reaction,
        expectedValue: fmtNum(ev, unit),
        expectedNumeric: ev,
        worstCase: fmtFracShort(d1, unit),
        bestCase: fmtFracShort(p.offer, unit),
        score: Math.round(score * 10) / 10,
        rank: 0,
        badgesUz: [p.badge],
        explanationUz: `Agar rad etilsa, zaxira variantingiz (BATNA): ${fmtFracShort(d1, unit)}. Rozi boʻlish ehtimoli: ${Math.round(p.acceptProb * 100)}%.`,
      };
    });
    cards.sort((a, b) => b.score - a.score);
    cards.forEach((c, idx) => (c.rank = idx + 1));

    // Build sensitivity chart sweeping opponent flexibility / acceptance probability
    const xs = Array.from({ length: 51 }, (_, i) => i * 2);
    const series = postures.map((p) => ({
      name: p.badge,
      yValues: xs.map((probPct) => {
        const pr = probPct / 100;
        return Number((pr * p.offer.valueOf() + (1 - pr) * d1.valueOf()).toFixed(2));
      }),
    }));

    return {
      classification,
      recommendedOption: cards[0].name,
      verdictHeadlineUz: `Optimal kelishuv nuqtasi: ${fmtFracShort(clampedNash, unit)}`,
      verdictExplanationUz: `Kelishuv oraligʻi (ZOPA): ${fmtFracShort(effectiveFloor, unit)} — ${fmtFracShort(maxOther, unit)}. Sizning muzokara kuchingiz (${nd.myPowerPct}%) boʻyicha adolatli Nash taklifi: ${fmtFracShort(clampedNash, unit)}.`,
      verifiedExact: true,
      optionCards: cards,
      warningsUz: [
        {
          severity: 'info',
          title: 'Muzokara taktikasi eslatmasi',
          detail: `Suhbatni ${fmtFracShort(boldOffer, unit)} atrofidan boshlab, ${fmtFracShort(clampedNash, unit)} da toʻxtashga tayyor boʻling; ${fmtFracShort(effectiveFloor, unit)} dan pastga tushmang.`,
        },
      ],
      tippingPointUz: `Hech qachon ${fmtFracShort(effectiveFloor, unit)} dan past shartga koʻnmang — undan koʻra zaxira rejangiz (BATNA: ${fmtFracShort(d1, unit)}) yaxshiroq.`,
      sensitivityChart: {
        xLabel: 'Qarshi tomon rozi boʻlish ehtimoli (%)',
        yLabel: `Kutilayotgan natija (${unit})`,
        xValues: xs,
        series,
        currentX: Math.round(acceptNash * 100),
      },
      mathDetailsUz: [
        { label: 'Nash Bargaining yechimi (aniq)', value: `${toExactString(clampedNash)} ${unit}` },
        { label: 'ZOPA kengligi', value: `${toExactString(zopa)} ${unit}` },
        { label: 'Sizning BATNA (d1)', value: `${toExactString(d1)} ${unit}` },
        { label: 'Qarshi tomon chegarasi', value: `${toExactString(maxOther)} ${unit}` },
      ],
    };
  }

  // 4. SEQUENTIAL MOVES (Extensive Kuhn Tree -> Backward Induction SPE + Incredible Threat Check)
  if (classification.type === 'KETMA_KET_YURISH') {
    const sd = scenario.sequentialData;
    const p1 = sd.firstMover === 'ME' ? sd.myName : sd.otherName;
    const p2 = sd.firstMover === 'ME' ? sd.otherName : sd.myName;
    const players = [p1, p2];

    const nodes: NonNullable<UGIRv2['extensive']>['nodes'] = [];
    const infoSets: NonNullable<UGIRv2['extensive']>['info_sets'] = [];

    nodes.push({
      id: 'n0',
      type: 'DECISION',
      player_id: p1,
      info_set_id: 'I_root',
      edges: sd.firstOptions.map((act, i) => ({ action: act, to: `n_${i}` })),
    });
    infoSets.push({ id: 'I_root', player_id: p1, node_ids: ['n0'], actions: sd.firstOptions });

    sd.firstOptions.forEach((fAct, i) => {
      const nid = `n_${i}`;
      nodes.push({
        id: nid,
        type: 'DECISION',
        player_id: p2,
        info_set_id: `I_r_${i}`,
        edges: sd.replyOptions.map((rAct, j) => ({ action: rAct, to: `t_${i}_${j}` })),
      });
      infoSets.push({ id: `I_r_${i}`, player_id: p2, node_ids: [nid], actions: sd.replyOptions });

      sd.replyOptions.forEach((_, j) => {
        const cell = sd.outcomes[i]?.[j] || { my: '0', other: '0' };
        const myVal = toExactString(safeFrac(cell.my));
        const otherVal = toExactString(safeFrac(cell.other));
        nodes.push({
          id: `t_${i}_${j}`,
          type: 'TERMINAL',
          payoffs: {
            [sd.myName]: myVal,
            [sd.otherName]: otherVal,
          },
        });
      });
    });

    const ugir: UGIRv2 = {
      ugir_version: '2.0',
      title: scenario.title,
      paradigm: 'EXTENSIVE',
      players,
      extensive: { root_id: 'n0', nodes, info_sets: infoSets },
    };

    const spe = solveExtensiveSPE(ugir);
    const warnings: LifeWarning[] = [];
    for (const thr of spe.incredibleThreats) {
      const lbl = Object.values(thr.strategyLabels || {}).join(' → ');
      warnings.push({
        severity: 'critical',
        title: `Bo‘sh po‘pisa aniqlandi! (${lbl})`,
        detail: `Agar vaziyat haqiqatan oʻsha nuqtaga yetsa, qarshi tomon oʻz zarariga yurmaydi — u oʻziga foydaliroq javobni tanlaydi. (${thr.threat_reason || ''})`,
      });
    }

    const failingSubgames = new Set(
      spe.incredibleThreats.map((thr) => thr.failing_subgame).filter((s): s is string => Boolean(s)),
    );

    const branches: SequentialAnalysis['branches'] = sd.firstOptions.map((fAct, i) => {
      let bestReplyIdx = 0;
      let bestReplyVal = -Infinity;
      sd.replyOptions.forEach((_, j) => {
        const cell = sd.outcomes[i]?.[j] || { my: '0', other: '0' };
        const followerVal = safeFrac(sd.firstMover === 'ME' ? cell.other : cell.my).valueOf();
        if (followerVal > bestReplyVal) {
          bestReplyVal = followerVal;
          bestReplyIdx = j;
        }
      });
      const isSpe = spe.speProfiles.some((p) => p.strategyLabels?.[p1] === fAct);
      const hasSubgameThreat = failingSubgames.has(`n_${i}`);

      const replies: SequentialBranchReply[] = sd.replyOptions.map((rAct, j) => {
        const cell = sd.outcomes[i]?.[j] || { my: '0', other: '0' };
        const myP = Number(safeFrac(cell.my).valueOf().toFixed(2));
        const otherP = Number(safeFrac(cell.other).valueOf().toFixed(2));
        const followerP = sd.firstMover === 'ME' ? otherP : myP;
        const isBest = followerP >= bestReplyVal - 1e-9;
        return {
          action: rAct,
          myPayoff: myP,
          otherPayoff: otherP,
          followerPayoff: followerP,
          isBestReply: isBest,
          isOnSpePath: isSpe && isBest && j === bestReplyIdx,
          isIncredibleThreat: hasSubgameThreat && !isBest,
        };
      });

      const chosenCell = sd.outcomes[i]?.[bestReplyIdx] || { my: '0', other: '0' };
      const myRes = Number(safeFrac(chosenCell.my).valueOf().toFixed(2));
      const otherRes = Number(safeFrac(chosenCell.other).valueOf().toFixed(2));

      return {
        firstAction: fAct,
        isSpeBranch: isSpe,
        bestReplyIndex: bestReplyIdx,
        firstPlayerResult: sd.firstMover === 'ME' ? myRes : otherRes,
        secondPlayerResult: sd.firstMover === 'ME' ? otherRes : myRes,
        replies,
      };
    });

    const cards: LifeOptionCard[] = sd.firstOptions.map((fAct, i) => {
      const br = branches[i];
      const bestReplyIdx = br.bestReplyIndex;
      const outCell = sd.outcomes[i]?.[bestReplyIdx] || { my: '0', other: '0' };
      const myVal = safeFrac(outCell.my).valueOf();
      const otherVal = safeFrac(outCell.other).valueOf();
      const allMy = sd.replyOptions.map((_, j) => safeFrac(sd.outcomes[i]?.[j]?.my ?? '0').valueOf());
      const isSpe = br.isSpeBranch;

      return {
        name: sd.firstMover === 'ME' ? fAct : `Agar "${sd.otherName}" → ${fAct}`,
        predictedReactionUz: `${p2} ning eng mantiqiy javobi: "${sd.replyOptions[bestReplyIdx]}" (ularning natijasi: ${fmtNum(sd.firstMover === 'ME' ? otherVal : myVal, unit)})`,
        expectedValue: fmtNum(myVal, unit),
        expectedNumeric: myVal,
        worstCase: fmtNum(Math.min(...allMy), unit),
        bestCase: fmtNum(Math.max(...allMy), unit),
        score: Math.round(myVal * 10) / 10,
        rank: 0,
        badgesUz: isSpe ? ['Eng oqilona yurish (SPE)'] : ['Muqobil'],
        explanationUz: isSpe
          ? `Keyingi qadamni oldindan hisoblaganda eng barqaror va yutuqli yoʻl.`
          : `Qarshi tomonning mantiqiy javobidan keyin natija pastroq chiqadi.`,
      };
    });

    const speBest = cards.find((c) => c.badgesUz.includes('Eng oqilona yurish (SPE)')) || cards[0];
    cards.sort((a, b) => (a === speBest ? -1 : b === speBest ? 1 : b.expectedNumeric - a.expectedNumeric));
    cards.forEach((c, idx) => (c.rank = idx + 1));

    return {
      classification,
      recommendedOption: speBest.name,
      verdictHeadlineUz: `Tavsiya: "${speBest.name}"`,
      verdictExplanationUz: `Oxiridan boshiga qarab hisoblanganda (Backward Induction), raqib oʻz foydasiga mantiqiy javob qaytargan sharoitda eng yaxshi natija shu yoʻlda (${speBest.expectedValue}).`,
      verifiedExact: true,
      optionCards: cards,
      warningsUz: warnings,
      sequentialAnalysis: {
        firstMover: sd.firstMover,
        firstPlayerName: p1,
        secondPlayerName: p2,
        unit,
        incredibleThreatCount: spe.incredibleThreats.length,
        branches,
      },
      mathDetailsUz: [
        { label: 'Yagona / optimal SPE', value: spe.speProfiles.map((p) => `{${Object.values(p.strategyLabels || {}).join(', ')}}`).join(' ; ') },
        { label: 'Jami oddiy Nash muvozanatlari', value: String(spe.normalFormPureNE.length) },
        { label: 'Fosh qilingan boʻsh poʻpisalar', value: String(spe.incredibleThreats.length) },
      ],
    };
  }

  // 5. MATRIX SCENARIOS: Zero-Sum, Repeated Trust, or Simultaneous Strategic Choice
  const md = scenario.matrixData;
  const m = md.myOptions.length;
  const n = md.otherOptions.length;
  const strMatrix = md.cells.map((row) =>
    row.map((cell) => [toExactString(safeFrac(cell.my)), toExactString(safeFrac(cell.other))]),
  );
  const numMy = md.cells.map((row) => row.map((c) => safeFrac(c.my).valueOf()));
  const numOther = md.cells.map((row) => row.map((c) => safeFrac(c.other).valueOf()));

  const ugir: UGIRv2 = {
    ugir_version: '2.0',
    title: scenario.title,
    paradigm: 'NORMAL',
    players: [md.myName, md.otherName],
    normal: {
      actions: [md.myOptions, md.otherOptions],
      matrix: strMatrix,
      is_zero_sum: classification.type === 'QARAMA_QARSHI_RAQOBAT',
    },
  };

  const iesds = solveIESDS(ugir);
  const nes = m === 2 && n === 2 ? solve2x2MixedNE(ugir) : solvePureNE(ugir);
  const probs = normalizeProbs(md.opponentBeliefPct.slice(0, n));
  const warnings: LifeWarning[] = [];
  const mathDetails: Array<{ label: string; value: string }> = [];

  if (iesds.steps.length > 0) {
    warnings.push({
      severity: 'info',
      title: 'Kuchsiz variantlar avtomatik aniqlandi',
      detail: iesds.steps
        .map((s) => `${s.playerName}: "${s.eliminatedAction}" har doim "${s.dominatedBy}" dan yomonroq`)
        .join('; '),
    });
  }

  let zeroSumRes: Awaited<ReturnType<typeof solveZeroSumLP>> | null = null;
  if (classification.type === 'QARAMA_QARSHI_RAQOBAT') {
    zeroSumRes = await solveZeroSumLP(ugir);
    mathDetails.push({ label: 'Kafolatlangan qiymat (v*)', value: `${zeroSumRes.value} ${unit}` });
    mathDetails.push({
      label: 'Optimal ulushlar (X*)',
      value: md.myOptions.map((o, i) => `${o}: ${zeroSumRes!.rowStrategy[i]}`).join(', '),
    });
    mathDetails.push({ label: 'Egar nuqtasi tekshiruvi', value: zeroSumRes.status });
  }

  // Folk theorem check for repeated games (2x2 or general coop/punish)
  let folkThreshold: LifeAnalysisResult['folkThreshold'];
  if (classification.type === 'UZOQ_MUDDATLI_ISHONCH' && m >= 2 && n >= 2) {
    // Compare mutual cooperation (0,0) vs best unilateral deviation vs punishment (m-1, n-1)
    const piM = safeFrac(strMatrix[0][0][0]);
    const piN = safeFrac(strMatrix[m - 1][n - 1][0]);
    let piD = piM;
    for (let i = 0; i < m; i++) {
      const cand = safeFrac(strMatrix[i][0][0]);
      if (fracGt(cand, piD)) piD = cand;
    }
    let deltaStar = fracZero();
    if (fracGt(piD, piM) && fracGt(piD, piN)) {
      deltaStar = piD.sub(piM).div(piD.sub(piN));
    } else if (fracGt(piD, piM)) {
      deltaStar = fracOne();
    }
    const deltaPct = Math.round(deltaStar.valueOf() * 1000) / 10;
    const sustainable = md.continuityPct >= deltaPct;
    folkThreshold = {
      deltaStarPct: deltaPct,
      deltaStarExact: toExactString(deltaStar),
      currentPct: md.continuityPct,
      sustainable,
      explanationUz: sustainable
        ? `Aloqa davom etish ehtimoli (${md.continuityPct}%) chegara (${deltaPct}%) dan yuqori — oʻzaro hamkorlik ("${md.myOptions[0]}") BARQAROR va foydaliroq!`
        : `Aloqa davom etish ehtimoli (${md.continuityPct}%) chegara (${deltaPct}%) dan past — qisqa muddatda aldash/qattiq yurish jozibadorroq boʻlib qolmoqda.`,
    };
    mathDetails.push({ label: 'Hamkorlik chegara ehtimoli (δ*)', value: `${toExactString(deltaStar)} (${deltaPct}%)` });
    warnings.push({
      severity: sustainable ? 'info' : 'warning',
      title: sustainable ? 'Uzoq muddatli hamkorlik barqaror!' : 'Hamkorlik tuzogʻi xavfi',
      detail: folkThreshold.explanationUz,
    });
  }

  // Nash-Pareto efficiency gap detection
  const pureNEs = nes.filter((e) => e.type === 'PURE');
  const allCells: Array<{ r: number; c: number; u1: number; u2: number }> = [];
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) allCells.push({ r: i, c: j, u1: numMy[i][j], u2: numOther[i][j] });
  }
  const paretoOptimal = allCells.filter(
    (p) => !allCells.some((o) => o.u1 >= p.u1 && o.u2 >= p.u2 && (o.u1 > p.u1 || o.u2 > p.u2)),
  );
  if (
    pureNEs.length > 0 &&
    !pureNEs.some((ne) => paretoOptimal.some((p) => p.r === ne.rowIdx && p.c === ne.colIdx))
  ) {
    warnings.push({
      severity: 'warning',
      title: 'Qisqa muddatli tuzoq (Nash–Pareto farqi)',
      detail: `Har kim faqat bugungi oʻz foydasini oʻylasa, ikkala tomon uchun ham yomonroq natijaga tushiladi. Oʻzaro kelishuv yoki uzoq muddatli ishonch orqali "${md.myOptions[paretoOptimal[0].r]}" + "${md.otherOptions[paretoOptimal[0].c]}" natijasi ancha foydaliroq.`,
    });
  }

  // Build option cards using Bayesian expected payoff + worst-case security + Pareto bonus
  const evs = numMy.map((row) => row.reduce((acc, v, j) => acc + v * probs[j], 0));
  const mins = numMy.map((row) => Math.min(...row));
  const maxs = numMy.map((row) => Math.max(...row));
  const normEv = normalizeScore(evs);
  const normMin = normalizeScore(mins);
  const normMax = normalizeScore(maxs);

  const cards: LifeOptionCard[] = md.myOptions.map((opt, i) => {
    // Opponent best response if they see us play i
    let brIdx = 0;
    for (let j = 1; j < n; j++) {
      if (numOther[i][j] > numOther[i][brIdx]) brIdx = j;
    }
    const badges: string[] = [];
    if (iesds.eliminatedRows.includes(i)) badges.push('Kuchsiz variant');
    if (pureNEs.some((ne) => ne.rowIdx === i)) badges.push('Barqaror (Nash)');
    if (paretoOptimal.some((p) => p.r === i)) badges.push('Samarali (Pareto)');
    if (zeroSumRes && parseRational(zeroSumRes.rowStrategy[i]).valueOf() > 0) {
      badges.push(`Optimal ulush: ${Math.round(parseRational(zeroSumRes.rowStrategy[i]).valueOf() * 100)}%`);
    }

    let score = (0.5 * normEv[i] + (1 - alpha) * 0.4 * normMin[i] + alpha * 0.4 * normMax[i]) / (0.5 + 0.4);
    if (folkThreshold?.sustainable && i === 0) score += 12;
    if (zeroSumRes) {
      const zsProb = parseRational(zeroSumRes.rowStrategy[i]).valueOf();
      score = Math.max(score, zsProb * 100);
    }

    return {
      name: opt,
      predictedReactionUz: `Qarshi tomon "${md.otherOptions[brIdx]}" javobini tanlashi eng ehtimolli (ularga foyda: ${fmtNum(numOther[i][brIdx], unit)})`,
      expectedValue: fmtNum(evs[i], unit),
      expectedNumeric: evs[i],
      worstCase: fmtNum(mins[i], unit),
      bestCase: fmtNum(maxs[i], unit),
      score: Math.round(score * 10) / 10,
      rank: 0,
      badgesUz: badges,
      explanationUz: `Kutilayotgan natija ${fmtNum(evs[i], unit)} (ehtimollar: ${md.otherOptions.map((on, j) => `${on} ${Math.round(probs[j] * 100)}%`).join(', ')}).`,
    };
  });

  cards.sort((a, b) => b.score - a.score);
  cards.forEach((c, idx) => (c.rank = idx + 1));

  const sens = buildSensitivitySeries(md.myOptions, numMy, md.otherOptions, probs[0] * 100, unit);
  const mixedNe = nes.find((e) => e.type === 'MIXED');
  if (mixedNe) {
    mathDetails.push({
      label: 'Aralash Nash muvozanati',
      value: `${md.myName}=(${mixedNe.players[md.myName].join(', ')}), ${md.otherName}=(${mixedNe.players[md.otherName].join(', ')})`,
    });
  }
  mathDetails.push({ label: 'Topilgan Nash muvozanatlari', value: `${nes.length} ta` });

  const best = cards[0];
  let headline = `Tavsiya: "${best.name}"`;
  let explanation = `Hozirgi ehtimollar va risk uslubingiz (${riskStyle}%) boʻyicha "${best.name}" eng yaxshi natija bermoqda (kutilayotgan: ${best.expectedValue}, eng yomon holat: ${best.worstCase}).`;

  if (zeroSumRes) {
    const pureZsIdx = zeroSumRes.rowStrategy.findIndex((s) => s === '1');
    if (pureZsIdx >= 0) {
      headline = `Tavsiya: "${md.myOptions[pureZsIdx]}" (kafolatlangan: ${zeroSumRes.value} ${unit})`;
    } else {
      headline = `Aralash strategiya tavsiyasi (kafolatlangan: ${zeroSumRes.value} ${unit})`;
      explanation = `Raqib harakatingizni oldindan bilmasligi uchun variantlarni quyidagi ulushlarda almashtirib qoʻllash matematik jihatdan optimal: ${md.myOptions.map((o, i) => `${o} (${Math.round(parseRational(zeroSumRes!.rowStrategy[i]).valueOf() * 100)}%)`).join(', ')}.`;
    }
  } else if (folkThreshold?.sustainable) {
    headline = `Tavsiya: "${md.myOptions[0]}" (Uzoq muddatli hamkorlik)`;
    explanation = folkThreshold.explanationUz;
  }

  return {
    classification,
    recommendedOption: best.name,
    verdictHeadlineUz: headline,
    verdictExplanationUz: explanation,
    verifiedExact: zeroSumRes ? zeroSumRes.status === 'VERIFIED_EXACT' : true,
    optionCards: cards,
    warningsUz: warnings,
    tippingPointUz: sens?.tippingPointUz,
    folkThreshold,
    sensitivityChart: sens?.chart,
    mathDetailsUz: mathDetails,
  };
}
