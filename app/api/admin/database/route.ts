import { desc, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin.ts';
import { requireAdminResponse, verifyMfaSessionHeader } from '@/lib/security/mfa-server.ts';
import { isAdminEmail } from '@/lib/security/rbac.ts';
import { extractClientIp } from '@/lib/security/sanitize.ts';
import { maskClientIp, resolveProfileTier } from '@/lib/security/usage-profile.ts';
import { checkRateLimit } from '@/lib/weather/cache.ts';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';
import { db, isSqlConfigured } from '@/src/db/index.ts';
import { regions, weatherAlerts, weatherObservations, weatherStations, users } from '@/src/db/schema.ts';
import { ensureRegionsSeeded } from '@/src/db/spatial.ts';
import {
  getOrCreateUser,
  listSanitizedUsersForAdmin,
  recordUsageEvent,
  sanitizeUserProfile,
} from '@/src/db/users.ts';

const VALID_REGION_NAMES = new Set(GHANA_16_REGIONS.map((r) => r.name));
const ALLOWED_STATION_STATUSES = new Set(['operational', 'standBy', 'closed']);
const ALLOWED_SEVERITIES = new Set(['advisory', 'watch', 'warning', 'emergency']);

async function authenticateAdmin(req: NextRequest, requireMfaOnMutation = false) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!isSqlConfigured()) {
    return { error: NextResponse.json({ error: 'Database unavailable' }, { status: 503 }) };
  }

  const ip = extractClientIp(req.headers);
  if (!checkRateLimit(`admin:${decoded.uid}:${ip}`, requireMfaOnMutation ? 60 : 120, 60).allowed) {
    return { error: NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 }) };
  }

  const user = await getOrCreateUser(
    decoded.uid,
    decoded.email || `${decoded.uid}@user.local`,
    decoded.name,
    decoded.email_verified === true
  );

  const adminDenied = requireAdminResponse(user, decoded);
  if (adminDenied) {
    return { error: adminDenied };
  }

  if (requireMfaOnMutation) {
    const mfaCheck = await verifyMfaSessionHeader(req, user);
    if (!mfaCheck.satisfied) {
      return {
        error: NextResponse.json(
          { error: mfaCheck.reason || 'MFA verification required.', code: 'MFA_REQUIRED' },
          { status: 403 }
        ),
      };
    }
    return { decoded, user, mfaVerified: mfaCheck.satisfied };
  }

  return { decoded, user, mfaVerified: false };
}

export async function GET(req: NextRequest) {
  const authResult = await authenticateAdmin(req, false);
  if (authResult.error) return authResult.error;

  try {
    await ensureRegionsSeeded();
    const [stationRows, alertRows, regionRows, userRows] = await Promise.all([
      db.select().from(weatherStations).orderBy(weatherStations.name),
      db.select().from(weatherAlerts).orderBy(desc(weatherAlerts.issuedAt)).limit(60),
      db.select().from(regions).orderBy(regions.name),
      listSanitizedUsersForAdmin(),
    ]);

    return NextResponse.json({
      stations: stationRows,
      alerts: alertRows.map((a) => ({
        ...a,
        issuedAt: a.issuedAt.toISOString(),
        validFrom: a.validFrom.toISOString(),
        expiresAt: a.expiresAt.toISOString(),
        createdAt: a.createdAt ? a.createdAt.toISOString() : null,
      })),
      regions: regionRows,
      users: userRows,
    });
  } catch (error) {
    console.error('GET /api/admin/database error:', error);
    return NextResponse.json({ error: 'Failed to load database tables.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await authenticateAdmin(req, true);
  if (authResult.error) return authResult.error;
  const { user, mfaVerified } = authResult;

  try {
    const body = (await req.json()) as {
      entity: 'station';
      wigosId?: string;
      name?: string;
      regionName?: string;
      latitude?: number;
      longitude?: number;
      elevationM?: number | null;
      status?: string;
    };

    if (body.entity !== 'station') {
      return NextResponse.json({ error: 'Unsupported database entity.' }, { status: 400 });
    }

    const wigosId = (body.wigosId || '').trim().slice(0, 64);
    const name = (body.name || '').trim().slice(0, 120);
    const regionName =
      body.regionName && VALID_REGION_NAMES.has(body.regionName)
        ? body.regionName
        : GHANA_16_REGIONS[0].name;
    const lat = Number(body.latitude);
    const lon = Number(body.longitude);
    const elevationM =
      body.elevationM !== null && body.elevationM !== undefined && Number.isFinite(Number(body.elevationM))
        ? Number(body.elevationM)
        : null;
    const status =
      body.status && ALLOWED_STATION_STATUSES.has(body.status) ? body.status : 'operational';

    if (!wigosId || !name || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return NextResponse.json(
        { error: 'WIGOS ID, station name, latitude, and longitude are required.' },
        { status: 400 }
      );
    }
    if (lat < 4.5 || lat > 11.5 || lon < -3.5 || lon > 1.5) {
      return NextResponse.json(
        { error: 'Coordinates must fall within Ghana bounds (Lat 4.5..11.5, Lon -3.5..1.5).' },
        { status: 400 }
      );
    }

    const regionRows = await db
      .select({ id: regions.id })
      .from(regions)
      .where(eq(regions.name, regionName))
      .limit(1);

    const inserted = await db
      .insert(weatherStations)
      .values({
        wigosId,
        name,
        regionId: regionRows[0]?.id ?? null,
        regionName,
        latitude: lat,
        longitude: lon,
        elevationM,
        status,
        facilityType: 'landFixed',
        isActive: true,
        updatedAt: new Date(),
      })
      .returning();

    await recordUsageEvent({
      userId: user.id,
      eventType: 'admin_station_created',
      category: 'profile',
      regionName,
      detail: `Admin added station ${name} (${wigosId})`,
      mfaVerified,
      ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
    });

    return NextResponse.json({ station: inserted[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/admin/database error:', error);
    return NextResponse.json({ error: 'Failed to create database record.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const authResult = await authenticateAdmin(req, true);
  if (authResult.error) return authResult.error;
  const { user, mfaVerified } = authResult;

  try {
    const body = (await req.json()) as {
      entity: 'station' | 'alert' | 'region' | 'user';
      id: number;
      name?: string;
      regionName?: string;
      latitude?: number;
      longitude?: number;
      elevationM?: number | null;
      status?: string;
      isActive?: boolean;
      title?: string;
      severity?: string;
      description?: string;
      recommendedAction?: string;
      isOfficialGmet?: boolean;
      capital?: string;
      zone?: string;
      areaSqKm?: number | null;
      role?: string;
      profileTier?: string;
    };

    const recordId = Number(body.id);
    if (!Number.isInteger(recordId) || recordId <= 0) {
      return NextResponse.json({ error: 'Valid numeric record id required.' }, { status: 400 });
    }

    if (body.entity === 'station') {
      const updates: Partial<typeof weatherStations.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (typeof body.name === 'string' && body.name.trim().length > 0) {
        updates.name = body.name.trim().slice(0, 120);
      }
      if (body.regionName && VALID_REGION_NAMES.has(body.regionName)) {
        updates.regionName = body.regionName;
      }
      if (Number.isFinite(Number(body.latitude))) {
        const lat = Number(body.latitude);
        if (lat >= 4.5 && lat <= 11.5) updates.latitude = lat;
      }
      if (Number.isFinite(Number(body.longitude))) {
        const lon = Number(body.longitude);
        if (lon >= -3.5 && lon <= 1.5) updates.longitude = lon;
      }
      if (body.elevationM !== undefined) {
        updates.elevationM =
          body.elevationM === null || !Number.isFinite(Number(body.elevationM))
            ? null
            : Number(body.elevationM);
      }
      if (body.status && ALLOWED_STATION_STATUSES.has(body.status)) {
        updates.status = body.status;
      }
      if (typeof body.isActive === 'boolean') {
        updates.isActive = body.isActive;
      }

      const updated = await db
        .update(weatherStations)
        .set(updates)
        .where(eq(weatherStations.id, recordId))
        .returning();

      if (!updated.length) {
        return NextResponse.json({ error: 'Station not found.' }, { status: 404 });
      }

      await recordUsageEvent({
        userId: user.id,
        eventType: 'admin_station_updated',
        category: 'profile',
        regionName: updated[0].regionName,
        detail: `Admin edited station ${updated[0].name} (${updated[0].wigosId})`,
        mfaVerified,
        ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
      });

      return NextResponse.json({ station: updated[0] });
    }

    if (body.entity === 'alert') {
      const updates: Partial<typeof weatherAlerts.$inferInsert> = {};
      if (typeof body.title === 'string' && body.title.trim().length >= 5) {
        updates.title = body.title.trim().slice(0, 180);
      }
      if (body.severity && ALLOWED_SEVERITIES.has(body.severity)) {
        updates.severity = body.severity;
      }
      if (typeof body.description === 'string' && body.description.trim().length >= 10) {
        updates.description = body.description.trim().slice(0, 1500);
      }
      if (typeof body.recommendedAction === 'string') {
        updates.recommendedAction = body.recommendedAction.trim().slice(0, 800) || 'Monitor GMet updates.';
      }
      if (typeof body.isActive === 'boolean') {
        updates.isActive = body.isActive;
      }
      if (typeof body.isOfficialGmet === 'boolean') {
        updates.isOfficialGmet = body.isOfficialGmet;
      }

      if (Object.keys(updates).length === 0) {
        return NextResponse.json({ error: 'At least one valid alert field is required.' }, { status: 400 });
      }

      const updated = await db
        .update(weatherAlerts)
        .set(updates)
        .where(eq(weatherAlerts.id, recordId))
        .returning();
      if (!updated.length) {
        return NextResponse.json({ error: 'Alert not found.' }, { status: 404 });
      }

      await recordUsageEvent({
        userId: user.id,
        eventType: 'admin_alert_updated',
        category: 'profile',
        detail: `Admin edited alert #${recordId}`,
        mfaVerified,
        ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
      });

      return NextResponse.json({ alert: updated[0] });
    }

    if (body.entity === 'region') {
      const updates: Partial<typeof regions.$inferInsert> = {};
      if (typeof body.capital === 'string' && body.capital.trim().length > 0) {
        updates.capital = body.capital.trim().slice(0, 80);
      }
      if (typeof body.zone === 'string' && body.zone.trim().length > 0) {
        updates.zone = body.zone.trim().slice(0, 80);
      }
      if (body.areaSqKm !== undefined && Number.isFinite(Number(body.areaSqKm))) {
        updates.areaSqKm = Math.max(100, Number(body.areaSqKm));
      }

      if (Object.keys(updates).length === 0) {
        return NextResponse.json({ error: 'At least one valid region field is required.' }, { status: 400 });
      }

      const updated = await db
        .update(regions)
        .set(updates)
        .where(eq(regions.id, recordId))
        .returning();
      if (!updated.length) {
        return NextResponse.json({ error: 'Region not found.' }, { status: 404 });
      }

      await recordUsageEvent({
        userId: user.id,
        eventType: 'admin_region_updated',
        category: 'profile',
        regionName: updated[0].name,
        detail: `Admin updated regional metadata for ${updated[0].name}`,
        mfaVerified,
        ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
      });

      return NextResponse.json({ region: updated[0] });
    }

    if (body.entity === 'user') {
      const targetRows = await db.select().from(users).where(eq(users.id, recordId)).limit(1);
      if (!targetRows.length) {
        return NextResponse.json({ error: 'User not found.' }, { status: 404 });
      }
      const target = targetRows[0];
      const nextRole =
        body.role === 'admin' || body.role === 'user' ? body.role : target.role;

      if (isAdminEmail(target.email) && nextRole !== 'admin') {
        return NextResponse.json(
          { error: 'The primary system administrator cannot be demoted.' },
          { status: 400 }
        );
      }

      const tierDef = resolveProfileTier(body.profileTier ?? target.profileTier);
      const updated = await db
        .update(users)
        .set({
          role: nextRole,
          profileTier: tierDef.id,
          dailyQueryQuota: tierDef.dailyQueryQuota,
          updatedAt: new Date(),
        })
        .where(eq(users.id, recordId))
        .returning();

      await recordUsageEvent({
        userId: user.id,
        eventType: 'admin_user_updated',
        category: 'security',
        detail: `Admin updated ${target.email} -> role=${nextRole}, tier=${tierDef.id}`,
        mfaVerified,
        ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
      });

      return NextResponse.json({ user: sanitizeUserProfile(updated[0]) });
    }

    return NextResponse.json({ error: 'Unsupported database entity.' }, { status: 400 });
  } catch (error) {
    console.error('PATCH /api/admin/database error:', error);
    return NextResponse.json({ error: 'Failed to update database record.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const authResult = await authenticateAdmin(req, true);
  if (authResult.error) return authResult.error;
  const { user, mfaVerified } = authResult;

  try {
    const { searchParams } = new URL(req.url);
    const entity = searchParams.get('entity');
    const recordId = Number(searchParams.get('id'));

    if (!Number.isInteger(recordId) || recordId <= 0) {
      return NextResponse.json({ error: 'Valid numeric id required.' }, { status: 400 });
    }

    if (entity === 'station') {
      await db
        .update(weatherObservations)
        .set({ stationId: null })
        .where(eq(weatherObservations.stationId, recordId));

      const deleted = await db
        .delete(weatherStations)
        .where(eq(weatherStations.id, recordId))
        .returning({ id: weatherStations.id, name: weatherStations.name, wigosId: weatherStations.wigosId });

      if (!deleted.length) {
        return NextResponse.json({ error: 'Station not found.' }, { status: 404 });
      }

      await recordUsageEvent({
        userId: user.id,
        eventType: 'admin_station_deleted',
        category: 'security',
        detail: `Admin deleted station ${deleted[0].name} (${deleted[0].wigosId})`,
        mfaVerified,
        ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
      });

      return NextResponse.json({ deleted: true, id: recordId });
    }

    if (entity === 'alert') {
      const deleted = await db
        .delete(weatherAlerts)
        .where(eq(weatherAlerts.id, recordId))
        .returning({ id: weatherAlerts.id, alertCode: weatherAlerts.alertCode });

      if (!deleted.length) {
        return NextResponse.json({ error: 'Alert not found.' }, { status: 404 });
      }

      await recordUsageEvent({
        userId: user.id,
        eventType: 'admin_alert_deleted',
        category: 'security',
        detail: `Admin deleted alert ${deleted[0].alertCode}`,
        mfaVerified,
        ipAddress: maskClientIp(req.headers.get('x-forwarded-for')),
      });

      return NextResponse.json({ deleted: true, id: recordId });
    }

    return NextResponse.json({ error: 'Unsupported delete entity.' }, { status: 400 });
  } catch (error) {
    console.error('DELETE /api/admin/database error:', error);
    return NextResponse.json({ error: 'Failed to delete record.' }, { status: 500 });
  }
}
