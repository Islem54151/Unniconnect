import connectToDatabase from './mongodb';
import { AgentConfig, AgentConfigValues, AGENT_RULES, DEFAULT_AGENT_CONFIG } from '@/models/AgentConfig';
import { validateAnomalyConfig } from './grade-anomalies';
import { validateRiskConfig } from './grade-risk';
import { validateLmdConfig } from './lmd';

const CACHE_MS = 30_000;
let cache: { value: AgentConfigValues; at: number } | null = null;

function toValues(doc: Partial<AgentConfigValues> | null | undefined): AgentConfigValues {
  const regles = { ...DEFAULT_AGENT_CONFIG.regles };
  for (const r of AGENT_RULES) {
    const v = doc?.regles?.[r];
    if (typeof v === 'boolean') regles[r] = v;
  }
  return {
    seuilInsuffisant: doc?.seuilInsuffisant ?? DEFAULT_AGENT_CONFIG.seuilInsuffisant,
    seuilCritique: doc?.seuilCritique ?? DEFAULT_AGENT_CONFIG.seuilCritique,
    seuilBaisse: doc?.seuilBaisse ?? DEFAULT_AGENT_CONFIG.seuilBaisse,
    seuilExcellence: doc?.seuilExcellence ?? DEFAULT_AGENT_CONFIG.seuilExcellence,
    regles,
    digestActif: doc?.digestActif ?? DEFAULT_AGENT_CONFIG.digestActif,
    digestHeure: doc?.digestHeure ?? DEFAULT_AGENT_CONFIG.digestHeure,
    anomalies: { ...DEFAULT_AGENT_CONFIG.anomalies, ...(doc?.anomalies ?? {}) },
    risque: {
      ...DEFAULT_AGENT_CONFIG.risque,
      ...(doc?.risque ?? {}),
      poids: { ...DEFAULT_AGENT_CONFIG.risque.poids, ...(doc?.risque?.poids ?? {}) },
    },
    reclamations: { ...DEFAULT_AGENT_CONFIG.reclamations, ...(doc?.reclamations ?? {}) },
    rattrapage: { ...DEFAULT_AGENT_CONFIG.rattrapage, ...(doc?.rattrapage ?? {}) },
    lmd: { ...DEFAULT_AGENT_CONFIG.lmd, ...(doc?.lmd ?? {}) },
    analytique: { ...DEFAULT_AGENT_CONFIG.analytique, ...(doc?.analytique ?? {}) },
  };
}

/** Reads the agent configuration (single document, created with defaults on first access). Cached 30 s. */
export async function getAgentConfig(options: { fresh?: boolean } = {}): Promise<AgentConfigValues> {
  if (!options.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  await connectToDatabase();
  const doc = await AgentConfig.findOneAndUpdate(
    { cle: 'default' },
    { $setOnInsert: { cle: 'default' } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  ).lean();
  const value = toValues(doc as Partial<AgentConfigValues> | null);
  cache = { value, at: Date.now() };
  return value;
}

export function invalidateAgentConfigCache() {
  cache = null;
}

export interface AgentConfigValidation {
  ok: boolean;
  errors: string[];
}

/** Business validation of thresholds before saving. */
export function validateAgentConfig(v: AgentConfigValues): AgentConfigValidation {
  const errors: string[] = [];
  const inRange = (n: number) => Number.isFinite(n) && n >= 0 && n <= 20;
  if (!inRange(v.seuilInsuffisant)) errors.push('Le seuil « note insuffisante » doit être entre 0 et 20.');
  if (!inRange(v.seuilCritique)) errors.push('Le seuil « note critique » doit être entre 0 et 20.');
  if (!inRange(v.seuilExcellence)) errors.push('Le seuil « excellence » doit être entre 0 et 20.');
  if (!(Number.isFinite(v.seuilBaisse) && v.seuilBaisse > 0 && v.seuilBaisse <= 20)) {
    errors.push('Le seuil de baisse doit être strictement positif et au plus 20.');
  }
  if (v.seuilCritique > v.seuilInsuffisant) {
    errors.push('Le seuil critique doit être inférieur ou égal au seuil « note insuffisante ».');
  }
  if (v.seuilExcellence <= v.seuilInsuffisant) {
    errors.push('Le seuil d’excellence doit être supérieur au seuil « note insuffisante ».');
  }
  if (!(Number.isInteger(v.digestHeure) && v.digestHeure >= 0 && v.digestHeure <= 23)) {
    errors.push('L’heure d’envoi de l’email doit être un entier entre 0 et 23.');
  }
  errors.push(...validateAnomalyConfig(v.anomalies));
  errors.push(...validateRiskConfig(v.risque));
  if (!(Number.isInteger(v.reclamations.motifMin) && v.reclamations.motifMin >= 0 && v.reclamations.motifMin <= 500)) {
    errors.push('La longueur minimale du motif de réclamation doit être un entier entre 0 et 500.');
  }
  if (!['remplace', 'maximum'].includes(v.rattrapage.regle)) errors.push('Règle de rattrapage inconnue.');
  errors.push(...validateLmdConfig(v.lmd));
  if (!(v.lmd.pointsJuryMax >= 0 && v.lmd.pointsJuryMax <= 5)) errors.push('Le maximum de points de jury doit être entre 0 et 5.');
  if (!(Number.isInteger(v.analytique.tailleMinQuartile) && v.analytique.tailleMinQuartile >= 4)) {
    errors.push('La taille minimale de classe pour le quartile doit être un entier ≥ 4.');
  }
  return { ok: errors.length === 0, errors };
}
