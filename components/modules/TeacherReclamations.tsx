'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquareWarning, Check, X, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { resolveReclamationAction } from '@/app/(modules)/reclamations/actions';
import type { ReclamationResult } from '@/app/(modules)/reclamations/actions';

export interface TeacherReclamationItem {
  id: string;
  etudiant: string;
  matiere: string;
  type: string;
  valeurContestee: number;
  valeurActuelle: number | null;
  motif: string;
  statut: 'ouverte' | 'acceptee' | 'rejetee';
  reponse: string;
  nouvelleValeur: number | null;
  createdAt: string;
}

const inputCls =
  'text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]';

export default function TeacherReclamations({ items }: { items: TeacherReclamationItem[] }) {
  const open = items.filter((r) => r.statut === 'ouverte');
  const closed = items.filter((r) => r.statut !== 'ouverte');

  return (
    <section id="reclamations" className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <MessageSquareWarning className="w-5 h-5 text-[#03c9d7]" />
        <h2 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
          Réclamations
          {open.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">{open.length} à traiter</span>
          )}
        </h2>
      </div>

      {open.length === 0 && <p className="text-xs text-slate-400">Aucune réclamation en attente.</p>}
      <div className="space-y-3">
        {open.map((r) => (
          <OpenClaim key={r.id} item={r} />
        ))}
      </div>

      {closed.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-slate-600">Réclamations traitées ({closed.length})</summary>
          <ul className="mt-2 space-y-2">
            {closed.map((r) => (
              <li key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {r.etudiant} • {r.matiere} • {r.type}
                  </span>
                  <span className={r.statut === 'acceptee' ? 'text-emerald-700 font-semibold' : 'text-slate-600 font-semibold'}>
                    {r.statut === 'acceptee' ? `Acceptée : ${r.valeurContestee} → ${r.nouvelleValeur}/20` : 'Refusée'}
                  </span>
                </div>
                <p className="text-slate-500 italic">« {r.motif} »</p>
                {r.reponse && <p className="text-slate-700">Réponse : {r.reponse}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function OpenClaim({ item }: { item: TeacherReclamationItem }) {
  const router = useRouter();
  const [valeur, setValeur] = useState('');
  const [reponse, setReponse] = useState('');
  const [feedback, setFeedback] = useState<ReclamationResult | null>(null);
  const [pending, startTransition] = useTransition();

  const resolve = (decision: 'acceptee' | 'rejetee') =>
    startTransition(async () => {
      const res = await resolveReclamationAction({ id: item.id, decision, nouvelleValeur: valeur, reponse });
      setFeedback(res);
      if (res.success) router.refresh();
    });

  return (
    <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 text-xs space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-bold text-slate-800 text-sm">{item.etudiant}</p>
          <p className="text-slate-600">
            {item.matiere} • {item.type} • note contestée : <span className="font-bold">{item.valeurContestee}/20</span>
            {item.valeurActuelle !== null && item.valeurActuelle !== item.valeurContestee && (
              <span> (actuelle : {item.valeurActuelle}/20)</span>
            )}
          </p>
        </div>
        <span className="text-[10px] text-slate-400 font-mono">{new Date(item.createdAt).toLocaleDateString('fr-FR')}</span>
      </div>
      <p className="text-slate-700 italic bg-white border border-amber-100 rounded-lg p-2.5">« {item.motif} »</p>

      <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-2">
        <label htmlFor={`rec-val-${item.id}`} className="block">
          <span className="block text-[11px] font-semibold text-slate-700 mb-1">Note corrigée</span>
          <input
            id={`rec-val-${item.id}`}
            inputMode="decimal"
            value={valeur}
            onChange={(e) => setValeur(e.target.value)}
            placeholder={`${item.valeurContestee}`}
            className={`${inputCls} w-full font-bold`}
          />
        </label>
        <label htmlFor={`rec-rep-${item.id}`} className="block">
          <span className="block text-[11px] font-semibold text-slate-700 mb-1">Réponse à l’étudiant (obligatoire en cas de refus)</span>
          <input
            id={`rec-rep-${item.id}`}
            value={reponse}
            onChange={(e) => setReponse(e.target.value)}
            placeholder="Ex. : exercice 3 recompté, +1,5 point."
            className={`${inputCls} w-full`}
          />
        </label>
      </div>

      {feedback && (
        <p role="status" className={`flex items-center gap-2 ${feedback.success ? 'text-emerald-700' : 'text-rose-700'}`}>
          {feedback.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {feedback.message}
        </p>
      )}

      <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
        <button
          type="button"
          disabled={pending || reponse.trim().length < 3}
          onClick={() => resolve('rejetee')}
          className="min-h-[40px] px-4 py-2 rounded-xl font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <X className="w-4 h-4" /> Refuser
        </button>
        <button
          type="button"
          disabled={pending || valeur.trim() === ''}
          onClick={() => resolve('acceptee')}
          className="min-h-[40px] px-4 py-2 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          Accepter et corriger la note
        </button>
      </div>
    </div>
  );
}
