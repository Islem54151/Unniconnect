'use client';

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ChartCard, { CHART, TooltipBox } from './ChartCard';

interface Props {
  title: string;
  subtitle?: string;
  data: { label: string; moyenne: number | null; nbNotes: number }[];
  seuil: number;
}

/** Average per evaluation in the order of the scheme (DS → TP → Examen): one series, 2px line, 8px markers. */
export default function EvolutionChart({ title, subtitle, data, seuil }: Props) {
  const graded = data.filter((d) => d.moyenne !== null);
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      empty="Aucune évaluation notée pour cette matière."
      table={{ headers: ['Évaluation', 'Moyenne', 'Notes'], rows: graded.map((d) => [d.label, `${d.moyenne}/20`, d.nbNotes]) }}
    >
      <div style={{ height: 220 }} role="img" aria-label={`${title} : ${graded.map((d) => `${d.label} ${d.moyenne}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 16, right: 16, bottom: 4, left: -16 }}>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="label" tick={{ fill: CHART.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: CHART.grid }} />
            <YAxis domain={[0, 20]} ticks={[0, 5, 10, 15, 20]} tick={{ fill: CHART.axis, fontSize: 11 }} tickLine={false} axisLine={false} />
            <ReferenceLine
              y={seuil}
              stroke={CHART.reference}
              strokeDasharray="4 4"
              label={{ value: `Seuil ${seuil}`, position: 'insideTopRight', fill: CHART.axis, fontSize: 10 }}
            />
            <Tooltip
              cursor={{ stroke: CHART.reference, strokeWidth: 1 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Props['data'][number] | undefined;
                if (!active || !p || p.moyenne === null) return null;
                return <TooltipBox title={p.label} lines={[{ label: `moyenne de la classe (${p.nbNotes} note(s))`, value: `${p.moyenne}/20` }]} />;
              }}
            />
            <Line
              type="linear"
              dataKey="moyenne"
              stroke={CHART.series1}
              strokeWidth={2}
              dot={{ r: 4, fill: CHART.series1, stroke: '#fff', strokeWidth: 2 }}
              activeDot={{ r: 6, stroke: '#fff', strokeWidth: 2 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
