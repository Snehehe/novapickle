import { format, isValid, formatDistanceToNow } from 'date-fns';

function toDate(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  const s = String(value);
  // If it's a date-only string (YYYY-MM-DD or YYYY-MM-DD...), pin to noon to avoid TZ drift.
  const datePart = s.slice(0, 10);
  const isYMD = /^\d{4}-\d{2}-\d{2}$/.test(datePart);
  const d = new Date(isYMD ? datePart + 'T12:00:00' : s);
  return isValid(d) ? d : null;
}

export function safeFormat(value, fmt, fallback = '') {
  const d = toDate(value);
  if (!d) return fallback;
  try {
    return format(d, fmt);
  } catch {
    return fallback;
  }
}

export function safeDistance(value, opts = { addSuffix: true }, fallback = '') {
  const d = toDate(value);
  if (!d) return fallback;
  try {
    return formatDistanceToNow(d, opts);
  } catch {
    return fallback;
  }
}

export function safeDate(value) {
  return toDate(value);
}
