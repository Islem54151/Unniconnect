'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Scale, Plus, Trash2, Save, Loader2, CheckCircle2, AlertTriangle, Lock } from 'lucide-react';
import { updateEvaluationsAction } from '@/app/(modules)/matieres/actions';
import type { EvaluationsResult } from '@/app/(modules)/matieres/actions';
import { DEFAULT_EVALUATIONS, assignEvaluationCodes, validateEvaluations } from '@/lib/grade-utils';
import type { EvaluationDef } from '@/lib/grade-utils';

export interface EditorMatiere {
  id: string;
  nom: string;
  code: string;
  verrouillee: boolean;
  evaluations: EvaluationDef[];
  /** Evaluation codes that already have grades (cannot be removed). */
  codesUtilises: string[];
}

type Row = { code?: string; type: EvaluationDef['type']; libelle: string; poids: string };

const toRows = (defs: EvaluationDef[]): Row[] => defs.map((d) => ({ code: d.code, type: d.type, libelle: d.libelle, poids: String(d.poids) }));

const inputCls =
  'w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]';

export default function EvaluationsEditor({ matieres }: { matieres: EditorMatiere[] }) {
  const [selected, setSelected] = useState(matieres[0]?.id ?? '');
  // Kept here so the save message survives the remount triggered by the refreshed data.
  const [result, setResult] = useState<EvaluationsResult | null>(null);
  const current = matieres.find((m) => m.id === selected);
  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <Scale className="w-5 h-5 text-[#03c9d7]" />
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">3. Évaluations et pondérations</h2>
          <p className="text-[11px] text-slate-500">
            Plusieurs DS, pas de TP, examen seul… La somme des poids doit valoir 1. Une évaluation qui a déjà des notes ne
            peut pas être supprimée.
          </p>
        </div>
      </div>
      <label htmlFor="eval-matiere" className="block sm:max-w-md">
        <span className="block text-xs font-semibold text-slate-700 mb-1">Matière</span>
        <select
          id="eval-matiere"
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setResult(null);
          }}
          className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]"
        >
          {matieres.map((m) => (
            <option key={m.id} value={m.id}>
              {m.code} — {m.nom}
            </option>
          ))}
        </select>
      </label>
      {current && (
        <EditorBody
          key={`${current.id}:${JSON.stringify(current.evaluations)}`}
          matiere={current}
          result={result}
          setResult={setResult}
        />
      )}
    </section>
  );
}

function EditorBody({
  matiere,
  result,
  setResult,
}: {
  matiere: EditorMatiere;
  result: EvaluationsResult | null;
  setResult: (r: EvaluationsResult | null) => void;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(toRows(matiere.evaluations));
  const [pending, startTransition] = useTransition();

  const parsed = rows.map((r) => ({ ...r, poids: Number(r.poids.replace(',', '.')) }));
  const errors = validateEvaluations(assignEvaluationCodes(parsed));
  const total = parsed.reduce((a, r) => a + (Number.isFinite(r.poids) ? r.poids : 0), 0);

  const update = (i: number, patch: Partial<Row>) => {
    setResult(null);
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const save = () =>
    startTransition(async () => {
      const res = await updateEvaluationsAction({ matiereId: matiere.id, rows: parsed });
      setResult(res);
      if (res.success) router.refresh();
    });

  if (matiere.verrouillee) {
    return (
      <p className="text-xs text-slate-600 flex items-center gap-2">
        <Lock className="w-4 h-4" /> Matière verrouillée après délibération : pondérations non modifiables.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[520px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
              <th className="py-2 px-2.5 w-32">Type</th>
              <th className="py-2 px-2.5">Libellé</th>
              <th className="py-2 px-2.5 w-24">Poids</th>
              <th className="py-2 px-2.5 w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => {
              const locked = Boolean(r.code && matiere.codesUtilises.includes(r.code));
              return (
                <tr key={i}>
                  <td className="py-1.5 px-2.5">
                    <select
                      aria-label={`Type de l’évaluation ${i + 1}`}
                      value={r.type}
                      disabled={locked}
                      onChange={(e) => update(i, { type: e.target.value as Row['type'] })}
                      className={`${inputCls} disabled:bg-slate-100`}
                    >
                      <option value="DS">DS</option>
                      <option value="TP">TP</option>
                      <option value="examen">Examen</option>
                    </select>
                  </td>
                  <td className="py-1.5 px-2.5">
                    <input
                      aria-label={`Libellé de l’évaluation ${i + 1}`}
                      value={r.libelle}
                      onChange={(e) => update(i, { libelle: e.target.value })}
                      className={inputCls}
                    />
                  </td>
                  <td className="py-1.5 px-2.5">
                    <input
                      aria-label={`Poids de l’évaluation ${i + 1}`}
                      inputMode="decimal"
                      value={r.poids}
                      onChange={(e) => update(i, { poids: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </td>
                  <td className="py-1.5 px-2.5 text-right">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                      title={locked ? 'Des notes existent pour cette évaluation' : 'Supprimer'}
                      aria-label={`Supprimer l’évaluation ${r.libelle}`}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRows((prev) => [...prev, { type: 'DS', libelle: `DS ${prev.filter((r) => r.type === 'DS').length + 1}`, poids: '0' }])}
            className="px-3 py-1.5 rounded-lg font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Ajouter une évaluation
          </button>
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setRows(toRows(DEFAULT_EVALUATIONS));
            }}
            className="px-3 py-1.5 rounded-lg font-semibold text-slate-600 hover:bg-slate-100"
          >
            Revenir à DS 30 % / TP 20 % / Examen 50 %
          </button>
        </div>
        <span className={`font-mono font-semibold ${Math.abs(total - 1) <= 0.001 ? 'text-emerald-700' : 'text-rose-700'}`}>
          Somme des poids : {Number(total.toFixed(3))}
        </span>
      </div>

      {errors.length > 0 && (
        <ul className="text-[11px] text-rose-700 list-disc pl-5">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {result && (
        <div
          role="status"
          className={`rounded-xl border p-3 text-xs ${result.success ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-800'}`}
        >
          <p className="flex items-center gap-2 font-semibold">
            {result.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {result.message}
          </p>
          {result.errors.length > 0 && (
            <ul className="list-disc pl-6 mt-1">
              {result.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={save}
          disabled={pending || errors.length > 0}
          className="min-h-[44px] px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 bg-[#03c9d7] hover:bg-[#00b5b8] text-white disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Enregistrer les pondérations
        </button>
      </div>
    </div>
  );
}
