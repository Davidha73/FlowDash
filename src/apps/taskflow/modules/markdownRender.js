import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { parseChecklist } from './tasksStore.js';

marked.setOptions({
  gfm: true,
  breaks: true,
});

export function renderTaskMarkdown(markdown) {
  const text = String(markdown || '');
  if (!text.trim()) {
    return '<p class="tf-md-empty">No description yet. Switch to Write to add notes or checklists.</p>';
  }

  const rawHtml = marked.parse(text);
  const cleanHtml = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['type', 'checked', 'disabled'],
  });

  const template = document.createElement('template');
  template.innerHTML = cleanHtml;

  const checklistItems = parseChecklist(text).items;
  let itemCursor = 0;

  template.content.querySelectorAll('input[type="checkbox"]').forEach((box) => {
    const meta = checklistItems[itemCursor];
    itemCursor += 1;
    box.removeAttribute('disabled');
    box.className = 'tf-md-checkbox';
    if (meta) {
      box.dataset.checklistLine = String(meta.lineIndex);
      if (meta.checked) {
        box.setAttribute('checked', 'checked');
      } else {
        box.removeAttribute('checked');
      }
    }
    const li = box.closest('li');
    if (li) {
      li.classList.add('tf-md-check-item');
      if (meta?.checked) li.classList.add('is-checked');
    }
  });

  return template.innerHTML;
}

export function applyMarkdownFormat(textarea, formatType) {
  if (!textarea) return;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;
  const val = textarea.value;
  const selected = val.slice(start, end);

  let replacement = selected;
  let cursorStart = start;
  let cursorEnd = end;

  if (formatType === 'bold') {
    const inner = selected || 'bold text';
    replacement = `**${inner}**`;
    cursorStart = start + 2;
    cursorEnd = cursorStart + inner.length;
  } else if (formatType === 'italic') {
    const inner = selected || 'italic text';
    replacement = `*${inner}*`;
    cursorStart = start + 1;
    cursorEnd = cursorStart + inner.length;
  } else if (formatType === 'strike') {
    const inner = selected || 'strikethrough';
    replacement = `~~${inner}~~`;
    cursorStart = start + 2;
    cursorEnd = cursorStart + inner.length;
  } else if (formatType === 'code') {
    const inner = selected || 'code';
    replacement = selected.includes('\n') ? `\`\`\`\n${inner}\n\`\`\`` : `\`${inner}\``;
    const offset = selected.includes('\n') ? 4 : 1;
    cursorStart = start + offset;
    cursorEnd = cursorStart + inner.length;
  } else if (formatType === 'h2') {
    const inner = selected || 'Heading';
    const prefix = start > 0 && val[start - 1] !== '\n' ? '\n## ' : '## ';
    replacement = `${prefix}${inner}`;
    cursorStart = start + prefix.length;
    cursorEnd = cursorStart + inner.length;
  } else if (formatType === 'ul') {
    const lines = (selected || 'List item').split('\n').map((l) => `- ${l}`).join('\n');
    const prefix = start > 0 && val[start - 1] !== '\n' ? '\n' : '';
    replacement = `${prefix}${lines}`;
    cursorStart = start + replacement.length;
    cursorEnd = cursorStart;
  } else if (formatType === 'ol') {
    const lines = (selected || 'First item').split('\n').map((l, i) => `${i + 1}. ${l}`).join('\n');
    const prefix = start > 0 && val[start - 1] !== '\n' ? '\n' : '';
    replacement = `${prefix}${lines}`;
    cursorStart = start + replacement.length;
    cursorEnd = cursorStart;
  } else if (formatType === 'checklist') {
    const lines = (selected || 'Checklist item').split('\n').map((l) => `- [ ] ${l}`).join('\n');
    const prefix = start > 0 && val[start - 1] !== '\n' ? '\n' : '';
    replacement = `${prefix}${lines}`;
    cursorStart = start + replacement.length;
    cursorEnd = cursorStart;
  }

  textarea.value = val.slice(0, start) + replacement + val.slice(end);
  textarea.focus();
  textarea.setSelectionRange(cursorStart, cursorEnd);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}
