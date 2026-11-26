'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  ClipboardList,
  Save,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Bot,
  RotateCcw,
  Trash2,
  Send,
  Lock,
  FileClock,
  ShieldAlert,
} from 'lucide-react';
import { publishLotAction, saveGradesBulkAction } from '@/app/(modules)/grades/actions';
import type { BulkGradeResult } from '@/app/(modules)/grades/actions';
import { RATTRAPAGE_CODE, evaluationLabel, parseGradeInput } from '@/lib/grade-utils';
import type { EvaluationDef, ParsedGrade } from '@/lib/grade-utils';

type Statut = 'brouillon' | 'publiee' | 'verrouillee';
type SaveMode = 'brouillon' | 'publier';

export interface SheetAffectation {
  id: string;
  matiereId: string;
  matiereNom: string;
  matiereCode: string;
  groupeId: string;
  groupeNom: string;
  verrouillee: boolean;
  /** The subject's evaluation scheme (one tab per evaluation). */
  evaluations: EvaluationDef[];
}

export interface SheetStudent {
  id: string;
  nom: string;
  groupeId: string;
}

/** Existing grades keyed by `${etudiantId}:${matiereId}:${evaluationCode}`. */
export type ExistingGrades = Record<
  string,
  { valeur: number; absence: 'ABS' | 'ABJ' | null; commentaire: string; statut: Statut }
>;

/** Tabs of a subject: its evaluations, plus the resit while the resit session is open. */
function tabsOf(aff: SheetAffectation, sessionRattrapage: boolean) {
  const tabs = aff.evaluations.map((e) => ({ code: e.code, label: `${e.libelle} (${Math.round(e.poids * 100)} %)` }));
  if (sessionRattrapage && aff.evaluations.some((e) => e.type === 'examen')) {
    tabs.push({ code: RATTRAPAGE_CODE, label: 'Rattrapage' });
  }
  return tabs;
}

const STATUT_BADGE: Record<Statut, { label: string; cls: string }> = {
  brouillon: { label: 'Brouillon', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  publiee: { label: 'Publiée', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  verrouillee: { label: 'Verrouillée', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const cell = (raw: string): ParsedGrade => parseGradeInput(raw);
const numeric = (p: ParsedGrade) => (p.kind === 'value' ? p.valeur : null);
/** Below the pass mark: a grade under 10, or an unjustified absence (counted 0). */
const isLow = (p: ParsedGrade) => (p.kind === 'value' && p.valeur < 10) || (p.kind === 'absence' && p.absence === 'ABS');

interface Props {
  affectations: SheetAffectation[];
  students: SheetStudent[];
  existing: ExistingGrades;
  sessionRattrapage: boolean;
}

export default function GradeSheet({ affectations, students, existing, sessionRattrapage }: Props) {
  const [affId, setAffId] = useState(affectations[0]?.id ?? '');
  const [evaluation, setEvaluation] = useState(affectations[0]?.evaluations[0]?.code ?? 'DS');
  // Kept here so the save summary survives the remount triggered by the refreshed data.
  const [result, setResult] = useState<BulkGradeResult | null>(null);
  const aff = affectations.find((a) => a.id === affId);

  if (!aff) {
    return <p className="text-xs text-slate-400">Aucune matière ne vous est affectée.</p>;
  }

  const tabs = tabsOf(aff, sessionRattrapage);
  // The selected evaluation may not exist in another subject: fall back to its first one.
  const current = tabs.some((t) => t.code === evaluation) ? evaluation : tabs[0]?.code ?? 'DS';
  const rows = students.filter((s) => s.groupeId === aff.groupeId);
  // Remount the body (fresh inputs) whenever the selection or the saved data changes.
  const dataKey = rows
    .map((s) => {
      const e = existing[`${s.id}:${aff.matiereId}:${current}`];
      return e ? `${e.valeur}|${e.absence}|${e.commentaire}|${e.statut}` : '-';
    })
    .join(',');

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <ClipboardList className="w-5 h-5 text-[#03c9d7]" />
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">Feuille de saisie des notes</h2>
          <p className="text-[11px] text-slate-500">
            Enregistrez en brouillon (invisible pour les étudiants) puis publiez. Virgule acceptée (12,5), arrondi au
            quart de point. Tapez ABS (absence, comptée 0) ou ABJ (absence justifiée, non comptée). Entrée = ligne
            suivante. Videz une case pour supprimer la note.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block" htmlFor="sheet-affectation">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Matière & groupe</span>
          <select
            id="sheet-affectation"
            value={affId}
            onChange={(e) => {
              setAffId(e.target.value);
              setResult(null);
            }}
            className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]"
          >
            {affectations.map((a) => (
              <option key={a.id} value={a.id}>
                {a.matiereNom} — {a.groupeNom}
                {a.verrouillee ? ' (verrouillée)' : ''}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-1">Évaluation</span>
          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl">
            {tabs.map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() => {
                  setEvaluation(t.code);
                  setResult(null);
                }}
                className={`flex-1 min-w-[90px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  current === t.code ? 'bg-white text-[#03c9d7] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {aff.verrouillee && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Matière verrouillée après délibération : les notes ne peuvent plus être modifiées que par l’administration.
        </div>
      )}

      <SheetBody
        key={`${aff.id}:${current}:${dataKey}`}
        aff={aff}
        evaluation={current}
        rows={rows}
        existing={existing}
        result={result}
        setResult={setResult}
      />
    </section>
  );
}

function SheetBody({
  aff,
  evaluation,
  rows,
  existing,
  result,
  setResult,
}: {
  aff: SheetAffectation;
  evaluation: string;
  rows: SheetStudent[];
  existing: ExistingGrades;
  result: BulkGradeResult | null;
  setResult: (r: BulkGradeResult | null) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const existingFor = (id: string) => existing[`${id}:${aff.matiereId}:${evaluation}`];
  const initial = useMemo(
    () =>
      Object.fromEntries(
        rows.map((s) => {
          const e = existing[`${s.id}:${aff.matiereId}:${evaluation}`];
          return [s.id, { valeur: e ? e.absence ?? String(e.valeur) : '', commentaire: e?.commentaire ?? '' }];
        })
      ) as Record<string, { valeur: string; commentaire: string }>,
    [rows, existing, aff.matiereId, evaluation]
  );
  const [values, setValues] = useState(initial);
  const [confirming, setConfirming] = useState<SaveMode | null>(null);
  // Publication blocked by suspicious grades: which action to replay once they are confirmed.
  const [anomalyAction, setAnomalyAction] = useState<{ kind: 'save'; mode: SaveMode } | { kind: 'lot' } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  // Flags shown on a row only while the cell still holds the value that was analysed.
  const anomaliesFor = (id: string) => {
    const v = numeric(cell(values[id].valeur));
    return (result?.anomalies ?? []).filter((a) => a.etudiantId === id && a.valeur === v);
  };

  const isLocked = (id: string) => aff.verrouillee || existingFor(id)?.statut === 'verrouillee';

  // Existing grades whose cell has been emptied: they will be deleted on save.
  const deletions = rows.filter((s) => initial[s.id].valeur !== '' && values[s.id].valeur.trim() === '');
  const dirtyIds = rows
    .map((s) => s.id)
    .filter((id) => values[id].valeur !== initial[id].valeur || values[id].commentaire !== initial[id].commentaire);
  const invalidIds = rows.map((s) => s.id).filter((id) => cell(values[id].valeur).kind === 'invalid');
  const draftsInLot = rows.filter((s) => existingFor(s.id)?.statut === 'brouillon').length;
  const publishedEdited = dirtyIds.filter((id) => existingFor(id)?.statut === 'publiee').length;

  const cells = rows.map((s) => cell(values[s.id].valeur));
  const filled = cells.filter((p) => p.kind === 'value' || p.kind === 'absence').length;
  const grades = cells.map(numeric).filter((v): v is number => v !== null);
  const avg = grades.length ? grades.reduce((a, b) => a + b, 0) / grades.length : null;
  const below = cells.filter(isLow).length;
  const evalLabelTxt = evaluationLabel(evaluation, aff.evaluations);

  const update = (id: string, field: 'valeur' | 'commentaire', v: string) => {
    setResult(null);
    setConfirming(null);
    setAnomalyAction(null);
    setValues((prev) => ({ ...prev, [id]: { ...prev[id], [field]: v } }));
  };

  const requestSave = (mode: SaveMode) => {
    if (deletions.length > 0 && confirming !== mode) {
      setConfirming(mode);
      return;
    }
    save(mode);
  };

  const handleResult = (res: BulkGradeResult, action: { kind: 'save'; mode: SaveMode } | { kind: 'lot' }) => {
    setResult(res);
    if (res.needsConfirmation) {
      setAnomalyAction(action);
      setChecked(new Set());
      return;
    }
    setAnomalyAction(null);
    if (res.created + res.updated + res.deleted + res.published > 0) router.refresh();
  };

  const save = (mode: SaveMode, confirmedAnomalies: string[] = []) => {
    setConfirming(null);
    startTransition(async () => {
      const res = await saveGradesBulkAction({
        affectationId: aff.id,
        evaluation,
        mode,
        confirmedAnomalies,
        entries: dirtyIds.map((id) => ({ etudiant: id, ...values[id] })),
      });
      handleResult(res, { kind: 'save', mode });
    });
  };

  const publishLot = (confirmedAnomalies: string[] = []) => {
    startTransition(async () => {
      const res = await publishLotAction({ affectationId: aff.id, evaluation, confirmedAnomalies });
      handleResult(res, { kind: 'lot' });
    });
  };

  const confirmAnomaliesAndPublish = () => {
    if (!anomalyAction) return;
    const keys = [...checked];
    if (anomalyAction.kind === 'lot') publishLot(keys);
    else save(anomalyAction.mode, keys);
  };

  const blockingAnomalies = anomalyAction && result?.needsConfirmation ? result.anomalies : [];

  if (rows.length === 0) {
    return <p className="text-xs text-slate-400 py-4 text-center">Aucun étudiant dans ce groupe.</p>;
  }

  const canSave =
    !pending && confirming === null && anomalyAction === null && dirtyIds.length > 0 && invalidIds.length === 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600">
          {filled}/{rows.length} notes saisies
        </span>
        {avg !== null && (
          <span className="px-2 py-1 rounded-lg bg-teal-50 text-teal-800 font-semibold">
            Moyenne du lot : {avg.toFixed(2)}/20
          </span>
        )}
        {below > 0 && (
          <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold">{below} note(s) &lt; 10</span>
        )}
        {draftsInLot > 0 && (
          <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold">
            {draftsInLot} brouillon(s) non publié(s)
          </span>
        )}
        {dirtyIds.length > 0 && (
          <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold">
            {dirtyIds.length} modification(s) non enregistrée(s)
          </span>
        )}
      </div>

      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-left text-xs min-w-[600px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
              <th className="py-2 px-3">Étudiant</th>
              <th className="py-2 px-3 w-28">Note /20</th>
              <th className="py-2 px-3 w-28">Statut</th>
              <th className="py-2 px-3">Commentaire</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((s, i) => {
              const v = values[s.id];
              const parsed = cell(v.valeur);
              const invalid = parsed.kind === 'invalid';
              const dirty = dirtyIds.includes(s.id);
              const low = isLow(parsed);
              const locked = isLocked(s.id);
              const statut = existingFor(s.id)?.statut;
              const flags = anomaliesFor(s.id);
              return (
                <tr key={s.id} className={flags.length ? 'bg-orange-50' : dirty ? 'bg-amber-50/40' : ''}>
                  <td className="py-2 px-3 font-semibold text-slate-800">
                    <span className="inline-flex items-center gap-1.5">
                      {dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Modifiée" />}
                      {s.nom}
                    </span>
                    {flags.map((a) => (
                      <span key={a.key} className="mt-1 flex items-start gap-1 text-[10px] font-medium text-orange-800">
                        <ShieldAlert className="w-3 h-3 shrink-0 mt-px" />
                        {a.raison}
                      </span>
                    ))}
                  </td>
                  <td className="py-2 px-3">
                    <input
                      ref={(el) => {
                        inputs.current[i] = el;
                      }}
                      inputMode="decimal"
                      value={v.valeur}
                      placeholder="—"
                      disabled={locked}
                      aria-label={`Note de ${s.nom}`}
                      aria-invalid={invalid}
                      onChange={(e) => update(s.id, 'valeur', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          inputs.current[i + 1]?.focus();
                        }
                      }}
                      className={`w-20 text-sm font-bold text-center rounded-lg border px-2 py-1.5 focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${
                        invalid
                          ? 'border-rose-400 bg-rose-50 text-rose-700 focus:ring-rose-400'
                          : low
                          ? 'border-rose-200 bg-white text-rose-600 focus:ring-[#03c9d7]'
                          : 'border-slate-200 bg-white text-slate-800 focus:ring-[#03c9d7]'
                      }`}
                    />
                  </td>
                  <td className="py-2 px-3">
                    {statut ? (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${STATUT_BADGE[statut].cls}`}>
                        {statut === 'verrouillee' && <Lock className="w-3 h-3" />}
                        {STATUT_BADGE[statut].label}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-300">—</span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    <input
                      value={v.commentaire}
                      placeholder="Optionnel"
                      disabled={locked}
                      aria-label={`Commentaire pour ${s.nom}`}
                      onChange={(e) => update(s.id, 'commentaire', e.target.value)}
                      className="w-full text-xs rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#03c9d7] disabled:bg-slate-100 disabled:cursor-not-allowed"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {result && !result.needsConfirmation && <ResultBanner result={result} />}

      {blockingAnomalies.length > 0 && (
        <div
          role="alertdialog"
          aria-labelledby="confirm-anomalies-title"
          className="rounded-xl border border-orange-300 bg-orange-50 p-4 text-xs text-orange-950 space-y-3"
        >
          <div>
            <p id="confirm-anomalies-title" className="flex items-center gap-2 font-bold text-sm">
              <ShieldAlert className="w-4 h-4" /> {blockingAnomalies.length} note(s) suspecte(s) avant publication
            </p>
            <p className="mt-1 text-orange-900">
              Rien n’a été publié. Vérifiez chaque note : corrigez-la dans le tableau, ou cochez-la pour confirmer
              qu’elle est juste.
            </p>
          </div>
          <ul className="space-y-2">
            {blockingAnomalies.map((a) => (
              <li key={a.key}>
                <label htmlFor={`anomaly-${a.key}`} className="flex items-start gap-2 cursor-pointer">
                  <input
                    id={`anomaly-${a.key}`}
                    type="checkbox"
                    checked={checked.has(a.key)}
                    onChange={(e) =>
                      setChecked((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(a.key);
                        else next.delete(a.key);
                        return next;
                      })
                    }
                    className="mt-0.5 w-4 h-4 accent-orange-600"
                  />
                  <span>
                    <span className="font-semibold">{a.nom}</span> : {a.raison}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAnomalyAction(null);
                setResult(null);
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl font-semibold bg-white border border-orange-200 hover:bg-orange-100"
            >
              Revenir à la saisie
            </button>
            <button
              type="button"
              onClick={confirmAnomaliesAndPublish}
              disabled={pending || blockingAnomalies.some((a) => !checked.has(a.key))}
              className="min-h-[40px] px-4 py-2 rounded-xl font-semibold bg-orange-600 hover:bg-orange-700 text-white flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Confirmer et publier
            </button>
          </div>
        </div>
      )}

      {confirming && deletions.length > 0 && (
        <div
          role="alertdialog"
          aria-labelledby="confirm-delete-title"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-3"
        >
          <p id="confirm-delete-title" className="flex items-center gap-2 font-bold text-sm">
            <Trash2 className="w-4 h-4" /> Confirmer la suppression de {deletions.length} note(s)
          </p>
          <ul className="space-y-1">
            {deletions.map((s) => (
              <li key={s.id}>
                <span className="font-semibold">{s.nom}</span> : {initial[s.id].valeur}/20 (
                {evalLabelTxt}) sera supprimée
              </li>
            ))}
          </ul>
          {dirtyIds.length > deletions.length && (
            <p>
              Les {dirtyIds.length - deletions.length} autre(s) modification(s) seront{' '}
              {confirming === 'publier' ? 'publiées' : 'enregistrées en brouillon'} en même temps.
            </p>
          )}
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirming(null)}
              className="min-h-[40px] px-4 py-2 rounded-xl font-semibold bg-white border border-rose-200 hover:bg-rose-100"
            >
              Revenir à la saisie
            </button>
            <button
              type="button"
              onClick={() => save(confirming)}
              disabled={pending}
              className="min-h-[40px] px-4 py-2 rounded-xl font-semibold bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Confirmer et enregistrer
            </button>
          </div>
        </div>
      )}

      {publishedEdited > 0 && (
        <p className="text-[11px] text-amber-800">
          Enregistrer en brouillon masquera {publishedEdited} note(s) déjà publiée(s) aux étudiants jusqu’à leur
          nouvelle publication.
        </p>
      )}

      {!aff.verrouillee && (
        <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center justify-end gap-2">
          {dirtyIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setValues(initial);
                setResult(null);
                setConfirming(null);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" /> Annuler les modifications
            </button>
          )}
          {draftsInLot > 0 && dirtyIds.length === 0 && (
            <button
              type="button"
              onClick={() => publishLot()}
              disabled={pending || anomalyAction !== null}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Publier tout le lot ({draftsInLot} brouillon{draftsInLot > 1 ? 's' : ''})
            </button>
          )}
          <button
            type="button"
            onClick={() => requestSave('brouillon')}
            disabled={!canSave}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <FileClock className="w-4 h-4" />
            Enregistrer en brouillon{dirtyIds.length > 0 ? ` (${dirtyIds.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => requestSave('publier')}
            disabled={!canSave}
            className="min-h-[44px] px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 bg-[#03c9d7] hover:bg-[#00b5b8] text-white shadow-md shadow-cyan-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {invalidIds.length > 0
              ? 'Corrigez les notes invalides'
              : `Publier${dirtyIds.length > 0 ? ` (${dirtyIds.length})` : ''}`}
          </button>
        </div>
      )}
    </div>
  );
}

function ResultBanner({ result }: { result: BulkGradeResult }) {
  if (!result.success) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" /> {result.error}
      </div>
    );
  }
  const parts = [
    result.published > 0 ? `${result.published} note(s) publiée(s)` : '',
    result.drafts > 0 ? `${result.drafts} note(s) enregistrée(s) en brouillon` : '',
    result.deleted > 0 ? `${result.deleted} note(s) supprimée(s)` : '',
  ].filter(Boolean);
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1" role="status">
      <p className="flex items-center gap-2 font-semibold">
        <CheckCircle2 className="w-4 h-4" />
        {parts.join(' • ') || 'Aucune modification à enregistrer'}
      </p>
      {result.drafts > 0 && (
        <p className="text-emerald-800">Les brouillons restent invisibles pour les étudiants et ne déclenchent pas l’agent.</p>
      )}
      {result.notifications > 0 && (
        <p className="flex items-center gap-2 text-emerald-800">
          <Bot className="w-4 h-4" /> Agent notes : {result.notifications} notification(s) envoyée(s) aux étudiants et
          enseignants.
        </p>
      )}
      {result.anomalies.length > 0 && (
        <p className="flex items-center gap-2 text-orange-800">
          <ShieldAlert className="w-4 h-4" />
          {result.published > 0
            ? `${result.anomalies.length} note(s) suspecte(s) confirmée(s) avant publication.`
            : `${result.anomalies.length} note(s) suspecte(s) signalée(s) dans le tableau : à vérifier avant publication.`}
        </p>
      )}
      {result.invalid.length > 0 && (
        <p className="text-rose-700">
          Ignorées : {result.invalid.map((i) => `${i.etudiant} (${i.raison})`).join(', ')}
        </p>
      )}
    </div>
  );
}
