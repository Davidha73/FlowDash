import { invoke } from '@tauri-apps/api/core';

const EXTERNAL_URL_RE = /https?:\/\/[^\s<>"'`]+/gi;

function isExternalHref(href) {
  const lower = String(href || '').trim().toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:');
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function linkifyPlainText(text) {
  let result = '';
  let lastIndex = 0;
  EXTERNAL_URL_RE.lastIndex = 0;
  let match;

  while ((match = EXTERNAL_URL_RE.exec(text)) !== null) {
    const rawUrl = match[0];
    const cleanUrl = rawUrl.replace(/[),.;!?]+$/, '');
    const trailing = rawUrl.slice(cleanUrl.length);
    result += escapeHtml(text.slice(lastIndex, match.index));
    const safeUrl = escapeHtml(cleanUrl);
    result += `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a>${escapeHtml(trailing)}`;
    lastIndex = match.index + rawUrl.length;
  }

  result += escapeHtml(text.slice(lastIndex));
  return result.replace(/\r?\n/g, '<br>');
}

/**
 * Enables clicking external links and auto-linkifying pasted URLs inside the NoteFlow editor.
 */
export function initNoteExternalLinks({ editorEl, onMutate }) {
  if (!editorEl) return () => {};

  const handleClick = (e) => {
    const anchor = e.target.closest('a[href]');
    if (!anchor || !editorEl.contains(anchor)) return;
    if (anchor.classList.contains('nf-note-link') || anchor.classList.contains('nf-suite-link')) {
      return;
    }
    const href = anchor.getAttribute('href');
    if (!isExternalHref(href)) return;

    e.preventDefault();
    invoke('open_external_url', { url: href }).catch((err) => {
      console.error('Failed to open external URL:', err);
    });
  };

  const handlePaste = (e) => {
    const dt = e.clipboardData;
    if (!dt || (dt.files && dt.files.length > 0)) return;
    const html = dt.getData('text/html');
    if (html && /<a\s/i.test(html)) return;

    const text = dt.getData('text/plain');
    if (!text) return;
    EXTERNAL_URL_RE.lastIndex = 0;
    if (!EXTERNAL_URL_RE.test(text)) return;

    e.preventDefault();
    document.execCommand('insertHTML', false, linkifyPlainText(text));
    onMutate?.();
  };

  editorEl.addEventListener('click', handleClick);
  editorEl.addEventListener('paste', handlePaste);

  return () => {
    editorEl.removeEventListener('click', handleClick);
    editorEl.removeEventListener('paste', handlePaste);
  };
}
