import {
  clearCustomDictionary,
  getCustomDictionary,
  removeWordFromDictionary,
} from '../../../shared/proofingService.js';

export function initDictionaryModal({ onDictionaryChange } = {}) {
  const openBtn = document.getElementById('wf-btn-manage-dictionary');
  const closeBtn = document.getElementById('wf-btn-close-dict');
  const doneBtn = document.getElementById('wf-btn-done-dict');
  const clearBtn = document.getElementById('wf-btn-clear-dict');
  const modalEl = document.getElementById('wf-dict-modal');
  const backdropEl = document.getElementById('wf-dict-modal-backdrop');
  const listEl = document.getElementById('wf-dict-words-list');
  const emptyEl = document.getElementById('wf-dict-modal-empty');
  const statusEl = document.getElementById('wf-dict-modal-status');

  if (!modalEl || !listEl) return;

  function setStatus(text) {
    if (!statusEl) return;
    statusEl.textContent = text;
    if (text) {
      window.setTimeout(() => {
        if (statusEl.textContent === text) statusEl.textContent = '';
      }, 2200);
    }
  }

  function renderWords(words) {
    const items = Array.isArray(words) ? words : [];
    listEl.innerHTML = '';
    if (emptyEl) {
      emptyEl.classList.toggle('is-hidden', items.length > 0);
    }
    if (clearBtn) {
      clearBtn.disabled = items.length === 0;
    }

    for (const word of items) {
      const chip = document.createElement('span');
      chip.className = 'dict-word-chip';

      const label = document.createElement('span');
      label.className = 'dict-word-text';
      label.textContent = word;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'dict-word-remove';
      removeBtn.title = `Remove "${word}"`;
      removeBtn.setAttribute('aria-label', `Remove ${word}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', async () => {
        try {
          const next = await removeWordFromDictionary(word);
          renderWords(next);
          onDictionaryChange?.();
        } catch {
          setStatus('Unable to remove word');
        }
      });

      chip.append(label, removeBtn);
      listEl.appendChild(chip);
    }
  }

  async function loadWords() {
    try {
      const words = await getCustomDictionary();
      renderWords(words);
    } catch {
      renderWords([]);
      setStatus('Dictionary unavailable');
    }
  }

  function setOpen(isOpen) {
    if (isOpen) {
      loadWords();
    }
    modalEl.classList.toggle('is-open', isOpen);
    backdropEl?.classList.toggle('is-open', isOpen);
    modalEl.setAttribute('aria-hidden', String(!isOpen));
    backdropEl?.setAttribute('aria-hidden', String(!isOpen));
  }

  openBtn?.addEventListener('click', () => setOpen(true));
  closeBtn?.addEventListener('click', () => setOpen(false));
  doneBtn?.addEventListener('click', () => setOpen(false));
  backdropEl?.addEventListener('click', () => setOpen(false));

  clearBtn?.addEventListener('click', async () => {
    try {
      await clearCustomDictionary();
      renderWords([]);
      setStatus('Dictionary cleared');
      onDictionaryChange?.();
    } catch {
      setStatus('Unable to clear dictionary');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modalEl.classList.contains('is-open')) {
      setOpen(false);
    }
  });
}
