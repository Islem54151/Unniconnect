'use client';

import { Download } from 'lucide-react';

export interface ExportRow {
  etudiant: string;
  email: string;
  groupe: string;
  matiere: string;
  code: string;
  type: string;
  valeur: number | string;
  commentaire: string;
  date: string;
}

function toCsv(rows: ExportRow[]): string {
  const header = ['Étudiant', 'Email', 'Groupe', 'Matière', 'Code', 'Type', 'Note', 'Commentaire', 'Date'];
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // ';' separator + BOM so Excel (FR locale) opens it correctly.
  const lines = rows.map((r) =>
    [r.etudiant, r.email, r.groupe, r.matiere, r.code, r.type, String(r.valeur).replace('.', ','), r.commentaire, r.date]
      .map(esc)
      .join(';')
  );
  return '﻿' + [header.join(';'), ...lines].join('\r\n');
}

export default function GradeExportButton({ rows, filename = 'notes.csv' }: { rows: ExportRow[]; filename?: string }) {
  const download = () => {
    const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button
      type="button"
      onClick={download}
      disabled={rows.length === 0}
      className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 active:scale-95 transition-all flex items-center gap-2 disabled:opacity-50"
    >
      <Download className="w-4 h-4" />
      <span>Exporter CSV</span>
    </button>
  );
}
