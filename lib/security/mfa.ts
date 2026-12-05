import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

declare global {
  var _meteoGhEphemeralMfaKey: string | undefined;
}

function getServerKeyMaterial(): Buffer {
  const envSecret =
    process.env.MFA_ENCRYPTION_KEY?.trim() ||
    process.env.SQL_PASSWORD?.trim() ||
    process.env.SQL_ADMIN_PASSWORD?.trim();

  if (envSecret && envSecret.length >= 8) {
    return crypto
      .createHash('sha256')
      .update(`meteoGH-mfa-v1:${envSecret}`)
      .digest();
  }

  if (!global._meteoGhEphemeralMfaKey) {
    global._meteoGhEphemeralMfaKey = crypto.randomBytes(32).toString('hex');
  }
  return crypto
    .createHash('sha256')
    .update(`meteoGH-mfa-ephemeral:${global._meteoGhEphemeralMfaKey}`)
    .digest();
}

export function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error('Invalid Base32 character in TOTP secret.');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return encodeBase32(crypto.randomBytes(byteLength));
}

export function buildOtpAuthUri(
  secretBase32: string,
  accountEmail: string,
  issuer = 'meteoGH'
): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function computeTotpCode(
  secretBase32: string,
  timestampMs = Date.now(),
  periodSec = 30,
  digits = 6
): string {
  const counter = Math.floor(timestampMs / 1000 / periodSec);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const key = decodeBase32(secretBase32);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();

  const offset = hmac[hmac.length - 1] & 0x0f;
  const binaryCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binaryCode % 10 ** digits;
  return String(otp).padStart(digits, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  rawCode: string,
  options: {
    timestampMs?: number;
    periodSec?: number;
    windowSteps?: number;
    lastUsedStep?: number | null;
  } = {}
): { valid: boolean; matchedStep: number | null; reason?: string } {
  const cleaned = rawCode.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(cleaned)) {
    return { valid: false, matchedStep: null, reason: 'Verification code must be 6 digits.' };
  }

  const timestampMs = options.timestampMs ?? Date.now();
  const periodSec = options.periodSec ?? 30;
  const windowSteps = options.windowSteps ?? 1;
  const baseStep = Math.floor(timestampMs / 1000 / periodSec);
  const candidateBuf = Buffer.from(cleaned, 'utf8');

  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const step = baseStep + delta;
    if (step < 0) continue;
    const expected = computeTotpCode(secretBase32, step * periodSec * 1000, periodSec, 6);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      expectedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      if (
        options.lastUsedStep !== null &&
        options.lastUsedStep !== undefined &&
        step <= options.lastUsedStep
      ) {
        return {
          valid: false,
          matchedStep: null,
          reason: 'This verification code was already used. Wait for the next 30-second code.',
        };
      }
      return { valid: true, matchedStep: step };
    }
  }

  return { valid: false, matchedStep: null, reason: 'Invalid authenticator code.' };
}

export function encryptMfaSecret(plaintext: string): string {
  const key = getServerKeyMaterial();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptMfaSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted MFA secret envelope.');
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = getServerKeyMaterial();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = crypto.randomBytes(8);
    let chars = '';
    for (let j = 0; j < 8; j += 1) {
      chars += RECOVERY_ALPHABET[bytes[j] % RECOVERY_ALPHABET.length];
    }
    codes.push(`${chars.slice(0, 4)}-${chars.slice(4, 8)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(rawCode: string): string {
  return rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashRecoveryCode(rawCode: string): string {
  const normalized = normalizeRecoveryCode(rawCode);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyRecoveryCodeHash(rawCode: string, storedHash: string): boolean {
  const normalized = normalizeRecoveryCode(rawCode);
  if (normalized.length < 6) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = crypto.scryptSync(normalized, salt, 32);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function formatRecoveryHint(rawCode: string): string {
  const normalized = normalizeRecoveryCode(rawCode);
  return `••••-${normalized.slice(-4)}`;
}

export function createMfaSessionToken(): {
  sessionId: string;
  rawToken: string;
  tokenHash: string;
} {
  const sessionId = `mfa_${crypto.randomBytes(12).toString('hex')}`;
  const rawToken = `${sessionId}.${crypto.randomBytes(32).toString('base64url')}`;
  return {
    sessionId,
    rawToken,
    tokenHash: hashMfaSessionToken(rawToken),
  };
}

export function hashMfaSessionToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', getServerKeyMaterial())
    .update(rawToken)
    .digest('hex');
}
