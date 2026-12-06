import { and, eq, isNull, ne } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { verifyBearerToken } from '@/lib/firebase-admin.ts';
import {
  buildOtpAuthUri,
  createMfaSessionToken,
  decryptMfaSecret,
  encryptMfaSecret,
  formatRecoveryHint,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyRecoveryCodeHash,
  verifyTotpCode,
} from '@/lib/security/mfa.ts';
import { verifyMfaSessionHeader } from '@/lib/security/mfa-server.ts';
import { maskClientIp, parseDeviceLabel } from '@/lib/security/usage-profile.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { db, isSqlConfigured } from '@/src/db/index.ts';
import { mfaRecoveryCodes, userMfaSessions, users } from '@/src/db/schema.ts';
import {
  getOrCreateUser,
  getUsageAnalyticsSummary,
  recordUsageEvent,
  sanitizeUserProfile,
} from '@/src/db/users.ts';

const MFA_SESSION_TTL_MS = 12 * 3600 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes

export async function GET(req: NextRequest) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isSqlConfigured()) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  }

  try {
    const user = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@user.local`,
      decoded.name,
      decoded.email_verified === true
    );
    const [mfaCheck, analytics] = await Promise.all([
      verifyMfaSessionHeader(req, user),
      getUsageAnalyticsSummary(user.id),
    ]);

    return NextResponse.json({
      profile: sanitizeUserProfile(user),
      currentSessionVerified: mfaCheck.satisfied,
      currentSessionId: mfaCheck.sessionId,
      remainingRecoveryCount: analytics.remainingRecoveryCount,
      remainingRecoveryHints: analytics.remainingRecoveryHints,
      activeSessions: analytics.activeSessions,
    });
  } catch (error) {
    console.error('GET /api/user/mfa error:', error);
    return NextResponse.json({ error: 'Failed to retrieve MFA posture.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isSqlConfigured()) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  }

  const ip = maskClientIp(req.headers.get('x-forwarded-for')) || 'local';
  const rl = checkRateLimit(`mfa:${decoded.uid}:${ip}`, 20, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many MFA verification attempts. Wait 60 seconds and retry.' },
      { status: 429 }
    );
  }

  try {
    const user = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@user.local`,
      decoded.name,
      decoded.email_verified === true
    );

    const body = (await req.json()) as {
      action:
        | 'enroll_init'
        | 'enroll_verify'
        | 'verify'
        | 'regenerate_recovery'
        | 'revoke_session'
        | 'disable';
      code?: string;
      recoveryCode?: string;
      sessionId?: string;
    };

    const deviceLabel = parseDeviceLabel(req.headers.get('user-agent'));
    const now = new Date();

    // 1. Initiate TOTP MFA enrollment
    if (body.action === 'enroll_init') {
      const mfaCheck = await verifyMfaSessionHeader(req, user);
      if (user.mfaEnabled && !mfaCheck.satisfied) {
        return NextResponse.json(
          { error: 'Verify your current MFA session before rotating your authenticator key.', code: 'MFA_REQUIRED' },
          { status: 403 }
        );
      }

      const secret = generateTotpSecret(20);
      const otpAuthUri = buildOtpAuthUri(secret, user.email, 'meteoGH');
      const qrDataUrl = await QRCode.toDataURL(otpAuthUri, {
        width: 220,
        margin: 1,
        color: { dark: '#0B2545', light: '#FFFFFF' },
      });

      await db
        .update(users)
        .set({
          mfaPendingSecretEnc: encryptMfaSecret(secret),
          updatedAt: now,
        })
        .where(eq(users.id, user.id));

      return NextResponse.json({
        secret,
        otpAuthUri,
        qrDataUrl,
      });
    }

    // 2. Verify initial 6-digit TOTP code and activate MFA + generate backup codes
    if (body.action === 'enroll_verify') {
      if (!user.mfaPendingSecretEnc) {
        return NextResponse.json(
          { error: 'No pending MFA enrollment found. Start setup again.' },
          { status: 400 }
        );
      }
      const pendingSecret = decryptMfaSecret(user.mfaPendingSecretEnc);
      const check = verifyTotpCode(pendingSecret, body.code || '', { windowSteps: 1 });
      if (!check.valid || check.matchedStep === null) {
        return NextResponse.json(
          { error: check.reason || 'Invalid 6-digit verification code.' },
          { status: 400 }
        );
      }

      const recoveryCodes = generateRecoveryCodes(8);
      const { sessionId, rawToken, tokenHash } = createMfaSessionToken();
      const expiresAt = new Date(now.getTime() + MFA_SESSION_TTL_MS);

      await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, user.id));
      await db.insert(mfaRecoveryCodes).values(
        recoveryCodes.map((rc) => ({
          userId: user.id,
          codeHash: hashRecoveryCode(rc),
          codeHint: formatRecoveryHint(rc),
        }))
      );

      await db.insert(userMfaSessions).values({
        userId: user.id,
        sessionId,
        tokenHash,
        deviceLabel,
        ipAddress: ip,
        mfaMethod: 'totp',
        expiresAt,
        lastActiveAt: now,
      });

      const updated = await db
        .update(users)
        .set({
          mfaEnabled: true,
          mfaMethod: 'totp',
          mfaSecretEnc: user.mfaPendingSecretEnc,
          mfaPendingSecretEnc: null,
          mfaEnrolledAt: now,
          mfaLastVerifiedAt: now,
          mfaLastUsedStep: check.matchedStep,
          mfaFailedAttempts: 0,
          mfaLockedUntil: null,
          updatedAt: now,
        })
        .where(eq(users.id, user.id))
        .returning();

      await recordUsageEvent({
        userId: user.id,
        eventType: 'mfa_enrolled',
        category: 'security',
        regionName: user.primaryRegion,
        detail: `Enrolled TOTP multi-factor authentication on ${deviceLabel}`,
        mfaVerified: true,
        ipAddress: ip,
      });

      return NextResponse.json({
        verified: true,
        mfaSessionToken: rawToken,
        sessionId,
        expiresAt: expiresAt.toISOString(),
        recoveryCodes,
        profile: sanitizeUserProfile(updated[0]),
      });
    }

    // 3. Step-up verification challenge (accepts 6-digit TOTP OR single-use backup code)
    if (body.action === 'verify') {
      if (!user.mfaEnabled || !user.mfaSecretEnc) {
        return NextResponse.json({ error: 'MFA is not enabled on this account.' }, { status: 400 });
      }
      if (user.mfaLockedUntil && user.mfaLockedUntil > now) {
        const waitSec = Math.ceil((user.mfaLockedUntil.getTime() - now.getTime()) / 1000);
        return NextResponse.json(
          { error: `Account MFA temporarily locked after repeated failures. Retry in ${waitSec}s.` },
          { status: 423 }
        );
      }

      let verifiedMethod: 'totp' | 'recovery_code' | null = null;
      let matchedStep: number | null = user.mfaLastUsedStep;
      let failureReason = 'Invalid verification code.';

      if (body.code && body.code.trim().length > 0) {
        const activeSecret = decryptMfaSecret(user.mfaSecretEnc);
        const totpRes = verifyTotpCode(activeSecret, body.code, {
          lastUsedStep: user.mfaLastUsedStep,
          windowSteps: 1,
        });
        if (totpRes.valid && totpRes.matchedStep !== null) {
          verifiedMethod = 'totp';
          matchedStep = totpRes.matchedStep;
        } else if (totpRes.reason) {
          failureReason = totpRes.reason;
        }
      } else if (body.recoveryCode && body.recoveryCode.trim().length > 0) {
        const unusedCodes = await db
          .select()
          .from(mfaRecoveryCodes)
          .where(and(eq(mfaRecoveryCodes.userId, user.id), isNull(mfaRecoveryCodes.usedAt)));

        for (const row of unusedCodes) {
          if (verifyRecoveryCodeHash(body.recoveryCode, row.codeHash)) {
            const claimed = await db
              .update(mfaRecoveryCodes)
              .set({ usedAt: now })
              .where(and(eq(mfaRecoveryCodes.id, row.id), isNull(mfaRecoveryCodes.usedAt)))
              .returning({ id: mfaRecoveryCodes.id });
            if (claimed.length === 1) {
              verifiedMethod = 'recovery_code';
            }
            break;
          }
        }
        if (!verifiedMethod) {
          failureReason = 'Recovery code invalid or already redeemed.';
        }
      }

      if (!verifiedMethod) {
        const nextFails = user.mfaFailedAttempts + 1;
        const lockUntil = nextFails >= MAX_FAILED_ATTEMPTS ? new Date(now.getTime() + LOCKOUT_MS) : null;
        await db
          .update(users)
          .set({
            mfaFailedAttempts: nextFails,
            mfaLockedUntil: lockUntil,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));

        await recordUsageEvent({
          userId: user.id,
          eventType: 'mfa_failed',
          category: 'security',
          detail: `Failed MFA challenge (${nextFails}/${MAX_FAILED_ATTEMPTS}) from ${deviceLabel}`,
          mfaVerified: false,
          ipAddress: ip,
        });

        return NextResponse.json(
          {
            error: lockUntil
              ? 'Too many failed MFA codes. Locked for 5 minutes.'
              : `${failureReason} (${MAX_FAILED_ATTEMPTS - nextFails} attempts left before temporary lock)`,
          },
          { status: 400 }
        );
      }

      const { sessionId, rawToken, tokenHash } = createMfaSessionToken();
      const expiresAt = new Date(now.getTime() + MFA_SESSION_TTL_MS);

      await db.insert(userMfaSessions).values({
        userId: user.id,
        sessionId,
        tokenHash,
        deviceLabel,
        ipAddress: ip,
        mfaMethod: verifiedMethod,
        expiresAt,
        lastActiveAt: now,
      });

      const updated = await db
        .update(users)
        .set({
          mfaLastVerifiedAt: now,
          mfaLastUsedStep: matchedStep,
          mfaFailedAttempts: 0,
          mfaLockedUntil: null,
          updatedAt: now,
        })
        .where(eq(users.id, user.id))
        .returning();

      await recordUsageEvent({
        userId: user.id,
        eventType: verifiedMethod === 'recovery_code' ? 'recovery_used' : 'mfa_verified',
        category: 'security',
        regionName: user.primaryRegion,
        detail:
          verifiedMethod === 'recovery_code'
            ? `Verified step-up session using single-use recovery code on ${deviceLabel}`
            : `Verified step-up TOTP session on ${deviceLabel}`,
        mfaVerified: true,
        ipAddress: ip,
      });

      return NextResponse.json({
        verified: true,
        method: verifiedMethod,
        mfaSessionToken: rawToken,
        sessionId,
        expiresAt: expiresAt.toISOString(),
        profile: sanitizeUserProfile(updated[0]),
      });
    }

    // 4. Regenerate recovery codes (requires active MFA session + fresh TOTP code + lockout enforcement)
    if (body.action === 'regenerate_recovery') {
      if (!user.mfaEnabled || !user.mfaSecretEnc) {
        return NextResponse.json({ error: 'MFA is not active.' }, { status: 400 });
      }
      if (user.mfaLockedUntil && user.mfaLockedUntil > now) {
        const waitSec = Math.ceil((user.mfaLockedUntil.getTime() - now.getTime()) / 1000);
        return NextResponse.json(
          { error: `Account MFA temporarily locked after repeated failures. Retry in ${waitSec}s.` },
          { status: 423 }
        );
      }
      const mfaCheck = await verifyMfaSessionHeader(req, user);
      if (!mfaCheck.satisfied) {
        return NextResponse.json(
          { error: mfaCheck.reason || 'MFA verification required.', code: 'MFA_REQUIRED' },
          { status: 403 }
        );
      }
      const activeSecret = decryptMfaSecret(user.mfaSecretEnc);
      const totpRes = verifyTotpCode(activeSecret, body.code || '', {
        lastUsedStep: user.mfaLastUsedStep,
      });
      if (!totpRes.valid || totpRes.matchedStep === null) {
        const nextFails = user.mfaFailedAttempts + 1;
        const lockUntil = nextFails >= MAX_FAILED_ATTEMPTS ? new Date(now.getTime() + LOCKOUT_MS) : null;
        await db
          .update(users)
          .set({ mfaFailedAttempts: nextFails, mfaLockedUntil: lockUntil, updatedAt: now })
          .where(eq(users.id, user.id));
        return NextResponse.json(
          {
            error: lockUntil
              ? 'Too many failed MFA codes. Locked for 5 minutes.'
              : totpRes.reason || 'Enter a current 6-digit authenticator code to rotate recovery codes.',
          },
          { status: 400 }
        );
      }

      const recoveryCodes = generateRecoveryCodes(8);
      await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, user.id));
      await db.insert(mfaRecoveryCodes).values(
        recoveryCodes.map((rc) => ({
          userId: user.id,
          codeHash: hashRecoveryCode(rc),
          codeHint: formatRecoveryHint(rc),
        }))
      );
      await db
        .update(users)
        .set({ mfaLastUsedStep: totpRes.matchedStep, updatedAt: now })
        .where(eq(users.id, user.id));

      await recordUsageEvent({
        userId: user.id,
        eventType: 'recovery_regenerated',
        category: 'security',
        detail: 'Regenerated 8 single-use MFA backup recovery codes',
        mfaVerified: true,
        ipAddress: ip,
      });

      return NextResponse.json({ recoveryCodes });
    }

    // 5. Revoke an active MFA session or all other sessions
    if (body.action === 'revoke_session') {
      const mfaCheck = await verifyMfaSessionHeader(req, user);
      if (!mfaCheck.satisfied) {
        return NextResponse.json(
          { error: mfaCheck.reason || 'MFA verification required.', code: 'MFA_REQUIRED' },
          { status: 403 }
        );
      }

      if (body.sessionId === 'all_others' && mfaCheck.sessionId) {
        await db
          .update(userMfaSessions)
          .set({ revokedAt: now })
          .where(
            and(
              eq(userMfaSessions.userId, user.id),
              ne(userMfaSessions.sessionId, mfaCheck.sessionId),
              isNull(userMfaSessions.revokedAt)
            )
          );
      } else if (body.sessionId) {
        await db
          .update(userMfaSessions)
          .set({ revokedAt: now })
          .where(
            and(
              eq(userMfaSessions.userId, user.id),
              eq(userMfaSessions.sessionId, body.sessionId)
            )
          );
      }

      await recordUsageEvent({
        userId: user.id,
        eventType: 'session_revoked',
        category: 'security',
        detail:
          body.sessionId === 'all_others'
            ? 'Revoked all other trusted MFA sessions'
            : `Revoked MFA session ${body.sessionId}`,
        mfaVerified: true,
        ipAddress: ip,
      });

      return NextResponse.json({ revoked: true });
    }

    // 6. Disable MFA (requires valid TOTP or single-use recovery code + lockout enforcement)
    if (body.action === 'disable') {
      if (!user.mfaEnabled || !user.mfaSecretEnc) {
        return NextResponse.json({ error: 'MFA is already disabled.' }, { status: 400 });
      }
      if (user.mfaLockedUntil && user.mfaLockedUntil > now) {
        const waitSec = Math.ceil((user.mfaLockedUntil.getTime() - now.getTime()) / 1000);
        return NextResponse.json(
          { error: `Account MFA temporarily locked after repeated failures. Retry in ${waitSec}s.` },
          { status: 423 }
        );
      }
      const activeSecret = decryptMfaSecret(user.mfaSecretEnc);
      const totpRes = verifyTotpCode(activeSecret, body.code || '', {
        lastUsedStep: user.mfaLastUsedStep,
      });

      let allowed = totpRes.valid;
      if (!allowed && body.recoveryCode) {
        const unusedCodes = await db
          .select()
          .from(mfaRecoveryCodes)
          .where(and(eq(mfaRecoveryCodes.userId, user.id), isNull(mfaRecoveryCodes.usedAt)));
        for (const row of unusedCodes) {
          if (verifyRecoveryCodeHash(body.recoveryCode, row.codeHash)) {
            const claimed = await db
              .update(mfaRecoveryCodes)
              .set({ usedAt: now })
              .where(and(eq(mfaRecoveryCodes.id, row.id), isNull(mfaRecoveryCodes.usedAt)))
              .returning({ id: mfaRecoveryCodes.id });
            if (claimed.length === 1) {
              allowed = true;
            }
            break;
          }
        }
      }

      if (!allowed) {
        const nextFails = user.mfaFailedAttempts + 1;
        const lockUntil = nextFails >= MAX_FAILED_ATTEMPTS ? new Date(now.getTime() + LOCKOUT_MS) : null;
        await db
          .update(users)
          .set({ mfaFailedAttempts: nextFails, mfaLockedUntil: lockUntil, updatedAt: now })
          .where(eq(users.id, user.id));
        return NextResponse.json(
          {
            error: lockUntil
              ? 'Too many failed MFA codes. Locked for 5 minutes.'
              : 'Provide a valid 6-digit authenticator code or backup code to disable MFA.',
          },
          { status: 400 }
        );
      }

      await db.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, user.id));
      await db
        .update(userMfaSessions)
        .set({ revokedAt: now })
        .where(and(eq(userMfaSessions.userId, user.id), isNull(userMfaSessions.revokedAt)));

      const updated = await db
        .update(users)
        .set({
          mfaEnabled: false,
          mfaMethod: 'none',
          mfaSecretEnc: null,
          mfaPendingSecretEnc: null,
          mfaEnrolledAt: null,
          mfaLastUsedStep: null,
          mfaFailedAttempts: 0,
          mfaLockedUntil: null,
          updatedAt: now,
        })
        .where(eq(users.id, user.id))
        .returning();

      await recordUsageEvent({
        userId: user.id,
        eventType: 'mfa_disabled',
        category: 'security',
        detail: `Disabled MFA protection from ${deviceLabel}`,
        mfaVerified: true,
        ipAddress: ip,
      });

      return NextResponse.json({
        disabled: true,
        profile: sanitizeUserProfile(updated[0]),
      });
    }

    return NextResponse.json({ error: 'Unsupported MFA action.' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/user/mfa error:', error);
    return NextResponse.json({ error: 'MFA operation failed.' }, { status: 500 });
  }
}
