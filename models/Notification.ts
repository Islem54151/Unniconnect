import mongoose, { Schema, Document, Model } from 'mongoose';

export type NotificationType =
  | 'note_faible'
  | 'moyenne_insuffisante'
  | 'regression'
  | 'rattrapage'
  | 'excellence'
  | 'matiere_validee'
  | 'alerte_enseignant'
  | 'risque_echec'
  | 'reclamation';

export type NotificationGravite = 'info' | 'succes' | 'avertissement' | 'critique';

export interface INotification extends Document {
  destinataire: mongoose.Types.ObjectId;
  type: NotificationType;
  gravite: NotificationGravite;
  titre: string;
  message: string;
  lien?: string;
  lu: boolean;
  etudiant?: mongoose.Types.ObjectId;
  matiere?: mongoose.Types.ObjectId;
  /** Unique key so the agent never sends the same alert twice for the same event. */
  dedupeKey: string;
  /** Set when the notification was included in a daily email digest (null = never emailed). */
  emailEnvoyeLe: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    destinataire: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: [
        'note_faible',
        'moyenne_insuffisante',
        'regression',
        'rattrapage',
        'excellence',
        'matiere_validee',
        'alerte_enseignant',
        'risque_echec',
        'reclamation',
      ],
      required: true,
    },
    gravite: {
      type: String,
      enum: ['info', 'succes', 'avertissement', 'critique'],
      default: 'info',
    },
    titre: { type: String, required: true },
    message: { type: String, required: true },
    lien: { type: String, default: '' },
    lu: { type: Boolean, default: false },
    etudiant: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    matiere: { type: Schema.Types.ObjectId, ref: 'Matiere', default: null },
    dedupeKey: { type: String, required: true, unique: true },
    emailEnvoyeLe: { type: Date, default: null },
  },
  { timestamps: true }
);

NotificationSchema.index({ destinataire: 1, lu: 1, createdAt: -1 });

export const Notification: Model<INotification> =
  mongoose.models.Notification || mongoose.model<INotification>('Notification', NotificationSchema);
export default Notification;
