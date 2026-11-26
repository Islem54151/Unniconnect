import { describe, expect, it } from 'vitest';
import { LmdConfig, UEInput, computeSemester, ueAverage, ueValidated, validateJuryPoints, validateLmdConfig } from '@/lib/lmd';

const cfg: LmdConfig = {
  seuilValidation: 10,
  compensationIntraUE: true,
  compensationInterUE: true,
  noteMinUE: 7,
  capitalisation: true,
  fourchetteBasse: 9.75,
  fourchetteHaute: 10,
};

const sub = (code: string, moyenne: number | null, coefficient = 1, credits = 3, rattrapagePossible = false) => ({
  matiereId: code,
  code,
  nom: code,
  coefficient,
  credits,
  moyenne,
  rattrapagePossible,
});
const ue = (code: string, credits: number, ...matieres: ReturnType<typeof sub>[]): UEInput => ({ id: code, code, nom: code, credits, matieres });

// Demo: Nour — UE1 (Web 11.7), UE2 (Algo 7.5) → (11.7 × 11 + 7.5 × 9) / 20 = 9.81
const UE1 = ue('UE1', 11, sub('WEB', 11.7, 4, 6), sub('NOSQL', null, 3, 5));
const UE2 = ue('UE2', 9, sub('ALGO', 7.5, 3, 5, true), sub('IA', null, 3, 4));

describe('ueAverage / ueValidated', () => {
  it('weights subjects by coefficient and ignores ungraded ones', () => {
    expect(ueAverage(ue('U', 6, sub('A', 12, 2), sub('B', 9, 1)))).toBeCloseTo(11, 10);
    expect(ueAverage(ue('U', 6, sub('A', null)))).toBeNull();
  });
  it('compensates inside the UE only when enabled', () => {
    const u = ue('U', 6, sub('A', 12, 2), sub('B', 9, 1));
    expect(ueValidated(u, cfg)).toBe(true);
    expect(ueValidated(u, { ...cfg, compensationIntraUE: false })).toBe(false);
  });
});

describe('computeSemester', () => {
  it('admits a student who validates every UE', () => {
    const r = computeSemester([ue('U1', 10, sub('A', 12)), ue('U2', 10, sub('B', 14))], cfg);
    expect(r.decisionProposee).toBe('admis');
    expect(r.moyenne).toBe(13);
    expect(r.creditsAcquis).toBe(20);
    expect(r.ues.map((u) => u.statut)).toEqual(['validee', 'validee']);
  });

  it('admits by compensation between UEs', () => {
    const r = computeSemester([ue('U1', 10, sub('A', 13)), ue('U2', 10, sub('B', 8))], cfg);
    expect(r.decisionProposee).toBe('admis_compensation');
    expect(r.ues.map((u) => u.statut)).toEqual(['validee', 'compensee']);
    expect(r.creditsAcquis).toBe(20);
  });

  it('blocks compensation when a UE is under the minimal grade', () => {
    const r = computeSemester([ue('U1', 10, sub('A', 15)), ue('U2', 10, sub('B', 6))], cfg);
    expect(r.admis).toBe(false);
    expect(r.uesEliminatoires).toEqual(['U2']);
    expect(r.pointsJuryNecessaires).toBeNull();
  });

  it('flags the demo borderline case (Nour, 9.81) and computes the jury points needed', () => {
    const r = computeSemester([UE1, UE2], cfg);
    expect(r.moyenne).toBe(9.81);
    expect(r.casLimite).toBe(true);
    expect(r.admis).toBe(false);
    expect(r.pointsJuryNecessaires).toBe(0.19);
    expect(r.decisionProposee).toBe('rattrapage'); // Algo can still be resat
    // capitalisation: UE1 keeps its 11 credits
    expect(r.creditsAcquis).toBe(11);
  });

  it('jury points lead to admission by compensation', () => {
    const r = computeSemester([UE1, UE2], cfg, 0.19);
    expect(r.moyenneFinale).toBe(10);
    expect(r.decisionProposee).toBe('admis_compensation');
    expect(r.creditsAcquis).toBe(20);
  });

  it('without capitalisation, credits are only granted to admitted students', () => {
    expect(computeSemester([UE1, UE2], { ...cfg, capitalisation: false }).creditsAcquis).toBe(0);
  });

  it('without compensation between UEs, a failed UE means no admission', () => {
    const r = computeSemester([ue('U1', 10, sub('A', 13)), ue('U2', 10, sub('B', 8))], { ...cfg, compensationInterUE: false });
    expect(r.admis).toBe(false);
    expect(r.decisionProposee).toBe('ajourne'); // no resit possible
    expect(r.pointsJuryNecessaires).toBeNull();
  });

  it('a UE without grades prevents compensation', () => {
    const r = computeSemester([ue('U1', 10, sub('A', 15)), ue('U2', 10, sub('B', null))], cfg);
    expect(r.ues[1].statut).toBe('non_evaluee');
    expect(r.admis).toBe(false);
  });

  it('only flags borderline cases inside the configured range', () => {
    expect(computeSemester([ue('U', 10, sub('A', 9.7))], cfg).casLimite).toBe(false);
    expect(computeSemester([ue('U', 10, sub('A', 9.75))], cfg).casLimite).toBe(true);
    expect(computeSemester([ue('U', 10, sub('A', 9.7))], { ...cfg, fourchetteBasse: 9.5 }).casLimite).toBe(true);
  });
});

describe('validation', () => {
  it('checks the configuration', () => {
    expect(validateLmdConfig(cfg)).toEqual([]);
    expect(validateLmdConfig({ ...cfg, noteMinUE: 12 })).toHaveLength(1);
    expect(validateLmdConfig({ ...cfg, fourchetteBasse: 10, fourchetteHaute: 9 })).toHaveLength(1);
  });
  it('bounds jury points', () => {
    expect(validateJuryPoints(0.5, 1)).toBeNull();
    expect(validateJuryPoints(-1, 1)).not.toBeNull();
    expect(validateJuryPoints(2, 1)).not.toBeNull();
  });
});
