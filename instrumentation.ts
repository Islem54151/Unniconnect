/**
 * Runs once when the Next.js server starts. Schedules the daily critical-alert email
 * (only in the Node.js runtime, and only when SMTP is configured).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (!process.env.SMTP_HOST) return;

  const g = globalThis as unknown as { __digestScheduler?: NodeJS.Timeout };
  if (g.__digestScheduler) return;

  const CHECK_EVERY_MS = 10 * 60 * 1000;
  g.__digestScheduler = setInterval(async () => {
    try {
      const { runDigestIfDue } = await import('./lib/digest');
      const res = await runDigestIfDue();
      if (res) console.log('[Digest]', JSON.stringify(res));
    } catch (err) {
      console.warn('[Digest] scheduler error:', (err as Error).message);
    }
  }, CHECK_EVERY_MS);
}
