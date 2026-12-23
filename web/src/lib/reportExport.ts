import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import type { UGIRv2 } from './ugir';
import type { DecisionSynthesisResult, TheoremAuditReport } from '../types/protocol';

export async function generateDecisionDocxBytes(
  ugir: UGIRv2,
  synthesis: DecisionSynthesisResult,
  audit: TheoremAuditReport | null,
): Promise<Uint8Array> {
  const matrixRows = [
    new TableRow({
      children: ['Rank', 'Strategy', 'Payoff', 'Risk', 'Fairness', 'Composite', 'Tags'].map(
        (h) =>
          new TableCell({
            width: { size: h === 'Strategy' ? 28 : 12, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, size: 18 })],
              }),
            ],
          }),
      ),
    }),
    ...synthesis.matrix.map(
      (r) =>
        new TableRow({
          children: [
            `#${r.rank}`,
            r.strategy,
            r.payoffScore.toFixed(1),
            r.riskScore.toFixed(1),
            r.fairnessScore.toFixed(1),
            r.compositeScore.toFixed(1),
            r.tags.join(', ') || '—',
          ].map(
            (val) =>
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: val, size: 18 })] })],
              }),
          ),
        }),
    ),
  ];

  const auditRows = (audit?.checks || []).map(
    (c) =>
      new TableRow({
        children: [c.name, c.passed ? 'PASS' : 'FAIL', c.expected || '—', c.actual || c.deviation || '—'].map(
          (val) =>
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: val, size: 18 })] })],
            }),
        ),
      }),
  );

  const highlightParas = Object.entries(synthesis.paradigmHighlights || {}).map(
    ([k, v]) =>
      new Paragraph({
        children: [
          new TextRun({ text: `${k}: `, bold: true, size: 20 }),
          new TextRun({ text: v, size: 20 }),
        ],
      }),
  );

  const alertParas = (synthesis.alerts || []).map(
    (a) =>
      new Paragraph({
        children: [
          new TextRun({ text: `[${a.severity.toUpperCase()}] ${a.title}: `, bold: true, size: 20 }),
          new TextRun({ text: a.detail, size: 20 }),
        ],
      }),
  );

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            children: [new TextRun({ text: `StratEngine v2.0 — Executive Decision Report`, bold: true })],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Model: ${ugir.title}`, bold: true, size: 24 }),
              new TextRun({ text: `   |   Paradigm: ${ugir.paradigm}   |   Players: ${ugir.players.join(', ')}`, size: 20 }),
            ],
          }),
          new Paragraph({
            text: `Generated: ${new Date().toISOString()}`,
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            text: '1. Recommendation Summary',
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Recommended Strategy: ${synthesis.recommendedStrategy}`, bold: true, size: 22 }),
            ],
          }),
          new Paragraph({ text: synthesis.summary }),
          new Paragraph({
            text: `Weights — Payoff: ${(synthesis.weights.payoff * 100).toFixed(0)}%, Risk Aversion: ${(synthesis.weights.risk * 100).toFixed(0)}%, Fairness/Cooperation: ${(synthesis.weights.fairness * 100).toFixed(0)}%`,
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            text: '2. Unified Decision Matrix',
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: matrixRows,
          }),
          new Paragraph({ text: '' }),
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            text: '3. Cross-Model Highlights & Alerts',
          }),
          ...highlightParas,
          ...alertParas,
          new Paragraph({ text: '' }),
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            text: '4. Theorem Verifier Audit',
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Status: ${audit?.status || 'NOT_AUDITED'}   |   max_deviation = ${audit?.max_deviation || '—'}   |   epsilon = ${audit?.epsilon_used || '0'}`,
                bold: true,
              }),
            ],
          }),
          ...(auditRows.length > 0
            ? [
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  rows: [
                    new TableRow({
                      children: ['Check', 'Result', 'Expected', 'Actual / Dev'].map(
                        (h) =>
                          new TableCell({
                            children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 18 })] })],
                          }),
                      ),
                    }),
                    ...auditRows,
                  ],
                }),
              ]
            : []),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error || new Error('Failed to read DOCX blob'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buf);
}

export async function downloadDecisionDocx(
  ugir: UGIRv2,
  synthesis: DecisionSynthesisResult,
  audit: TheoremAuditReport | null,
): Promise<void> {
  const bytes = await generateDecisionDocxBytes(ugir, synthesis, audit);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ugir.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-decision-report.docx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function generateDecisionPdfBytes(
  ugir: UGIRv2,
  synthesis: DecisionSynthesisResult,
  audit: TheoremAuditReport | null,
): Uint8Array {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 48;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('StratEngine v2.0 — Executive Decision Report', 40, y);
  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Model: ${ugir.title}  |  Paradigm: ${ugir.paradigm}  |  Players: ${ugir.players.join(', ')}`, 40, y);
  y += 16;
  doc.text(`Verifier Status: ${audit?.status || 'NOT_AUDITED'} (max_dev = ${audit?.max_deviation || '—'})`, 40, y);
  y += 24;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Recommendation: ${synthesis.recommendedStrategy}`, 40, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const summaryLines = doc.splitTextToSize(synthesis.summary, 515) as string[];
  doc.text(summaryLines, 40, y);
  y += summaryLines.length * 13 + 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Unified Decision Matrix', 40, y);
  y += 16;
  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.text('Rank | Strategy                        | Payoff | Risk  | Fair  | Total', 40, y);
  y += 12;
  doc.text('-----+---------------------------------+--------+-------+-------+------', 40, y);
  y += 12;
  for (const r of synthesis.matrix) {
    const strat = r.strategy.slice(0, 31).padEnd(31, ' ');
    doc.text(
      `#${String(r.rank).padEnd(3, ' ')} | ${strat} | ${r.payoffScore.toFixed(1).padStart(6, ' ')} | ${r.riskScore.toFixed(1).padStart(5, ' ')} | ${r.fairnessScore.toFixed(1).padStart(5, ' ')} | ${r.compositeScore.toFixed(1).padStart(5, ' ')}`,
      40,
      y,
    );
    y += 13;
  }

  y += 14;
  if (synthesis.alerts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Strategic Alerts', 40, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    for (const a of synthesis.alerts) {
      const lines = doc.splitTextToSize(`[${a.severity.toUpperCase()}] ${a.title}: ${a.detail}`, 515) as string[];
      doc.text(lines, 40, y);
      y += lines.length * 12 + 4;
    }
  }

  return new Uint8Array(doc.output('arraybuffer'));
}

export function downloadDecisionPdf(
  ugir: UGIRv2,
  synthesis: DecisionSynthesisResult,
  audit: TheoremAuditReport | null,
): void {
  const bytes = generateDecisionPdfBytes(ugir, synthesis, audit);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ugir.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-decision-report.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function generateLifeReportDocxBytes(
  scenarioTitle: string,
  domain: string,
  analysis: import('./lifeDecisionEngine').LifeAnalysisResult,
): Promise<Uint8Array> {
  const rows = [
    new TableRow({
      children: ['Oʻrin', 'Variant', 'Kutilayotgan', 'Eng yomon', 'Eng yaxshi', 'Ball'].map(
        (h) =>
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 18 })] })],
          }),
      ),
    }),
    ...analysis.optionCards.map(
      (c) =>
        new TableRow({
          children: [`#${c.rank}`, c.name, c.expectedValue, c.worstCase, c.bestCase, String(c.score)].map(
            (v) =>
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: v, size: 18 })] })],
              }),
          ),
        }),
    ),
  ];

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            children: [new TextRun({ text: 'Hayotiy Qaror Hisoboti', bold: true })],
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Vaziyat: ${scenarioTitle}`, bold: true, size: 22 }),
              new TextRun({ text: `   |   Soha: ${domain}   |   Tur: ${analysis.classification.titleUz}`, size: 18 }),
            ],
          }),
          new Paragraph({ text: '' }),
          new Paragraph({ heading: HeadingLevel.HEADING_1, text: '1. Bosh Tavsiya' }),
          new Paragraph({ children: [new TextRun({ text: analysis.verdictHeadlineUz, bold: true, size: 22 })] }),
          new Paragraph({ text: analysis.verdictExplanationUz }),
          ...(analysis.tippingPointUz ? [new Paragraph({ text: analysis.tippingPointUz })] : []),
          new Paragraph({ text: '' }),
          new Paragraph({ heading: HeadingLevel.HEADING_1, text: '2. Qaror Variantlari Taqqoslanishi' }),
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
          new Paragraph({ text: '' }),
          new Paragraph({ heading: HeadingLevel.HEADING_1, text: '3. Ogohlantirishlar va Xulosalar' }),
          ...analysis.warningsUz.map(
            (w) =>
              new Paragraph({
                children: [
                  new TextRun({ text: `${w.title}: `, bold: true, size: 20 }),
                  new TextRun({ text: w.detail, size: 20 }),
                ],
              }),
          ),
          new Paragraph({ text: '' }),
          new Paragraph({ heading: HeadingLevel.HEADING_1, text: '4. Matematik Tafsilotlar' }),
          ...analysis.mathDetailsUz.map(
            (d) =>
              new Paragraph({
                children: [
                  new TextRun({ text: `${d.label}: `, bold: true, size: 18 }),
                  new TextRun({ text: d.value, size: 18 }),
                ],
              }),
          ),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error || new Error('Failed to read DOCX blob'));
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buf);
}

export async function downloadLifeReportDocx(
  scenarioTitle: string,
  domain: string,
  analysis: import('./lifeDecisionEngine').LifeAnalysisResult,
): Promise<void> {
  const bytes = await generateLifeReportDocxBytes(scenarioTitle, domain, analysis);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${scenarioTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qaror-hisoboti.docx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function generateLifeReportPdfBytes(
  scenarioTitle: string,
  domain: string,
  analysis: import('./lifeDecisionEngine').LifeAnalysisResult,
): Uint8Array {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 48;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('StratEngine — Hayotiy Qaror Hisoboti', 40, y);
  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Vaziyat: ${scenarioTitle} | Soha: ${domain}`, 40, y);
  y += 16;
  doc.text(`Tasnif: ${analysis.classification.titleUz}`, 40, y);
  y += 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(analysis.verdictHeadlineUz, 40, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const explLines = doc.splitTextToSize(analysis.verdictExplanationUz, 515) as string[];
  doc.text(explLines, 40, y);
  y += explLines.length * 13 + 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Variantlar:', 40, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  for (const c of analysis.optionCards) {
    const line = `#${c.rank} ${c.name} | Kutilayotgan: ${c.expectedValue} | Min: ${c.worstCase} | Max: ${c.bestCase}`;
    const ls = doc.splitTextToSize(line, 515) as string[];
    doc.text(ls, 40, y);
    y += ls.length * 13 + 2;
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

export function downloadLifeReportPdf(
  scenarioTitle: string,
  domain: string,
  analysis: import('./lifeDecisionEngine').LifeAnalysisResult,
): void {
  const bytes = generateLifeReportPdfBytes(scenarioTitle, domain, analysis);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${scenarioTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qaror-hisoboti.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
