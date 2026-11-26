import { describe, expect, it } from 'vitest';
import {
  EvaluationDef,
  assignEvaluationCodes,
  computeSubjectAverage,
  effectiveValue,
  evaluationLabel,
  evaluationsOf,
  formatGrade,
  parseGradeInput,
  projectedAverage,
  projectedRattrapageAverage,
  requiredExamGrade,
  requiredRattrapageGrade,
  validateEvaluations,
  DEFAULT_EVALUATIONS,
} from '@/lib/grade-utils';

// Demo subject "Algorithmique": two DS, no TP.
const ALGO: EvaluationDef[] = [
  { code: 'DS', type: 'DS', libelle: 'DS 1', poids: 0.2 },
  { code: 'DS2', type: 'DS', libelle: 'DS 2', poids: 0.2 },
  { code: 'examen', type: 'examen', libelle: 'Examen', poids: 0.6 },
];

describe('per-subject evaluations', () => {
  it('falls back to the default scheme', () => {
    expect(evaluationsOf(null)).toBe(DEFAULT_EVALUATIONS);
    expect(evaluationsOf({ evaluations: [] })).toBe(DEFAULT_EVALUATIONS);
    expect(evaluationsOf({ evaluations: ALGO })).toBe(ALGO);
  });

  it('supports two DS and no TP', () => {
    const avg = computeSubjectAverage(
      [
        { type: 'DS', evaluation: 'DS', valeur: 8 },
        { type: 'DS', evaluation: 'DS2', valeur: 12 },
        { type: 'examen', valeur: 15 },
      ],
      ALGO
    );
    expect(avg).toBeCloseTo(0.2 * 8 + 0.2 * 12 + 0.6 * 15, 10);
  });

  it('grades without evaluation code use their type (backward compatible)', () => {
    expect(computeSubjectAverage([{ type: 'DS', valeur: 7 }], ALGO)).toBe(7);
  });

  it('ignores grades whose evaluation is not in the scheme', () => {
    expect(computeSubjectAverage([{ type: 'TP', valeur: 2 }, { type: 'DS', valeur: 12 }], ALGO)).toBeCloseTo(12, 10);
  });

  it('computes the exam grade needed with custom weights', () => {
    // DS 1 = 7 only: (10 × (0.2 + 0.6) − 1.4) / 0.6 = 11
    expect(requiredExamGrade([{ type: 'DS', valeur: 7 }], 10, ALGO)).toBe(11);
    expect(projectedAverage([{ type: 'DS', valeur: 7 }], 11, ALGO)).toBeCloseTo(10, 10);
  });

  it('labels evaluations by subject', () => {
    expect(evaluationLabel('DS2', ALGO)).toBe('DS 2');
    expect(evaluationLabel('rattrapage', ALGO)).toBe('Rattrapage');
    expect(evaluationLabel('TP')).toBe('TP');
  });
});

describe('ABS and ABJ', () => {
  it('counts ABS as 0 and excludes ABJ', () => {
    expect(effectiveValue({ valeur: 0, absence: 'ABS' })).toBe(0);
    expect(effectiveValue({ valeur: 0, absence: 'ABJ' })).toBeNull();
    const notes = [
      { type: 'DS' as const, evaluation: 'DS', valeur: 12 },
      { type: 'DS' as const, evaluation: 'DS2', valeur: 0, absence: 'ABS' as const },
    ];
    expect(computeSubjectAverage(notes, ALGO)).toBeCloseTo(6, 10);
    const justified = [notes[0], { ...notes[1], absence: 'ABJ' as const }];
    expect(computeSubjectAverage(justified, ALGO)).toBeCloseTo(12, 10);
  });

  it('a justified absence at the exam leaves the exam to be taken', () => {
    expect(requiredExamGrade([{ type: 'DS', valeur: 12 }, { type: 'examen', valeur: 0, absence: 'ABJ' }])).toBeNull();
    expect(computeSubjectAverage([{ type: 'DS', valeur: 12 }, { type: 'examen', valeur: 0, absence: 'ABJ' }])).toBe(12);
  });

  it('parses cell input', () => {
    expect(parseGradeInput('')).toEqual({ kind: 'empty' });
    expect(parseGradeInput(' abs ')).toEqual({ kind: 'absence', absence: 'ABS' });
    expect(parseGradeInput('Abj')).toEqual({ kind: 'absence', absence: 'ABJ' });
    expect(parseGradeInput('12,4')).toEqual({ kind: 'value', valeur: 12.5 });
    expect(parseGradeInput('21')).toEqual({ kind: 'invalid' });
    expect(parseGradeInput('abc')).toEqual({ kind: 'invalid' });
    expect(formatGrade({ valeur: 0, absence: 'ABS' })).toBe('ABS');
    expect(formatGrade({ valeur: 13.5 })).toBe('13.5/20');
  });
});

describe('rattrapage', () => {
  const base = [
    { type: 'DS' as const, valeur: 6 },
    { type: 'TP' as const, valeur: 8 },
    { type: 'examen' as const, valeur: 5 },
  ];
  const withResit = (r: number) => [...base, { type: 'rattrapage' as const, evaluation: 'rattrapage', valeur: r }];

  it('replaces the exam grade by default', () => {
    // (1.8 + 1.6 + 0.5 × 14) = 10.4
    expect(computeSubjectAverage(withResit(14))).toBeCloseTo(10.4, 10);
    expect(computeSubjectAverage(withResit(3), DEFAULT_EVALUATIONS, { rattrapage: 'remplace' })).toBeCloseTo(4.9, 10);
  });

  it('keeps the best of exam and resit with the "maximum" rule', () => {
    expect(computeSubjectAverage(withResit(3), DEFAULT_EVALUATIONS, { rattrapage: 'maximum' })).toBeCloseTo(5.9, 10);
    expect(computeSubjectAverage(withResit(14), DEFAULT_EVALUATIONS, { rattrapage: 'maximum' })).toBeCloseTo(10.4, 10);
  });

  it('computes the resit grade needed', () => {
    // (10 − 1.8 − 1.6) / 0.5 = 13.2
    expect(requiredRattrapageGrade(base)).toBe(13.2);
    expect(projectedRattrapageAverage(base, 13.2)).toBeCloseTo(10, 10);
  });

  it('needs no resit with the "maximum" rule when the exam is already enough', () => {
    const good = [{ type: 'DS' as const, valeur: 6 }, { type: 'TP' as const, valeur: 8 }, { type: 'examen' as const, valeur: 14 }];
    expect(requiredRattrapageGrade(good, 10, DEFAULT_EVALUATIONS, 'maximum')).toBe(0);
    expect(requiredRattrapageGrade(good, 10, DEFAULT_EVALUATIONS, 'remplace')).toBe(13.2);
  });

  it('no exam slot means no resit calculation', () => {
    const noExam: EvaluationDef[] = [{ code: 'TP', type: 'TP', libelle: 'Projet', poids: 1 }];
    expect(requiredRattrapageGrade([], 10, noExam)).toBeNull();
    expect(requiredExamGrade([], 10, noExam)).toBeNull();
  });
});

describe('validateEvaluations / assignEvaluationCodes', () => {
  it('accepts the default and demo schemes', () => {
    expect(validateEvaluations(DEFAULT_EVALUATIONS)).toEqual([]);
    expect(validateEvaluations(ALGO)).toEqual([]);
  });
  it('rejects weights that do not sum to 1, two exams, duplicates and the reserved code', () => {
    expect(validateEvaluations([{ code: 'DS', type: 'DS', libelle: 'DS', poids: 0.5 }])[0]).toContain('somme des poids');
    expect(
      validateEvaluations([
        { code: 'examen', type: 'examen', libelle: 'Examen', poids: 0.5 },
        { code: 'examen2', type: 'examen', libelle: 'Examen 2', poids: 0.5 },
      ])
    ).toEqual(['Une matière ne peut avoir qu’un seul examen.']);
    expect(validateEvaluations([...ALGO, { ...ALGO[0] }]).some((e) => e.includes('même code'))).toBe(true);
    expect(validateEvaluations([{ code: 'rattrapage', type: 'DS', libelle: 'X', poids: 1 }]).length).toBeGreaterThan(0);
    expect(validateEvaluations([])).toHaveLength(1);
  });
  it('keeps existing codes and numbers new ones', () => {
    expect(
      assignEvaluationCodes([
        { code: 'DS', type: 'DS', libelle: 'DS 1', poids: 0.2 },
        { type: 'DS', libelle: 'DS 2', poids: 0.2 },
        { type: 'DS', libelle: 'DS 3', poids: 0.1 },
        { type: 'examen', libelle: 'Examen', poids: 0.5 },
      ]).map((d) => d.code)
    ).toEqual(['DS', 'DS2', 'DS3', 'examen']);
  });
});
