'use client';

import { useEffect, useState } from 'react';
import { History, X, Loader2 } from 'lucide-react';
import { getGradeHistoryAction } from '@/app/(modules)/grades/actions';
import type { GradeHistoryItem } from '@/app/(modules)/grades/actions';

const ACTION_LABELS: Record<GradeHistoryItem['action'], string> = {
  creation: 'Création',
  modification: 'Modification',
  suppression: 'Suppression',
  statut: 'Changement de statut',
};

const STATUT_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  publiee: 'Publiée',
  verrouillee: 'Verrouillée',
};

const fmt = (v: number | null, absence?: string | null) => (absence ? absence : v === null ? '—' : `${v}/20`);

interface Props {
  noteId: string;
  title: string;
  onClose: () => void;
}

/** Side panel listing every change made to one grade. */
export default function GradeHistoryPanel({ noteId, title, onClose }: Props) {
  const [items, setItems] = useState<GradeHistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getGradeHistoryAction(noteId)
      .then((res) => {
        if (!alive) return;
        if (res.success) setItems(res.items);
        else setError(res.error ?? 'Historique indisponible.');
      })
      .catch(() => alive && setError('Historique indisponible.'));
    return () => {
      alive = false;
    };
  }, [noteId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="history-title">
      <button type="button" aria-label="Fermer l’historique" className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <aside className="relative w-full max-w-md h-full bg-white shadow-2xl flex flex-col">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div>
            <h2 id="history-title" className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <History className="w-4 h-4 text-[#03c9d7]" /> Historique de la note
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">{title}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && <p className="text-xs text-rose-700">{error}</p>}
          {!error && items === null && (
            <p className="text-xs text-slate-400 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
            </p>
          )}
          {items && items.length === 0 && <p className="text-xs text-slate-400">Aucun historique pour cette note.</p>}
          {items && items.length > 0 && (
            <ol className="relative border-l border-slate-200 ml-2 space-y-4">
              {items.map((h) => (
                <li key={h.id} className="pl-4 relative">
                  <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#03c9d7]" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{ACTION_LABELS[h.action]}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(h.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {h.action === 'statut' ? (
                      <>
                        {STATUT_LABELS[h.ancienStatut ?? ''] ?? '—'} → {STATUT_LABELS[h.nouveauStatut ?? ''] ?? '—'}
                      </>
                    ) : (
                      <>
                        {fmt(h.ancienneValeur, h.ancienneAbsence)} → {fmt(h.nouvelleValeur, h.nouvelleAbsence)}
                        {h.nouveauStatut && <span className="text-slate-400"> ({STATUT_LABELS[h.nouveauStatut]})</span>}
                      </>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500">par {h.auteur}</p>
                  {h.motif && <p className="text-[11px] text-slate-600 italic mt-0.5">Motif : {h.motif}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
