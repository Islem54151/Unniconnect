import type { RiskFactor, RiskLevel } from '@/lib/grade-risk';

export const RISK_LEVEL_STYLE: Record<RiskLevel, { label: string; pill: string; dot: string }> = {
  faible: { label: 'Faible', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  modere: { label: 'Modéré', pill: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  eleve: { label: 'Élevé', pill: 'bg-rose-50 text-rose-800 border-rose-200', dot: 'bg-rose-500' },
};

interface Props {
  niveau: RiskLevel;
  /** Shown to teachers only; students see their level, never a raw score. */
  score?: number;
  /** When given, the factor breakdown appears on hover and on keyboard focus. */
  facteurs?: RiskFactor[];
  label?: string;
}

export default function RiskPill({ niveau, score, facteurs, label }: Props) {
  const s = RISK_LEVEL_STYLE[niveau];
  const pill = (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${s.pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {label ?? s.label}
      {score !== undefined && <span className="font-mono tabular-nums opacity-80">{score}</span>}
    </span>
  );
  if (!facteurs || facteurs.length === 0) return pill;

  const sorted = [...facteurs].sort((a, b) => b.contribution - a.contribution);
  return (
    <span className="relative inline-block group">
      <span
        tabIndex={0}
        className="cursor-help rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#03c9d7]"
        aria-label={`Risque ${s.label}${score !== undefined ? `, score ${score} sur 100` : ''}. ${sorted
          .map((f) => `${f.libelle} : ${f.detail}`)
          .join('. ')}`}
      >
        {pill}
      </span>
      <span
        role="tooltip"
        className="pointer-events-none invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-opacity absolute z-30 right-0 top-full mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl text-left"
      >
        <span className="block text-[11px] font-bold text-slate-800 mb-2">Détail des facteurs</span>
        {sorted.map((f) => (
          <span key={f.cle} className="block mb-2 last:mb-0">
            <span className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-700">{f.libelle}</span>
              <span className="font-mono tabular-nums text-slate-500">+{f.contribution.toFixed(0)} pts</span>
            </span>
            <span className="block h-1.5 rounded-full bg-slate-100 overflow-hidden mt-1">
              <span className={`block h-full rounded-full ${s.dot}`} style={{ width: `${Math.round(f.valeur * 100)}%` }} />
            </span>
            <span className="block text-[10px] text-slate-500 mt-0.5">
              {f.detail} • poids {Math.round(f.poids * 100)} %
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
