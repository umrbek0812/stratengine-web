import React, { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';

export function PlotlyChart({
  data,
  layout,
  height = 320,
}: {
  data: unknown[];
  layout?: Record<string, unknown>;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mergedLayout = {
      autosize: true,
      height,
      margin: { t: 36, r: 24, b: 44, l: 52 },
      paper_bgcolor: '#FFFFFF',
      plot_bgcolor: '#F8FAFC',
      font: { family: 'Inter, sans-serif', size: 11, color: '#0F172A' },
      ...layout,
    };
    void Plotly.react(el, data as Plotly.Data[], mergedLayout as Partial<Plotly.Layout>, {
      responsive: true,
      displayModeBar: false,
    });
    return () => {
      try {
        Plotly.purge(el);
      } catch {
        // ignore cleanup errors
      }
    };
  }, [data, layout, height]);

  return <div ref={ref} style={{ width: '100%', height }} />;
}
