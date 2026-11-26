/**
 * Récapitulatif quotidien des alertes critiques par email (Nodemailer).
 * Désactivé tant que SMTP_HOST n'est pas défini dans .env.
 *
 * Variables : SMTP_HOST, SMTP_PORT (587), SMTP_SECURE (true|false), SMTP_USER, SMTP_PASS,
 * SMTP_FROM (expéditeur), APP_URL (lien dans l'email, défaut http://localhost:3000).
 */
import connectToDatabase from './mongodb';
import { Notification } from '@/models/Notification';
import { User } from '@/models/User';
import { AgentConfig } from '@/models/AgentConfig';
import { getAgentConfig } from './agent-config';

export interface DigestItem {
  id: string;
  titre: string;
  message: string;
  createdAt: Date;
}

export interface DigestRecipient {
  userId: string;
  email: string;
  nom: string;
  items: DigestItem[];
}

export function isMailConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_HOST.trim() !== '');
}

/** Groups critical notifications by recipient, skipping recipients without an email address. */
export function groupDigest(
  notifs: { id: string; destinataire: string; titre: string; message: string; createdAt: Date }[],
  users: Map<string, { email: string; nom: string }>
): DigestRecipient[] {
  const byUser = new Map<string, DigestRecipient>();
  for (const n of notifs) {
    const u = users.get(n.destinataire);
    if (!u?.email) continue;
    if (!byUser.has(n.destinataire)) {
      byUser.set(n.destinataire, { userId: n.destinataire, email: u.email, nom: u.nom, items: [] });
    }
    byUser.get(n.destinataire)!.items.push({ id: n.id, titre: n.titre, message: n.message, createdAt: n.createdAt });
  }
  for (const r of byUser.values()) r.items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return [...byUser.values()];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildDigestEmail(r: DigestRecipient, appUrl: string) {
  const n = r.items.length;
  const subject = `UniConnect : ${n} alerte${n > 1 ? 's' : ''} critique${n > 1 ? 's' : ''} sur les notes`;
  const text = [
    `Bonjour ${r.nom},`,
    '',
    `Voici ${n > 1 ? `les ${n} alertes critiques` : 'l’alerte critique'} de l’agent de suivi des notes :`,
    '',
    ...r.items.map((i) => `- ${i.titre}\n  ${i.message}`),
    '',
    `Consulter sur UniConnect : ${appUrl}`,
  ].join('\n');
  const html = `<p>Bonjour ${esc(r.nom)},</p>
<p>Voici ${n > 1 ? `les ${n} alertes critiques` : 'l’alerte critique'} de l’agent de suivi des notes :</p>
<ul>${r.items.map((i) => `<li><strong>${esc(i.titre)}</strong><br>${esc(i.message)}</li>`).join('')}</ul>
<p><a href="${esc(appUrl)}">Consulter sur UniConnect</a></p>`;
  return { subject, text, html };
}

export type DigestResult =
  | { status: 'disabled'; reason: string }
  | { status: 'sent'; recipients: number; notifications: number; errors: string[] };

/** Sends pending critical alerts (unread, never emailed). `force` ignores the admin on/off switch. */
export async function sendCriticalDigest(options: { force?: boolean } = {}): Promise<DigestResult> {
  if (!isMailConfigured()) return { status: 'disabled', reason: 'SMTP non configuré (SMTP_HOST absent du .env).' };
  const config = await getAgentConfig({ fresh: true });
  if (!config.digestActif && !options.force) {
    return { status: 'disabled', reason: 'Email récapitulatif désactivé dans la configuration de l’agent.' };
  }

  await connectToDatabase();
  const docs = await Notification.find({ gravite: 'critique', lu: false, emailEnvoyeLe: null })
    .select('destinataire titre message createdAt')
    .lean();
  const userIds = [...new Set(docs.map((d) => String(d.destinataire)))];
  const users = await User.find({ _id: { $in: userIds } }).select('email nom').lean();
  const recipients = groupDigest(
    docs.map((d) => ({
      id: String(d._id),
      destinataire: String(d.destinataire),
      titre: d.titre,
      message: d.message,
      createdAt: new Date(d.createdAt),
    })),
    new Map(users.map((u) => [String(u._id), { email: u.email, nom: u.nom }]))
  );

  const nodemailer = (await import('nodemailer')).default;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  const from = process.env.SMTP_FROM || 'UniConnect <no-reply@uniconnect.tn>';
  const appUrl = process.env.APP_URL || 'http://localhost:3000';

  let sentNotifs = 0;
  let sentRecipients = 0;
  const errors: string[] = [];
  for (const r of recipients) {
    const mail = buildDigestEmail(r, appUrl);
    try {
      await transporter.sendMail({ from, to: r.email, ...mail });
      await Notification.updateMany({ _id: { $in: r.items.map((i) => i.id) } }, { $set: { emailEnvoyeLe: new Date() } });
      sentRecipients++;
      sentNotifs += r.items.length;
    } catch (err) {
      errors.push(`${r.email} : ${(err as Error).message}`);
    }
  }

  await AgentConfig.updateOne({ cle: 'default' }, { $set: { digestDernierEnvoi: new Date() } });
  return { status: 'sent', recipients: sentRecipients, notifications: sentNotifs, errors };
}

/** True when the daily digest is due: configured hour reached and not yet sent today. */
export function isDigestDue(now: Date, heure: number, dernierEnvoi: Date | null): boolean {
  if (now.getHours() < heure) return false;
  if (!dernierEnvoi) return true;
  return dernierEnvoi.toDateString() !== now.toDateString();
}

/** Called every few minutes by the scheduler registered in instrumentation.ts. */
export async function runDigestIfDue(now: Date = new Date()): Promise<DigestResult | null> {
  if (!isMailConfigured()) return null;
  const config = await getAgentConfig({ fresh: true });
  if (!config.digestActif) return null;
  const doc = await AgentConfig.findOne({ cle: 'default' }).select('digestDernierEnvoi').lean();
  if (!isDigestDue(now, config.digestHeure, doc?.digestDernierEnvoi ?? null)) return null;
  return sendCriticalDigest();
}
