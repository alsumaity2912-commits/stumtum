// Small helpers for building the screens.

export const ERROR_TEXT = 'that doesnt work!!!';

let errorTimer;
export function showError(reason) {
  if (reason) console.error(reason);
  const box = document.getElementById('error');
  box.textContent = ERROR_TEXT;
  box.hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => { box.hidden = true; }, 4000);
}

/**
 * Wrap an event handler: any failure shows the one error message,
 * and a second tap while the first is still running is ignored.
 */
export function action(fn) {
  let busy = false;
  return async (event) => {
    event?.preventDefault?.();
    if (busy) return;
    busy = true;
    try {
      await fn(event);
    } catch (e) {
      showError(e);
    } finally {
      busy = false;
    }
  };
}

/** Like action(), but every tap counts: for quick-add buttons tapped twice on purpose. */
export function eachTap(fn) {
  return async () => {
    try {
      await fn();
    } catch (e) {
      showError(e);
    }
  };
}

/** Create an element. Text always goes in as text, never as HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== undefined && c !== null && c !== false));
  return el;
}

/** A form that never shows the browser's own validation messages. */
export const form = (props, ...children) => h('form', { novalidate: true, method: 'post', ...props }, ...children);

/** A text box that brings up the number pad (also accepts a comma as decimal sign). */
export const numberInput = (props) => h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', ...props });

/** The number typed in a box. Empty -> null. Anything else that is not a number throws. */
export function readNumber(input, { min = -Infinity, max = Infinity, integer = false, optional = false } = {}) {
  const text = input.value.trim().replace(',', '.');
  if (!text && optional) return null;
  const n = Number(text);
  if (!text || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) throw new Error('bad number');
  return n;
}

/** 62.5 -> "62.5", 60.00 -> "60" */
export const fmt = (n, digits = 1) => String(Number(Number(n).toFixed(digits)));

export const fill = (el, ...children) => el.replaceChildren(...children.flat().filter(Boolean));
