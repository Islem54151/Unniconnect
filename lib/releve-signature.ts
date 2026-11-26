/**
 * Signature des relevés officiels : le QR code du PDF pointe vers /verify/<jeton>.
 * Le jeton contient le résumé du relevé et une signature HMAC-SHA256 calculée avec
 * RELEVE_SECRET (.env). Toute modification du contenu invalide la signature ; la vérification
 * ne dépend pas de la base de données.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TranscriptPayload {
  v: 1;
  /** Transcript number. */
  n: string;
  /** Student name. */
  e: string;
  /** Group. */
  g: string;
  /** Semester. */
  s: string;
  /** Issue date (YYYY-MM-DD). */
  d: string;
  /** General average (null when nothing was graded). */
  m: number | null;
  /** Mention. */
  me: string;
  /** ECTS credits: [acquired, required]. */
  c: [number, number];
  /** Subjects: [code, name, average or null, credits, result: 1 validated, 2 compensated (LMD), 0 not validated]. */
  x: [string, string, number | null, number, 0 | 1 | 2][];
  /** Jury decision (label) once the deliberation recorded one. */
  dj?: string;
  /** Jury points added to the semester average. */
  pj?: number;
}

const b64url = (buf: Buffer) => buf.toString('base64url');

function hmac(data: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(data).digest();
}

export function signTranscript(payload: TranscriptPayload, secret: string): string {
  if (!secret) throw new Error('RELEVE_SECRET manquante.');
  const body = b64url(Buffer.from(JSON.stringify(payload), 'utf8'));
  return `${body}.${b64url(hmac(body, secret))}`;
}

export type VerifyResult = { ok: true; payload: TranscriptPayload } | { ok: false; reason: string };

export function verifyTranscriptToken(token: string, secret: string): VerifyResult {
  if (!secret) return { ok: false, reason: 'La vérification n’est pas configurée sur ce serveur.' };
  const [body, sig, extra] = String(token ?? '').split('.');
  if (!body || !sig || extra !== undefined) return { ok: false, reason: 'Lien de vérification invalide.' };
  const expected = hmac(body, secret);
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: 'Signature invalide : ce relevé n’a pas été émis par UniConnect ou a été modifié.' };
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TranscriptPayload;
    if (payload.v !== 1) return { ok: false, reason: 'Version de relevé inconnue.' };
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'Contenu du relevé illisible.' };
  }
}
