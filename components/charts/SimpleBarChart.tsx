'use client';

import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ChartCard, { CHART, TooltipBox } from './ChartCard';

interface Props {
  title: string;
  subtitle?: string;
  data: { label: string; value: number | null; detail?: string }[];
  valueLabel: string;
  /** Formats values for labels, tooltip and table. */
  format?: (v: number) => string;
  yMax?: number;
  /** Horizontal reference (e.g. the pass mark), drawn in neutral grey. */
  reference?: { value: number; label: string };
  empty?: string;
  height?: number;
}

/** Single-series column chart: one hue, values at the tip, 24px max columns with a 4px rounded end. */
export default function SimpleBarChart({ title, subtitle, data, valueLabel, format = (v) => `${v}`, yMax, reference, empty, height = 220 }: Props) {
  const rows = data.filter((d) => d.value !== null);
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      empty={empty}
      table={{ headers: ['', valueLabel], rows: rows.map((d) => [d.label, format(d.value as number)]) }}
    >
      <div style={{ height }} role="img" aria-label={`${title} : ${rows.map((d) => `${d.label} ${format(d.value as number)}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 22, right: 8, bottom: 4, left: -16 }}>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis dataKey="label" tick={{ fill: CHART.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: CHART.grid }} interval={0} />
            <YAxis tick={{ fill: CHART.axis, fontSize: 11 }} tickLine={false} axisLine={false} domain={[0, yMax ?? 'auto']} allowDecimals={false} />
            {reference && (
              <ReferenceLine
                y={reference.value}
                stroke={CHART.reference}
                strokeDasharray="4 4"
                label={{ value: reference.label, position: 'insideTopRight', fill: CHART.axis, fontSize: 10 }}
              />
            )}
            <Tooltip
              cursor={{ fill: '#f1f5f9' }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Props['data'][number] | undefined;
                if (!active || !p || p.value === null) return null;
                return <TooltipBox title={p.label} lines={[{ label: p.detail ?? valueLabel, value: format(p.value) }]} />;
              }}
            />
            <Bar dataKey="value" fill={CHART.series1} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              <LabelList
                dataKey="value"
                position="top"
                formatter={(v: unknown) => (typeof v === 'number' ? format(v) : '')}
                style={{ fill: CHART.text, fontSize: 11 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
