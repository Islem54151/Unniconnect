import Link from 'next/link';
import { Gauge, Lightbulb } from 'lucide-react';
import RiskPill from './RiskPill';
import type { RiskLevel } from '@/lib/grade-risk';

interface Props {
  global: { niveau: RiskLevel } | null;
  matieres: { nom: string; niveau: RiskLevel }[];
  conseils: string[];
}

const INTRO: Record<RiskLevel, string> = {
  faible: 'Vos résultats sont sur la bonne voie. Continuez ainsi.',
  modere: 'Quelques signaux demandent votre attention. Voici par où commencer.',
  eleve: 'Plusieurs signaux montrent un risque d’échec. Agissez dès maintenant : votre enseignant a été prévenu et peut vous aider.',
};

/** The student's own failure-risk level with advice. Never shows a raw score. */
export default function StudentRiskCard({ global, matieres, conseils }: Props) {
  if (!global) return null;
  const aSurveiller = matieres.filter((m) => m.niveau !== 'faible');
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <h3 className="font-bold text-sm sm:text-base text-slate-800 flex items-center gap-2">
          <Gauge className="w-4 h-4 text-[#03c9d7]" />
          Mon niveau de risque
          <RiskPill niveau={global.niveau} />
        </h3>
        <Link href="/student/grades#simulateur" className="text-xs text-[#03c9d7] font-semibold hover:underline">
          Simuler mon examen →
        </Link>
      </div>

      <p className="text-xs text-slate-600">{INTRO[global.niveau]}</p>

      {aSurveiller.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {aSurveiller.map((m) => (
            <span key={m.nom} className="inline-flex items-center gap-2 text-xs text-slate-700">
              {m.nom} <RiskPill niveau={m.niveau} />
            </span>
          ))}
        </div>
      )}

      {conseils.length > 0 && (
        <ul className="space-y-2">
          {conseils.map((c) => (
            <li key={c} className="flex gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-xl p-3">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
              {c}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] text-slate-400">
        Niveau calculé à partir de vos notes publiées, de leur évolution et de votre assiduité.
      </p>
    </div>
  );
}
