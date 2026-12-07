import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_BACKUPS_PER_NOTE = 20;

/**
 * Saves a timestamped backup of a note into <notesDir>/.history/ before overwrite or deletion.
 */
export async function backupNoteFile(notesDir, relPath, existingRaw) {
  if (!existingRaw) return;

  const historyRoot = path.join(notesDir, '.history');
  const backupBase = path.join(historyRoot, relPath);
  const backupDir = path.dirname(backupBase);
  const baseName = path.basename(relPath);

  await fs.mkdir(backupDir, { recursive: true });
  const backupPath = `${backupBase}.${Date.now()}.bak`;
  await fs.writeFile(backupPath, existingRaw, 'utf8');

  const entries = await fs.readdir(backupDir);
  const prefix = `${baseName}.`;
  const noteBackups = entries
    .filter((name) => name.startsWith(prefix) && name.endsWith('.bak'))
    .sort();

  if (noteBackups.length > MAX_BACKUPS_PER_NOTE) {
    const toDelete = noteBackups.slice(0, noteBackups.length - MAX_BACKUPS_PER_NOTE);
    await Promise.all(
      toDelete.map((name) => fs.unlink(path.join(backupDir, name)).catch(() => {}))
    );
  }
}
