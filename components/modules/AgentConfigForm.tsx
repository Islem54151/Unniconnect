'use client';

import { useActionState, useState, useTransition } from 'react';
import { Save, Loader2, Mail, CheckCircle2, AlertTriangle } from 'lucide-react';
import { saveAgentConfigAction, sendDigestNowAction } from '@/app/(modules)/agent/actions';
import type { AgentConfigFormState } from '@/app/(modules)/agent/actions';
import type { AgentConfigValues, AgentRule } from '@/models/AgentConfig';
import type { AnomalyConfig } from '@/lib/grade-anomalies';
import type { RiskConfig, RiskFactorKey } from '@/lib/grade-risk';

const RULE_LABELS: Record<AgentRule, { titre: string; detail: string }> = {
  noteFaible: { titre: 'Note insuffisante', detail: 'Note sous le seuil « insuffisant » (critique sous le seuil critique).' },
  regression: { titre: 'Baisse significative', detail: 'Baisse d’au moins le seuil de baisse sur la même évaluation.' },
  moyenneInsuffisante: { titre: 'Moyenne en danger', detail: 'Note correcte mais moyenne de la matière sous le seuil.' },
  rattrapage: { titre: 'Rattrapage probable', detail: 'Même 20/20 à l’examen ne suffit plus pour valider.' },
  excellence: { titre: 'Excellence', detail: 'Note supérieure ou égale au seuil d’excellence.' },
  matiereValidee: { titre: 'Moyenne remontée', detail: 'La moyenne de la matière repasse au-dessus du seuil.' },
  copieEnseignants: { titre: 'Copie aux enseignants', detail: 'Les alertes « note insuffisante » et « rattrapage » sont copiées aux enseignants.' },
  risqueEchec: { titre: 'Risque d’échec', detail: 'Alerte l’enseignant quand le score de risque d’un étudiant passe au niveau élevé.' },
};

const ANOMALY_FIELDS: {
  name: Exclude<keyof AnomalyConfig, 'actif'>;
  label: string;
  help: string;
  step: string;
  min: string;
  max: string;
}[] = [
  { name: 'ecartTypeMax', label: 'Écart à la moyenne du groupe (écarts-types)', help: 'Une note plus éloignée que ce nombre d’écarts-types est signalée.', step: '0.1', min: '0.1', max: '10' },
  { name: 'minNotesEcartType', label: 'Taille minimale du lot', help: 'Nombre de notes à partir duquel l’écart-type est utilisé.', step: '1', min: '3', max: '200' },
  { name: 'ecartTypePlancher', label: 'Écart-type minimal (points)', help: 'Évite de signaler de petits écarts quand les autres notes sont presque identiques.', step: '0.25', min: '0.25', max: '10' },
  { name: 'uniformeMin', label: 'Groupe avec la même note (à partir de)', help: 'Nombre minimal de notes identiques pour un groupe complet.', step: '1', min: '2', max: '200' },
  { name: 'virguleTolerance', label: 'Tolérance erreur de virgule (points)', help: 'Écart admis entre la note divisée par 10 et la moyenne habituelle de l’étudiant.', step: '0.25', min: '0.25', max: '5' },
  { name: 'sautMax', label: 'Écart avec l’évaluation précédente (points)', help: 'Au-delà, la note est signalée.', step: '0.5', min: '1', max: '20' },
];

const RISK_WEIGHTS: { name: RiskFactorKey; label: string }[] = [
  { name: 'moyenne', label: 'Moyenne provisoire' },
  { name: 'tendance', label: 'Tendance des dernières notes' },
  { name: 'classe', label: 'Écart à la moyenne de la classe' },
  { name: 'matieres', label: 'Matières en danger' },
  { name: 'assiduite', label: 'Assiduité' },
];

const RISK_FIELDS: {
  name: Exclude<keyof RiskConfig, 'actif' | 'poids'>;
  label: string;
  help: string;
  step: string;
  min: string;
  max: string;
}[] = [
  { name: 'seuilModere', label: 'Niveau modéré à partir de (score)', help: 'En dessous : risque faible.', step: '1', min: '0', max: '100' },
  { name: 'seuilEleve', label: 'Niveau élevé au-delà de (score)', help: 'Le passage à ce niveau alerte l’enseignant.', step: '1', min: '0', max: '100' },
  { name: 'echelleMoyenne', label: 'Échelle de la moyenne (points)', help: 'Risque nul à seuil + échelle, maximal à seuil − échelle.', step: '0.5', min: '0.5', max: '20' },
  { name: 'echelleTendance', label: 'Baisse maximale (points par évaluation)', help: 'Pente de baisse comptée comme risque maximal.', step: '0.5', min: '0.5', max: '20' },
  { name: 'tendanceDernieres', label: 'Évaluations prises pour la tendance', help: 'Les N dernières notes publiées.', step: '1', min: '2', max: '20' },
  { name: 'echelleClasse', label: 'Écart maximal à la classe (points)', help: 'Écart sous la moyenne des autres étudiants compté comme risque maximal.', step: '0.5', min: '0.5', max: '20' },
  { name: 'echelleMatieres', label: 'Matières en danger (maximum)', help: 'Nombre de matières sous le seuil compté comme risque maximal.', step: '1', min: '1', max: '20' },
  { name: 'echelleAssiduite', label: 'Taux d’absence maximal (0 à 1)', help: 'Ex. 0,25 = 25 % d’absences.', step: '0.05', min: '0.05', max: '1' },
  { name: 'poidsRetard', label: 'Poids d’un retard (0 à 1)', help: 'Un retard compte pour cette fraction d’absence.', step: '0.1', min: '0', max: '1' },
  { name: 'semainesReference', label: 'Semaines de référence', help: 'Sert à estimer le nombre de séances tenues (le module présence n’enregistre que les absences).', step: '1', min: '1', max: '30' },
];

const LMD_TOGGLES: { name: 'compensationIntraUE' | 'compensationInterUE' | 'capitalisation'; label: string; help: string }[] = [
  { name: 'compensationIntraUE', label: 'Compensation dans une UE', help: 'Une UE est validée si sa moyenne atteint le seuil, même avec une matière en dessous.' },
  { name: 'compensationInterUE', label: 'Compensation entre UE', help: 'Le semestre est admis si sa moyenne atteint le seuil et qu’aucune UE n’est sous la note minimale.' },
  { name: 'capitalisation', label: 'Capitalisation des crédits', help: 'Une UE validée garde ses crédits même si le semestre n’est pas admis.' },
];

const LMD_FIELDS: {
  name: 'seuilValidation' | 'noteMinUE' | 'fourchetteBasse' | 'fourchetteHaute' | 'pointsJuryMax';
  label: string;
  help: string;
  step: string;
  max: string;
}[] = [
  { name: 'seuilValidation', label: 'Seuil de validation', help: 'Moyenne requise pour valider une UE ou le semestre.', step: '0.25', max: '20' },
  { name: 'noteMinUE', label: 'Note minimale d’UE (éliminatoire)', help: 'Sous cette moyenne, une UE ne peut pas être compensée.', step: '0.25', max: '20' },
  { name: 'pointsJuryMax', label: 'Points de jury maximum', help: 'Points que le jury peut ajouter à la moyenne du semestre.', step: '0.05', max: '5' },
  { name: 'fourchetteBasse', label: 'Cas limite : à partir de', help: 'Début de la fourchette mise en évidence pour le jury.', step: '0.05', max: '20' },
  { name: 'fourchetteHaute', label: 'Cas limite : jusqu’à (exclu)', help: 'Fin de la fourchette (par défaut 10).', step: '0.05', max: '20' },
];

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
          <div className="border-b border-slate-100 pb-3 space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-slate-800">Détection d’anomalies de saisie</h2>
            <p className="text-[11px] text-slate-500">
              Avant chaque publication, les notes suspectes sont signalées à l’enseignant, qui doit les confirmer.
            </p>
          </div>
          <label htmlFor="anomalies_actif" className="flex items-center gap-3 text-xs font-semibold text-slate-700">
            <input
              id="anomalies_actif"
              name="anomalies_actif"
              type="checkbox"
              defaultChecked={config.anomalies.actif}
              className="w-4 h-4 accent-[#03c9d7]"
            />
            Analyser les lots avant publication
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {ANOMALY_FIELDS.map((f) => (
              <label key={f.name} className="block" htmlFor={`anomalies_${f.name}`}>
                <span className="block text-xs font-semibold text-slate-700 mb-1">{f.label}</span>
                <input
                  id={`anomalies_${f.name}`}
                  name={`anomalies_${f.name}`}
                  type="number"
                  step={f.step}
                  min={f.min}
                  max={f.max}
                  required
                  defaultValue={config.anomalies[f.name] as number}
                  className={inputCls}
                />
                <span className="block text-[11px] text-slate-500 mt-1">{f.help}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3 space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-slate-800">Score de risque d’échec</h2>
            <p className="text-[11px] text-slate-500">
              Score de 0 à 100 recalculé à chaque publication. Un facteur sans données est ignoré et son poids est
              réparti sur les autres.
            </p>
          </div>
          <label htmlFor="risque_actif" className="flex items-center gap-3 text-xs font-semibold text-slate-700">
            <input
              id="risque_actif"
              name="risque_actif"
              type="checkbox"
              defaultChecked={config.risque.actif}
              className="w-4 h-4 accent-[#03c9d7]"
            />
            Calculer le score de risque
          </label>
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">Poids des facteurs (relatifs)</span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {RISK_WEIGHTS.map((w) => (
                <label key={w.name} htmlFor={`risque_poids_${w.name}`} className="block">
                  <span className="block text-[11px] text-slate-600 mb-1">{w.label}</span>
                  <input
                    id={`risque_poids_${w.name}`}
                    name={`risque_poids_${w.name}`}
                    type="number"
                    step="0.05"
                    min="0"
                    max="10"
                    required
                    defaultValue={config.risque.poids[w.name]}
                    className={inputCls}
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {RISK_FIELDS.map((f) => (
              <label key={f.name} className="block" htmlFor={`risque_${f.name}`}>
                <span className="block text-xs font-semibold text-slate-700 mb-1">{f.label}</span>
                <input
                  id={`risque_${f.name}`}
                  name={`risque_${f.name}`}
                  type="number"
                  step={f.step}
                  min={f.min}
                  max={f.max}
                  required
                  defaultValue={config.risque[f.name]}
                  className={inputCls}
                />
                <span className="block text-[11px] text-slate-500 mt-1">{f.help}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <div className="border-b border-slate-100 pb-3 space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-slate-800">Règles de délibération (LMD)</h2>
            <p className="text-[11px] text-slate-500">
              Utilisées par la vue jury : moyenne d’UE pondérée par les coefficients, moyenne du semestre pondérée par
              les crédits des UE.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {LMD_TOGGLES.map((t) => (
              <label key={t.name} htmlFor={`lmd_${t.name}`} className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50/60 cursor-pointer">
                <input
                  id={`lmd_${t.name}`}
                  name={`lmd_${t.name}`}
                  type="checkbox"
                  defaultChecked={config.lmd[t.name]}
                  className="mt-0.5 w-4 h-4 accent-[#03c9d7]"
                />
                <span>
                  <span className="block text-xs font-bold text-slate-800">{t.label}</span>
                  <span className="block text-[11px] text-slate-500">{t.help}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {LMD_FIELDS.map((f) => (
              <label key={f.name} className="block" htmlFor={`lmd_${f.name}`}>
                <span className="block text-xs font-semibold text-slate-700 mb-1">{f.label}</span>
                <input
                  id={`lmd_${f.name}`}
                  name={`lmd_${f.name}`}
                  type="number"
                  step={f.step}
                  min="0"
                  max={f.max}
                  required
                  defaultValue={config.lmd[f.name]}
                  className={inputCls}
                />
                <span className="block text-[11px] text-slate-500 mt-1">{f.help}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-slate-800 border-b border-slate-100 pb-3">Session de rattrapage</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label htmlFor="rattrapage_sessionOuverte" className="flex items-start gap-3 text-xs text-slate-700">
              <input
                id="rattrapage_sessionOuverte"
                name="rattrapage_sessionOuverte"
                type="checkbox"
                defaultChecked={config.rattrapage.sessionOuverte}
                className="mt-0.5 w-4 h-4 accent-[#03c9d7]"
              />
              <span>
                <span className="block font-semibold">Session de rattrapage ouverte</span>
                <span className="block text-[11px] text-slate-500">
                  Les enseignants saisissent les notes de rattrapage et le simulateur des étudiants passe en mode
                  rattrapage.
                </span>
              </span>
            </label>
            <label htmlFor="rattrapage_regle" className="block">
              <span className="block text-xs font-semibold text-slate-700 mb-1">Règle de calcul</span>
              <select id="rattrapage_regle" name="rattrapage_regle" defaultValue={config.rattrapage.regle} className={inputCls}>
                <option value="remplace">La note de rattrapage remplace l’examen</option>
                <option value="maximum">La meilleure des deux notes est retenue</option>
              </select>
            </label>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-slate-800 border-b border-slate-100 pb-3">Analytique étudiant</h2>
          <label htmlFor="analytique_tailleMinQuartile" className="block sm:max-w-xs">
            <span className="block text-xs font-semibold text-slate-700 mb-1">Taille minimale de classe pour le quartile</span>
            <input
              id="analytique_tailleMinQuartile"
              name="analytique_tailleMinQuartile"
              type="number"
              min="4"
              max="500"
              step="1"
              required
              defaultValue={config.analytique.tailleMinQuartile}
              className={inputCls}
            />
            <span className="block text-[11px] text-slate-500 mt-1">
              En dessous, le positionnement est masqué : dans une petite classe, il révélerait les notes des autres.
            </span>
          </label>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-sm sm:text-base font-bold text-slate-800 border-b border-slate-100 pb-3">Réclamations</h2>
          <label htmlFor="reclamations_motifMin" className="block sm:max-w-xs">
            <span className="block text-xs font-semibold text-slate-700 mb-1">Longueur minimale du motif (caractères)</span>
            <input
              id="reclamations_motifMin"
              name="reclamations_motifMin"
              type="number"
              min="0"
              max="500"
              step="1"
              required
              defaultValue={config.reclamations.motifMin}
              className={inputCls}
            />
            <span className="block text-[11px] text-slate-500 mt-1">L’étudiant doit expliquer sa réclamation.</span>
          </label>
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
