import { ListOrdered, AlertTriangle, Target, ShieldCheck } from 'lucide-react';
import type { PlanItem } from '@/lib/grade-analytics';

const CATEGORIE = {
  prioritaire: { label: 'Prioritaire', cls: 'bg-rose-50 text-rose-700 border-rose-200', icon: Target },
  a_consolider: { label: 'À consolider', cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: ShieldCheck },
  rattrapage: { label: 'Rattrapage à prévoir', cls: 'bg-slate-100 text-slate-600 border-slate-200', icon: AlertTriangle },
} as const;

const fr = (n: number, d = 2) => n.toFixed(d).replace('.', ',');

/** Deterministic revision plan (lib/grade-analytics.ts): where an exam point weighs most, ordered by priority. */
export default function RevisionPlan({ items, seuil }: { items: PlanItem[]; seuil: number }) {
  if (items.length === 0) return null;
  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-3 print:hidden">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <ListOrdered className="w-5 h-5 text-[#03c9d7]" />
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">Plan de révision</h2>
          <p className="text-[11px] text-slate-500">
            Matières classées par priorité : note à viser à l’examen pour atteindre {seuil}/20, et ce que rapporte chaque
            point d’examen à votre moyenne générale (coefficient × poids de l’examen ÷ somme des coefficients).
          </p>
        </div>
      </div>
      <ol className="space-y-2">
        {items.map((it) => {
          const c = CATEGORIE[it.categorie];
          const Icon = c.icon;
          return (
            <li key={it.id} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 p-3 rounded-xl border border-slate-100 bg-slate-50/60 text-xs">
              <span className="w-7 h-7 shrink-0 rounded-full bg-white border border-slate-200 flex items-center justify-center font-black text-slate-700">
                {it.rang}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-bold text-slate-800">{it.nom}</span>
                <span className="block text-slate-600">
                  {it.categorie === 'rattrapage'
                    ? `Même 20/20 à l’examen ne suffit pas (il faudrait ${fr(it.noteRequise)}/20) : préparez le rattrapage.`
                    : `Visez au moins ${fr(it.noteRequise)}/20 à l’examen.`}{' '}
                  Chaque point d’examen ajoute <strong className="tabular-nums">+{fr(it.gainParPoint, 3)}</strong> à votre moyenne générale.
                </span>
              </span>
              <span className={`self-start sm:self-center inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold ${c.cls}`}>
                <Icon className="w-3 h-3" /> {c.label}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
