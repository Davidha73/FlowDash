/**
 * Shared search bar binder with debounced query updates and Escape-to-clear.
 */
export function bindSearchBar(inputEl, { onQueryChange, debounceMs = 120 } = {}) {
  if (!inputEl) return { clear: () => {}, destroy: () => {} };
  let timer = 0;

  const emit = (value) => {
    onQueryChange?.(String(value || '').trim().toLowerCase());
  };

  const onInput = () => {
    if (timer) window.clearTimeout(timer);
    if (debounceMs <= 0) {
      emit(inputEl.value);
      return;
    }
    timer = window.setTimeout(() => {
      timer = 0;
      emit(inputEl.value);
    }, debounceMs);
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && inputEl.value) {
      event.preventDefault();
      inputEl.value = '';
      emit('');
    }
  };

  inputEl.addEventListener('input', onInput);
  inputEl.addEventListener('keydown', onKeyDown);

  return {
    clear() {
      if (timer) window.clearTimeout(timer);
      inputEl.value = '';
      emit('');
    },
    destroy() {
      if (timer) window.clearTimeout(timer);
      inputEl.removeEventListener('input', onInput);
      inputEl.removeEventListener('keydown', onKeyDown);
    },
  };
}
