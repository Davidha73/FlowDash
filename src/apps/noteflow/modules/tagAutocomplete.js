/**
 * Autocomplete popover for NoteFlow #tag input.
 * Matches existing tags by prefix, substring, and bounded edit distance
 * to help prevent near-duplicate tags from slight misspellings.
 */

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const prev = Array.from({ length: n + 1 }, (_, j) => j);
  const curr = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function rankTagMatch(query, tag) {
  if (!query) return 0;
  if (tag === query) return 0;
  if (tag.startsWith(query)) return 1;
  if (tag.includes(query)) return 2;
  if (query.length >= 3) {
    const maxDist = query.length >= 6 ? 2 : 1;
    const dist = editDistance(query, tag);
    if (dist <= maxDist) return 2 + dist;
  }
  return -1;
}

export function initTagAutocomplete({
  inputEl,
  anchorEl,
  getAllTags,
  getExcludedTags,
  onSelectTag,
}) {
  const popover = document.createElement('div');
  popover.className = 'nf-tag-autocomplete hidden';
  popover.setAttribute('role', 'listbox');
  anchorEl.appendChild(popover);

  let matches = [];
  let activeIndex = -1;

  function close() {
    popover.classList.add('hidden');
    popover.innerHTML = '';
    matches = [];
    activeIndex = -1;
  }

  function updateActiveClass() {
    const options = popover.querySelectorAll('.nf-tag-ac-option');
    options.forEach((btn, idx) => {
      btn.classList.toggle('is-active', idx === activeIndex);
    });
  }

  function render() {
    const raw = inputEl.value.trim().replace(/^#+/, '').toLowerCase();
    const excluded = new Set(
      (getExcludedTags() || []).map((t) => t.trim().toLowerCase())
    );

    const candidates = (getAllTags() || []).filter(
      (item) => !excluded.has(item.tag)
    );

    const scored = [];
    for (const item of candidates) {
      const rank = rankTagMatch(raw, item.tag);
      if (rank >= 0) scored.push({ ...item, rank });
    }

    scored.sort((a, b) => a.rank - b.rank || b.count - a.count || a.tag.localeCompare(b.tag));
    matches = scored.slice(0, 7);

    if (matches.length === 0) {
      close();
      return;
    }

    if (activeIndex >= matches.length) activeIndex = matches.length - 1;
    if (raw && activeIndex < 0) activeIndex = 0;

    popover.innerHTML = '';
    matches.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nf-tag-ac-option${idx === activeIndex ? ' is-active' : ''}`;
      btn.setAttribute('role', 'option');

      const name = document.createElement('span');
      name.className = 'nf-tag-ac-name';
      name.textContent = `#${item.tag}`;

      const count = document.createElement('span');
      count.className = 'nf-tag-ac-count';
      count.textContent = String(item.count);

      btn.appendChild(name);
      btn.appendChild(count);

      btn.addEventListener('mousedown', async (e) => {
        e.preventDefault();
        close();
        await onSelectTag(item.tag);
      });

      popover.appendChild(btn);
    });

    popover.classList.remove('hidden');
  }

  inputEl.addEventListener('input', render);
  inputEl.addEventListener('focus', render);
  inputEl.addEventListener('blur', () => close());

  function handleKeydown(e) {
    if (popover.classList.contains('hidden') || matches.length === 0) {
      return false;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % matches.length;
      updateActiveClass();
      return true;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = activeIndex <= 0 ? matches.length - 1 : activeIndex - 1;
      updateActiveClass();
      return true;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return true;
    }

    if (e.key === 'Tab' || (e.key === 'Enter' && activeIndex >= 0)) {
      const chosen = matches[activeIndex >= 0 ? activeIndex : 0];
      if (!chosen) return false;
      e.preventDefault();
      close();
      onSelectTag(chosen.tag);
      return true;
    }

    return false;
  }

  return { close, handleKeydown };
}
