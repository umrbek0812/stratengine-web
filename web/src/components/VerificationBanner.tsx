import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { TheoremAuditReport } from '../types/protocol';

export function VerificationBanner({
  audit,
  tier,
  computeMs,
}: {
  audit: TheoremAuditReport | null;
  tier?: string;
  computeMs?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!audit) return null;

  const isExact = audit.status === 'VERIFIED_EXACT';
  const isEps = audit.status === 'NUMERICAL_EPSILON';

  const palette = isExact
    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
    : isEps
      ? 'border-amber-300 bg-amber-50 text-amber-950'
      : 'border-red-300 bg-red-50 text-red-950';

  const Icon = isExact ? CheckCircle2 : isEps ? TriangleAlert : ShieldAlert;
  const iconColor = isExact ? 'text-emerald-600' : isEps ? 'text-amber-600' : 'text-red-600';

  return (
    <div id="verification-banner" className={`rounded-lg border p-3.5 ${palette}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left"
        >
          {expanded ? <ChevronDown className="h-4 w-4 opacity-70" /> : <ChevronRight className="h-4 w-4 opacity-70" />}
          <Icon className={`h-4 w-4 ${iconColor}`} />
          <span className="text-xs font-bold tracking-wide uppercase">
            Theorem Verifier: {audit.status}
          </span>
        </button>
        <div className="flex items-center gap-3 font-mono-math text-[11px] opacity-85">
          <span>max_dev = {audit.max_deviation}</span>
          {tier && <span>{tier}</span>}
          {computeMs !== undefined && <span>{computeMs.toFixed(1)} ms</span>}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 overflow-x-auto border-t border-black/10 pt-2.5">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="opacity-70">
                <th className="py-1 pr-3 font-semibold">Check</th>
                <th className="py-1 pr-3 font-semibold">Result</th>
                <th className="py-1 pr-3 font-semibold">Expected</th>
                <th className="py-1 font-semibold">Actual / Deviation</th>
              </tr>
            </thead>
            <tbody>
              {audit.checks.map((c, idx) => (
                <tr key={idx} className="border-t border-black/5">
                  <td className="py-1.5 pr-3 font-medium">{c.name}</td>
                  <td className="py-1.5 pr-3 font-mono-math font-semibold">
                    {c.passed ? 'PASS' : 'FAIL'}
                  </td>
                  <td className="py-1.5 pr-3 font-mono-math">{c.expected || '—'}</td>
                  <td className="py-1.5 font-mono-math">{c.actual || c.deviation || c.detail || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
