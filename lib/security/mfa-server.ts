import { and, eq, gt, isNull } from 'drizzle-orm';
import { NextResponse, type NextRequest } from 'next/server';
import { hashMfaSessionToken } from './mfa.ts';
import { isAdminAccount, type DecodedTokenIdentity } from './rbac.ts';
import { db } from '@/src/db/index.ts';
import { userMfaSessions } from '@/src/db/schema.ts';
import type { UserRow } from '@/src/db/users.ts';

export function requireAdminResponse(
  user?: { role?: string | null; email?: string | null } | null,
  decoded?: DecodedTokenIdentity | null
): NextResponse | null {
  if (isAdminAccount(user, decoded)) {
    return null;
  }
  return NextResponse.json(
    {
      error: 'Administrator privileges required. Only the admin can edit database content.',
      code: 'ADMIN_REQUIRED',
    },
    { status: 403 }
  );
}

export interface MfaSessionValidationResult {
  satisfied: boolean;
  reason?: string;
  sessionId: string | null;
  mfaMethod: string | null;
}

export async function verifyMfaSessionHeader(
  req: NextRequest,
  user: UserRow
): Promise<MfaSessionValidationResult> {
  if (!user.mfaEnabled) {
    return { satisfied: true, sessionId: null, mfaMethod: null };
  }

  const rawToken = req.headers.get('x-mfa-session')?.trim();
  if (!rawToken) {
    return {
      satisfied: false,
      reason: 'Multi-factor authentication verification required.',
      sessionId: null,
      mfaMethod: null,
    };
  }

  const tokenHash = hashMfaSessionToken(rawToken);
  const now = new Date();
  const rows = await db
    .select()
    .from(userMfaSessions)
    .where(
      and(
        eq(userMfaSessions.userId, user.id),
        eq(userMfaSessions.tokenHash, tokenHash),
        isNull(userMfaSessions.revokedAt),
        gt(userMfaSessions.expiresAt, now)
      )
    )
    .limit(1);

  if (!rows.length) {
    return {
      satisfied: false,
      reason: 'MFA session expired or revoked. Enter a fresh authenticator code.',
      sessionId: null,
      mfaMethod: null,
    };
  }

  const session = rows[0];
  // Update last active timestamp silently
  db.update(userMfaSessions)
    .set({ lastActiveAt: now })
    .where(eq(userMfaSessions.id, session.id))
    .catch(() => {});

  return {
    satisfied: true,
    sessionId: session.sessionId,
    mfaMethod: session.mfaMethod,
  };
}
