/**
 * Règles LMD de délibération (fonctions pures, configurables car elles varient selon l'établissement).
 *
 *  - Moyenne d'UE      : moyennes des matières pondérées par leur coefficient.
 *  - Moyenne semestre  : moyennes d'UE pondérées par leurs crédits ECTS.
 *  - UE validée        : moyenne d'UE ≥ seuil (compensation entre matières de l'UE) ou, sans
 *                        compensation interne, toutes ses matières ≥ seuil.
 *  - Semestre admis    : toutes les UE validées ; ou, avec compensation entre UE, moyenne du
 *                        semestre (points de jury compris) ≥ seuil et aucune UE sous la note minimale.
 *  - Capitalisation    : une UE validée garde ses crédits même si le semestre n'est pas admis.
 *  - Cas limite        : moyenne du semestre dans [fourchetteBasse, fourchetteHaute[.
 */

export interface LmdConfig {
  seuilValidation: number;
  compensationIntraUE: boolean;
  compensationInterUE: boolean;
  /** Minimal UE average allowed for compensation between UEs (note éliminatoire). */
  noteMinUE: number;
  capitalisation: boolean;
  fourchetteBasse: number;
  fourchetteHaute: number;
}

export type Decision = 'admis' | 'admis_compensation' | 'rattrapage' | 'ajourne';

export const DECISION_LABELS: Record<Decision, string> = {
  admis: 'Admis',
  admis_compensation: 'Admis par compensation',
  rattrapage: 'Rattrapage',
  ajourne: 'Ajourné',
};

export interface SubjectResult {
  matiereId: string;
  code: string;
  nom: string;
  coefficient: number;
  credits: number;
  /** Subject average (null without any published grade). */
  moyenne: number | null;
  /** True when a resit grade can still change this subject (resit not graded yet). */
  rattrapagePossible: boolean;
}

export interface UEInput {
  id: string;
  code: string;
  nom: string;
  credits: number;
  matieres: SubjectResult[];
}

export type UEStatut = 'validee' | 'compensee' | 'non_validee' | 'non_evaluee';

export interface UEResult {
  id: string;
  code: string;
  nom: string;
  credits: number;
  moyenne: number | null;
  statut: UEStatut;
  creditsAcquis: number;
  matieres: SubjectResult[];
}

export interface SemesterResult {
  ues: UEResult[];
  /** Semester average without jury points. */
  moyenne: number | null;
  /** Semester average with jury points. */
  moyenneFinale: number | null;
  pointsJury: number;
  creditsAcquis: number;
  creditsTotal: number;
  admis: boolean;
  decisionProposee: Decision;
  casLimite: boolean;
  /** Points to add to the semester average to be admitted (null when already admitted or impossible). */
  pointsJuryNecessaires: number | null;
  /** UEs below the minimal grade: compensation between UEs is impossible. */
  uesEliminatoires: string[];
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function ueAverage(ue: UEInput): number | null {
  let s = 0;
  let c = 0;
  for (const m of ue.matieres) {
    if (m.moyenne === null) continue;
    s += m.moyenne * m.coefficient;
    c += m.coefficient;
  }
  return c > 0 ? s / c : null;
}

/** UE validated on its own (without compensation between UEs). */
export function ueValidated(ue: UEInput, cfg: LmdConfig): boolean {
  const avg = ueAverage(ue);
  if (avg === null) return false;
  if (cfg.compensationIntraUE) return avg >= cfg.seuilValidation;
  return ue.matieres.every((m) => m.moyenne !== null && m.moyenne >= cfg.seuilValidation);
}

export function computeSemester(ues: UEInput[], cfg: LmdConfig, pointsJury = 0): SemesterResult {
  const base = ues.map((ue) => ({ ue, moyenne: ueAverage(ue), direct: ueValidated(ue, cfg) }));

  let s = 0;
  let w = 0;
  for (const b of base) {
    if (b.moyenne === null) continue;
    s += b.moyenne * b.ue.credits;
    w += b.ue.credits;
  }
  const moyenne = w > 0 ? s / w : null;
  // Rounded to the hundredth, like every displayed average: 9.81 + 0.19 must give 10, not 9.999….
  const moyenneFinale = moyenne === null ? null : round2(Math.min(20, round2(moyenne) + pointsJury));
  const creditsTotal = ues.reduce((a, u) => a + u.credits, 0);

  const allEvaluated = base.every((b) => b.moyenne !== null);
  const allDirect = base.length > 0 && base.every((b) => b.direct);
  const eliminatoires = base.filter((b) => b.moyenne !== null && b.moyenne < cfg.noteMinUE).map((b) => b.ue.code);
  const compensable =
    cfg.compensationInterUE &&
    allEvaluated &&
    eliminatoires.length === 0 &&
    moyenneFinale !== null &&
    moyenneFinale >= cfg.seuilValidation;

  const admis = allDirect || compensable;
  const decisionProposee: Decision = allDirect
    ? 'admis'
    : compensable
    ? 'admis_compensation'
    : base.some((b) => !b.direct && b.ue.matieres.some((m) => m.rattrapagePossible && (m.moyenne ?? 0) < cfg.seuilValidation))
    ? 'rattrapage'
    : 'ajourne';

  const results: UEResult[] = base.map((b) => {
    const statut: UEStatut = b.moyenne === null ? 'non_evaluee' : b.direct ? 'validee' : admis ? 'compensee' : 'non_validee';
    const acquired = statut === 'validee' ? (admis || cfg.capitalisation) : statut === 'compensee';
    return {
      id: b.ue.id,
      code: b.ue.code,
      nom: b.ue.nom,
      credits: b.ue.credits,
      moyenne: b.moyenne === null ? null : round2(b.moyenne),
      statut,
      creditsAcquis: acquired ? b.ue.credits : 0,
      matieres: b.ue.matieres,
    };
  });

  const casLimite = moyenne !== null && moyenne >= cfg.fourchetteBasse && moyenne < cfg.fourchetteHaute;
  // Jury points can only help through compensation between UEs, and not past an eliminatory UE.
  const pointsJuryNecessaires =
    admis || moyenne === null || !cfg.compensationInterUE || !allEvaluated || eliminatoires.length > 0
      ? null
      : round2(Math.max(0, cfg.seuilValidation - moyenne));

  return {
    ues: results,
    moyenne: moyenne === null ? null : round2(moyenne),
    moyenneFinale: moyenneFinale === null ? null : round2(moyenneFinale),
    pointsJury,
    creditsAcquis: results.reduce((a, u) => a + u.creditsAcquis, 0),
    creditsTotal,
    admis,
    decisionProposee,
    casLimite,
    pointsJuryNecessaires,
    uesEliminatoires: eliminatoires,
  };
}

export function validateLmdConfig(c: LmdConfig): string[] {
  const errors: string[] = [];
  const g = (x: number) => Number.isFinite(x) && x >= 0 && x <= 20;
  if (!g(c.seuilValidation)) errors.push('Le seuil de validation doit être entre 0 et 20.');
  if (!g(c.noteMinUE)) errors.push('La note minimale d’UE doit être entre 0 et 20.');
  if (c.noteMinUE > c.seuilValidation) errors.push('La note minimale d’UE ne peut pas dépasser le seuil de validation.');
  if (!(g(c.fourchetteBasse) && g(c.fourchetteHaute) && c.fourchetteBasse < c.fourchetteHaute)) {
    errors.push('La fourchette des cas limites doit vérifier 0 ≤ basse < haute ≤ 20.');
  }
  return errors;
}

/** Jury points are a small, bounded adjustment. */
export function validateJuryPoints(points: number, max: number): string | null {
  if (!Number.isFinite(points) || points < 0) return 'Les points de jury doivent être positifs.';
  if (points > max) return `Les points de jury ne peuvent pas dépasser ${max}.`;
  return null;
}
