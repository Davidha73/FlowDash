function insertHtmlAtCursor(editorEl, html) {
  editorEl.focus();
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) {
    editorEl.insertAdjacentHTML('beforeend', html);
    return;
  }
  const range = sel.getRangeAt(0);
  if (!editorEl.contains(range.commonAncestorContainer)) {
    editorEl.insertAdjacentHTML('beforeend', html);
    return;
  }
  range.deleteContents();
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const lastNode = tpl.content.lastChild;
  range.insertNode(tpl.content);
  if (lastNode) {
    range.setStartAfter(lastNode);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

export function syncRichCheckboxes(editorEl) {
  editorEl.querySelectorAll('.nf-check-input').forEach((cb) => {
    const item = cb.closest('[data-type="checklist"], [data-type="todo"]');
    const isChecked = item?.getAttribute('data-checked') === 'true' || cb.checked;
    cb.checked = isChecked;
    if (isChecked) {
      cb.setAttribute('checked', '');
    } else {
      cb.removeAttribute('checked');
    }
  });
}

export function wireRichEditor({ richEditor, toolbar, imageInput, onContentChange }) {
  toolbar.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      const cmd = btn.dataset.cmd;
      const val = btn.dataset.val;
      if (cmd === 'formatBlock' && val) {
        document.execCommand('formatBlock', false, val);
      } else if (cmd === 'checklist') {
        insertHtmlAtCursor(
          richEditor,
          '<div class="nf-checklist-item" data-type="checklist" data-checked="false"><input type="checkbox" class="nf-check-input"><span class="nf-check-text">Checklist item</span></div>'
        );
      } else if (cmd === 'todo') {
        insertHtmlAtCursor(
          richEditor,
          '<div class="nf-todo-item" data-type="todo" data-checked="false" data-priority="medium"><input type="checkbox" class="nf-check-input"><span class="nf-check-text">To-Do item</span><span class="nf-todo-meta" contenteditable="false">To-Do</span></div>'
        );
      } else if (cmd === 'table') {
        insertHtmlAtCursor(
          richEditor,
          '<table class="nf-table"><thead><tr><th>Column 1</th><th>Column 2</th></tr></thead><tbody><tr><td><br></td><td><br></td></tr></tbody></table><p><br></p>'
        );
      } else if (cmd === 'image') {
        imageInput?.click();
        return;
      } else if (cmd) {
        document.execCommand(cmd, false);
      }
      onContentChange();
    });
  });

  imageInput?.addEventListener('change', () => {
    const file = imageInput.files?.[0];
    imageInput.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        insertHtmlAtCursor(
          richEditor,
          `<p><img class="nf-inline-image" src="${reader.result}" alt="Attached image"></p>`
        );
        onContentChange();
      }
    };
    reader.readAsDataURL(file);
  });

  richEditor.addEventListener('change', (e) => {
    if (e.target.classList.contains('nf-check-input')) {
      const item = e.target.closest('[data-type="checklist"], [data-type="todo"]');
      if (e.target.checked) {
        e.target.setAttribute('checked', '');
        if (item) item.setAttribute('data-checked', 'true');
      } else {
        e.target.removeAttribute('checked');
        if (item) item.setAttribute('data-checked', 'false');
      }
      onContentChange();
    }
  });

  richEditor.addEventListener('input', onContentChange);
}

export function renderEditorTags(container, tags, onRemoveTag) {
  container.replaceChildren();
  for (const tag of tags) {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.textContent = `#${tag}`;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'tag-remove-btn';
    const closeIcon = document.createElement('span');
    closeIcon.className = 'material-symbols-outlined';
    closeIcon.setAttribute('aria-hidden', 'true');
    closeIcon.textContent = 'close';
    removeBtn.appendChild(closeIcon);
    removeBtn.setAttribute('aria-label', `Remove ${tag}`);
    removeBtn.addEventListener('click', () => onRemoveTag(tag));

    pill.appendChild(removeBtn);
    container.appendChild(pill);
  }
}
