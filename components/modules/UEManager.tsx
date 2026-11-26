'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Layers3, Plus, Trash2, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { assignMatiereUEAction, createUEAction, deleteUEAction } from '@/app/(modules)/jury/actions';
import type { JuryActionResult } from '@/app/(modules)/jury/actions';

export interface UEItem {
  id: string;
  code: string;
  nom: string;
  semestre: string;
  filiereId: string;
  credits: number;
}

export interface UEMatiere {
  id: string;
  code: string;
  nom: string;
  semestre: string;
  filiereId: string;
  credits: number;
  ueId: string | null;
  verrouillee: boolean;
}

interface Props {
  ues: UEItem[];
  matieres: UEMatiere[];
  filieres: { id: string; nom: string }[];
}

const inputCls =
  'w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]';

export default function UEManager({ ues, matieres, filieres }: Props) {
  const router = useRouter();
  const [form, setForm] = useState({ code: '', nom: '', semestre: matieres[0]?.semestre ?? 'S1', filiere: filieres[0]?.id ?? '', credits: '6' });
  const [msg, setMsg] = useState<JuryActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<JuryActionResult>, after?: () => void) =>
    startTransition(async () => {
      const res = await fn();
      setMsg(res);
      if (res.success) {
        after?.();
        router.refresh();
      }
    });

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <Layers3 className="w-5 h-5 text-[#03c9d7]" />
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-800">4. Unités d’enseignement (UE)</h2>
          <p className="text-[11px] text-slate-500">
            Regroupez les matières d’un semestre en UE pour la délibération. Une matière sans UE compte comme une UE à elle
            seule.
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createUEAction({ ...form, credits: Number(form.credits) }), () => setForm((f) => ({ ...f, code: '', nom: '' })));
        }}
        className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end"
      >
        <label htmlFor="ue-code" className="block">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Code</span>
          <input id="ue-code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="GL-UE1" className={inputCls} />
        </label>
        <label htmlFor="ue-nom" className="block col-span-2">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Nom</span>
          <input id="ue-nom" required value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} placeholder="Développement logiciel" className={inputCls} />
        </label>
        <label htmlFor="ue-semestre" className="block">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Semestre</span>
          <input id="ue-semestre" required value={form.semestre} onChange={(e) => setForm({ ...form, semestre: e.target.value })} className={inputCls} />
        </label>
        <label htmlFor="ue-credits" className="block">
          <span className="block text-xs font-semibold text-slate-700 mb-1">Crédits</span>
          <input id="ue-credits" required type="number" min="1" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} className={inputCls} />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#03c9d7] hover:bg-[#00b5b8] text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Créer l’UE
        </button>
        {filieres.length > 1 && (
          <label htmlFor="ue-filiere" className="block col-span-2 sm:col-span-6">
            <span className="block text-xs font-semibold text-slate-700 mb-1">Filière</span>
            <select id="ue-filiere" value={form.filiere} onChange={(e) => setForm({ ...form, filiere: e.target.value })} className={inputCls}>
              {filieres.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nom}
                </option>
              ))}
            </select>
          </label>
        )}
      </form>

      {msg && (
        <p role="status" className={`text-xs flex items-center gap-2 ${msg.success ? 'text-emerald-700' : 'text-rose-700'}`}>
          {msg.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          {msg.message}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[560px]">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
              <th className="py-2 px-3">Matière</th>
              <th className="py-2 px-3">Semestre</th>
              <th className="py-2 px-3">ECTS</th>
              <th className="py-2 px-3">UE</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {matieres.map((m) => {
              const candidates = ues.filter((u) => u.semestre === m.semestre && u.filiereId === m.filiereId);
              return (
                <tr key={m.id}>
                  <td className="py-2 px-3">
                    <span className="font-mono text-slate-400 mr-2">{m.code}</span>
                    <span className="font-semibold text-slate-800">{m.nom}</span>
                  </td>
                  <td className="py-2 px-3">{m.semestre}</td>
                  <td className="py-2 px-3">{m.credits}</td>
                  <td className="py-2 px-3">
                    <label className="sr-only" htmlFor={`ue-of-${m.id}`}>UE de {m.nom}</label>
                    <select
                      id={`ue-of-${m.id}`}
                      value={m.ueId ?? ''}
                      disabled={pending || m.verrouillee}
                      onChange={(e) => run(() => assignMatiereUEAction({ matiereId: m.id, ueId: e.target.value || null }))}
                      className="text-xs bg-white border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#03c9d7] disabled:bg-slate-100"
                    >
                      <option value="">— Aucune (UE à elle seule) —</option>
                      {candidates.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.code} — {u.nom}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {ues.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ues.map((u) => {
            const own = matieres.filter((m) => m.ueId === u.id);
            const sum = own.reduce((a, m) => a + m.credits, 0);
            return (
              <li key={u.id} className="p-3 rounded-xl border border-slate-100 bg-slate-50/60 text-xs flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-800">
                    {u.code} — {u.nom}
                  </p>
                  <p className="text-slate-500">
                    {u.semestre} • {u.credits} ECTS • {own.length} matière(s)
                    {own.length > 0 && sum !== u.credits && <span className="text-amber-700"> (somme des matières : {sum} ECTS)</span>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => run(() => deleteUEAction(u.id))}
                  disabled={pending}
                  aria-label={`Supprimer l’UE ${u.code}`}
                  className="p-1.5 rounded text-slate-400 hover:text-rose-600 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
