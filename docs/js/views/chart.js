// Body weight over the last 90 days: daily weights and the 7-day average, one kg axis.
import { addDays, dayMonth, daysBetween } from '../core/dates.js';
import { CHART_DAYS } from '../core/weight.js';
import { fmt, h } from '../ui.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 340;
const H = 180;
const PAD = { left: 36, right: 8, top: 8, bottom: 22 };
const MAX_DOTS = 30; // above this, only the newest points get a marker

function svg(tag, attrs = {}, text) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Clean axis steps (0.5, 1, 2, 5 ... kg) giving a handful of gridlines. */
function scale(values) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => (high - low) / s <= 3) ?? 100;
  let min = Math.floor(low / step) * step;
  let max = Math.ceil(high / step) * step;
  if (low - min < step * 0.2) min -= step;
  if (max - high < step * 0.2) max += step;
  return { min, max, step };
}

export function weightChart(points, today) {
  const from = addDays(today, -(CHART_DAYS - 1));
  const { min, max, step } = scale(points.flatMap((p) => [p.kg, p.average]));
  const x = (day) => PAD.left + (daysBetween(from, day) / (CHART_DAYS - 1)) * (W - PAD.left - PAD.right);
  const y = (kg) => PAD.top + (1 - (kg - min) / (max - min)) * (H - PAD.top - PAD.bottom);
  const last = points[points.length - 1];

  const chart = svg('svg', {
    class: 'chart',
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': `Weight, last ${CHART_DAYS} days. Latest ${fmt(last.kg)} kg, 7-day average ${fmt(last.average)} kg.`,
  });

  for (let v = min; v <= max + step / 2; v += step) {
    chart.append(
      svg('line', { class: 'grid', x1: PAD.left, x2: W - PAD.right, y1: y(v), y2: y(v) }),
      svg('text', { x: PAD.left - 6, y: y(v) + 4, 'text-anchor': 'end' }, fmt(v)));
  }
  [[from, 'start'], [addDays(from, Math.floor(CHART_DAYS / 2)), 'middle'], [today, 'end']].forEach(([day, anchor]) => {
    chart.append(svg('text', { x: x(day), y: H - 6, 'text-anchor': anchor }, dayMonth(day)));
  });

  for (const series of ['weight', 'average']) {
    const value = (p) => (series === 'weight' ? p.kg : p.average);
    if (points.length > 1) {
      const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(value(p)).toFixed(1)}`).join(' ');
      chart.append(svg('path', { class: `line ${series}`, d }));
    }
    const dots = series === 'weight' && points.length <= MAX_DOTS ? points : [last];
    for (const p of dots) chart.append(svg('circle', { class: `dot ${series}`, cx: x(p.day), cy: y(value(p)), r: 4 }));
  }

  // the same numbers for screen readers; wrapped, because a table cannot be shrunk out of the layout itself
  const table = h('div', { class: 'sr-only' }, h('table', {},
    h('caption', {}, `Weight, last ${CHART_DAYS} days`),
    h('thead', {}, h('tr', {}, h('th', {}, 'Day'), h('th', {}, 'kg'), h('th', {}, '7-day average'))),
    h('tbody', {}, points.map((p) => h('tr', {}, h('td', {}, p.day), h('td', {}, fmt(p.kg)), h('td', {}, fmt(p.average)))))));

  return [chart, table];
}
