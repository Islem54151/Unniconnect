import mongoose, { Schema, Document, Model } from 'mongoose';
import type { AnomalyConfig } from '@/lib/grade-anomalies';
import type { RiskConfig } from '@/lib/grade-risk';
import type { RattrapageRegle } from '@/lib/grade-utils';
import type { LmdConfig } from '@/lib/lmd';

/** Rules of the grade agent that can be switched on or off by the admin. */
export const AGENT_RULES = [
  'noteFaible',
  'regression',
  'moyenneInsuffisante',
  'rattrapage',
  'excellence',
  'matiereValidee',
  'copieEnseignants',
  'risqueEchec',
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
  risque: RiskConfig;
  reclamations: { motifMin: number };
  /** Resit session: while open, teachers enter resit grades and the simulator switches to resit mode. */
  rattrapage: { sessionOuverte: boolean; regle: RattrapageRegle };
  /** Deliberation rules (LMD), see lib/lmd.ts. */
  lmd: LmdConfig & { pointsJuryMax: number };
  /** Student analytics: the quartile is hidden when the class is smaller (privacy). */
  analytique: { tailleMinQuartile: number };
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
    risqueEchec: true,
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
  risque: {
    actif: true,
    poids: { moyenne: 0.35, tendance: 0.15, classe: 0.15, matieres: 0.15, assiduite: 0.2 },
    echelleMoyenne: 5,
    echelleTendance: 4,
    tendanceDernieres: 4,
    echelleClasse: 5,
    echelleMatieres: 2,
    echelleAssiduite: 0.25,
    poidsRetard: 0.5,
    semainesReference: 8,
    seuilModere: 35,
    seuilEleve: 65,
  },
  reclamations: { motifMin: 10 },
  rattrapage: { sessionOuverte: false, regle: 'remplace' },
  lmd: {
    seuilValidation: 10,
    compensationIntraUE: true,
    compensationInterUE: true,
    noteMinUE: 7,
    capitalisation: true,
    fourchetteBasse: 9.75,
    fourchetteHaute: 10,
    pointsJuryMax: 1,
  },
  analytique: { tailleMinQuartile: 5 },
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

const risqueShape = {
  ...Object.fromEntries(
    Object.entries(DEFAULT_AGENT_CONFIG.risque)
      .filter(([k]) => k !== 'poids')
      .map(([k, v]) => [k, { type: typeof v === 'boolean' ? Boolean : Number, default: v }])
  ),
  poids: {
    type: new Schema(
      Object.fromEntries(Object.entries(DEFAULT_AGENT_CONFIG.risque.poids).map(([k, v]) => [k, { type: Number, default: v }])),
      { _id: false }
    ),
    default: () => ({}),
  },
};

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
    risque: { type: new Schema(risqueShape, { _id: false }), default: () => ({}) },
    reclamations: {
      type: new Schema({ motifMin: { type: Number, default: DEFAULT_AGENT_CONFIG.reclamations.motifMin } }, { _id: false }),
      default: () => ({}),
    },
    rattrapage: {
      type: new Schema(
        {
          sessionOuverte: { type: Boolean, default: false },
          regle: { type: String, enum: ['remplace', 'maximum'], default: 'remplace' },
        },
        { _id: false }
      ),
      default: () => ({}),
    },
    analytique: {
      type: new Schema(
        { tailleMinQuartile: { type: Number, default: DEFAULT_AGENT_CONFIG.analytique.tailleMinQuartile } },
        { _id: false }
      ),
      default: () => ({}),
    },
    lmd: {
      type: new Schema(
        Object.fromEntries(
          Object.entries(DEFAULT_AGENT_CONFIG.lmd).map(([k, v]) => [k, { type: typeof v === 'boolean' ? Boolean : Number, default: v }])
        ),
        { _id: false }
      ),
      default: () => ({}),
    },
    digestDernierEnvoi: { type: Date, default: null },
  },
  { timestamps: true }
);

export const AgentConfig: Model<IAgentConfig> =
  mongoose.models.AgentConfig || mongoose.model<IAgentConfig>('AgentConfig', AgentConfigSchema);
export default AgentConfig;
