'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Gavel, FileText, Lock, Loader2, CheckCircle2, AlertTriangle, Save, History } from 'lucide-react';
import { finaliserDeliberationAction, saveDecisionAction } from '@/app/(modules)/jury/actions';
import type { JuryActionResult } from '@/app/(modules)/jury/actions';
import type { JuryBoard as Board, JuryRow } from '@/lib/jury';
import { DECISION_LABELS } from '@/lib/lmd';
import type { Decision, UEStatut } from '@/lib/lmd';

const UE_STYLE: Record<UEStatut, string> = {
  validee: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  compensee: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  non_validee: 'bg-rose-50 text-rose-700 border-rose-200',
  non_evaluee: 'bg-slate-50 text-slate-400 border-slate-200',
};
const UE_LABEL: Record<UEStatut, string> = {
  validee: 'Validée',
  compensee: 'Compensée',
  non_validee: 'Non validée',
  non_evaluee: 'Non évaluée',
};
const DECISION_STYLE: Record<Decision, string> = {
  admis: 'text-emerald-700',
  admis_compensation: 'text-cyan-700',
  rattrapage: 'text-amber-700',
  ajourne: 'text-rose-700',
};

const fmt = (n: number | null) => (n === null ? '—' : n.toFixed(2));

interface Props {
  board: Board;
  semestres: string[];
  pointsJuryMax: number;
  fourchette: [number, number];
}

export default function JuryBoard({ board, semestres, pointsJuryMax, fourchette }: Props) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<JuryActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const rows = board.filieres.flatMap((f) => f.rows);
  const casLimites = rows.filter((r) => r.result.casLimite).length;

  const finaliser = () =>
    startTransition(async () => {
      const res = await finaliserDeliberationAction(board.semestre);
      setFeedback(res);
      if (res.success) router.refresh();
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <label htmlFor="jury-semestre" className="block">
            <span className="block text-xs font-semibold text-slate-700 mb-1">Semestre</span>
            <select
              id="jury-semestre"
              value={board.semestre}
              onChange={(e) => router.push(`/admin/jury?semestre=${encodeURIComponent(e.target.value)}`)}
              className="text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]"
            >
              {semestres.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700">{rows.length} étudiant(s)</span>
            {casLimites > 0 && (
              <span className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800">
                {casLimites} cas limite(s) ({fourchette[0]} – {fourchette[1]})
              </span>
            )}
            <span className={`px-2 py-1 rounded-lg ${board.sansDecision ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`}>
              {board.sansDecision ? `${board.sansDecision} sans décision` : 'Toutes les décisions sont prises'}
            </span>
            {board.verrouille && (
              <span className="px-2 py-1 rounded-lg bg-slate-800 text-white inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> Délibération close
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/pv?semestre=${encodeURIComponent(board.semestre)}`}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 ${
              board.sansDecision === 0 ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'pointer-events-none bg-slate-50 text-slate-300'
            }`}
            aria-disabled={board.sansDecision > 0}
          >
            <FileText className="w-4 h-4" /> Procès-verbal (PDF)
          </a>
          {!board.verrouille && (
            <button
              type="button"
              onClick={finaliser}
              disabled={pending || board.sansDecision > 0}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gavel className="w-4 h-4" />}
              Clore la délibération et verrouiller
            </button>
          )}
        </div>
      </div>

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

      {board.filieres.map((f) => (
        <section key={f.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-sm sm:text-base font-bold text-slate-800 border-b border-slate-100 pb-3">{f.nom}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[1000px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold text-[11px]">
                  <th className="py-2.5 px-3 uppercase">Étudiant</th>
                  {f.ues.map((u) => (
                    <th key={u.id} className="py-2.5 px-3" title={`${u.nom} : ${u.matieres.join(', ')}`}>
                      <span className="uppercase">{u.code}</span>
                      <span className="block font-normal text-slate-400">{u.credits} ECTS</span>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 uppercase">Semestre</th>
                  <th className="py-2.5 px-3 uppercase">Crédits</th>
                  <th className="py-2.5 px-3 uppercase">Proposition</th>
                  <th className="py-2.5 px-3 uppercase min-w-[320px]">Décision du jury</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {f.rows.map((r) => (
                  <JuryLine
                    key={`${r.etudiantId}:${r.decision?.decision}:${r.decision?.pointsJury}`}
                    row={r}
                    semestre={board.semestre}
                    locked={board.verrouille}
                    pointsJuryMax={pointsJuryMax}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function JuryLine({ row, semestre, locked, pointsJuryMax }: { row: JuryRow; semestre: string; locked: boolean; pointsJuryMax: number }) {
  const router = useRouter();
  const r = row.result;
  const [decision, setDecision] = useState<Decision>(row.decision?.decision ?? r.decisionProposee);
  const [points, setPoints] = useState(String(row.decision?.pointsJury ?? 0));
  const [motif, setMotif] = useState('');
  const [msg, setMsg] = useState<JuryActionResult | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const res = await saveDecisionAction({
        etudiantId: row.etudiantId,
        semestre,
        decision,
        pointsJury: Number(points.replace(',', '.')) || 0,
        motif,
      });
      setMsg(res);
      if (res.success) router.refresh();
    });

  return (
    <tr className={`align-top ${r.casLimite ? 'bg-amber-50/70' : ''}`}>
      <td className="py-2.5 px-3">
        <span className="font-semibold text-slate-800 block">{row.nom}</span>
        <span className="text-[10px] text-slate-400">{row.groupe}</span>
        {r.casLimite && (
          <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px] font-bold">
            Cas limite{r.pointsJuryNecessaires !== null ? ` : +${r.pointsJuryNecessaires} pt` : ''}
          </span>
        )}
      </td>
      {r.ues.map((u) => (
        <td key={u.id} className="py-2.5 px-3">
          <span className={`inline-flex flex-col px-2 py-1 rounded-lg border ${UE_STYLE[u.statut]}`}>
            <span className="font-bold font-mono">{fmt(u.moyenne)}</span>
            <span className="text-[10px]">{UE_LABEL[u.statut]}</span>
          </span>
        </td>
      ))}
      <td className="py-2.5 px-3">
        <span className="font-black text-sm font-mono">{fmt(r.moyenne)}</span>
        {r.pointsJury > 0 && <span className="block text-[10px] text-cyan-700">+{r.pointsJury} → {fmt(r.moyenneFinale)}</span>}
        {r.pointsJuryNecessaires !== null && !r.casLimite && (
          <span className="block text-[10px] text-slate-400">+{r.pointsJuryNecessaires} pt nécessaires</span>
        )}
        {r.uesEliminatoires.length > 0 && <span className="block text-[10px] text-rose-600">UE éliminatoire : {r.uesEliminatoires.join(', ')}</span>}
      </td>
      <td className="py-2.5 px-3 font-mono">
        {r.creditsAcquis}/{r.creditsTotal}
      </td>
      <td className={`py-2.5 px-3 font-semibold ${DECISION_STYLE[r.decisionProposee]}`}>{DECISION_LABELS[r.decisionProposee]}</td>
      <td className="py-2.5 px-3 space-y-1.5">
        <div className="flex flex-wrap gap-1.5">
          <label className="sr-only" htmlFor={`dec-${row.etudiantId}`}>Décision</label>
          <select
            id={`dec-${row.etudiantId}`}
            value={decision}
            disabled={locked}
            onChange={(e) => setDecision(e.target.value as Decision)}
            className="text-xs bg-white border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#03c9d7] disabled:bg-slate-100"
          >
            {(Object.keys(DECISION_LABELS) as Decision[]).map((d) => (
              <option key={d} value={d}>
                {DECISION_LABELS[d]}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`pts-${row.etudiantId}`}>Points de jury</label>
          <input
            id={`pts-${row.etudiantId}`}
            inputMode="decimal"
            value={points}
            disabled={locked}
            onChange={(e) => setPoints(e.target.value)}
            title={`Points de jury (0 à ${pointsJuryMax})`}
            className="w-16 text-xs bg-white border border-slate-200 rounded-lg px-2 py-1.5 font-mono focus:outline-none focus:ring-2 focus:ring-[#03c9d7] disabled:bg-slate-100"
          />
          {!locked && (
            <button
              type="button"
              onClick={save}
              disabled={pending}
              className="px-2.5 py-1.5 rounded-lg font-semibold bg-[#03c9d7] hover:bg-[#00b5b8] text-white inline-flex items-center gap-1 disabled:opacity-50"
            >
              {pending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              {row.decision ? 'Modifier' : 'Valider'}
            </button>
          )}
        </div>
        {!locked && (
          <>
            <label className="sr-only" htmlFor={`motif-${row.etudiantId}`}>Motif</label>
            <input
              id={`motif-${row.etudiantId}`}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              placeholder="Motif (obligatoire si le jury admet hors règles)"
              className="w-full text-[11px] bg-white border border-slate-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]"
            />
          </>
        )}
        {row.decision && (
          <p className="text-[10px] text-slate-500">
            Décision enregistrée : <span className="font-semibold">{DECISION_LABELS[row.decision.decision]}</span>
            <button type="button" onClick={() => setShowHistory((v) => !v)} className="ml-2 inline-flex items-center gap-0.5 text-[#03c9d7] hover:underline">
              <History className="w-3 h-3" /> historique ({row.decision.historique.length})
            </button>
          </p>
        )}
        {showHistory && row.decision && (
          <ol className="text-[10px] text-slate-600 space-y-0.5 border-l-2 border-slate-200 pl-2">
            {[...row.decision.historique].reverse().map((h, i) => (
              <li key={i}>
                {new Date(h.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} — {DECISION_LABELS[h.decision]}
                {h.pointsJury > 0 ? `, +${h.pointsJury} pt` : ''}
                {h.motif ? ` (${h.motif})` : ''}
              </li>
            ))}
          </ol>
        )}
        {msg && <p className={`text-[11px] ${msg.success ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.message}</p>}
      </td>
    </tr>
  );
}
