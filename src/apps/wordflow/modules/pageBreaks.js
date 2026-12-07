/**
 * Renders discrete page sheets with physical gaps behind the rich-text canvas
 * and pushes blocks across page boundaries so top/bottom margins are respected.
 */

export function createPageBreaks({ containerEl, wordEl, layerEl }) {
  let lastCount = 0;
  let lastHfKey = '';
  let isSyncing = false;
  let headerFooter = {
    headerHtml: '',
    footerHtml: '',
    headerVAlign: 'bottom',
    showPageNumbers: true,
    isEditing: false,
  };

  function getCssPx(el, prop, fallback) {
    const raw = getComputedStyle(el).getPropertyValue(prop);
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  function getZoomScale() {
    if (!containerEl) return 1;
    const zoom = parseFloat(getComputedStyle(containerEl).zoom);
    return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  }

  function clearSpacers() {
    if (!wordEl) return;
    const splits = Array.from(wordEl.querySelectorAll('[data-pb-split="true"]'));
    for (let i = splits.length - 1; i >= 0; i -= 1) {
      const splitEl = splits[i];
      const prevEl = splitEl.previousElementSibling;
      if (prevEl) {
        while (splitEl.firstChild) {
          prevEl.appendChild(splitEl.firstChild);
        }
        prevEl.normalize();
      }
      splitEl.remove();
    }
    wordEl.querySelectorAll('[data-pb-spaced]').forEach((el) => {
      el.style.marginTop = el.dataset.pbOrigMargin || '';
      delete el.dataset.pbOrigMargin;
      delete el.dataset.pbSpaced;
    });
  }

  function getSplittablePoints(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const points = [];
    let node = walker.nextNode();
    while (node) {
      const text = node.textContent || '';
      for (let i = 0; i < text.length; i += 1) {
        if (/\s/.test(text[i])) {
          points.push({ node, offset: i + 1 });
        }
      }
      node = walker.nextNode();
    }
    return points;
  }

  function splitOversizedBlock(el, pageContentEnd, wordRect, zoom) {
    const tag = el.tagName?.toUpperCase();
    if (!['P', 'BLOCKQUOTE', 'DIV'].includes(tag)) return null;
    if (el.classList.contains('doc-page-break') || el.classList.contains('svg-diagram-block')) {
      return null;
    }

    const points = getSplittablePoints(el);
    if (points.length === 0) return null;

    let low = 0;
    let high = points.length - 1;
    let best = -1;
    const probe = document.createRange();

    while (low <= high) {
      const mid = (low + high) >> 1;
      const pt = points[mid];
      probe.setStart(el, 0);
      probe.setEnd(pt.node, pt.offset);
      const rect = probe.getBoundingClientRect();
      const bottom = (rect.bottom - wordRect.top) / zoom;
      if (bottom <= pageContentEnd) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    if (best < 0 || best >= points.length - 1) return null;

    const splitPt = points[best];
    const extractRange = document.createRange();
    extractRange.setStart(splitPt.node, splitPt.offset);
    extractRange.setEnd(el, el.childNodes.length);
    const frag = extractRange.extractContents();

    if (!frag.textContent?.trim() && !frag.querySelector('*')) {
      el.appendChild(frag);
      return null;
    }

    const nextEl = el.cloneNode(false);
    nextEl.removeAttribute('id');
    delete nextEl.dataset.pbSpaced;
    delete nextEl.dataset.pbOrigMargin;
    nextEl.style.marginTop = '';
    nextEl.dataset.pbSplit = 'true';
    nextEl.appendChild(frag);
    el.after(nextEl);
    return nextEl;
  }

  function pushToNextPage(el, pageIndex, stride, marginPx, elTop) {
    const nextContentStart = (pageIndex + 1) * stride + marginPx;
    const delta = nextContentStart - elTop;
    if (delta > 0.5) {
      const currentMargin = parseFloat(getComputedStyle(el).marginTop) || 0;
      el.dataset.pbOrigMargin = el.style.marginTop || '';
      el.dataset.pbSpaced = 'true';
      el.style.marginTop = `${currentMargin + delta}px`;
      return true;
    }
    return false;
  }

  function applyPagination(pageHeight, pageGap, marginPx, zoom) {
    if (!wordEl) return 1;
    const stride = pageHeight + pageGap;
    const maxBlockHeight = pageHeight - marginPx * 2;
    const blocks = Array.from(
      wordEl.querySelectorAll(
        'p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, tr, .doc-page-break'
      )
    );
    let minPagesFromBreaks = 1;
    let splitGuard = 0;

    for (let idx = 0; idx < blocks.length; idx += 1) {
      const el = blocks[idx];
      const isPageBreak = el.classList.contains('doc-page-break');
      if (!isPageBreak && el.tagName !== 'LI' && el.parentElement?.closest('li, blockquote, pre, tr')) {
        continue;
      }
      const wordRect = wordEl.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const elHeight = rect.height / zoom;
      if (!isPageBreak && elHeight <= 0) continue;

      const elTop = (rect.top - wordRect.top) / zoom;
      const elBottom = elTop + elHeight;
      const pageIndex = Math.max(0, Math.floor(elTop / stride));

      if (isPageBreak) {
        minPagesFromBreaks = Math.max(minPagesFromBreaks, pageIndex + 2);
        const nextEl = el.nextElementSibling || blocks[idx + 1];
        if (nextEl) {
          const nextRect = nextEl.getBoundingClientRect();
          const nextTop = (nextRect.top - wordRect.top) / zoom;
          pushToNextPage(nextEl, pageIndex, stride, marginPx, nextTop);
        }
        continue;
      }

      const pageContentEnd = pageIndex * stride + pageHeight - marginPx;

      if (elBottom > pageContentEnd) {
        if (elHeight <= maxBlockHeight) {
          pushToNextPage(el, pageIndex, stride, marginPx, elTop);
        } else if (splitGuard < 100) {
          splitGuard += 1;
          if (elTop > pageContentEnd - 24 && pushToNextPage(el, pageIndex, stride, marginPx, elTop)) {
            idx -= 1;
            continue;
          }
          const nextEl = splitOversizedBlock(el, pageContentEnd, wordRect, zoom);
          if (nextEl) {
            const nextRect = nextEl.getBoundingClientRect();
            const nextTop = (nextRect.top - wordRect.top) / zoom;
            pushToNextPage(nextEl, pageIndex, stride, marginPx, nextTop);
            blocks.splice(idx + 1, 0, nextEl);
          }
        }
      }
    }

    return minPagesFromBreaks;
  }

  function renderSheets(count) {
    const hfKey = `${headerFooter.headerHtml}|${headerFooter.footerHtml}|${headerFooter.headerVAlign}|${headerFooter.showPageNumbers}|${headerFooter.isEditing}`;
    if (!layerEl || (count === lastCount && hfKey === lastHfKey)) return;
    lastCount = count;
    lastHfKey = hfKey;
    layerEl.innerHTML = '';

    for (let i = 1; i <= count; i += 1) {
      const sheet = document.createElement('div');
      sheet.className = 'page-sheet';
      sheet.setAttribute('aria-hidden', 'true');

      if (headerFooter.isEditing || headerFooter.headerHtml) {
        const headerWrap = document.createElement('div');
        headerWrap.className = 'page-sheet-header-wrap';
        headerWrap.dataset.valign = headerFooter.headerVAlign || 'bottom';

        const headerEl = document.createElement('div');
        headerEl.className = 'page-sheet-header';
        headerEl.contentEditable = headerFooter.isEditing ? 'true' : 'false';
        headerEl.dataset.placeholder = 'Type header…';
        headerEl.innerHTML = headerFooter.headerHtml || '';
        headerWrap.appendChild(headerEl);

        const tag = document.createElement('span');
        tag.className = 'page-sheet-hf-tag';
        tag.textContent = 'Header';
        headerWrap.appendChild(tag);

        sheet.appendChild(headerWrap);
      }

      if (headerFooter.isEditing || headerFooter.footerHtml || headerFooter.showPageNumbers) {
        const footerWrap = document.createElement('div');
        footerWrap.className = 'page-sheet-footer-wrap';

        const tag = document.createElement('span');
        tag.className = 'page-sheet-hf-tag';
        tag.textContent = 'Footer';
        footerWrap.appendChild(tag);

        const footerEl = document.createElement('div');
        footerEl.className = 'page-sheet-footer';

        const footerTextEl = document.createElement('div');
        footerTextEl.className = 'page-sheet-footer-text';
        footerTextEl.contentEditable = headerFooter.isEditing ? 'true' : 'false';
        footerTextEl.dataset.placeholder = 'Type footer…';
        footerTextEl.innerHTML = headerFooter.footerHtml || '';
        footerEl.appendChild(footerTextEl);

        if (headerFooter.showPageNumbers) {
          const badge = document.createElement('span');
          badge.className = 'page-sheet-number';
          badge.textContent = `Page ${i} of ${count}`;
          footerEl.appendChild(badge);
        }

        footerWrap.appendChild(footerEl);
        sheet.appendChild(footerWrap);
      }

      layerEl.appendChild(sheet);
    }
  }

  function sync() {
    if (!wordEl || !containerEl || isSyncing) return;
    isSyncing = true;
    try {
      const pageHeight = getCssPx(document.documentElement, '--page-height', 1123);
      const pageGap = getCssPx(document.documentElement, '--page-gap', 24);
      const marginPx = parseFloat(getComputedStyle(wordEl).paddingTop) || 96;
      const zoom = getZoomScale();

      clearSpacers();
      const minPagesFromBreaks = applyPagination(pageHeight, pageGap, marginPx, zoom);

      const prevMinHeight = wordEl.style.minHeight;
      wordEl.style.minHeight = '0px';
      const contentHeight = wordEl.scrollHeight;
      wordEl.style.minHeight = prevMinHeight;

      const count = Math.max(
        minPagesFromBreaks,
        Math.ceil((contentHeight + pageGap) / (pageHeight + pageGap))
      );
      containerEl.style.setProperty('--page-count', String(count));
      renderSheets(count);
    } finally {
      isSyncing = false;
    }
  }

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' && wordEl
      ? new ResizeObserver(() => sync())
      : null;

  if (resizeObserver && wordEl) {
    resizeObserver.observe(wordEl);
  }

  return {
    sync,
    setHeaderFooter: (next = {}, opts = {}) => {
      headerFooter = {
        headerHtml: next.headerHtml || '',
        footerHtml: next.footerHtml || '',
        headerVAlign: next.headerVAlign || 'bottom',
        showPageNumbers: next.showPageNumbers !== false,
        isEditing: typeof opts.isEditing === 'boolean' ? opts.isEditing : headerFooter.isEditing,
      };
      if (!opts.skipRender) {
        renderSheets(lastCount || 1);
      }
    },
    destroy: () => resizeObserver?.disconnect(),
  };
}
