'use server';

import { revalidatePath } from 'next/cache';
import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { Matiere } from '@/models/Matiere';
import { Note } from '@/models/Note';
import { parseGradeInput } from '@/lib/grade-utils';
import {
  GradeRuleError,
  lockMatieres,
  notifyPublications,
  saveGrade,
  unlockMatieres,
} from '@/lib/grade-store';

export interface DeliberationResult {
  success: boolean;
  message: string;
}

function revalidateAll() {
  revalidatePath('/admin/notes');
  revalidatePath('/teacher/grades');
  revalidatePath('/student/grades');
  revalidatePath('/student');
}

async function guard<T>(fn: () => Promise<T>, ok: (r: T) => string): Promise<DeliberationResult> {
  try {
    const r = await fn();
    revalidateAll();
    return { success: true, message: ok(r) };
  } catch (err) {
    if (err instanceof GradeRuleError) return { success: false, message: err.message };
    throw err;
  }
}

export async function lockMatiereAction(matiereId: string): Promise<DeliberationResult> {
  const session = await requireAuth(['admin']);
  await connectToDatabase();
  return guard(
    () => lockMatieres([matiereId], { id: session.id, role: 'admin' }),
    (r) => `Matière verrouillée : ${r.notes} note(s) verrouillée(s).`
  );
}

export async function lockSemestreAction(semestre: string): Promise<DeliberationResult> {
  const session = await requireAuth(['admin']);
  await connectToDatabase();
  const matieres = await Matiere.find({ semestre, verrouillee: { $ne: true } }).select('_id');
  if (matieres.length === 0) return { success: false, message: `Aucune matière à verrouiller pour le semestre ${semestre}.` };
  return guard(
    () => lockMatieres(matieres.map((m) => m._id.toString()), { id: session.id, role: 'admin' }, `Verrouillage du semestre ${semestre}`),
    (r) => `Semestre ${semestre} verrouillé : ${r.matieres} matière(s), ${r.notes} note(s).`
  );
}

export async function unlockMatiereAction(matiereId: string, motif: string): Promise<DeliberationResult> {
  const session = await requireAuth(['admin']);
  await connectToDatabase();
  return guard(
    () => unlockMatieres([matiereId], { id: session.id, role: 'admin' }, motif),
    (r) => `Matière déverrouillée : ${r.notes} note(s) repassée(s) en « publiée ».`
  );
}

/** Correction d'une note par l'administration (obligatoire pour une note verrouillée), avec motif. */
export async function adminUpdateGradeAction(input: {
  noteId: string;
  valeur: string;
  motif: string;
}): Promise<DeliberationResult> {
  const session = await requireAuth(['admin']);
  await connectToDatabase();
  const note = await Note.findById(input.noteId);
  if (!note) return { success: false, message: 'Note introuvable.' };
  const parsed = parseGradeInput(input.valeur);
  if (parsed.kind !== 'value' && parsed.kind !== 'absence') {
    return { success: false, message: 'La note doit être comprise entre 0 et 20, ou valoir ABS / ABJ.' };
  }
  const valeur = parsed.kind === 'value' ? parsed.valeur : 0;
  const absence = parsed.kind === 'absence' ? parsed.absence : null;
  return guard(
    async () => {
      const res = await saveGrade({
        etudiant: note.etudiant.toString(),
        matiere: note.matiere.toString(),
        type: note.type,
        evaluation: note.evaluation || note.type,
        absence,
        valeur,
        commentaire: note.commentaire || '',
        statut: 'publiee',
        actor: { id: session.id, role: 'admin' },
        motif: input.motif,
      });
      if (res.publication) await notifyPublications([res.publication]);
      return res;
    },
    (r) => (r.status === 'unchanged' ? 'Aucune modification.' : `Note corrigée (${absence ?? `${valeur}/20`}). Motif enregistré dans l’historique.`)
  );
}
