import http from 'node:http';
import { config } from './src/config.js';
import { ensureNotesDir, startNotesDirWatcher } from './src/notesService.js';
import { handleRequest } from './src/apiRouter.js';

async function start() {
  await ensureNotesDir();
  startNotesDirWatcher();
  const server = http.createServer(handleRequest);
  server.listen(config.port, config.host, () => {
    console.log(`NoteFlow Mobile listening on http://${config.host}:${config.port}`);
    console.log(`Notes directory: ${config.notesDir}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
