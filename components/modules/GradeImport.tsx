'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FileUp, Download, Loader2, CheckCircle2, AlertTriangle, XCircle, Upload } from 'lucide-react';
import { importGradesAction, previewImportAction } from '@/app/(modules)/grades/actions';
import type { ImportPreview } from '@/app/(modules)/grades/actions';
import { importTemplate, parseCsv, tableToRows } from '@/lib/grade-import';
import type { ImportRow } from '@/lib/grade-import';
import { RATTRAPAGE_CODE } from '@/lib/grade-utils';
import type { SheetAffectation } from './GradeSheet';

interface Props {
  affectations: SheetAffectation[];
  sessionRattrapage: boolean;
  /** Student emails by group id, for the CSV template. */
  emailsByGroup: Record<string, string[]>;
}

const STATUT = {
  ok: { label: 'Valide', icon: CheckCircle2, cls: 'text-emerald-700 bg-emerald-50' },
  avertissement: { label: 'À vérifier', icon: AlertTriangle, cls: 'text-amber-800 bg-amber-50' },
  erreur: { label: 'Erreur', icon: XCircle, cls: 'text-rose-700 bg-rose-50' },
} as const;

const selectCls =
  'w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]';

/** Reads a .csv or .xlsx file into a table of cells, in the browser. */
async function readTable(file: File): Promise<unknown[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    return (await readSheet(file)) as unknown[][];
  }
  return parseCsv(await file.text());
}

export default function GradeImport({ affectations, sessionRattrapage, emailsByGroup }: Props) {
  const router = useRouter();
  const [affId, setAffId] = useState(affectations[0]?.id ?? '');
  const aff = affectations.find((a) => a.id === affId);
  const evaluations = [
    ...(aff?.evaluations.map((e) => ({ code: e.code, label: e.libelle })) ?? []),
    ...(sessionRattrapage && aff?.evaluations.some((e) => e.type === 'examen') ? [{ code: RATTRAPAGE_CODE, label: 'Rattrapage' }] : []),
  ];
  const [evaluation, setEvaluation] = useState(evaluations[0]?.code ?? '');
  const currentEval = evaluations.some((e) => e.code === evaluation) ? evaluation : evaluations[0]?.code ?? '';

  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reset = () => {
    setPreview(null);
    setDone(null);
  };

  const runPreview = (r: ImportRow[], ev = currentEval, id = affId) =>
    startTransition(async () => {
      setPreview(await previewImportAction({ affectationId: id, evaluation: ev, rows: r }));
    });

  const onFile = async (file: File | undefined) => {
    reset();
    setFileError(null);
    setRows([]);
    if (!file) return;
    setFileName(file.name);
    try {
      const parsed = tableToRows(await readTable(file));
      if (!parsed.ok) {
        setFileError(parsed.error);
        return;
      }
      setRows(parsed.rows);
      runPreview(parsed.rows);
    } catch {
      setFileError('Fichier illisible : utilisez un fichier .csv ou .xlsx.');
    }
  };

  const doImport = () =>
    startTransition(async () => {
      const res = await importGradesAction({ affectationId: affId, evaluation: currentEval, rows });
      setPreview(res);
      if (res.success) {
        setDone(`${res.imported} note(s) importée(s) en brouillon. Vérifiez-les dans la feuille de saisie avant de publier.`);
        router.refresh();
      }
    });

  const downloadTemplate = () => {
    if (!aff) return;
    const blob = new Blob([importTemplate(emailsByGroup[aff.groupeId] ?? [])], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `modele-notes-${aff.matiereCode}-${aff.groupeNom}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!aff) return null;
  const importable = preview ? preview.counts.ok + preview.counts.avertissement : 0;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <FileUp className="w-5 h-5 text-[#03c9d7]" />
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-800">Importer des notes (CSV ou Excel)</h2>
            <p className="text-[11px] text-slate-500">
              Colonnes : email, note (ou ABS / ABJ), commentaire. Les notes sont importées en brouillon, avec un aperçu
              ligne par ligne avant l’import.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-2 shrink-0"
        >
          <Download className="w-4 h-4" /> Modèle CSV du groupe
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label htmlFor="import-affectation" className="block">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Matière & groupe</span>
          <select
            id="import-affectation"
            value={affId}
            onChange={(e) => {
              setAffId(e.target.value);
              reset();
              if (rows.length) runPreview(rows, currentEval, e.target.value);
            }}
            className={selectCls}
          >
            {affectations.map((a) => (
              <option key={a.id} value={a.id}>
                {a.matiereNom} — {a.groupeNom}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="import-evaluation" className="block">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Évaluation</span>
          <select
            id="import-evaluation"
            value={currentEval}
            onChange={(e) => {
              setEvaluation(e.target.value);
              reset();
              if (rows.length) runPreview(rows, e.target.value);
            }}
            className={selectCls}
          >
            {evaluations.map((e) => (
              <option key={e.code} value={e.code}>
                {e.label}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="import-file" className="block">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Fichier</span>
          <input
            id="import-file"
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => onFile(e.target.files?.[0])}
            className="block w-full text-xs text-slate-600 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-teal-50 file:text-[#03c9d7] file:font-semibold hover:file:bg-teal-100"
          />
        </label>
      </div>

      {fileError && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center gap-2" role="alert">
          <XCircle className="w-4 h-4" /> {fileError}
        </p>
      )}
      {preview && !preview.success && preview.error && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3" role="alert">
          {preview.error}
        </p>
      )}
      {pending && !preview && (
        <p className="text-xs text-slate-500 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Analyse de {fileName}…
        </p>
      )}

      {preview?.success && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700">{fileName} • {preview.lines.length} ligne(s)</span>
            <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800">{preview.counts.ok} valide(s)</span>
            {preview.counts.avertissement > 0 && (
              <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800">{preview.counts.avertissement} à vérifier</span>
            )}
            {preview.counts.erreur > 0 && (
              <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700">{preview.counts.erreur} en erreur (ignorée(s))</span>
            )}
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-xl border border-slate-100">
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead className="sticky top-0 bg-slate-50">
                <tr className="border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                  <th className="py-2 px-3 w-14">Ligne</th>
                  <th className="py-2 px-3">Email</th>
                  <th className="py-2 px-3">Étudiant</th>
                  <th className="py-2 px-3 w-20">Note</th>
                  <th className="py-2 px-3">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.lines.map((l) => {
                  const s = STATUT[l.statut];
                  const Icon = s.icon;
                  return (
                    <tr key={l.ligne}>
                      <td className="py-1.5 px-3 font-mono text-slate-400">{l.ligne}</td>
                      <td className="py-1.5 px-3 text-slate-700">{l.email || '—'}</td>
                      <td className="py-1.5 px-3 font-semibold text-slate-800">{l.nom ?? '—'}</td>
                      <td className="py-1.5 px-3 font-bold text-slate-800">{l.note || '—'}</td>
                      <td className="py-1.5 px-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${s.cls}`}>
                          <Icon className="w-3 h-3" /> {s.label}
                        </span>
                        {l.messages.length > 0 && <span className="block text-[11px] text-slate-500 mt-0.5">{l.messages.join(' ')}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {done ? (
            <p role="status" className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {done}
            </p>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={doImport}
                disabled={pending || importable === 0}
                className="min-h-[44px] px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 bg-[#03c9d7] hover:bg-[#00b5b8] text-white disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Importer {importable} note(s) en brouillon
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
