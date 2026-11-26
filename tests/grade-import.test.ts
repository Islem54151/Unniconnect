import { describe, expect, it } from 'vitest';
import { ImportContext, cellText, importTemplate, parseCsv, tableToRows, validateImport } from '@/lib/grade-import';

describe('parseCsv', () => {
  it('detects the separator and strips the BOM', () => {
    expect(parseCsv('﻿email;note\r\na@b.tn;12,5\r\n')).toEqual([['email', 'note'], ['a@b.tn', '12,5']]);
    expect(parseCsv('email,note\na@b.tn,12')).toEqual([['email', 'note'], ['a@b.tn', '12']]);
    expect(parseCsv('email\tnote\na@b.tn\tABS')).toEqual([['email', 'note'], ['a@b.tn', 'ABS']]);
  });
  it('handles quoted cells with separators, quotes and line breaks', () => {
    expect(parseCsv('email;note;commentaire\na@b.tn;12;"Bien; mais ""court""\nà revoir"')).toEqual([
      ['email', 'note', 'commentaire'],
      ['a@b.tn', '12', 'Bien; mais "court"\nà revoir'],
    ]);
  });
});

describe('tableToRows', () => {
  it('reads columns by header name, in any order and with accents/case', () => {
    const r = tableToRows([
      ['Commentaire', 'Note', 'E-mail'],
      ['Bien', '15', 'Ali@UniConnect.tn'],
    ]);
    expect(r).toEqual({ ok: true, rows: [{ ligne: 2, email: 'ali@uniconnect.tn', note: '15', commentaire: 'Bien' }] });
  });
  it('works without header (email, note, commentaire)', () => {
    const r = tableToRows([['ali@uniconnect.tn', 15.5]]);
    expect(r).toEqual({ ok: true, rows: [{ ligne: 1, email: 'ali@uniconnect.tn', note: '15.5', commentaire: '' }] });
  });
  it('skips blank lines and keeps file line numbers', () => {
    const r = tableToRows([['email', 'note'], ['', ''], ['a@b.tn', '9']]);
    expect(r.ok && r.rows[0].ligne).toBe(3);
  });
  it('rejects unknown headers and empty files', () => {
    expect(tableToRows([['nom', 'prenom'], ['x', 'y']]).ok).toBe(false);
    expect(tableToRows([]).ok).toBe(false);
    expect(tableToRows([['email', 'note']]).ok).toBe(false);
  });
  it('converts Excel cells to text', () => {
    expect(cellText(12.25)).toBe('12.25');
    expect(cellText(null)).toBe('');
    expect(cellText('  ABS ')).toBe('ABS');
  });
});

describe('validateImport', () => {
  const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
    students: new Map([
      ['ali@uniconnect.tn', { id: 's1', nom: 'Ali' }],
      ['nour@uniconnect.tn', { id: 's2', nom: 'Nour' }],
      ['sarah@uniconnect.tn', { id: 's3', nom: 'Sarah' }],
    ]),
    existing: new Map([
      ['s2', { statut: 'publiee', affichage: '12/20' }],
      ['s3', { statut: 'brouillon', affichage: '16/20' }],
    ]),
    matiereVerrouillee: false,
    ...over,
  });
  const line = (email: string, note: string, ligne = 2) => ({ ligne, email, note, commentaire: '' });

  it('accepts valid grades, ABS and ABJ', () => {
    const [a, b] = validateImport([line('ali@uniconnect.tn', '14,5'), line('ali@uniconnect.tn', 'abj', 3)], ctx());
    expect(a.statut).toBe('ok');
    expect(a.parsed).toEqual({ kind: 'value', valeur: 14.5 });
    expect(b.statut).toBe('erreur'); // duplicate
    expect(b.messages[0]).toContain('ligne 2');
  });
  it('flags unknown students, bad emails and invalid grades', () => {
    const [unknown, bad, invalid, empty] = validateImport(
      [line('zz@uniconnect.tn', '12'), line('pas-un-email', '12', 3), line('ali@uniconnect.tn', '25', 4), line('nour@uniconnect.tn', '', 5)],
      ctx()
    );
    expect(unknown.messages).toEqual(['Aucun étudiant de ce groupe avec cet email.']);
    expect(bad.messages).toEqual(['Email invalide.']);
    expect(invalid.statut).toBe('erreur');
    expect(empty.messages).toContain('Note manquante.');
  });
  it('warns when replacing an existing grade', () => {
    const [nour, sarah] = validateImport([line('nour@uniconnect.tn', '13'), line('sarah@uniconnect.tn', '17', 3)], ctx());
    expect(nour.statut).toBe('avertissement');
    expect(nour.messages[0]).toContain('repassera en brouillon');
    expect(sarah.messages[0]).toContain('brouillon existant');
  });
  it('refuses locked grades', () => {
    expect(validateImport([line('ali@uniconnect.tn', '13')], ctx({ matiereVerrouillee: true }))[0].statut).toBe('erreur');
  });
});

describe('importTemplate', () => {
  it('lists the group emails under the header', () => {
    expect(importTemplate(['a@b.tn'])).toBe('﻿email;note;commentaire\r\na@b.tn;;');
  });
});
