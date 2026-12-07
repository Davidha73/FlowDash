import fs from 'node:fs';
import { config } from './config.js';

const clients = new Set();
let watcherStarted = false;
let debounceTimer = null;

export function emitNotesChanged(reason = 'update') {
  const payload = `event: notes-changed\ndata: ${JSON.stringify({ reason, ts: Date.now() })}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

export function startNotesWatcher() {
  if (watcherStarted) return;
  watcherStarted = true;
  try {
    fs.watch(config.notesDir, { recursive: false }, (eventType, filename) => {
      if (!filename || filename.startsWith('.')) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => emitNotesChanged('fs'), 120);
    });
  } catch {
    // Ignore if fs.watch is unsupported on the underlying mount
  }
}

export function handleSseRequest(req, res) {
  startNotesWatcher();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  clients.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      clients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    clients.delete(res);
  });
}
