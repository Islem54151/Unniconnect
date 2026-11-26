'use client';

import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import ChartCard, { CHART, TooltipBox } from './ChartCard';
import type { ProgressPoint } from '@/lib/grade-analytics';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });

/**
 * The student's own grades over time (dots) and the running general average (line).
 * Two series: always a legend, colours from the validated palette.
 */
export default function ProgressChart({ points, seuil }: { points: ProgressPoint[]; seuil: number }) {
  // Grades are numbered in chronological order: several grades can share a date.
  const data = points.map((p, i) => ({ ...p, label: `n°${i + 1}`, jour: fmtDate(p.date) }));
  return (
    <ChartCard
      title="Ma progression"
      subtitle="Vos notes publiées numérotées dans l’ordre chronologique (n°1 = la plus ancienne), et l’évolution de votre moyenne générale."
      empty="Aucune note publiée pour le moment."
      table={{
        headers: ['N°', 'Date', 'Matière', 'Évaluation', 'Note', 'Moyenne générale'],
        rows: points.map((p, i) => [`${i + 1}`, fmtDate(p.date), p.matiere, p.evaluation, `${p.valeur}/20`, p.moyenneCumulee === null ? '—' : `${p.moyenneCumulee}/20`]),
      }}
    >
      <div className="flex flex-wrap gap-4 text-[11px] text-slate-600 mb-1" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: CHART.series1 }} /> Note obtenue
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-4 h-0.5" style={{ background: CHART.series2 }} /> Moyenne générale
        </span>
      </div>
      <div
        style={{ height: 240 }}
        role="img"
        aria-label={`Ma progression : ${points.length} notes, moyenne générale actuelle ${points[points.length - 1]?.moyenneCumulee ?? '—'} sur 20`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 16, bottom: 4, left: -16 }}>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="label" tick={{ fill: CHART.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: CHART.grid }} />
            <YAxis domain={[0, 20]} ticks={[0, 5, 10, 15, 20]} tick={{ fill: CHART.axis, fontSize: 11 }} tickLine={false} axisLine={false} />
            <ReferenceLine y={seuil} stroke={CHART.reference} strokeDasharray="4 4" label={{ value: `Seuil ${seuil}`, position: 'insideTopRight', fill: CHART.axis, fontSize: 10 }} />
            <Tooltip
              cursor={{ stroke: CHART.reference, strokeWidth: 1 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!active || !p) return null;
                return (
                  <TooltipBox
                    title={`${p.label} — ${p.matiere} • ${p.evaluation} (${p.jour})`}
                    lines={[
                      { label: 'note obtenue', value: `${p.valeur}/20`, color: CHART.series1 },
                      ...(p.moyenneCumulee === null ? [] : [{ label: 'moyenne générale', value: `${p.moyenneCumulee}/20`, color: CHART.series2 }]),
                    ]}
                  />
                );
              }}
            />
            <Line type="linear" dataKey="moyenneCumulee" stroke={CHART.series2} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Scatter dataKey="valeur" fill={CHART.series1} stroke="#fff" strokeWidth={2} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
