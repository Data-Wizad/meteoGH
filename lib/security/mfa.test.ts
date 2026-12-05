import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeBase32,
  decodeBase32,
  generateTotpSecret,
  buildOtpAuthUri,
  computeTotpCode,
  verifyTotpCode,
  encryptMfaSecret,
  decryptMfaSecret,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  hashRecoveryCode,
  verifyRecoveryCodeHash,
  formatRecoveryHint,
  createMfaSessionToken,
  hashMfaSessionToken,
} from './mfa.ts';
import {
  PROFILE_TIERS,
  resolveProfileTier,
  parseDeviceLabel,
  maskClientIp,
} from './usage-profile.ts';

test('Base32 encode/decode round-trip preserves exact bytes and rejects invalid symbols', () => {
  const original = Buffer.from('12345678901234567890', 'ascii');
  const encoded = encodeBase32(original);
  // RFC 4648 / 6238 canonical test secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
  assert.equal(encoded, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  const decoded = decodeBase32(encoded);
  assert.deepEqual(decoded, original);

  // Case-insensitive and strips dashes/spaces
  assert.deepEqual(decodeBase32('gezd-gnbv gy3t-qojq gezd-gnbv gy3t-qojq'), original);

  // Reject invalid Base32 digits such as 0, 1, 8, 9
  assert.throws(() => decodeBase32('GEZD0189'), /Invalid Base32/);
});

test('computeTotpCode matches RFC 6238 SHA1 test vector at t=59s', () => {
  // RFC 6238 Appendix B SHA1 8-digit at 59s is 94287082 -> 6-digit mod 1e6 is 287082
  const rfcSecretBase32 = encodeBase32(Buffer.from('12345678901234567890', 'ascii'));
  const code6 = computeTotpCode(rfcSecretBase32, 59_000, 30, 6);
  assert.equal(code6, '287082');

  const code8 = computeTotpCode(rfcSecretBase32, 59_000, 30, 8);
  assert.equal(code8, '94287082');
});

test('verifyTotpCode supports +/-1 step drift and blocks TOTP replay attacks', () => {
  const secret = generateTotpSecret();
  const baseMs = 1_700_000_010_000;
  const currentStep = Math.floor(baseMs / 1000 / 30);

  const codeCurrent = computeTotpCode(secret, baseMs);
  const codePrevStep = computeTotpCode(secret, baseMs - 30_000);
  const codeTwoStepsOld = computeTotpCode(secret, baseMs - 90_000);

  // Valid current code
  const okCurrent = verifyTotpCode(secret, codeCurrent, { timestampMs: baseMs });
  assert.equal(okCurrent.valid, true);
  assert.equal(okCurrent.matchedStep, currentStep);

  // Valid 1-step drift
  const okPrev = verifyTotpCode(secret, codePrevStep, { timestampMs: baseMs });
  assert.equal(okPrev.valid, true);
  assert.equal(okPrev.matchedStep, currentStep - 1);

  // Replay protection rejects re-using an already accepted step or older step
  const replay = verifyTotpCode(secret, codeCurrent, {
    timestampMs: baseMs,
    lastUsedStep: currentStep,
  });
  assert.equal(replay.valid, false);
  assert.match(replay.reason ?? '', /already used/i);

  // Out-of-window code fails
  const expired = verifyTotpCode(secret, codeTwoStepsOld, { timestampMs: baseMs });
  assert.equal(expired.valid, false);

  // Non-6-digit code fails fast
  const malformed = verifyTotpCode(secret, '12AB', { timestampMs: baseMs });
  assert.equal(malformed.valid, false);
});

test('buildOtpAuthUri produces compliant otpauth URI for authenticator apps', () => {
  const uri = buildOtpAuthUri('JBSWY3DPEHPK3PXP', 'analyst@meteo.gov.gh', 'meteoGH');
  assert.ok(uri.startsWith('otpauth://totp/meteoGH%3Aanalyst%40meteo.gov.gh?'));
  assert.ok(uri.includes('secret=JBSWY3DPEHPK3PXP'));
  assert.ok(uri.includes('issuer=meteoGH'));
  assert.ok(uri.includes('digits=6'));
  assert.ok(uri.includes('period=30'));
});

test('AES-256-GCM secret envelope encrypts, decrypts, and detects tampering', () => {
  const secret = generateTotpSecret();
  const encryptedA = encryptMfaSecret(secret);
  const encryptedB = encryptMfaSecret(secret);

  // Unique random IV per encryption
  assert.notEqual(encryptedA, encryptedB);
  assert.ok(encryptedA.startsWith('v1:'));
  assert.equal(decryptMfaSecret(encryptedA), secret);

  // Corrupting ciphertext triggers GCM auth tag failure
  const parts = encryptedA.split(':');
  parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith('ff') ? '00' : 'ff');
  assert.throws(() => decryptMfaSecret(parts.join(':')));
});

test('scrypt recovery codes generate cleanly, verify case-insensitively, and mask hints', () => {
  const codes = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const code of codes) {
    assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  }

  const sample = codes[0];
  const hash = hashRecoveryCode(sample);
  assert.ok(verifyRecoveryCodeHash(sample, hash));
  assert.ok(verifyRecoveryCodeHash(sample.toLowerCase().replace('-', ' '), hash));
  assert.equal(verifyRecoveryCodeHash('WRONG-CODE', hash), false);
  assert.equal(normalizeRecoveryCode('ab12-cd34'), 'AB12CD34');
  assert.equal(formatRecoveryHint('AB12-CD34'), '••••-CD34');
});

test('createMfaSessionToken and hashMfaSessionToken bind token hash deterministically', () => {
  const session = createMfaSessionToken();
  assert.ok(session.sessionId.startsWith('mfa_'));
  assert.ok(session.rawToken.startsWith(`${session.sessionId}.`));
  assert.equal(hashMfaSessionToken(session.rawToken), session.tokenHash);
  assert.notEqual(hashMfaSessionToken(`${session.rawToken}x`), session.tokenHash);
});

test('usage-profile helpers resolve tiers safely, parse devices, and mask IPs', () => {
  assert.equal(PROFILE_TIERS.length, 5);
  assert.equal(resolveProfileTier('climate_researcher').dailyQueryQuota, 2500);
  assert.equal(resolveProfileTier('unknown_tier').id, 'public_explorer');
  assert.equal(resolveProfileTier(null).id, 'public_explorer');

  assert.equal(
    parseDeviceLabel(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36'
    ),
    'Chrome on Windows'
  );
  assert.equal(
    parseDeviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Firefox/128.0'),
    'Firefox on macOS'
  );
  assert.equal(parseDeviceLabel(null), 'Web Session');

  assert.equal(maskClientIp('154.160.22.91, 10.0.0.1'), '154.160.xxx.91');
  assert.equal(maskClientIp(null), null);
});
