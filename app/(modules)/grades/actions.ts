'use server';

import { revalidatePath } from 'next/cache';
import mongoose from 'mongoose';
import connectToDatabase from '@/lib/mongodb';
import { Note, TypeEvaluation } from '@/models/Note';
import { NoteHistory } from '@/models/NoteHistory';
import { Affectation } from '@/models/Affectation';
import { Matiere } from '@/models/Matiere';
import { User } from '@/models/User';
import { requireAuth, SessionPayload } from '@/lib/auth';
import { runGradeAgentScan } from '@/lib/grade-agent';
import { canManageGrade } from '@/lib/grade-access';
import { analyzeLot } from '@/lib/grade-anomalies-server';
import { getAgentConfig } from '@/lib/agent-config';
import type { Anomaly } from '@/lib/grade-anomalies';
import { MAX_IMPORT_ROWS, validateImport } from '@/lib/grade-import';
import type { ImportContext, ImportLine, ImportRow } from '@/lib/grade-import';
import { effectiveStatut } from '@/lib/grade-status';
import { RATTRAPAGE_CODE, evaluationsOf, parseGradeInput } from '@/lib/grade-utils';
import {
  Actor,
  GradeRuleError,
  PublicationEvent,
  deleteGrade,
  notifyPublications,
  publishDrafts,
  saveGrade,
} from '@/lib/grade-store';

const actorOf = (s: SessionPayload): Actor => ({ id: s.id, role: s.role });

function revalidateGradeViews() {
  revalidatePath('/teacher/grades');
  revalidatePath('/teacher');
  revalidatePath('/student/grades');
  revalidatePath('/student');
  revalidatePath('/admin/notes');
}

/**
 * Resolves an evaluation code of a subject to its type. The resit evaluation is only
 * available while the resit session is open.
 */
async function resolveEvaluation(
  matiereId: string,
  code: string
): Promise<{ ok: true; type: TypeEvaluation; libelle: string } | { ok: false; error: string }> {
  if (code === RATTRAPAGE_CODE) {
    const config = await getAgentConfig();
    if (!config.rattrapage.sessionOuverte) {
      return { ok: false, error: 'La session de rattrapage n’est pas ouverte.' };
    }
    return { ok: true, type: 'rattrapage', libelle: 'Rattrapage' };
  }
  const matiere = await Matiere.findById(matiereId).select('evaluations').lean();
  const def = evaluationsOf(matiere).find((e) => e.code === code);
  if (!def) return { ok: false, error: 'Évaluation inconnue pour cette matière.' };
  return { ok: true, type: def.type, libelle: def.libelle };
}

export async function saveGradeAction(formData: FormData) {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const etudiant = formData.get('etudiant') as string;
  const matiere = formData.get('matiere') as string;
  const evaluation = (formData.get('evaluation') as string) || (formData.get('type') as string) || '';
  const commentaire = (formData.get('commentaire') as string)?.trim() || '';
  const statut = formData.get('statut') === 'brouillon' ? 'brouillon' : 'publiee';
  const parsed = parseGradeInput((formData.get('valeur') as string) ?? '');

  if (!etudiant || !matiere || !evaluation || parsed.kind === 'empty') {
    return { success: false, error: 'Étudiant, matière, évaluation et note sont obligatoires.' };
  }
  if (parsed.kind === 'invalid') {
    return { success: false, error: 'La note doit être comprise entre 0 et 20, ou valoir ABS / ABJ.' };
  }
  const ev = await resolveEvaluation(matiere, evaluation);
  if (!ev.ok) return { success: false, error: ev.error };
  if (!(await canManageGrade(session, etudiant, matiere))) {
    return {
      success: false,
      error: 'Règle de gestion : Vous n’êtes pas affecté à cette matière pour le groupe de cet étudiant.',
    };
  }

  try {
    const res = await saveGrade({
      etudiant,
      matiere,
      type: ev.type,
      evaluation,
      valeur: parsed.kind === 'value' ? parsed.valeur : 0,
      absence: parsed.kind === 'absence' ? parsed.absence : null,
      commentaire,
      statut,
      actor: actorOf(session),
    });
    const notifications = res.publication ? await notifyPublications([res.publication]) : 0;
    revalidateGradeViews();
    return {
      success: true,
      message: `Note de ${ev.libelle} enregistrée.${notifications > 0 ? ` Agent : ${notifications} notification(s) envoyée(s).` : ''}`,
    };
  } catch (err) {
    if (err instanceof GradeRuleError) return { success: false, error: err.message };
    throw err;
  }
}

export interface BulkGradeEntry {
  etudiant: string;
  /** Grade ("12,5"), "ABS", "ABJ" or empty (deletes the existing grade). */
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
 * Feuille de saisie : enregistre en une fois les notes d'un groupe pour une matière et une évaluation.
 * mode 'brouillon' : invisibles pour les étudiants, l'agent ne se déclenche pas.
 * mode 'publier'   : visibles immédiatement, l'agent analyse chaque note publiée.
 */
export async function saveGradesBulkAction(input: {
  affectationId: string;
  /** Evaluation code of the subject (e.g. 'DS', 'DS2', 'examen', 'rattrapage'). */
  evaluation: string;
  entries: BulkGradeEntry[];
  mode: 'brouillon' | 'publier';
  /** Keys of the anomalies the teacher has confirmed (see Anomaly.key). */
  confirmedAnomalies?: string[];
}): Promise<BulkGradeResult> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const aff = await loadAffectation(session, input.affectationId);
  if (!aff) return { ...emptyBulk(), error: 'Affectation introuvable ou non autorisée.' };
  const matiere = aff.matiere.toString();
  const ev = await resolveEvaluation(matiere, input.evaluation);
  if (!ev.ok) return { ...emptyBulk(), error: ev.error };

  const groupStudents = await User.find({ role: 'student', groupe: aff.groupe }).select('_id nom');
  const nameById = new Map(groupStudents.map((s) => [s._id.toString(), s.nom]));
  const statut = input.mode === 'publier' ? 'publiee' : 'brouillon';
  const actor = actorOf(session);

  const result: BulkGradeResult = { ...emptyBulk(), success: true };

  // Anomaly detection on the lot as it will be after these changes. Publication waits for the
  // teacher's confirmation of each suspicious grade; drafts are saved and only flagged.
  const pending = new Map<string, number | null>();
  for (const e of input.entries) {
    if (!nameById.has(e.etudiant)) continue;
    const p = parseGradeInput(e.valeur);
    if (p.kind === 'value') pending.set(e.etudiant, p.valeur);
    else if (p.kind === 'empty' || p.kind === 'absence') pending.set(e.etudiant, null);
  }
  const aPublier = new Set([...pending].filter(([, v]) => v !== null).map(([id]) => id));
  result.anomalies = await analyzeLot({
    matiere,
    groupe: aff.groupe.toString(),
    evaluation: input.evaluation,
    pending,
    aPublier,
  });
  if (input.mode === 'publier' && unconfirmed(result.anomalies, input.confirmedAnomalies).length > 0) {
    return { ...result, needsConfirmation: true };
  }
  const events: PublicationEvent[] = [];

  for (const entry of input.entries) {
    const nom = nameById.get(entry.etudiant);
    if (!nom) {
      result.invalid.push({ etudiant: entry.etudiant, raison: 'Étudiant hors du groupe' });
      continue;
    }
    const p = parseGradeInput(entry.valeur);
    try {
      if (p.kind === 'empty') {
        // A cell emptied by the teacher deletes the existing grade (confirmed in the UI beforehand).
        const existing = await Note.findOne({ etudiant: entry.etudiant, matiere, evaluation: input.evaluation }).select('_id');
        if (existing && (await deleteGrade(existing._id.toString(), actor))) result.deleted++;
        continue;
      }
      if (p.kind === 'invalid') {
        result.invalid.push({ etudiant: nom, raison: `« ${entry.valeur.trim()} » n’est ni une note entre 0 et 20, ni ABS / ABJ` });
        continue;
      }
      const res = await saveGrade({
        etudiant: entry.etudiant,
        matiere,
        type: ev.type,
        evaluation: input.evaluation,
        valeur: p.kind === 'value' ? p.valeur : 0,
        absence: p.kind === 'absence' ? p.absence : null,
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

/** Publication groupée : publie tous les brouillons d'une matière + groupe + évaluation. */
export async function publishLotAction(input: {
  affectationId: string;
  evaluation: string;
  confirmedAnomalies?: string[];
}): Promise<BulkGradeResult> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();
  const aff = await loadAffectation(session, input.affectationId);
  if (!aff) return { ...emptyBulk(), error: 'Affectation introuvable ou non autorisée.' };
  const ev = await resolveEvaluation(aff.matiere.toString(), input.evaluation);
  if (!ev.ok) return { ...emptyBulk(), error: ev.error };

  const students = await User.find({ role: 'student', groupe: aff.groupe }).select('_id');

  const drafts = await Note.find({
    matiere: aff.matiere,
    evaluation: input.evaluation,
    etudiant: { $in: students.map((s) => s._id) },
    statut: 'brouillon',
  }).select('etudiant absence');
  const anomalies = await analyzeLot({
    matiere: aff.matiere.toString(),
    groupe: aff.groupe.toString(),
    evaluation: input.evaluation,
    pending: new Map(),
    aPublier: new Set(drafts.filter((d) => !d.absence).map((d) => d.etudiant.toString())),
  });
  if (unconfirmed(anomalies, input.confirmedAnomalies).length > 0) {
    return { ...emptyBulk(), success: true, anomalies, needsConfirmation: true };
  }

  try {
    const events = await publishDrafts(
      { matiere: aff.matiere.toString(), etudiants: students.map((s) => s._id.toString()), evaluation: input.evaluation },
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
  ancienneAbsence: string | null;
  nouvelleAbsence: string | null;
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
        ancienneAbsence: e.ancienneAbsence ?? null,
        nouvelleAbsence: e.nouvelleAbsence ?? null,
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

/* --- IMPORT CSV / EXCEL --- */

export interface ImportPreview {
  success: boolean;
  error?: string;
  lines: ImportLine[];
  counts: { ok: number; avertissement: number; erreur: number };
}

/** Builds the validation context of a lot (group students, existing grades of this evaluation). */
async function importContext(
  aff: { matiere: mongoose.Types.ObjectId; groupe: mongoose.Types.ObjectId },
  evaluation: string
): Promise<ImportContext> {
  const [students, matiere] = await Promise.all([
    User.find({ role: 'student', groupe: aff.groupe }).select('_id nom email').lean(),
    Matiere.findById(aff.matiere).select('verrouillee').lean(),
  ]);
  const existing = await Note.find({
    matiere: aff.matiere,
    evaluation,
    etudiant: { $in: students.map((s) => s._id) },
  })
    .select('etudiant statut valeur absence')
    .lean();
  return {
    students: new Map(students.map((s) => [s.email.toLowerCase(), { id: String(s._id), nom: s.nom }])),
    existing: new Map(
      existing.map((n) => [
        String(n.etudiant),
        { statut: effectiveStatut(n.statut), affichage: n.absence ?? `${n.valeur}/20` },
      ])
    ),
    matiereVerrouillee: Boolean(matiere?.verrouillee),
  };
}

const countLines = (lines: ImportLine[]) => ({
  ok: lines.filter((l) => l.statut === 'ok').length,
  avertissement: lines.filter((l) => l.statut === 'avertissement').length,
  erreur: lines.filter((l) => l.statut === 'erreur').length,
});

/** Aperçu : valide chaque ligne du fichier sans rien enregistrer. */
export async function previewImportAction(input: {
  affectationId: string;
  evaluation: string;
  rows: ImportRow[];
}): Promise<ImportPreview> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();
  const empty = { success: false, lines: [], counts: { ok: 0, avertissement: 0, erreur: 0 } };
  if (!Array.isArray(input.rows) || input.rows.length === 0) return { ...empty, error: 'Aucune ligne à importer.' };
  if (input.rows.length > MAX_IMPORT_ROWS) return { ...empty, error: `${MAX_IMPORT_ROWS} lignes au maximum par import.` };
  const aff = await loadAffectation(session, input.affectationId);
  if (!aff) return { ...empty, error: 'Affectation introuvable ou non autorisée.' };
  const ev = await resolveEvaluation(aff.matiere.toString(), input.evaluation);
  if (!ev.ok) return { ...empty, error: ev.error };

  const lines = validateImport(input.rows, await importContext(aff, input.evaluation));
  return { success: true, lines, counts: countLines(lines) };
}

/**
 * Import : les lignes valides (y compris avec avertissement) sont enregistrées en brouillon,
 * avec historique. Les lignes en erreur sont ignorées. La validation est refaite côté serveur.
 */
export async function importGradesAction(input: {
  affectationId: string;
  evaluation: string;
  rows: ImportRow[];
}): Promise<ImportPreview & { imported: number }> {
  const preview = await previewImportAction(input);
  if (!preview.success) return { ...preview, imported: 0 };
  const session = await requireAuth(['teacher', 'admin']);
  const aff = (await loadAffectation(session, input.affectationId))!;
  const ev = await resolveEvaluation(aff.matiere.toString(), input.evaluation);
  if (!ev.ok) return { ...preview, success: false, error: ev.error, imported: 0 };

  let imported = 0;
  const lines = [...preview.lines];
  for (const [i, line] of lines.entries()) {
    if (line.statut === 'erreur' || !line.etudiantId) continue;
    try {
      const res = await saveGrade({
        etudiant: line.etudiantId,
        matiere: aff.matiere.toString(),
        type: ev.type,
        evaluation: input.evaluation,
        valeur: line.parsed.kind === 'value' ? line.parsed.valeur : 0,
        absence: line.parsed.kind === 'absence' ? line.parsed.absence : null,
        commentaire: line.commentaire.trim(),
        statut: 'brouillon',
        actor: actorOf(session),
        motif: 'Import de fichier',
      });
      if (res.status !== 'unchanged') imported++;
    } catch (err) {
      if (!(err instanceof GradeRuleError)) throw err;
      lines[i] = { ...line, statut: 'erreur', messages: [...line.messages, err.message] };
    }
  }
  if (imported > 0) revalidateGradeViews();
  return { ...preview, lines, counts: countLines(lines), imported };
}
