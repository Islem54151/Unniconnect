import { describe, expect, it } from 'vitest';
import { checkOpenReclamation, checkResolveReclamation } from '@/lib/reclamation-rules';

const open = (over: Partial<Parameters<typeof checkOpenReclamation>[0]> = {}) =>
  checkOpenReclamation({ noteStatut: 'publiee', hasOpenReclamation: false, motif: 'Exercice 3 non compté', motifMin: 10, ...over });

describe('checkOpenReclamation', () => {
  it('accepts a complaint on a published grade', () => {
    expect(open()).toEqual({ ok: true });
    expect(open({ noteStatut: undefined })).toEqual({ ok: true }); // grade from before lot 2 = published
  });
  it('refuses drafts and locked grades', () => {
    expect(open({ noteStatut: 'brouillon' }).ok).toBe(false);
    const locked = open({ noteStatut: 'verrouillee' });
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.error).toContain('verrouillée');
  });
  it('allows only one open complaint per grade', () => {
    expect(open({ hasOpenReclamation: true }).ok).toBe(false);
  });
  it('requires a reason of the configured length', () => {
    expect(open({ motif: '   court   ' }).ok).toBe(false);
    expect(open({ motif: 'court', motifMin: 3 }).ok).toBe(true);
  });
});

const resolve = (over: Partial<Parameters<typeof checkResolveReclamation>[0]> = {}) =>
  checkResolveReclamation({
    statut: 'ouverte',
    decision: 'acceptee',
    valeurActuelle: 12,
    nouvelleValeur: 13.5,
    reponse: '',
    ...over,
  });

describe('checkResolveReclamation', () => {
  it('accepts with a different corrected grade (response optional)', () => {
    expect(resolve()).toEqual({ ok: true });
  });
  it('refuses acceptance without a valid new grade', () => {
    expect(resolve({ nouvelleValeur: null }).ok).toBe(false);
    expect(resolve({ nouvelleValeur: 21 }).ok).toBe(false);
    expect(resolve({ nouvelleValeur: Number.NaN }).ok).toBe(false);
  });
  it('refuses acceptance with an unchanged grade', () => {
    expect(resolve({ nouvelleValeur: 12 }).ok).toBe(false);
  });
  it('requires a response to reject', () => {
    expect(resolve({ decision: 'rejetee', nouvelleValeur: null }).ok).toBe(false);
    expect(resolve({ decision: 'rejetee', nouvelleValeur: null, reponse: 'Barème appliqué correctement.' })).toEqual({ ok: true });
  });
  it('cannot handle a complaint twice', () => {
    expect(resolve({ statut: 'acceptee' }).ok).toBe(false);
    expect(resolve({ statut: 'rejetee', decision: 'rejetee', reponse: 'Déjà vu' }).ok).toBe(false);
  });
});
