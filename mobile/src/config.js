import path from 'node:path';

export const config = {
  port: Number(process.env.PORT) || 3456,
  host: process.env.HOST || '127.0.0.1',
  notesDir: path.resolve(process.env.NOTES_DIR || path.join(process.cwd(), 'notes')),
  authToken: process.env.AUTH_TOKEN || '',
  allowedExtensions: new Set(['.md', '.txt', '.json']),
  maxBodyBytes: 2 * 1024 * 1024,
};
