/**
 * Shared grade computations (pure functions, usable on server and client).
 *
 * Each subject declares its evaluations ({ code, type, libelle, poids }); by default
 * DS 30 %, TP 20 %, Examen 50 %. A subject average is normalised over the evaluations
 * already graded. Special values: ABS (absence, counted 0) and ABJ (justified absence,
 * excluded from the calculation). A resit (rattrapage) grade applies to the exam slot,
 * either replacing it or keeping the best of the two, depending on the configured rule.
 */

export type EvalType = 'DS' | 'TP' | 'examen' | 'rattrapage';
export type Absence = 'ABS' | 'ABJ';
export type RattrapageRegle = 'remplace' | 'maximum';

export interface EvaluationDef {
  /** Stable identifier stored on each grade (e.g. 'DS', 'DS2', 'examen'). */
  code: string;
  type: Exclude<EvalType, 'rattrapage'>;
  libelle: string;
  poids: number;
}

export const RATTRAPAGE_CODE = 'rattrapage';

export const DEFAULT_EVALUATIONS: EvaluationDef[] = [
  { code: 'DS', type: 'DS', libelle: 'DS', poids: 0.3 },
  { code: 'TP', type: 'TP', libelle: 'TP', poids: 0.2 },
  { code: 'examen', type: 'examen', libelle: 'Examen', poids: 0.5 },
];

/** Kept for existing callers: weights of the default scheme. */
export const GRADE_WEIGHTS: Record<'DS' | 'TP' | 'examen', number> = { DS: 0.3, TP: 0.2, examen: 0.5 };

export const PASS_MARK = 10;

export interface SimpleNote {
  type: EvalType;
  valeur: number;
  /** Evaluation code; grades created before per-subject evaluations use their type. */
  evaluation?: string;
  absence?: Absence | null;
}

export interface CalcOptions {
  rattrapage?: RattrapageRegle;
}

/** The subject's evaluations, or the default scheme when it has none. */
export function evaluationsOf(m: { evaluations?: EvaluationDef[] | null } | null | undefined): EvaluationDef[] {
  return m?.evaluations && m.evaluations.length > 0 ? m.evaluations : DEFAULT_EVALUATIONS;
}

export const codeOf = (n: Pick<SimpleNote, 'type' | 'evaluation'>) => n.evaluation || n.type;

/** Value used in calculations: ABS counts 0, ABJ is excluded (null). */
export function effectiveValue(n: Pick<SimpleNote, 'valeur' | 'absence'>): number | null {
  if (n.absence === 'ABJ') return null;
  if (n.absence === 'ABS') return 0;
  return n.valeur;
}

function examDef(evaluations: EvaluationDef[]): EvaluationDef | undefined {
  return evaluations.find((e) => e.type === 'examen');
}

/** Value of one evaluation slot, applying the resit rule on the exam slot. */
function slotValue(def: EvaluationDef, notes: SimpleNote[], opts: CalcOptions): number | null {
  const n = notes.find((x) => codeOf(x) === def.code);
  let v = n ? effectiveValue(n) : null;
  if (def.type === 'examen') {
    const ratt = notes.find((x) => codeOf(x) === RATTRAPAGE_CODE);
    const r = ratt ? effectiveValue(ratt) : null;
    if (r !== null) v = v === null || opts.rattrapage !== 'maximum' ? r : Math.max(v, r);
  }
  return v;
}

export function computeSubjectAverage(
  notes: SimpleNote[],
  evaluations: EvaluationDef[] = DEFAULT_EVALUATIONS,
  opts: CalcOptions = {}
): number | null {
  let weightedSum = 0;
  let totalWeight = 0;
  for (const def of evaluations) {
    const v = slotValue(def, notes, opts);
    if (v === null) continue;
    weightedSum += v * def.poids;
    totalWeight += def.poids;
  }
  return totalWeight > 0 ? weightedSum / totalWeight : null;
}

/** Weighted sum and weight of every slot except `skip`. */
function others(notes: SimpleNote[], evaluations: EvaluationDef[], skip: string) {
  let s = 0;
  let w = 0;
  for (const def of evaluations) {
    if (def.code === skip) continue;
    const n = notes.find((x) => codeOf(x) === def.code);
    const v = n ? effectiveValue(n) : null;
    if (v === null) continue;
    s += v * def.poids;
    w += def.poids;
  }
  return { s, w };
}

/**
 * Exam grade needed to reach `target`, given the grades already known.
 * Returns null when the exam is already graded or the subject has no exam.
 * The value can exceed 20 (target unreachable).
 */
export function requiredExamGrade(
  notes: SimpleNote[],
  target: number = PASS_MARK,
  evaluations: EvaluationDef[] = DEFAULT_EVALUATIONS
): number | null {
  const exam = examDef(evaluations);
  if (!exam) return null;
  if (notes.some((n) => codeOf(n) === exam.code || codeOf(n) === RATTRAPAGE_CODE)) return null;
  const { s, w } = others(notes, evaluations, exam.code);
  const x = (target * (w + exam.poids) - s) / exam.poids;
  return Math.max(0, Number(x.toFixed(2)));
}

/**
 * Resit grade needed to reach `target`. With the "maximum" rule the exam grade is kept if better,
 * so 0 is returned when the exam alone already reaches the target. Null when there is no exam slot.
 */
export function requiredRattrapageGrade(
  notes: SimpleNote[],
  target: number = PASS_MARK,
  evaluations: EvaluationDef[] = DEFAULT_EVALUATIONS,
  regle: RattrapageRegle = 'remplace'
): number | null {
  const exam = examDef(evaluations);
  if (!exam) return null;
  const { s, w } = others(notes, evaluations, exam.code);
  const x = Math.max(0, Number(((target * (w + exam.poids) - s) / exam.poids).toFixed(2)));
  if (regle === 'maximum') {
    const examNote = notes.find((n) => codeOf(n) === exam.code);
    const e = examNote ? effectiveValue(examNote) : null;
    if (e !== null && e >= x) return 0;
  }
  return x;
}

/** Projected subject average if the student obtains `examGrade` at the exam. */
export function projectedAverage(
  notes: SimpleNote[],
  examGrade: number,
  evaluations: EvaluationDef[] = DEFAULT_EVALUATIONS
): number {
  const exam = examDef(evaluations);
  const code = exam?.code ?? 'examen';
  const rest = notes.filter((n) => codeOf(n) !== code && codeOf(n) !== RATTRAPAGE_CODE);
  return computeSubjectAverage([...rest, { type: 'examen', evaluation: code, valeur: examGrade }], evaluations) ?? examGrade;
}

/** Projected subject average with a resit grade, under the configured rule. */
export function projectedRattrapageAverage(
  notes: SimpleNote[],
  rattrapageGrade: number,
  evaluations: EvaluationDef[] = DEFAULT_EVALUATIONS,
  regle: RattrapageRegle = 'remplace'
): number {
  const rest = notes.filter((n) => codeOf(n) !== RATTRAPAGE_CODE);
  return (
    computeSubjectAverage(
      [...rest, { type: 'rattrapage', evaluation: RATTRAPAGE_CODE, valeur: rattrapageGrade }],
      evaluations,
      { rattrapage: regle }
    ) ?? rattrapageGrade
  );
}

export function mentionFor(moyenne: number): string {
  if (moyenne >= 16) return 'Très Bien';
  if (moyenne >= 14) return 'Bien';
  if (moyenne >= 12) return 'Assez Bien';
  if (moyenne >= 10) return 'Passable';
  return 'Ajourné';
}

export function evalLabel(type: EvalType): string {
  if (type === 'examen') return 'Examen';
  if (type === 'rattrapage') return 'Rattrapage';
  return type;
}

/** Label of an evaluation code within a subject (falls back to the type label). */
export function evaluationLabel(code: string, evaluations: EvaluationDef[] = DEFAULT_EVALUATIONS): string {
  if (code === RATTRAPAGE_CODE) return 'Rattrapage';
  return evaluations.find((e) => e.code === code)?.libelle ?? evalLabel(code as EvalType);
}

export type ParsedGrade =
  | { kind: 'empty' }
  | { kind: 'value'; valeur: number }
  | { kind: 'absence'; absence: Absence }
  | { kind: 'invalid' };

/** Parses a cell: "12", "12,5", "ABS", "ABJ" (case-insensitive) or empty. Grades are rounded to the quarter point. */
export function parseGradeInput(raw: string): ParsedGrade {
  const t = String(raw ?? '').trim();
  if (t === '') return { kind: 'empty' };
  const up = t.toUpperCase();
  if (up === 'ABS' || up === 'ABJ') return { kind: 'absence', absence: up };
  const v = Number(t.replace(',', '.'));
  if (!Number.isFinite(v) || v < 0 || v > 20) return { kind: 'invalid' };
  return { kind: 'value', valeur: Math.round(v * 4) / 4 };
}

/** Display of a grade: "ABS", "ABJ" or "12.5/20". */
export function formatGrade(n: Pick<SimpleNote, 'valeur' | 'absence'>): string {
  return n.absence ? n.absence : `${n.valeur}/20`;
}

/** Business validation of a subject's evaluation scheme. */
export function validateEvaluations(defs: EvaluationDef[]): string[] {
  const errors: string[] = [];
  if (defs.length === 0) errors.push('Une matière doit avoir au moins une évaluation.');
  if (new Set(defs.map((d) => d.code)).size !== defs.length) errors.push('Deux évaluations ont le même code.');
  if (defs.some((d) => d.code === RATTRAPAGE_CODE)) errors.push('Le code « rattrapage » est réservé.');
  if (defs.some((d) => !d.libelle.trim())) errors.push('Chaque évaluation doit avoir un libellé.');
  if (defs.some((d) => !(d.poids > 0 && d.poids <= 1))) errors.push('Chaque poids doit être compris entre 0 et 1.');
  if (defs.filter((d) => d.type === 'examen').length > 1) errors.push('Une matière ne peut avoir qu’un seul examen.');
  const total = defs.reduce((a, d) => a + d.poids, 0);
  if (defs.length > 0 && Math.abs(total - 1) > 0.001) {
    errors.push(`La somme des poids doit être égale à 1 (actuellement ${Number(total.toFixed(3))}).`);
  }
  return errors;
}

/** Assigns stable codes: existing codes are kept, new rows get TYPE, TYPE2, TYPE3… */
export function assignEvaluationCodes(
  rows: { code?: string; type: EvaluationDef['type']; libelle: string; poids: number }[]
): EvaluationDef[] {
  const used = new Set(rows.map((r) => r.code).filter((c): c is string => Boolean(c)));
  return rows.map((r) => {
    if (r.code) return { code: r.code, type: r.type, libelle: r.libelle.trim(), poids: r.poids };
    let code: string = r.type;
    let i = 2;
    while (used.has(code)) code = `${r.type}${i++}`;
    used.add(code);
    return { code, type: r.type, libelle: r.libelle.trim(), poids: r.poids };
  });
}
