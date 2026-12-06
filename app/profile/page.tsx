'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import {
  useWeatherApp,
  type UserProfileSnapshot,
} from '@/components/providers/app-providers.tsx';
import { Button, Card, Input, SelectField } from '@/components/ui/primitives.tsx';
import {
  PROFILE_TIERS,
  resolveProfileTier,
  type ProfileTierId,
} from '@/lib/security/usage-profile.ts';
import { sanitizeDownloadFilename } from '@/lib/security/sanitize.ts';
import { downloadCsvFile } from '@/lib/weather/download.ts';
import { GHANA_16_REGIONS, GMET_WIS2_CATALOG_FALLBACK } from '@/lib/weather/ghana-data.ts';

interface UsageAnalyticsPayload {
  todayCount: number;
  total7Days: number;
  byCategory: Record<string, number>;
  dailySeries: Array<{ date: string; telemetry: number; security: number; total: number }>;
  recentEvents: Array<{
    id: number;
    eventType: string;
    category: string;
    regionName: string | null;
    detail: string;
    mfaVerified: boolean;
    ipAddress: string | null;
    createdAt: string | null;
  }>;
  remainingRecoveryCount: number;
  remainingRecoveryHints: string[];
  activeSessions: Array<{
    sessionId: string;
    deviceLabel: string;
    ipAddress: string | null;
    mfaMethod: string;
    expiresAt: string;
    lastActiveAt: string | null;
    createdAt: string | null;
  }>;
}

interface ProfileApiResponse {
  profile: UserProfileSnapshot;
  analytics: UsageAnalyticsPayload;
  mfaStatus: {
    mfaEnabled: boolean;
    mfaMethod: string;
    currentSessionVerified: boolean;
    currentSessionId: string | null;
  };
}

export default function UsageProfileAndMfaPage() {
  const {
    user,
    userProfile,
    isAdmin,
    setUserProfile,
    signInWithGoogle,
    getIdToken,
    mfaSessionToken,
    mfaVerified,
    setMfaSessionToken,
    setMfaChallengeOpen,
    lockMfaSession,
    setUnitSystem,
    setTheme,
    setSupplementaryProvider,
  } = useWeatherApp();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'profile' | 'mfa' | 'analytics'>('profile');

  // Usage profile form draft overrides (avoids useEffect setState cascading renders)
  interface ProfileFormDraft {
    displayName: string;
    organization: string;
    jobTitle: string;
    profileTier: ProfileTierId;
    primaryRegion: string;
    primaryStationId: string;
    preferredProvider: string;
    unitPref: string;
    themePref: string;
    heatThreshold: string;
    rainThreshold: string;
    dustThreshold: string;
  }
  const [draft, setDraft] = useState<Partial<ProfileFormDraft>>({});

  // MFA Enrollment & Management state
  const [enrollData, setEnrollData] = useState<{
    secret: string;
    otpAuthUri: string;
    qrDataUrl: string;
  } | null>(null);
  const [enrollCode, setEnrollCode] = useState('');
  const [revealedRecoveryCodes, setRevealedRecoveryCodes] = useState<string[] | null>(null);
  const [regenCode, setRegenCode] = useState('');
  const [disableCode, setDisableCode] = useState('');

  const { data, isLoading, refetch } = useQuery<ProfileApiResponse>({
    queryKey: ['user-usage-profile', user?.uid, mfaSessionToken],
    enabled: Boolean(user),
    queryFn: async () => {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required');
      const res = await fetch('/api/user/profile', {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(mfaSessionToken ? { 'X-MFA-Session': mfaSessionToken } : {}),
        },
      });
      if (!res.ok) throw new Error('Failed to load usage profile');
      const json = (await res.json()) as ProfileApiResponse;
      setUserProfile(json.profile);
      return json;
    },
  });

  const serverProfile = data?.profile ?? userProfile;
  const displayName = draft.displayName ?? (serverProfile?.displayName || '');
  const organization = draft.organization ?? (serverProfile?.organization || '');
  const jobTitle = draft.jobTitle ?? (serverProfile?.jobTitle || '');
  const profileTier = draft.profileTier ?? resolveProfileTier(serverProfile?.profileTier).id;
  const primaryRegion = draft.primaryRegion ?? (serverProfile?.primaryRegion || GHANA_16_REGIONS[0].name);
  const primaryStationId = draft.primaryStationId ?? (serverProfile?.primaryStationId || '');
  const preferredProvider = draft.preferredProvider ?? (serverProfile?.preferredProvider || 'auto');
  const unitPref = draft.unitPref ?? (serverProfile?.unitSystem || 'metric');
  const themePref = draft.themePref ?? (serverProfile?.theme || 'light');
  const heatThreshold = draft.heatThreshold ?? String(serverProfile?.heatAlertThresholdC ?? 35);
  const rainThreshold = draft.rainThreshold ?? String(serverProfile?.rainAlertThresholdMm ?? 15);
  const dustThreshold = draft.dustThreshold ?? String(serverProfile?.dustAlertThresholdUgM3 ?? 100);

  const setDisplayName = (v: string) => setDraft((prev) => ({ ...prev, displayName: v }));
  const setOrganization = (v: string) => setDraft((prev) => ({ ...prev, organization: v }));
  const setJobTitle = (v: string) => setDraft((prev) => ({ ...prev, jobTitle: v }));
  const setProfileTier = (v: ProfileTierId) => setDraft((prev) => ({ ...prev, profileTier: v }));
  const setPrimaryRegion = (v: string) => setDraft((prev) => ({ ...prev, primaryRegion: v }));
  const setPrimaryStationId = (v: string) => setDraft((prev) => ({ ...prev, primaryStationId: v }));
  const setPreferredProvider = (v: string) => setDraft((prev) => ({ ...prev, preferredProvider: v }));
  const setUnitPref = (v: string) => setDraft((prev) => ({ ...prev, unitPref: v }));
  const setThemePref = (v: string) => setDraft((prev) => ({ ...prev, themePref: v }));
  const setHeatThreshold = (v: string) => setDraft((prev) => ({ ...prev, heatThreshold: v }));
  const setRainThreshold = (v: string) => setDraft((prev) => ({ ...prev, rainThreshold: v }));
  const setDustThreshold = (v: string) => setDraft((prev) => ({ ...prev, dustThreshold: v }));

  const saveProfileMutation = useMutation({
    mutationFn: async () => {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in first');
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(mfaSessionToken ? { 'X-MFA-Session': mfaSessionToken } : {}),
        },
        body: JSON.stringify({
          displayName,
          organization,
          jobTitle,
          profileTier,
          primaryRegion,
          primaryStationId: primaryStationId || null,
          preferredProvider,
          unitSystem: unitPref,
          theme: themePref,
          heatAlertThresholdC: Number(heatThreshold),
          rainAlertThresholdMm: Number(rainThreshold),
          dustAlertThresholdUgM3: Number(dustThreshold),
        }),
      });
      const json = await res.json();
      if (res.status === 403 && json.code === 'MFA_REQUIRED') {
        setMfaChallengeOpen(true);
      }
      if (!res.ok) throw new Error(json.error || 'Failed to update usage profile');
      return json as { profile: UserProfileSnapshot };
    },
    onSuccess: (json) => {
      setDraft({});
      setUserProfile(json.profile);
      setUnitSystem(json.profile.unitSystem === 'imperial' ? 'imperial' : 'metric');
      setTheme(json.profile.theme === 'dark' ? 'dark' : 'light');
      if (
        json.profile.preferredProvider === 'auto' ||
        json.profile.preferredProvider === 'open-meteo' ||
        json.profile.preferredProvider === 'met-no' ||
        json.profile.preferredProvider === 'wttr' ||
        json.profile.preferredProvider === '7timer' ||
        json.profile.preferredProvider === 'openweathermap'
      ) {
        setSupplementaryProvider(json.profile.preferredProvider);
      }
      queryClient.invalidateQueries({ queryKey: ['user-usage-profile'] });
      toast.success('Usage profile saved to Cloud SQL');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Unable to save profile');
    },
  });

  const mfaActionMutation = useMutation({
    mutationFn: async (payload: {
      action:
        | 'enroll_init'
        | 'enroll_verify'
        | 'regenerate_recovery'
        | 'revoke_session'
        | 'disable';
      code?: string;
      recoveryCode?: string;
      sessionId?: string;
    }) => {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required');
      const res = await fetch('/api/user/mfa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(mfaSessionToken ? { 'X-MFA-Session': mfaSessionToken } : {}),
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.status === 403 && json.code === 'MFA_REQUIRED') {
        setMfaChallengeOpen(true);
      }
      if (!res.ok) throw new Error(json.error || 'MFA request failed');
      return { action: payload.action, json };
    },
    onSuccess: ({ action, json }) => {
      if (action === 'enroll_init') {
        setEnrollData({
          secret: json.secret,
          otpAuthUri: json.otpAuthUri,
          qrDataUrl: json.qrDataUrl,
        });
        toast.info('Scan the QR code with your authenticator app and enter the 6-digit code');
      } else if (action === 'enroll_verify') {
        setEnrollData(null);
        setEnrollCode('');
        setMfaSessionToken(json.mfaSessionToken);
        if (json.profile) setUserProfile(json.profile);
        setRevealedRecoveryCodes(json.recoveryCodes || null);
        toast.success('Multi-factor authentication activated — store your backup recovery codes safely');
      } else if (action === 'regenerate_recovery') {
        setRegenCode('');
        setRevealedRecoveryCodes(json.recoveryCodes || null);
        toast.success('Generated 8 new single-use recovery backup codes');
      } else if (action === 'revoke_session') {
        toast.success('MFA session revoked');
      } else if (action === 'disable') {
        setDisableCode('');
        setMfaSessionToken(null);
        setRevealedRecoveryCodes(null);
        if (json.profile) setUserProfile(json.profile);
        toast.success('Multi-factor authentication disabled');
      }
      queryClient.invalidateQueries({ queryKey: ['user-usage-profile'] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'MFA operation failed');
    },
  });

  const downloadRecoveryCodes = (codes: string[]) => {
    const content = [
      'meteoGH — Ghana Meteorological Agency Platform',
      `Backup Recovery Codes for ${user?.email || 'Account'}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Each single-use code unlocks your account if your authenticator device is unavailable:',
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meteogh-recovery-codes-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard`);
    } catch {
      toast.error('Clipboard copy unavailable');
    }
  };

  const activeTierDef = resolveProfileTier(profileTier);
  const profile = data?.profile ?? userProfile;
  const analytics = data?.analytics;
  const quotaPct = profile
    ? Math.min(100, Math.round(((analytics?.todayCount ?? 0) / Math.max(1, profile.dailyQueryQuota)) * 100))
    : 0;

  // Signed-out overview
  if (!user) {
    return (
      <div className="mx-auto max-w-[1200px] space-y-6">
        <Card className="overflow-hidden border-0 bg-gradient-to-br from-[#081C3A] via-[#0E2F5E] to-[#15488A] p-6 text-white sm:p-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-200">
                <ShieldCheck className="h-4 w-4" />
                Account Security & Usage Profile
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Operational Usage Profile & Multi-Factor Authentication
              </h1>
              <p className="text-sm leading-relaxed text-sky-100/90">
                Sign in with your Google account to create your meteorological usage profile, set
                regional Ghana alert thresholds, enroll RFC 6238 TOTP authenticator MFA with
                single-use recovery codes, and inspect real-time telemetry quota usage.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                onClick={signInWithGoogle}
                variant="secondary"
                size="lg"
                className="font-semibold"
              >
                <LogIn className="h-4 w-4" />
                Sign in with Google
              </Button>
              <Link
                href="/login?next=/profile"
                className="inline-flex h-11 items-center rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20"
              >
                Open Login Page
              </Link>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PROFILE_TIERS.map((tier) => (
            <Card key={tier.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold">{tier.label}</h2>
                  <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                    {tier.dailyQueryQuota}/day
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {tier.description}
                </p>
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Focus: {tier.recommendedFocus}
              </div>
            </Card>
          ))}
        </div>

        <Card className="p-6">
          <h2 className="font-display text-base font-semibold">
            Multi-Factor Security Architecture
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-white">
                RFC 6238 TOTP Authenticator
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                6-digit rotating codes compatible with Google Authenticator, Authy, and Microsoft
                Authenticator, encrypted at rest with AES-256-GCM and replay-step locking.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-white">
                Single-Use Backup Recovery Codes
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                8 cryptographic recovery codes generated on enrollment and stored exclusively as
                salted scrypt hashes in Cloud SQL.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-white">
                Step-Up Sessions & Lockout Guard
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-400">
                Enforces 5-attempt brute-force lockout protection, revocable 12-hour trusted device
                sessions, and MFA gating for alert publishing and profile mutations.
              </p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Usage Profile & MFA Security Center
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Signed in as <span className="font-medium text-slate-800 dark:text-slate-200">{user.email}</span>
            {profile?.organization ? ` · ${profile.organization}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {profile?.mfaEnabled && !mfaVerified && (
            <Button onClick={() => setMfaChallengeOpen(true)} variant="default" size="sm">
              <Unlock className="h-3.5 w-3.5" />
              Verify MFA Session
            </Button>
          )}
          {profile?.mfaEnabled && mfaVerified && (
            <Button onClick={lockMfaSession} variant="outline" size="sm">
              <Lock className="h-3.5 w-3.5" />
              Lock MFA Session
            </Button>
          )}
          <Button onClick={() => refetch()} variant="outline" size="sm">
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Top Posture KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>MFA Security Posture</span>
            {profile?.mfaEnabled ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <div className="mt-2 font-display text-lg font-bold">
            {profile?.mfaEnabled ? 'MFA Enforced (TOTP)' : 'Single-Factor Only'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {profile?.mfaEnabled
              ? mfaVerified
                ? 'Step-up session unlocked for mutations'
                : 'Step-up verification required to edit profile'
              : 'Enable Authenticator MFA below to protect actions'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Operational Profile Tier</span>
            <Sliders className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 font-display text-lg font-bold">
            {resolveProfileTier(profile?.profileTier).label}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Focus: {profile?.primaryRegion || 'Greater Accra Region'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Daily Telemetry Quota</span>
            <Activity className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 font-mono text-lg font-bold tabular-nums">
            {analytics?.todayCount ?? 0} / {profile?.dailyQueryQuota ?? 500}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full bg-sky-600 transition-all dark:bg-sky-400"
              style={{ width: `${Math.max(4, quotaPct)}%` }}
            />
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Recovery Codes & Sessions</span>
            <KeyRound className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 font-mono text-lg font-bold tabular-nums">
            {analytics?.remainingRecoveryCount ?? 0} codes · {analytics?.activeSessions.length ?? 0} active
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {analytics?.total7Days ?? 0} logged operations in last 7 days
          </p>
        </Card>
      </section>

      {/* Step-up MFA Lock Banner if MFA enabled but current session not yet verified */}
      {profile?.mfaEnabled && !mfaVerified && (
        <Card className="flex flex-col justify-between gap-4 border-amber-300 bg-amber-50/70 p-4 sm:flex-row sm:items-center dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="text-xs text-amber-950 dark:text-amber-200">
            <span className="font-semibold">Step-Up Verification Required:</span> MFA is active on
            this account. Verify your 6-digit authenticator code or backup recovery code before
            editing profile settings or publishing advisories.
          </div>
          <Button size="sm" onClick={() => setMfaChallengeOpen(true)} className="shrink-0">
            <Unlock className="h-3.5 w-3.5" />
            Enter MFA Code
          </Button>
        </Card>
      )}

      {/* Section Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <Button
          variant={activeTab === 'profile' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('profile')}
        >
          <Sliders className="h-3.5 w-3.5" />
          Usage Profile & Thresholds
        </Button>
        <Button
          variant={activeTab === 'mfa' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('mfa')}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Multi-Factor Authentication (MFA)
        </Button>
        <Button
          variant={activeTab === 'analytics' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setActiveTab('analytics')}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Usage Analytics & Security Audit
        </Button>
      </div>

      {/* TAB 1: Usage Profile */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="p-6 lg:col-span-8 space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold">
                  Operational Identity & Meteorological Focus
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? "Configure your meteoGH usage tier, default monitoring region across Ghana's 16 regions, and custom meteorological hazard thresholds."
                    : 'Read-only view of your assigned meteorological tier and thresholds. Only the administrator can modify persisted database records.'}
                </p>
              </div>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Open Admin Database Studio
                </Link>
              )}
            </div>

            {!isAdmin && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Read-Only Account:</strong> Database edits are restricted to the
                  administrator. You can still configure multi-factor authentication on the MFA
                  Security tab and explore all weather telemetry.
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Display Name
                </label>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Full Name"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Organization / Institution
                </label>
                <Input
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="e.g., GMet, NADMO, University of Ghana"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Role / Department
                </label>
                <Input
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g., Synoptic Forecaster, Agronomist"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Usage Profile Tier
                </label>
                <SelectField
                  aria-label="Usage profile tier"
                  value={profileTier}
                  onChange={(e) => setProfileTier(e.target.value as ProfileTierId)}
                  className="w-full"
                >
                  {PROFILE_TIERS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} ({t.dailyQueryQuota}/day)
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Primary Monitoring Region
                </label>
                <SelectField
                  aria-label="Primary monitoring region"
                  value={primaryRegion}
                  onChange={(e) => setPrimaryRegion(e.target.value)}
                  className="w-full"
                >
                  {GHANA_16_REGIONS.map((r) => (
                    <option key={r.isoCode} value={r.name}>
                      {r.name} ({r.zone})
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Home GMet SYNOP Station
                </label>
                <SelectField
                  aria-label="Home GMet SYNOP station"
                  value={primaryStationId}
                  onChange={(e) => setPrimaryStationId(e.target.value)}
                  className="w-full"
                >
                  <option value="">Auto-select nearest via Haversine</option>
                  {GMET_WIS2_CATALOG_FALLBACK.map((s) => (
                    <option key={s.wigosId} value={s.wigosId}>
                      {s.name} — {s.regionName}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Preferred Forecast Provider
                </label>
                <SelectField
                  aria-label="Preferred forecast provider"
                  value={preferredProvider}
                  onChange={(e) => setPreferredProvider(e.target.value)}
                  className="w-full"
                >
                  <option value="auto">Auto (Multi-Provider Failover)</option>
                  <option value="open-meteo">Open-Meteo (ECMWF/GFS)</option>
                  <option value="met-no">MET Norway Locationforecast 2.0</option>
                  <option value="wttr">Wttr.in Global Weather JSON</option>
                  <option value="7timer">7Timer! (NOAA/GFS Key-Free)</option>
                </SelectField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Units
                  </label>
                  <SelectField
                    aria-label="Profile units"
                    value={unitPref}
                    onChange={(e) => setUnitPref(e.target.value)}
                    className="w-full"
                  >
                    <option value="metric">Metric (°C, km/h)</option>
                    <option value="imperial">Imperial (°F, mph)</option>
                  </SelectField>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Theme
                  </label>
                  <SelectField
                    aria-label="Profile theme"
                    value={themePref}
                    onChange={(e) => setThemePref(e.target.value)}
                    className="w-full"
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </SelectField>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Custom Meteorological Alert Thresholds</h3>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                    Heat Stress Trigger (°C)
                  </label>
                  <Input
                    type="number"
                    min={25}
                    max={50}
                    step={0.5}
                    value={heatThreshold}
                    onChange={(e) => setHeatThreshold(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                    Heavy Rain Trigger (mm)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={200}
                    step={1}
                    value={rainThreshold}
                    onChange={(e) => setRainThreshold(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-600 dark:text-slate-400">
                    Harmattan Dust Trigger (μg/m³)
                  </label>
                  <Input
                    type="number"
                    min={20}
                    max={1000}
                    step={5}
                    value={dustThreshold}
                    onChange={(e) => setDustThreshold(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              {isAdmin ? (
                <Button
                  onClick={() => saveProfileMutation.mutate()}
                  disabled={saveProfileMutation.isPending}
                >
                  {saveProfileMutation.isPending ? 'Saving...' : 'Save Usage Profile'}
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Lock className="h-3.5 w-3.5" />
                  Database editing locked (Admin only)
                </span>
              )}
            </div>
          </Card>

          <Card className="p-6 lg:col-span-4 space-y-4">
            <h2 className="font-display text-base font-semibold">Selected Tier Specification</h2>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-display text-base font-bold text-[#0B2545] dark:text-sky-400">
                {activeTierDef.label}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {activeTierDef.description}
              </p>
              <dl className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Daily Query Quota</dt>
                  <dd className="font-mono font-semibold tabular-nums">
                    {activeTierDef.dailyQueryQuota} / day
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Primary Region</dt>
                  <dd className="font-medium">{primaryRegion}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Recommended Datasets</dt>
                  <dd className="text-right font-medium max-w-[170px]">
                    {activeTierDef.recommendedFocus}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 text-xs space-y-2 dark:border-slate-800">
              <div className="font-semibold text-slate-900 dark:text-white">
                Account Verification Status
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Primary Login</span>
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  Google OAuth Verified
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Second Factor (TOTP)</span>
                <span
                  className={`font-medium ${
                    profile?.mfaEnabled
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {profile?.mfaEnabled ? 'Enrolled' : 'Not Configured'}
                </span>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: Multi-Factor Authentication */}
      {activeTab === 'mfa' && (
        <div className="space-y-6">
          {/* Newly Revealed Recovery Codes Callout (shown immediately after enrollment or rotation) */}
          {revealedRecoveryCodes && revealedRecoveryCodes.length > 0 && (
            <Card className="border-emerald-300 bg-emerald-50/70 p-6 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-emerald-950 dark:text-emerald-200">
                    <CheckCircle2 className="h-5 w-5" />
                    Save Your Single-Use Backup Recovery Codes
                  </h2>
                  <p className="mt-1 text-xs text-emerald-900/90 dark:text-emerald-300">
                    These codes are stored securely hashed on the server and will not be shown again
                    after you leave this page. Each code can be used once to unlock your account.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      copyText(revealedRecoveryCodes.join('\n'), 'Recovery backup codes')
                    }
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy All
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => downloadRecoveryCodes(revealedRecoveryCodes)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .txt
                  </Button>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {revealedRecoveryCodes.map((code) => (
                  <div
                    key={code}
                    className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-center font-mono text-sm font-semibold tracking-wider text-slate-900 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
                  >
                    {code}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {!profile?.mfaEnabled ? (
            <Card className="p-6 space-y-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    Enroll Authenticator App Multi-Factor Authentication
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Protect profile updates, advisory publishing, and session access with RFC 6238
                    time-based one-time passwords (Google Authenticator, Authy, 1Password, or
                    Microsoft Authenticator).
                  </p>
                </div>
                {!enrollData && (
                  <Button
                    onClick={() => mfaActionMutation.mutate({ action: 'enroll_init' })}
                    disabled={mfaActionMutation.isPending}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {mfaActionMutation.isPending ? 'Generating Secret...' : 'Initiate MFA Setup'}
                  </Button>
                )}
              </div>

              {enrollData && (
                <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 md:grid-cols-12 dark:border-slate-800">
                  <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-5 md:col-span-4 dark:border-slate-800 dark:bg-slate-950">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={enrollData.qrDataUrl}
                      alt="Scan QR code in your authenticator app"
                      width={200}
                      height={200}
                      className="rounded-lg border border-slate-100"
                    />
                    <span className="mt-2 text-[11px] text-slate-500">
                      Scan with Google Authenticator or Authy
                    </span>
                  </div>

                  <div className="space-y-4 md:col-span-8">
                    <div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Step 1: Manual Setup Key (if camera scan is unavailable)
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <code className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs tracking-wider text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-sky-300">
                          {enrollData.secret}
                        </code>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => copyText(enrollData.secret, 'Authenticator secret key')}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </Button>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Step 2: Enter the 6-digit code displayed by your authenticator app
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <Input
                          type="text"
                          autoComplete="one-time-code"
                          placeholder="000000"
                          value={enrollCode}
                          onChange={(e) => setEnrollCode(e.target.value)}
                          className="w-44 font-mono text-center text-base tracking-widest"
                        />
                        <Button
                          onClick={() =>
                            mfaActionMutation.mutate({
                              action: 'enroll_verify',
                              code: enrollCode,
                            })
                          }
                          disabled={mfaActionMutation.isPending || enrollCode.trim().length < 6}
                        >
                          {mfaActionMutation.isPending
                            ? 'Verifying...'
                            : 'Verify & Activate MFA'}
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setEnrollData(null);
                            setEnrollCode('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <Card className="p-6 lg:col-span-7 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-base font-semibold">
                      Trusted Active MFA Sessions
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Step-up tokens expire automatically after 12 hours and can be revoked
                      immediately.
                    </p>
                  </div>
                  {(analytics?.activeSessions.length ?? 0) > 1 && mfaVerified && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        mfaActionMutation.mutate({
                          action: 'revoke_session',
                          sessionId: 'all_others',
                        })
                      }
                    >
                      Revoke All Others
                    </Button>
                  )}
                </div>

                {!analytics?.activeSessions.length ? (
                  <p className="text-xs text-slate-500">
                    No active verified MFA sessions right now.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {analytics.activeSessions.map((sess) => {
                      const isCurrent = sess.sessionId === data?.mfaStatus.currentSessionId;
                      return (
                        <div
                          key={sess.sessionId}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {sess.deviceLabel}{' '}
                              {isCurrent && (
                                <span className="ml-1.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                                  (Current Session)
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                              Method: {sess.mfaMethod.toUpperCase()} · IP:{' '}
                              {sess.ipAddress || 'masked'} · Expires{' '}
                              {new Date(sess.expiresAt).toLocaleString('en-GB')}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={!mfaVerified || mfaActionMutation.isPending}
                            onClick={() => {
                              mfaActionMutation.mutate({
                                action: 'revoke_session',
                                sessionId: sess.sessionId,
                              });
                              if (isCurrent) setMfaSessionToken(null);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            Revoke
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              <div className="space-y-6 lg:col-span-5">
                <Card className="p-6 space-y-3">
                  <h2 className="font-display text-base font-semibold">
                    Rotate Backup Recovery Codes
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Remaining unused codes: <strong className="font-mono">{analytics?.remainingRecoveryCount ?? 0}</strong>{' '}
                    {analytics?.remainingRecoveryHints.length
                      ? `(${analytics.remainingRecoveryHints.slice(0, 4).join(', ')})`
                      : ''}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <Input
                      type="text"
                      placeholder="Current 6-digit code"
                      value={regenCode}
                      onChange={(e) => setRegenCode(e.target.value)}
                      className="font-mono"
                    />
                    <Button
                      size="sm"
                      disabled={!mfaVerified || regenCode.trim().length < 6 || mfaActionMutation.isPending}
                      onClick={() =>
                        mfaActionMutation.mutate({
                          action: 'regenerate_recovery',
                          code: regenCode,
                        })
                      }
                    >
                      Rotate Codes
                    </Button>
                  </div>
                </Card>

                <Card className="border-rose-200 p-6 space-y-3 dark:border-rose-900/50">
                  <h2 className="font-display text-base font-semibold text-rose-700 dark:text-rose-400">
                    Disable Multi-Factor Authentication
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Enter your current 6-digit authenticator code (or a backup recovery code) to
                    disable MFA on your account.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <Input
                      type="text"
                      placeholder="6-digit code or XXXX-XXXX"
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      className="font-mono"
                    />
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={disableCode.trim().length < 6 || mfaActionMutation.isPending}
                      onClick={() => {
                        const cleaned = disableCode.trim();
                        const isOtp = /^\d{6}$/.test(cleaned.replace(/\s+/g, ''));
                        mfaActionMutation.mutate(
                          isOtp
                            ? { action: 'disable', code: cleaned }
                            : { action: 'disable', recoveryCode: cleaned }
                        );
                      }}
                    >
                      Disable MFA
                    </Button>
                  </div>
                </Card>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Usage Analytics & Security Audit Log */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="p-6 lg:col-span-8">
              <h2 className="font-display text-base font-semibold">
                7-Day Telemetry & Security Activity
              </h2>
              <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                Real operations recorded in Cloud SQL across weather lookups, exports, and MFA
                checks
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics?.dailySeries ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="telemetry" name="Telemetry & Profile" fill="#0E4DA4" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="security" name="MFA & Security" fill="#0D9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-6 lg:col-span-4 space-y-4">
              <h2 className="font-display text-base font-semibold">Category Breakdown (7 Days)</h2>
              <div className="space-y-3 text-xs">
                {[
                  { label: 'Telemetry & Station Queries', key: 'telemetry' },
                  { label: 'Historical & CSV Exports', key: 'analytics' },
                  { label: 'MFA & Session Security', key: 'security' },
                  { label: 'Profile Updates', key: 'profile' },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-800"
                  >
                    <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {analytics?.byCategory[row.key] ?? 0}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">
                Recent Usage & Security Audit Log
              </h2>
              <Button
                variant="outline"
                size="sm"
                disabled={!analytics?.recentEvents.length}
                onClick={() => {
                  const rows = (analytics?.recentEvents ?? []).map((ev) => ({
                    timestampUtc: ev.createdAt ?? '',
                    category: ev.category,
                    eventType: ev.eventType,
                    regionName: ev.regionName ?? '',
                    authStatus: ev.mfaVerified ? 'MFA Verified' : 'Standard',
                    ipAddress: ev.ipAddress ?? '',
                    detail: ev.detail,
                  }));
                  const filename = sanitizeDownloadFilename(
                    `meteogh-audit-log-${new Date().toISOString().slice(0, 10)}.csv`
                  );
                  downloadCsvFile(filename, rows);
                  toast.success(`Exported ${rows.length} audit events`);
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Download Audit CSV
              </Button>
            </div>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Timestamp (UTC)</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Region</th>
                    <th className="px-4 py-3">Auth</th>
                    <th className="px-4 py-3">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {!analytics?.recentEvents.length ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No usage or security events logged yet for this account.
                      </td>
                    </tr>
                  ) : (
                    analytics.recentEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums">
                          {ev.createdAt ? ev.createdAt.replace('T', ' ').slice(0, 19) : '—'}
                        </td>
                        <td className="px-4 py-2.5 capitalize">{ev.category}</td>
                        <td className="px-4 py-2.5 font-mono">{ev.eventType}</td>
                        <td className="px-4 py-2.5">{ev.regionName || '—'}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={
                              ev.mfaVerified
                                ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500'
                            }
                          >
                            {ev.mfaVerified ? 'MFA Verified' : 'Standard'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {ev.detail}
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
    </div>
  );
}
