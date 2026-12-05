export const PRIMARY_ADMIN_EMAIL = 'annordanso6919@gmail.com';

export interface DecodedTokenIdentity {
  email?: string;
  email_verified?: boolean;
}

export function getAdminEmailAllowlist(): Set<string> {
  const set = new Set<string>([PRIMARY_ADMIN_EMAIL]);
  if (typeof process !== 'undefined' && process.env) {
    const extra = process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || '';
    for (const part of extra.split(',')) {
      const normalized = part.trim().toLowerCase();
      if (normalized.includes('@')) {
        set.add(normalized);
      }
    }
  }
  return set;
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return getAdminEmailAllowlist().has(email.trim().toLowerCase());
}

export function isAdminAccount(
  user?: { role?: string | null; email?: string | null } | null,
  decoded?: DecodedTokenIdentity | null
): boolean {
  if (user?.role === 'admin') {
    return true;
  }
  if (decoded?.email && decoded.email_verified !== false && isAdminEmail(decoded.email)) {
    return true;
  }
  if (user?.email && isAdminEmail(user.email)) {
    return true;
  }
  return false;
}

/**
 * Validates post-login redirect targets to allow strictly local app paths.
 */
export function sanitizeSafeRedirectPath(rawPath?: string | null, fallback = '/'): string {
  if (!rawPath) return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (/[\r\n]/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}
