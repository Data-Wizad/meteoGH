import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin.ts';
import { requireAdminResponse } from '@/lib/security/mfa-server.ts';
import { db, isSqlConfigured } from '@/src/db/index.ts';
import { favoriteStations, savedLocations, users } from '@/src/db/schema.ts';
import { getOrCreateUser, getUserPreferences, sanitizeUserProfile } from '@/src/db/users.ts';

export async function GET(req: NextRequest) {
  const decoded = await verifyBearerToken(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isSqlConfigured()) {
    return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  }

  try {
    await getOrCreateUser(decoded.uid, decoded.email || `${decoded.uid}@user.local`, decoded.name);
    const prefs = await getUserPreferences(decoded.uid);
    return NextResponse.json(prefs);
  } catch (error) {
    console.error('GET /api/user/preferences error:', error);
    return NextResponse.json({ error: 'Failed to load preferences.' }, { status: 500 });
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

  try {
    const user = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@user.local`,
      decoded.name
    );
    const adminDenied = requireAdminResponse(user, decoded);
    if (adminDenied) return adminDenied;
    const body = (await req.json()) as { unitSystem?: string; theme?: string };
    const unitSystem = body.unitSystem === 'imperial' ? 'imperial' : 'metric';
    const theme = body.theme === 'dark' ? 'dark' : 'light';

    const updated = await db
      .update(users)
      .set({ unitSystem, theme, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    return NextResponse.json({ user: sanitizeUserProfile(updated[0]) });
  } catch (error) {
    console.error('PUT /api/user/preferences error:', error);
    return NextResponse.json({ error: 'Failed to update preferences.' }, { status: 500 });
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

  try {
    const user = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@user.local`,
      decoded.name
    );
    const adminDenied = requireAdminResponse(user, decoded);
    if (adminDenied) return adminDenied;
    const body = (await req.json()) as {
      action: 'save_location' | 'toggle_favorite_station';
      name?: string;
      regionName?: string;
      latitude?: number;
      longitude?: number;
      nearestWigosId?: string;
      wigosId?: string;
      stationName?: string;
    };

    if (body.action === 'save_location') {
      if (
        !body.name ||
        !body.regionName ||
        !Number.isFinite(body.latitude) ||
        !Number.isFinite(body.longitude)
      ) {
        return NextResponse.json({ error: 'Invalid location payload.' }, { status: 400 });
      }
      const inserted = await db
        .insert(savedLocations)
        .values({
          userId: user.id,
          name: body.name.slice(0, 100),
          regionName: body.regionName.slice(0, 100),
          latitude: Number(body.latitude),
          longitude: Number(body.longitude),
          nearestWigosId: body.nearestWigosId ?? null,
        })
        .returning();
      return NextResponse.json({ savedLocation: inserted[0] }, { status: 201 });
    }

    if (body.action === 'toggle_favorite_station') {
      if (!body.wigosId || !body.stationName) {
        return NextResponse.json({ error: 'wigosId and stationName required.' }, { status: 400 });
      }
      const existing = await db
        .select()
        .from(favoriteStations)
        .where(
          and(
            eq(favoriteStations.userId, user.id),
            eq(favoriteStations.wigosId, body.wigosId)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        await db.delete(favoriteStations).where(eq(favoriteStations.id, existing[0].id));
        return NextResponse.json({ favorited: false });
      }

      const inserted = await db
        .insert(favoriteStations)
        .values({
          userId: user.id,
          wigosId: body.wigosId,
          stationName: body.stationName.slice(0, 100),
        })
        .returning();
      return NextResponse.json({ favorited: true, favoriteStation: inserted[0] }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/user/preferences error:', error);
    return NextResponse.json({ error: 'Failed to save item.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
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
      decoded.name
    );
    const adminDenied = requireAdminResponse(user, decoded);
    if (adminDenied) return adminDenied;
    const { searchParams } = new URL(req.url);
    const locationId = Number(searchParams.get('locationId'));
    if (!Number.isFinite(locationId)) {
      return NextResponse.json({ error: 'Invalid locationId.' }, { status: 400 });
    }
    await db
      .delete(savedLocations)
      .where(and(eq(savedLocations.id, locationId), eq(savedLocations.userId, user.id)));

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /api/user/preferences error:', error);
    return NextResponse.json({ error: 'Failed to remove saved location.' }, { status: 500 });
  }
}
