/**
 * Couche d'écriture des notes : toute création, modification, suppression, publication ou
 * changement de verrouillage passe par ici et laisse une entrée dans NoteHistory.
 * Les contrôles de rôle et d'affectation restent dans les Server Actions ; ce module applique
 * les règles de statut (lib/grade-status.ts) et prépare les événements pour l'agent.
 */
import mongoose from 'mongoose';
import connectToDatabase from './mongodb';
import { Note, AbsenceNote, StatutNote, TypeEvaluation } from '@/models/Note';
import { Matiere } from '@/models/Matiere';
import { NoteHistory, ActionHistorique } from '@/models/NoteHistory';
import { Reclamation } from '@/models/Reclamation';
import { checkGradeEdit, effectiveStatut, isPublicationEvent, lastPublishedValue, Role } from './grade-status';
import { runGradeAgent } from './grade-agent';
import { groupsOfStudents, recomputeRisks } from './grade-risk-server';

export interface Actor {
  id: string;
  role: Role;
}

export class GradeRuleError extends Error {}

/** Event handed to the agent when a student starts seeing a new value. */
export interface PublicationEvent {
  etudiantId: string;
  matiereId: string;
  type: TypeEvaluation;
  evaluation: string;
  valeur: number;
  absence: AbsenceNote | null;
  previousValeur: number | null;
}

async function writeHistory(entry: {
  noteId: mongoose.Types.ObjectId | string;
  etudiant: mongoose.Types.ObjectId | string;
  matiere: mongoose.Types.ObjectId | string;
  type: TypeEvaluation;
  evaluation: string;
  action: ActionHistorique;
  ancienneValeur: number | null;
  nouvelleValeur: number | null;
  ancienStatut: StatutNote | null;
  nouveauStatut: StatutNote | null;
  ancienneAbsence?: AbsenceNote | null;
  nouvelleAbsence?: AbsenceNote | null;
  auteur: string;
  motif?: string;
}) {
  await NoteHistory.create({ ...entry, motif: entry.motif ?? '', date: new Date() });
}

const evalOf = (n: { evaluation?: string; type: TypeEvaluation }) => n.evaluation || n.type;

async function previousPublished(noteId: mongoose.Types.ObjectId | string): Promise<number | null> {
  const entries = await NoteHistory.find({ noteId }).select('date nouvelleValeur nouveauStatut').lean();
  return lastPublishedValue(entries as { date: Date; nouvelleValeur: number | null; nouveauStatut: StatutNote | null }[]);
}

async function isMatiereLocked(matiereId: string): Promise<boolean> {
  const m = await Matiere.findById(matiereId).select('verrouillee').lean();
  return Boolean(m?.verrouillee);
}

export interface SaveGradeInput {
  etudiant: string;
  matiere: string;
  type: TypeEvaluation;
  /** Evaluation code within the subject (defaults to the type). */
  evaluation?: string;
  valeur: number;
  /** ABS (counted 0) or ABJ (excluded); the stored value is then 0. */
  absence?: AbsenceNote | null;
  commentaire: string;
  /** Requested status. Ignored for locked grades, which stay locked. */
  statut: 'brouillon' | 'publiee';
  actor: Actor;
  motif?: string;
}

export interface SaveGradeResult {
  status: 'created' | 'updated' | 'unchanged';
  noteId: string;
  publication: PublicationEvent | null;
}

export async function saveGrade(input: SaveGradeInput): Promise<SaveGradeResult> {
  await connectToDatabase();
  const { etudiant, matiere, type, commentaire, actor, motif } = input;
  const evaluation = input.evaluation || type;
  const absence = input.absence ?? null;
  const valeur = absence ? 0 : input.valeur;
  const existing = await Note.findOne({ etudiant, matiere, evaluation });
  const matiereLocked = await isMatiereLocked(matiere);

  const check = checkGradeEdit({ role: actor.role, statut: existing?.statut, matiereVerrouillee: matiereLocked, motif });
  if (!check.ok) throw new GradeRuleError(check.error);

  const before = existing
    ? { valeur: existing.valeur, statut: effectiveStatut(existing.statut), absence: existing.absence ?? null }
    : null;
  const targetStatut: StatutNote = check.locked ? 'verrouillee' : input.statut;
  const sameValue = before !== null && before.valeur === valeur && before.absence === absence;

  if (existing && sameValue && (existing.commentaire || '') === commentaire && before!.statut === targetStatut) {
    return { status: 'unchanged', noteId: existing._id.toString(), publication: null };
  }

  const prevPublished = existing ? await previousPublished(existing._id) : null;

  let noteId: mongoose.Types.ObjectId;
  if (existing) {
    existing.valeur = valeur;
    existing.absence = absence;
    existing.commentaire = commentaire;
    existing.statut = targetStatut;
    existing.date = new Date();
    await existing.save();
    noteId = existing._id as mongoose.Types.ObjectId;
  } else {
    const created = await Note.create({
      etudiant,
      matiere,
      type,
      evaluation,
      valeur,
      absence,
      commentaire,
      statut: targetStatut,
      date: new Date(),
    });
    noteId = created._id as mongoose.Types.ObjectId;
  }

  await writeHistory({
    noteId,
    etudiant,
    matiere,
    type,
    evaluation,
    action: !existing ? 'creation' : sameValue ? 'statut' : 'modification',
    ancienneValeur: before?.valeur ?? null,
    nouvelleValeur: valeur,
    ancienStatut: before?.statut ?? null,
    nouveauStatut: targetStatut,
    ancienneAbsence: before?.absence ?? null,
    nouvelleAbsence: absence,
    auteur: actor.id,
    motif,
  });

  const after = { valeur, statut: targetStatut, absence };
  return {
    status: existing ? 'updated' : 'created',
    noteId: noteId.toString(),
    publication: isPublicationEvent(before, after)
      ? { etudiantId: etudiant, matiereId: matiere, type, evaluation, valeur, absence, previousValeur: prevPublished }
      : null,
  };
}

export async function deleteGrade(noteId: string, actor: Actor, motif?: string): Promise<boolean> {
  await connectToDatabase();
  const note = await Note.findById(noteId);
  if (!note) return false;
  const check = checkGradeEdit({
    role: actor.role,
    statut: note.statut,
    matiereVerrouillee: await isMatiereLocked(note.matiere.toString()),
    motif,
  });
  if (!check.ok) throw new GradeRuleError(check.error);

  await Note.deleteOne({ _id: note._id });
  await writeHistory({
    noteId: note._id as mongoose.Types.ObjectId,
    etudiant: note.etudiant,
    matiere: note.matiere,
    type: note.type,
    evaluation: evalOf(note),
    action: 'suppression',
    ancienneValeur: note.valeur,
    nouvelleValeur: null,
    ancienStatut: effectiveStatut(note.statut),
    nouveauStatut: null,
    ancienneAbsence: note.absence ?? null,
    auteur: actor.id,
    motif,
  });
  return true;
}

/** Publishes every draft matching the filter (one subject, a set of students, one evaluation). */
export async function publishDrafts(
  filter: { matiere: string; etudiants: string[]; evaluation: string },
  actor: Actor
): Promise<PublicationEvent[]> {
  await connectToDatabase();
  if (await isMatiereLocked(filter.matiere)) {
    throw new GradeRuleError('Matière verrouillée après délibération : publication impossible.');
  }
  const drafts = await Note.find({
    matiere: filter.matiere,
    evaluation: filter.evaluation,
    etudiant: { $in: filter.etudiants },
    statut: 'brouillon',
  });
  const events: PublicationEvent[] = [];
  for (const d of drafts) {
    const prev = await previousPublished(d._id as mongoose.Types.ObjectId);
    d.statut = 'publiee';
    await d.save();
    await writeHistory({
      noteId: d._id as mongoose.Types.ObjectId,
      etudiant: d.etudiant,
      matiere: d.matiere,
      type: d.type,
      evaluation: evalOf(d),
      action: 'statut',
      ancienneValeur: d.valeur,
      nouvelleValeur: d.valeur,
      ancienStatut: 'brouillon',
      nouveauStatut: 'publiee',
      ancienneAbsence: d.absence ?? null,
      nouvelleAbsence: d.absence ?? null,
      auteur: actor.id,
    });
    events.push({
      etudiantId: d.etudiant.toString(),
      matiereId: d.matiere.toString(),
      type: d.type,
      evaluation: evalOf(d),
      valeur: d.valeur,
      absence: d.absence ?? null,
      previousValeur: prev,
    });
  }
  return events;
}

/**
 * Runs the grade agent for each publication, then recomputes the failure-risk scores of the
 * groups concerned (the class average moves for everyone). Returns the notifications created.
 */
export async function notifyPublications(events: PublicationEvent[]): Promise<number> {
  let created = 0;
  for (const e of events) {
    try {
      const r = await runGradeAgent({ ...e, mode: 'event' });
      created += r.created;
    } catch (err) {
      console.warn('[GradeAgent] failed:', err);
    }
  }
  if (events.length > 0) {
    try {
      created += await recomputeRisks(await groupsOfStudents([...new Set(events.map((e) => e.etudiantId))]));
    } catch (err) {
      console.warn('[GradeRisk] failed:', err);
    }
  }
  return created;
}

export interface LockResult {
  matieres: number;
  notes: number;
}

/** Locks subjects after deliberation. Refused while drafts remain, so nothing is locked unpublished. */
export async function lockMatieres(matiereIds: string[], actor: Actor, motif = ''): Promise<LockResult> {
  await connectToDatabase();
  const openClaims = await Reclamation.countDocuments({ matiere: { $in: matiereIds }, statut: 'ouverte' });
  if (openClaims > 0) {
    throw new GradeRuleError(`${openClaims} réclamation(s) en cours : elles doivent être traitées avant le verrouillage.`);
  }
  const drafts = await Note.countDocuments({ matiere: { $in: matiereIds }, statut: 'brouillon' });
  if (drafts > 0) {
    throw new GradeRuleError(
      `${drafts} note(s) encore en brouillon : publiez-les ou supprimez-les avant de verrouiller.`
    );
  }
  const notes = await Note.find({ matiere: { $in: matiereIds }, statut: { $ne: 'verrouillee' } });
  for (const n of notes) {
    const ancien = effectiveStatut(n.statut);
    n.statut = 'verrouillee';
    await n.save();
    await writeHistory({
      noteId: n._id as mongoose.Types.ObjectId,
      etudiant: n.etudiant,
      matiere: n.matiere,
      type: n.type,
      evaluation: evalOf(n),
      action: 'statut',
      ancienneValeur: n.valeur,
      nouvelleValeur: n.valeur,
      ancienStatut: ancien,
      nouveauStatut: 'verrouillee',
      auteur: actor.id,
      motif: motif || 'Verrouillage après délibération',
    });
  }
  const res = await Matiere.updateMany({ _id: { $in: matiereIds } }, { $set: { verrouillee: true } });
  return { matieres: res.modifiedCount, notes: notes.length };
}

export async function unlockMatieres(matiereIds: string[], actor: Actor, motif: string): Promise<LockResult> {
  if (actor.role !== 'admin') throw new GradeRuleError('Seule l’administration peut déverrouiller une matière.');
  if (!motif || motif.trim().length < 3) throw new GradeRuleError('Un motif est obligatoire pour déverrouiller.');
  await connectToDatabase();
  const notes = await Note.find({ matiere: { $in: matiereIds }, statut: 'verrouillee' });
  for (const n of notes) {
    n.statut = 'publiee';
    await n.save();
    await writeHistory({
      noteId: n._id as mongoose.Types.ObjectId,
      etudiant: n.etudiant,
      matiere: n.matiere,
      type: n.type,
      evaluation: evalOf(n),
      action: 'statut',
      ancienneValeur: n.valeur,
      nouvelleValeur: n.valeur,
      ancienStatut: 'verrouillee',
      nouveauStatut: 'publiee',
      auteur: actor.id,
      motif,
    });
  }
  const res = await Matiere.updateMany({ _id: { $in: matiereIds } }, { $set: { verrouillee: false } });
  return { matieres: res.modifiedCount, notes: notes.length };
}
