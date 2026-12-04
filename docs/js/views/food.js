import { h } from '../ui.js';

export function foodView() {
  const el = h('div', {}, h('header', {}, h('h1', {}, 'Food')));
  return { el, refresh: async () => {} };
}
