import mongoose, { Schema, Document, Model } from 'mongoose';
import type { TypeEvaluation } from './Note';

export type StatutReclamation = 'ouverte' | 'acceptee' | 'rejetee';

export interface IReclamation extends Document {
  note: mongoose.Types.ObjectId;
  etudiant: mongoose.Types.ObjectId;
  matiere: mongoose.Types.ObjectId;
  type: TypeEvaluation;
  evaluation: string;
  /** Grade value when the complaint was opened. */
  valeurContestee: number;
  motif: string;
  statut: StatutReclamation;
  reponse: string;
  /** Corrected value when the complaint is accepted. */
  nouvelleValeur: number | null;
  traiteePar: mongoose.Types.ObjectId | null;
  dateTraitement: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ReclamationSchema = new Schema<IReclamation>(
  {
    note: { type: Schema.Types.ObjectId, ref: 'Note', required: true },
    etudiant: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    matiere: { type: Schema.Types.ObjectId, ref: 'Matiere', required: true, index: true },
    type: { type: String, enum: ['DS', 'TP', 'examen', 'rattrapage'], required: true },
    evaluation: { type: String, default: '' },
    valeurContestee: { type: Number, required: true },
    motif: { type: String, required: true, trim: true },
    statut: { type: String, enum: ['ouverte', 'acceptee', 'rejetee'], default: 'ouverte' },
    reponse: { type: String, default: '' },
    nouvelleValeur: { type: Number, default: null },
    traiteePar: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dateTraitement: { type: Date, default: null },
  },
  { timestamps: true }
);

// At most one open complaint per grade, enforced by the database as well.
ReclamationSchema.index({ note: 1 }, { unique: true, partialFilterExpression: { statut: 'ouverte' } });

export const Reclamation: Model<IReclamation> =
  mongoose.models.Reclamation || mongoose.model<IReclamation>('Reclamation', ReclamationSchema);
export default Reclamation;
