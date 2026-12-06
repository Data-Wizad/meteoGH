import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin.ts';
import { verifyMfaSessionHeader } from '@/lib/security/mfa-server.ts';
import { maskClientIp } from '@/lib/security/usage-profile.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { isSqlConfigured } from '@/src/db/index.ts';
import {
  getOrCreateUser,
  getUsageAnalyticsSummary,
  recordUsageEvent,
} from '@/src/db/users.ts';

const ALLOWED_EVENTS = new Set([
  'weather_query',
  'historical_export',
  'station_inspection',
  'map_layer_switch',
]);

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
    const analytics = await getUsageAnalyticsSummary(user.id);
    return NextResponse.json({
      dailyQueryQuota: user.dailyQueryQuota,
      profileTier: user.profileTier,
      analytics,
    });
  } catch (error) {
    console.error('GET /api/user/usage error:', error);
    return NextResponse.json({ error: 'Failed to load usage analytics.' }, { status: 500 });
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

  const rl = checkRateLimit(`usage:${decoded.uid}`, 60, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Usage event rate limit exceeded.' }, { status: 429 });
  }

  try {
    const user = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@user.local`,
      decoded.name,
      decoded.email_verified === true
    );
    const body = (await req.json()) as {
      eventType?: string;
      regionName?: string;
      detail?: string;
    };

    const eventType =
      body.eventType && ALLOWED_EVENTS.has(body.eventType) ? body.eventType : 'weather_query';
    const category = eventType === 'historical_export' ? 'analytics' : 'telemetry';
    const mfaCheck = await verifyMfaSessionHeader(req, user);

    await recordUsageEvent({
      userId: user.id,
      eventType,
      category,
      regionName: typeof body.regionName === 'string' ? body.regionName.slice(0, 100) : null,
      detail:
        typeof body.detail === 'string' && body.detail.trim().length > 0
          ? body.detail.trim().slice(0, 240)
          : `Executed ${eventType}`,
      mfaVerified: mfaCheck.satisfied,
      ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
    });

    return NextResponse.json({ recorded: true }, { status: 201 });
  } catch (error) {
    console.error('POST /api/user/usage error:', error);
    return NextResponse.json({ error: 'Failed to record usage event.' }, { status: 500 });
  }
}
