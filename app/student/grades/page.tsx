import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { User } from '@/models/User';
import { Note, VISIBLE_NOTE_FILTER } from '@/models/Note';
import { Matiere } from '@/models/Matiere';
import GradeReportView from '@/components/modules/GradeReportView';
import GradeSimulator from '@/components/modules/GradeSimulator';
import OfficialTranscripts from '@/components/modules/OfficialTranscripts';
import { semestersOf } from '@/lib/releve';
import StudentReclamations, {
  type EligibleNote,
  type StudentReclamationItem,
} from '@/components/modules/StudentReclamations';
import { Reclamation } from '@/models/Reclamation';
import { getAgentConfig } from '@/lib/agent-config';
import { effectiveStatut } from '@/lib/grade-status';
import {
  PASS_MARK,
  codeOf,
  computeSubjectAverage,
  evaluationLabel,
  evaluationsOf,
  formatGrade,
  mentionFor,
} from '@/lib/grade-utils';
import type { EvaluationDef } from '@/lib/grade-utils';

/** Subject populated on a grade or a complaint. */
type PopulatedMatiere = { _id: { toString(): string }; nom?: string; evaluations?: EvaluationDef[] } | null;
const matiereOf = (doc: { matiere: unknown }) => doc.matiere as PopulatedMatiere;

export default async function StudentGradesPage() {
  const session = await requireAuth(['student']);
  await connectToDatabase();

  const user = await User.findById(session.id).populate('groupe');
  const userGroup = user?.groupe as unknown as { nom?: string } | null;

  const [notes, allMatieres, config] = await Promise.all([
    Note.find({ etudiant: session.id, ...VISIBLE_NOTE_FILTER }).populate('matiere'),
    Matiere.find().sort({ code: 1 }),
    getAgentConfig(),
  ]);
  const calc = { rattrapage: config.rattrapage.regle };

  // Each subject is computed with its own evaluation scheme (lib/grade-utils.ts).
  const matieresSummaries = allMatieres.map((m) => {
    const evaluations = evaluationsOf(m).map((e) => ({ code: e.code, type: e.type, libelle: e.libelle, poids: e.poids }));
    const subjectNotes = notes
      .filter((n) => matiereOf(n)?._id?.toString() === m._id.toString())
      .map((n) => ({
        type: n.type,
        evaluation: codeOf(n),
        valeur: n.valeur,
        absence: n.absence ?? null,
        commentaire: n.commentaire,
      }));
    const moyenne = computeSubjectAverage(subjectNotes, evaluations, calc);
    const moyenneMatiere = moyenne ?? 0;

    return {
      _id: m._id.toString(),
      nom: m.nom,
      code: m.code,
      coefficient: m.coefficient,
      credits: m.credits,
      evaluations,
      notes: subjectNotes,
      moyenneMatiere: Number(moyenneMatiere.toFixed(2)),
      valide: moyenne !== null && moyenne >= PASS_MARK,
    };
  });

  let totalWeightedGeneral = 0;
  let totalCoefficientsGeneral = 0;
  let totalCreditsAcquis = 0;
  let totalCreditsRequis = 0;

  matieresSummaries.forEach((m) => {
    totalCreditsRequis += m.credits;
    if (m.valide) totalCreditsAcquis += m.credits;
    // Subjects with no grade yet are not counted as 0 in the general average.
    if (m.notes.length === 0) return;
    totalWeightedGeneral += m.moyenneMatiere * m.coefficient;
    totalCoefficientsGeneral += m.coefficient;
  });

  const moyenneGenerale = totalCoefficientsGeneral > 0 ? totalWeightedGeneral / totalCoefficientsGeneral : 0;
  const mention = mentionFor(moyenneGenerale);
  const labelOf = (n: { matiere: unknown; evaluation?: string; type: string }) =>
    evaluationLabel(n.evaluation || n.type, evaluationsOf(matiereOf(n)));

  // Complaints: published grades that are not locked and have no open complaint can be contested.
  const reclamationDocs = await Reclamation.find({ etudiant: session.id })
    .populate('matiere', 'nom evaluations')
    .sort({ createdAt: -1 })
    .lean();
  const openNoteIds = new Set(reclamationDocs.filter((r) => r.statut === 'ouverte').map((r) => String(r.note)));
  const eligibles: EligibleNote[] = notes
    .filter((n) => effectiveStatut(n.statut) === 'publiee' && !openNoteIds.has(n._id.toString()))
    .map((n) => ({
      noteId: n._id.toString(),
      label: `${matiereOf(n)?.nom ?? 'Matière'} • ${labelOf(n)} • ${formatGrade(n)}`,
    }));
  const reclamations: StudentReclamationItem[] = reclamationDocs.map((r) => ({
    id: String(r._id),
    matiere: (r.matiere as unknown as { nom?: string })?.nom ?? 'Matière',
    type: labelOf(r),
    valeurContestee: r.valeurContestee,
    motif: r.motif,
    statut: r.statut,
    reponse: r.reponse,
    nouvelleValeur: r.nouvelleValeur,
    createdAt: new Date(r.createdAt).toISOString(),
  }));

  return (
    <div className="space-y-6">
      <GradeReportView
        studentName={user?.nom || session.nom}
        studentEmail={user?.email || session.email}
        groupName={userGroup?.nom ?? 'GL-4A'}
        matieres={matieresSummaries}
        moyenneGenerale={Number(moyenneGenerale.toFixed(2))}
        mention={mention}
        totalCreditsAcquis={totalCreditsAcquis}
        totalCreditsRequis={totalCreditsRequis}
      />
      <OfficialTranscripts semestres={await semestersOf(session.id)} />
      <GradeSimulator
        matieres={matieresSummaries}
        rattrapage={config.rattrapage}
        seuil={PASS_MARK}
      />
      <StudentReclamations eligibles={eligibles} reclamations={reclamations} motifMin={config.reclamations.motifMin} />
    </div>
  );
}
