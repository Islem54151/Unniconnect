'use client';

import { useId, useState } from 'react';
import { Table2, BarChart3 } from 'lucide-react';

/** Chart colours (validated palette: dataviz validator, light mode, white surface). */
export const CHART = {
  series1: '#257de0',
  series2: '#f47230',
  grid: '#e2e8f0',
  axis: '#64748b',
  text: '#334155',
  reference: '#94a3b8',
} as const;

interface Props {
  title: string;
  subtitle?: string;
  /** Data table shown instead of the chart (accessible alternative, and relief for low-contrast colours). */
  table: { headers: string[]; rows: (string | number)[][] };
  empty?: string;
  children: React.ReactNode;
}

export default function ChartCard({ title, subtitle, table, empty, children }: Props) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  return (
    <figure className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 m-0">
      <div className="flex items-start justify-between gap-2">
        <figcaption>
          <span className="block text-sm font-bold text-slate-800">{title}</span>
          {subtitle && <span className="block text-[11px] text-slate-500 mt-0.5">{subtitle}</span>}
        </figcaption>
        {table.rows.length > 0 && (
          <button
            type="button"
            aria-controls={id}
            aria-pressed={showTable}
            onClick={() => setShowTable((v) => !v)}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200"
          >
            {showTable ? <BarChart3 className="w-3.5 h-3.5" /> : <Table2 className="w-3.5 h-3.5" />}
            {showTable ? 'Voir le graphique' : 'Voir les données'}
          </button>
        )}
      </div>
      <div id={id}>
        {table.rows.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">{empty ?? 'Pas encore de données.'}</p>
        ) : showTable ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  {table.headers.map((h) => (
                    <th key={h} className="py-1.5 pr-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {table.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j} className="py-1.5 pr-3 text-slate-700">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </figure>
  );
}

/** Tooltip body shared by the charts: value first, label second. */
export function TooltipBox({ title, lines }: { title: string; lines: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-slate-800 mb-1">{title}</p>
      {lines.map((l) => (
        <p key={l.label} className="flex items-center gap-2 text-slate-600">
          {l.color && <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: l.color }} />}
          <strong className="text-slate-900 tabular-nums">{l.value}</strong>
          <span>{l.label}</span>
        </p>
      ))}
    </div>
  );
}
