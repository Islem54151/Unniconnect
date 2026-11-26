/**
 * Agent de suivi des notes UniConnect.
 *
 * Runs after every grade is saved (and on demand as a full scan). It loads the data, applies the
 * configurable rules from lib/grade-rules.ts and stores the resulting notifications idempotently
 * (one notification per dedupeKey). Thresholds and enabled rules come from AgentConfig.
 */
import connectToDatabase from './mongodb';
import { Note, VISIBLE_NOTE_FILTER } from '@/models/Note';
import { Matiere } from '@/models/Matiere';
import { User } from '@/models/User';
import { Affectation } from '@/models/Affectation';
import { Notification, NotificationType } from '@/models/Notification';
import { EvalType, SimpleNote } from './grade-utils';
import { evaluateGradeRules } from './grade-rules';
import { getAgentConfig } from './agent-config';
import { recomputeRisks } from './grade-risk-server';

interface AgentInput {
  etudiantId: string;
  matiereId: string;
  type: EvalType;
  valeur: number;
  /** Value before this update, if the grade already existed. */
  previousValeur?: number | null;
  /** 'scan' skips event-based rules (regression, validation) that need a before/after. */
  mode?: 'event' | 'scan';
}

export interface AgentResult {
  created: number;
  alerts: { type: NotificationType; titre: string }[];
}

export async function runGradeAgent(input: AgentInput): Promise<AgentResult> {
  await connectToDatabase();
  const { etudiantId, matiereId, type, valeur, previousValeur, mode = 'event' } = input;

  const [config, student, matiere, notesDocs] = await Promise.all([
    getAgentConfig(),
    User.findById(etudiantId).select('nom groupe'),
    Matiere.findById(matiereId).select('nom code'),
    Note.find({ etudiant: etudiantId, matiere: matiereId, ...VISIBLE_NOTE_FILTER }).select('type valeur'),
  ]);
  if (!student || !matiere) return { created: 0, alerts: [] };

  let enseignantIds: string[] = [];
  if (config.regles.copieEnseignants) {
    const affFilter: Record<string, unknown> = { matiere: matiereId };
    if (student.groupe) affFilter.groupe = student.groupe;
    const affectations = await Affectation.find(affFilter).select('enseignant');
    enseignantIds = [...new Set(affectations.map((a) => a.enseignant.toString()))];
  }

  const notes: SimpleNote[] = notesDocs.map((n) => ({ type: n.type, valeur: n.valeur }));
  const pending = evaluateGradeRules(
    {
      etudiantId: etudiantId.toString(),
      etudiantNom: student.nom,
      matiereId: matiereId.toString(),
      matiereNom: matiere.nom,
      matiereCode: matiere.code,
      type,
      valeur,
      previousValeur,
      notes,
      enseignantIds,
      mode,
    },
    config
  );

  let created = 0;
  const alerts: AgentResult['alerts'] = [];
  for (const p of pending) {
    const res = await Notification.updateOne(
      { dedupeKey: p.dedupeKey },
      { $setOnInsert: { ...p, etudiant: etudiantId, matiere: matiereId, lu: false } },
      { upsert: true }
    );
    if (res.upsertedCount > 0) {
      created++;
      alerts.push({ type: p.type, titre: p.titre });
    }
  }

  return { created, alerts };
}

/** Full scan of all published grades and risk scores (after seeding and from the "Lancer l'agent" button). */
export async function runGradeAgentScan(filter: { matiereIds?: string[] } = {}): Promise<AgentResult> {
  await connectToDatabase();
  const query = {
    ...VISIBLE_NOTE_FILTER,
    ...(filter.matiereIds ? { matiere: { $in: filter.matiereIds } } : {}),
  };
  const notes = await Note.find(query).select('etudiant matiere type valeur');
  let created = 0;
  const alerts: AgentResult['alerts'] = [];
  for (const n of notes) {
    const r = await runGradeAgent({
      etudiantId: n.etudiant.toString(),
      matiereId: n.matiere.toString(),
      type: n.type,
      valeur: n.valeur,
      mode: 'scan',
    });
    created += r.created;
    alerts.push(...r.alerts);
  }
  // Failure-risk scores of every class (detects students entering the high-risk level).
  created += await recomputeRisks();
  return { created, alerts };
}
