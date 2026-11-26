/**
 * Shared grade computations (pure functions, usable on server and client).
 * Weighting rule: DS 30%, TP 20%, Examen 50%, normalised over the evaluations already graded.
 */

export type EvalType = 'DS' | 'TP' | 'examen';

export const GRADE_WEIGHTS: Record<EvalType, number> = { DS: 0.3, TP: 0.2, examen: 0.5 };

export const PASS_MARK = 10;

export interface SimpleNote {
  type: EvalType;
  valeur: number;
}

export function computeSubjectAverage(notes: SimpleNote[]): number | null {
  let weightedSum = 0;
  let totalWeight = 0;
  for (const n of notes) {
    const w = GRADE_WEIGHTS[n.type] ?? 0;
    weightedSum += n.valeur * w;
    totalWeight += w;
  }
  return totalWeight > 0 ? weightedSum / totalWeight : null;
}

/**
 * Exam grade needed to reach `target` in the subject, given the DS/TP grades already known.
 * Returns null when the exam is already graded. The value can exceed 20 (target unreachable).
 */
export function requiredExamGrade(notes: SimpleNote[], target: number = PASS_MARK): number | null {
  if (notes.some((n) => n.type === 'examen')) return null;
  let s = 0;
  let w = 0;
  for (const n of notes) {
    if (n.type === 'examen') continue;
    s += n.valeur * GRADE_WEIGHTS[n.type];
    w += GRADE_WEIGHTS[n.type];
  }
  const examW = GRADE_WEIGHTS.examen;
  const x = (target * (w + examW) - s) / examW;
  return Math.max(0, Number(x.toFixed(2)));
}

/** Projected subject average if the student obtains `examGrade` at the exam. */
export function projectedAverage(notes: SimpleNote[], examGrade: number): number {
  const withoutExam = notes.filter((n) => n.type !== 'examen');
  return computeSubjectAverage([...withoutExam, { type: 'examen', valeur: examGrade }]) ?? examGrade;
}

export function mentionFor(moyenne: number): string {
  if (moyenne >= 16) return 'Très Bien';
  if (moyenne >= 14) return 'Bien';
  if (moyenne >= 12) return 'Assez Bien';
  if (moyenne >= 10) return 'Passable';
  return 'Ajourné';
}

export function evalLabel(type: EvalType): string {
  return type === 'examen' ? 'Examen' : type;
}
