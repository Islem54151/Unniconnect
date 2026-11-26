import { describe, expect, it } from 'vitest';
import {
  AnomalyConfig,
  LotRow,
  anomalyKey,
  detectAnomalies,
  mean,
  sampleStdDev,
  stdDev,
  validateAnomalyConfig,
} from '@/lib/grade-anomalies';
import { DEFAULT_AGENT_CONFIG } from '@/models/AgentConfig';

const cfg: AnomalyConfig = { ...DEFAULT_AGENT_CONFIG.anomalies };

let n = 0;
const row = (valeur: number, over: Partial<LotRow> = {}): LotRow => ({
  etudiantId: `s${++n}`,
  nom: `Étudiant ${n}`,
  valeur,
  aPublier: true,
  autresNotes: [],
  precedente: null,
  ...over,
});
const rules = (rows: LotRow[], groupSize = rows.length + 5, c = cfg) =>
  detectAnomalies(rows, groupSize, c).map((a) => `${a.nom}:${a.regle}`);

describe('statistics helpers', () => {
  it('computes mean and population standard deviation', () => {
    expect(mean([10, 12, 14])).toBe(12);
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(sampleStdDev([10, 12, 14, 16])).toBeCloseTo(Math.sqrt(20 / 3), 10);
    expect(sampleStdDev([12])).toBe(0);
  });
});

describe('ecart_type', () => {
  it('flags a grade far from the rest of a lot of 5 (leave-one-out)', () => {
    const rows = [row(12), row(13), row(11), row(12.5), row(2)];
    const r = rules(rows);
    expect(r).toEqual([`${rows[4].nom}:ecart_type`]);
  });

  it('needs at least minNotesEcartType grades', () => {
    expect(rules([row(12), row(13), row(11), row(2)])).toEqual([]);
  });

  it('does not flag ordinary spread', () => {
    expect(rules([row(8), row(10), row(12), row(14), row(16)])).toEqual([]);
  });

  it('uses the floor so near-identical lots do not flag small differences', () => {
    expect(rules([row(12), row(12), row(12), row(12), row(13.5)])).toEqual([]);
    expect(rules([row(12), row(12), row(12), row(12), row(15)]).length).toBe(1);
  });

  it('only flags grades about to be published', () => {
    const rows = [row(12), row(13), row(11), row(12.5), row(2, { aPublier: false })];
    expect(rules(rows)).toEqual([]);
  });
});

describe('note_uniforme', () => {
  it('flags a whole group with the same grade', () => {
    const rows = [row(10), row(10), row(10), row(10)];
    expect(rules(rows, 4)).toHaveLength(4);
    expect(rules(rows, 4).every((x) => x.endsWith(':note_uniforme'))).toBe(true);
  });

  it('ignores identical grades when the group is not fully graded', () => {
    expect(rules([row(10), row(10), row(10)], 4)).toEqual([]);
  });

  it('ignores lots smaller than uniformeMin', () => {
    expect(rules([row(10), row(10)], 2)).toEqual([]);
  });
});

describe('erreur_virgule', () => {
  it('flags 20 when the student usually gets about 2', () => {
    const r = detectAnomalies([row(20, { autresNotes: [2, 2.5, 1.5] })], 10, cfg);
    expect(r.map((a) => a.regle)).toEqual(['erreur_virgule']);
    expect(r[0].raison).toContain('2 ?');
  });

  it('flags 1,75 when the student usually gets about 17 (demo case: Ali)', () => {
    const r = detectAnomalies([row(1.75, { autresNotes: [16.5, 18, 15, 17.5] })], 10, cfg);
    expect(r.map((a) => a.regle)).toEqual(['erreur_virgule']);
    expect(r[0].raison).toContain('17,5 ?');
  });

  it('does not flag a genuinely low grade of a weak student', () => {
    expect(detectAnomalies([row(3, { autresNotes: [6.5, 8, 7] })], 10, cfg)).toEqual([]);
  });

  it('needs at least two other grades', () => {
    expect(detectAnomalies([row(20, { autresNotes: [2] })], 10, cfg)).toEqual([]);
  });
});

describe('saut', () => {
  it('flags a jump of more than 10 points from the previous evaluation', () => {
    const r = detectAnomalies([row(19, { precedente: { valeur: 8, libelle: 'TP' } })], 10, cfg);
    expect(r.map((a) => a.regle)).toEqual(['saut']);
    expect(r[0].raison).toContain('11 points');
  });

  it('accepts exactly 10 points', () => {
    expect(detectAnomalies([row(18, { precedente: { valeur: 8, libelle: 'TP' } })], 10, cfg)).toEqual([]);
  });
});

describe('configuration', () => {
  it('can be switched off', () => {
    expect(detectAnomalies([row(20, { autresNotes: [2, 2] })], 10, { ...cfg, actif: false })).toEqual([]);
  });

  it('uses custom thresholds', () => {
    expect(detectAnomalies([row(16, { precedente: { valeur: 8, libelle: 'DS' } })], 10, { ...cfg, sautMax: 5 })).toHaveLength(1);
  });

  it('ties confirmation keys to the value', () => {
    expect(anomalyKey('s1', 'saut', 19)).not.toBe(anomalyKey('s1', 'saut', 18));
  });

  it('validates the configuration', () => {
    expect(validateAnomalyConfig(cfg)).toEqual([]);
    expect(validateAnomalyConfig({ ...cfg, minNotesEcartType: 2, sautMax: 0 })).toHaveLength(2);
  });
});
