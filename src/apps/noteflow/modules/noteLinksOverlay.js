const SVG_NS = 'http://www.w3.org/2000/svg';

function collectInlineLinkedNoteIds(html) {
  if (!html || !html.includes('data-note-id=')) return [];
  const ids = [];
  const re = /data-note-id="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) ids.push(m[1]);
  }
  return ids;
}

/**
 * Renders subtle curved SVG link lines between hovered linked note cards
 * and blurs unlinked cards in the grid.
 */
export function initNoteLinksOverlay({
  gridEl,
  getNoteById,
  getBacklinksForNote,
  isEnabled = () => true,
}) {
  if (!gridEl) return { clear: () => {}, destroy: () => {} };

  const svgEl = document.createElementNS(SVG_NS, 'svg');
  svgEl.setAttribute('class', 'nf-links-overlay');
  svgEl.setAttribute('aria-hidden', 'true');

  let activeNoteId = null;

  function ensureSvgMounted() {
    if (!svgEl.isConnected) {
      gridEl.appendChild(svgEl);
    }
  }

  function clear() {
    activeNoteId = null;
    gridEl.classList.remove('has-link-focus');
    gridEl
      .querySelectorAll('.nf-card.is-link-focused')
      .forEach((card) => card.classList.remove('is-link-focused'));
    svgEl.innerHTML = '';
  }

  function getConnectedNoteIds(noteId) {
    const note = getNoteById(noteId);
    if (!note) return [];
    const connected = new Set();

    for (const link of note.links || []) {
      if (link?.kind === 'note' && link.noteId && link.noteId !== noteId) {
        connected.add(link.noteId);
      }
    }
    for (const inlineId of collectInlineLinkedNoteIds(note.html)) {
      if (inlineId !== noteId) connected.add(inlineId);
    }
    for (const backlink of getBacklinksForNote(noteId) || []) {
      if (backlink?.id && backlink.id !== noteId) {
        connected.add(backlink.id);
      }
    }

    return Array.from(connected);
  }

  function drawCurvedLink(x1, y1, x2, y2, index) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy) || 1;
    const curveOffset = Math.min(48, Math.max(18, dist * 0.14)) * (index % 2 === 0 ? 1 : -1);
    const nx = -dy / dist;
    const ny = dx / dist;
    const cx = (x1 + x2) / 2 + nx * curveOffset;
    const cy = (y1 + y2) / 2 + ny * curveOffset;

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'nf-link-curve');
    path.setAttribute('d', `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`);
    svgEl.appendChild(path);

    const endDot = document.createElementNS(SVG_NS, 'circle');
    endDot.setAttribute('class', 'nf-link-dot');
    endDot.setAttribute('cx', x2.toFixed(1));
    endDot.setAttribute('cy', y2.toFixed(1));
    endDot.setAttribute('r', '3.5');
    svgEl.appendChild(endDot);
  }

  function highlightLinksForCard(card) {
    if (!isEnabled()) {
      clear();
      return;
    }
    const noteId = card?.dataset?.noteId;
    if (!noteId || noteId === activeNoteId) return;

    const connectedIds = getConnectedNoteIds(noteId);
    if (connectedIds.length === 0) {
      clear();
      return;
    }

    const cardById = new Map();
    gridEl.querySelectorAll('.nf-card[data-note-id]').forEach((el) => {
      cardById.set(el.dataset.noteId, el);
    });

    const targetCards = connectedIds
      .map((id) => cardById.get(id))
      .filter(Boolean);

    if (targetCards.length === 0) {
      clear();
      return;
    }

    clear();
    activeNoteId = noteId;
    ensureSvgMounted();

    const width = Math.max(1, gridEl.clientWidth);
    const height = Math.max(1, gridEl.clientHeight);
    svgEl.setAttribute('viewBox', `0 0 ${width} ${height}`);

    const gridRect = gridEl.getBoundingClientRect();
    const srcRect = card.getBoundingClientRect();
    const x1 = srcRect.left - gridRect.left + srcRect.width / 2;
    const y1 = srcRect.top - gridRect.top + srcRect.height / 2;

    gridEl.classList.add('has-link-focus');
    card.classList.add('is-link-focused');

    const startDot = document.createElementNS(SVG_NS, 'circle');
    startDot.setAttribute('class', 'nf-link-dot');
    startDot.setAttribute('cx', x1.toFixed(1));
    startDot.setAttribute('cy', y1.toFixed(1));
    startDot.setAttribute('r', '4');
    svgEl.appendChild(startDot);

    targetCards.forEach((targetCard, idx) => {
      targetCard.classList.add('is-link-focused');
      const dstRect = targetCard.getBoundingClientRect();
      const x2 = dstRect.left - gridRect.left + dstRect.width / 2;
      const y2 = dstRect.top - gridRect.top + dstRect.height / 2;
      drawCurvedLink(x1, y1, x2, y2, idx);
    });
  }

  const onMouseOver = (e) => {
    const card = e.target.closest('.nf-card[data-note-id]');
    if (!card || !gridEl.contains(card)) return;
    highlightLinksForCard(card);
  };

  const onMouseLeave = () => {
    clear();
  };

  gridEl.addEventListener('mouseover', onMouseOver);
  gridEl.addEventListener('mouseleave', onMouseLeave);
  window.addEventListener('resize', clear);

  return {
    clear,
    destroy: () => {
      clear();
      gridEl.removeEventListener('mouseover', onMouseOver);
      gridEl.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('resize', clear);
      svgEl.remove();
    },
  };
}
