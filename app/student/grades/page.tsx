import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { User } from '@/models/User';
import { Note, VISIBLE_NOTE_FILTER } from '@/models/Note';
import { Matiere } from '@/models/Matiere';
import GradeReportView from '@/components/modules/GradeReportView';
import GradeSimulator from '@/components/modules/GradeSimulator';
import OfficialTranscripts from '@/components/modules/OfficialTranscripts';
import { semestersOf } from '@/lib/releve';
import { studentLmd } from '@/lib/jury';
import { DECISION_LABELS } from '@/lib/lmd';
import RevisionPlan from '@/components/modules/RevisionPlan';
import StudentProgress from '@/components/modules/StudentProgress';
import { progression, quartileOf, revisionPlan } from '@/lib/grade-analytics';
import type { Quartile } from '@/lib/grade-analytics';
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

  let moyenneGenerale = totalCoefficientsGeneral > 0 ? totalWeightedGeneral / totalCoefficientsGeneral : 0;

  // Official figures: same LMD calculation as the jury view (UE averages weighted by their credits,
  // jury points, compensation, capitalisation), so the transcript, the PDF and the jury agree.
  const lmd = await studentLmd(session.id);
  let decision: { label: string; admis: boolean } | null = null;
  const compensees = new Set<string>();
  if (lmd.length > 0) {
    let s = 0;
    let w = 0;
    totalCreditsAcquis = 0;
    totalCreditsRequis = 0;
    for (const { row } of lmd) {
      totalCreditsAcquis += row.result.creditsAcquis;
      totalCreditsRequis += row.result.creditsTotal;
      if (row.result.moyenneFinale !== null) {
        s += row.result.moyenneFinale * row.result.creditsTotal;
        w += row.result.creditsTotal;
      }
      for (const ue of row.result.ues) {
        if (ue.statut === 'compensee' || ue.statut === 'validee') {
          ue.matieres.filter((m) => m.moyenne !== null && m.moyenne < config.lmd.seuilValidation).forEach((m) => compensees.add(m.matiereId));
        }
      }
    }
    if (w > 0) moyenneGenerale = s / w;
    const decided = lmd.filter((l) => l.row.decision);
    if (decided.length === lmd.length) {
      const last = decided[decided.length - 1].row;
      decision = { label: DECISION_LABELS[last.decision!.decision], admis: last.result.admis };
    }
  }
  const mention = mentionFor(moyenneGenerale);
  const matieresAffichees = matieresSummaries.map((m) => ({ ...m, compensee: compensees.has(m._id) }));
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

  // ---- Progression, anonymous positioning and revision plan (lib/grade-analytics.ts) ----
  const points = progression(
    notes.map((n) => ({
      type: n.type,
      evaluation: codeOf(n),
      valeur: n.valeur,
      absence: n.absence ?? null,
      date: new Date(n.date).toISOString(),
      matiereId: matiereOf(n)?._id?.toString() ?? '',
      matiere: matiereOf(n)?.nom ?? 'Matière',
      evaluationLabel: labelOf(n),
    })),
    matieresSummaries.map((m) => ({ id: m._id, coefficient: m.coefficient, evaluations: m.evaluations }))
  );

  // Class averages are computed here and never sent to the browser: only the quartile is.
  const classmates = user?.groupe
    ? await User.find({ role: 'student', groupe: user.groupe }).select('_id').lean()
    : [];
  const classNotes = await Note.find({ etudiant: { $in: classmates.map((c) => c._id) }, ...VISIBLE_NOTE_FILTER })
    .select('etudiant matiere type evaluation valeur absence')
    .lean();
  const minSize = config.analytique.tailleMinQuartile;
  const classAverage = (sid: string, m: (typeof matieresSummaries)[number]) =>
    computeSubjectAverage(
      classNotes.filter((n) => String(n.etudiant) === sid && String(n.matiere) === m._id),
      m.evaluations,
      calc
    );
  const quartiles: { nom: string; quartile: Quartile | null }[] = [];
  const generalOf = (sid: string) => {
    let sum = 0;
    let coef = 0;
    for (const m of matieresSummaries) {
      const a = classAverage(sid, m);
      if (a === null) continue;
      sum += a * m.coefficient;
      coef += m.coefficient;
    }
    return coef > 0 ? sum / coef : null;
  };
  const generals = classmates.map((c) => generalOf(String(c._id))).filter((v): v is number => v !== null);
  const myGeneral = generalOf(session.id);
  quartiles.push({ nom: 'Moyenne générale', quartile: myGeneral === null ? null : quartileOf(myGeneral, generals, minSize) });
  for (const m of matieresSummaries) {
    const mine = classAverage(session.id, m);
    if (mine === null) continue;
    const others = classmates.map((c) => classAverage(String(c._id), m)).filter((v): v is number => v !== null);
    quartiles.push({ nom: m.nom, quartile: quartileOf(mine, others, minSize) });
  }

  const plan = config.rattrapage.sessionOuverte
    ? []
    : revisionPlan(
        matieresSummaries.map((m) => ({ id: m._id, nom: m.nom, coefficient: m.coefficient, evaluations: m.evaluations, notes: m.notes })),
        PASS_MARK
      );

  return (
    <div className="space-y-6">
      <GradeReportView
        studentName={user?.nom || session.nom}
        studentEmail={user?.email || session.email}
        groupName={userGroup?.nom ?? 'GL-4A'}
        matieres={matieresAffichees}
        decision={decision}
        moyenneGenerale={Number(moyenneGenerale.toFixed(2))}
        mention={mention}
        totalCreditsAcquis={totalCreditsAcquis}
        totalCreditsRequis={totalCreditsRequis}
      />
      <OfficialTranscripts semestres={await semestersOf(session.id)} />
      <GradeSimulator
        matieres={matieresAffichees}
        rattrapage={config.rattrapage}
        seuil={PASS_MARK}
      />
      <RevisionPlan items={plan} seuil={PASS_MARK} />
      <StudentProgress points={points} seuil={PASS_MARK} quartiles={quartiles} tailleMin={minSize} />
      <StudentReclamations eligibles={eligibles} reclamations={reclamations} motifMin={config.reclamations.motifMin} />
    </div>
  );
}
