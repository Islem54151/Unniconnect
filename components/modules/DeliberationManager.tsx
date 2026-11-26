'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, LockOpen, Loader2, CheckCircle2, AlertTriangle, History, Pencil } from 'lucide-react';
import {
  adminUpdateGradeAction,
  lockMatiereAction,
  lockSemestreAction,
  unlockMatiereAction,
} from '@/app/(modules)/deliberation/actions';
import type { DeliberationResult } from '@/app/(modules)/deliberation/actions';
import GradeHistoryPanel from './GradeHistoryPanel';

export interface DelibMatiere {
  id: string;
  nom: string;
  code: string;
  semestre: string;
  verrouillee: boolean;
  brouillons: number;
  publiees: number;
  verrouillees: number;
}

export interface DelibNote {
  id: string;
  matiereId: string;
  etudiant: string;
  type: string;
  valeur: number;
  absence: 'ABS' | 'ABJ' | null;
  statut: 'brouillon' | 'publiee' | 'verrouillee';
}

const STATUT_PILL: Record<DelibNote['statut'], string> = {
  brouillon: 'bg-amber-50 text-amber-800',
  publiee: 'bg-teal-50 text-teal-800',
  verrouillee: 'bg-slate-200 text-slate-700',
};
const STATUT_LABEL: Record<DelibNote['statut'], string> = {
  brouillon: 'Brouillon',
  publiee: 'Publiée',
  verrouillee: 'Verrouillée',
};

const inputCls =
  'text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]';

export default function DeliberationManager({ matieres, notes }: { matieres: DelibMatiere[]; notes: DelibNote[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<DeliberationResult | null>(null);
  const [selected, setSelected] = useState(matieres[0]?.id ?? '');
  const [unlockMotif, setUnlockMotif] = useState('');
  const [editing, setEditing] = useState<{ id: string; valeur: string; motif: string } | null>(null);
  const [historyOf, setHistoryOf] = useState<DelibNote | null>(null);

  const run = (fn: () => Promise<DeliberationResult>, after?: () => void) =>
    startTransition(async () => {
      const res = await fn();
      setFeedback(res);
      if (res.success) {
        after?.();
        router.refresh();
      }
    });

  const semestres = [...new Set(matieres.map((m) => m.semestre))].sort();
  const current = matieres.find((m) => m.id === selected);
  const currentNotes = notes.filter((n) => n.matiereId === selected);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`rounded-xl border p-3 text-xs flex items-center gap-2 ${
            feedback.success ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {feedback.message}
        </div>
      )}

      {/* Subjects and lock status */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 className="text-sm sm:text-base font-bold text-slate-800">Matières et verrouillage</h2>
          <div className="flex flex-wrap gap-2">
            {semestres.map((s) => (
              <button
                key={s}
                type="button"
                disabled={pending}
                onClick={() => run(() => lockSemestreAction(s))}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white flex items-center gap-2 disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" /> Verrouiller le semestre {s}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[640px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                <th className="py-2.5 px-3">Matière</th>
                <th className="py-2.5 px-3">Semestre</th>
                <th className="py-2.5 px-3 text-center">Brouillons</th>
                <th className="py-2.5 px-3 text-center">Publiées</th>
                <th className="py-2.5 px-3 text-center">Verrouillées</th>
                <th className="py-2.5 px-3">Statut</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matieres.map((m) => (
                <tr key={m.id} className={m.id === selected ? 'bg-teal-50/40' : 'hover:bg-slate-50/50'}>
                  <td className="py-2.5 px-3">
                    <button type="button" onClick={() => setSelected(m.id)} className="text-left font-semibold text-slate-800 hover:text-[#03c9d7]">
                      {m.nom}
                    </button>
                    <span className="block text-[10px] font-mono text-slate-400">{m.code}</span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{m.semestre}</td>
                  <td className={`py-2.5 px-3 text-center font-bold ${m.brouillons ? 'text-amber-700' : 'text-slate-400'}`}>{m.brouillons}</td>
                  <td className="py-2.5 px-3 text-center text-slate-700">{m.publiees}</td>
                  <td className="py-2.5 px-3 text-center text-slate-700">{m.verrouillees}</td>
                  <td className="py-2.5 px-3">
                    {m.verrouillee ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">
                        <Lock className="w-3 h-3" /> Verrouillée
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 font-semibold">
                        <LockOpen className="w-3 h-3" /> Ouverte
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {!m.verrouillee && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => run(() => lockMatiereAction(m.id))}
                        className="px-2.5 py-1.5 rounded-lg font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Lock className="w-3 h-3" /> Verrouiller
                      </button>
                    )}
                    {m.verrouillee && (
                      <button
                        type="button"
                        onClick={() => setSelected(m.id)}
                        className="px-2.5 py-1.5 rounded-lg font-semibold text-[#03c9d7] hover:bg-teal-50"
                      >
                        Gérer
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Grades of the selected subject */}
      {current && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-800">
                Notes : {current.nom} <span className="font-mono text-xs text-slate-400">{current.code}</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                {current.verrouillee
                  ? 'Matière verrouillée : toute correction exige un motif, enregistré dans l’historique.'
                  : 'Matière ouverte : les enseignants peuvent encore modifier les notes.'}
              </p>
            </div>
            {current.verrouillee && (
              <div className="flex flex-col sm:flex-row gap-2">
                <label htmlFor="unlock-motif" className="sr-only">Motif du déverrouillage</label>
                <input
                  id="unlock-motif"
                  value={unlockMotif}
                  onChange={(e) => setUnlockMotif(e.target.value)}
                  placeholder="Motif du déverrouillage"
                  className={`${inputCls} sm:w-64`}
                />
                <button
                  type="button"
                  disabled={pending || unlockMotif.trim().length < 3}
                  onClick={() => run(() => unlockMatiereAction(current.id, unlockMotif), () => setUnlockMotif(''))}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <LockOpen className="w-3.5 h-3.5" /> Déverrouiller
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                  <th className="py-2.5 px-3">Étudiant</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Note</th>
                  <th className="py-2.5 px-3">Statut</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentNotes.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">Aucune note pour cette matière.</td>
                  </tr>
                )}
                {currentNotes.map((n) => {
                  const isEditing = editing?.id === n.id;
                  return (
                    <tr key={n.id} className="align-top">
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{n.etudiant}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-600">{n.type}</td>
                      <td className="py-2.5 px-3">
                        {isEditing ? (
                          <div className="flex flex-col gap-1.5">
                            <label className="sr-only" htmlFor={`val-${n.id}`}>Nouvelle note</label>
                            <input
                              id={`val-${n.id}`}
                              inputMode="decimal"
                              value={editing.valeur}
                              onChange={(e) => setEditing({ ...editing, valeur: e.target.value })}
                              className={`${inputCls} w-20 font-bold`}
                            />
                            <label className="sr-only" htmlFor={`motif-${n.id}`}>Motif</label>
                            <input
                              id={`motif-${n.id}`}
                              value={editing.motif}
                              onChange={(e) => setEditing({ ...editing, motif: e.target.value })}
                              placeholder="Motif obligatoire (ex. erreur de report)"
                              className={`${inputCls} w-64`}
                            />
                          </div>
                        ) : (
                          <span className={`font-black text-sm ${!n.absence && n.valeur >= 10 ? 'text-[#03c9d7]' : 'text-rose-600'}`}>{n.absence ?? `${n.valeur}/20`}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full font-semibold ${STATUT_PILL[n.statut]}`}>{STATUT_LABEL[n.statut]}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              className="px-2.5 py-1.5 rounded-lg font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700"
                            >
                              Annuler
                            </button>
                            <button
                              type="button"
                              disabled={pending || editing.motif.trim().length < 3}
                              onClick={() => run(() => adminUpdateGradeAction({ noteId: n.id, valeur: editing.valeur, motif: editing.motif }), () => setEditing(null))}
                              className="px-2.5 py-1.5 rounded-lg font-semibold bg-[#03c9d7] hover:bg-[#00b5b8] text-white inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {pending && <Loader2 className="w-3 h-3 animate-spin" />} Enregistrer
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setHistoryOf(n)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-[#03c9d7] hover:bg-teal-50"
                              title="Historique"
                              aria-label={`Historique de la note de ${n.etudiant}`}
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing({ id: n.id, valeur: n.absence ?? String(n.valeur), motif: '' })}
                              className="px-2.5 py-1.5 rounded-lg font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" /> Corriger
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {historyOf && (
        <GradeHistoryPanel
          noteId={historyOf.id}
          title={`${historyOf.etudiant} • ${current?.nom ?? ''} • ${historyOf.type}`}
          onClose={() => setHistoryOf(null)}
        />
      )}
    </div>
  );
}
