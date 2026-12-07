import { closeSharedTextContextMenu, openSharedTextContextMenu } from '../../../shared/contextMenu.js';
import { checkGrammar } from '../../../shared/proofingService.js';

export function closeBoardSpellingMenu() {
  closeSharedTextContextMenu();
}

function resolveDomPoint(segments, globalOffset, isEnd = false) {
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (isEnd ? globalOffset <= seg.end : globalOffset < seg.end) {
      return { node: seg.node, offset: Math.max(0, globalOffset - seg.start) };
    }
  }
  const last = segments[segments.length - 1];
  return last ? { node: last.node, offset: last.node.textContent.length } : null;
}

function isBoundaryMatch(fullText, idx, target) {
  if (WORD_CHAR_RE.test(target[0]) && idx > 0 && WORD_CHAR_RE.test(fullText[idx - 1])) {
    return false;
  }
  const endIdx = idx + target.length;
  if (
    WORD_CHAR_RE.test(target[target.length - 1]) &&
    endIdx < fullText.length &&
    WORD_CHAR_RE.test(fullText[endIdx])
  ) {
    return false;
  }
  return true;
}

function findBestMatchIndex(fullText, target, approxStart) {
  let bestIdx = -1;
  let bestDist = Infinity;
  let pos = 0;
  while (pos <= fullText.length - target.length) {
    const idx = fullText.indexOf(target, pos);
    if (idx < 0) break;
    if (isBoundaryMatch(fullText, idx, target)) {
      const dist = Math.abs(idx - approxStart);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    }
    pos = idx + 1;
  }
  return bestIdx;
}

const activeEntriesByEl = new WeakMap();

export function attachLiveSpellcheck(editableEl) {
  if (!editableEl) return () => {};
  editableEl.setAttribute('spellcheck', 'false');

  const host = editableEl.parentElement;
  let layer = null;
  let timer = null;
  let destroyed = false;

  const clearLayer = () => {
    activeEntriesByEl.delete(editableEl);
    if (layer) layer.innerHTML = '';
  };

  const renderIssues = (issues) => {
    if (destroyed || !host || !Array.isArray(issues) || issues.length === 0) {
      clearLayer();
      return;
    }

    const segments = [];
    let fullText = '';
    const walker = document.createTreeWalker(editableEl, NodeFilter.SHOW_TEXT, null);
    let node = walker.nextNode();
    while (node) {
      const len = node.textContent ? node.textContent.length : 0;
      if (len > 0) {
        const start = fullText.length;
        fullText += node.textContent;
        segments.push({ node, start, end: fullText.length });
      }
      node = walker.nextNode();
    }
    if (segments.length === 0) {
      clearLayer();
      return;
    }

    if (!layer || layer.parentElement !== host) {
      layer?.remove();
      layer = document.createElement('div');
      layer.className = 'bf-spell-underline-layer';
      layer.setAttribute('aria-hidden', 'true');
      host.appendChild(layer);
    }
    layer.innerHTML = '';

    const hostRect = host.getBoundingClientRect();
    const scaleX = host.offsetWidth > 0 ? hostRect.width / host.offsetWidth : 1;
    const scaleY = host.offsetHeight > 0 ? hostRect.height / host.offsetHeight : 1;
    const entries = [];
    const frag = document.createDocumentFragment();

    for (const issue of issues) {
      if (!issue?.problem_text) continue;
      const idx = findBestMatchIndex(fullText, issue.problem_text, issue.start || 0);
      if (idx < 0) continue;
      const startPt = resolveDomPoint(segments, idx, false);
      const endPt = resolveDomPoint(segments, idx + issue.problem_text.length, true);
      if (!startPt || !endPt) continue;

      const range = document.createRange();
      range.setStart(startPt.node, startPt.offset);
      range.setEnd(endPt.node, endPt.offset);
      entries.push({ issue, range });

      const rects = range.getClientRects();
      const markClass =
        issue.kind === 'Spelling' ? 'bf-spelling-underline-mark' : 'bf-grammar-underline-mark';
      for (let i = 0; i < rects.length; i += 1) {
        const r = rects[i];
        if (r.width < 1 || r.height < 1) continue;
        const mark = document.createElement('span');
        mark.className = markClass;
        mark.style.left = `${(r.left - hostRect.left) / scaleX}px`;
        mark.style.top = `${(r.bottom - hostRect.top) / scaleY - 1}px`;
        mark.style.width = `${r.width / scaleX}px`;
        frag.appendChild(mark);
      }
    }

    activeEntriesByEl.set(editableEl, entries);
    layer.appendChild(frag);
  };

  const runCheck = async () => {
    if (destroyed) return;
    const text = editableEl.innerText || '';
    if (!text.trim()) {
      clearLayer();
      return;
    }
    try {
      const issues = await checkGrammar(text);
      renderIssues(issues);
    } catch {
      clearLayer();
    }
  };

  const scheduleCheck = (immediate = false) => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (immediate) runCheck();
    else timer = setTimeout(runCheck, 350);
  };

  const onInput = () => scheduleCheck(false);
  editableEl.addEventListener('input', onInput);
  editableEl._bfRefreshSpellcheck = () => scheduleCheck(true);
  scheduleCheck(true);

  return () => {
    destroyed = true;
    if (timer) clearTimeout(timer);
    editableEl.removeEventListener('input', onInput);
    delete editableEl._bfRefreshSpellcheck;
    clearLayer();
    layer?.remove();
    closeBoardSpellingMenu();
  };
}

function getWordAtPoint(editableEl, clientX, clientY) {
  if (!document.caretRangeFromPoint) return null;
  const caretRange = document.caretRangeFromPoint(clientX, clientY);
  if (!caretRange || !editableEl.contains(caretRange.startContainer)) return null;
  const node = caretRange.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return null;

  const text = node.textContent || '';
  let start = caretRange.startOffset;
  let end = start;
  const isWordChar = (ch) => /[A-Za-z0-9'’-]/.test(ch);

  if (start > 0 && !isWordChar(text[start] || '') && isWordChar(text[start - 1] || '')) {
    start -= 1;
    end = start;
  }
  if (!isWordChar(text[start] || '')) return null;

  while (start > 0 && isWordChar(text[start - 1])) start -= 1;
  while (end < text.length && isWordChar(text[end])) end += 1;

  const word = text.slice(start, end).replace(/^['’-]+|['’-]+$/g, '');
  if (!word || word.length < 2) return null;

  const wordRange = document.createRange();
  wordRange.setStart(node, start);
  wordRange.setEnd(node, end);
  return { word, range: wordRange };
}

function getIssueAtPoint(editableEl, clientX, clientY) {
  const entries = activeEntriesByEl.get(editableEl) || [];
  for (const entry of entries) {
    const rects = entry.range?.getClientRects?.();
    if (!rects) continue;
    for (let i = 0; i < rects.length; i += 1) {
      const r = rects[i];
      if (
        clientX >= r.left - 3 &&
        clientX <= r.right + 3 &&
        clientY >= r.top - 3 &&
        clientY <= r.bottom + 6
      ) {
        return entry;
      }
    }
  }
  return null;
}

function restoreRange(editableEl, range) {
  editableEl.focus({ preventScroll: true });
  if (!range || !editableEl.contains(range.commonAncestorContainer)) return;
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  sel.addRange(range);
}

export function openBoardSpellingMenu(
  clientX,
  clientY,
  editableEl,
  { onMutate, onApplyFontFamily, onApplyFontSize } = {}
) {
  if (!editableEl) return;
  openSharedTextContextMenu({
    clientX,
    clientY,
    editableEl,
    fontFamilyEl: document.getElementById('bf-shape-font-family'),
    fontSizeEl: document.getElementById('bf-shape-font-size'),
    activeIssue: getIssueAtPoint(editableEl, clientX, clientY),
    onMutate,
    onApplyFontFamily,
    onApplyFontSize,
    onRefreshProofing: () => editableEl._bfRefreshSpellcheck?.(),
  });
}
