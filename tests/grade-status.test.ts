import { describe, expect, it } from 'vitest';
import {
  checkGradeEdit,
  effectiveStatut,
  isPublicationEvent,
  isVisibleToStudent,
  lastPublishedValue,
} from '@/lib/grade-status';

describe('effectiveStatut / isVisibleToStudent', () => {
  it('treats grades without status (created before lot 2) as published', () => {
    expect(effectiveStatut(undefined)).toBe('publiee');
    expect(effectiveStatut(null)).toBe('publiee');
    expect(isVisibleToStudent(undefined)).toBe(true);
  });
  it('hides drafts only', () => {
    expect(isVisibleToStudent('brouillon')).toBe(false);
    expect(isVisibleToStudent('publiee')).toBe(true);
    expect(isVisibleToStudent('verrouillee')).toBe(true);
  });
});

describe('checkGradeEdit', () => {
  it('lets a teacher edit an open grade', () => {
    expect(checkGradeEdit({ role: 'teacher', statut: 'publiee', matiereVerrouillee: false })).toEqual({ ok: true, locked: false });
    expect(checkGradeEdit({ role: 'teacher', statut: undefined, matiereVerrouillee: false }).ok).toBe(true);
  });
  it('refuses a teacher on a locked grade or a locked subject', () => {
    expect(checkGradeEdit({ role: 'teacher', statut: 'verrouillee', matiereVerrouillee: false }).ok).toBe(false);
    expect(checkGradeEdit({ role: 'teacher', statut: null, matiereVerrouillee: true }).ok).toBe(false);
  });
  it('requires a reason from the admin on a locked grade', () => {
    expect(checkGradeEdit({ role: 'admin', statut: 'verrouillee', matiereVerrouillee: true }).ok).toBe(false);
    expect(checkGradeEdit({ role: 'admin', statut: 'verrouillee', matiereVerrouillee: true, motif: '  ' }).ok).toBe(false);
    expect(
      checkGradeEdit({ role: 'admin', statut: 'verrouillee', matiereVerrouillee: true, motif: 'Erreur de report' })
    ).toEqual({ ok: true, locked: true });
  });
});

describe('lastPublishedValue', () => {
  it('returns null when the grade was never published', () => {
    expect(lastPublishedValue([])).toBeNull();
    expect(
      lastPublishedValue([{ date: '2026-11-01', nouvelleValeur: 12, nouveauStatut: 'brouillon' }])
    ).toBeNull();
  });
  it('ignores later drafts and returns the last value students saw', () => {
    expect(
      lastPublishedValue([
        { date: '2026-11-01', nouvelleValeur: 15, nouveauStatut: 'publiee' },
        { date: '2026-11-03', nouvelleValeur: 9, nouveauStatut: 'brouillon' },
        { date: '2026-11-02', nouvelleValeur: 14, nouveauStatut: 'publiee' },
      ])
    ).toBe(14);
  });
  it('counts locked values as published and skips deletions', () => {
    expect(
      lastPublishedValue([
        { date: '2026-11-01', nouvelleValeur: 11, nouveauStatut: 'verrouillee' },
        { date: '2026-11-05', nouvelleValeur: null, nouveauStatut: null },
      ])
    ).toBe(11);
  });
});

describe('isPublicationEvent', () => {
  it('never fires for drafts', () => {
    expect(isPublicationEvent(null, { valeur: 5, statut: 'brouillon' })).toBe(false);
  });
  it('fires on first publication, including draft → published', () => {
    expect(isPublicationEvent(null, { valeur: 5, statut: 'publiee' })).toBe(true);
    expect(isPublicationEvent({ valeur: 5, statut: 'brouillon' }, { valeur: 5, statut: 'publiee' })).toBe(true);
  });
  it('fires when a published value changes, not when only the comment changes', () => {
    expect(isPublicationEvent({ valeur: 12, statut: 'publiee' }, { valeur: 9, statut: 'publiee' })).toBe(true);
    expect(isPublicationEvent({ valeur: 12, statut: 'publiee' }, { valeur: 12, statut: 'publiee' })).toBe(false);
  });
  it('fires when the admin corrects a locked grade', () => {
    expect(isPublicationEvent({ valeur: 9, statut: 'verrouillee' }, { valeur: 10, statut: 'verrouillee' })).toBe(true);
  });
});
