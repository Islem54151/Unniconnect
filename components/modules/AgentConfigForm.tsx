'use client';

import { useActionState, useState, useTransition } from 'react';
import { Save, Loader2, Mail, CheckCircle2, AlertTriangle } from 'lucide-react';
import { saveAgentConfigAction, sendDigestNowAction } from '@/app/(modules)/agent/actions';
import type { AgentConfigFormState } from '@/app/(modules)/agent/actions';
import type { AgentConfigValues, AgentRule } from '@/models/AgentConfig';

const RULE_LABELS: Record<AgentRule, { titre: string; detail: string }> = {
  noteFaible: { titre: 'Note insuffisante', detail: 'Note sous le seuil « insuffisant » (critique sous le seuil critique).' },
  regression: { titre: 'Baisse significative', detail: 'Baisse d’au moins le seuil de baisse sur la même évaluation.' },
  moyenneInsuffisante: { titre: 'Moyenne en danger', detail: 'Note correcte mais moyenne de la matière sous le seuil.' },
  rattrapage: { titre: 'Rattrapage probable', detail: 'Même 20/20 à l’examen ne suffit plus pour valider.' },
  excellence: { titre: 'Excellence', detail: 'Note supérieure ou égale au seuil d’excellence.' },
  matiereValidee: { titre: 'Moyenne remontée', detail: 'La moyenne de la matière repasse au-dessus du seuil.' },
  copieEnseignants: { titre: 'Copie aux enseignants', detail: 'Les alertes « note insuffisante » et « rattrapage » sont copiées aux enseignants.' },
};

const IDLE: AgentConfigFormState = { status: 'idle', message: '', errors: [] };

const inputCls =
  'w-full text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#03c9d7]';

interface Props {
  config: AgentConfigValues;
  smtpConfigured: boolean;
  dernierEnvoi: string | null;
  pendingCritical: number;
}

export default function AgentConfigForm({ config, smtpConfigured, dernierEnvoi, pendingCritical }: Props) {
  const [state, formAction, saving] = useActionState(saveAgentConfigAction, IDLE);
  const [digestState, setDigestState] = useState<AgentConfigFormState>(IDLE);
  const [sending, startSending] = useTransition();

  const thresholds: { name: keyof AgentConfigValues; label: string; help: string; step: string }[] = [
    { name: 'seuilInsuffisant', label: 'Note insuffisante (<)', help: 'Une note sous ce seuil déclenche une alerte.', step: '0.25' },
    { name: 'seuilCritique', label: 'Note critique (<)', help: 'Sous ce seuil, l’alerte passe en gravité critique.', step: '0.25' },
    { name: 'seuilBaisse', label: 'Baisse significative (points)', help: 'Écart minimal entre l’ancienne et la nouvelle note.', step: '0.25' },
    { name: 'seuilExcellence', label: 'Excellence (≥)', help: 'Une note à partir de ce seuil déclenche des félicitations.', step: '0.25' },
  ];

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-slate-800 border-b border-slate-100 pb-3">Seuils (sur 20)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {thresholds.map((t) => (
              <label key={t.name} className="block" htmlFor={t.name}>
                <span className="block text-xs font-semibold text-slate-700 mb-1">{t.label}</span>
                <input
                  id={t.name}
                  name={t.name}
                  type="number"
                  min="0"
                  max="20"
                  step={t.step}
                  required
                  defaultValue={config[t.name] as number}
                  className={inputCls}
                />
                <span className="block text-[11px] text-slate-500 mt-1">{t.help}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-slate-800 border-b border-slate-100 pb-3">Règles actives</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(Object.keys(RULE_LABELS) as AgentRule[]).map((r) => (
              <label
                key={r}
                htmlFor={`regle_${r}`}
                className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50/60 cursor-pointer hover:border-[#03c9d7]"
              >
                <input
                  id={`regle_${r}`}
                  name={`regle_${r}`}
                  type="checkbox"
                  defaultChecked={config.regles[r]}
                  className="mt-0.5 w-4 h-4 accent-[#03c9d7]"
                />
                <span>
                  <span className="block text-xs font-bold text-slate-800">{RULE_LABELS[r].titre}</span>
                  <span className="block text-[11px] text-slate-500">{RULE_LABELS[r].detail}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-slate-800 border-b border-slate-100 pb-3">
            Email récapitulatif des alertes critiques
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label htmlFor="digestActif" className="flex items-center gap-3 text-xs font-semibold text-slate-700">
              <input
                id="digestActif"
                name="digestActif"
                type="checkbox"
                defaultChecked={config.digestActif}
                className="w-4 h-4 accent-[#03c9d7]"
              />
              Envoyer un email récapitulatif chaque jour
            </label>
            <label htmlFor="digestHeure" className="block">
              <span className="block text-xs font-semibold text-slate-700 mb-1">Heure d’envoi (0 à 23)</span>
              <input
                id="digestHeure"
                name="digestHeure"
                type="number"
                min="0"
                max="23"
                step="1"
                required
                defaultValue={config.digestHeure}
                className={inputCls}
              />
            </label>
          </div>
        </section>

        <FormFeedback state={state} />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 bg-[#03c9d7] hover:bg-[#00b5b8] text-white shadow-md shadow-cyan-500/20 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Enregistrer la configuration
          </button>
        </div>
      </form>

      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 space-y-1">
            <p>
              <span className="font-semibold text-slate-800">Serveur SMTP : </span>
              {smtpConfigured ? (
                <span className="text-emerald-700 font-semibold">configuré</span>
              ) : (
                <span className="text-amber-700 font-semibold">non configuré (ajoutez SMTP_HOST dans .env)</span>
              )}
            </p>
            <p>
              <span className="font-semibold text-slate-800">Alertes critiques en attente d’envoi : </span>
              {pendingCritical}
            </p>
            <p>
              <span className="font-semibold text-slate-800">Dernier envoi : </span>
              {dernierEnvoi ? new Date(dernierEnvoi).toLocaleString('fr-FR') : 'jamais'}
            </p>
          </div>
          <button
            type="button"
            disabled={sending || !smtpConfigured}
            onClick={() => startSending(async () => setDigestState(await sendDigestNowAction()))}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            Envoyer maintenant
          </button>
        </div>
        <FormFeedback state={digestState} />
      </section>
    </div>
  );
}

function FormFeedback({ state }: { state: AgentConfigFormState }) {
  if (state.status === 'idle') return null;
  const ok = state.status === 'success';
  return (
    <div
      role="status"
      className={`rounded-xl border p-3 text-xs space-y-1 ${
        ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-800'
      }`}
    >
      <p className="flex items-center gap-2 font-semibold">
        {ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
        {state.message}
      </p>
      {state.errors.length > 0 && (
        <ul className="list-disc pl-6">
          {state.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
