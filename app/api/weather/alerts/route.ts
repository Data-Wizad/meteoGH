import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin.ts';
import { requireAdminResponse, verifyMfaSessionHeader } from '@/lib/security/mfa-server.ts';
import { extractClientIp } from '@/lib/security/sanitize.ts';
import { maskClientIp } from '@/lib/security/usage-profile.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';
import { getWeatherAlertsBundle } from '@/lib/weather/providers/index.ts';
import { db, isSqlConfigured } from '@/src/db/index.ts';
import { weatherAlerts } from '@/src/db/schema.ts';
import { getOrCreateUser, recordUsageEvent } from '@/src/db/users.ts';

const VALID_GHANA_REGIONS = new Set(GHANA_16_REGIONS.map((r) => r.name));

export async function GET() {
  try {
    const bundle = await getWeatherAlertsBundle();
    return NextResponse.json(bundle);
  } catch (error) {
    console.error('Error in GET /api/weather/alerts:', error);
    return NextResponse.json({
      officialGmetAlerts: [],
      informationalAdvisories: [],
    });
  }
}

export async function POST(req: NextRequest) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Authentication required to publish weather alerts.' }, { status: 401 });
  }

  if (!isSqlConfigured()) {
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }

  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`alerts-write:${decoded.uid}:${ip}`, 30, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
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
        {
          error: mfaCheck.reason || 'Complete multi-factor verification before publishing advisories.',
          code: 'MFA_REQUIRED',
        },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      title?: string;
      hazardType?: string;
      severity?: string;
      affectedRegions?: string[];
      description?: string;
      recommendedAction?: string;
      issuingAuthority?: string;
      isOfficialGmet?: boolean;
      validHours?: number;
    };

    const title = (body.title || '').trim();
    const description = (body.description || '').trim();
    const recommendedAction = (body.recommendedAction || '').trim();
    const affectedRegions = Array.isArray(body.affectedRegions)
      ? Array.from(
          new Set(
            body.affectedRegions
              .filter((r): r is string => typeof r === 'string')
              .map((r) => r.trim().slice(0, 80))
              .filter((r) => r.length > 0 && (VALID_GHANA_REGIONS.has(r) || r === 'Ghana'))
          )
        ).slice(0, 16)
      : [];

    if (title.length < 5 || description.length < 10 || affectedRegions.length === 0) {
      return NextResponse.json(
        { error: 'Title, description, and at least one valid Ghana region are required.' },
        { status: 400 }
      );
    }

    const allowedHazards = ['heavy_rainfall', 'thunderstorm', 'flood', 'strong_wind', 'heat', 'harmattan_dust'];
    const allowedSeverities = ['advisory', 'watch', 'warning', 'emergency'];
    const hazardType = allowedHazards.includes(body.hazardType || '')
      ? body.hazardType!
      : 'heavy_rainfall';
    const severity = allowedSeverities.includes(body.severity || '')
      ? body.severity!
      : 'advisory';

    const rawValidHours = Number(body.validHours);
    const validHours = Number.isFinite(rawValidHours)
      ? Math.min(168, Math.max(1, rawValidHours))
      : 24;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + validHours * 3600 * 1000);
    const alertCode = `GMET-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomInt(1000, 10000)}`;

    const isOfficialGmet = Boolean(body.isOfficialGmet);
    const issuingAuthority = isOfficialGmet
      ? 'Ghana Meteorological Agency (GMet) National Forecast Office'
      : `meteoGH Administrator Advisory (${decoded.email || 'Admin'})`;

    const inserted = await db
      .insert(weatherAlerts)
      .values({
        alertCode,
        title: title.slice(0, 180),
        hazardType,
        severity,
        affectedRegions,
        description: description.slice(0, 1500),
        recommendedAction: recommendedAction.slice(0, 800) || 'Monitor updates from GMet.',
        issuingAuthority,
        isOfficialGmet,
        issuedAt: now,
        validFrom: now,
        expiresAt,
        isActive: true,
        createdByUid: decoded.uid,
      })
      .returning();

    await recordUsageEvent({
      userId: user.id,
      eventType: 'alert_publish',
      category: 'telemetry',
      regionName: affectedRegions[0],
      detail: `Admin published ${severity} alert: ${title.slice(0, 80)}`,
      mfaVerified: mfaCheck.satisfied,
      ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
    });

    return NextResponse.json({ alert: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/weather/alerts:', error);
    return NextResponse.json({ error: 'Failed to create weather alert.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isSqlConfigured()) {
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }

  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`alerts-write:${decoded.uid}:${ip}`, 30, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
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
      id?: number | string;
      title?: string;
      severity?: string;
      description?: string;
      recommendedAction?: string;
      isActive?: boolean;
      isOfficialGmet?: boolean;
    };

    const alertId = Number(body.id);
    if (!Number.isInteger(alertId) || alertId <= 0) {
      return NextResponse.json({ error: 'Valid numeric alert id is required.' }, { status: 400 });
    }

    const allowedSeverities = ['advisory', 'watch', 'warning', 'emergency'];
    const updates: Partial<typeof weatherAlerts.$inferInsert> = {};
    if (typeof body.title === 'string' && body.title.trim().length >= 5) {
      updates.title = body.title.trim().slice(0, 180);
    }
    if (typeof body.severity === 'string' && allowedSeverities.includes(body.severity)) {
      updates.severity = body.severity;
    }
    if (typeof body.description === 'string' && body.description.trim().length >= 10) {
      updates.description = body.description.trim().slice(0, 1500);
    }
    if (typeof body.recommendedAction === 'string') {
      updates.recommendedAction = body.recommendedAction.trim().slice(0, 800) || 'Monitor GMet bulletins.';
    }
    if (typeof body.isActive === 'boolean') {
      updates.isActive = body.isActive;
    }
    if (typeof body.isOfficialGmet === 'boolean') {
      updates.isOfficialGmet = body.isOfficialGmet;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'At least one valid field is required to update alert.' }, { status: 400 });
    }

    const updated = await db
      .update(weatherAlerts)
      .set(updates)
      .where(eq(weatherAlerts.id, alertId))
      .returning();

    if (!updated.length) {
      return NextResponse.json({ error: 'Alert not found.' }, { status: 404 });
    }

    await recordUsageEvent({
      userId: user.id,
      eventType: 'admin_alert_updated',
      category: 'profile',
      detail: `Admin edited alert #${alertId} (${updated[0].alertCode})`,
      mfaVerified: mfaCheck.satisfied,
      ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
    });

    return NextResponse.json({ alert: updated[0] });
  } catch (error) {
    console.error('PATCH /api/weather/alerts error:', error);
    return NextResponse.json({ error: 'Failed to update alert.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isSqlConfigured()) {
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }

  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`alerts-write:${decoded.uid}:${ip}`, 30, 60).allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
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

    const { searchParams } = new URL(req.url);
    const alertId = Number(searchParams.get('id'));
    if (!Number.isInteger(alertId) || alertId <= 0) {
      return NextResponse.json({ error: 'Valid numeric alert id is required.' }, { status: 400 });
    }

    const deleted = await db
      .delete(weatherAlerts)
      .where(eq(weatherAlerts.id, alertId))
      .returning({ id: weatherAlerts.id, alertCode: weatherAlerts.alertCode });

    if (!deleted.length) {
      return NextResponse.json({ error: 'Alert record not found.' }, { status: 404 });
    }

    await recordUsageEvent({
      userId: user.id,
      eventType: 'admin_alert_deleted',
      category: 'security',
      detail: `Admin deleted alert #${alertId} (${deleted[0].alertCode})`,
      mfaVerified: mfaCheck.satisfied,
      ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
    });

    return NextResponse.json({ deleted: true, id: alertId });
  } catch (error) {
    console.error('DELETE /api/weather/alerts error:', error);
    return NextResponse.json({ error: 'Failed to delete alert.' }, { status: 500 });
  }
}
