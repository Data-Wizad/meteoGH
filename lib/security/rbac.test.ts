import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRIMARY_ADMIN_EMAIL,
  isAdminEmail,
  isAdminAccount,
  sanitizeSafeRedirectPath,
} from './rbac.ts';

test('isAdminEmail identifies primary admin email case-insensitively and rejects others', () => {
  assert.equal(PRIMARY_ADMIN_EMAIL, 'annordanso6919@gmail.com');
  assert.equal(isAdminEmail('annordanso6919@gmail.com'), true);
  assert.equal(isAdminEmail('  AnnorDanso6919@GMAIL.com  '), true);
  assert.equal(isAdminEmail('viewer@gmail.com'), false);
  assert.equal(isAdminEmail(''), false);
  assert.equal(isAdminEmail(null), false);
});

test('isAdminAccount enforces verified admin email or database admin role strictly', () => {
  // Persisted admin role grants access
  assert.equal(
    isAdminAccount({ role: 'admin', email: 'delegate@meteo.gov.gh' }, null),
    true
  );

  // Verified Firebase token matching primary admin email grants access
  assert.equal(
    isAdminAccount(
      { role: 'user', email: 'annordanso6919@gmail.com' },
      { email: 'annordanso6919@gmail.com', email_verified: true }
    ),
    true
  );

  // Unverified token with non-admin DB user does not escalate solely from unverified token claim
  assert.equal(
    isAdminAccount(
      { role: 'user', email: 'viewer@gmail.com' },
      { email: 'annordanso6919@gmail.com', email_verified: false }
    ),
    false
  );

  // Unverified token matching admin email on a non-admin DB record must NOT elevate
  assert.equal(
    isAdminAccount(
      { role: 'user', email: 'annordanso6919@gmail.com' },
      { email: 'annordanso6919@gmail.com', email_verified: false }
    ),
    false
  );

  // Standard user cannot edit database
  assert.equal(
    isAdminAccount(
      { role: 'user', email: 'citizen@gmail.com' },
      { email: 'citizen@gmail.com', email_verified: true }
    ),
    false
  );

  assert.equal(isAdminAccount(null, null), false);
});

test('sanitizeSafeRedirectPath allows only safe local paths and blocks open redirects', () => {
  assert.equal(sanitizeSafeRedirectPath('/admin'), '/admin');
  assert.equal(sanitizeSafeRedirectPath('/profile?tab=mfa'), '/profile?tab=mfa');
  assert.equal(sanitizeSafeRedirectPath('https://evil.example/phish'), '/');
  assert.equal(sanitizeSafeRedirectPath('//evil.example/phish'), '/');
  assert.equal(sanitizeSafeRedirectPath('/\\evil.example'), '/');
  assert.equal(sanitizeSafeRedirectPath('javascript:alert(1)'), '/');
  assert.equal(sanitizeSafeRedirectPath('/admin\r\nSet-Cookie: a=b'), '/');
  assert.equal(sanitizeSafeRedirectPath(null, '/profile'), '/profile');
});
