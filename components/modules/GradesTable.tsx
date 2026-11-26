'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Trash2, Loader2, History, Lock } from 'lucide-react';
import { deleteGradeAction } from '@/app/(modules)/grades/actions';
import GradeHistoryPanel from './GradeHistoryPanel';

export interface GradeRow {
  id: string;
  etudiant: string;
  groupe: string;
  matiereId: string;
  matiere: string;
  /** Evaluation label within the subject (e.g. « DS 2 »). */
  type: string;
  absence: 'ABS' | 'ABJ' | null;
  valeur: number;
  commentaire: string;
  date: string;
  statut: 'brouillon' | 'publiee' | 'verrouillee';
}

const STATUT_PILL: Record<GradeRow['statut'], { label: string; cls: string }> = {
  brouillon: { label: 'Brouillon', cls: 'bg-amber-50 text-amber-800' },
  publiee: { label: 'Publiée', cls: 'bg-teal-50 text-teal-800' },
  verrouillee: { label: 'Verrouillée', cls: 'bg-slate-100 text-slate-600' },
};

type SortKey = 'date' | 'etudiant' | 'valeur';

export default function GradesTable({ rows, matieres }: { rows: GradeRow[]; matieres: { id: string; nom: string }[] }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [matiere, setMatiere] = useState('');
  const [type, setType] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [sort, setSort] = useState<SortKey>('date');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyOf, setHistoryOf] = useState<GradeRow | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter(
      (r) =>
        (!needle || r.etudiant.toLowerCase().includes(needle)) &&
        (!matiere || r.matiereId === matiere) &&
        (!type || r.type === type) &&
        (!onlyLow || r.absence === 'ABS' || (!r.absence && r.valeur < 10))
    );
    return [...list].sort((a, b) =>
      sort === 'etudiant'
        ? a.etudiant.localeCompare(b.etudiant, 'fr')
        : sort === 'valeur'
        ? a.valeur - b.valeur
        : b.date.localeCompare(a.date)
    );
  }, [rows, q, matiere, type, onlyLow, sort]);

  const remove = (row: GradeRow) => {
    if (!window.confirm(`Supprimer la note de ${row.type} de ${row.etudiant} (${row.absence ?? `${row.valeur}/20`}) en ${row.matiere} ?`)) {
      return;
    }
    setDeleting(row.id);
    setError(null);
    startTransition(async () => {
      const fd = new FormData();
      fd.set('id', row.id);
      const res = await deleteGradeAction(fd);
      if (!res.success) setError(res.error ?? 'Suppression impossible.');
      setDeleting(null);
      router.refresh();
    });
  };

  const selectCls =
    'text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]';

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <h2 className="text-sm sm:text-base font-bold text-slate-800">
          Notes enregistrées ({filtered.length}
          {filtered.length !== rows.length ? ` / ${rows.length}` : ''})
        </h2>
        <span className="text-xs text-slate-400">Pondération : DS 30%, TP 20%, Exam 50%</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <label className="col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un étudiant…"
            className={`${selectCls} w-full pl-8`}
          />
        </label>
        <select value={matiere} onChange={(e) => setMatiere(e.target.value)} className={selectCls} aria-label="Matière">
          <option value="">Toutes les matières</option>
          {matieres.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nom}
            </option>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className={selectCls} aria-label="Type">
          <option value="">Toutes les évaluations</option>
          {[...new Set(rows.map((r) => r.type))].sort().map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={selectCls} aria-label="Tri">
          <option value="date">Plus récentes</option>
          <option value="etudiant">Étudiant (A→Z)</option>
          <option value="valeur">Note croissante</option>
        </select>
      </div>
      <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
        <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} className="accent-rose-600" />
        Seulement les notes inférieures à 10
      </label>

      {error && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">{error}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[720px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
              <th className="py-2.5 px-3">Étudiant</th>
              <th className="py-2.5 px-3">Matière</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3">Note</th>
              <th className="py-2.5 px-3">Statut</th>
              <th className="py-2.5 px-3">Commentaire</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="py-6 text-center text-slate-400">
                  Aucune note ne correspond aux filtres.
                </td>
              </tr>
            )}
            {filtered.map((n) => (
              <tr key={n.id} className="hover:bg-slate-50/50">
                <td className="py-2.5 px-3">
                  <span className="font-semibold text-slate-800 block">{n.etudiant}</span>
                  <span className="text-[10px] text-slate-400">{n.groupe}</span>
                </td>
                <td className="py-2.5 px-3 text-slate-600">{n.matiere}</td>
                <td className="py-2.5 px-3">
                  <span className="font-mono px-2 py-0.5 rounded-md bg-slate-100 font-bold text-slate-700">{n.type}</span>
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className={`font-black text-sm ${
                      n.absence === 'ABJ' ? 'text-slate-500' : !n.absence && n.valeur >= 10 ? 'text-[#03c9d7]' : 'text-rose-600'
                    }`}
                  >
                    {n.absence ?? `${n.valeur}/20`}
                  </span>
                </td>
                <td className="py-2.5 px-3">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUT_PILL[n.statut].cls}`}>
                    {n.statut === 'verrouillee' && <Lock className="w-3 h-3" />}
                    {STATUT_PILL[n.statut].label}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-slate-500 italic max-w-xs truncate" title={n.commentaire}>
                  {n.commentaire || '-'}
                </td>
                <td className="py-2.5 px-3 text-slate-400 font-mono text-[11px]">
                  {new Date(n.date).toLocaleDateString('fr-FR')}
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setHistoryOf(n)}
                    className="p-1.5 text-slate-400 hover:text-[#03c9d7] rounded"
                    title="Historique de la note"
                    aria-label={`Historique de la note de ${n.etudiant}`}
                  >
                    <History className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(n)}
                    disabled={deleting === n.id || n.statut === 'verrouillee'}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded disabled:opacity-40 disabled:hover:text-slate-400 disabled:cursor-not-allowed"
                    title={n.statut === 'verrouillee' ? 'Note verrouillée : suppression réservée à l’administration' : 'Supprimer la note'}
                    aria-label={`Supprimer la note de ${n.etudiant}`}
                  >
                    {deleting === n.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {historyOf && (
        <GradeHistoryPanel
          noteId={historyOf.id}
          title={`${historyOf.etudiant} • ${historyOf.matiere} • ${historyOf.type}`}
          onClose={() => setHistoryOf(null)}
        />
      )}
    </section>
  );
}
