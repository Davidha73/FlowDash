import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import {
  listNotes,
  listRawJsonNotes,
  readNote,
  writeNote,
  deleteNote,
  readNotebooksMeta,
  writeNotebooksMeta,
  ConflictError,
  ValidationError,
} from './notesService.js';
import { emitNotesChanged, handleSseRequest } from './eventBus.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > config.maxBodyBytes) {
      throw new ValidationError('Payload too large', 413);
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError('Invalid JSON body');
  }
}

function isAuthorized(req, url) {
  if (!config.authToken) return true;
  const header = req.headers.authorization || '';
  if (header === `Bearer ${config.authToken}`) return true;
  return Boolean(url && url.searchParams.get('token') === config.authToken);
}

async function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  const normalized = path.posix.normalize(cleanPath).replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, normalized);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const data = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ['.html', '.js', '.css', '.json'].includes(ext) ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(data);
  } catch (err) {
    if (err.code === 'ENOENT') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    throw err;
  }
}

export async function handleRequest(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (req.method === 'OPTIONS' && pathname.startsWith('/api/')) {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, requiresAuth: Boolean(config.authToken) });
    }

    if (pathname.startsWith('/api/')) {
      if (!isAuthorized(req, url)) {
        return sendJson(res, 401, { error: 'Unauthorized' });
      }

      if (pathname === '/api/events' && req.method === 'GET') {
        return handleSseRequest(req, res);
      }

      if (pathname === '/api/sync-ping' && req.method === 'POST') {
        emitNotesChanged('ping');
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/notebooks' && req.method === 'GET') {
        return sendJson(res, 200, await readNotebooksMeta());
      }

      if (pathname === '/api/notebooks' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await writeNotebooksMeta(body));
      }

      if (pathname === '/api/notes' && req.method === 'GET') {
        const notePath = url.searchParams.get('path');
        if (notePath) {
          const note = await readNote(notePath);
          return sendJson(res, 200, note);
        }
        if (url.searchParams.get('raw') === '1') {
          const rawNotes = await listRawJsonNotes();
          return sendJson(res, 200, { rawNotes });
        }
        const notes = await listNotes();
        return sendJson(res, 200, { notes });
      }

      if (pathname === '/api/notes' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        const saved = await writeNote(
          body.path,
          {
            content: body.content,
            html: body.html,
            title: body.title,
            pinned: body.pinned,
            tags: body.tags,
            notebook: body.notebook,
            encrypted: Boolean(body.encrypted),
            salt: body.salt,
            iv: body.iv,
            ct: body.ct,
          },
          body.expectedMtime
        );
        return sendJson(res, 200, saved);
      }

      if (pathname === '/api/notes' && req.method === 'DELETE') {
        const notePath = url.searchParams.get('path');
        const result = await deleteNote(notePath);
        return sendJson(res, 200, result);
      }

      return sendJson(res, 404, { error: 'API route not found' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    await serveStatic(pathname, res);
  } catch (err) {
    if (err instanceof ConflictError) {
      return sendJson(res, 409, { error: err.message, serverNote: err.serverNote });
    }
    if (err instanceof ValidationError) {
      return sendJson(res, err.status, { error: err.message });
    }
    console.error(err);
    return sendJson(res, 500, { error: 'Internal server error' });
  }
}
