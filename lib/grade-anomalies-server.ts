import connectToDatabase from './mongodb';
import { Note, TypeEvaluation } from '@/models/Note';
import { User } from '@/models/User';
import { getAgentConfig } from './agent-config';
import { Anomaly, LotRow, detectAnomalies } from './grade-anomalies';
import { evalLabel } from './grade-utils';

/**
 * Analyses a lot (one subject + group + evaluation type) as it will be after the pending changes.
 * @param pending  new values by student id (null = grade deleted)
 * @param aPublier students whose grade is about to be published (only those can be flagged)
 */
export async function analyzeLot(input: {
  matiere: string;
  groupe: string;
  type: TypeEvaluation;
  pending: Map<string, number | null>;
  aPublier: Set<string>;
}): Promise<Anomaly[]> {
  const config = await getAgentConfig();
  if (!config.anomalies.actif || input.aPublier.size === 0) return [];
  await connectToDatabase();

  const students = await User.find({ role: 'student', groupe: input.groupe }).select('_id nom').lean();
  const ids = students.map((s) => s._id);
  const notes = await Note.find({ etudiant: { $in: ids } }).select('etudiant matiere type valeur date').lean();

  const rows: LotRow[] = [];
  for (const s of students) {
    const sid = String(s._id);
    const own = notes.filter((n) => String(n.etudiant) === sid);
    const current = own.find((n) => String(n.matiere) === input.matiere && n.type === input.type);
    const valeur = input.pending.has(sid) ? input.pending.get(sid)! : current?.valeur ?? null;
    if (valeur === null || valeur === undefined) continue;

    const others = own.filter((n) => !(String(n.matiere) === input.matiere && n.type === input.type));
    const previous = others
      .filter((n) => String(n.matiere) === input.matiere)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    rows.push({
      etudiantId: sid,
      nom: s.nom,
      valeur,
      aPublier: input.aPublier.has(sid),
      autresNotes: others.map((n) => n.valeur),
      precedente: previous ? { valeur: previous.valeur, libelle: evalLabel(previous.type) } : null,
    });
  }

  return detectAnomalies(rows, students.length, config.anomalies);
}
