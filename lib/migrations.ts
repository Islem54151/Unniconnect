/**
 * Backward-compatible data migrations, run once per server process after connecting.
 *  - per-subject evaluations (lot 6): grades without an evaluation code get their type, then the
 *    unique index (étudiant, matière, type) is replaced by (étudiant, matière, évaluation).
 * Each step is idempotent.
 */
import { Note } from '@/models/Note';

export async function runMigrations(): Promise<void> {
  try {
    await Note.updateMany(
      { $or: [{ evaluation: { $exists: false } }, { evaluation: null }, { evaluation: '' }] },
      [{ $set: { evaluation: '$type' } }]
    );
    // Drops indexes no longer declared in the schema (the old type index) and builds the new one.
    await Note.syncIndexes();
  } catch (err) {
    console.warn('[Migrations] failed:', (err as Error).message);
  }
}
