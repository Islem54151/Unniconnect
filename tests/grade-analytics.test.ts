import { describe, expect, it } from 'vitest';
import {
  academicYear,
  evaluationEvolution,
  histogram,
  progression,
  quartileOf,
  revisionPlan,
  successByYear,
  successRate,
} from '@/lib/grade-analytics';
import { DEFAULT_EVALUATIONS, EvaluationDef } from '@/lib/grade-utils';

const ALGO: EvaluationDef[] = [
  { code: 'DS', type: 'DS', libelle: 'DS 1', poids: 0.2 },
  { code: 'DS2', type: 'DS', libelle: 'DS 2', poids: 0.2 },
  { code: 'examen', type: 'examen', libelle: 'Examen', poids: 0.6 },
];

describe('histogram', () => {
  it('counts grades per range, 20 in the last one', () => {
    const h = histogram([0, 1.5, 9.99, 10, 19.5, 20], 5);
    expect(h.map((b) => b.label)).toEqual(['0–5', '5–10', '10–15', '15–20']);
    expect(h.map((b) => b.count)).toEqual([2, 1, 1, 2]);
  });
});

describe('successRate / successByYear', () => {
  it('computes the share of averages above the pass mark', () => {
    expect(successRate([8, 10, 12, 15], 10)).toBe(75);
    expect(successRate([], 10)).toBeNull();
    expect(
      successByYear(
        [
          { annee: '2025-2026', moyenne: 9 },
          { annee: '2025-2026', moyenne: 12 },
          { annee: '2026-2027', moyenne: 14 },
        ],
        10
      )
    ).toEqual([
      { annee: '2025-2026', taux: 50, effectif: 2 },
      { annee: '2026-2027', taux: 100, effectif: 1 },
    ]);
  });
  it('maps dates to academic years', () => {
    expect(academicYear(new Date('2026-11-26'))).toBe('2026-2027');
    expect(academicYear(new Date('2027-03-01'))).toBe('2026-2027');
    expect(academicYear(new Date('2026-08-31'))).toBe('2025-2026');
  });
});

describe('evaluationEvolution', () => {
  it('averages each evaluation in the order of the scheme', () => {
    const ev = evaluationEvolution(
      [
        { type: 'DS', valeur: 12 },
        { type: 'DS', valeur: 8 },
        { type: 'TP', valeur: 15 },
        { type: 'examen', valeur: 0, absence: 'ABJ' },
      ],
      DEFAULT_EVALUATIONS
    );
    expect(ev.map((e) => [e.libelle, e.moyenne, e.nbNotes])).toEqual([
      ['DS', 10, 2],
      ['TP', 15, 1],
      ['Examen', null, 0],
    ]);
  });
});

describe('quartileOf', () => {
  const cls = [4, 8, 10, 12, 14, 16, 18, 19];
  it('positions a student anonymously', () => {
    expect(quartileOf(19, cls, 5)).toBe(1);
    expect(quartileOf(14, cls, 5)).toBe(2);
    expect(quartileOf(10, cls, 5)).toBe(3);
    expect(quartileOf(4, cls, 5)).toBe(4);
  });
  it('is hidden for small classes (privacy)', () => {
    expect(quartileOf(10, [8, 10, 12, 14], 5)).toBeNull();
    expect(quartileOf(10, [8, 10, 12], 2)).toBeNull(); // never under 4
  });
});

describe('revisionPlan', () => {
  // Youssef (demo): Web DS 6.5 TP 8 (coef 4), Algo DS1 7 DS2 ABS (coef 3), NoSQL & IA without grades
  const subjects = [
    { id: 'web', nom: 'Web', coefficient: 4, evaluations: DEFAULT_EVALUATIONS, notes: [{ type: 'DS' as const, valeur: 6.5 }, { type: 'TP' as const, valeur: 8 }] },
    {
      id: 'algo',
      nom: 'Algo',
      coefficient: 3,
      evaluations: ALGO,
      notes: [
        { type: 'DS' as const, valeur: 7 },
        { type: 'DS' as const, evaluation: 'DS2', valeur: 0, absence: 'ABS' as const },
      ],
    },
    { id: 'nosql', nom: 'NoSQL', coefficient: 3, evaluations: DEFAULT_EVALUATIONS, notes: [] },
  ];

  it('ranks subjects by priority, gain and effort', () => {
    const plan = revisionPlan(subjects, 10);
    expect(plan.map((p) => [p.id, p.categorie, p.noteRequise])).toEqual([
      ['web', 'prioritaire', 12.9], // gain 0.20 and effort 12.9: better than Algo on both
      ['algo', 'prioritaire', 14.33],
      ['nosql', 'a_consolider', 10],
    ]);
  });

  it('uses coefficient × exam weight / sum of coefficients', () => {
    const plan = revisionPlan(subjects, 10);
    // Web: 4 × 0.5 / 10 = 0.2 ; Algo: 3 × 0.6 / 10 = 0.18 ; NoSQL (nothing graded): 3 × 1 / 10 = 0.3
    expect(plan.find((p) => p.id === 'web')!.gainParPoint).toBe(0.2);
    expect(plan.find((p) => p.id === 'algo')!.gainParPoint).toBe(0.18);
    expect(plan.find((p) => p.id === 'nosql')!.gainParPoint).toBe(0.3);
  });

  it('puts unreachable subjects last, as resits', () => {
    const plan = revisionPlan(
      [{ id: 'x', nom: 'X', coefficient: 2, evaluations: DEFAULT_EVALUATIONS, notes: [{ type: 'DS', valeur: 0 }, { type: 'TP', valeur: 0 }] }, ...subjects],
      12
    );
    expect(plan[plan.length - 1]).toMatchObject({ id: 'x', categorie: 'rattrapage' });
  });

  it('ignores subjects whose exam is already graded', () => {
    expect(revisionPlan([{ ...subjects[0], notes: [...subjects[0].notes, { type: 'examen', valeur: 12 }] }], 10)).toEqual([]);
  });
});

describe('progression', () => {
  it('builds a chronological curve with the running general average', () => {
    const pts = progression(
      [
        { type: 'TP', valeur: 8, date: '2026-10-10', matiereId: 'web', matiere: 'Web', evaluationLabel: 'TP' },
        { type: 'DS', valeur: 6.5, date: '2026-10-01', matiereId: 'web', matiere: 'Web', evaluationLabel: 'DS' },
        { type: 'DS', valeur: 0, absence: 'ABJ', date: '2026-10-05', matiereId: 'web', matiere: 'Web', evaluationLabel: 'DS' },
      ],
      [{ id: 'web', coefficient: 4, evaluations: DEFAULT_EVALUATIONS }]
    );
    expect(pts.map((p) => [p.date, p.valeur])).toEqual([
      ['2026-10-01', 6.5],
      ['2026-10-10', 8],
    ]);
    expect(pts[1].moyenneCumulee).toBeCloseTo(7.1, 2);
  });
});
