import { createElement, type ReactElement } from 'react';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { getSession } from '@/lib/auth';
import { buildJuryBoard } from '@/lib/jury';
import { getAgentConfig } from '@/lib/agent-config';
import PvDocument from '@/components/pdf/PvDocument';

export const dynamic = 'force-dynamic';

/** Procès-verbal de délibération : GET /api/pv?semestre=S1 (administration, toutes les décisions prises). */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session || session.role !== 'admin') return new Response('Accès réservé à l’administration.', { status: 403 });
  const semestre = new URL(request.url).searchParams.get('semestre') ?? '';
  if (!semestre) return new Response('Semestre manquant.', { status: 400 });

  const board = await buildJuryBoard(semestre);
  if (board.filieres.length === 0) return new Response(`Aucune matière pour le semestre ${semestre}.`, { status: 404 });
  if (board.sansDecision > 0) {
    return new Response(`${board.sansDecision} étudiant(s) sans décision : le procès-verbal ne peut pas être établi.`, {
      status: 409,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const config = await getAgentConfig();
  const date = new Date().toISOString().slice(0, 10);
  const pdf = await renderToBuffer(
    createElement(PvDocument, { board, lmd: config.lmd, date }) as unknown as ReactElement<DocumentProps>
  );
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="pv-deliberation-${semestre}-${date}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
