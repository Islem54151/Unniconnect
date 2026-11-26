'use client';

import { useState } from 'react';
import SimpleBarChart from '@/components/charts/SimpleBarChart';
import EvolutionChart from '@/components/charts/EvolutionChart';

export interface SubjectAnalytics {
  id: string;
  nom: string;
  code: string;
  nbNotes: number;
  moyenneClasse: number | null;
  tauxReussite: number | null;
  histogram: { label: string; value: number }[];
  groupes: { label: string; value: number | null; detail: string }[];
  evolution: { label: string; moyenne: number | null; nbNotes: number }[];
  annees: { label: string; value: number; detail: string }[];
}

const fmt1 = (v: number) => (Number.isInteger(v) ? `${v}` : v.toFixed(1).replace('.', ','));

export default function TeacherAnalytics({ subjects, seuil }: { subjects: SubjectAnalytics[]; seuil: number }) {
  const [id, setId] = useState(subjects[0]?.id ?? '');
  const s = subjects.find((x) => x.id === id);
  if (!s) return <p className="text-sm text-slate-500">Aucune matière ne vous est affectée.</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
        <label htmlFor="analytics-matiere" className="block sm:w-96">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Matière</span>
          <select
            id="analytics-matiere"
            value={id}
            onChange={(e) => setId(e.target.value)}
            className="w-full text-sm bg-white border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]"
          >
            {subjects.map((x) => (
              <option key={x.id} value={x.id}>
                {x.code} — {x.nom}
              </option>
            ))}
          </select>
        </label>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ['Notes publiées', `${s.nbNotes}`],
            ['Moyenne de classe', s.moyenneClasse === null ? '—' : `${s.moyenneClasse.toFixed(2)}/20`],
            ['Réussite', s.tauxReussite === null ? '—' : `${Math.round(s.tauxReussite)} %`],
          ].map(([k, v]) => (
            <div key={k} className="bg-white border border-slate-200 rounded-xl px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="text-sm font-black text-slate-800 tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SimpleBarChart
          title="Répartition des notes"
          subtitle="Nombre de notes publiées par tranche de 2 points (ABS et ABJ exclues)."
          data={s.histogram}
          valueLabel="Notes"
          empty="Aucune note publiée pour cette matière."
        />
        <EvolutionChart
          title="Évolution d’une évaluation à l’autre"
          subtitle="Moyenne de la classe à chaque évaluation, dans l’ordre du barème."
          data={s.evolution}
          seuil={seuil}
        />
        <SimpleBarChart
          title="Comparaison entre groupes"
          subtitle={s.groupes.length < 2 ? 'Cette matière n’est suivie que par un groupe : la comparaison apparaîtra avec un second groupe.' : 'Moyenne de chaque groupe (moyenne des moyennes des étudiants).'}
          data={s.groupes}
          valueLabel="Moyenne"
          format={(v) => v.toFixed(2).replace('.', ',')}
          yMax={20}
          reference={{ value: seuil, label: `Seuil ${seuil}` }}
          empty="Pas encore de moyenne de groupe."
        />
        <SimpleBarChart
          title="Taux de réussite par année universitaire"
          subtitle={s.annees.length < 2 ? 'Une seule année de données : la comparaison d’une année sur l’autre apparaîtra l’an prochain.' : 'Part des étudiants ayant la moyenne dans la matière.'}
          data={s.annees}
          valueLabel="Réussite (%)"
          format={(v) => `${fmt1(v)} %`}
          yMax={100}
          empty="Pas encore de données annuelles."
        />
      </div>
    </div>
  );
}
