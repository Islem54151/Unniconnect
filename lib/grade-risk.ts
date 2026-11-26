/**
 * Score de risque d'échec (0–100), calcul déterministe et testé (aucun LLM).
 *
 * Cinq facteurs, chacun normalisé entre 0 (aucun risque) et 1 (risque maximal) :
 *  - moyenne   : écart entre la moyenne provisoire et le seuil de réussite
 *  - tendance  : pente des dernières évaluations (une baisse augmente le risque)
 *  - classe    : écart sous la moyenne des autres étudiants
 *  - matieres  : nombre de matières sous le seuil
 *  - assiduite : taux d'absence estimé (si le module présence fournit des données)
 * Un facteur sans données est ignoré et son poids est redistribué sur les autres.
 */

export type RiskFactorKey = 'moyenne' | 'tendance' | 'classe' | 'matieres' | 'assiduite';
export type RiskLevel = 'faible' | 'modere' | 'eleve';

export interface RiskConfig {
  actif: boolean;
  poids: Record<RiskFactorKey, number>;
  /** Points under (seuil + echelleMoyenne) → 0, at (seuil − echelleMoyenne) → 1. */
  echelleMoyenne: number;
  /** Slope (points per evaluation) that counts as maximal risk. */
  echelleTendance: number;
  /** Number of last evaluations used for the trend. */
  tendanceDernieres: number;
  /** Points under the class average that count as maximal risk. */
  echelleClasse: number;
  /** Number of subjects in danger that counts as maximal risk. */
  echelleMatieres: number;
  /** Absence rate (0–1) that counts as maximal risk. */
  echelleAssiduite: number;
  /** Weight of a late arrival compared with an absence. */
  poidsRetard: number;
  /** Weeks used to estimate the number of sessions held (the attendance module only records absences). */
  semainesReference: number;
  seuilModere: number;
  seuilEleve: number;
}

export const FACTOR_LABELS: Record<RiskFactorKey, string> = {
  moyenne: 'Moyenne provisoire',
  tendance: 'Tendance des dernières notes',
  classe: 'Écart à la moyenne de la classe',
  matieres: 'Matières en danger',
  assiduite: 'Assiduité',
};

export interface RiskInput {
  /** Provisional average (null without any published grade). */
  moyenne: number | null;
  /** Published grades in chronological order. */
  notesChrono: number[];
  /** Average of the other students (null if none). */
  moyenneClasse: number | null;
  /** Number of subjects under the pass mark. */
  matieresEnDanger: number;
  /** Estimated absence rate between 0 and 1 (null if no attendance data). */
  tauxAbsence: number | null;
}

export interface RiskFactor {
  cle: RiskFactorKey;
  libelle: string;
  /** Normalised risk between 0 and 1. */
  valeur: number;
  /** Effective weight after redistribution (sums to 1 over available factors). */
  poids: number;
  /** Contribution to the score, in points (0–100). */
  contribution: number;
  detail: string;
}

export interface RiskResult {
  score: number;
  niveau: RiskLevel;
  facteurs: RiskFactor[];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ','));

/** Least-squares slope of the values against their index (points per evaluation). */
export function slope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  const my = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  values.forEach((y, x) => {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  });
  return num / den;
}

export function riskLevel(score: number, cfg: Pick<RiskConfig, 'seuilModere' | 'seuilEleve'>): RiskLevel {
  if (score > cfg.seuilEleve) return 'eleve';
  if (score >= cfg.seuilModere) return 'modere';
  return 'faible';
}

/** Returns null when there is nothing to assess (no published grade). */
export function computeRisk(input: RiskInput, cfg: RiskConfig, seuilReussite: number): RiskResult | null {
  if (input.moyenne === null) return null;
  const raw: { cle: RiskFactorKey; valeur: number; detail: string }[] = [];

  raw.push({
    cle: 'moyenne',
    valeur: clamp01((seuilReussite + cfg.echelleMoyenne - input.moyenne) / (2 * cfg.echelleMoyenne)),
    detail: `${fmt(Number(input.moyenne.toFixed(2)))}/20 pour un seuil de ${fmt(seuilReussite)}/20`,
  });

  const recent = input.notesChrono.slice(-cfg.tendanceDernieres);
  if (recent.length >= 2) {
    const p = slope(recent);
    raw.push({
      cle: 'tendance',
      valeur: clamp01(-p / cfg.echelleTendance),
      detail: `${p >= 0 ? '+' : ''}${fmt(Number(p.toFixed(2)))} point(s) par évaluation sur les ${recent.length} dernières`,
    });
  }

  if (input.moyenneClasse !== null) {
    raw.push({
      cle: 'classe',
      valeur: clamp01((input.moyenneClasse - input.moyenne) / cfg.echelleClasse),
      detail: `moyenne de la classe : ${fmt(Number(input.moyenneClasse.toFixed(2)))}/20`,
    });
  }

  raw.push({
    cle: 'matieres',
    valeur: clamp01(input.matieresEnDanger / cfg.echelleMatieres),
    detail: `${input.matieresEnDanger} matière(s) sous ${fmt(seuilReussite)}/20`,
  });

  if (input.tauxAbsence !== null) {
    raw.push({
      cle: 'assiduite',
      valeur: clamp01(input.tauxAbsence / cfg.echelleAssiduite),
      detail: `taux d’absence estimé : ${Math.round(input.tauxAbsence * 100)} %`,
    });
  }

  const totalPoids = raw.reduce((a, f) => a + Math.max(0, cfg.poids[f.cle]), 0);
  if (totalPoids <= 0) return null;

  const facteurs: RiskFactor[] = raw.map((f) => {
    const poids = Math.max(0, cfg.poids[f.cle]) / totalPoids;
    return {
      cle: f.cle,
      libelle: FACTOR_LABELS[f.cle],
      valeur: Number(f.valeur.toFixed(3)),
      poids: Number(poids.toFixed(3)),
      contribution: Number((poids * f.valeur * 100).toFixed(1)),
      detail: f.detail,
    };
  });
  const score = Math.round(facteurs.reduce((a, f) => a + f.poids * f.valeur, 0) * 100);
  return { score, niveau: riskLevel(score, cfg), facteurs };
}

/** Estimated absence rate: (absences + poidsRetard × late arrivals) / sessions expected. */
export function absenceRate(
  absences: number,
  retards: number,
  seancesHebdo: number,
  cfg: Pick<RiskConfig, 'poidsRetard' | 'semainesReference'>
): number | null {
  const attendues = seancesHebdo * cfg.semainesReference;
  if (attendues <= 0) return null;
  return Math.min(1, (absences + cfg.poidsRetard * retards) / attendues);
}

const ADVICE: Record<RiskFactorKey, string> = {
  moyenne:
    'Votre moyenne est sous le seuil de réussite : utilisez le simulateur d’examen pour connaître la note à viser et concentrez vos révisions sur cette matière.',
  tendance:
    'Vos dernières notes sont en baisse : reprenez les chapitres récents et demandez un retour à votre enseignant sur votre dernière copie.',
  classe:
    'Vous êtes en dessous de la moyenne de la classe : profitez des séances de TD et des permanences pour poser vos questions.',
  matieres:
    'Plusieurs matières sont en danger : organisez un planning de révision qui commence par les matières à fort coefficient.',
  assiduite:
    'Vos absences pèsent sur vos résultats : assistez à toutes les séances et déposez vos justificatifs dans l’espace Absences.',
};

/** Up to `max` pieces of advice, from the factors that weigh most in the score. */
export function riskAdvice(result: RiskResult, max = 3): string[] {
  return [...result.facteurs]
    .filter((f) => f.contribution >= 5)
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, max)
    .map((f) => ADVICE[f.cle]);
}

export function validateRiskConfig(c: RiskConfig): string[] {
  const errors: string[] = [];
  const poids = Object.values(c.poids);
  if (poids.some((p) => !(p >= 0))) errors.push('Les poids des facteurs de risque doivent être positifs ou nuls.');
  if (!(poids.reduce((a, b) => a + b, 0) > 0)) errors.push('Au moins un facteur de risque doit avoir un poids positif.');
  for (const [k, label] of [
    ['echelleMoyenne', 'L’échelle de la moyenne'],
    ['echelleTendance', 'L’échelle de la tendance'],
    ['echelleClasse', 'L’échelle de l’écart à la classe'],
    ['echelleMatieres', 'L’échelle des matières en danger'],
    ['echelleAssiduite', 'L’échelle d’assiduité'],
    ['semainesReference', 'Le nombre de semaines de référence'],
  ] as const) {
    if (!(c[k] > 0)) errors.push(`${label} doit être strictement positive.`);
  }
  if (!(Number.isInteger(c.tendanceDernieres) && c.tendanceDernieres >= 2)) {
    errors.push('La tendance doit porter sur au moins 2 évaluations.');
  }
  if (!(c.poidsRetard >= 0 && c.poidsRetard <= 1)) errors.push('Le poids d’un retard doit être entre 0 et 1.');
  if (!(c.seuilModere >= 0 && c.seuilEleve <= 100 && c.seuilModere < c.seuilEleve)) {
    errors.push('Les seuils de risque doivent vérifier 0 ≤ modéré < élevé ≤ 100.');
  }
  return errors;
}
