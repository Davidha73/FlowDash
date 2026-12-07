# NoteFlow Mobile

Lightweight offline-first PWA notes app backed by a local folder over Tailscale.

## Server Setup

1. Start the Node.js server pointing at your notes folder:
   - `NOTES_DIR=/path/to/your/notes PORT=3456 npm start`
   - Optional bearer token: `AUTH_TOKEN=your-secret NOTES_DIR=/path/to/your/notes npm start`
2. Expose it over HTTPS on your tailnet with Tailscale Serve:
   - `tailscale serve --bg 3456`
3. Open the `https://<machine>.<tailnet>.ts.net` URL in Safari on your iPhone and tap **Share → Add to Home Screen**.
