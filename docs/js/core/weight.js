// Body-weight series for the chart.
import { addDays } from './dates.js';

export const CHART_DAYS = 90;

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const within = (weights, from, to) => weights.filter((w) => w.day >= from && w.day <= to).map((w) => Number(w.kg));

/** Average of the weights logged in the 7 days ending on `day`, or null. */
export function sevenDayAverage(weights, day) {
  const last7 = within(weights, addDays(day, -6), day);
  return last7.length ? mean(last7) : null;
}

/** The last 90 days, oldest first: { day, kg, average } (average = 7 days ending that day). */
export function chartSeries(weights, today) {
  const from = addDays(today, -(CHART_DAYS - 1));
  return weights
    .filter((w) => w.day >= from && w.day <= today)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((w) => ({ day: w.day, kg: Number(w.kg), average: sevenDayAverage(weights, w.day) }));
}
