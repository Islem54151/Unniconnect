'use server';

import { revalidatePath } from 'next/cache';
import connectToDatabase from '@/lib/mongodb';
import { Note, TypeEvaluation } from '@/models/Note';
import { Affectation } from '@/models/Affectation';
import { User } from '@/models/User';
import { requireAuth, SessionPayload } from '@/lib/auth';
import { runGradeAgent, runGradeAgentScan } from '@/lib/grade-agent';

const EVAL_TYPES: TypeEvaluation[] = ['DS', 'TP', 'examen'];

/** Parses "12", "12.5" or "12,5" into a grade; returns null when invalid or outside 0–20. */
function parseGrade(raw: string): number | null {
  const v = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(v) || v < 0 || v > 20) return null;
  // Grades are entered to the quarter point.
  return Math.round(v * 4) / 4;
}

/**
 * RÈGLE MÉTIER : un enseignant ne gère que les notes des étudiants des groupes
 * auxquels il est affecté pour cette matière.
 */
async function canManageGrade(session: SessionPayload, etudiantId: string, matiereId: string) {
  if (session.role === 'admin') return true;
  const student = await User.findOne({ _id: etudiantId, role: 'student' }).select('groupe');
  if (!student?.groupe) return false;
  const aff = await Affectation.exists({ enseignant: session.id, matiere: matiereId, groupe: student.groupe });
  return Boolean(aff);
}

interface PersistResult {
  status: 'created' | 'updated' | 'unchanged';
  notifications: number;
}

/** Upserts one grade (one per student / subject / evaluation type) and runs the grade agent. */
async function persistGrade(input: {
  etudiant: string;
  matiere: string;
  type: TypeEvaluation;
  valeur: number;
  commentaire: string;
}): Promise<PersistResult> {
  const { etudiant, matiere, type, valeur, commentaire } = input;
  const existing = await Note.findOne({ etudiant, matiere, type });
  const previousValeur = existing ? existing.valeur : null;

  if (existing && existing.valeur === valeur && (existing.commentaire || '') === commentaire) {
    return { status: 'unchanged', notifications: 0 };
  }

  if (existing) {
    existing.valeur = valeur;
    existing.commentaire = commentaire;
    existing.date = new Date();
    await existing.save();
  } else {
    await Note.create({ etudiant, matiere, type, valeur, commentaire, date: new Date() });
  }

  let notifications = 0;
  if (previousValeur !== valeur) {
    try {
      const agent = await runGradeAgent({ etudiantId: etudiant, matiereId: matiere, type, valeur, previousValeur });
      notifications = agent.created;
    } catch (err) {
      console.warn('[GradeAgent] failed:', err);
    }
  }

  return { status: existing ? 'updated' : 'created', notifications };
}

export async function saveGradeAction(formData: FormData) {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const etudiant = formData.get('etudiant') as string;
  const matiere = formData.get('matiere') as string;
  const type = formData.get('type') as TypeEvaluation;
  const valeurRaw = (formData.get('valeur') as string) ?? '';
  const commentaire = (formData.get('commentaire') as string)?.trim() || '';

  if (!etudiant || !matiere || !EVAL_TYPES.includes(type) || valeurRaw === '') {
    return { success: false, error: 'Étudiant, matière, type d’évaluation et note sont obligatoires.' };
  }

  const valeur = parseGrade(valeurRaw);
  if (valeur === null) {
    return { success: false, error: 'Règle de gestion : La note doit être impérativement comprise entre 0 et 20.' };
  }

  if (!(await canManageGrade(session, etudiant, matiere))) {
    return {
      success: false,
      error: 'Règle de gestion : Vous n’êtes pas affecté à cette matière pour le groupe de cet étudiant.',
    };
  }

  const res = await persistGrade({ etudiant, matiere, type, valeur, commentaire });
  revalidateGradeViews();
  return {
    success: true,
    message: `Note de ${type} enregistrée (${valeur}/20).${
      res.notifications > 0 ? ` Agent : ${res.notifications} notification(s) envoyée(s).` : ''
    }`,
  };
}

export interface BulkGradeEntry {
  etudiant: string;
  valeur: string;
  commentaire?: string;
}

export interface BulkGradeResult {
  success: boolean;
  error?: string;
  created: number;
  updated: number;
  unchanged: number;
  deleted: number;
  notifications: number;
  invalid: { etudiant: string; raison: string }[];
}

/** Feuille de saisie : enregistre en une fois les notes d'un groupe pour une matière et un type d'évaluation. */
export async function saveGradesBulkAction(input: {
  affectationId: string;
  type: TypeEvaluation;
  entries: BulkGradeEntry[];
}): Promise<BulkGradeResult> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const empty: BulkGradeResult = {
    success: false,
    created: 0,
    updated: 0,
    unchanged: 0,
    deleted: 0,
    notifications: 0,
    invalid: [],
  };

  if (!EVAL_TYPES.includes(input.type)) {
    return { ...empty, error: 'Type d’évaluation invalide.' };
  }

  const aff = await Affectation.findById(input.affectationId);
  if (!aff || (session.role === 'teacher' && aff.enseignant.toString() !== session.id)) {
    return { ...empty, error: 'Affectation introuvable ou non autorisée.' };
  }

  const groupStudents = await User.find({ role: 'student', groupe: aff.groupe }).select('_id nom');
  const nameById = new Map(groupStudents.map((s) => [s._id.toString(), s.nom]));

  const result: BulkGradeResult = { ...empty, success: true };

  for (const entry of input.entries) {
    const raw = (entry.valeur ?? '').trim();
    const nom = nameById.get(entry.etudiant);
    if (!nom) {
      result.invalid.push({ etudiant: entry.etudiant, raison: 'Étudiant hors du groupe' });
      continue;
    }
    if (raw === '') {
      // A cell emptied by the teacher deletes the existing grade (confirmed in the UI beforehand).
      const del = await Note.deleteOne({ etudiant: entry.etudiant, matiere: aff.matiere, type: input.type });
      result.deleted += del.deletedCount;
      continue;
    }
    const valeur = parseGrade(raw);
    if (valeur === null) {
      result.invalid.push({ etudiant: nom, raison: `« ${raw} » n’est pas une note entre 0 et 20` });
      continue;
    }
    const res = await persistGrade({
      etudiant: entry.etudiant,
      matiere: aff.matiere.toString(),
      type: input.type,
      valeur,
      commentaire: (entry.commentaire ?? '').trim(),
    });
    result[res.status]++;
    result.notifications += res.notifications;
  }

  if (result.created + result.updated + result.deleted > 0) revalidateGradeViews();
  return result;
}

export async function deleteGradeAction(formData: FormData) {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const id = formData.get('id') as string;
  const note = await Note.findById(id);
  if (!note) {
    return { success: false, error: 'Note introuvable.' };
  }

  if (!(await canManageGrade(session, note.etudiant.toString(), note.matiere.toString()))) {
    return { success: false, error: 'Vous n’êtes pas autorisé à supprimer cette note.' };
  }

  await Note.findByIdAndDelete(id);
  revalidateGradeViews();
  return { success: true, message: 'Note supprimée.' };
}

function revalidateGradeViews() {
  revalidatePath('/teacher/grades');
  revalidatePath('/teacher');
  revalidatePath('/student/grades');
  revalidatePath('/student');
}

/** Lance l'agent sur toutes les notes (matières de l'enseignant, ou toutes pour l'admin). */
export async function runGradeAgentScanAction() {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  let matiereIds: string[] | undefined;
  if (session.role === 'teacher') {
    const affs = await Affectation.find({ enseignant: session.id }).select('matiere');
    matiereIds = [...new Set(affs.map((a) => a.matiere.toString()))];
  }

  const result = await runGradeAgentScan({ matiereIds });
  revalidateGradeViews();
  return {
    success: true,
    message:
      result.created > 0
        ? `Analyse terminée : ${result.created} nouvelle(s) notification(s) envoyée(s).`
        : 'Analyse terminée : aucune nouvelle alerte.',
  };
}
