'use client';

import { useMemo, useState } from 'react';
import { Calculator, Target, TrendingUp, RotateCcw } from 'lucide-react';
import {
  RATTRAPAGE_CODE,
  computeSubjectAverage,
  mentionFor,
  projectedAverage,
  projectedRattrapageAverage,
  requiredExamGrade,
  requiredRattrapageGrade,
} from '@/lib/grade-utils';
import type { EvaluationDef, RattrapageRegle, SimpleNote } from '@/lib/grade-utils';

interface SubjectInput {
  _id: string;
  nom: string;
  code: string;
  coefficient: number;
  evaluations: EvaluationDef[];
  notes: SimpleNote[];
}

interface Props {
  matieres: SubjectInput[];
  rattrapage: { sessionOuverte: boolean; regle: RattrapageRegle };
  seuil: number;
}

const TARGETS = [10, 12, 14, 16];

/**
 * Exam simulator. Outside the resit session: grade needed at the exam for subjects whose exam is not
 * graded yet. During the resit session: grade needed at the resit for failed subjects.
 * All calculations come from lib/grade-utils.ts.
 */
export default function GradeSimulator({ matieres, rattrapage, seuil }: Props) {
  const resit = rattrapage.sessionOuverte;
  const calc = { rattrapage: rattrapage.regle };

  const simulable = matieres.filter((m) => {
    if (m.notes.length === 0) return false;
    if (!resit) return requiredExamGrade(m.notes, seuil, m.evaluations) !== null;
    const hasExamSlot = m.evaluations.some((e) => e.type === 'examen');
    const alreadyResat = m.notes.some((n) => (n.evaluation || n.type) === RATTRAPAGE_CODE);
    const avg = computeSubjectAverage(m.notes, m.evaluations, calc);
    return hasExamSlot && !alreadyResat && avg !== null && avg < seuil;
  });

  const needed = (m: SubjectInput, target: number) =>
    resit
      ? requiredRattrapageGrade(m.notes, target, m.evaluations, rattrapage.regle) ?? 0
      : requiredExamGrade(m.notes, target, m.evaluations) ?? 0;
  const project = (m: SubjectInput, grade: number) =>
    resit
      ? projectedRattrapageAverage(m.notes, grade, m.evaluations, rattrapage.regle)
      : projectedAverage(m.notes, grade, m.evaluations);

  const [grades, setGrades] = useState<Record<string, number>>(() =>
    Object.fromEntries(simulable.map((m) => [m._id, Math.min(20, Math.max(seuil, needed(m, seuil)))]))
  );

  const projection = useMemo(() => {
    let sum = 0;
    let coeff = 0;
    for (const m of matieres) {
      const avg = grades[m._id] !== undefined ? project(m, grades[m._id]) : computeSubjectAverage(m.notes, m.evaluations, calc);
      if (avg === null) continue;
      sum += avg * m.coefficient;
      coeff += m.coefficient;
    }
    return coeff > 0 ? sum / coeff : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matieres, grades]);

  if (simulable.length === 0) return null;
  const epreuve = resit ? 'rattrapage' : 'examen';

  return (
    <section id="simulateur" className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 print:hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          {resit ? <RotateCcw className="w-5 h-5 text-amber-600" /> : <Calculator className="w-5 h-5 text-[#03c9d7]" />}
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-800">
              {resit ? 'Simulateur de rattrapage' : 'Simulateur d’examen'}
            </h2>
            <p className="text-[11px] text-slate-500">
              {resit
                ? `Session de rattrapage ouverte : note minimale à viser au rattrapage (${
                    rattrapage.regle === 'remplace' ? 'elle remplace la note d’examen' : 'la meilleure des deux notes est retenue'
                  }).`
                : 'Note minimale requise à l’examen selon l’objectif, et projection de votre moyenne générale.'}
            </p>
          </div>
        </div>
        {projection !== null && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-teal-50 border border-teal-100">
            <TrendingUp className="w-4 h-4 text-[#03c9d7]" />
            <span className="text-xs text-slate-600">Moyenne projetée :</span>
            <span className={`text-sm font-black ${projection >= seuil ? 'text-[#03c9d7]' : 'text-rose-600'}`}>
              {projection.toFixed(2)}/20
            </span>
            <span className="text-[11px] font-semibold text-slate-500">({mentionFor(projection)})</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {simulable.map((m) => {
          const g = grades[m._id] ?? seuil;
          const projected = project(m, g);
          return (
            <div key={m._id} className="p-4 rounded-xl border border-slate-100 bg-slate-50/60 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-400">{m.code}</span>
                  <h3 className="text-sm font-bold text-slate-800 leading-snug">{m.nom}</h3>
                </div>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-bold shrink-0 ${
                    projected >= seuil ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {projected.toFixed(2)}/20
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {TARGETS.map((t) => {
                  const req = needed(m, t);
                  const impossible = req > 20;
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={impossible}
                      onClick={() => setGrades((prev) => ({ ...prev, [m._id]: Math.min(20, req) }))}
                      className={`rounded-lg border px-1.5 py-1.5 text-center transition-colors ${
                        impossible
                          ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'border-teal-100 bg-white hover:border-[#03c9d7]'
                      }`}
                      title={impossible ? 'Objectif inatteignable' : `Cliquer pour simuler ${req}/20`}
                    >
                      <span className="flex items-center justify-center gap-0.5 text-[10px] text-slate-500">
                        <Target className="w-3 h-3" /> {t}
                      </span>
                      <span className={`block text-xs font-bold ${impossible ? '' : 'text-slate-800'}`}>
                        {impossible ? '—' : `${req}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <label htmlFor={`sim-${m._id}`} className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Note de {epreuve} simulée</span>
                  <span className="font-bold text-slate-800">{g}/20</span>
                </label>
                <input
                  id={`sim-${m._id}`}
                  type="range"
                  min={0}
                  max={20}
                  step={0.25}
                  value={g}
                  onChange={(e) => setGrades((prev) => ({ ...prev, [m._id]: Number(e.target.value) }))}
                  className="w-full accent-[#03c9d7]"
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
