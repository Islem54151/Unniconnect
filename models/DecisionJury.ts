import mongoose, { Schema, Document, Model } from 'mongoose';
import type { Decision } from '@/lib/lmd';

interface DecisionEntry {
  decision: Decision;
  pointsJury: number;
  moyenne: number | null;
  moyenneFinale: number | null;
  creditsAcquis: number;
  motif: string;
  auteur: mongoose.Types.ObjectId;
  date: Date;
}

/** Jury decision for a student and a semester, with the history of every change. */
export interface IDecisionJury extends Document {
  etudiant: mongoose.Types.ObjectId;
  semestre: string;
  decision: Decision;
  pointsJury: number;
  moyenne: number | null;
  moyenneFinale: number | null;
  creditsAcquis: number;
  creditsTotal: number;
  historique: DecisionEntry[];
  updatedAt: Date;
}

const EntrySchema = new Schema<DecisionEntry>(
  {
    decision: { type: String, enum: ['admis', 'admis_compensation', 'rattrapage', 'ajourne'], required: true },
    pointsJury: { type: Number, default: 0 },
    moyenne: { type: Number, default: null },
    moyenneFinale: { type: Number, default: null },
    creditsAcquis: { type: Number, default: 0 },
    motif: { type: String, default: '' },
    auteur: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, default: Date.now },
  },
  { _id: false }
);

const DecisionJurySchema = new Schema<IDecisionJury>(
  {
    etudiant: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    semestre: { type: String, required: true },
    decision: { type: String, enum: ['admis', 'admis_compensation', 'rattrapage', 'ajourne'], required: true },
    pointsJury: { type: Number, default: 0, min: 0 },
    moyenne: { type: Number, default: null },
    moyenneFinale: { type: Number, default: null },
    creditsAcquis: { type: Number, default: 0 },
    creditsTotal: { type: Number, default: 0 },
    historique: { type: [EntrySchema], default: [] },
  },
  { timestamps: true }
);

DecisionJurySchema.index({ etudiant: 1, semestre: 1 }, { unique: true });

export const DecisionJury: Model<IDecisionJury> =
  mongoose.models.DecisionJury || mongoose.model<IDecisionJury>('DecisionJury', DecisionJurySchema);
export default DecisionJury;
