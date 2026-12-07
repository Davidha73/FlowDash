import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import {
  isJsonNote,
  extractJsonMeta,
  parseNoteFile,
  serializeNoteFile,
} from './noteFormat.js';
import { backupNoteFile } from './backupService.js';
import { emitNotesChanged } from './eventBus.js';

export class ConflictError extends Error {
  constructor(message, serverNote) {
    super(message);
    this.name = 'ConflictError';
    this.status = 409;
    this.serverNote = serverNote;
  }
}

export class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'ValidationError';
    this.status = status;
  }
}

function resolveSafePath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') {
    throw new ValidationError('Note path is required');
  }

  const normalized = path.posix.normalize(relativePath.replace(/\\/g, '/')).replace(/^\/+/, '');
  if (!normalized || normalized === '.' || normalized.startsWith('..')) {
    throw new ValidationError('Invalid note path');
  }

  const ext = path.extname(normalized).toLowerCase();
  if (!config.allowedExtensions.has(ext)) {
    throw new ValidationError('Only .md, .txt, and .json files are supported');
  }

  const fullPath = path.resolve(config.notesDir, normalized);
  const rootWithSep = config.notesDir.endsWith(path.sep)
    ? config.notesDir
    : `${config.notesDir}${path.sep}`;

  if (fullPath !== config.notesDir && !fullPath.startsWith(rootWithSep)) {
    throw new ValidationError('Path escapes notes directory', 403);
  }

  return { normalized, fullPath };
}

async function walkNotes(dir, baseDir, results) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkNotes(fullPath, baseDir, results);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!config.allowedExtensions.has(ext)) continue;
      const stat = await fs.stat(fullPath);
      const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');

      let meta = {
        title: relPath,
        pinned: false,
        tags: [],
        notebook: '',
        format: isJsonNote(relPath) ? 'noteflow-json' : 'text',
      };

      if (isJsonNote(relPath)) {
        try {
          const raw = await fs.readFile(fullPath, 'utf8');
          const extracted = extractJsonMeta(relPath, raw);
          meta = { ...meta, ...extracted };
        } catch {
          // Keep fallback
        }
      }

      results.push({
        path: relPath,
        title: meta.title,
        pinned: meta.pinned,
        tags: meta.tags,
        notebook: meta.notebook,
        format: meta.format,
        encrypted: Boolean(meta.encrypted),
        mtimeMs: Math.trunc(stat.mtimeMs),
        size: stat.size,
      });
    }
  }
}

export async function ensureNotesDir() {
  try {
    const stat = await fs.stat(config.notesDir);
    if (stat.isDirectory()) return;
  } catch {
    // Directory does not exist yet; create it below.
  }
  await fs.mkdir(config.notesDir, { recursive: true });
}

export async function listNotes() {
  await ensureNotesDir();
  const notes = [];
  await walkNotes(config.notesDir, config.notesDir, notes);
  notes.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.mtimeMs - a.mtimeMs;
  });
  return notes;
}

export async function listRawJsonNotes() {
  await ensureNotesDir();
  const entries = await fs.readdir(config.notesDir, { withFileTypes: true });
  const rawNotes = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.') || !entry.name.endsWith('.json')) {
      continue;
    }
    try {
      const raw = await fs.readFile(path.join(config.notesDir, entry.name), 'utf8');
      rawNotes.push(raw);
    } catch {
      // Ignore unreadable file
    }
  }
  return rawNotes;
}

export async function readNote(relativePath) {
  const { normalized, fullPath } = resolveSafePath(relativePath);
  try {
    const [raw, stat] = await Promise.all([
      fs.readFile(fullPath, 'utf8'),
      fs.stat(fullPath),
    ]);
    return parseNoteFile(normalized, raw, Math.trunc(stat.mtimeMs));
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new ValidationError('Note not found', 404);
    }
    throw err;
  }
}

export async function writeNote(relativePath, payload, expectedMtime = null) {
  if (
    typeof payload?.content !== 'string' &&
    typeof payload?.html !== 'string' &&
    !payload?.encrypted
  ) {
    throw new ValidationError('Note content or html must be provided');
  }

  const { normalized, fullPath } = resolveSafePath(relativePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });

  let existingRaw = null;
  try {
    const stat = await fs.stat(fullPath);
    existingRaw = await fs.readFile(fullPath, 'utf8');
    if (expectedMtime !== null && expectedMtime !== undefined) {
      const currentMtime = Math.trunc(stat.mtimeMs);
      if (currentMtime !== Math.trunc(expectedMtime)) {
        throw new ConflictError(
          'Note was modified on the server',
          parseNoteFile(normalized, existingRaw, currentMtime)
        );
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  if (existingRaw !== null) {
    if (isJsonNote(normalized) && !payload?.encrypted) {
      try {
        const existingObj = JSON.parse(existingRaw);
        const isExistingEncrypted = Boolean(existingObj?.encrypted && existingObj?.iv && existingObj?.ct);
        const isEmptyBody = !String(payload?.html || '').trim() && !String(payload?.content || '').trim();
        if (isExistingEncrypted && isEmptyBody) {
          const stat = await fs.stat(fullPath);
          throw new ConflictError(
            'Refused empty unencrypted overwrite of an encrypted note',
            parseNoteFile(normalized, existingRaw, Math.trunc(stat.mtimeMs))
          );
        }
      } catch (err) {
        if (err instanceof ConflictError) throw err;
      }
    }
    await backupNoteFile(config.notesDir, normalized, existingRaw);
  }

  const serialized = serializeNoteFile(normalized, payload, existingRaw);
  await fs.writeFile(fullPath, serialized, 'utf8');
  const stat = await fs.stat(fullPath);
  emitNotesChanged('write');
  return parseNoteFile(normalized, serialized, Math.trunc(stat.mtimeMs));
}

export async function deleteNote(relativePath) {
  const { normalized, fullPath } = resolveSafePath(relativePath);
  try {
    const existingRaw = await fs.readFile(fullPath, 'utf8');
    await backupNoteFile(config.notesDir, normalized, existingRaw);
    await fs.unlink(fullPath);
    emitNotesChanged('delete');
    return { path: normalized, deleted: true };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { path: normalized, deleted: true };
    }
    throw err;
  }
}

const NOTEBOOKS_META_FILE = '.notebooks.json';

export async function readNotebooksMeta() {
  await ensureNotesDir();
  const metaPath = path.join(config.notesDir, NOTEBOOKS_META_FILE);
  try {
    const raw = await fs.readFile(metaPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      notebooks: Array.isArray(parsed?.notebooks) ? parsed.notebooks : [],
      lockedNotebooks:
        parsed?.lockedNotebooks && typeof parsed.lockedNotebooks === 'object'
          ? parsed.lockedNotebooks
          : {},
      updatedAt: Number(parsed?.updatedAt) || 0,
    };
  } catch {
    return { notebooks: [], lockedNotebooks: {}, updatedAt: 0 };
  }
}

export async function writeNotebooksMeta(meta = {}) {
  await ensureNotesDir();
  const cleanNotebooks = Array.from(
    new Set(
      (Array.isArray(meta.notebooks) ? meta.notebooks : [])
        .map((n) => String(n || '').trim())
        .filter(Boolean)
    )
  );
  const cleanLocks = {};
  if (meta.lockedNotebooks && typeof meta.lockedNotebooks === 'object') {
    for (const [k, v] of Object.entries(meta.lockedNotebooks)) {
      const cleanKey = String(k || '').trim();
      if (cleanKey && v && typeof v === 'object' && v.salt && v.verifier) {
        cleanLocks[cleanKey] = v;
      }
    }
  }
  const next = {
    notebooks: cleanNotebooks,
    lockedNotebooks: cleanLocks,
    updatedAt: Number(meta.updatedAt) || Date.now(),
  };
  const metaPath = path.join(config.notesDir, NOTEBOOKS_META_FILE);
  await fs.writeFile(metaPath, JSON.stringify(next, null, 2), 'utf8');
  emitNotesChanged('notebooks');
  return next;
}

export function startNotesDirWatcher() {
  let timer = null;
  try {
    const watcher = fsSync.watch(config.notesDir, (_eventType, filename) => {
      const name = String(filename || '');
      if (name === '.history' || name === 'assets') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        emitNotesChanged('fs');
      }, 250);
    });
    watcher.on('error', () => {});
  } catch {
    // Ignore if fs.watch is unavailable on the mounted volume
  }
}
