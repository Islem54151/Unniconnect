import mongoose, { Schema, Document, Model } from 'mongoose';
import type { RiskFactor, RiskLevel } from '@/lib/grade-risk';

/** Last failure-risk score of a student, per subject (matiere) or overall (matiere = null). */
export interface IRiskScore extends Document {
  etudiant: mongoose.Types.ObjectId;
  matiere: mongoose.Types.ObjectId | null;
  score: number;
  niveau: RiskLevel;
  facteurs: RiskFactor[];
  /** Number of times the score entered the "élevé" level (used to alert once per transition). */
  entreesEleve: number;
  updatedAt: Date;
}

const RiskScoreSchema = new Schema<IRiskScore>(
  {
    etudiant: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    matiere: { type: Schema.Types.ObjectId, ref: 'Matiere', default: null },
    score: { type: Number, required: true, min: 0, max: 100 },
    niveau: { type: String, enum: ['faible', 'modere', 'eleve'], required: true },
    facteurs: {
      type: [
        new Schema<RiskFactor>(
          {
            cle: { type: String, required: true },
            libelle: { type: String, required: true },
            valeur: { type: Number, required: true },
            poids: { type: Number, required: true },
            contribution: { type: Number, required: true },
            detail: { type: String, default: '' },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    entreesEleve: { type: Number, default: 0 },
  },
  { timestamps: true }
);

RiskScoreSchema.index({ etudiant: 1, matiere: 1 }, { unique: true });

export const RiskScore: Model<IRiskScore> =
  mongoose.models.RiskScore || mongoose.model<IRiskScore>('RiskScore', RiskScoreSchema);
export default RiskScore;
