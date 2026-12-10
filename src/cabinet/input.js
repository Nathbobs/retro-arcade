const GAME_BUTTONS = ['up', 'down', 'left', 'right', 'a', 'b'];
const ALL_BUTTONS = ['up', 'down', 'left', 'right', 'a', 'b', 'start', 'select'];

const KEY_MAP = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyZ: 'a',
  KeyX: 'b',
  Enter: 'start',
  ShiftLeft: 'select',
  ShiftRight: 'select',
  Escape: 'select',
};

function vibrateTap() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(10);
    } catch {
      // ignore unsupported vibration errors
    }
  }
}

function isEditableFocused() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function createInputManager() {
  // Shared input object passed to games: { up, down, left, right, a, b }
  const input = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
  };

  const sources = {
    key: Object.fromEntries(ALL_BUTTONS.map((b) => [b, false])),
    pointer: Object.fromEntries(ALL_BUTTONS.map((b) => [b, new Set()])),
    gamepad: Object.fromEntries(ALL_BUTTONS.map((b) => [b, false])),
  };

  const combined = Object.fromEntries(ALL_BUTTONS.map((b) => [b, false]));
  const prevCombined = Object.fromEntries(ALL_BUTTONS.map((b) => [b, false]));
  const justPressedMap = Object.fromEntries(ALL_BUTTONS.map((b) => [b, false]));

  // Map from button name -> list of DOM elements (desktop + mobile mirrors)
  const buttonElements = Object.fromEntries(ALL_BUTTONS.map((b) => [b, []]));

  function recompute() {
    for (const btn of ALL_BUTTONS) {
      const pressed =
        sources.key[btn] ||
        sources.pointer[btn].size > 0 ||
        sources.gamepad[btn];
      combined[btn] = pressed;
      if (GAME_BUTTONS.includes(btn)) {
        input[btn] = pressed;
      }
      for (const el of buttonElements[btn]) {
        el.classList.toggle('is-pressed', pressed);
      }
    }
  }

  function handleKeyDown(e) {
    if (isEditableFocused()) return;
    if (
      e.code === 'Enter' &&
      document.activeElement?.tagName === 'BUTTON' &&
      !document.activeElement.hasAttribute('data-btn')
    ) {
      return;
    }
    const btn = KEY_MAP[e.code];
    if (!btn) return;
    e.preventDefault();
    if (!sources.key[btn]) {
      sources.key[btn] = true;
      vibrateTap();
      recompute();
    }
  }

  function handleKeyUp(e) {
    const btn = KEY_MAP[e.code];
    if (!btn) return;
    if (sources.key[btn]) {
      sources.key[btn] = false;
      recompute();
    }
  }

  function handleBlur() {
    for (const btn of ALL_BUTTONS) {
      sources.key[btn] = false;
      sources.pointer[btn].clear();
      sources.gamepad[btn] = false;
    }
    recompute();
  }

  window.addEventListener('keydown', handleKeyDown, { passive: false });
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleBlur);

  function bindControls(root = document) {
    const els = root.querySelectorAll('[data-btn]');
    for (const el of els) {
      const btn = el.dataset.btn;
      if (!ALL_BUTTONS.includes(btn)) continue;
      buttonElements[btn].push(el);

      const press = (e) => {
        e.preventDefault();
        if (!sources.pointer[btn].has(e.pointerId)) {
          sources.pointer[btn].add(e.pointerId);
          vibrateTap();
          recompute();
        }
      };

      const release = (e) => {
        if (sources.pointer[btn].delete(e.pointerId)) {
          recompute();
        }
      };

      el.addEventListener('pointerdown', press);
      el.addEventListener('pointerup', release);
      el.addEventListener('pointerleave', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  function pollGamepad() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }
    const pads = navigator.getGamepads();
    const next = Object.fromEntries(ALL_BUTTONS.map((b) => [b, false]));
    const DEADZONE = 0.45;

    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const b = pad.buttons || [];
      const ax0 = pad.axes?.[0] || 0;
      const ax1 = pad.axes?.[1] || 0;

      if (b[12]?.pressed || ax1 < -DEADZONE) next.up = true;
      if (b[13]?.pressed || ax1 > DEADZONE) next.down = true;
      if (b[14]?.pressed || ax0 < -DEADZONE) next.left = true;
      if (b[15]?.pressed || ax0 > DEADZONE) next.right = true;
      if (b[0]?.pressed) next.a = true;
      if (b[1]?.pressed || b[2]?.pressed) next.b = true;
      if (b[9]?.pressed) next.start = true;
      if (b[8]?.pressed) next.select = true;
    }

    let changed = false;
    for (const btn of ALL_BUTTONS) {
      if (sources.gamepad[btn] !== next[btn]) {
        if (next[btn]) vibrateTap();
        sources.gamepad[btn] = next[btn];
        changed = true;
      }
    }
    if (changed) recompute();
  }

  function step() {
    pollGamepad();
    for (const btn of ALL_BUTTONS) {
      justPressedMap[btn] = combined[btn] && !prevCombined[btn];
      prevCombined[btn] = combined[btn];
    }
  }

  function justPressed(btn) {
    return !!justPressedMap[btn];
  }

  function isDown(btn) {
    return !!combined[btn];
  }

  function clearJustPressed() {
    for (const btn of ALL_BUTTONS) {
      justPressedMap[btn] = false;
      prevCombined[btn] = combined[btn];
    }
  }

  return {
    input,
    bindControls,
    step,
    justPressed,
    isDown,
    clearJustPressed,
  };
}
