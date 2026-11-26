import { BarChart3, Users, TrendingDown, TrendingUp, AlertTriangle } from 'lucide-react';
import RiskPill from './RiskPill';
import type { RiskFactor, RiskLevel } from '@/lib/grade-risk';

export interface SubjectStats {
  id: string;
  nom: string;
  code: string;
  nbNotes: number;
  nbEtudiants: number;
  moyenneClasse: number | null;
  min: number | null;
  max: number | null;
  tauxReussite: number | null;
  sousMoyenne: { nom: string; moyenne: number }[];
  distribution: { label: string; count: number }[];
  /** Failure-risk score of each student with published grades, highest first. */
  risques: { etudiantId: string; nom: string; score: number; niveau: RiskLevel; facteurs: RiskFactor[] }[];
}

const BAR_COLORS = ['bg-rose-500', 'bg-amber-400', 'bg-cyan-400', 'bg-emerald-500'];

export default function ClassGradeStats({ stats }: { stats: SubjectStats[] }) {
  if (stats.length === 0) return null;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <BarChart3 className="w-5 h-5 text-[#03c9d7]" />
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">Statistiques de classe par matière</h2>
          <p className="text-[11px] text-slate-500">
            Moyennes pondérées par étudiant (DS 30% / TP 20% / Examen 50%) et répartition des notes saisies.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {stats.map((s) => {
          const maxCount = Math.max(1, ...s.distribution.map((d) => d.count));
          return (
            <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-400">{s.code}</span>
                  <h3 className="text-sm font-bold text-slate-800">{s.nom}</h3>
                </div>
                <span className="text-[11px] text-slate-500 flex items-center gap-1 shrink-0">
                  <Users className="w-3.5 h-3.5" /> {s.nbEtudiants} étudiant(s) • {s.nbNotes} note(s)
                </span>
              </div>

              {s.nbNotes === 0 ? (
                <p className="text-xs text-slate-400">Aucune note saisie pour cette matière.</p>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <Metric label="Moyenne" value={s.moyenneClasse !== null ? s.moyenneClasse.toFixed(2) : '-'} accent />
                    <Metric label="Min" value={s.min !== null ? `${s.min}` : '-'} icon={<TrendingDown className="w-3 h-3" />} />
                    <Metric label="Max" value={s.max !== null ? `${s.max}` : '-'} icon={<TrendingUp className="w-3 h-3" />} />
                    <Metric label="Réussite" value={s.tauxReussite !== null ? `${Math.round(s.tauxReussite)}%` : '-'} />
                  </div>

                  <div className="space-y-1.5">
                    {s.distribution.map((d, i) => (
                      <div key={d.label} className="flex items-center gap-2 text-[11px]">
                        <span className="w-14 text-slate-500 font-mono shrink-0">{d.label}</span>
                        <div className="flex-1 h-3 bg-white rounded-full border border-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${BAR_COLORS[i]}`}
                            style={{ width: `${(d.count / maxCount) * 100}%` }}
                          />
                        </div>
                        <span className="w-5 text-right font-bold text-slate-700">{d.count}</span>
                      </div>
                    ))}
                  </div>

                  {s.sousMoyenne.length > 0 && (
                    <div className="rounded-lg bg-rose-50 border border-rose-100 p-2.5 text-[11px] text-rose-800 flex gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        <strong>Sous la moyenne :</strong>{' '}
                        {s.sousMoyenne.map((e) => `${e.nom} (${e.moyenne.toFixed(2)})`).join(', ')}
                      </span>
                    </div>
                  )}
                </>
              )}

              {s.risques.length > 0 && (
                <div className="rounded-lg border border-slate-100 bg-white">
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className="text-slate-500 uppercase tracking-wide text-[10px] border-b border-slate-100">
                        <th className="text-left font-semibold py-1.5 px-2.5">Étudiant</th>
                        <th className="text-right font-semibold py-1.5 px-2.5">
                          Risque <span className="normal-case font-normal">(survol : détail)</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {s.risques.map((r) => (
                        <tr key={r.etudiantId}>
                          <td className="py-1.5 px-2.5 text-slate-700 font-medium">{r.nom}</td>
                          <td className="py-1.5 px-2.5 text-right">
                            <RiskPill niveau={r.niveau} score={r.score} facteurs={r.facteurs} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Metric({ label, value, accent, icon }: { label: string; value: string; accent?: boolean; icon?: React.ReactNode }) {
  return (
    <div className="bg-white rounded-lg border border-slate-100 py-2">
      <span className="text-[10px] text-slate-400 flex items-center justify-center gap-0.5">
        {icon}
        {label}
      </span>
      <span className={`block text-sm font-black ${accent ? 'text-[#03c9d7]' : 'text-slate-800'}`}>{value}</span>
    </div>
  );
}
