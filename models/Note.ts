import mongoose, { Schema, Document, Model } from 'mongoose';

export type TypeEvaluation = 'DS' | 'TP' | 'examen' | 'rattrapage';
export type StatutNote = 'brouillon' | 'publiee' | 'verrouillee';
export type AbsenceNote = 'ABS' | 'ABJ';
export const STATUTS_NOTE: StatutNote[] = ['brouillon', 'publiee', 'verrouillee'];

/** Filter for grades visible to students. Grades created before the status field existed count as published. */
export const VISIBLE_NOTE_FILTER = { statut: { $ne: 'brouillon' } } as const;

export interface INote extends Document {
  valeur: number;
  type: TypeEvaluation;
  /**
   * Evaluation code within the subject (e.g. 'DS', 'DS2', 'examen', 'rattrapage').
   * Grades created before per-subject evaluations get their type (see lib/migrations.ts).
   */
  evaluation: string;
  /** ABS: absence, counted 0. ABJ: justified absence, excluded from the average. */
  absence: AbsenceNote | null;
  date: Date;
  etudiant: mongoose.Types.ObjectId;
  matiere: mongoose.Types.ObjectId;
  commentaire?: string;
  statut: StatutNote;
  createdAt: Date;
  updatedAt: Date;
}

const NoteSchema = new Schema<INote>(
  {
    valeur: {
      type: Number,
      required: true,
      min: [0, 'La note minimale est 0'],
      max: [20, 'La note maximale est 20'],
    },
    type: {
      type: String,
      enum: ['DS', 'TP', 'examen', 'rattrapage'],
      required: true,
    },
    evaluation: { type: String, trim: true },
    absence: { type: String, enum: ['ABS', 'ABJ', null], default: null },
    date: { type: Date, default: Date.now },
    etudiant: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    matiere: { type: Schema.Types.ObjectId, ref: 'Matiere', required: true },
    commentaire: { type: String, default: '' },
    statut: { type: String, enum: ['brouillon', 'publiee', 'verrouillee'], default: 'publiee', index: true },
  },
  { timestamps: true }
);

NoteSchema.pre('validate', function () {
  if (!this.evaluation) this.evaluation = this.type;
});

// One grade per student, subject and evaluation (several DS per subject are allowed).
NoteSchema.index({ etudiant: 1, matiere: 1, evaluation: 1 }, { unique: true });

export const Note: Model<INote> = mongoose.models.Note || mongoose.model<INote>('Note', NoteSchema);
export default Note;
