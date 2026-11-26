'use server';

import { revalidatePath } from 'next/cache';
import connectToDatabase from '@/lib/mongodb';
import { Note, TypeEvaluation } from '@/models/Note';
import { NoteHistory } from '@/models/NoteHistory';
import { Affectation } from '@/models/Affectation';
import { User } from '@/models/User';
import { requireAuth, SessionPayload } from '@/lib/auth';
import { runGradeAgentScan } from '@/lib/grade-agent';
import { analyzeLot } from '@/lib/grade-anomalies-server';
import type { Anomaly } from '@/lib/grade-anomalies';
import {
  Actor,
  GradeRuleError,
  PublicationEvent,
  deleteGrade,
  notifyPublications,
  publishDrafts,
  saveGrade,
} from '@/lib/grade-store';

const EVAL_TYPES: TypeEvaluation[] = ['DS', 'TP', 'examen'];

/** Parses "12", "12.5" or "12,5" into a grade; returns null when invalid or outside 0–20. */
function parseGrade(raw: string): number | null {
  const v = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(v) || v < 0 || v > 20) return null;
  // Grades are entered to the quarter point.
  return Math.round(v * 4) / 4;
}

const actorOf = (s: SessionPayload): Actor => ({ id: s.id, role: s.role });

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

function revalidateGradeViews() {
  revalidatePath('/teacher/grades');
  revalidatePath('/teacher');
  revalidatePath('/student/grades');
  revalidatePath('/student');
  revalidatePath('/admin/notes');
}

export async function saveGradeAction(formData: FormData) {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const etudiant = formData.get('etudiant') as string;
  const matiere = formData.get('matiere') as string;
  const type = formData.get('type') as TypeEvaluation;
  const valeurRaw = (formData.get('valeur') as string) ?? '';
  const commentaire = (formData.get('commentaire') as string)?.trim() || '';
  const statut = formData.get('statut') === 'brouillon' ? 'brouillon' : 'publiee';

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

  try {
    const res = await saveGrade({ etudiant, matiere, type, valeur, commentaire, statut, actor: actorOf(session) });
    const notifications = res.publication ? await notifyPublications([res.publication]) : 0;
    revalidateGradeViews();
    return {
      success: true,
      message: `Note de ${type} enregistrée (${valeur}/20).${
        notifications > 0 ? ` Agent : ${notifications} notification(s) envoyée(s).` : ''
      }`,
    };
  } catch (err) {
    if (err instanceof GradeRuleError) return { success: false, error: err.message };
    throw err;
  }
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
  published: number;
  drafts: number;
  notifications: number;
  invalid: { etudiant: string; raison: string }[];
  /** Suspicious grades found by the anomaly detection (lib/grade-anomalies.ts). */
  anomalies: Anomaly[];
  /** True when nothing was published because some anomalies still need the teacher's confirmation. */
  needsConfirmation: boolean;
}

const emptyBulk = (): BulkGradeResult => ({
  success: false,
  created: 0,
  updated: 0,
  unchanged: 0,
  deleted: 0,
  published: 0,
  drafts: 0,
  notifications: 0,
  invalid: [],
  anomalies: [],
  needsConfirmation: false,
});

/** Anomalies not yet confirmed by the teacher (a confirmation is tied to the grade value). */
const unconfirmed = (anomalies: Anomaly[], confirmed: string[] = []) =>
  anomalies.filter((a) => !confirmed.includes(a.key));

async function loadAffectation(session: SessionPayload, affectationId: string) {
  const aff = await Affectation.findById(affectationId);
  if (!aff || (session.role === 'teacher' && aff.enseignant.toString() !== session.id)) return null;
  return aff;
}

/**
 * Feuille de saisie : enregistre en une fois les notes d'un groupe pour une matière et un type.
 * mode 'brouillon' : invisibles pour les étudiants, l'agent ne se déclenche pas.
 * mode 'publier'   : visibles immédiatement, l'agent analyse chaque note publiée.
 */
export async function saveGradesBulkAction(input: {
  affectationId: string;
  type: TypeEvaluation;
  entries: BulkGradeEntry[];
  mode: 'brouillon' | 'publier';
  /** Keys of the anomalies the teacher has confirmed (see Anomaly.key). */
  confirmedAnomalies?: string[];
}): Promise<BulkGradeResult> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  if (!EVAL_TYPES.includes(input.type)) return { ...emptyBulk(), error: 'Type d’évaluation invalide.' };
  const aff = await loadAffectation(session, input.affectationId);
  if (!aff) return { ...emptyBulk(), error: 'Affectation introuvable ou non autorisée.' };

  const groupStudents = await User.find({ role: 'student', groupe: aff.groupe }).select('_id nom');
  const nameById = new Map(groupStudents.map((s) => [s._id.toString(), s.nom]));
  const matiere = aff.matiere.toString();
  const statut = input.mode === 'publier' ? 'publiee' : 'brouillon';
  const actor = actorOf(session);

  const result: BulkGradeResult = { ...emptyBulk(), success: true };

  // Anomaly detection on the lot as it will be after these changes. Publication waits for the
  // teacher's confirmation of each suspicious grade; drafts are saved and only flagged.
  const pending = new Map<string, number | null>();
  for (const e of input.entries) {
    if (!nameById.has(e.etudiant)) continue;
    const raw = (e.valeur ?? '').trim();
    if (raw === '') pending.set(e.etudiant, null);
    else {
      const v = parseGrade(raw);
      if (v !== null) pending.set(e.etudiant, v);
    }
  }
  const aPublier = new Set([...pending].filter(([, v]) => v !== null).map(([id]) => id));
  result.anomalies = await analyzeLot({ matiere, groupe: aff.groupe.toString(), type: input.type, pending, aPublier });
  if (input.mode === 'publier' && unconfirmed(result.anomalies, input.confirmedAnomalies).length > 0) {
    return { ...result, needsConfirmation: true };
  }
  const events: PublicationEvent[] = [];

  for (const entry of input.entries) {
    const raw = (entry.valeur ?? '').trim();
    const nom = nameById.get(entry.etudiant);
    if (!nom) {
      result.invalid.push({ etudiant: entry.etudiant, raison: 'Étudiant hors du groupe' });
      continue;
    }
    try {
      if (raw === '') {
        // A cell emptied by the teacher deletes the existing grade (confirmed in the UI beforehand).
        const existing = await Note.findOne({ etudiant: entry.etudiant, matiere, type: input.type }).select('_id');
        if (existing && (await deleteGrade(existing._id.toString(), actor))) result.deleted++;
        continue;
      }
      const valeur = parseGrade(raw);
      if (valeur === null) {
        result.invalid.push({ etudiant: nom, raison: `« ${raw} » n’est pas une note entre 0 et 20` });
        continue;
      }
      const res = await saveGrade({
        etudiant: entry.etudiant,
        matiere,
        type: input.type,
        valeur,
        commentaire: (entry.commentaire ?? '').trim(),
        statut,
        actor,
      });
      result[res.status]++;
      if (res.status !== 'unchanged') {
        if (statut === 'publiee') result.published++;
        else result.drafts++;
      }
      if (res.publication) events.push(res.publication);
    } catch (err) {
      if (err instanceof GradeRuleError) result.invalid.push({ etudiant: nom, raison: err.message });
      else throw err;
    }
  }

  result.notifications = await notifyPublications(events);
  if (result.created + result.updated + result.deleted > 0) revalidateGradeViews();
  return result;
}

/** Publication groupée : publie tous les brouillons d'une matière + groupe + type. */
export async function publishLotAction(input: {
  affectationId: string;
  type: TypeEvaluation;
  confirmedAnomalies?: string[];
}): Promise<BulkGradeResult> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();
  if (!EVAL_TYPES.includes(input.type)) return { ...emptyBulk(), error: 'Type d’évaluation invalide.' };
  const aff = await loadAffectation(session, input.affectationId);
  if (!aff) return { ...emptyBulk(), error: 'Affectation introuvable ou non autorisée.' };

  const students = await User.find({ role: 'student', groupe: aff.groupe }).select('_id');

  const drafts = await Note.find({
    matiere: aff.matiere,
    type: input.type,
    etudiant: { $in: students.map((s) => s._id) },
    statut: 'brouillon',
  }).select('etudiant');
  const anomalies = await analyzeLot({
    matiere: aff.matiere.toString(),
    groupe: aff.groupe.toString(),
    type: input.type,
    pending: new Map(),
    aPublier: new Set(drafts.map((d) => d.etudiant.toString())),
  });
  if (unconfirmed(anomalies, input.confirmedAnomalies).length > 0) {
    return { ...emptyBulk(), success: true, anomalies, needsConfirmation: true };
  }

  try {
    const events = await publishDrafts(
      { matiere: aff.matiere.toString(), etudiants: students.map((s) => s._id.toString()), type: input.type },
      actorOf(session)
    );
    const notifications = await notifyPublications(events);
    if (events.length > 0) revalidateGradeViews();
    return { ...emptyBulk(), success: true, published: events.length, notifications, anomalies };
  } catch (err) {
    if (err instanceof GradeRuleError) return { ...emptyBulk(), error: err.message };
    throw err;
  }
}

export async function deleteGradeAction(formData: FormData) {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const id = formData.get('id') as string;
  const motif = (formData.get('motif') as string) || undefined;
  const note = await Note.findById(id);
  if (!note) return { success: false, error: 'Note introuvable.' };
  if (!(await canManageGrade(session, note.etudiant.toString(), note.matiere.toString()))) {
    return { success: false, error: 'Vous n’êtes pas autorisé à supprimer cette note.' };
  }

  try {
    await deleteGrade(id, actorOf(session), motif);
  } catch (err) {
    if (err instanceof GradeRuleError) return { success: false, error: err.message };
    throw err;
  }
  revalidateGradeViews();
  return { success: true, message: 'Note supprimée.' };
}

export interface GradeHistoryItem {
  id: string;
  action: 'creation' | 'modification' | 'suppression' | 'statut';
  ancienneValeur: number | null;
  nouvelleValeur: number | null;
  ancienStatut: string | null;
  nouveauStatut: string | null;
  auteur: string;
  date: string;
  motif: string;
}

/** Historique d'une note, pour l'enseignant de la matière + groupe ou l'administration. */
export async function getGradeHistoryAction(
  noteId: string
): Promise<{ success: boolean; error?: string; items: GradeHistoryItem[] }> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();
  const first = await NoteHistory.findOne({ noteId }).select('etudiant matiere').lean();
  const note = first ?? (await Note.findById(noteId).select('etudiant matiere').lean());
  if (!note) return { success: true, items: [] };
  if (!(await canManageGrade(session, String(note.etudiant), String(note.matiere)))) {
    return { success: false, error: 'Accès refusé.', items: [] };
  }
  const entries = await NoteHistory.find({ noteId }).sort({ date: -1 }).populate('auteur', 'nom role').lean();
  return {
    success: true,
    items: entries.map((e) => {
      const auteur = e.auteur as unknown as { nom?: string; role?: string } | null;
      return {
        id: String(e._id),
        action: e.action,
        ancienneValeur: e.ancienneValeur,
        nouvelleValeur: e.nouvelleValeur,
        ancienStatut: e.ancienStatut,
        nouveauStatut: e.nouveauStatut,
        auteur: auteur?.nom ? `${auteur.nom}${auteur.role === 'admin' ? ' (administration)' : ''}` : 'Inconnu',
        date: new Date(e.date).toISOString(),
        motif: e.motif || '',
      };
    }),
  };
}

/** Lance l'agent sur toutes les notes publiées (matières de l'enseignant, ou toutes pour l'admin). */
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
