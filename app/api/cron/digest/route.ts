import { sendCriticalDigest } from '@/lib/digest';

export const dynamic = 'force-dynamic';

/**
 * Déclenchement externe du récapitulatif quotidien (cron de l'hébergeur, par ex.).
 * Requiert l'en-tête `Authorization: Bearer <CRON_SECRET>` ; désactivé si CRON_SECRET n'est pas défini.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: 'CRON_SECRET non configuré.' }, { status: 404 });
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Non autorisé.' }, { status: 401 });
  }
  const result = await sendCriticalDigest();
  return Response.json(result);
}

/** Vercel Cron appelle la route en GET, avec le même en-tête `Authorization: Bearer <CRON_SECRET>`. */
export const GET = POST;
