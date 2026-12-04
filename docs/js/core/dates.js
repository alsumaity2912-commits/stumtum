// Days are "YYYY-MM-DD" strings in the device's own time zone.

const pad = (n) => String(n).padStart(2, '0');

export function toDay(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const utc = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUtc = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

export function addDays(day, n) {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

export function daysBetween(from, to) {
  return Math.round((utc(to) - utc(from)) / 86400000);
}

/** Monday to Sunday around `day`. */
export function weekOf(day) {
  const weekday = (utc(day).getUTCDay() + 6) % 7; // Monday = 0
  const monday = addDays(day, -weekday);
  return { from: monday, to: addDays(monday, 6) };
}

export function isDay(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtc(utc(value)) === value;
}

/** "Fri 4 Dec" */
export function shortDay(day) {
  return utc(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
}

/** "4 Dec" */
export function dayMonth(day) {
  return utc(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
