/**
 * Règles de publication et de verrouillage des notes (fonctions pures).
 *  - brouillon   : visible par l'enseignant seulement, n'active pas l'agent
 *  - publiee     : visible par l'étudiant ; la publication active l'agent
 *  - verrouillee : après délibération ; seul l'admin peut la modifier, avec un motif
 */
export type StatutNote = 'brouillon' | 'publiee' | 'verrouillee';
export type Role = 'admin' | 'teacher' | 'student';

export const STATUT_LABELS: Record<StatutNote, string> = {
  brouillon: 'Brouillon',
  publiee: 'Publiée',
  verrouillee: 'Verrouillée',
};

/** Grades created before the status field existed have no status: they count as published. */
export function effectiveStatut(statut: StatutNote | null | undefined): StatutNote {
  return statut ?? 'publiee';
}

export function isVisibleToStudent(statut: StatutNote | null | undefined): boolean {
  return effectiveStatut(statut) !== 'brouillon';
}

export interface EditCheckInput {
  role: Role;
  statut: StatutNote | null | undefined;
  matiereVerrouillee: boolean;
  motif?: string;
}

export type EditCheck = { ok: true; locked: boolean } | { ok: false; error: string };

/** Whether a grade (existing or to be created in this subject) can be written by this role. */
export function checkGradeEdit({ role, statut, matiereVerrouillee, motif }: EditCheckInput): EditCheck {
  const locked = matiereVerrouillee || effectiveStatut(statut) === 'verrouillee';
  if (!locked) return { ok: true, locked: false };
  if (role !== 'admin') {
    return { ok: false, error: 'Note verrouillée après délibération : seule l’administration peut la modifier.' };
  }
  if (!motif || motif.trim().length < 3) {
    return { ok: false, error: 'Un motif est obligatoire pour modifier une note verrouillée.' };
  }
  return { ok: true, locked: true };
}

export interface HistoryLike {
  date: Date | string;
  nouvelleValeur: number | null;
  nouveauStatut: StatutNote | null;
}

/** Last value the student could see, read from the history (null if never published). */
export function lastPublishedValue(entries: HistoryLike[]): number | null {
  const sorted = [...entries].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  for (const e of sorted) {
    if (e.nouveauStatut && e.nouveauStatut !== 'brouillon' && e.nouvelleValeur !== null) return e.nouvelleValeur;
  }
  return null;
}

/**
 * Whether a write is a publication event for the agent: the student now sees a new value
 * (first publication, or a published value that changed).
 */
export function isPublicationEvent(
  before: { valeur: number; statut: StatutNote; absence?: 'ABS' | 'ABJ' | null } | null,
  after: { valeur: number; statut: StatutNote; absence?: 'ABS' | 'ABJ' | null }
): boolean {
  if (after.statut === 'brouillon') return false;
  if (!before || before.statut === 'brouillon') return true;
  return before.valeur !== after.valeur || (before.absence ?? null) !== (after.absence ?? null);
}
