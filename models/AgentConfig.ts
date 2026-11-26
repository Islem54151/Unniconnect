import mongoose, { Schema, Document, Model } from 'mongoose';
import type { AnomalyConfig } from '@/lib/grade-anomalies';

/** Rules of the grade agent that can be switched on or off by the admin. */
export const AGENT_RULES = [
  'noteFaible',
  'regression',
  'moyenneInsuffisante',
  'rattrapage',
  'excellence',
  'matiereValidee',
  'copieEnseignants',
] as const;
export type AgentRule = (typeof AGENT_RULES)[number];

export interface AgentConfigValues {
  seuilInsuffisant: number;
  seuilCritique: number;
  seuilBaisse: number;
  seuilExcellence: number;
  regles: Record<AgentRule, boolean>;
  digestActif: boolean;
  /** Hour of the day (0–23, server time) when the daily critical-alert email is sent. */
  digestHeure: number;
  anomalies: AnomalyConfig;
}

export const DEFAULT_AGENT_CONFIG: AgentConfigValues = {
  seuilInsuffisant: 10,
  seuilCritique: 7,
  seuilBaisse: 3,
  seuilExcellence: 16,
  regles: {
    noteFaible: true,
    regression: true,
    moyenneInsuffisante: true,
    rattrapage: true,
    excellence: true,
    matiereValidee: true,
    copieEnseignants: true,
  },
  digestActif: true,
  digestHeure: 7,
  anomalies: {
    actif: true,
    ecartTypeMax: 2,
    minNotesEcartType: 5,
    ecartTypePlancher: 1,
    uniformeMin: 3,
    virguleTolerance: 1,
    sautMax: 10,
  },
};

export interface IAgentConfig extends Document, AgentConfigValues {
  /** Always 'default': the collection holds a single document. */
  cle: string;
  digestDernierEnvoi: Date | null;
  updatedAt: Date;
}

const anomaliesShape = Object.fromEntries(
  Object.entries(DEFAULT_AGENT_CONFIG.anomalies).map(([k, v]) => [k, { type: typeof v === 'boolean' ? Boolean : Number, default: v }])
);

const reglesShape = Object.fromEntries(
  AGENT_RULES.map((r) => [r, { type: Boolean, default: DEFAULT_AGENT_CONFIG.regles[r] }])
);

const AgentConfigSchema = new Schema<IAgentConfig>(
  {
    cle: { type: String, default: 'default', unique: true },
    seuilInsuffisant: { type: Number, default: DEFAULT_AGENT_CONFIG.seuilInsuffisant, min: 0, max: 20 },
    seuilCritique: { type: Number, default: DEFAULT_AGENT_CONFIG.seuilCritique, min: 0, max: 20 },
    seuilBaisse: { type: Number, default: DEFAULT_AGENT_CONFIG.seuilBaisse, min: 0.25, max: 20 },
    seuilExcellence: { type: Number, default: DEFAULT_AGENT_CONFIG.seuilExcellence, min: 0, max: 20 },
    regles: { type: new Schema(reglesShape, { _id: false }), default: () => ({}) },
    digestActif: { type: Boolean, default: DEFAULT_AGENT_CONFIG.digestActif },
    digestHeure: { type: Number, default: DEFAULT_AGENT_CONFIG.digestHeure, min: 0, max: 23 },
    anomalies: { type: new Schema(anomaliesShape, { _id: false }), default: () => ({}) },
    digestDernierEnvoi: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AgentConfig: Model<IAgentConfig> =
  mongoose.models.AgentConfig || mongoose.model<IAgentConfig>('AgentConfig', AgentConfigSchema);
export default AgentConfig;
