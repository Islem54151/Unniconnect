import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { Affectation } from '@/models/Affectation';
import { User } from '@/models/User';
import { Note } from '@/models/Note';
import { RiskScore } from '@/models/RiskScore';
import { Reclamation } from '@/models/Reclamation';
import TeacherReclamations, { type TeacherReclamationItem } from '@/components/modules/TeacherReclamations';
import { runGradeAgentScanAction } from '@/app/(modules)/grades/actions';
import SubmitButton from '@/components/ui/SubmitButton';
import ClassGradeStats, { type SubjectStats } from '@/components/modules/ClassGradeStats';
import GradeExportButton, { type ExportRow } from '@/components/modules/GradeExportButton';
import GradeSheet, {
  type ExistingGrades,
  type SheetAffectation,
  type SheetStudent,
} from '@/components/modules/GradeSheet';
import GradesTable, { type GradeRow } from '@/components/modules/GradesTable';
import GradeImport from '@/components/modules/GradeImport';
import {
  SimpleNote,
  codeOf,
  computeSubjectAverage,
  evaluationLabel,
  evaluationsOf,

} from '@/lib/grade-utils';
import { getAgentConfig } from '@/lib/agent-config';
import { effectiveStatut } from '@/lib/grade-status';
import { Bot } from 'lucide-react';

export default async function TeacherGradesPage() {
  const session = await requireAuth(['teacher']);
  await connectToDatabase();

  const affectations = await Affectation.find({ enseignant: session.id }).populate('matiere groupe');
  const matiereIds = [...new Set(affectations.map((a) => (a.matiere as any)?._id?.toString()).filter(Boolean))];
  const groupIds = [...new Set(affectations.map((a) => (a.groupe as any)?._id?.toString()).filter(Boolean))];

  const students = await User.find({ role: 'student', groupe: { $in: groupIds } }).populate('groupe').sort({ nom: 1 });
  const groupOfStudent = new Map(students.map((s) => [s._id.toString(), (s.groupe as any)?._id?.toString()]));

  // Only the (matière, groupe) pairs this teacher is assigned to are visible.
  const allowedPairs = new Set(
    affectations.map((a) => `${(a.matiere as any)?._id?.toString()}:${(a.groupe as any)?._id?.toString()}`)
  );
  const notes = (
    await Note.find({ matiere: { $in: matiereIds }, etudiant: { $in: students.map((s) => s._id) } })
      .populate('etudiant matiere')
      .sort({ createdAt: -1 })
  ).filter((n) => {
    const sid = (n.etudiant as any)?._id?.toString();
    const mid = (n.matiere as any)?._id?.toString();
    return allowedPairs.has(`${mid}:${groupOfStudent.get(sid)}`);
  });

  const config = await getAgentConfig();
  const calc = { rattrapage: config.rattrapage.regle };
  const evalsOfMatiere = (m: any) => evaluationsOf(m).map((e) => ({ code: e.code, type: e.type, libelle: e.libelle, poids: e.poids }));

  // ---- Data for the grade sheet and the filterable table ----
  const sheetAffectations: SheetAffectation[] = affectations
    .filter((a) => (a.matiere as any)?._id && (a.groupe as any)?._id)
    .map((a) => ({
      id: a._id.toString(),
      matiereId: (a.matiere as any)._id.toString(),
      matiereNom: (a.matiere as any).nom,
      matiereCode: (a.matiere as any).code,
      groupeId: (a.groupe as any)._id.toString(),
      groupeNom: (a.groupe as any).nom,
      verrouillee: Boolean((a.matiere as any).verrouillee),
      evaluations: evalsOfMatiere(a.matiere),
    }));
  const emailsByGroup: Record<string, string[]> = {};
  students.forEach((s) => {
    const g = groupOfStudent.get(s._id.toString()) || '';
    (emailsByGroup[g] ??= []).push(s.email);
  });
  const sheetStudents: SheetStudent[] = students.map((s) => ({
    id: s._id.toString(),
    nom: s.nom,
    groupeId: groupOfStudent.get(s._id.toString()) || '',
  }));
  const existingGrades: ExistingGrades = {};
  const tableRows: GradeRow[] = [];
  notes.forEach((n) => {
    const e = n.etudiant as any;
    const m = n.matiere as any;
    existingGrades[`${e._id}:${m._id}:${codeOf(n)}`] = {
      valeur: n.valeur,
      absence: n.absence ?? null,
      commentaire: n.commentaire || '',
      statut: effectiveStatut(n.statut),
    };
    tableRows.push({
      id: n._id.toString(),
      etudiant: e.nom,
      groupe: (students.find((s) => s._id.toString() === e._id.toString())?.groupe as any)?.nom || '',
      matiereId: m._id.toString(),
      matiere: m.nom,
      type: evaluationLabel(codeOf(n), evaluationsOf(m)),
      valeur: n.valeur,
      absence: n.absence ?? null,
      commentaire: n.commentaire || '',
      date: new Date(n.date).toISOString(),
      statut: effectiveStatut(n.statut),
    });
  });

  // ---- Class statistics per subject ----
  const uniqueMatieres = new Map<string, any>();
  affectations.forEach((a) => {
    const m = a.matiere as any;
    if (m?._id) uniqueMatieres.set(m._id.toString(), m);
  });

  // Complaints on the grades of this teacher's subject + group pairs.
  const reclamationDocs = await Reclamation.find({
    matiere: { $in: matiereIds },
    etudiant: { $in: students.map((s) => s._id) },
  })
    .populate('etudiant', 'nom')
    .populate('matiere', 'nom')
    .sort({ createdAt: -1 })
    .lean();
  const reclamations: TeacherReclamationItem[] = reclamationDocs
    .filter((r) => allowedPairs.has(`${String((r.matiere as any)?._id)}:${groupOfStudent.get(String((r.etudiant as any)?._id))}`))
    .map((r) => ({
      id: String(r._id),
      etudiant: (r.etudiant as any)?.nom ?? 'Étudiant',
      matiere: (r.matiere as any)?.nom ?? 'Matière',
      type: evaluationLabel(r.evaluation || r.type, evaluationsOf(uniqueMatieres.get(String((r.matiere as any)?._id)))),
      valeurContestee: r.valeurContestee,
      valeurActuelle: notes.find((n) => n._id.toString() === String(r.note))?.valeur ?? null,
      motif: r.motif,
      statut: r.statut,
      reponse: r.reponse,
      nouvelleValeur: r.nouvelleValeur,
      createdAt: new Date(r.createdAt).toISOString(),
    }));

  // Failure-risk scores (computed by the agent on published grades), per subject.
  const riskScores = await RiskScore.find({
    matiere: { $in: matiereIds },
    etudiant: { $in: students.map((s) => s._id) },
  }).lean();

  const stats: SubjectStats[] = [...uniqueMatieres.values()].map((m) => {
    const mid = m._id.toString();
    const subjectNotes = notes.filter((n) => (n.matiere as any)?._id?.toString() === mid);
    const groupsForSubject = new Set(
      affectations
        .filter((a) => (a.matiere as any)?._id?.toString() === mid)
        .map((a) => (a.groupe as any)?._id?.toString())
    );
    const nbEtudiants = students.filter((st) => groupsForSubject.has((st.groupe as any)?._id?.toString())).length;

    const perStudent = new Map<string, { nom: string; notes: SimpleNote[] }>();
    subjectNotes.forEach((n) => {
      const e = n.etudiant as any;
      if (!e?._id) return;
      const k = e._id.toString();
      if (!perStudent.has(k)) perStudent.set(k, { nom: e.nom, notes: [] });
      perStudent.get(k)!.notes.push({ type: n.type, evaluation: n.evaluation, valeur: n.valeur, absence: n.absence });
    });
    const averages = [...perStudent.values()]
      .map((p) => ({ nom: p.nom, moyenne: computeSubjectAverage(p.notes, evaluationsOf(m), calc) }))
      .filter((p): p is { nom: string; moyenne: number } => p.moyenne !== null);

    // Distribution of the grades entered (ABS/ABJ are not grades).
    const values = subjectNotes.filter((n) => !n.absence).map((n) => n.valeur);
    const bins = [
      { label: '0–5', count: values.filter((v) => v < 5).length },
      { label: '5–10', count: values.filter((v) => v >= 5 && v < 10).length },
      { label: '10–14', count: values.filter((v) => v >= 10 && v < 14).length },
      { label: '14–20', count: values.filter((v) => v >= 14).length },
    ];

    return {
      id: mid,
      nom: m.nom,
      code: m.code,
      nbNotes: subjectNotes.length,
      nbEtudiants,
      moyenneClasse: averages.length ? averages.reduce((s, a) => s + a.moyenne, 0) / averages.length : null,
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
      tauxReussite: averages.length ? (averages.filter((a) => a.moyenne >= 10).length / averages.length) * 100 : null,
      sousMoyenne: averages.filter((a) => a.moyenne < 10).sort((a, b) => a.moyenne - b.moyenne),
      distribution: bins,
      risques: riskScores
        .filter((r) => String(r.matiere) === mid && groupsForSubject.has(groupOfStudent.get(String(r.etudiant)) ?? ''))
        .map((r) => ({
          etudiantId: String(r.etudiant),
          nom: students.find((st) => String(st._id) === String(r.etudiant))?.nom ?? 'Étudiant',
          score: r.score,
          niveau: r.niveau,
          facteurs: r.facteurs.map((x) => ({ ...x })),
        }))
        .sort((a, b) => b.score - a.score),
    };
  });

  const exportRows: ExportRow[] = notes.map((n) => ({
    etudiant: (n.etudiant as any)?.nom || '',
    email: (n.etudiant as any)?.email || '',
    groupe: (students.find((s) => s._id.toString() === (n.etudiant as any)?._id?.toString())?.groupe as any)?.nom || '',
    matiere: (n.matiere as any)?.nom || '',
    code: (n.matiere as any)?.code || '',
    type: evaluationLabel(codeOf(n), evaluationsOf(n.matiere as any)),
    valeur: n.absence ? n.absence : n.valeur,
    commentaire: n.commentaire || '',
    date: new Date(n.date).toLocaleDateString('fr-FR'),
  }));

  async function handleRunAgent() {
    'use server';
    await runGradeAgentScanAction();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">Saisie des Notes & Évaluations</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Gestion des notes de DS (30%), TP (20%) et Examen (50%). Règle : note comprise entre 0 et 20.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <GradeExportButton rows={exportRows} filename="notes-uniconnect.csv" />
          <form action={handleRunAgent}>
            <SubmitButton className="!min-h-[40px] text-xs">
              <Bot className="w-4 h-4" />
              <span>Lancer l’agent notes</span>
            </SubmitButton>
          </form>
        </div>
      </div>

      <div className="bg-cyan-50/70 border border-cyan-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-cyan-950">
        <Bot className="w-5 h-5 text-[#03c9d7] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Agent de suivi des notes actif :</strong> à chaque enregistrement, l’étudiant est notifié si sa note
          est inférieure à 10, en forte baisse (≥ 3 pts), si sa moyenne de matière est en danger ou si un rattrapage
          devient inévitable. Vous recevez une copie des alertes critiques. Les notes ≥ 16 déclenchent un message de
          félicitations.
        </p>
      </div>

      <ClassGradeStats stats={stats} />

      <TeacherReclamations items={reclamations} />

      <GradeSheet
        affectations={sheetAffectations}
        students={sheetStudents}
        existing={existingGrades}
        sessionRattrapage={config.rattrapage.sessionOuverte}
      />

      <GradeImport
        affectations={sheetAffectations}
        sessionRattrapage={config.rattrapage.sessionOuverte}
        emailsByGroup={emailsByGroup}
      />

      <GradesTable
        rows={tableRows}
        matieres={[...uniqueMatieres.values()].map((m) => ({ id: m._id.toString(), nom: m.nom }))}
      />
    </div>
  );
}
