'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Globe,
  Lock,
  LogIn,
  Pencil,
  Plus,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useWeatherApp, type UserProfileSnapshot } from '@/components/providers/app-providers.tsx';
import { Button, Card, Input, SelectField } from '@/components/ui/primitives.tsx';
import { PROFILE_TIERS } from '@/lib/security/usage-profile.ts';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';

interface AdminStationRow {
  id: number;
  wigosId: string;
  name: string;
  regionName: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  status: string;
  isActive: boolean;
}

interface AdminAlertRow {
  id: number;
  alertCode: string;
  title: string;
  hazardType: string;
  severity: string;
  affectedRegions: string[];
  description: string;
  recommendedAction: string;
  issuingAuthority: string;
  isOfficialGmet: boolean;
  isActive: boolean;
  expiresAt: string;
}

interface AdminRegionRow {
  id: number;
  isoCode: string;
  name: string;
  capital: string;
  zone: string;
  centroidLat: number;
  centroidLon: number;
  areaSqKm: number | null;
}

interface AdminDatabasePayload {
  stations: AdminStationRow[];
  alerts: AdminAlertRow[];
  regions: AdminRegionRow[];
  users: UserProfileSnapshot[];
}

export default function AdminDatabasePage() {
  const {
    user,
    isAdmin,
    authLoading,
    getIdToken,
    mfaSessionToken,
    mfaVerified,
    setMfaChallengeOpen,
  } = useWeatherApp();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'stations' | 'alerts' | 'regions' | 'users'>('stations');

  // Add new station state
  const [newWigosId, setNewWigosId] = useState('');
  const [newStationName, setNewStationName] = useState('');
  const [newStationRegion, setNewStationRegion] = useState(GHANA_16_REGIONS[0].name);
  const [newLat, setNewLat] = useState('5.6037');
  const [newLon, setNewLon] = useState('-0.187');
  const [newElev, setNewElev] = useState('68');
  const [newStatus, setNewStatus] = useState('operational');

  // Inline edit station state
  const [editingStation, setEditingStation] = useState<AdminStationRow | null>(null);
  const [editingAlert, setEditingAlert] = useState<AdminAlertRow | null>(null);
  const [editingRegion, setEditingRegion] = useState<AdminRegionRow | null>(null);

  const { data, isLoading, error } = useQuery<AdminDatabasePayload>({
    queryKey: ['admin-database-records', user?.uid, isAdmin],
    enabled: Boolean(user && isAdmin),
    queryFn: async () => {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required');
      const res = await fetch('/api/admin/database', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load database tables');
      return json;
    },
  });

  const adminRequest = async (
    method: 'POST' | 'PATCH' | 'DELETE',
    url: string,
    payload?: Record<string, unknown>
  ) => {
    const token = await getIdToken();
    if (!token) throw new Error('Please sign in first.');
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(mfaSessionToken ? { 'X-MFA-Session': mfaSessionToken } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const json = await res.json();
    if (res.status === 403 && json.code === 'MFA_REQUIRED') {
      setMfaChallengeOpen(true);
    }
    if (!res.ok) throw new Error(json.error || 'Database operation failed');
    return json;
  };

  const createStationMutation = useMutation({
    mutationFn: () =>
      adminRequest('POST', '/api/admin/database', {
        entity: 'station',
        wigosId: newWigosId,
        name: newStationName,
        regionName: newStationRegion,
        latitude: Number(newLat),
        longitude: Number(newLon),
        elevationM: newElev ? Number(newElev) : null,
        status: newStatus,
      }),
    onSuccess: () => {
      toast.success('Station created in Cloud SQL');
      setNewWigosId('');
      setNewStationName('');
      queryClient.invalidateQueries({ queryKey: ['admin-database-records'] });
      queryClient.invalidateQueries({ queryKey: ['stations-directory'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Unable to create station'),
  });

  const updateEntityMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      adminRequest('PATCH', '/api/admin/database', payload),
    onSuccess: () => {
      toast.success('Database record updated');
      setEditingStation(null);
      setEditingAlert(null);
      setEditingRegion(null);
      queryClient.invalidateQueries({ queryKey: ['admin-database-records'] });
      queryClient.invalidateQueries({ queryKey: ['stations-directory'] });
      queryClient.invalidateQueries({ queryKey: ['weather-alerts'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  });

  const deleteEntityMutation = useMutation({
    mutationFn: ({ entity, id }: { entity: 'station' | 'alert'; id: number }) =>
      adminRequest('DELETE', `/api/admin/database?entity=${entity}&id=${id}`),
    onSuccess: () => {
      toast.success('Database record deleted');
      queryClient.invalidateQueries({ queryKey: ['admin-database-records'] });
      queryClient.invalidateQueries({ queryKey: ['stations-directory'] });
      queryClient.invalidateQueries({ queryKey: ['weather-alerts'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Delete failed'),
  });

  if (authLoading) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-6">
        <Card className="h-44 animate-pulse p-8" />
      </div>
    );
  }

  // Strictly block non-admin & signed-out users from Database Studio
  if (!user || !isAdmin) {
    return (
      <div className="mx-auto max-w-[960px] space-y-6 py-4">
        <Card className="p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <Lock className="h-6 w-6" />
            </div>
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Restricted Database Administration
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight">
                Administrator Access Required
              </h1>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {user
                  ? `You are signed in as ${user.email} with Standard User (Read-Only) permissions. Only the designated administrator account can view the database editor or modify weather stations, alerts, regional metadata, and user roles.`
                  : 'Sign in with the designated administrator Google account to create, edit, or delete persisted Cloud SQL meteorological records.'}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {!user ? (
                  <Link
                    href="/login?next=/admin"
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B2545] px-4 text-sm font-medium text-white hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign In with Google
                  </Link>
                ) : (
                  <Link
                    href="/profile"
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0B2545] px-4 text-sm font-medium text-white hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Open Your Usage Profile & MFA
                  </Link>
                )}
                <Link
                  href="/stations"
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  View Public Stations (Read-Only)
                </Link>
              </div>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B2545] dark:text-sky-400">
            <Database className="h-3.5 w-3.5" />
            Administrator Database Studio · Cloud SQL PostgreSQL
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
            Database Content Administration
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Signed in as administrator <span className="font-medium text-slate-800 dark:text-slate-200">{user.email}</span>. All mutations are verified server-side and logged.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!mfaVerified && (
            <Button size="sm" onClick={() => setMfaChallengeOpen(true)}>
              <ShieldAlert className="h-4 w-4" />
              Verify MFA to Edit
            </Button>
          )}
          <Link
            href="/profile"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            MFA & Security Center
          </Link>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Weather Stations</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
            {data?.stations.length ?? '—'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stored Alerts</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
            {data?.alerts.length ?? '—'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Ghana Regions</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
            {data?.regions.length ?? '—'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Registered Accounts</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
            {data?.users.length ?? '—'}
          </div>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Admin database tables"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800"
      >
        {[
          { id: 'stations', label: 'Weather Stations', icon: Radio },
          { id: 'alerts', label: 'Weather Alerts', icon: AlertTriangle },
          { id: 'regions', label: '16 Regions', icon: Globe },
          { id: 'users', label: 'Users & Roles', icon: Users },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#0B2545] text-white dark:bg-sky-600'
                  : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {error && (
        <Card className="border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          {error instanceof Error ? error.message : 'Unable to load database tables.'}
        </Card>
      )}

      {isLoading ? (
        <Card className="h-64 animate-pulse p-6" />
      ) : (
        <>
          {/* Tab 1: Weather Stations */}
          {tab === 'stations' && (
            <div className="space-y-6">
              <Card className="p-6">
                <h2 className="font-display text-base font-semibold">Add GMet / SYNOP Station</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createStationMutation.mutate();
                  }}
                  className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-7"
                >
                  <Input
                    required
                    placeholder="WIGOS ID (e.g. 0-288-0-99001)"
                    value={newWigosId}
                    onChange={(e) => setNewWigosId(e.target.value)}
                  />
                  <Input
                    required
                    placeholder="Station Name"
                    value={newStationName}
                    onChange={(e) => setNewStationName(e.target.value)}
                  />
                  <SelectField
                    aria-label="New station region"
                    value={newStationRegion}
                    onChange={(e) => setNewStationRegion(e.target.value)}
                  >
                    {GHANA_16_REGIONS.map((r) => (
                      <option key={r.isoCode} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </SelectField>
                  <Input
                    required
                    type="number"
                    step="0.0001"
                    placeholder="Latitude"
                    value={newLat}
                    onChange={(e) => setNewLat(e.target.value)}
                  />
                  <Input
                    required
                    type="number"
                    step="0.0001"
                    placeholder="Longitude"
                    value={newLon}
                    onChange={(e) => setNewLon(e.target.value)}
                  />
                  <SelectField
                    aria-label="New station status"
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                  >
                    <option value="operational">Operational</option>
                    <option value="standBy">Standby</option>
                    <option value="closed">Closed</option>
                  </SelectField>
                  <Button type="submit" disabled={createStationMutation.isPending}>
                    <Plus className="h-4 w-4" />
                    Add Station
                  </Button>
                </form>
              </Card>

              {editingStation && (
                <Card className="border-sky-300 p-6 dark:border-sky-700">
                  <h3 className="font-display text-base font-semibold">
                    Edit Station: {editingStation.wigosId}
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      value={editingStation.name}
                      onChange={(e) =>
                        setEditingStation({ ...editingStation, name: e.target.value })
                      }
                      placeholder="Station Name"
                    />
                    <SelectField
                      aria-label="Edit station region"
                      value={editingStation.regionName}
                      onChange={(e) =>
                        setEditingStation({ ...editingStation, regionName: e.target.value })
                      }
                    >
                      {GHANA_16_REGIONS.map((r) => (
                        <option key={r.isoCode} value={r.name}>
                          {r.name}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      aria-label="Edit station status"
                      value={editingStation.status}
                      onChange={(e) =>
                        setEditingStation({ ...editingStation, status: e.target.value })
                      }
                    >
                      <option value="operational">Operational</option>
                      <option value="standBy">Standby</option>
                      <option value="closed">Closed</option>
                    </SelectField>
                    <Input
                      type="number"
                      step="0.0001"
                      value={editingStation.latitude}
                      onChange={(e) =>
                        setEditingStation({
                          ...editingStation,
                          latitude: Number(e.target.value),
                        })
                      }
                    />
                    <Input
                      type="number"
                      step="0.0001"
                      value={editingStation.longitude}
                      onChange={(e) =>
                        setEditingStation({
                          ...editingStation,
                          longitude: Number(e.target.value),
                        })
                      }
                    />
                    <SelectField
                      aria-label="Edit station active flag"
                      value={editingStation.isActive ? 'true' : 'false'}
                      onChange={(e) =>
                        setEditingStation({
                          ...editingStation,
                          isActive: e.target.value === 'true',
                        })
                      }
                    >
                      <option value="true">Active in Directory</option>
                      <option value="false">Hidden / Inactive</option>
                    </SelectField>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Button
                      onClick={() =>
                        updateEntityMutation.mutate({
                          entity: 'station',
                          id: editingStation.id,
                          name: editingStation.name,
                          regionName: editingStation.regionName,
                          latitude: editingStation.latitude,
                          longitude: editingStation.longitude,
                          status: editingStation.status,
                          isActive: editingStation.isActive,
                        })
                      }
                      disabled={updateEntityMutation.isPending}
                    >
                      Save Station Changes
                    </Button>
                    <Button variant="outline" onClick={() => setEditingStation(null)}>
                      Cancel
                    </Button>
                  </div>
                </Card>
              )}

              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Station</th>
                        <th className="px-4 py-3 font-semibold">WIGOS ID</th>
                        <th className="px-4 py-3 font-semibold">Region</th>
                        <th className="px-4 py-3 font-semibold">Coordinates</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(data?.stations ?? []).map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                          <td className="px-4 py-3 font-medium">
                            {st.name}{' '}
                            {!st.isActive && (
                              <span className="ml-1 text-[11px] text-amber-600">(Inactive)</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-500">{st.wigosId}</td>
                          <td className="px-4 py-3">{st.regionName}</td>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            {st.latitude.toFixed(3)}°, {st.longitude.toFixed(3)}°
                          </td>
                          <td className="px-4 py-3 capitalize">{st.status}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Edit station ${st.name}`}
                                onClick={() => setEditingStation(st)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Delete station ${st.name}`}
                                onClick={() =>
                                  deleteEntityMutation.mutate({ entity: 'station', id: st.id })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* Tab 2: Weather Alerts */}
          {tab === 'alerts' && (
            <div className="space-y-6">
              {editingAlert && (
                <Card className="border-sky-300 p-6 dark:border-sky-700">
                  <h3 className="font-display text-base font-semibold">
                    Edit Alert: {editingAlert.alertCode}
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      value={editingAlert.title}
                      onChange={(e) =>
                        setEditingAlert({ ...editingAlert, title: e.target.value })
                      }
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <SelectField
                        aria-label="Edit alert severity"
                        value={editingAlert.severity}
                        onChange={(e) =>
                          setEditingAlert({ ...editingAlert, severity: e.target.value })
                        }
                      >
                        <option value="advisory">Advisory</option>
                        <option value="watch">Watch</option>
                        <option value="warning">Warning</option>
                        <option value="emergency">Emergency</option>
                      </SelectField>
                      <SelectField
                        aria-label="Edit alert official flag"
                        value={editingAlert.isOfficialGmet ? 'true' : 'false'}
                        onChange={(e) =>
                          setEditingAlert({
                            ...editingAlert,
                            isOfficialGmet: e.target.value === 'true',
                          })
                        }
                      >
                        <option value="true">Official GMet Warning</option>
                        <option value="false">Informational Advisory</option>
                      </SelectField>
                    </div>
                    <textarea
                      rows={3}
                      value={editingAlert.description}
                      onChange={(e) =>
                        setEditingAlert({ ...editingAlert, description: e.target.value })
                      }
                      className="sm:col-span-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Button
                      onClick={() =>
                        updateEntityMutation.mutate({
                          entity: 'alert',
                          id: editingAlert.id,
                          title: editingAlert.title,
                          severity: editingAlert.severity,
                          description: editingAlert.description,
                          isOfficialGmet: editingAlert.isOfficialGmet,
                          isActive: editingAlert.isActive,
                        })
                      }
                    >
                      Save Alert Changes
                    </Button>
                    <Button variant="outline" onClick={() => setEditingAlert(null)}>
                      Cancel
                    </Button>
                  </div>
                </Card>
              )}

              <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <span className="text-sm font-semibold">Persisted Alert Ledger</span>
                  <Link
                    href="/alerts"
                    className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
                  >
                    + Publish New Alert in Warning Center
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Code</th>
                        <th className="px-4 py-3 font-semibold">Title</th>
                        <th className="px-4 py-3 font-semibold">Severity</th>
                        <th className="px-4 py-3 font-semibold">Type</th>
                        <th className="px-4 py-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(data?.alerts ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                            No custom alerts currently persisted in Cloud SQL.
                          </td>
                        </tr>
                      ) : (
                        (data?.alerts ?? []).map((al) => (
                          <tr key={al.id}>
                            <td className="px-4 py-3 font-mono">{al.alertCode}</td>
                            <td className="px-4 py-3 font-medium">{al.title}</td>
                            <td className="px-4 py-3 capitalize">{al.severity}</td>
                            <td className="px-4 py-3">
                              {al.isOfficialGmet ? 'Official GMet' : 'Informational'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Edit alert ${al.alertCode}`}
                                  onClick={() => setEditingAlert(al)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Delete alert ${al.alertCode}`}
                                  onClick={() =>
                                    deleteEntityMutation.mutate({ entity: 'alert', id: al.id })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* Tab 3: Ghana 16 Regions */}
          {tab === 'regions' && (
            <div className="space-y-6">
              {editingRegion && (
                <Card className="border-sky-300 p-6 dark:border-sky-700">
                  <h3 className="font-display text-base font-semibold">
                    Edit Region: {editingRegion.name}
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      value={editingRegion.capital}
                      onChange={(e) =>
                        setEditingRegion({ ...editingRegion, capital: e.target.value })
                      }
                      placeholder="Regional Capital"
                    />
                    <Input
                      value={editingRegion.zone}
                      onChange={(e) =>
                        setEditingRegion({ ...editingRegion, zone: e.target.value })
                      }
                      placeholder="Ecological Zone"
                    />
                    <Input
                      type="number"
                      value={editingRegion.areaSqKm ?? ''}
                      onChange={(e) =>
                        setEditingRegion({
                          ...editingRegion,
                          areaSqKm: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      placeholder="Area (sq km)"
                    />
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Button
                      onClick={() =>
                        updateEntityMutation.mutate({
                          entity: 'region',
                          id: editingRegion.id,
                          capital: editingRegion.capital,
                          zone: editingRegion.zone,
                          areaSqKm: editingRegion.areaSqKm,
                        })
                      }
                    >
                      Save Region Changes
                    </Button>
                    <Button variant="outline" onClick={() => setEditingRegion(null)}>
                      Cancel
                    </Button>
                  </div>
                </Card>
              )}

              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-3 font-semibold">ISO</th>
                        <th className="px-4 py-3 font-semibold">Region Name</th>
                        <th className="px-4 py-3 font-semibold">Capital</th>
                        <th className="px-4 py-3 font-semibold">Climate Zone</th>
                        <th className="px-4 py-3 text-right font-semibold">Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(data?.regions ?? []).map((reg) => (
                        <tr key={reg.id}>
                          <td className="px-4 py-3 font-mono text-slate-500">{reg.isoCode}</td>
                          <td className="px-4 py-3 font-medium">{reg.name}</td>
                          <td className="px-4 py-3">{reg.capital}</td>
                          <td className="px-4 py-3">{reg.zone}</td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Edit region ${reg.name}`}
                              onClick={() => setEditingRegion(reg)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* Tab 4: Users & Roles */}
          {tab === 'users' && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Account</th>
                      <th className="px-4 py-3 font-semibold">MFA</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Usage Tier</th>
                      <th className="px-4 py-3 font-semibold">Daily Quota</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(data?.users ?? []).map((usr) => (
                      <tr key={usr.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium">{usr.displayName || 'Google User'}</div>
                          <div className="text-slate-500">{usr.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          {usr.mfaEnabled ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" /> TOTP Active
                            </span>
                          ) : (
                            <span className="text-slate-400">Single-Factor</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <SelectField
                            aria-label={`Role for ${usr.email}`}
                            value={usr.role}
                            onChange={(e) =>
                              updateEntityMutation.mutate({
                                entity: 'user',
                                id: usr.id,
                                role: e.target.value,
                                profileTier: usr.profileTier,
                              })
                            }
                          >
                            <option value="user">Standard User (Read-Only)</option>
                            <option value="admin">Administrator (Full Edit)</option>
                          </SelectField>
                        </td>
                        <td className="px-4 py-3">
                          <SelectField
                            aria-label={`Usage tier for ${usr.email}`}
                            value={usr.profileTier}
                            onChange={(e) =>
                              updateEntityMutation.mutate({
                                entity: 'user',
                                id: usr.id,
                                role: usr.role,
                                profileTier: e.target.value,
                              })
                            }
                          >
                            {PROFILE_TIERS.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </SelectField>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {usr.dailyQueryQuota}/day
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
