import { Users } from 'lucide-react';
import ProgressChart from '@/components/charts/ProgressChart';
import { QUARTILE_LABELS } from '@/lib/grade-analytics';
import type { ProgressPoint, Quartile } from '@/lib/grade-analytics';

interface Props {
  points: ProgressPoint[];
  seuil: number;
  /** Anonymous positioning: only the quartile is sent, never other students' grades. */
  quartiles: { nom: string; quartile: Quartile | null }[];
  tailleMin: number;
}

const QUARTILE_STYLE: Record<Quartile, string> = {
  1: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  2: 'bg-teal-50 text-teal-800 border-teal-200',
  3: 'bg-amber-50 text-amber-800 border-amber-200',
  4: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function StudentProgress({ points, seuil, quartiles, tailleMin }: Props) {
  const hidden = quartiles.every((q) => q.quartile === null);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 print:hidden">
      <div className="lg:col-span-2">
        <ProgressChart points={points} seuil={seuil} />
      </div>
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <Users className="w-4 h-4 text-[#03c9d7]" /> Mon positionnement
        </h2>
        <p className="text-[11px] text-slate-500">
          Votre place dans votre groupe, par quart. Les notes des autres étudiants ne sont jamais affichées.
        </p>
        {hidden ? (
          <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3">
            Positionnement indisponible : il faut au moins {tailleMin} étudiants notés pour garantir l’anonymat.
          </p>
        ) : (
          <ul className="space-y-2">
            {quartiles.map((q) => (
              <li key={q.nom} className="text-xs">
                <span className="block font-semibold text-slate-800">{q.nom}</span>
                {q.quartile === null ? (
                  <span className="text-slate-400">Pas assez d’étudiants notés</span>
                ) : (
                  <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full border font-semibold ${QUARTILE_STYLE[q.quartile]}`}>
                    {QUARTILE_LABELS[q.quartile]}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
