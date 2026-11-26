import { describe, expect, it } from 'vitest';
import {
  computeSubjectAverage,
  mentionFor,
  projectedAverage,
  requiredExamGrade,
} from '@/lib/grade-utils';

describe('computeSubjectAverage', () => {
  it('returns null without grades', () => {
    expect(computeSubjectAverage([])).toBeNull();
  });

  it('weights DS 30 %, TP 20 %, Examen 50 %', () => {
    const avg = computeSubjectAverage([
      { type: 'DS', valeur: 10 },
      { type: 'TP', valeur: 20 },
      { type: 'examen', valeur: 12 },
    ]);
    expect(avg).toBeCloseTo(0.3 * 10 + 0.2 * 20 + 0.5 * 12, 10);
  });

  it('normalises over the evaluations already graded', () => {
    // Nour (seed): DS 11.5, TP 12 → (3.45 + 2.4) / 0.5 = 11.7
    expect(computeSubjectAverage([
      { type: 'DS', valeur: 11.5 },
      { type: 'TP', valeur: 12 },
    ])).toBeCloseTo(11.7, 10);
  });
});

describe('requiredExamGrade', () => {
  it('matches the demo case of Youssef in Développement Web (12.9)', () => {
    expect(requiredExamGrade([
      { type: 'DS', valeur: 6.5 },
      { type: 'TP', valeur: 8 },
    ])).toBe(12.9);
  });

  it('matches the demo case of Youssef in Algorithmique (11.8)', () => {
    expect(requiredExamGrade([{ type: 'DS', valeur: 7 }])).toBe(11.8);
  });

  it('returns null when the exam is already graded', () => {
    expect(requiredExamGrade([{ type: 'examen', valeur: 4 }])).toBeNull();
  });

  it('returns the target itself without any grade', () => {
    expect(requiredExamGrade([], 12)).toBe(12);
  });

  it('can exceed 20 when the target is unreachable', () => {
    expect(requiredExamGrade([{ type: 'DS', valeur: 0 }, { type: 'TP', valeur: 0 }])).toBe(20);
    expect(requiredExamGrade([{ type: 'DS', valeur: 0 }, { type: 'TP', valeur: 0 }], 12)).toBeGreaterThan(20);
  });

  it('never returns a negative grade', () => {
    expect(requiredExamGrade([{ type: 'DS', valeur: 20 }, { type: 'TP', valeur: 20 }], 5)).toBe(0);
  });
});

describe('projectedAverage', () => {
  it('replaces any existing exam grade with the simulated one', () => {
    const notes = [
      { type: 'DS' as const, valeur: 6.5 },
      { type: 'TP' as const, valeur: 8 },
    ];
    expect(projectedAverage(notes, 12.9)).toBeCloseTo(10, 2);
    expect(projectedAverage([...notes, { type: 'examen' as const, valeur: 2 }], 12.9)).toBeCloseTo(10, 2);
  });
});

describe('mentionFor', () => {
  it.each([
    [17, 'Très Bien'],
    [16, 'Très Bien'],
    [14, 'Bien'],
    [12.5, 'Assez Bien'],
    [10, 'Passable'],
    [9.99, 'Ajourné'],
  ])('%s → %s', (moy, mention) => {
    expect(mentionFor(moy)).toBe(mention);
  });
});
