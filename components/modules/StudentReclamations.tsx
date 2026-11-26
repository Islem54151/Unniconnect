'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquareWarning, Send, Loader2, CheckCircle2, AlertTriangle, Clock, XCircle } from 'lucide-react';
import { openReclamationAction } from '@/app/(modules)/reclamations/actions';
import type { ReclamationResult } from '@/app/(modules)/reclamations/actions';

export interface EligibleNote {
  noteId: string;
  label: string;
}

export interface StudentReclamationItem {
  id: string;
  matiere: string;
  type: string;
  valeurContestee: number;
  motif: string;
  statut: 'ouverte' | 'acceptee' | 'rejetee';
  reponse: string;
  nouvelleValeur: number | null;
  createdAt: string;
}

const STATUT: Record<StudentReclamationItem['statut'], { label: string; cls: string; icon: typeof Clock }> = {
  ouverte: { label: 'En cours', cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: Clock },
  acceptee: { label: 'Acceptée', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', icon: CheckCircle2 },
  rejetee: { label: 'Refusée', cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: XCircle },
};

interface Props {
  eligibles: EligibleNote[];
  reclamations: StudentReclamationItem[];
  motifMin: number;
}

export default function StudentReclamations({ eligibles, reclamations, motifMin }: Props) {
  const router = useRouter();
  const [noteId, setNoteId] = useState(eligibles[0]?.noteId ?? '');
  const [motif, setMotif] = useState('');
  const [feedback, setFeedback] = useState<ReclamationResult | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await openReclamationAction({ noteId, motif });
      setFeedback(res);
      if (res.success) {
        setMotif('');
        router.refresh();
      }
    });
  };

  return (
    <section id="reclamations" className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4 print:hidden">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <MessageSquareWarning className="w-5 h-5 text-[#03c9d7]" />
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">Mes réclamations</h2>
          <p className="text-[11px] text-slate-500">
            Contestez une note publiée en expliquant pourquoi. Une seule réclamation à la fois par note ; impossible après
            le verrouillage de la matière.
          </p>
        </div>
      </div>

      {eligibles.length > 0 ? (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label htmlFor="reclamation-note" className="block">
            <span className="block text-xs font-semibold text-slate-700 mb-1">Note contestée</span>
            <select
              id="reclamation-note"
              value={noteId}
              onChange={(e) => setNoteId(e.target.value)}
              className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]"
            >
              {eligibles.map((n) => (
                <option key={n.noteId} value={n.noteId}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="reclamation-motif" className="block sm:col-span-2">
            <span className="block text-xs font-semibold text-slate-700 mb-1">
              Motif <span className="font-normal text-slate-400">({motif.trim().length}/{motifMin} caractères minimum)</span>
            </span>
            <textarea
              id="reclamation-motif"
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              rows={2}
              placeholder="Ex. : l’exercice 3 n’a pas été compté, ma réponse figure page 4."
              className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]"
            />
          </label>
          <div className="sm:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            {feedback ? (
              <p
                role="status"
                className={`text-xs flex items-center gap-2 ${feedback.success ? 'text-emerald-700' : 'text-rose-700'}`}
              >
                {feedback.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                {feedback.message}
              </p>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={pending || !noteId || motif.trim().length < motifMin}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold bg-[#03c9d7] hover:bg-[#00b5b8] text-white flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Envoyer la réclamation
            </button>
          </div>
        </form>
      ) : (
        <p className="text-xs text-slate-400">Aucune note ne peut être contestée pour le moment.</p>
      )}

      {reclamations.length > 0 && (
        <ul className="space-y-2">
          {reclamations.map((r) => {
            const s = STATUT[r.statut];
            const Icon = s.icon;
            return (
              <li key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">
                    {r.matiere} • {r.type} • {r.valeurContestee}/20
                    {r.statut === 'acceptee' && r.nouvelleValeur !== null && (
                      <span className="text-emerald-700"> → {r.nouvelleValeur}/20</span>
                    )}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold ${s.cls}`}>
                    <Icon className="w-3 h-3" /> {s.label}
                  </span>
                </div>
                <p className="text-slate-600 italic">« {r.motif} »</p>
                {r.reponse && <p className="text-slate-700">Réponse : {r.reponse}</p>}
                <p className="text-[10px] text-slate-400">Envoyée le {new Date(r.createdAt).toLocaleDateString('fr-FR')}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
