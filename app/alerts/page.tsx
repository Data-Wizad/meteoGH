'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Info, Lock, LogIn, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card, Input, SelectField } from '@/components/ui/primitives.tsx';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';
import type { WeatherAlertItem } from '@/lib/weather/types.ts';

interface AlertsResponse {
  officialGmetAlerts: WeatherAlertItem[];
  informationalAdvisories: WeatherAlertItem[];
}

export default function WeatherAlertsPage() {
  const { user, isAdmin, getIdToken, mfaSessionToken, setMfaChallengeOpen } =
    useWeatherApp();
  const queryClient = useQueryClient();
  const [severityFilter, setSeverityFilter] = useState('all');
  const [showPublishForm, setShowPublishForm] = useState(false);

  const [title, setTitle] = useState('');
  const [hazardType, setHazardType] = useState('heavy_rainfall');
  const [severity, setSeverity] = useState('advisory');
  const [selectedRegion, setSelectedRegion] = useState(GHANA_16_REGIONS[0].name);
  const [description, setDescription] = useState('');
  const [recommendedAction, setRecommendedAction] = useState('');
  const [validHours, setValidHours] = useState('24');

  const { data, isLoading, isError, error, refetch } = useQuery<AlertsResponse>({
    queryKey: ['weather-alerts'],
    queryFn: async () => {
      const res = await fetch('/api/weather/alerts');
      if (!res.ok) throw new Error('Failed to load weather alerts');
      return res.json();
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in first');
      const res = await fetch('/api/weather/alerts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(mfaSessionToken ? { 'X-MFA-Session': mfaSessionToken } : {}),
        },
        body: JSON.stringify({
          title,
          hazardType,
          severity,
          affectedRegions: [selectedRegion],
          description,
          recommendedAction,
          validHours: Number(validHours),
        }),
      });
      const json = await res.json();
      if (res.status === 403 && json.code === 'MFA_REQUIRED') {
        setMfaChallengeOpen(true);
      }
      if (!res.ok) throw new Error(json.error || 'Failed to publish alert');
      return json;
    },
    onSuccess: () => {
      toast.success('Advisory published to Cloud SQL alert ledger');
      setTitle('');
      setDescription('');
      setRecommendedAction('');
      setShowPublishForm(false);
      queryClient.invalidateQueries({ queryKey: ['weather-alerts'] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to publish alert');
    },
  });

  const officialAlerts = useMemo(() => {
    const list = data?.officialGmetAlerts ?? [];
    return severityFilter === 'all'
      ? list
      : list.filter((a) => a.severity.toLowerCase() === severityFilter.toLowerCase());
  }, [data?.officialGmetAlerts, severityFilter]);

  const advisories = useMemo(() => {
    const list = data?.informationalAdvisories ?? [];
    return severityFilter === 'all'
      ? list
      : list.filter((a) => a.severity.toLowerCase() === severityFilter.toLowerCase());
  }, [data?.informationalAdvisories, severityFilter]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Weather Warning & Advisory Center
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Verified Ghana Meteorological Agency (GMet) warnings are strictly separated from
            independently generated informational threshold advisories.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <SelectField
            aria-label="Filter alerts by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="all">All Severities</option>
            <option value="emergency">Emergency</option>
            <option value="warning">Warning</option>
            <option value="watch">Watch</option>
            <option value="advisory">Advisory</option>
          </SelectField>

          {!user ? (
            <Link
              href="/login?next=/alerts"
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-[#0B2545] px-3 text-xs font-medium text-white whitespace-nowrap hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" />
              Sign In
            </Link>
          ) : isAdmin ? (
            <Button size="sm" onClick={() => setShowPublishForm((prev) => !prev)}>
              <Plus className="h-4 w-4" />
              Publish Advisory
            </Button>
          ) : (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <Lock className="h-3.5 w-3.5" />
              Read-Only Viewer
            </span>
          )}
        </div>
      </div>

      {isError && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>
              {error instanceof Error ? error.message : 'Unable to retrieve weather alerts right now.'}
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Alerts
          </Button>
        </Card>
      )}

      {/* Authenticated Administrator Alert / Advisory Form */}
      {showPublishForm && user && isAdmin && (
        <Card className="p-6">
          <h2 className="font-display text-base font-semibold">
            Publish Meteorological Advisory
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Non-`.gov.gh` accounts are automatically labeled as Informational Advisories to preserve
            official GMet warning integrity.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              publishMutation.mutate();
            }}
            className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Alert Headline</label>
              <Input
                required
                minLength={5}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Localized Heavy Convective Rainfall Expected Across Coastal Belt"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Hazard Type</label>
              <SelectField
                value={hazardType}
                onChange={(e) => setHazardType(e.target.value)}
                className="w-full"
              >
                <option value="heavy_rainfall">Heavy Rainfall</option>
                <option value="thunderstorm">Thunderstorm</option>
                <option value="flood">Flood Hazard</option>
                <option value="strong_wind">Strong Winds</option>
                <option value="heat">Heat Stress</option>
                <option value="harmattan_dust">Harmattan Dust Haze</option>
              </SelectField>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Severity Level</label>
              <SelectField
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-full"
              >
                <option value="advisory">Advisory</option>
                <option value="watch">Watch</option>
                <option value="warning">Warning</option>
                <option value="emergency">Emergency</option>
              </SelectField>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Affected Region</label>
              <SelectField
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value)}
                className="w-full"
              >
                {GHANA_16_REGIONS.map((r) => (
                  <option key={r.isoCode} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </SelectField>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Validity (Hours)</label>
              <Input
                type="number"
                min={1}
                max={168}
                value={validHours}
                onChange={(e) => setValidHours(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Meteorological Description</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detail observed conditions, expected intensity, and timing..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Recommended Public Action</label>
              <Input
                value={recommendedAction}
                onChange={(e) => setRecommendedAction(e.target.value)}
                placeholder="e.g., Avoid crossing flooded culverts and monitor GMet bulletins"
              />
            </div>

            <div className="flex items-center gap-2 sm:col-span-2">
              <Button type="submit" disabled={publishMutation.isPending}>
                {publishMutation.isPending ? 'Publishing...' : 'Publish to Alert Center'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPublishForm(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Section 1: Verified Official GMet Warnings */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-rose-600 dark:text-rose-400" />
          <h2 className="font-display text-lg font-semibold">
            Verified Official GMet Warnings
          </h2>
        </div>

        {isLoading ? (
          <Card className="h-32 animate-pulse p-6" />
        ) : officialAlerts.length === 0 ? (
          <Card className="flex items-center gap-3 p-6 text-sm text-slate-600 dark:text-slate-300">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              No verified official Ghana Meteorological Agency (GMet) severe weather warnings are
              currently active in the verified warning ledger.
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {officialAlerts.map((alert) => (
              <Card key={alert.id} className="p-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold uppercase text-rose-600 dark:text-rose-400">
                    {alert.severity} · {alert.hazardType.replace('_', ' ')}
                  </span>
                  <span className="font-mono text-slate-500">{alert.alertCode}</span>
                </div>
                <h3 className="mt-2 font-display text-base font-bold">{alert.title}</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  {alert.description}
                </p>
                <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <div>
                    <strong>Affected:</strong> {alert.affectedRegions.join(', ')}
                  </div>
                  <div>
                    <strong>Authority:</strong> {alert.issuingAuthority}
                  </div>
                  <div className="font-mono tabular-nums">
                    Issued: {new Date(alert.issuedAt).toUTCString().slice(0, 22)} · Expires:{' '}
                    {new Date(alert.expiresAt).toUTCString().slice(0, 22)}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Independently Generated Informational Advisories */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Info className="h-5 w-5 text-amber-600 dark:text-amber-400" />
          <h2 className="font-display text-lg font-semibold">
            Informational Threshold & Operator Advisories
          </h2>
        </div>

        {advisories.length === 0 ? (
          <Card className="p-6 text-sm text-slate-500 dark:text-slate-400">
            No informational threshold advisories triggered by current SYNOP observations.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {advisories.map((adv) => (
              <Card key={adv.id} className="p-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold uppercase text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {adv.severity} · {adv.hazardType.replace('_', ' ')}
                  </span>
                  <span className="font-mono text-slate-500">{adv.alertCode}</span>
                </div>
                <h3 className="mt-2 font-display text-base font-bold">{adv.title}</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  {adv.description}
                </p>
                <p className="mt-2 text-xs text-slate-700 dark:text-slate-200">
                  <strong>Action:</strong> {adv.recommendedAction}
                </p>
                <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 space-y-1">
                  <div>
                    <strong>Regions:</strong> {adv.affectedRegions.join(', ')}
                  </div>
                  <div>
                    <strong>Source:</strong> {adv.issuingAuthority}
                  </div>
                  <div className="font-mono tabular-nums">
                    Valid: {new Date(adv.validFrom).toUTCString().slice(5, 22)} –{' '}
                    {new Date(adv.expiresAt).toUTCString().slice(5, 22)}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
