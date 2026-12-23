import React from 'react';
import { AlertCircle, Ban, Inbox, Loader2 } from 'lucide-react';
import type { ValidationErrorItem } from '../lib/ugir';

export function LoadingPanel({ title = 'Computing exact solution…', subtitle }: { title?: string; subtitle?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white px-6 py-12 text-center"
    >
      <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
      <p className="mt-3 text-sm font-medium text-slate-900">{title}</p>
      {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
    </div>
  );
}

export function EmptyPanel({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <Inbox className="h-7 w-7 text-slate-400" />
      <p className="mt-3 text-sm font-semibold text-slate-800">{title}</p>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorPanel({
  title = 'Validation Error (422)',
  message,
  fieldErrors,
}: {
  title?: string;
  message: string;
  fieldErrors?: ValidationErrorItem[];
}) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50/70 p-4 text-left">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-red-900">{title}</p>
          <p className="mt-1 text-xs text-red-800">{message}</p>
          {fieldErrors && fieldErrors.length > 0 && (
            <ul className="mt-2.5 space-y-1 border-t border-red-200 pt-2">
              {fieldErrors.map((fe, idx) => (
                <li key={idx} className="font-mono-math text-[11px] text-red-900">
                  <span className="font-semibold">{fe.field}</span> [{fe.code}]: {fe.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function DisabledNotice({ reason }: { reason: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-600">
      <Ban className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      <span>{reason}</span>
    </div>
  );
}
