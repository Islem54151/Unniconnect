import { createElement, type ReactElement } from 'react';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { getSession } from '@/lib/auth';
import { buildTranscript } from '@/lib/releve';
import { signTranscript } from '@/lib/releve-signature';
import ReleveDocument from '@/components/pdf/ReleveDocument';

export const dynamic = 'force-dynamic';

/**
 * Relevé officiel en PDF : GET /api/releve?semestre=S1
 * L'étudiant télécharge le sien ; l'administration peut préciser &etudiant=<id>.
 */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response('Non authentifié', { status: 401 });

  const url = new URL(request.url);
  const semestre = url.searchParams.get('semestre') ?? '';
  const etudiantId = session.role === 'admin' ? url.searchParams.get('etudiant') ?? '' : session.id;
  if (session.role === 'teacher') return new Response('Accès réservé aux étudiants et à l’administration.', { status: 403 });
  if (!semestre || !etudiantId) return new Response('Paramètres manquants.', { status: 400 });

  const secret = process.env.RELEVE_SECRET ?? '';
  if (!secret) {
    return new Response('Relevé officiel indisponible : RELEVE_SECRET n’est pas configurée sur le serveur.', { status: 503 });
  }

  const built = await buildTranscript(etudiantId, semestre);
  if (!built.ok) return new Response(built.error, { status: built.status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

  const token = signTranscript(built.payload, secret);
  const verifyUrl = `${process.env.APP_URL || url.origin}/verify/${token}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: 'M', margin: 1, width: 300 });

  const pdf = await renderToBuffer(
    createElement(ReleveDocument, { p: built.payload, qrDataUrl, verifyUrl }) as unknown as ReactElement<DocumentProps>
  );
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="releve-${built.payload.s}-${built.payload.n}.pdf"`,
      'Cache-Control': 'no-store',
      // Same link as the QR code (not secret: anyone holding the PDF has it).
      'X-Releve-Verification': verifyUrl,
    },
  });
}
