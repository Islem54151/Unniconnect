/**
 * Détection d'anomalies de saisie avant publication (fonctions pures, sans base de données).
 * Rien n'est bloqué : les lignes suspectes sont signalées et l'enseignant doit les confirmer.
 *
 *  - ecart_type     : note à plus de `ecartTypeMax` écarts-types de la moyenne des AUTRES notes du lot
 *                     (lot d'au moins `minNotesEcartType` notes). La comparaison exclut la note testée :
 *                     incluse dans le calcul, une seule note aberrante parmi 5 ne dépasse jamais 1,79 écart-type.
 *                     L'écart-type des autres notes est l'écart-type d'échantillon (n − 1), sinon les
 *                     extrêmes d'un lot régulier (8, 10, 12, 14, 16) seraient signalés à tort.
 *  - note_uniforme  : tout le groupe a la même note (lot complet d'au moins `uniformeMin` notes)
 *  - erreur_virgule : note ≈ 10 × la moyenne des autres notes de l'étudiant (20 au lieu de 2), ou l'inverse
 *  - saut           : écart de plus de `sautMax` points avec l'évaluation précédente de la même matière
 */

export interface AnomalyConfig {
  actif: boolean;
  ecartTypeMax: number;
  minNotesEcartType: number;
  /** Minimum standard deviation used, so that a lot of identical grades does not flag every small difference. */
  ecartTypePlancher: number;
  uniformeMin: number;
  virguleTolerance: number;
  sautMax: number;
}

export type AnomalyRule = 'ecart_type' | 'note_uniforme' | 'erreur_virgule' | 'saut';

export interface LotRow {
  etudiantId: string;
  nom: string;
  valeur: number;
  /** True for the grades about to be published (only those can be flagged). */
  aPublier: boolean;
  /** The student's other grades (other subjects or evaluations), used for the decimal-point rule. */
  autresNotes: number[];
  /** Most recent other evaluation of the same subject. */
  precedente: { valeur: number; libelle: string } | null;
}

export interface Anomaly {
  key: string;
  etudiantId: string;
  nom: string;
  valeur: number;
  regle: AnomalyRule;
  raison: string;
}

const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ','));

export function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Population standard deviation. */
export function stdDev(values: number[]): number {
  const m = mean(values);
  return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / values.length);
}

/** Sample standard deviation (n − 1), the right estimator for the handful of grades of a lot. */
export function sampleStdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / (values.length - 1));
}

/** The key ties a confirmation to one value: changing the grade asks for a new confirmation. */
export function anomalyKey(etudiantId: string, regle: AnomalyRule, valeur: number): string {
  return `${etudiantId}:${regle}:${valeur}`;
}

/**
 * @param rows        every grade of the lot (one subject + group + evaluation type), after the pending changes
 * @param groupSize   number of students in the group (the uniform rule needs the whole group graded)
 */
export function detectAnomalies(rows: LotRow[], groupSize: number, cfg: AnomalyConfig): Anomaly[] {
  if (!cfg.actif) return [];
  const out: Anomaly[] = [];
  const push = (r: LotRow, regle: AnomalyRule, raison: string) =>
    out.push({ key: anomalyKey(r.etudiantId, regle, r.valeur), etudiantId: r.etudiantId, nom: r.nom, valeur: r.valeur, regle, raison });

  // 1. Far from the rest of the lot
  if (rows.length >= cfg.minNotesEcartType) {
    for (const r of rows) {
      if (!r.aPublier) continue;
      const others = rows.filter((o) => o !== r).map((o) => o.valeur);
      const m = mean(others);
      const sd = Math.max(sampleStdDev(others), cfg.ecartTypePlancher);
      const z = Math.abs(r.valeur - m) / sd;
      if (z > cfg.ecartTypeMax) {
        push(r, 'ecart_type', `${fmt(r.valeur)}/20 s’écarte de ${fmt(Number(z.toFixed(1)))} écarts-types de la moyenne du groupe (${fmt(Number(m.toFixed(2)))}/20).`);
      }
    }
  }

  // 2. Whole group with the same grade
  if (rows.length >= Math.max(cfg.uniformeMin, 2) && rows.length >= groupSize) {
    const first = rows[0].valeur;
    if (rows.every((r) => r.valeur === first)) {
      for (const r of rows) {
        if (r.aPublier) push(r, 'note_uniforme', `Tout le groupe a la même note (${fmt(first)}/20) : copier-coller ou barème à vérifier.`);
      }
    }
  }

  for (const r of rows) {
    if (!r.aPublier) continue;

    // 3. Decimal point probably misplaced (20 instead of 2, or 1,8 instead of 18)
    if (r.autresNotes.length >= 2) {
      const m = mean(r.autresNotes);
      const tol = cfg.virguleTolerance;
      if (r.valeur >= 10 && m <= 2 + tol && Math.abs(r.valeur / 10 - m) <= tol) {
        push(r, 'erreur_virgule', `${fmt(r.valeur)}/20 alors que ses autres notes tournent autour de ${fmt(Number(m.toFixed(1)))} : erreur de virgule probable (${fmt(r.valeur / 10)} ?).`);
      } else if (r.valeur <= 2 + tol && m >= 10 && Math.abs(r.valeur * 10 - m) <= tol * 10) {
        push(r, 'erreur_virgule', `${fmt(r.valeur)}/20 alors que ses autres notes tournent autour de ${fmt(Number(m.toFixed(1)))} : erreur de virgule probable (${fmt(Math.min(20, r.valeur * 10))} ?).`);
      }
    }

    // 4. Big jump from the previous evaluation of the same subject
    if (r.precedente && Math.abs(r.valeur - r.precedente.valeur) > cfg.sautMax) {
      push(r, 'saut', `Écart de ${fmt(Math.abs(r.valeur - r.precedente.valeur))} points avec la note de ${r.precedente.libelle} (${fmt(r.precedente.valeur)}/20).`);
    }
  }

  return out;
}

export function validateAnomalyConfig(c: AnomalyConfig): string[] {
  const errors: string[] = [];
  if (!(c.ecartTypeMax > 0)) errors.push('Le nombre d’écarts-types doit être strictement positif.');
  if (!(Number.isInteger(c.minNotesEcartType) && c.minNotesEcartType >= 3)) errors.push('Le nombre minimal de notes pour l’écart-type doit être un entier ≥ 3.');
  if (!(c.ecartTypePlancher > 0)) errors.push('L’écart-type minimal doit être strictement positif.');
  if (!(Number.isInteger(c.uniformeMin) && c.uniformeMin >= 2)) errors.push('Le nombre minimal de notes identiques doit être un entier ≥ 2.');
  if (!(c.virguleTolerance > 0 && c.virguleTolerance <= 5)) errors.push('La tolérance d’erreur de virgule doit être entre 0 et 5.');
  if (!(c.sautMax > 0 && c.sautMax <= 20)) errors.push('L’écart maximal avec l’évaluation précédente doit être entre 0 et 20.');
  return errors;
}
