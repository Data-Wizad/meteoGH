import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  extractClientIp,
  neutralizeCsvFormula,
  sanitizeDownloadFilename,
  validateCoordinates,
  validateDateRange,
} from './sanitize.ts';

test('escapeHtml neutralizes HTML tags, quotes, and slashes safely', () => {
  assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;&#x2F;script&gt;');
  assert.equal(escapeHtml("Accra & Tema 'South'"), 'Accra &amp; Tema &#39;South&#39;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(29.4), '29.4');
});

test('neutralizeCsvFormula prefixes spreadsheet formula triggers without corrupting safe values', () => {
  assert.equal(neutralizeCsvFormula('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(neutralizeCsvFormula('+cmd|calc'), "'+cmd|calc");
  assert.equal(neutralizeCsvFormula('-1+1'), "'-1+1");
  assert.equal(neutralizeCsvFormula('@SUM(1,1)'), "'@SUM(1,1)");
  assert.equal(neutralizeCsvFormula('\t=1+1'), "'\t=1+1");
  assert.equal(neutralizeCsvFormula('Accra Kotoka'), 'Accra Kotoka');
  assert.equal(neutralizeCsvFormula(''), '');
});

test('sanitizeDownloadFilename strips traversal and invalid characters', () => {
  assert.equal(
    sanitizeDownloadFilename('../../etc/passwd<script>.csv'),
    'etc-passwd-script-.csv'
  );
  assert.equal(sanitizeDownloadFilename('   '), 'meteogh-export.csv');
  assert.equal(
    sanitizeDownloadFilename('meteogh-accra-2026-12-06.csv'),
    'meteogh-accra-2026-12-06.csv'
  );
});

test('validateCoordinates rejects NaN, Infinity, and out-of-range coordinates', () => {
  assert.deepEqual(validateCoordinates(5.6037, -0.187), { valid: true });
  assert.deepEqual(validateCoordinates(-90, 180), { valid: true });
  assert.equal(validateCoordinates(91, 0).valid, false);
  assert.equal(validateCoordinates(0, -181).valid, false);
  assert.equal(validateCoordinates(Number.NaN, 0).valid, false);
  assert.equal(validateCoordinates(5, Number.POSITIVE_INFINITY).valid, false);
});

test('validateDateRange validates calendar dates, leap years, order, and span limits', () => {
  assert.deepEqual(validateDateRange('2024-02-28', '2024-02-29', 730), {
    valid: true,
    spanDays: 1,
  });
  assert.equal(validateDateRange('2025-02-29', '2025-03-01', 730).valid, false);
  assert.equal(validateDateRange('2025-02-30', '2025-03-01', 730).valid, false);
  assert.equal(validateDateRange('2025-12-01', '2025-01-01', 730).valid, false);
  assert.equal(validateDateRange('2020-01-01', '2025-01-01', 730).valid, false);
  assert.equal(validateDateRange('invalid', '2025-01-01', 730).valid, false);
});

test('extractClientIp extracts first x-forwarded-for or falls back to x-real-ip/local', () => {
  const h1 = new Headers({ 'x-forwarded-for': '196.201.40.10, 10.0.0.1' });
  assert.equal(extractClientIp(h1), '196.201.40.10');

  const h2 = new Headers({ 'x-real-ip': '196.201.40.11' });
  assert.equal(extractClientIp(h2), '196.201.40.11');

  const h3 = new Headers();
  assert.equal(extractClientIp(h3), 'local');
});
