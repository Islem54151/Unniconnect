/**
 * Relevé officiel d'un semestre : disponible uniquement quand toutes les matières du semestre
 * (de la filière de l'étudiant) sont verrouillées après délibération. Moyenne, crédits et décision
 * viennent du même calcul LMD que la vue jury (lib/jury.ts), pour un seul chiffre officiel.
 */
import connectToDatabase from './mongodb';
import { User } from '@/models/User';
import { Group } from '@/models/Group';
import { Matiere } from '@/models/Matiere';
import { Note, VISIBLE_NOTE_FILTER } from '@/models/Note';
import { getAgentConfig } from './agent-config';
import { computeSubjectAverage, evaluationsOf, mentionFor } from './grade-utils';
import { buildJuryBoard } from './jury';
import { DECISION_LABELS } from './lmd';
import type { TranscriptPayload } from './releve-signature';

export type TranscriptBuild = { ok: true; payload: TranscriptPayload } | { ok: false; error: string; status: number };

/** Semesters of the student's programme, with their lock status. */
export async function semestersOf(etudiantId: string): Promise<{ semestre: string; verrouille: boolean }[]> {
  await connectToDatabase();
  const student = await User.findById(etudiantId).select('groupe').lean();
  const group = student?.groupe ? await Group.findById(student.groupe).select('filiere').lean() : null;
  const matieres = await Matiere.find(group?.filiere ? { filiere: group.filiere } : {}).select('semestre verrouillee').lean();
  const bySem = new Map<string, boolean>();
  for (const m of matieres) bySem.set(m.semestre, (bySem.get(m.semestre) ?? true) && Boolean(m.verrouillee));
  return [...bySem].sort(([a], [b]) => a.localeCompare(b)).map(([semestre, verrouille]) => ({ semestre, verrouille }));
}

export async function buildTranscript(etudiantId: string, semestre: string, now = new Date()): Promise<TranscriptBuild> {
  await connectToDatabase();
  const student = await User.findOne({ _id: etudiantId, role: 'student' }).select('nom groupe').lean();
  if (!student) return { ok: false, error: 'Étudiant introuvable.', status: 404 };
  const group = student.groupe ? await Group.findById(student.groupe).select('nom filiere').lean() : null;

  const matieres = await Matiere.find({ semestre, ...(group?.filiere ? { filiere: group.filiere } : {}) })
    .sort({ code: 1 })
    .lean();
  if (matieres.length === 0) return { ok: false, error: `Aucune matière pour le semestre ${semestre}.`, status: 404 };
  if (matieres.some((m) => !m.verrouillee)) {
    return {
      ok: false,
      error: `Le relevé officiel du semestre ${semestre} n’est disponible qu’après le verrouillage de toutes ses matières.`,
      status: 409,
    };
  }

  const config = await getAgentConfig();
  const notes = await Note.find({ etudiant: etudiantId, matiere: { $in: matieres.map((m) => m._id) }, ...VISIBLE_NOTE_FILTER })
    .select('matiere type evaluation valeur absence')
    .lean();

  // Same LMD result as the jury view: UE averages weighted by credits, jury points, compensation.
  const board = await buildJuryBoard(semestre);
  const lmd = board.filieres.flatMap((f) => f.rows).find((r) => r.etudiantId === String(student._id));
  const seuil = config.lmd.seuilValidation;

  const x: TranscriptPayload['x'] = matieres.map((m) => {
    const own = notes.filter((n) => String(n.matiere) === String(m._id));
    const avg = computeSubjectAverage(own, evaluationsOf(m), { rattrapage: config.rattrapage.regle });
    const ue = lmd?.result.ues.find((u) => u.matieres.some((s) => s.matiereId === String(m._id)));
    const ueAcquise = ue?.statut === 'validee' || ue?.statut === 'compensee';
    const resultat: 0 | 1 | 2 = avg !== null && avg >= seuil ? 1 : avg !== null && ueAcquise ? 2 : 0;
    return [m.code, m.nom, avg === null ? null : Number(avg.toFixed(2)), m.credits, resultat];
  });
  const moyenne = lmd?.result.moyenneFinale ?? null;
  const day = now.toISOString().slice(0, 10);

  return {
    ok: true,
    payload: {
      v: 1,
      n: `UC-${semestre}-${String(student._id).slice(-6).toUpperCase()}-${day.replace(/-/g, '')}`,
      e: student.nom,
      g: group?.nom ?? '',
      s: semestre,
      d: day,
      m: moyenne,
      me: moyenne === null ? '—' : mentionFor(moyenne),
      c: [lmd?.result.creditsAcquis ?? 0, lmd?.result.creditsTotal ?? matieres.reduce((a, m) => a + m.credits, 0)],
      x,
      ...(lmd?.decision ? { dj: DECISION_LABELS[lmd.decision.decision] } : {}),
      ...(lmd && lmd.result.pointsJury > 0 ? { pj: lmd.result.pointsJury } : {}),
    },
  };
}
