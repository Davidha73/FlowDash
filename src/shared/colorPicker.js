/**
 * Reusable Word-style colour picker module:
 * optional None/Auto button, 10 standard colours, expandable 5-shade grid on More…, and Custom… input.
 */

export const STANDARD_COLORS = [
  ['White', '#FFFFFF'],
  ['Black', '#000000'],
  ['Dark Red', '#C00000'],
  ['Red', '#FF0000'],
  ['Orange', '#FFC000'],
  ['Yellow', '#FFFF00'],
  ['Light Green', '#92D050'],
  ['Green', '#00B050'],
  ['Light Blue', '#00B0F0'],
  ['Blue', '#0070C0'],
  ['Dark Blue', '#002060'],
  ['Purple', '#7030A0'],
];

const SHADE_BASE_COLORS = [
  ['Grey', '#808080'],
  ['Dark Red', '#C00000'],
  ['Red', '#FF0000'],
  ['Orange', '#FFC000'],
  ['Yellow', '#FFFF00'],
  ['Light Green', '#92D050'],
  ['Green', '#00B050'],
  ['Light Blue', '#00B0F0'],
  ['Blue', '#0070C0'],
  ['Dark Blue', '#002060'],
  ['Purple', '#7030A0'],
];

const SHADE_FACTORS = [0.8, 0.6, 0.4, -0.25, -0.5];

export function computeColorShade(hex, factor) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const adjust = (c) =>
    factor >= 0 ? Math.round(c + (255 - c) * factor) : Math.round(c * (1 + factor));
  const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(adjust(r))}${toHex(adjust(g))}${toHex(adjust(b))}`;
}

export function renderColorPickerContent(
  container,
  {
    swatches = STANDARD_COLORS,
    noneLabel = 'No Fill',
    sectionLabel = 'Standard Colours',
    shadesLabel = 'Shades',
    showShadesMore = true,
    showCustom = true,
    defaultCustomColor = '#ffffff',
    onPick,
    onPreview,
    onPreviewEnd,
    onClose,
  } = {}
) {
  if (!container) return;
  container.innerHTML = '';

  const attachPreview = (el, hex) => {
    if (!onPreview) return;
    el.addEventListener('mouseenter', () => onPreview(hex));
    el.addEventListener('focus', () => onPreview(hex));
  };

  if (onPreviewEnd) {
    container.addEventListener('mouseleave', () => onPreviewEnd());
  }

  if (noneLabel) {
    const noneBtn = document.createElement('button');
    noneBtn.type = 'button';
    noneBtn.className = 'color-auto-row';
    noneBtn.textContent = noneLabel;
    attachPreview(noneBtn, '');
    noneBtn.addEventListener('mousedown', (e) => e.preventDefault());
    noneBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onPick?.('');
      onClose?.();
    });
    container.appendChild(noneBtn);
  }

  if (sectionLabel) {
    const sectionLbl = document.createElement('div');
    sectionLbl.className = 'color-section-label';
    sectionLbl.textContent = sectionLabel;
    container.appendChild(sectionLbl);
  }

  const createSwatchBtn = (name, hex, className = 'color-swatch', titleText = name) => {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = className;
    sw.title = titleText;
    sw.setAttribute('aria-label', name);
    sw.style.backgroundColor = hex;
    attachPreview(sw, hex);
    sw.addEventListener('mousedown', (e) => e.preventDefault());
    sw.addEventListener('click', (e) => {
      e.stopPropagation();
      onPick?.(hex);
      onClose?.();
    });
    return sw;
  };

  const grid = document.createElement('div');
  grid.className = 'color-swatches-grid';
  swatches.forEach(([name, hex]) => {
    grid.appendChild(createSwatchBtn(name, hex));
  });
  container.appendChild(grid);

  const buildCustomRow = () => {
    const customRow = document.createElement('label');
    customRow.className = 'color-custom-row';
    customRow.title = 'Custom Colour';
    const customText = document.createElement('span');
    customText.textContent = 'Custom…';
    const customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.className = 'color-input-hidden';
    customInput.value = defaultCustomColor;
    customInput.setAttribute('aria-label', 'Custom Colour');
    customInput.addEventListener('click', (e) => e.stopPropagation());
    customInput.addEventListener('input', () => {
      onPick?.(customInput.value);
    });
    customInput.addEventListener('change', () => {
      onPick?.(customInput.value);
      onClose?.();
    });
    customRow.append(customText, customInput);
    return customRow;
  };

  if (!showShadesMore) {
    if (showCustom) container.appendChild(buildCustomRow());
    return;
  }

  const shadesPanel = document.createElement('div');
  shadesPanel.className = 'color-shades-panel is-collapsed';

  if (shadesLabel) {
    const shadesLbl = document.createElement('div');
    shadesLbl.className = 'color-section-label';
    shadesLbl.textContent = shadesLabel;
    shadesPanel.appendChild(shadesLbl);
  }

  const shadesGrid = document.createElement('div');
  shadesGrid.className = 'color-shades-grid';
  const shadeSources = swatches === STANDARD_COLORS ? SHADE_BASE_COLORS : swatches;
  SHADE_FACTORS.forEach((factor) => {
    shadeSources.forEach(([name, hex]) => {
      const shadeHex = computeColorShade(hex, factor);
      shadesGrid.appendChild(
        createSwatchBtn(`${name} shade`, shadeHex, 'color-shade-swatch', `${name} (${shadeHex})`)
      );
    });
  });
  shadesPanel.appendChild(shadesGrid);

  if (showCustom) {
    shadesPanel.appendChild(buildCustomRow());
  }

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'color-more-btn';
  moreBtn.textContent = 'More…';
  moreBtn.addEventListener('mousedown', (e) => e.preventDefault());
  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    shadesPanel.classList.remove('is-collapsed');
    moreBtn.classList.add('is-hidden');
  });

  container.appendChild(moreBtn);
  container.appendChild(shadesPanel);
}
