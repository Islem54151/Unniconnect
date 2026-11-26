import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { Matiere } from '@/models/Matiere';
import { Note } from '@/models/Note';
import { effectiveStatut } from '@/lib/grade-status';
import { evaluationLabel, evaluationsOf } from '@/lib/grade-utils';
import DeliberationManager, { type DelibMatiere, type DelibNote } from '@/components/modules/DeliberationManager';
import { Gavel } from 'lucide-react';

export default async function AdminNotesPage() {
  await requireAuth(['admin']);
  await connectToDatabase();

  const [matieres, notes] = await Promise.all([
    Matiere.find().sort({ semestre: 1, code: 1 }).lean(),
    Note.find().populate('etudiant', 'nom').sort({ type: 1 }).lean(),
  ]);

  const delibNotes: DelibNote[] = notes
    .map((n) => ({
      id: String(n._id),
      matiereId: String(n.matiere),
      etudiant: (n.etudiant as unknown as { nom?: string } | null)?.nom ?? 'Étudiant supprimé',
      type: evaluationLabel(n.evaluation || n.type, evaluationsOf(matieres.find((m) => String(m._id) === String(n.matiere)))),
      absence: n.absence ?? null,
      valeur: n.valeur,
      statut: effectiveStatut(n.statut),
    }))
    .sort((a, b) => a.etudiant.localeCompare(b.etudiant, 'fr') || a.type.localeCompare(b.type));

  const delibMatieres: DelibMatiere[] = matieres.map((m) => {
    const own = delibNotes.filter((n) => n.matiereId === String(m._id));
    return {
      id: String(m._id),
      nom: m.nom,
      code: m.code,
      semestre: m.semestre,
      verrouillee: Boolean(m.verrouillee),
      brouillons: own.filter((n) => n.statut === 'brouillon').length,
      publiees: own.filter((n) => n.statut === 'publiee').length,
      verrouillees: own.filter((n) => n.statut === 'verrouillee').length,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <Gavel className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">Notes & Verrouillage</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Après délibération, verrouillez une matière ou un semestre. Une note verrouillée ne peut plus être modifiée
            que par l’administration, avec un motif conservé dans l’historique.
          </p>
        </div>
      </div>
      <DeliberationManager matieres={delibMatieres} notes={delibNotes} />
    </div>
  );
}
