'use server';

import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import connectToDatabase from '@/lib/mongodb';
import { requireAuth } from '@/lib/auth';
import { Matiere } from '@/models/Matiere';
import { DecisionJury } from '@/models/DecisionJury';
import { UniteEnseignement } from '@/models/UniteEnseignement';
import { getAgentConfig } from '@/lib/agent-config';
import { buildJuryBoard } from '@/lib/jury';
import { DECISION_LABELS, Decision, validateJuryPoints } from '@/lib/lmd';
import { GradeRuleError, lockMatieres } from '@/lib/grade-store';

export interface JuryActionResult {
  success: boolean;
  message: string;
}

const DECISIONS = Object.keys(DECISION_LABELS) as Decision[];

function revalidateJury() {
  revalidatePath('/admin/jury');
  revalidatePath('/admin/notes');
  revalidatePath('/student/grades');
}

async function isSemesterLocked(semestre: string) {
  const matieres = await Matiere.find({ semestre }).select('verrouillee').lean();
  return matieres.length > 0 && matieres.every((m) => m.verrouillee);
}

/**
 * Décision du jury pour un étudiant. Les points de jury s'ajoutent à la moyenne du semestre.
 * Admettre un étudiant que les règles n'admettent pas (même avec les points) exige un motif.
 * Chaque enregistrement est ajouté à l'historique de la décision.
 */
export async function saveDecisionAction(input: {
  etudiantId: string;
  semestre: string;
  decision: Decision;
  pointsJury: number;
  motif: string;
}): Promise<JuryActionResult> {
  const session = await requireAuth(['admin']);
  await connectToDatabase();
  if (!DECISIONS.includes(input.decision)) return { success: false, message: 'Décision inconnue.' };
  if (await isSemesterLocked(input.semestre)) {
    return { success: false, message: 'Semestre verrouillé : la délibération est close.' };
  }
  const config = await getAgentConfig();
  const points = Number(input.pointsJury) || 0;
  const pointsError = validateJuryPoints(points, config.lmd.pointsJuryMax);
  if (pointsError) return { success: false, message: pointsError };

  // Result with the new jury points, computed before anything is written.
  const board = await buildJuryBoard(input.semestre, { etudiantId: input.etudiantId, pointsJury: points });
  const row = board.filieres.flatMap((f) => f.rows).find((r) => r.etudiantId === input.etudiantId);
  if (!row) return { success: false, message: 'Étudiant absent de ce semestre.' };

  const motif = (input.motif ?? '').trim();
  const admits = input.decision === 'admis' || input.decision === 'admis_compensation';
  if (admits && !row.result.admis && motif.length < 3) {
    return {
      success: false,
      message: `Les règles n’admettent pas cet étudiant (moyenne ${row.result.moyenneFinale ?? '—'}) : indiquez le motif de la décision du jury.`,
    };
  }

  const r = row.result;
  await DecisionJury.updateOne(
    { etudiant: input.etudiantId, semestre: input.semestre },
    {
      $set: {
        decision: input.decision,
        pointsJury: points,
        moyenne: r.moyenne,
        moyenneFinale: r.moyenneFinale,
        creditsAcquis: r.creditsAcquis,
        creditsTotal: r.creditsTotal,
      },
      $push: {
        historique: {
          decision: input.decision,
          pointsJury: points,
          moyenne: r.moyenne,
          moyenneFinale: r.moyenneFinale,
          creditsAcquis: r.creditsAcquis,
          motif,
          auteur: new mongoose.Types.ObjectId(session.id),
          date: new Date(),
        },
      },
    },
    { upsert: true }
  );
  revalidateJury();
  return {
    success: true,
    message: `${row.nom} : ${DECISION_LABELS[input.decision]}${points > 0 ? ` avec ${points} point(s) de jury` : ''}.`,
  };
}

/** Clôture : toutes les décisions doivent être prises ; le semestre est ensuite verrouillé. */
export async function finaliserDeliberationAction(semestre: string): Promise<JuryActionResult> {
  const session = await requireAuth(['admin']);
  await connectToDatabase();
  const board = await buildJuryBoard(semestre);
  if (board.sansDecision > 0) {
    return { success: false, message: `${board.sansDecision} étudiant(s) sans décision : la délibération ne peut pas être close.` };
  }
  const matieres = await Matiere.find({ semestre, verrouillee: { $ne: true } }).select('_id').lean();
  try {
    if (matieres.length > 0) {
      await lockMatieres(matieres.map((m) => String(m._id)), { id: session.id, role: 'admin' }, `Délibération du semestre ${semestre}`);
    }
  } catch (err) {
    if (err instanceof GradeRuleError) return { success: false, message: err.message };
    throw err;
  }
  revalidateJury();
  return { success: true, message: `Délibération du semestre ${semestre} close : semestre verrouillé, procès-verbal disponible.` };
}

/* --- UNITÉS D'ENSEIGNEMENT --- */

export async function createUEAction(input: {
  code: string;
  nom: string;
  semestre: string;
  filiere: string;
  credits: number;
}): Promise<JuryActionResult> {
  await requireAuth(['admin']);
  await connectToDatabase();
  const code = input.code.trim().toUpperCase();
  if (!code || !input.nom.trim() || !input.semestre.trim() || !input.filiere) {
    return { success: false, message: 'Code, nom, semestre et filière sont obligatoires.' };
  }
  if (!(Number.isInteger(Number(input.credits)) && Number(input.credits) >= 1)) {
    return { success: false, message: 'Les crédits doivent être un entier positif.' };
  }
  if (await UniteEnseignement.exists({ code })) return { success: false, message: `Le code ${code} existe déjà.` };
  await UniteEnseignement.create({ code, nom: input.nom.trim(), semestre: input.semestre.trim(), filiere: input.filiere, credits: Number(input.credits) });
  revalidatePath('/admin/matieres');
  revalidateJury();
  return { success: true, message: `UE ${code} créée.` };
}

export async function deleteUEAction(id: string): Promise<JuryActionResult> {
  await requireAuth(['admin']);
  await connectToDatabase();
  const locked = await Matiere.exists({ ue: id, verrouillee: true });
  if (locked) return { success: false, message: 'Cette UE contient des matières verrouillées.' };
  await Matiere.updateMany({ ue: id }, { $set: { ue: null } });
  await UniteEnseignement.deleteOne({ _id: id });
  revalidatePath('/admin/matieres');
  revalidateJury();
  return { success: true, message: 'UE supprimée ; ses matières ne sont plus rattachées.' };
}

export async function assignMatiereUEAction(input: { matiereId: string; ueId: string | null }): Promise<JuryActionResult> {
  await requireAuth(['admin']);
  await connectToDatabase();
  const matiere = await Matiere.findById(input.matiereId);
  if (!matiere) return { success: false, message: 'Matière introuvable.' };
  if (matiere.verrouillee) return { success: false, message: 'Matière verrouillée : rattachement non modifiable.' };
  if (input.ueId) {
    const ue = await UniteEnseignement.findById(input.ueId).lean();
    if (!ue) return { success: false, message: 'UE introuvable.' };
    if (ue.semestre !== matiere.semestre || String(ue.filiere) !== String(matiere.filiere)) {
      return { success: false, message: 'L’UE doit être du même semestre et de la même filière que la matière.' };
    }
  }
  matiere.ue = input.ueId ? new mongoose.Types.ObjectId(input.ueId) : null;
  await matiere.save();
  revalidatePath('/admin/matieres');
  revalidateJury();
  return { success: true, message: input.ueId ? 'Matière rattachée à l’UE.' : 'Matière détachée de son UE.' };
}
