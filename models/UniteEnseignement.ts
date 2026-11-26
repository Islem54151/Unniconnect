import mongoose, { Schema, Document, Model } from 'mongoose';

/** Teaching unit (UE). Subjects point to it through Matiere.ue. */
export interface IUniteEnseignement extends Document {
  code: string;
  nom: string;
  semestre: string;
  filiere: mongoose.Types.ObjectId;
  /** ECTS credits of the UE (weight of the UE in the semester average). */
  credits: number;
  createdAt: Date;
  updatedAt: Date;
}

const UniteEnseignementSchema = new Schema<IUniteEnseignement>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    nom: { type: String, required: true, trim: true },
    semestre: { type: String, required: true, default: 'S1' },
    filiere: { type: Schema.Types.ObjectId, ref: 'Filiere', required: true },
    credits: { type: Number, required: true, min: 1 },
  },
  { timestamps: true }
);

export const UniteEnseignement: Model<IUniteEnseignement> =
  mongoose.models.UniteEnseignement || mongoose.model<IUniteEnseignement>('UniteEnseignement', UniteEnseignementSchema);
export default UniteEnseignement;
