import path from 'node:path';

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function unescapeHtml(str) {
  return str
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * Converts NoteFlow HTML (paragraphs, checklists, to-dos) into plain text for search/fallback.
 */
export function htmlToText(html = '') {
  if (!html) return '';

  let out = html
    .replace(/<span[^>]*class="nf-todo-meta"[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<div[^>]*data-type="(?:checklist|todo)"[^>]*data-checked="(true|false)"[^>]*>([\s\S]*?)<\/div>/gi, (_, checked, inner) => {
      const prefix = checked === 'true' ? '[x] ' : '[ ] ';
      const text = inner.replace(/<[^>]+>/g, '');
      return `${prefix}${text}\n`;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  return unescapeHtml(out)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}

/**
 * Converts plain text (with optional [ ] / [x] checklist lines) into NoteFlow HTML.
 */
export function textToHtml(text = '') {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return lines
    .map((line) => {
      const checkMatch = line.match(/^\[(x|X| )\]\s*(.*)$/);
      if (checkMatch) {
        const checked = checkMatch[1].toLowerCase() === 'x';
        const checkedAttr = checked ? 'true' : 'false';
        const inputChecked = checked ? ' checked' : '';
        return `<div class="nf-checklist-item" data-type="checklist" data-checked="${checkedAttr}"><input type="checkbox" class="nf-check-input"${inputChecked}><span class="nf-check-text">${escapeHtml(checkMatch[2])}</span></div>`;
      }
      if (!line.trim()) {
        return '<p><br></p>';
      }
      return `<p>${escapeHtml(line)}</p>`;
    })
    .join('\n');
}

export function isJsonNote(relPath) {
  return path.extname(relPath).toLowerCase() === '.json';
}

export function extractJsonMeta(relPath, rawText) {
  try {
    const data = JSON.parse(rawText);
    const isEncrypted = Boolean(data.encrypted && data.iv && data.ct);
    const html = isEncrypted ? '' : (data.html || '');
    return {
      title: data.title || path.basename(relPath, '.json'),
      pinned: Boolean(data.pinned),
      tags: isEncrypted ? [] : (Array.isArray(data.tags) ? data.tags : []),
      notebook: typeof data.notebook === 'string' ? data.notebook : '',
      html,
      content: isEncrypted ? '' : htmlToText(html),
      encrypted: isEncrypted,
      salt: isEncrypted ? (data.salt || '') : '',
      iv: isEncrypted ? data.iv : '',
      ct: isEncrypted ? data.ct : '',
      updatedAt: Number(data.updatedAt) || null,
    };
  } catch {
    return {
      title: relPath,
      pinned: false,
      tags: [],
      notebook: '',
      html: '',
      content: '',
      encrypted: false,
      salt: '',
      iv: '',
      ct: '',
      updatedAt: null,
    };
  }
}

export function parseNoteFile(relPath, rawText, mtimeMs) {
  if (!isJsonNote(relPath)) {
    return {
      path: relPath,
      format: 'text',
      title: relPath,
      content: rawText,
      html: '',
      tags: [],
      notebook: '',
      pinned: false,
      encrypted: false,
      salt: '',
      iv: '',
      ct: '',
      mtimeMs,
    };
  }

  const data = JSON.parse(rawText);
  const isEncrypted = Boolean(data.encrypted && data.iv && data.ct);
  const html = isEncrypted ? '' : (data.html || '');
  return {
    path: relPath,
    format: 'noteflow-json',
    title: data.title || 'Untitled Note',
    content: isEncrypted ? '' : htmlToText(html),
    html,
    tags: isEncrypted ? [] : (Array.isArray(data.tags) ? data.tags : []),
    notebook: typeof data.notebook === 'string' ? data.notebook : '',
    pinned: Boolean(data.pinned),
    encrypted: isEncrypted,
    salt: isEncrypted ? (data.salt || '') : '',
    iv: isEncrypted ? data.iv : '',
    ct: isEncrypted ? data.ct : '',
    mtimeMs,
  };
}

export function serializeNoteFile(relPath, payload, existingRaw = null) {
  if (!isJsonNote(relPath)) {
    return payload.content ?? '';
  }

  const now = Date.now();
  let base = {
    id: path.basename(relPath, '.json'),
    title: payload.title || 'Untitled Note',
    html: '',
    tags: [],
    notebook: '',
    pinned: false,
    reminderAt: null,
    reminderFiredFor: null,
    entryDate: null,
    links: [],
    createdAt: now,
    updatedAt: now,
  };

  if (existingRaw) {
    try {
      base = { ...base, ...JSON.parse(existingRaw) };
    } catch {
      // Fallback to fresh NoteFlow structure
    }
  }

  if (payload.title !== undefined && payload.title !== null) {
    base.title = String(payload.title);
  }
  if (payload.encrypted && payload.iv && payload.ct) {
    base.encrypted = true;
    base.salt = payload.salt || base.salt || '';
    base.iv = payload.iv;
    base.ct = payload.ct;
    base.html = '';
    base.tags = [];
    base.links = [];
  } else {
    delete base.encrypted;
    delete base.salt;
    delete base.iv;
    delete base.ct;
    if (payload.html !== undefined && payload.html !== null) {
      base.html = String(payload.html);
    } else if (payload.content !== undefined && payload.content !== null) {
      base.html = textToHtml(String(payload.content));
    }
    if (Array.isArray(payload.tags)) {
      base.tags = payload.tags.map((t) => String(t).trim()).filter(Boolean);
    }
  }
  if (typeof payload.notebook === 'string') {
    base.notebook = payload.notebook;
  }
  if (typeof payload.pinned === 'boolean') {
    base.pinned = payload.pinned;
  }

  base.updatedAt = now;
  return JSON.stringify(base, null, 2);
}
