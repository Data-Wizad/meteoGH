import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin.ts';
import { requireAdminResponse, verifyMfaSessionHeader } from '@/lib/security/mfa-server.ts';
import { extractClientIp } from '@/lib/security/sanitize.ts';
import { maskClientIp, PROFILE_TIERS, resolveProfileTier } from '@/lib/security/usage-profile.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { GHANA_16_REGIONS, GMET_WIS2_CATALOG_FALLBACK } from '@/lib/weather/ghana-data.ts';
import { db, isSqlConfigured } from '@/src/db/index.ts';
import { users } from '@/src/db/schema.ts';
import {
  getOrCreateUser,
  getUsageAnalyticsSummary,
  recordUsageEvent,
  sanitizeUserProfile,
} from '@/src/db/users.ts';

const VALID_REGION_NAMES = new Set(GHANA_16_REGIONS.map((r) => r.name));
const VALID_STATION_IDS = new Set(GMET_WIS2_CATALOG_FALLBACK.map((s) => s.wigosId));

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
    const [analytics, mfaCheck] = await Promise.all([
      getUsageAnalyticsSummary(user.id),
      verifyMfaSessionHeader(req, user),
    ]);

    return NextResponse.json({
      profile: sanitizeUserProfile(user),
      analytics,
      tiers: PROFILE_TIERS,
      mfaStatus: {
        mfaEnabled: user.mfaEnabled,
        mfaMethod: user.mfaMethod,
        currentSessionVerified: mfaCheck.satisfied,
        currentSessionId: mfaCheck.sessionId,
      },
    });
  } catch (error) {
    console.error('GET /api/user/profile error:', error);
    return NextResponse.json({ error: 'Failed to load usage profile.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isSqlConfigured()) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  }

  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`profile-put:${decoded.uid}:${ip}`, 30, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Retry shortly.' }, { status: 429 });
  }

  try {
    const user = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@user.local`,
      decoded.name,
      decoded.email_verified === true
    );

    const adminDenied = requireAdminResponse(user, decoded);
    if (adminDenied) return adminDenied;

    const mfaCheck = await verifyMfaSessionHeader(req, user);
    if (!mfaCheck.satisfied) {
      return NextResponse.json(
        { error: mfaCheck.reason || 'MFA verification required.', code: 'MFA_REQUIRED' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      displayName?: string;
      organization?: string;
      jobTitle?: string;
      profileTier?: string;
      primaryRegion?: string;
      primaryStationId?: string | null;
      preferredProvider?: string;
      unitSystem?: string;
      theme?: string;
      heatAlertThresholdC?: number;
      rainAlertThresholdMm?: number;
      dustAlertThresholdUgM3?: number;
    };

    const tierDef = resolveProfileTier(body.profileTier ?? user.profileTier);
    const primaryRegion =
      body.primaryRegion && VALID_REGION_NAMES.has(body.primaryRegion)
        ? body.primaryRegion
        : user.primaryRegion;
    const primaryStationId =
      body.primaryStationId && VALID_STATION_IDS.has(body.primaryStationId)
        ? body.primaryStationId
        : body.primaryStationId === null || body.primaryStationId === ''
        ? null
        : user.primaryStationId;
    const preferredProvider =
      body.preferredProvider === 'open-meteo' ||
      body.preferredProvider === 'met-no' ||
      body.preferredProvider === 'wttr' ||
      body.preferredProvider === '7timer' ||
      body.preferredProvider === 'openweathermap' ||
      body.preferredProvider === 'auto'
        ? body.preferredProvider
        : user.preferredProvider;
    const unitSystem =
      body.unitSystem === 'imperial' || body.unitSystem === 'metric'
        ? body.unitSystem
        : user.unitSystem;
    const theme =
      body.theme === 'dark' || body.theme === 'light' ? body.theme : user.theme;

    const heatThreshold = Number.isFinite(Number(body.heatAlertThresholdC))
      ? Math.min(50, Math.max(25, Number(body.heatAlertThresholdC)))
      : user.heatAlertThresholdC;
    const rainThreshold = Number.isFinite(Number(body.rainAlertThresholdMm))
      ? Math.min(200, Math.max(1, Number(body.rainAlertThresholdMm)))
      : user.rainAlertThresholdMm;
    const dustThreshold = Number.isFinite(Number(body.dustAlertThresholdUgM3))
      ? Math.min(1000, Math.max(20, Number(body.dustAlertThresholdUgM3)))
      : user.dustAlertThresholdUgM3;

    const updated = await db
      .update(users)
      .set({
        displayName:
          typeof body.displayName === 'string' && body.displayName.trim().length > 0
            ? body.displayName.trim().slice(0, 80)
            : user.displayName,
        organization:
          typeof body.organization === 'string'
            ? body.organization.trim().slice(0, 120) || null
            : user.organization,
        jobTitle:
          typeof body.jobTitle === 'string'
            ? body.jobTitle.trim().slice(0, 100) || null
            : user.jobTitle,
        profileTier: tierDef.id,
        dailyQueryQuota: tierDef.dailyQueryQuota,
        primaryRegion,
        primaryStationId,
        preferredProvider,
        unitSystem,
        theme,
        heatAlertThresholdC: heatThreshold,
        rainAlertThresholdMm: rainThreshold,
        dustAlertThresholdUgM3: dustThreshold,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    await recordUsageEvent({
      userId: user.id,
      eventType: 'profile_updated',
      category: 'profile',
      regionName: primaryRegion,
      detail: `Updated usage profile tier (${tierDef.label}) and regional thresholds`,
      mfaVerified: mfaCheck.satisfied,
      ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
    });

    const analytics = await getUsageAnalyticsSummary(user.id);

    return NextResponse.json({
      profile: sanitizeUserProfile(updated[0]),
      analytics,
    });
  } catch (error) {
    console.error('PUT /api/user/profile error:', error);
    return NextResponse.json({ error: 'Failed to update usage profile.' }, { status: 500 });
  }
}
