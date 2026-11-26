/**
 * Import de notes depuis un fichier CSV ou Excel (fonctions pures).
 * Colonnes attendues : email de l'étudiant, note (nombre, « ABS » ou « ABJ »), commentaire (optionnel).
 * L'en-tête est reconnu par son nom (email / note / commentaire, sans tenir compte des accents ni
 * de la casse) ; sans en-tête, les colonnes sont prises dans cet ordre.
 */
import { ParsedGrade, parseGradeInput } from './grade-utils';

export const MAX_IMPORT_ROWS = 500;

export interface ImportRow {
  /** Line number in the file (1-based, header included), shown to the teacher. */
  ligne: number;
  email: string;
  note: string;
  commentaire: string;
}

export type ImportLineStatus = 'ok' | 'avertissement' | 'erreur';

export interface ImportLine extends ImportRow {
  statut: ImportLineStatus;
  messages: string[];
  etudiantId: string | null;
  nom: string | null;
  parsed: ParsedGrade;
}

const strip = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** Splits a CSV text into rows of cells. Detects the separator (; , or tab) and handles quotes and BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const firstLine = src.split('\n', 1)[0] ?? '';
  const sep = [';', ',', '\t'].reduce(
    (best, c) => (firstLine.split(c).length > firstLine.split(best).length ? c : best),
    ';'
  );

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Cell value from CSV or Excel as text (Excel numbers come as numbers). */
export function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  if (v instanceof Date) return '';
  return String(v).trim();
}

const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const EMAIL_HEADERS = ['email', 'e-mail', 'mail', 'courriel', 'email etudiant'];
const NOTE_HEADERS = ['note', 'notes', 'valeur', 'grade', 'note /20', 'note/20'];
const COMMENT_HEADERS = ['commentaire', 'commentaires', 'comment', 'remarque', 'observation'];

export type TableParse = { ok: true; rows: ImportRow[] } | { ok: false; error: string };

/** Turns a table (CSV or Excel) into import rows. Blank lines are skipped. */
export function tableToRows(table: unknown[][]): TableParse {
  const text = table.map((r) => r.map(cellText));
  const nonEmpty = text.findIndex((r) => r.some((c) => c !== ''));
  if (nonEmpty < 0) return { ok: false, error: 'Le fichier est vide.' };

  const first = text[nonEmpty];
  let col = { email: 0, note: 1, commentaire: 2 };
  let start = nonEmpty;
  if (!first.some(looksLikeEmail)) {
    const h = first.map(strip);
    const find = (names: string[]) => h.findIndex((c) => names.includes(c));
    const email = find(EMAIL_HEADERS);
    const note = find(NOTE_HEADERS);
    if (email < 0 || note < 0) {
      return { ok: false, error: 'En-tête non reconnu : il faut au moins les colonnes « email » et « note ».' };
    }
    col = { email, note, commentaire: find(COMMENT_HEADERS) };
    start = nonEmpty + 1;
  }

  const rows: ImportRow[] = [];
  for (let i = start; i < text.length; i++) {
    const r = text[i];
    if (!r.some((c) => c !== '')) continue;
    rows.push({
      ligne: i + 1,
      email: (r[col.email] ?? '').toLowerCase(),
      note: r[col.note] ?? '',
      commentaire: col.commentaire >= 0 ? r[col.commentaire] ?? '' : '',
    });
  }
  if (rows.length === 0) return { ok: false, error: 'Aucune ligne de note dans le fichier.' };
  if (rows.length > MAX_IMPORT_ROWS) {
    return { ok: false, error: `Le fichier contient ${rows.length} lignes : ${MAX_IMPORT_ROWS} au maximum.` };
  }
  return { ok: true, rows };
}

export interface ImportContext {
  /** Students of the group, by lower-case email. */
  students: Map<string, { id: string; nom: string }>;
  /** Existing grades of this evaluation, by student id. */
  existing: Map<string, { statut: 'brouillon' | 'publiee' | 'verrouillee'; affichage: string }>;
  matiereVerrouillee: boolean;
}

/** Validates each line. Errors are not imported; warnings are imported (drafts) but shown. */
export function validateImport(rows: ImportRow[], ctx: ImportContext): ImportLine[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const messages: string[] = [];
    let statut: ImportLineStatus = 'ok';
    const error = (m: string) => {
      statut = 'erreur';
      messages.push(m);
    };
    const warn = (m: string) => {
      if (statut === 'ok') statut = 'avertissement';
      messages.push(m);
    };

    const student = ctx.students.get(row.email.toLowerCase());
    const parsed = parseGradeInput(row.note);

    if (!row.email) error('Email manquant.');
    else if (!looksLikeEmail(row.email)) error('Email invalide.');
    else if (!student) error('Aucun étudiant de ce groupe avec cet email.');

    if (parsed.kind === 'empty') error('Note manquante.');
    else if (parsed.kind === 'invalid') error(`« ${row.note} » n’est ni une note entre 0 et 20, ni ABS / ABJ.`);

    if (student) {
      const previous = seen.get(student.id);
      if (previous !== undefined) error(`Étudiant déjà présent ligne ${previous}.`);
      else seen.set(student.id, row.ligne);

      const ex = ctx.existing.get(student.id);
      if (ctx.matiereVerrouillee || ex?.statut === 'verrouillee') error('Note verrouillée après délibération.');
      else if (ex?.statut === 'publiee') warn(`Remplace la note publiée (${ex.affichage}), qui repassera en brouillon.`);
      else if (ex?.statut === 'brouillon') warn(`Remplace le brouillon existant (${ex.affichage}).`);
    }

    return { ...row, statut, messages, etudiantId: student?.id ?? null, nom: student?.nom ?? null, parsed };
  });
}

/** CSV template for the teachers (header + one line per student of the group). */
export function importTemplate(emails: string[]): string {
  return '﻿' + ['email;note;commentaire', ...emails.map((e) => `${e};;`)].join('\r\n');
}
