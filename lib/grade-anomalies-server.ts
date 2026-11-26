import connectToDatabase from './mongodb';
import { Note } from '@/models/Note';
import { User } from '@/models/User';
import { Matiere } from '@/models/Matiere';
import { getAgentConfig } from './agent-config';
import { Anomaly, LotRow, detectAnomalies } from './grade-anomalies';
import { codeOf, evaluationLabel, evaluationsOf } from './grade-utils';

/**
 * Analyses a lot (one subject + group + evaluation) as it will be after the pending changes.
 * ABS/ABJ are not grades: they are left out of the analysis.
 * @param pending  new values by student id (null = grade deleted or recorded as an absence)
 * @param aPublier students whose grade is about to be published (only those can be flagged)
 */
export async function analyzeLot(input: {
  matiere: string;
  groupe: string;
  evaluation: string;
  pending: Map<string, number | null>;
  aPublier: Set<string>;
}): Promise<Anomaly[]> {
  const config = await getAgentConfig();
  if (!config.anomalies.actif || input.aPublier.size === 0) return [];
  await connectToDatabase();

  const [students, matiere] = await Promise.all([
    User.find({ role: 'student', groupe: input.groupe }).select('_id nom').lean(),
    Matiere.findById(input.matiere).select('evaluations').lean(),
  ]);
  const evals = evaluationsOf(matiere);
  const ids = students.map((s) => s._id);
  const notes = await Note.find({ etudiant: { $in: ids } })
    .select('etudiant matiere type evaluation valeur absence date')
    .lean();

  const rows: LotRow[] = [];
  for (const s of students) {
    const sid = String(s._id);
    const own = notes.filter((n) => String(n.etudiant) === sid);
    const isThisLot = (n: (typeof own)[number]) => String(n.matiere) === input.matiere && codeOf(n) === input.evaluation;
    const current = own.find(isThisLot);
    const currentValue = current && !current.absence ? current.valeur : null;
    const valeur = input.pending.has(sid) ? input.pending.get(sid)! : currentValue;
    if (valeur === null || valeur === undefined) continue;

    const others = own.filter((n) => !isThisLot(n) && !n.absence);
    const previous = others
      .filter((n) => String(n.matiere) === input.matiere)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    rows.push({
      etudiantId: sid,
      nom: s.nom,
      valeur,
      aPublier: input.aPublier.has(sid),
      autresNotes: others.map((n) => n.valeur),
      precedente: previous ? { valeur: previous.valeur, libelle: evaluationLabel(codeOf(previous), evals) } : null,
    });
  }

  return detectAnomalies(rows, students.length, config.anomalies);
}
