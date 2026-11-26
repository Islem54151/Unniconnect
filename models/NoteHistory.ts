import mongoose, { Schema, Document, Model } from 'mongoose';
import type { StatutNote, TypeEvaluation } from './Note';

export type ActionHistorique = 'creation' | 'modification' | 'suppression' | 'statut';

export interface INoteHistory extends Document {
  noteId: mongoose.Types.ObjectId;
  /** Kept on each entry so the history stays readable after the grade is deleted. */
  etudiant: mongoose.Types.ObjectId;
  matiere: mongoose.Types.ObjectId;
  type: TypeEvaluation;
  action: ActionHistorique;
  ancienneValeur: number | null;
  nouvelleValeur: number | null;
  ancienStatut: StatutNote | null;
  nouveauStatut: StatutNote | null;
  auteur: mongoose.Types.ObjectId;
  date: Date;
  motif: string;
}

const NoteHistorySchema = new Schema<INoteHistory>({
  noteId: { type: Schema.Types.ObjectId, required: true, index: true },
  etudiant: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  matiere: { type: Schema.Types.ObjectId, ref: 'Matiere', required: true },
  type: { type: String, enum: ['DS', 'TP', 'examen'], required: true },
  action: { type: String, enum: ['creation', 'modification', 'suppression', 'statut'], required: true },
  ancienneValeur: { type: Number, default: null },
  nouvelleValeur: { type: Number, default: null },
  ancienStatut: { type: String, enum: ['brouillon', 'publiee', 'verrouillee', null], default: null },
  nouveauStatut: { type: String, enum: ['brouillon', 'publiee', 'verrouillee', null], default: null },
  auteur: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: Date, default: Date.now },
  motif: { type: String, default: '' },
});

NoteHistorySchema.index({ noteId: 1, date: -1 });

export const NoteHistory: Model<INoteHistory> =
  mongoose.models.NoteHistory || mongoose.model<INoteHistory>('NoteHistory', NoteHistorySchema);
export default NoteHistory;
