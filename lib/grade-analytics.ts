/**
 * Analytique des notes et accompagnement de l'étudiant (fonctions pures, déterministes, testées).
 */
import {
  EvaluationDef,
  SimpleNote,
  codeOf,
  computeSubjectAverage,
  effectiveValue,
  requiredExamGrade,
} from './grade-utils';

/* ---------- Histogram ---------- */

export interface Bin {
  label: string;
  min: number;
  max: number;
  count: number;
}

/** Grades per range of `width` points over 0–20 (20 falls in the last range). */
export function histogram(values: number[], width = 2): Bin[] {
  const bins: Bin[] = [];
  for (let min = 0; min < 20; min += width) {
    const max = Math.min(20, min + width);
    bins.push({ label: `${min}–${max}`, min, max, count: 0 });
  }
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    const i = Math.min(bins.length - 1, Math.max(0, Math.floor(v / width)));
    bins[i].count++;
  }
  return bins;
}

/* ---------- Basic statistics ---------- */

export function average(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export function successRate(averages: number[], seuil: number): number | null {
  return averages.length ? (averages.filter((a) => a >= seuil).length / averages.length) * 100 : null;
}

/* ---------- Evolution DS → Examen ---------- */

export interface EvolutionPoint {
  code: string;
  libelle: string;
  moyenne: number | null;
  nbNotes: number;
}

/** Average of each evaluation of the subject, in the order of its scheme (ABJ left out, ABS counted 0). */
export function evaluationEvolution(notes: SimpleNote[], evaluations: EvaluationDef[]): EvolutionPoint[] {
  return evaluations.map((e) => {
    const vals = notes
      .filter((n) => codeOf(n) === e.code)
      .map((n) => effectiveValue(n))
      .filter((v): v is number => v !== null);
    const m = average(vals);
    return { code: e.code, libelle: e.libelle, moyenne: m === null ? null : round2(m), nbNotes: vals.length };
  });
}

/* ---------- Quartile (anonymous positioning) ---------- */

export type Quartile = 1 | 2 | 3 | 4;

/**
 * Quartile of `value` among the class averages (1 = top 25 %). Null when the class is smaller than
 * `minSize`, so that a student can never deduce another student's grades.
 */
export function quartileOf(value: number, classValues: number[], minSize: number): Quartile | null {
  if (classValues.length < Math.max(minSize, 4)) return null;
  const better = classValues.filter((v) => v > value).length;
  const rank = better / classValues.length; // share of the class strictly above
  if (rank < 0.25) return 1;
  if (rank < 0.5) return 2;
  if (rank < 0.75) return 3;
  return 4;
}

export const QUARTILE_LABELS: Record<Quartile, string> = {
  1: 'dans le quart supérieur de la classe',
  2: 'dans la moitié supérieure de la classe',
  3: 'dans la moitié inférieure de la classe',
  4: 'dans le quart inférieur de la classe',
};

/* ---------- Revision plan ---------- */

export interface PlanSubject {
  id: string;
  nom: string;
  coefficient: number;
  evaluations: EvaluationDef[];
  notes: SimpleNote[];
}

export type PlanCategorie = 'prioritaire' | 'a_consolider' | 'rattrapage';

export interface PlanItem {
  id: string;
  nom: string;
  categorie: PlanCategorie;
  /** Exam grade needed to reach the pass mark in this subject. */
  noteRequise: number;
  /** Gain on the general average for each point obtained at the exam. */
  gainParPoint: number;
  rang: number;
}

/**
 * Revision plan: for each subject whose exam is not graded yet, the gain on the general average per
 * exam point (coefficient × exam weight / sum of coefficients, normalised over the evaluations
 * already graded) and the effort (exam grade needed). Ranking:
 *  1. prioritaire  — the exam needs more than the pass mark: by gain, then by effort;
 *  2. à consolider — reachable with the pass mark or less: by gain, then by effort;
 *  3. rattrapage   — even 20/20 is not enough.
 */
export function revisionPlan(subjects: PlanSubject[], seuil: number): PlanItem[] {
  const counted = subjects.filter((s) => s.notes.length > 0 || examPending(s));
  const sumCoef = counted.reduce((a, s) => a + s.coefficient, 0);
  if (sumCoef === 0) return [];

  const items: Omit<PlanItem, 'rang'>[] = [];
  for (const s of subjects) {
    if (!examPending(s)) continue;
    const exam = s.evaluations.find((e) => e.type === 'examen')!;
    const graded = gradedWeight(s);
    const need = requiredExamGrade(s.notes, seuil, s.evaluations);
    if (need === null) continue;
    const gain = (s.coefficient * (exam.poids / (graded + exam.poids))) / sumCoef;
    items.push({
      id: s.id,
      nom: s.nom,
      categorie: need > 20 ? 'rattrapage' : need > seuil ? 'prioritaire' : 'a_consolider',
      noteRequise: need,
      gainParPoint: Math.round(gain * 1000) / 1000,
    });
  }

  const order: Record<PlanCategorie, number> = { prioritaire: 0, a_consolider: 1, rattrapage: 2 };
  return items
    .sort(
      (a, b) =>
        order[a.categorie] - order[b.categorie] || b.gainParPoint - a.gainParPoint || a.noteRequise - b.noteRequise
    )
    .map((it, i) => ({ ...it, rang: i + 1 }));
}

function examPending(s: PlanSubject): boolean {
  const exam = s.evaluations.find((e) => e.type === 'examen');
  return Boolean(exam) && !s.notes.some((n) => codeOf(n) === exam!.code || codeOf(n) === 'rattrapage');
}

function gradedWeight(s: PlanSubject): number {
  return s.evaluations
    .filter((e) => e.type !== 'examen')
    .filter((e) => s.notes.some((n) => codeOf(n) === e.code && effectiveValue(n) !== null))
    .reduce((a, e) => a + e.poids, 0);
}

/* ---------- Progression over time ---------- */

export interface ProgressPoint {
  date: string;
  valeur: number;
  matiere: string;
  evaluation: string;
  /** Running general average after this grade (each subject with its own scheme). */
  moyenneCumulee: number | null;
}

/**
 * Chronological curve of a student's own grades, with the running general average.
 * ABJ grades are left out (no value).
 */
export function progression(
  grades: (SimpleNote & { date: string; matiereId: string; matiere: string; evaluationLabel: string })[],
  subjects: { id: string; coefficient: number; evaluations: EvaluationDef[] }[]
): ProgressPoint[] {
  const sorted = [...grades].sort((a, b) => a.date.localeCompare(b.date));
  const seen: typeof sorted = [];
  const points: ProgressPoint[] = [];
  for (const g of sorted) {
    seen.push(g);
    const v = effectiveValue(g);
    if (v === null) continue;
    let sum = 0;
    let coef = 0;
    for (const s of subjects) {
      const avg = computeSubjectAverage(seen.filter((x) => x.matiereId === s.id), s.evaluations);
      if (avg === null) continue;
      sum += avg * s.coefficient;
      coef += s.coefficient;
    }
    points.push({
      date: g.date,
      valeur: v,
      matiere: g.matiere,
      evaluation: g.evaluationLabel,
      moyenneCumulee: coef > 0 ? round2(sum / coef) : null,
    });
  }
  return points;
}

/* ---------- Year-over-year success rate ---------- */

export function successByYear(
  rows: { annee: string; moyenne: number }[],
  seuil: number
): { annee: string; taux: number; effectif: number }[] {
  const years = [...new Set(rows.map((r) => r.annee))].sort();
  return years.map((annee) => {
    const avgs = rows.filter((r) => r.annee === annee).map((r) => r.moyenne);
    return { annee, taux: round2(successRate(avgs, seuil) ?? 0), effectif: avgs.length };
  });
}

/** Academic year of a date: September to August (e.g. 2026-11-26 → "2026-2027"). */
export function academicYear(date: Date): string {
  const y = date.getFullYear();
  return date.getMonth() >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

const round2 = (x: number) => Math.round(x * 100) / 100;
