'use server';

import { revalidatePath } from 'next/cache';
import mongoose from 'mongoose';
import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { Note } from '@/models/Note';
import { Matiere } from '@/models/Matiere';
import { User } from '@/models/User';
import { Notification } from '@/models/Notification';
import { Reclamation } from '@/models/Reclamation';
import { getAgentConfig } from '@/lib/agent-config';
import { canManageGrade, teachersOf } from '@/lib/grade-access';
import { checkOpenReclamation, checkResolveReclamation } from '@/lib/reclamation-rules';
import { GradeRuleError, notifyPublications, saveGrade } from '@/lib/grade-store';
import { evaluationLabel, evaluationsOf, formatGrade } from '@/lib/grade-utils';

export interface ReclamationResult {
  success: boolean;
  message: string;
}

const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : `${n}`.replace('.', ','));

function revalidateAll() {
  revalidatePath('/student/grades');
  revalidatePath('/student');
  revalidatePath('/teacher/grades');
  revalidatePath('/teacher');
}

async function notify(doc: {
  destinataire: string;
  titre: string;
  message: string;
  lien: string;
  gravite: 'info' | 'succes' | 'avertissement';
  dedupeKey: string;
  etudiant: string;
  matiere: string;
}) {
  await Notification.updateOne(
    { dedupeKey: doc.dedupeKey },
    { $setOnInsert: { ...doc, type: 'reclamation', lu: false } },
    { upsert: true }
  );
}

/** L'étudiant conteste une de ses notes publiées. */
export async function openReclamationAction(input: { noteId: string; motif: string }): Promise<ReclamationResult> {
  const session = await requireAuth(['student']);
  await connectToDatabase();

  const note = await Note.findById(input.noteId);
  if (!note || note.etudiant.toString() !== session.id) return { success: false, message: 'Note introuvable.' };

  const config = await getAgentConfig();
  const hasOpen = Boolean(await Reclamation.exists({ note: note._id, statut: 'ouverte' }));
  const check = checkOpenReclamation({
    noteStatut: note.statut,
    hasOpenReclamation: hasOpen,
    motif: input.motif ?? '',
    motifMin: config.reclamations.motifMin,
  });
  if (!check.ok) return { success: false, message: check.error };

  const rec = await Reclamation.create({
    note: note._id,
    etudiant: note.etudiant,
    matiere: note.matiere,
    type: note.type,
    evaluation: note.evaluation || note.type,
    valeurContestee: note.valeur,
    motif: input.motif.trim(),
  });

  const [matiere, student] = await Promise.all([
    Matiere.findById(note.matiere).select('nom evaluations').lean(),
    User.findById(session.id).select('nom').lean(),
  ]);
  for (const tid of await teachersOf(session.id, note.matiere.toString())) {
    await notify({
      destinataire: tid,
      titre: `Nouvelle réclamation : ${student?.nom ?? 'un étudiant'} (${matiere?.nom ?? 'matière'})`,
      message: `${student?.nom ?? 'Un étudiant'} conteste sa note de ${evaluationLabel(note.evaluation || note.type, evaluationsOf(matiere))} (${formatGrade(note)}) : « ${input.motif.trim()} »`,
      lien: '/teacher/grades#reclamations',
      gravite: 'avertissement',
      dedupeKey: `reclamation:ouverte:${rec._id}:${tid}`,
      etudiant: session.id,
      matiere: note.matiere.toString(),
    });
  }

  revalidateAll();
  return { success: true, message: 'Réclamation envoyée. Votre enseignant a été prévenu.' };
}

/**
 * L'enseignant (ou l'administration) traite une réclamation.
 * Acceptée : la note est corrigée (historique « Réclamation acceptée », agent et score de risque relancés).
 * Refusée : la réponse est obligatoire.
 */
export async function resolveReclamationAction(input: {
  id: string;
  decision: 'acceptee' | 'rejetee';
  nouvelleValeur?: string;
  reponse: string;
}): Promise<ReclamationResult> {
  const session = await requireAuth(['teacher', 'admin']);
  await connectToDatabase();

  const rec = await Reclamation.findById(input.id);
  if (!rec) return { success: false, message: 'Réclamation introuvable.' };
  if (!(await canManageGrade(session, rec.etudiant.toString(), rec.matiere.toString()))) {
    return { success: false, message: 'Vous n’êtes pas autorisé à traiter cette réclamation.' };
  }
  const note = await Note.findById(rec.note);
  if (!note) return { success: false, message: 'La note contestée n’existe plus.' };

  const raw = (input.nouvelleValeur ?? '').trim().replace(',', '.');
  const parsed = raw === '' ? null : Math.round(Number(raw) * 4) / 4;
  const reponse = (input.reponse ?? '').trim();
  const check = checkResolveReclamation({
    statut: rec.statut,
    decision: input.decision,
    valeurActuelle: note.valeur,
    nouvelleValeur: input.decision === 'acceptee' ? parsed : null,
    reponse,
  });
  if (!check.ok) return { success: false, message: check.error };

  if (input.decision === 'acceptee') {
    try {
      const res = await saveGrade({
        etudiant: note.etudiant.toString(),
        matiere: note.matiere.toString(),
        type: note.type,
        evaluation: note.evaluation || note.type,
        absence: null,
        valeur: parsed!,
        commentaire: note.commentaire || '',
        statut: 'publiee',
        actor: { id: session.id, role: session.role === 'admin' ? 'admin' : 'teacher' },
        motif: `Réclamation acceptée${reponse ? ` : ${reponse}` : ''}`,
      });
      if (res.publication) await notifyPublications([res.publication]);
    } catch (err) {
      if (err instanceof GradeRuleError) return { success: false, message: err.message };
      throw err;
    }
  }

  rec.statut = input.decision;
  rec.reponse = reponse;
  rec.nouvelleValeur = input.decision === 'acceptee' ? parsed : null;
  rec.traiteePar = new mongoose.Types.ObjectId(session.id);
  rec.dateTraitement = new Date();
  await rec.save();

  const matiere = await Matiere.findById(rec.matiere).select('nom evaluations').lean();
  const label = `${evaluationLabel(rec.evaluation || rec.type, evaluationsOf(matiere))} de ${matiere?.nom ?? 'la matière'}`;
  await notify({
    destinataire: rec.etudiant.toString(),
    titre: input.decision === 'acceptee' ? `Réclamation acceptée (${matiere?.nom ?? 'matière'})` : `Réclamation refusée (${matiere?.nom ?? 'matière'})`,
    message:
      input.decision === 'acceptee'
        ? `Votre note de ${label} passe de ${fmt(rec.valeurContestee)}/20 à ${fmt(parsed!)}/20.${reponse ? ` Réponse : « ${reponse} »` : ''}`
        : `Votre note de ${label} reste à ${fmt(rec.valeurContestee)}/20. Réponse de l’enseignant : « ${reponse} »`,
    lien: '/student/grades#reclamations',
    gravite: input.decision === 'acceptee' ? 'succes' : 'info',
    dedupeKey: `reclamation:traitee:${rec._id}`,
    etudiant: rec.etudiant.toString(),
    matiere: rec.matiere.toString(),
  });

  revalidateAll();
  return {
    success: true,
    message: input.decision === 'acceptee' ? `Réclamation acceptée : note corrigée à ${fmt(parsed!)}/20.` : 'Réclamation refusée. L’étudiant a reçu votre réponse.',
  };
}
