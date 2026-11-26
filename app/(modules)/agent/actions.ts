'use server';

import { revalidatePath } from 'next/cache';
import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { AgentConfig, AgentConfigValues, AGENT_RULES, AgentRule } from '@/models/AgentConfig';
import { invalidateAgentConfigCache, validateAgentConfig } from '@/lib/agent-config';
import { sendCriticalDigest } from '@/lib/digest';

export interface AgentConfigFormState {
  status: 'idle' | 'success' | 'error';
  message: string;
  errors: string[];
}

const num = (fd: FormData, k: string) => Number(String(fd.get(k) ?? '').replace(',', '.'));

export async function saveAgentConfigAction(
  _prev: AgentConfigFormState,
  formData: FormData
): Promise<AgentConfigFormState> {
  await requireAuth(['admin']);
  await connectToDatabase();

  const regles = Object.fromEntries(AGENT_RULES.map((r) => [r, formData.get(`regle_${r}`) === 'on'])) as Record<
    AgentRule,
    boolean
  >;
  const values: AgentConfigValues = {
    seuilInsuffisant: num(formData, 'seuilInsuffisant'),
    seuilCritique: num(formData, 'seuilCritique'),
    seuilBaisse: num(formData, 'seuilBaisse'),
    seuilExcellence: num(formData, 'seuilExcellence'),
    regles,
    digestActif: formData.get('digestActif') === 'on',
    digestHeure: num(formData, 'digestHeure'),
    anomalies: {
      actif: formData.get('anomalies_actif') === 'on',
      ecartTypeMax: num(formData, 'anomalies_ecartTypeMax'),
      minNotesEcartType: num(formData, 'anomalies_minNotesEcartType'),
      ecartTypePlancher: num(formData, 'anomalies_ecartTypePlancher'),
      uniformeMin: num(formData, 'anomalies_uniformeMin'),
      virguleTolerance: num(formData, 'anomalies_virguleTolerance'),
      sautMax: num(formData, 'anomalies_sautMax'),
    },
    risque: {
      actif: formData.get('risque_actif') === 'on',
      poids: {
        moyenne: num(formData, 'risque_poids_moyenne'),
        tendance: num(formData, 'risque_poids_tendance'),
        classe: num(formData, 'risque_poids_classe'),
        matieres: num(formData, 'risque_poids_matieres'),
        assiduite: num(formData, 'risque_poids_assiduite'),
      },
      echelleMoyenne: num(formData, 'risque_echelleMoyenne'),
      echelleTendance: num(formData, 'risque_echelleTendance'),
      tendanceDernieres: num(formData, 'risque_tendanceDernieres'),
      echelleClasse: num(formData, 'risque_echelleClasse'),
      echelleMatieres: num(formData, 'risque_echelleMatieres'),
      echelleAssiduite: num(formData, 'risque_echelleAssiduite'),
      poidsRetard: num(formData, 'risque_poidsRetard'),
      semainesReference: num(formData, 'risque_semainesReference'),
      seuilModere: num(formData, 'risque_seuilModere'),
      seuilEleve: num(formData, 'risque_seuilEleve'),
    },
    reclamations: { motifMin: num(formData, 'reclamations_motifMin') },
    rattrapage: {
      sessionOuverte: formData.get('rattrapage_sessionOuverte') === 'on',
      regle: formData.get('rattrapage_regle') === 'maximum' ? 'maximum' : 'remplace',
    },
    lmd: {
      seuilValidation: num(formData, 'lmd_seuilValidation'),
      compensationIntraUE: formData.get('lmd_compensationIntraUE') === 'on',
      compensationInterUE: formData.get('lmd_compensationInterUE') === 'on',
      noteMinUE: num(formData, 'lmd_noteMinUE'),
      capitalisation: formData.get('lmd_capitalisation') === 'on',
      fourchetteBasse: num(formData, 'lmd_fourchetteBasse'),
      fourchetteHaute: num(formData, 'lmd_fourchetteHaute'),
      pointsJuryMax: num(formData, 'lmd_pointsJuryMax'),
    },
    analytique: { tailleMinQuartile: num(formData, 'analytique_tailleMinQuartile') },
  };

  const check = validateAgentConfig(values);
  if (!check.ok) return { status: 'error', message: 'La configuration n’a pas été enregistrée.', errors: check.errors };

  await AgentConfig.updateOne({ cle: 'default' }, { $set: values }, { upsert: true });
  invalidateAgentConfigCache();
  revalidatePath('/admin/agent');
  return { status: 'success', message: 'Configuration enregistrée. Elle s’applique aux prochaines notes saisies.', errors: [] };
}

export async function sendDigestNowAction(): Promise<AgentConfigFormState> {
  await requireAuth(['admin']);
  const res = await sendCriticalDigest({ force: true });
  revalidatePath('/admin/agent');
  if (res.status === 'disabled') return { status: 'error', message: res.reason, errors: [] };
  return {
    status: res.errors.length ? 'error' : 'success',
    message:
      res.recipients === 0
        ? 'Aucune alerte critique en attente : aucun email envoyé.'
        : `${res.notifications} alerte(s) envoyée(s) à ${res.recipients} destinataire(s).`,
    errors: res.errors,
  };
}
