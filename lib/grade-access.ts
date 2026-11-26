import { Affectation } from '@/models/Affectation';
import { User } from '@/models/User';
import type { SessionPayload } from './auth';

/**
 * RÈGLE MÉTIER : un enseignant ne gère que les notes des étudiants des groupes
 * auxquels il est affecté pour cette matière. L'administration gère toutes les notes.
 */
export async function canManageGrade(session: SessionPayload, etudiantId: string, matiereId: string) {
  if (session.role === 'admin') return true;
  if (session.role !== 'teacher') return false;
  const student = await User.findOne({ _id: etudiantId, role: 'student' }).select('groupe');
  if (!student?.groupe) return false;
  const aff = await Affectation.exists({ enseignant: session.id, matiere: matiereId, groupe: student.groupe });
  return Boolean(aff);
}

/** Teachers in charge of a subject for a student's group. */
export async function teachersOf(etudiantId: string, matiereId: string): Promise<string[]> {
  const student = await User.findById(etudiantId).select('groupe');
  const affs = await Affectation.find({ matiere: matiereId, ...(student?.groupe ? { groupe: student.groupe } : {}) }).select(
    'enseignant'
  );
  return [...new Set(affs.map((a) => a.enseignant.toString()))];
}
