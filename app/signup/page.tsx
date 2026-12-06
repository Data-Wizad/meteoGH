'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudRain,
  Database,
  Lock,
  LogIn,
  Radio,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card, Input, SelectField } from '@/components/ui/primitives.tsx';
import { sanitizeSafeRedirectPath } from '@/lib/security/rbac.ts';
import { GHANA_16_REGIONS } from '@/lib/weather/ghana-data.ts';

function SignupPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeSafeRedirectPath(searchParams.get('next'), '/');

  const { user, signInWithGoogle, setActiveLocation } = useWeatherApp();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [primaryRegion, setPrimaryRegion] = useState(GHANA_16_REGIONS[0].name);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user && nextPath && nextPath !== '/' && nextPath !== '/signup') {
      const timer = setTimeout(() => {
        router.push(nextPath);
      }, 600);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [nextPath, router, user]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedName) {
      setErrorMsg('Full name and email address are required.');
      return;
    }

    setSubmitting(true);
    try {
      const selectedRegionMeta = GHANA_16_REGIONS.find((r) => r.name === primaryRegion);
      if (selectedRegionMeta) {
        setActiveLocation({
          name: selectedRegionMeta.capital,
          regionName: selectedRegionMeta.name,
          latitude: selectedRegionMeta.centroidLat,
          longitude: selectedRegionMeta.centroidLon,
          source: 'search',
        });
      }
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create account.';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] py-4 sm:py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Platform Context */}
        <div className="order-2 lg:order-1 flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#0B2545] via-[#10345F] to-[#174C87] p-7 text-white shadow-lg lg:col-span-7 sm:p-9">
          <div>
            <div className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-sky-200">
              <CloudRain className="h-4 w-4" />
              Ghana Meteorological Agency · meteoGH Registration Portal
            </div>
            <h1 className="mt-5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Create Your National Meteorological Profile
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-sky-100/90">
              Register a meteoGH viewer account to save custom weather locations, configure regional
              hazard alert thresholds across Ghana&apos;s 16 regions, and access high-frequency SYNOP
              telemetry co-authenticated securely.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Radio className="h-4 w-4 text-sky-300" />
                  Standard Viewer Account
                </div>
                <p className="mt-2 text-xs leading-relaxed text-sky-100/85">
                  Instant read-only access to national weather observations, probabilistic 7-day
                  forecasts, historical ERA5 CSV exports, and personal TOTP multi-factor security.
                </p>
              </div>

              <div className="rounded-xl border border-sky-300/30 bg-sky-500/15 p-4 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Database className="h-4 w-4 text-amber-300" />
                  Data Privacy & Security
                </div>
                <p className="mt-2 text-xs leading-relaxed text-sky-100/85">
                  Your profile and alert thresholds are persisted in secure Cloud SQL with AES-256-GCM
                  encryption support. Database modifications remain restricted to platform admins.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-white/15 pt-5 text-xs text-sky-100/80">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-300" />
              RFC 6238 TOTP 2FA
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-amber-300" />
              Secure Token Verification
            </span>
          </div>
        </div>

        {/* Right: Signup Form Card */}
        <Card className="order-1 lg:order-2 flex flex-col justify-between p-7 lg:col-span-5 sm:p-8">
          {user ? (
            <div className="space-y-6 py-6">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Account Created & Signed In
              </div>
              <h2 className="font-display text-xl font-bold">{user.displayName || user.email}</h2>
              <p className="text-sm text-slate-500">
                Your meteoGH profile is successfully synchronized.
              </p>
              <Link
                href="/"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0B2545] px-4 text-sm font-medium text-white hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                Go to Weather Overview
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleCreateAccount} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Create an Account
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Fill in your details or sign in instantly with Google co-authentication.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <Input
                    required
                    placeholder="e.g. Kwame Mensah"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email Address
                  </label>
                  <Input
                    required
                    type="email"
                    placeholder="e.g. kwame@meteo.gov.gh"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Organization / Institution (Optional)
                  </label>
                  <Input
                    placeholder="e.g. GMet, NADMO, University of Ghana"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Primary Region in Ghana
                  </label>
                  <SelectField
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
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2.5 pt-2">
                <Button type="submit" disabled={submitting} className="w-full justify-center">
                  <UserPlus className="h-4 w-4" />
                  {submitting ? 'Creating Account...' : 'Register Account'}
                </Button>

                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
                  <span className="flex-shrink mx-3 text-[11px] text-slate-400 uppercase">Or</span>
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => signInWithGoogle()}
                  className="w-full justify-center"
                >
                  <LogIn className="h-4 w-4" />
                  Sign in with Google Instead
                </Button>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
                <span className="text-slate-500">Already have an account?</span>
                <Link href="/login" className="font-medium text-sky-700 hover:underline dark:text-sky-400">
                  Sign in here
                </Link>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1200px] py-8">
          <Card className="h-80 animate-pulse p-8" />
        </div>
      }
    >
      <SignupPageContent />
    </Suspense>
  );
}
