import { describe, expect, it } from 'vitest';
import {
  RiskConfig,
  absenceRate,
  computeRisk,
  riskAdvice,
  riskLevel,
  slope,
  validateRiskConfig,
} from '@/lib/grade-risk';
import { DEFAULT_AGENT_CONFIG } from '@/models/AgentConfig';

const cfg: RiskConfig = { ...DEFAULT_AGENT_CONFIG.risque, poids: { ...DEFAULT_AGENT_CONFIG.risque.poids } };
const SEUIL = 10;

describe('slope', () => {
  it('is 0 with fewer than two grades', () => {
    expect(slope([])).toBe(0);
    expect(slope([12])).toBe(0);
  });
  it('measures points per evaluation', () => {
    expect(slope([6.5, 8])).toBeCloseTo(1.5, 10);
    expect(slope([16, 13, 10, 7])).toBeCloseTo(-3, 10);
  });
});

describe('riskLevel', () => {
  it('uses the configured thresholds (faible < 35, modéré 35–65, élevé > 65)', () => {
    expect(riskLevel(34, cfg)).toBe('faible');
    expect(riskLevel(35, cfg)).toBe('modere');
    expect(riskLevel(65, cfg)).toBe('modere');
    expect(riskLevel(66, cfg)).toBe('eleve');
    expect(riskLevel(50, { seuilModere: 20, seuilEleve: 40 })).toBe('eleve');
  });
});

describe('computeRisk', () => {
  it('returns null without any published grade', () => {
    expect(
      computeRisk({ moyenne: null, notesChrono: [], moyenneClasse: null, matieresEnDanger: 0, tauxAbsence: null }, cfg, SEUIL)
    ).toBeNull();
  });

  it('rates the demo case of Youssef in Développement Web as high (78)', () => {
    // DS 6.5, TP 8 → 7.1; classmates 17.1, 18.7, 11.7; 2 subjects < 10; 3 absences / (1 × 8) sessions
    const r = computeRisk(
      {
        moyenne: 7.1,
        notesChrono: [6.5, 8],
        moyenneClasse: (17.1 + 18.7 + 11.7) / 3,
        matieresEnDanger: 2,
        tauxAbsence: absenceRate(3, 0, 1, cfg),
      },
      cfg,
      SEUIL
    )!;
    expect(r.score).toBe(78);
    expect(r.niveau).toBe('eleve');
    expect(r.facteurs.find((f) => f.cle === 'tendance')!.valeur).toBe(0); // grades are going up
  });

  it('rates a solid student as low', () => {
    const r = computeRisk(
      { moyenne: 17, notesChrono: [16, 18], moyenneClasse: 12, matieresEnDanger: 0, tauxAbsence: 0 },
      cfg,
      SEUIL
    )!;
    expect(r.score).toBe(0);
    expect(r.niveau).toBe('faible');
  });

  it('redistributes the weight of missing factors', () => {
    const r = computeRisk(
      { moyenne: 5, notesChrono: [5], moyenneClasse: null, matieresEnDanger: 0, tauxAbsence: null },
      cfg,
      SEUIL
    )!;
    // only "moyenne" (risk 1) and "matieres" (risk 0) remain: 0.35 / (0.35 + 0.15) = 70 %
    expect(r.facteurs.map((f) => f.cle)).toEqual(['moyenne', 'matieres']);
    expect(r.facteurs.reduce((a, f) => a + f.poids, 0)).toBeCloseTo(1, 2);
    expect(r.score).toBe(70);
  });

  it('turns a falling trend into risk', () => {
    const base = { moyenne: 12, moyenneClasse: 12, matieresEnDanger: 0, tauxAbsence: 0 };
    const up = computeRisk({ ...base, notesChrono: [10, 12, 14] }, cfg, SEUIL)!;
    const down = computeRisk({ ...base, notesChrono: [16, 12, 8] }, cfg, SEUIL)!;
    expect(down.score).toBeGreaterThan(up.score);
    expect(down.facteurs.find((f) => f.cle === 'tendance')!.valeur).toBe(1);
  });

  it('only uses the last N evaluations for the trend', () => {
    const r = computeRisk(
      { moyenne: 12, notesChrono: [20, 2, 12, 12, 12, 12], moyenneClasse: null, matieresEnDanger: 0, tauxAbsence: null },
      cfg,
      SEUIL
    )!;
    expect(r.facteurs.find((f) => f.cle === 'tendance')!.valeur).toBe(0);
  });

  it('applies custom weights', () => {
    const onlyAttendance: RiskConfig = { ...cfg, poids: { moyenne: 0, tendance: 0, classe: 0, matieres: 0, assiduite: 1 } };
    const r = computeRisk(
      { moyenne: 18, notesChrono: [18], moyenneClasse: 10, matieresEnDanger: 0, tauxAbsence: 0.25 },
      onlyAttendance,
      SEUIL
    )!;
    expect(r.score).toBe(100);
  });
});

describe('absenceRate', () => {
  it('counts late arrivals with their weight', () => {
    expect(absenceRate(2, 2, 1, cfg)).toBeCloseTo((2 + 0.5 * 2) / 8, 10);
  });
  it('is unknown without scheduled sessions and capped at 100 %', () => {
    expect(absenceRate(3, 0, 0, cfg)).toBeNull();
    expect(absenceRate(50, 0, 1, cfg)).toBe(1);
  });
});

describe('riskAdvice', () => {
  it('gives advice for the heaviest factors only', () => {
    const r = computeRisk(
      { moyenne: 7, notesChrono: [9, 7], moyenneClasse: 13, matieresEnDanger: 2, tauxAbsence: 0 },
      cfg,
      SEUIL
    )!;
    const advice = riskAdvice(r, 2);
    expect(advice).toHaveLength(2);
    expect(advice[0]).toContain('simulateur');
  });
  it('gives no advice when there is no risk', () => {
    const r = computeRisk(
      { moyenne: 18, notesChrono: [17, 19], moyenneClasse: 12, matieresEnDanger: 0, tauxAbsence: 0 },
      cfg,
      SEUIL
    )!;
    expect(riskAdvice(r)).toEqual([]);
  });
});

describe('validateRiskConfig', () => {
  it('accepts the defaults', () => {
    expect(validateRiskConfig(cfg)).toEqual([]);
  });
  it('rejects incoherent settings', () => {
    expect(validateRiskConfig({ ...cfg, seuilModere: 70, seuilEleve: 60 })).toHaveLength(1);
    expect(validateRiskConfig({ ...cfg, poids: { moyenne: 0, tendance: 0, classe: 0, matieres: 0, assiduite: 0 } })).toHaveLength(1);
    expect(validateRiskConfig({ ...cfg, tendanceDernieres: 1, poidsRetard: 2 })).toHaveLength(2);
  });
});
