import { describe, expect, it } from 'vitest';
import { evaluateGradeRules, RuleInput } from '@/lib/grade-rules';
import { DEFAULT_AGENT_CONFIG, AgentConfigValues } from '@/models/AgentConfig';
import { validateAgentConfig } from '@/lib/agent-config';

const base: RuleInput = {
  etudiantId: 'stu1',
  etudiantNom: 'Youssef Gharbi',
  matiereId: 'mat1',
  matiereNom: 'Développement Web',
  matiereCode: 'GL-401',
  type: 'DS',
  valeur: 12,
  previousValeur: null,
  notes: [{ type: 'DS', valeur: 12 }],
  enseignantIds: ['prof1'],
  mode: 'event',
};

const cfg = (over: Partial<AgentConfigValues> = {}): AgentConfigValues => ({
  ...DEFAULT_AGENT_CONFIG,
  ...over,
  regles: { ...DEFAULT_AGENT_CONFIG.regles, ...(over.regles ?? {}) },
});

const types = (input: Partial<RuleInput>, config = cfg()) =>
  evaluateGradeRules({ ...base, ...input }, config).map((p) => `${p.destinataire}:${p.type}:${p.gravite}`);

describe('evaluateGradeRules — default thresholds', () => {
  it('emits nothing for an ordinary passing grade', () => {
    expect(types({})).toEqual([]);
  });

  it('flags a grade below 10 for the student and copies it to the teacher', () => {
    expect(types({ valeur: 8, notes: [{ type: 'DS', valeur: 8 }] })).toEqual([
      'stu1:note_faible:avertissement',
      'prof1:alerte_enseignant:avertissement',
    ]);
  });

  it('marks grades below 7 as critical', () => {
    expect(types({ valeur: 6.5, notes: [{ type: 'DS', valeur: 6.5 }] })).toContain('stu1:note_faible:critique');
  });

  it('detects a regression of 3 points or more', () => {
    expect(types({ valeur: 11, previousValeur: 15, notes: [{ type: 'DS', valeur: 11 }] })).toContain(
      'stu1:regression:avertissement'
    );
    expect(types({ valeur: 13, previousValeur: 15, notes: [{ type: 'DS', valeur: 13 }] })).not.toContain(
      'stu1:regression:avertissement'
    );
  });

  it('skips event rules during a scan', () => {
    expect(types({ valeur: 11, previousValeur: 15, mode: 'scan', notes: [{ type: 'DS', valeur: 11 }] })).toEqual([]);
  });

  it('warns when the grade is fine but the subject average is below 10', () => {
    const r = types({
      type: 'TP',
      valeur: 12,
      notes: [
        { type: 'DS', valeur: 4 },
        { type: 'TP', valeur: 12 },
      ],
    });
    expect(r).toContain('stu1:moyenne_insuffisante:avertissement');
  });

  it('predicts a retake when even 20 at the exam is not enough', () => {
    const r = types({
      type: 'TP',
      valeur: 0,
      notes: [
        { type: 'DS', valeur: 0 },
        { type: 'TP', valeur: 0 },
      ],
    });
    // required exam grade is exactly 20 → still reachable
    expect(r).not.toContain('stu1:rattrapage:critique');
    const r2 = types(
      { type: 'TP', valeur: 0, notes: [{ type: 'DS', valeur: 0 }, { type: 'TP', valeur: 0 }] },
      cfg({ seuilInsuffisant: 12, seuilExcellence: 16 })
    );
    expect(r2).toContain('stu1:rattrapage:critique');
    expect(r2).toContain('prof1:alerte_enseignant:critique');
  });

  it('congratulates grades from 16', () => {
    expect(types({ valeur: 16, notes: [{ type: 'DS', valeur: 16 }] })).toEqual(['stu1:excellence:succes']);
  });

  it('reports when the subject average crosses back above 10', () => {
    const r = types({ valeur: 14, previousValeur: 6, notes: [{ type: 'DS', valeur: 14 }] });
    expect(r).toEqual(['stu1:matiere_validee:succes']);
  });

  it('uses stable dedupe keys', () => {
    const a = evaluateGradeRules({ ...base, valeur: 8, notes: [{ type: 'DS', valeur: 8 }] }, cfg());
    const b = evaluateGradeRules({ ...base, valeur: 8, notes: [{ type: 'DS', valeur: 8 }] }, cfg());
    expect(a.map((p) => p.dedupeKey)).toEqual(b.map((p) => p.dedupeKey));
  });
});

describe('evaluateGradeRules — configuration', () => {
  it('applies custom thresholds', () => {
    const c = cfg({ seuilInsuffisant: 12, seuilCritique: 9, seuilExcellence: 18 });
    expect(types({ valeur: 11, notes: [{ type: 'DS', valeur: 11 }] }, c)).toContain('stu1:note_faible:avertissement');
    expect(types({ valeur: 8.5, notes: [{ type: 'DS', valeur: 8.5 }] }, c)).toContain('stu1:note_faible:critique');
    expect(types({ valeur: 17, notes: [{ type: 'DS', valeur: 17 }] }, c)).toEqual([]);
  });

  it('applies a custom regression threshold', () => {
    const c = cfg({ seuilBaisse: 5 });
    expect(types({ valeur: 11, previousValeur: 15, notes: [{ type: 'DS', valeur: 11 }] }, c)).toEqual([]);
  });

  it('respects disabled rules', () => {
    const c = cfg({ regles: { ...DEFAULT_AGENT_CONFIG.regles, noteFaible: false } });
    expect(types({ valeur: 8, notes: [{ type: 'DS', valeur: 8 }] }, c)).toEqual([]);
  });

  it('does not copy alerts to teachers when that rule is off', () => {
    const c = cfg({ regles: { ...DEFAULT_AGENT_CONFIG.regles, copieEnseignants: false } });
    expect(types({ valeur: 8, notes: [{ type: 'DS', valeur: 8 }] }, c)).toEqual(['stu1:note_faible:avertissement']);
  });
});

describe('validateAgentConfig', () => {
  it('accepts the defaults', () => {
    expect(validateAgentConfig(DEFAULT_AGENT_CONFIG).ok).toBe(true);
  });

  it('rejects incoherent thresholds', () => {
    const res = validateAgentConfig(cfg({ seuilCritique: 12, seuilInsuffisant: 10, seuilExcellence: 9 }));
    expect(res.ok).toBe(false);
    expect(res.errors).toHaveLength(2);
  });

  it('rejects out-of-range values', () => {
    expect(validateAgentConfig(cfg({ seuilBaisse: 0 })).ok).toBe(false);
    expect(validateAgentConfig(cfg({ digestHeure: 24 })).ok).toBe(false);
    expect(validateAgentConfig(cfg({ seuilInsuffisant: Number.NaN })).ok).toBe(false);
  });
});
