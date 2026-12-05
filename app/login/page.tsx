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
  Eye,
  Lock,
  LogIn,
  LogOut,
  Radio,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Card } from '@/components/ui/primitives.tsx';
import { sanitizeSafeRedirectPath } from '@/lib/security/rbac.ts';

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeSafeRedirectPath(searchParams.get('next'), '/');

  const {
    user,
    userProfile,
    isAdmin,
    authLoading,
    signInWithGoogle,
    logout,
    mfaVerified,
    setMfaChallengeOpen,
  } = useWeatherApp();

  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (user && nextPath && nextPath !== '/' && nextPath !== '/login') {
      const timer = setTimeout(() => {
        router.push(nextPath);
      }, 600);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [nextPath, router, user]);

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1200px] py-4 sm:py-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: National Platform Context & Access Policy */}
        <div className="order-2 lg:order-1 flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#0B2545] via-[#10345F] to-[#174C87] p-7 text-white shadow-lg lg:col-span-7 sm:p-9">
          <div>
            <div className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-sky-200">
              <CloudRain className="h-4 w-4" />
              Ghana Meteorological Agency · meteoGH Access Portal
            </div>
            <h1 className="mt-5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Sign in to Ghana&apos;s National Weather Intelligence Platform
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-sky-100/90">
              Authenticate with your Google account to access personalized Ghana meteorological
              telemetry, inspect your usage quota and regional profile, and protect privileged
              sessions with RFC 6238 TOTP multi-factor authentication.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Eye className="h-4 w-4 text-sky-300" />
                  Standard Google Users
                </div>
                <p className="mt-2 text-xs leading-relaxed text-sky-100/85">
                  Read-only access to all 16 regions, GMet SYNOP observations, multi-provider
                  forecasts, historical ERA5 CSV exports, and personal MFA enrollment. Database
                  content modifications remain locked.
                </p>
              </div>

              <div className="rounded-xl border border-sky-300/30 bg-sky-500/15 p-4 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Database className="h-4 w-4 text-amber-300" />
                  Administrator Authority
                </div>
                <p className="mt-2 text-xs leading-relaxed text-sky-100/85">
                  Only the designated platform administrator account can create, edit, or delete
                  database content—including GMet stations, weather warnings, regional metadata, and
                  user access tiers.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-white/15 pt-5 text-xs text-sky-100/80">
            <span className="inline-flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-emerald-300" />
              GMet WIS 2.0 SYNOP Feeds
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-300" />
              TOTP 2FA & Step-Up Protection
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-amber-300" />
              Strict Admin-Only Database Writes
            </span>
          </div>
        </div>

        {/* Right: Google Sign-In / Authenticated Session Card */}
        <Card className="order-1 lg:order-2 flex flex-col justify-between p-7 lg:col-span-5 sm:p-8">
          {authLoading ? (
            <div className="space-y-4 py-8">
              <div className="h-6 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-12 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-24 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ) : user ? (
            <div className="space-y-6">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Authenticated Session Active
                </div>
                <h2 className="mt-2 font-display text-xl font-bold text-slate-900 dark:text-white">
                  {user.displayName || 'Google Account User'}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{user.email}</p>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Access Role</span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      isAdmin
                        ? 'text-[#0B2545] dark:text-sky-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    {isAdmin ? 'Administrator (Database Read & Write)' : 'Standard User (Read-Only Database)'}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Multi-Factor Status</span>
                  <span
                    className={`font-semibold ${
                      userProfile?.mfaEnabled
                        ? mfaVerified
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {userProfile?.mfaEnabled
                      ? mfaVerified
                        ? 'TOTP MFA Verified'
                        : 'MFA Code Pending'
                      : 'Single-Factor (MFA Not Enrolled)'}
                  </span>
                </div>
              </div>

              {!isAdmin && (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    Your account has read-only viewer access to meteoGH weather stations, maps,
                    historical datasets, and alerts. Only the administrator can modify persisted
                    database records.
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {userProfile?.mfaEnabled && !mfaVerified && (
                  <Button
                    className="w-full"
                    onClick={() => setMfaChallengeOpen(true)}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Verify 6-Digit MFA Code
                  </Button>
                )}

                {isAdmin && (
                  <Link
                    href="/admin"
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0B2545] px-4 text-sm font-medium text-white transition-colors hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    <Database className="h-4 w-4" />
                    Open Admin Database Studio
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}

                <Link
                  href="/profile"
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Manage Usage Profile & MFA
                </Link>

                <Link
                  href="/"
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Continue to Weather Overview
                </Link>

                <Button variant="ghost" className="w-full" onClick={logout}>
                  <LogOut className="h-4 w-4" />
                  Sign Out of {user.email}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col justify-between space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Sign in with Google
                </h2>
                <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                  Use your verified Google account to sign in. Administrators unlock database edit
                  controls automatically; all other accounts receive read-only data access.
                </p>
              </div>

              <div className="space-y-4">
                <Button
                  size="lg"
                  onClick={handleGoogleLogin}
                  disabled={signingIn}
                  className="h-12 w-full justify-center text-sm font-semibold"
                >
                  <LogIn className="h-4 w-4" />
                  {signingIn ? 'Opening Google Sign-In...' : 'Continue with Google Account'}
                </Button>

                {nextPath && nextPath !== '/' && (
                  <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                    You will continue to <span className="font-mono">{nextPath}</span> after signing
                    in.
                  </p>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 space-y-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    Authentication & Database Safeguards
                  </div>
                  <ul className="space-y-1.5 list-disc pl-4">
                    <li>Firebase Authentication verifies your Google identity server-side.</li>
                    <li>Optional RFC 6238 TOTP 2FA with backup recovery codes is available in Profile.</li>
                    <li>Database edit endpoints strictly allow the verified Administrator role only.</li>
                  </ul>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
                <Link href="/signup" className="font-medium text-sky-700 hover:underline dark:text-sky-400">
                  Create an account
                </Link>
                <Link
                  href="/about"
                  className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Methodology & Sources
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1200px] py-8">
          <Card className="h-80 animate-pulse p-8" />
        </div>
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}
