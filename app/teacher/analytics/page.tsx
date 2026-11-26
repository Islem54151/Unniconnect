import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { Affectation } from '@/models/Affectation';
import { Matiere } from '@/models/Matiere';
import { Group } from '@/models/Group';
import { User } from '@/models/User';
import { Note, VISIBLE_NOTE_FILTER } from '@/models/Note';
import { getAgentConfig } from '@/lib/agent-config';
import { PASS_MARK, computeSubjectAverage, evaluationsOf } from '@/lib/grade-utils';
import { academicYear, average, evaluationEvolution, histogram, successByYear, successRate } from '@/lib/grade-analytics';
import TeacherAnalytics, { type SubjectAnalytics } from '@/components/modules/TeacherAnalytics';
import { LineChart } from 'lucide-react';

const round2 = (x: number) => Math.round(x * 100) / 100;

export default async function TeacherAnalyticsPage() {
  const session = await requireAuth(['teacher']);
  await connectToDatabase();
  const config = await getAgentConfig();
  const calc = { rattrapage: config.rattrapage.regle };

  const affectations = await Affectation.find({ enseignant: session.id }).lean();
  const matiereIds = [...new Set(affectations.map((a) => String(a.matiere)))];
  const matieres = await Matiere.find({ _id: { $in: matiereIds } }).sort({ code: 1 }).lean();

  const subjects: SubjectAnalytics[] = [];
  for (const m of matieres) {
    const evals = evaluationsOf(m);
    const myGroups = affectations.filter((a) => String(a.matiere) === String(m._id)).map((a) => String(a.groupe));
    // Every group following the subject, for the aggregated comparison (only averages are shown).
    const allGroupIds = (await Affectation.find({ matiere: m._id }).distinct('groupe')).map(String);
    const [groups, students] = await Promise.all([
      Group.find({ _id: { $in: allGroupIds } }).select('nom').sort({ nom: 1 }).lean(),
      User.find({ role: 'student', groupe: { $in: allGroupIds } }).select('_id groupe').lean(),
    ]);
    const notes = await Note.find({ matiere: m._id, etudiant: { $in: students.map((s) => s._id) }, ...VISIBLE_NOTE_FILTER })
      .select('etudiant type evaluation valeur absence date')
      .lean();
    const groupOf = new Map(students.map((s) => [String(s._id), String(s.groupe)]));
    const mine = notes.filter((n) => myGroups.includes(groupOf.get(String(n.etudiant)) ?? ''));

    const studentAvg = (list: typeof notes) => {
      const by = new Map<string, typeof notes>();
      list.forEach((n) => by.set(String(n.etudiant), [...(by.get(String(n.etudiant)) ?? []), n]));
      return [...by.entries()]
        .map(([sid, ns]) => ({ sid, avg: computeSubjectAverage(ns, evals, calc) }))
        .filter((x): x is { sid: string; avg: number } => x.avg !== null);
    };
    const myAverages = studentAvg(mine).map((x) => x.avg);
    const moyenneClasse = average(myAverages);

    subjects.push({
      id: String(m._id),
      nom: m.nom,
      code: m.code,
      nbNotes: mine.length,
      moyenneClasse: moyenneClasse === null ? null : round2(moyenneClasse),
      tauxReussite: successRate(myAverages, PASS_MARK),
      // Grades actually written (ABS and ABJ are absences, not grades).
      histogram: histogram(mine.filter((n) => !n.absence).map((n) => n.valeur), 2).map((b) => ({ label: b.label, value: b.count })),
      groupes: groups.map((g) => {
        const avgs = studentAvg(notes.filter((n) => groupOf.get(String(n.etudiant)) === String(g._id))).map((x) => x.avg);
        const a = average(avgs);
        const t = successRate(avgs, PASS_MARK);
        return {
          label: g.nom,
          value: a === null ? null : round2(a),
          detail: `${avgs.length} étudiant(s), ${t === null ? '—' : Math.round(t)} % de réussite`,
        };
      }),
      evolution: evaluationEvolution(mine, evals).map((e) => ({ label: e.libelle, moyenne: e.moyenne, nbNotes: e.nbNotes })),
      annees: successByYear(
        // Academic year of each student's grades in this subject (year of their latest grade).
        studentAvg(mine).map((x) => {
          const last = mine.filter((n) => String(n.etudiant) === x.sid).sort((a, b) => +new Date(b.date) - +new Date(a.date))[0];
          return { annee: academicYear(new Date(last.date)), moyenne: x.avg };
        }),
        PASS_MARK
      ).map((y) => ({ label: y.annee, value: y.taux, detail: `réussite (${y.effectif} étudiant(s))` })),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-teal-50 text-[#03c9d7] flex items-center justify-center shrink-0">
          <LineChart className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">Analytique des notes</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Notes publiées de vos groupes : répartition, évolution entre évaluations, comparaison entre groupes et réussite
            d’une année sur l’autre. Chaque graphique a une vue tableau.
          </p>
        </div>
      </div>
      <TeacherAnalytics subjects={subjects} seuil={PASS_MARK} />
    </div>
  );
}
