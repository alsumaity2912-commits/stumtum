import { h } from '../ui.js';

export function gymView() {
  const el = h('div', {}, h('header', {}, h('h1', {}, 'Gym')));
  return { el, refresh: async () => {} };
}
