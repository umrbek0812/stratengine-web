import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { analyzeLifeScenario, classifySituation } from '../lifeDecisionEngine';
import { LIFE_TEMPLATES } from '../lifeTemplates';
import { deleteLifeScenario, getLifeScenario, listLifeScenarios, saveLifeScenario } from '../lifeStorage';
import { generateLifeReportDocxBytes, generateLifeReportPdfBytes } from '../reportExport';

describe('Hayotiy Qaror Yordamchisi — Classifier & Exact Math Engine', () => {
  it('classifies all 7 situation archetypes accurately from 5 plain questions', () => {
    expect(classifySituation({ who: 'UNCERTAIN_WORLD', timing: 'SIMULTANEOUS', horizon: 'ONE_SHOT', interest: 'MIXED_MOTIVE', info: 'UNCERTAIN' }).type).toBe('NOANIQ_TANLOV');
    expect(classifySituation({ who: 'MULTI_PARTNERS', timing: 'SIMULTANEOUS', horizon: 'REPEATED', interest: 'FAIR_SPLIT', info: 'KNOWN' }).type).toBe('SHERIKLIK_TAQSIMOTI');
    expect(classifySituation({ who: 'ONE_OPPONENT', timing: 'SIMULTANEOUS', horizon: 'ONE_SHOT', interest: 'FAIR_SPLIT', info: 'UNCERTAIN' }).type).toBe('MUZOKARA_KELISHUV');
    expect(classifySituation({ who: 'ONE_OPPONENT', timing: 'SEQUENTIAL', horizon: 'ONE_SHOT', interest: 'MIXED_MOTIVE', info: 'KNOWN' }).type).toBe('KETMA_KET_YURISH');
    expect(classifySituation({ who: 'ONE_OPPONENT', timing: 'SIMULTANEOUS', horizon: 'ONE_SHOT', interest: 'ZERO_SUM', info: 'KNOWN' }).type).toBe('QARAMA_QARSHI_RAQOBAT');
    expect(classifySituation({ who: 'ONE_OPPONENT', timing: 'SIMULTANEOUS', horizon: 'REPEATED', interest: 'MIXED_MOTIVE', info: 'KNOWN' }).type).toBe('UZOQ_MUDDATLI_ISHONCH');
    expect(classifySituation({ who: 'ONE_OPPONENT', timing: 'SIMULTANEOUS', horizon: 'ONE_SHOT', interest: 'MIXED_MOTIVE', info: 'UNCERTAIN' }).type).toBe('YASHIRIN_NIYAT_VA_MUOZANAT');
  });

  it('1. Biznes narx raqobati computes exact Folk Theorem threshold & Nash-Pareto gap warning', async () => {
    const tpl = LIFE_TEMPLATES.find((t) => t.id === 'life-biznes-narx')!;
    const res = await analyzeLifeScenario(tpl, 50);
    expect(res.classification.type).toBe('UZOQ_MUDDATLI_ISHONCH');
    // (160 - 120) / (160 - 75) = 40/85 = 8/17 ≈ 47.1%
    expect(res.folkThreshold?.deltaStarExact).toBe('8/17');
    expect(res.folkThreshold?.sustainable).toBe(true);
    expect(res.warningsUz.some((w) => w.title.includes('Nash–Pareto'))).toBe(true);
    // In one-shot stage game, discount strictly dominates regardless of probability;
    // the real tipping point is the Folk continuity threshold (8/17 ≈ 47.1%).
    expect(res.sensitivityChart).toBeDefined();
    expect(res.tippingPointUz).toBeUndefined();
  });

  it('2. Karyera maosh muzokarasi computes exact weighted Nash Bargaining deal & ZOPA', async () => {
    const tpl = LIFE_TEMPLATES.find((t) => t.id === 'life-karyera-maosh')!;
    const res = await analyzeLifeScenario(tpl, 50);
    expect(res.classification.type).toBe('MUZOKARA_KELISHUV');
    // d1=1800, max=2800, power=55% => 1800 + 0.55*1000 = 2350
    expect(res.verdictHeadlineUz).toContain('2350');
    expect(res.verifiedExact).toBe(true);
    expect(res.optionCards.length).toBe(3);
  });

  it('3. Karyera yangi ish taklifi (sequential) isolates SPE and flags incredible threat', async () => {
    const tpl = LIFE_TEMPLATES.find((t) => t.id === 'life-karyera-taklif')!;
    const res = await analyzeLifeScenario(tpl, 50);
    expect(res.classification.type).toBe('KETMA_KET_YURISH');
    expect(res.recommendedOption).toContain('Oshirish');
    expect(res.verifiedExact).toBe(true);
    expect(res.optionCards.some((c) => c.badgesUz.some((b) => b.includes('SPE')))).toBe(true);
    expect(res.sequentialAnalysis).toBeDefined();
    expect(res.sequentialAnalysis?.branches.length).toBe(2);
    expect(res.sequentialAnalysis?.branches[0].isSpeBranch).toBe(true);
    expect(res.sequentialAnalysis?.branches[0].replies.some((r) => r.isOnSpePath)).toBe(true);
    expect(res.sequentialAnalysis?.branches[0].firstPlayerResult).toBe(9);
    expect(res.sequentialAnalysis?.branches[0].secondPlayerResult).toBe(7);
  });

  it('4. Sheriklik 3-sherik foydasi computes exact Shapley share (2/3, 1/6, 1/6) & Core breakaway warning', async () => {
    const tpl = LIFE_TEMPLATES.find((t) => t.id === 'life-sheriklik-foyda')!;
    const res = await analyzeLifeScenario(tpl, 50);
    expect(res.classification.type).toBe('SHERIKLIK_TAQSIMOTI');
    expect(res.mathDetailsUz.some((d) => d.value.includes('200/3') && d.value.includes('50/3'))).toBe(true);
    // In Glove Market, {Sarmoyador + Ijrochi 1} gets 66.7+16.7=83.3 < 100, so Core breakaway warning MUST fire!
    expect(res.warningsUz.some((w) => w.title.includes('Ajralib chiqish xavfi'))).toBe(true);
    expect(res.partnershipAnalysis).toBeDefined();
    expect(res.partnershipAnalysis?.totalValue).toBe(100);
    expect(res.partnershipAnalysis?.isCoreStable).toBe(false);
    expect(res.partnershipAnalysis?.partners.length).toBe(3);
    expect(res.partnershipAnalysis?.coalitions.length).toBe(6);
    const unstablePair = res.partnershipAnalysis?.coalitions.find(
      (c) => c.members.includes('Sarmoyador') && c.members.includes('Ijrochi 1'),
    );
    expect(unstablePair?.stable).toBe(false);
    expect(unstablePair?.margin).toBeCloseTo(-16.67, 1);
  });

  it('5. Moliya investitsiya computes Expected Value, Maximin, Savage Regret & shifts with risk slider', async () => {
    const tpl = LIFE_TEMPLATES.find((t) => t.id === 'life-moliya-invest')!;
    const cautious = await analyzeLifeScenario(tpl, 5);
    const bold = await analyzeLifeScenario(tpl, 95);
    expect(cautious.classification.type).toBe('NOANIQ_TANLOV');
    expect(cautious.verifiedExact).toBe(true);
    expect(cautious.optionCards.length).toBe(3);
    expect(cautious.mathDetailsUz.some((d) => d.label.includes('Wald Maximin'))).toBe(true);
    expect(cautious.mathDetailsUz.some((d) => d.label.includes('Savage Minimax Regret'))).toBe(true);
    // Cautious favors safer option (Valyuta / Oltin min=8 or Omonat min=6), bold favors Kichik biznes (max=48)
    expect(bold.recommendedOption).toBe('Kichik biznes');
  });

  it('6. Shaxsiy kelishuv computes exact tipping point & sensitivity chart', async () => {
    const tpl = LIFE_TEMPLATES.find((t) => t.id === 'life-shaxsiy-kelishuv')!;
    const res = await analyzeLifeScenario(tpl, 50);
    expect(res.classification.type).toBe('YASHIRIN_NIYAT_VA_MUOZANAT');
    expect(res.sensitivityChart).toBeDefined();
    expect(res.tippingPointUz).toBeDefined();
  });

  it('Zero-Sum Qarama-qarshi raqobat runs real highs WASM LP and verifies Saddle-Point', async () => {
    const tpl = {
      ...LIFE_TEMPLATES[0],
      id: 'zs-life-test',
      answers: { who: 'ONE_OPPONENT' as const, timing: 'SIMULTANEOUS' as const, horizon: 'ONE_SHOT' as const, interest: 'ZERO_SUM' as const, info: 'KNOWN' as const },
      matrixData: {
        myName: 'Men',
        otherName: 'Raqib',
        myOptions: ['R1', 'R2'],
        otherOptions: ['C1', 'C2', 'C3'],
        cells: [
          [{ my: '2', other: '-2' }, { my: '3', other: '-3' }, { my: '0', other: '0' }],
          [{ my: '1', other: '-1' }, { my: '2', other: '-2' }, { my: '4', other: '-4' }],
        ],
        opponentBeliefPct: [33, 33, 34],
        continuityPct: 0,
      },
    };
    const res = await analyzeLifeScenario(tpl, 50);
    expect(res.classification.type).toBe('QARAMA_QARSHI_RAQOBAT');
    expect(res.verifiedExact).toBe(true);
    expect(res.verdictHeadlineUz).toContain('8/5');
  });

  it('IndexedDB save/list/delete roundtrip and Uzbek DOCX/PDF export work offline', async () => {
    const tpl = LIFE_TEMPLATES[0];
    await saveLifeScenario({ ...tpl, id: 'saved-life-1', title: 'Test Hayotiy Qaror' });
    const loaded = await getLifeScenario('saved-life-1');
    expect(loaded?.title).toBe('Test Hayotiy Qaror');
    const all = await listLifeScenarios();
    expect(all.some((i) => i.id === 'saved-life-1')).toBe(true);
    await deleteLifeScenario('saved-life-1');
    expect(await getLifeScenario('saved-life-1')).toBeUndefined();

    const analysis = await analyzeLifeScenario(tpl, 50);
    const docx = await generateLifeReportDocxBytes(tpl.title, 'Biznes', analysis);
    expect(docx[0]).toBe(0x50);
    expect(docx[1]).toBe(0x4b);
    const pdf = generateLifeReportPdfBytes(tpl.title, 'Biznes', analysis);
    expect(new TextDecoder('latin1').decode(pdf.slice(0, 5))).toBe('%PDF-');
  });
});
