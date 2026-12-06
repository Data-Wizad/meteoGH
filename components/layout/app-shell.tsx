'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bookmark,
  Brain,
  CalendarClock,
  CloudRain,
  Compass,
  Crosshair,
  Database,
  History,
  Info,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  Moon,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useWeatherApp } from '@/components/providers/app-providers.tsx';
import { Button, Input, SelectField } from '@/components/ui/primitives.tsx';
import {
  GHANA_16_REGIONS,
  GHANA_CITIES_AND_TOWNS,
  GMET_WIS2_CATALOG_FALLBACK,
} from '@/lib/weather/ghana-data.ts';
import type { GhanaLocationItem, SupplementaryForecastProvider } from '@/lib/weather/types.ts';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Compass },
  { href: '/explorer', label: 'Live Explorer', icon: Radio },
  { href: '/map', label: 'Ghana Weather Map', icon: MapIcon },
  { href: '/forecast', label: 'Weather Forecast', icon: CloudRain },
  { href: '/historical', label: 'Historical Explorer', icon: History },
  { href: '/analytics', label: 'Weather Analytics', icon: BarChart3 },
  { href: '/ml-predict', label: 'Climate ML Predictor', icon: Brain },
  { href: '/stations', label: 'Weather Stations', icon: Activity },
  { href: '/alerts', label: 'Weather Alerts', icon: AlertTriangle },
  { href: '/profile', label: 'Usage Profile & MFA', icon: ShieldCheck },
  { href: '/admin', label: 'Admin Database', icon: Database },
  { href: '/login', label: 'Google Sign-In', icon: LogIn },
  { href: '/about', label: 'About meteoGH', icon: Info },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    activeLocation,
    setActiveLocation,
    detectUserLocation,
    isLocating,
    unitSystem,
    setUnitSystem,
    supplementaryProvider,
    setSupplementaryProvider,
    theme,
    setTheme,
    pollingIntervalMs,
    setPollingIntervalMs,
    lastSyncAt,
    connectionStatus,
    triggerManualRefresh,
    savedLocations,
    removeSavedLocation,
    user,
    userProfile,
    isAdmin,
    setUserProfile,
    signInWithGoogle,
    logout,
    getIdToken,
    mfaVerified,
    mfaChallengeOpen,
    setMfaChallengeOpen,
    setMfaSessionToken,
    lockMfaSession,
  } = useWeatherApp();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mfaCodeInput, setMfaCodeInput] = useState('');
  const [mfaUseRecovery, setMfaUseRecovery] = useState(false);
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [accraClock, setAccraClock] = useState<string>('');

  const { data: alertsBundle } = useQuery({
    queryKey: ['weather-alerts'],
    queryFn: async () => {
      const res = await fetch('/api/weather/alerts');
      if (!res.ok) throw new Error('Failed to load alerts');
      return res.json() as Promise<{ officialGmetAlerts: Array<{ isActive: boolean }> }>;
    },
    staleTime: 60000,
  });

  const activeWarningsCount = useMemo(() => {
    const list = alertsBundle?.officialGmetAlerts ?? [];
    return list.filter((a) => a.isActive).length;
  }, [alertsBundle]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const formatted = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Accra',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);
      setAccraClock(`${formatted} GMT`);
    };
    updateClock();
    const id = setInterval(updateClock, 30000);
    return () => clearInterval(id);
  }, []);

  const searchableLocations = useMemo<GhanaLocationItem[]>(() => {
    const regions: GhanaLocationItem[] = GHANA_16_REGIONS.map((r) => ({
      id: `reg-${r.isoCode}`,
      name: r.name,
      type: 'region',
      regionName: r.name,
      latitude: r.centroidLat,
      longitude: r.centroidLon,
    }));
    const stations: GhanaLocationItem[] = GMET_WIS2_CATALOG_FALLBACK.map((s) => ({
      id: `st-${s.wigosId}`,
      name: `${s.name} (GMet Station)`,
      type: 'station',
      regionName: s.regionName,
      latitude: s.latitude,
      longitude: s.longitude,
      wigosId: s.wigosId,
    }));
    return [...GHANA_CITIES_AND_TOWNS, ...regions, ...stations];
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return GHANA_CITIES_AND_TOWNS.slice(0, 7);
    return searchableLocations
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.regionName.toLowerCase().includes(q) ||
          (item.wigosId && item.wigosId.toLowerCase().includes(q))
      )
      .slice(0, 9);
  }, [searchQuery, searchableLocations]);

  const handleSelectLocation = (item: GhanaLocationItem) => {
    setActiveLocation({
      name: item.name.replace(' (GMet Station)', ''),
      regionName: item.regionName,
      latitude: item.latitude,
      longitude: item.longitude,
      source: 'search',
    });
    setSearchQuery('');
    setSearchFocused(false);
  };

  const handleSubmitMfaChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !mfaCodeInput.trim()) return;
    setMfaSubmitting(true);
    setMfaError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sign in required');
      const res = await fetch('/api/user/mfa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          mfaUseRecovery
            ? { action: 'verify', recoveryCode: mfaCodeInput.trim() }
            : { action: 'verify', code: mfaCodeInput.trim() }
        ),
      });
      const json = (await res.json()) as {
        error?: string;
        mfaSessionToken?: string;
        profile?: typeof userProfile;
      };
      if (!res.ok || !json.mfaSessionToken) {
        throw new Error(json.error || 'MFA verification failed.');
      }
      setMfaSessionToken(json.mfaSessionToken);
      if (json.profile) setUserProfile(json.profile);
      setMfaCodeInput('');
      setMfaChallengeOpen(false);
      toast.success('Multi-factor verification succeeded');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Unable to verify code.');
    } finally {
      setMfaSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-[#070D1A] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white dark:lg:border-slate-800 dark:lg:bg-[#0B1324]">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5 dark:border-slate-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B2545] text-white dark:bg-sky-600">
            <CloudRain className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <Link
              href="/"
              className="block font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white"
            >
              meteoGH
            </Link>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              Ghana Meteorological Agency
            </p>
          </div>
        </div>

        <nav aria-label="Primary Navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0B2545] text-white dark:bg-sky-600/20 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          {savedLocations.length > 0 && (
            <div className="pt-5">
              <div className="px-3 pb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                Saved Locations
              </div>
              <div className="space-y-1">
                {savedLocations.map((loc) => (
                  <div
                    key={loc.localId}
                    className="group flex items-center justify-between rounded-lg px-3 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800/70"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setActiveLocation({
                          name: loc.name,
                          regionName: loc.regionName,
                          latitude: loc.latitude,
                          longitude: loc.longitude,
                          source: 'saved',
                        })
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-left text-slate-700 dark:text-slate-300"
                    >
                      <Bookmark className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                      <span className="truncate">{loc.name}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${loc.name}`}
                      onClick={() => removeSavedLocation(loc.localId, loc.id)}
                      className="ml-1 rounded p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex items-center justify-between">
            <span>Telemetry Feed</span>
            <span
              className={`font-medium ${
                connectionStatus === 'connected'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : connectionStatus === 'syncing'
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {connectionStatus === 'connected'
                ? 'Synced'
                : connectionStatus === 'syncing'
                ? 'Syncing...'
                : 'Cached'}
            </span>
          </div>
          {lastSyncAt && (
            <p className="mt-1 font-mono text-[11px] tabular-nums">
              Sync: {new Date(lastSyncAt).toLocaleTimeString('en-GB', { hour12: false })}
            </p>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white dark:bg-[#0B1324]">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
                meteoGH
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-[#0B2545] text-white dark:bg-sky-600/20 dark:text-sky-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6 dark:border-slate-800 dark:bg-[#0B1324]/95">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Search Location Autocomplete */}
            <div className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                aria-label="Search Ghanaian city, town, district, region, or station"
                placeholder={`Search Ghana (current: ${activeLocation.name})...`}
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                className="pl-9 pr-3"
              />
              {searchFocused && (
                <div className="absolute top-full left-0 right-0 z-40 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {searchResults.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-500">
                      No matching Ghanaian town, region, or GMet station.
                    </div>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectLocation(item);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {item.name}
                          </div>
                          <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {item.regionName} · {item.type}
                          </div>
                        </div>
                        <span className="ml-3 shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                          {item.latitude.toFixed(2)}°, {item.longitude.toFixed(2)}°
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={detectUserLocation}
              disabled={isLocating}
              aria-label="Detect my current location"
              title="Use HTML5 Geolocation to detect coordinates and nearest GMet station"
            >
              <Crosshair className={`h-4 w-4 ${isLocating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isLocating ? 'Locating...' : 'Locate Me'}</span>
            </Button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden xl:flex items-center gap-1.5 px-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <CalendarClock className="h-3.5 w-3.5" />
              <span>{accraClock || 'GMT'}</span>
            </div>

            <button
              type="button"
              aria-label={`Switch temperature units (currently ${unitSystem === 'metric' ? 'Celsius' : 'Fahrenheit'})`}
              onClick={() => setUnitSystem(unitSystem === 'metric' ? 'imperial' : 'metric')}
              className="hidden sm:inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {unitSystem === 'metric' ? '°C · km/h' : '°F · mph'}
            </button>

            <button
              type="button"
              aria-label="Refresh weather data"
              onClick={triggerManualRefresh}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              title="Refresh meteorological feeds"
            >
              <RefreshCw
                className={`h-4 w-4 ${connectionStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            <Link
              href="/alerts"
              aria-label={`View weather alerts (${activeWarningsCount} active warnings)`}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              title="Official GMet Weather Warnings & Advisories"
            >
              <Bell className="h-4 w-4" />
              {activeWarningsCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
                  {activeWarningsCount}
                </span>
              )}
            </Link>

            {!user ? (
              <Link
                href="/login"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#0B2545] px-3 text-xs font-medium text-white whitespace-nowrap hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span>Sign In</span>
              </Link>
            ) : (
              <Link
                href={isAdmin ? '/admin' : '/login'}
                className={`hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                  isAdmin
                    ? 'border-sky-200 bg-sky-50 text-[#0B2545] hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {isAdmin ? <Database className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                <span>{isAdmin ? 'Admin' : 'Viewer'}</span>
              </Link>
            )}

            <button
              type="button"
              aria-label="Open platform settings and account"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden md:inline">
                {user ? user.displayName?.split(' ')[0] || 'Account' : 'Settings'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>

        <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0B1324] dark:text-slate-400">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p>
                meteoGH · National Weather Intelligence Platform for Ghana Meteorological Agency (GMet)
              </p>
              <p>© 2026 Data-Wizad. All rights reserved.</p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/about" className="hover:text-slate-900 dark:hover:text-slate-100">
                Data Methodology
              </Link>
              <Link href="/stations" className="hover:text-slate-900 dark:hover:text-slate-100">
                GMet Station Network
              </Link>
              <Link href="/alerts" className="hover:text-slate-900 dark:hover:text-slate-100">
                Warning Center
              </Link>
            </div>
          </div>
        </footer>
      </div>

      {/* Settings & Account Modal */}
      {settingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Platform Settings"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-lg font-semibold">meteoGH Settings</h2>
              <button
                type="button"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium">Measurement Units</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Metric (°C, km/h, mm) or Imperial (°F, mph, in)
                  </div>
                </div>
                <SelectField
                  aria-label="Measurement units"
                  value={unitSystem}
                  onChange={(e) => setUnitSystem(e.target.value as 'metric' | 'imperial')}
                >
                  <option value="metric">Metric (°C, km/h)</option>
                  <option value="imperial">Imperial (°F, mph)</option>
                </SelectField>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium">Appearance Theme</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Light atmospheric or dark observatory mode
                  </div>
                </div>
                <SelectField
                  aria-label="Appearance theme"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}
                >
                  <option value="light">Light Mode</option>
                  <option value="dark">Dark Mode</option>
                </SelectField>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium">Forecast Provider</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Supplementary source alongside official GMet SYNOP
                  </div>
                </div>
                <SelectField
                  aria-label="Supplementary forecast provider"
                  value={supplementaryProvider}
                  onChange={(e) =>
                    setSupplementaryProvider(e.target.value as SupplementaryForecastProvider)
                  }
                >
                  <option value="auto">Auto (Multi-Provider Failover)</option>
                  <option value="open-meteo">Open-Meteo</option>
                  <option value="met-no">MET Norway (ECMWF)</option>
                  <option value="wttr">Wttr.in (Global JSON)</option>
                  <option value="7timer">7Timer! (NOAA/GFS)</option>
                </SelectField>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium">Background Sync Interval</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Pauses automatically when browser tab is inactive
                  </div>
                </div>
                <SelectField
                  aria-label="Background sync interval"
                  value={String(pollingIntervalMs)}
                  onChange={(e) => setPollingIntervalMs(Number(e.target.value))}
                >
                  <option value="60000">1 minute</option>
                  <option value="300000">5 minutes</option>
                  <option value="900000">15 minutes</option>
                  <option value="0">Manual only</option>
                </SelectField>
              </div>

              <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-medium">Account, Usage Profile & MFA</span>
                  {user && (
                    <span
                      className={`text-xs font-semibold ${
                        userProfile?.mfaEnabled
                          ? mfaVerified
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {userProfile?.mfaEnabled
                        ? mfaVerified
                          ? 'MFA Verified'
                          : 'MFA Pending'
                        : 'Single-Factor'}
                    </span>
                  )}
                </div>
                {user ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{user.displayName || 'User'}</div>
                        <div className="truncate text-xs text-slate-500">{user.email}</div>
                      </div>
                      <Button variant="outline" size="sm" onClick={logout}>
                        <LogOut className="h-4 w-4" />
                        Sign Out
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href="/profile"
                        onClick={() => setSettingsOpen(false)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0B2545] px-3 py-2 text-xs font-medium text-white hover:bg-[#133863] dark:bg-sky-600 dark:hover:bg-sky-500"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Open Profile & MFA Security Center
                      </Link>
                      {userProfile?.mfaEnabled && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (mfaVerified) {
                              lockMfaSession();
                            } else {
                              setSettingsOpen(false);
                              setMfaChallengeOpen(true);
                            }
                          }}
                        >
                          {mfaVerified ? 'Lock MFA' : 'Verify Code'}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Sign in with Google to configure your usage profile, enable TOTP
                      multi-factor authentication, and sync saved locations.
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button onClick={signInWithGoogle} className="flex-1">
                        <LogIn className="h-4 w-4" />
                        Sign in with Google
                      </Button>
                      <Link
                        href="/login"
                        onClick={() => setSettingsOpen(false)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Login Page
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Step-Up MFA Verification Challenge Modal */}
      {mfaChallengeOpen && user && userProfile?.mfaEnabled && !mfaVerified && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Multi-Factor Authentication Verification"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B2545] text-white dark:bg-sky-600">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold">
                    Step-Up MFA Verification
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Confirm your second factor for {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss MFA challenge"
                onClick={() => setMfaChallengeOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitMfaChallenge} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {mfaUseRecovery
                    ? 'Enter 8-character single-use backup code'
                    : 'Enter 6-digit authenticator app code'}
                </label>
                <Input
                  type="text"
                  autoFocus
                  autoComplete="one-time-code"
                  placeholder={mfaUseRecovery ? 'XXXX-XXXX' : '000000'}
                  value={mfaCodeInput}
                  onChange={(e) => setMfaCodeInput(e.target.value)}
                  className="font-mono text-center text-base tracking-widest"
                />
              </div>

              {mfaError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                  {mfaError}
                </div>
              )}

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMfaUseRecovery((prev) => !prev);
                    setMfaCodeInput('');
                    setMfaError(null);
                  }}
                  className="font-medium text-sky-700 hover:underline dark:text-sky-400"
                >
                  {mfaUseRecovery ? 'Use 6-digit authenticator code' : 'Use a backup recovery code'}
                </button>
                <span className="text-slate-400">Valid for 12 hours</span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setMfaChallengeOpen(false)}
                >
                  Later (Read-Only)
                </Button>
                <Button type="submit" disabled={mfaSubmitting || !mfaCodeInput.trim()}>
                  {mfaSubmitting ? 'Verifying...' : 'Verify & Unlock'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
