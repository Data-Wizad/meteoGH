const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '/': '&#x2F;',
};

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'/]/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

const FORMULA_TRIGGER_RE = /^[\t\r ]*[=+\-@]/;

export function neutralizeCsvFormula(rawCell: string): string {
  if (!rawCell) return '';
  if (FORMULA_TRIGGER_RE.test(rawCell)) {
    return `'${rawCell}`;
  }
  return rawCell;
}

export function sanitizeDownloadFilename(rawName: string, fallback = 'meteogh-export.csv'): string {
  const cleaned = rawName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

export function validateCoordinates(
  lat: number,
  lon: number
): { valid: true } | { valid: false; error: string } {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { valid: false, error: 'Latitude and longitude must be finite numbers.' };
  }
  if (lat < -90 || lat > 90) {
    return { valid: false, error: 'Latitude must be between -90 and 90 degrees.' };
  }
  if (lon < -180 || lon > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180 degrees.' };
  }
  return { valid: true };
}

function parseIsoCalendarDate(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return null;
  }
  return parsed;
}

export function validateDateRange(
  startDate: string,
  endDate: string,
  maxSpanDays = 730
): { valid: true; spanDays: number } | { valid: false; error: string } {
  const start = parseIsoCalendarDate(startDate);
  const end = parseIsoCalendarDate(endDate);
  if (!start || !end) {
    return { valid: false, error: 'Dates must be valid calendar dates in YYYY-MM-DD format.' };
  }
  if (start.getTime() > end.getTime()) {
    return { valid: false, error: 'Start date must be on or before end date.' };
  }
  const spanDays = Math.round((end.getTime() - start.getTime()) / 86400000);
  if (spanDays > maxSpanDays) {
    return {
      valid: false,
      error: `Date range cannot exceed ${maxSpanDays} days in a single query.`,
    };
  }
  return { valid: true, spanDays };
}

export function extractClientIp(headers: Pick<Headers, 'get'>): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'local';
}
