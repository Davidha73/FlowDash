import { createIconPlaceholder, initIcons } from '../shared/icons.js';

/**
 * Lightweight December-only (month === 11) snowfall canvas overlay
 * with status-bar settling, random blizzards, and live settings control.
 */
export function initDecemberSnow({ snowEnabled = true, blizzardEnabled = true } = {}) {
  const noop = () => {};
  const isDecember = new Date().getMonth() === 11;
  const reducedMotion = Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  );
  if (!isDecember || reducedMotion) {
    return {
      setSnowEnabled: noop,
      setBlizzardEnabled: noop,
      triggerBlizzard: noop,
      destroy: noop,
    };
  }

  let activeCleanup = null;
  let isSnowOn = Boolean(snowEnabled);
  let isBlizzardOn = Boolean(blizzardEnabled);
  let activeTriggerBlizzard = noop;
  let activeApplyBlizzardEnabled = noop;

  function startSnow() {
    if (activeCleanup) return;

    document.documentElement.classList.add('is-december-snow');

    const canvas = document.createElement('canvas');
    canvas.className = 'flow-snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.remove();
      document.documentElement.classList.remove('is-december-snow');
      return;
    }

    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const BASE_FLAKES = 55;
    const BLIZZARD_FLAKES = 650;
    const SETTLE_DURATION = 0.6;
    const MIN_BLIZZARD_INTERVAL_MS = 15 * 60 * 1000;
    const MAX_BLIZZARD_INTERVAL_MS = 20 * 60 * 1000;
    const BLIZZARD_DURATION_MS = 15000;
    const BASE_DRIFT_PX = 6;
    const MAX_DRIFT_PX = 50;
    const flakes = [];
    let floorY = 0;
    let frameCount = 0;
    let blizzardIntensity = 0;
    let targetIntensity = 0;
    let driftLevel = 0;
    let blizzardWindDir = 1;
    let blizzardStartTimer = 0;
    let blizzardEndTimer = 0;
    let lastDriftPx = BASE_DRIFT_PX;

    function clearBlizzardTimers() {
      if (blizzardStartTimer) {
        window.clearTimeout(blizzardStartTimer);
        blizzardStartTimer = 0;
      }
      if (blizzardEndTimer) {
        window.clearTimeout(blizzardEndTimer);
        blizzardEndTimer = 0;
      }
    }

    function runBlizzardNow() {
      clearBlizzardTimers();
      blizzardWindDir = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6);
      targetIntensity = 1;
      blizzardEndTimer = window.setTimeout(() => {
        blizzardEndTimer = 0;
        targetIntensity = 0;
        if (isBlizzardOn) scheduleNextBlizzard();
      }, BLIZZARD_DURATION_MS);
    }

    function scheduleNextBlizzard() {
      clearBlizzardTimers();
      if (!isBlizzardOn) return;
      const delay =
        MIN_BLIZZARD_INTERVAL_MS +
        Math.random() * (MAX_BLIZZARD_INTERVAL_MS - MIN_BLIZZARD_INTERVAL_MS);
      blizzardStartTimer = window.setTimeout(() => {
        blizzardStartTimer = 0;
        if (isBlizzardOn) runBlizzardNow();
      }, delay);
    }

    function getFloorY() {
      const bars = document.querySelectorAll('.status-bar');
      for (let i = 0; i < bars.length; i += 1) {
        const rect = bars[i].getBoundingClientRect();
        if (rect.height > 0 && rect.top > 0) {
          return rect.top - 1;
        }
      }
      return height;
    }

    function spawnFlake(randomY = true) {
      const maxY = floorY > 0 ? floorY : window.innerHeight;
      return {
        x: Math.random() * Math.max(width, window.innerWidth),
        y: randomY ? Math.random() * maxY : -6,
        r: 1 + Math.random() * 1.8,
        vy: 14 + Math.random() * 22,
        vx: -6 + Math.random() * 12,
        phase: Math.random() * Math.PI * 2,
        sway: 6 + Math.random() * 10,
        alpha: 0.35 + Math.random() * 0.5,
        settle: 0,
      };
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      floorY = getFloorY();
    }

    resize();
    for (let i = 0; i < BASE_FLAKES; i += 1) {
      flakes.push(spawnFlake(true));
    }
    scheduleNextBlizzard();

    function tick(now) {
      rafId = 0;
      if (document.hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (blizzardIntensity < targetIntensity) {
        blizzardIntensity = Math.min(targetIntensity, blizzardIntensity + dt * 0.45);
      } else if (blizzardIntensity > targetIntensity) {
        blizzardIntensity = Math.max(targetIntensity, blizzardIntensity - dt * 0.35);
      }

      if (targetIntensity > 0) {
        driftLevel = Math.min(1, driftLevel + dt / (BLIZZARD_DURATION_MS / 1000));
      } else if (driftLevel > 0) {
        driftLevel = Math.max(0, driftLevel - dt * 0.28);
      }

      const driftPx = Math.round((BASE_DRIFT_PX + (MAX_DRIFT_PX - BASE_DRIFT_PX) * driftLevel) * 10) / 10;
      if (driftPx !== lastDriftPx) {
        lastDriftPx = driftPx;
        document.documentElement.style.setProperty('--snow-drift-height', `${driftPx}px`);
      }

      const targetFlakes = Math.round(
        BASE_FLAKES + (BLIZZARD_FLAKES - BASE_FLAKES) * blizzardIntensity
      );
      if (flakes.length < targetFlakes) {
        const toAdd = Math.min(16, targetFlakes - flakes.length);
        for (let j = 0; j < toAdd; j += 1) {
          flakes.push(spawnFlake(false));
        }
      }

      frameCount += 1;
      if (frameCount % 15 === 0) {
        floorY = getFloorY();
      }

      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.dataset.theme === 'dark';

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        let alpha = f.alpha;

        if (f.settle > 0) {
          f.settle -= dt;
          if (f.settle <= 0) {
            if (flakes.length > targetFlakes) {
              flakes.splice(i, 1);
              i -= 1;
            } else {
              flakes[i] = spawnFlake(false);
            }
            continue;
          }
          alpha *= f.settle / SETTLE_DURATION;
        } else {
          f.phase += dt * (1.1 + blizzardIntensity * 2.2);
          f.y += f.vy * (1 + blizzardIntensity * 3.8) * dt;
          const gust = Math.sin(now * 0.002 + f.phase * 0.35) * 70;
          const wind = (blizzardWindDir * 280 + gust) * blizzardIntensity;
          f.x += (f.vx + wind + Math.sin(f.phase) * f.sway * (1 + blizzardIntensity * 1.4)) * dt;

          if (f.x < -8) f.x = width + 8;
          else if (f.x > width + 8) f.x = -8;

          const stopY = floorY - f.r;
          if (f.y >= stopY) {
            f.y = stopY;
            f.settle = SETTLE_DURATION;
          }
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(255, 255, 255, ${alpha})`
          : `rgba(148, 163, 184, ${alpha * 0.75})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(tick);
    }

    function onVisibilityChange() {
      if (!document.hidden && !rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    }

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibilityChange);
    rafId = window.requestAnimationFrame(tick);

    const clearZone = document.createElement('div');
    clearZone.className = 'flow-snow-clear-zone';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'flow-snow-clear-btn';
    clearBtn.title = 'Clear Snow';
    clearBtn.setAttribute('aria-label', 'Clear Snow');
    clearBtn.appendChild(createIconPlaceholder('x', 'lucide-xs'));

    const label = document.createElement('span');
    label.textContent = 'Clear Snow';
    clearBtn.appendChild(label);

    clearZone.appendChild(clearBtn);
    document.body.appendChild(clearZone);
    initIcons(clearZone);

    function cleanup() {
      if (rafId) window.cancelAnimationFrame(rafId);
      clearBlizzardTimers();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.documentElement.classList.remove('is-december-snow');
      document.documentElement.style.removeProperty('--snow-drift-height');
      canvas.remove();
      clearZone.remove();
      activeCleanup = null;
      activeTriggerBlizzard = noop;
      activeApplyBlizzardEnabled = noop;
    }

    clearBtn.addEventListener('click', () => {
      isSnowOn = false;
      cleanup();
    });

    activeTriggerBlizzard = runBlizzardNow;
    activeApplyBlizzardEnabled = (enabled) => {
      if (enabled) {
        if (!blizzardStartTimer && !blizzardEndTimer) scheduleNextBlizzard();
      } else {
        clearBlizzardTimers();
        targetIntensity = 0;
      }
    };
    activeCleanup = cleanup;
  }

  if (isSnowOn) {
    startSnow();
  }

  return {
    setSnowEnabled(enabled) {
      isSnowOn = Boolean(enabled);
      if (isSnowOn) startSnow();
      else activeCleanup?.();
    },
    setBlizzardEnabled(enabled) {
      isBlizzardOn = Boolean(enabled);
      activeApplyBlizzardEnabled(isBlizzardOn);
    },
    triggerBlizzard() {
      if (!isSnowOn) {
        isSnowOn = true;
        startSnow();
      }
      activeTriggerBlizzard();
    },
    destroy() {
      isSnowOn = false;
      activeCleanup?.();
    },
  };
}
