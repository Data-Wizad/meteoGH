'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Toaster, toast } from 'sonner';
import { auth, googleAuthProvider } from '@/lib/firebase.ts';
import { isAdminAccount } from '@/lib/security/rbac.ts';
import { resolveRegionFromCoordinates } from '@/lib/weather/ghana-data.ts';
import type { SupplementaryForecastProvider, UnitSystem } from '@/lib/weather/types.ts';

export interface ActiveLocation {
  name: string;
  regionName: string;
  latitude: number;
  longitude: number;
  source: 'default' | 'geolocation' | 'search' | 'map_click' | 'saved';
}

export interface SavedLocationEntry {
  id?: number;
  localId: string;
  name: string;
  regionName: string;
  latitude: number;
  longitude: number;
  nearestWigosId?: string | null;
}

export interface UserProfileSnapshot {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
  unitSystem: string;
  theme: string;
  organization: string | null;
  jobTitle: string | null;
  profileTier: string;
  primaryRegion: string;
  primaryStationId: string | null;
  preferredProvider: string;
  heatAlertThresholdC: number;
  rainAlertThresholdMm: number;
  dustAlertThresholdUgM3: number;
  dailyQueryQuota: number;
  mfaEnabled: boolean;
  mfaMethod: string;
  mfaEnrolledAt: string | null;
  mfaLastVerifiedAt: string | null;
}

interface WeatherAppContextValue {
  activeLocation: ActiveLocation;
  setActiveLocation: (loc: ActiveLocation) => void;
  detectUserLocation: () => void;
  isLocating: boolean;
  geolocationError: string | null;
  unitSystem: UnitSystem;
  setUnitSystem: (u: UnitSystem) => void;
  supplementaryProvider: SupplementaryForecastProvider;
  setSupplementaryProvider: (p: SupplementaryForecastProvider) => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  pollingIntervalMs: number;
  setPollingIntervalMs: (ms: number) => void;
  lastSyncAt: string | null;
  connectionStatus: 'connected' | 'syncing' | 'degraded';
  triggerManualRefresh: () => Promise<void>;
  savedLocations: SavedLocationEntry[];
  saveLocationItem: (loc: Omit<SavedLocationEntry, 'localId'>) => Promise<void>;
  removeSavedLocation: (localId: string, dbId?: number) => Promise<void>;
  favoriteStationIds: string[];
  toggleFavoriteStation: (wigosId: string, stationName: string) => Promise<void>;
  user: User | null;
  userProfile: UserProfileSnapshot | null;
  isAdmin: boolean;
  setUserProfile: React.Dispatch<React.SetStateAction<UserProfileSnapshot | null>>;
  authLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  mfaSessionToken: string | null;
  mfaVerified: boolean;
  mfaChallengeOpen: boolean;
  setMfaChallengeOpen: (open: boolean) => void;
  setMfaSessionToken: (token: string | null) => void;
  lockMfaSession: () => void;
  logUsageActivity: (eventType: string, detail: string, regionName?: string) => void;
}

const DEFAULT_LOCATION: ActiveLocation = {
  name: 'Accra',
  regionName: 'Greater Accra Region',
  latitude: 5.6037,
  longitude: -0.187,
  source: 'default',
};

const WeatherAppContext = createContext<WeatherAppContextValue | null>(null);

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center text-slate-900 dark:bg-slate-950 dark:text-slate-100">
          <h1 className="text-xl font-semibold">meteoGH Encountered a Display Error</h1>
          <p className="max-w-md text-sm text-slate-600 dark:text-slate-400">
            {this.state.message || 'An unexpected interface error occurred.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-[#0B2545] px-4 py-2 text-sm font-medium text-white hover:bg-[#133863]"
          >
            Reload Platform
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function WeatherStateProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [activeLocation, setActiveLocationState] = useState<ActiveLocation>(DEFAULT_LOCATION);
  const [isLocating, setIsLocating] = useState(false);
  const [geolocationError, setGeolocationError] = useState<string | null>(null);
  const [unitSystem, setUnitSystemState] = useState<UnitSystem>('metric');
  const [supplementaryProvider, setSupplementaryProviderState] =
    useState<SupplementaryForecastProvider>('auto');
  const [theme, setThemeState] = useState<'light' | 'dark'>('light');
  const [pollingIntervalMs, setPollingIntervalMs] = useState<number>(300000); // 5 min default
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'syncing' | 'degraded'>('connected');
  const [savedLocations, setSavedLocations] = useState<SavedLocationEntry[]>([]);
  const [favoriteStationIds, setFavoriteStationIds] = useState<string[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileSnapshot | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  // Step-up MFA token held strictly in React JS memory (never localStorage)
  const [mfaSessionToken, setMfaSessionToken] = useState<string | null>(null);
  const [mfaChallengeOpen, setMfaChallengeOpen] = useState(false);
  const isTabVisibleRef = useRef(true);

  // Hydrate client preferences from localStorage on mount
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const storedTheme = localStorage.getItem('meteogh_theme');
        if (storedTheme === 'dark' || storedTheme === 'light') {
          setThemeState(storedTheme);
          document.documentElement.classList.toggle('dark', storedTheme === 'dark');
        }
        const storedUnit = localStorage.getItem('meteogh_unit');
        if (storedUnit === 'metric' || storedUnit === 'imperial') {
          setUnitSystemState(storedUnit);
        }
        const storedSaved = localStorage.getItem('meteogh_saved_locations');
        if (storedSaved) {
          setSavedLocations(JSON.parse(storedSaved));
        }
        const storedFavs = localStorage.getItem('meteogh_favorite_stations');
        if (storedFavs) {
          setFavoriteStationIds(JSON.parse(storedFavs));
        }
        const storedLoc = localStorage.getItem('meteogh_active_location');
        if (storedLoc) {
          setActiveLocationState(JSON.parse(storedLoc));
        }
        const storedProvider = localStorage.getItem('meteogh_provider');
        if (
          storedProvider === 'auto' ||
          storedProvider === 'open-meteo' ||
          storedProvider === 'met-no' ||
          storedProvider === 'wttr' ||
          storedProvider === '7timer' ||
          storedProvider === 'openweathermap'
        ) {
          setSupplementaryProviderState(storedProvider);
        }
      } catch {
        // ignore storage errors
      }
    });
  }, []);

  // Auth listener + Cloud SQL preference sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) {
        setUserProfile(null);
        setMfaSessionToken(null);
        setMfaChallengeOpen(false);
        return;
      }
      try {
        const token = await nextUser.getIdToken();
        const res = await fetch('/api/user/preferences', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            user?: UserProfileSnapshot;
            savedLocations?: Array<{
              id: number;
              name: string;
              regionName: string;
              latitude: number;
              longitude: number;
              nearestWigosId?: string | null;
            }>;
            favoriteStations?: Array<{ wigosId: string }>;
          };
          if (data.user) {
            setUserProfile(data.user);
            if (data.user.mfaEnabled) {
              setMfaChallengeOpen(true);
            }
          }
          if (data.user?.unitSystem === 'imperial' || data.user?.unitSystem === 'metric') {
            setUnitSystemState(data.user.unitSystem);
            localStorage.setItem('meteogh_unit', data.user.unitSystem);
          }
          if (data.user?.theme === 'dark' || data.user?.theme === 'light') {
            setThemeState(data.user.theme);
            localStorage.setItem('meteogh_theme', data.user.theme);
            document.documentElement.classList.toggle('dark', data.user.theme === 'dark');
          }
          if (Array.isArray(data.savedLocations) && data.savedLocations.length > 0) {
            const mapped = data.savedLocations.map((l) => ({
              id: l.id,
              localId: `db-${l.id}`,
              name: l.name,
              regionName: l.regionName,
              latitude: l.latitude,
              longitude: l.longitude,
              nearestWigosId: l.nearestWigosId,
            }));
            setSavedLocations(mapped);
            localStorage.setItem('meteogh_saved_locations', JSON.stringify(mapped));
          }
          if (Array.isArray(data.favoriteStations) && data.favoriteStations.length > 0) {
            const favs = data.favoriteStations.map((f) => f.wigosId);
            setFavoriteStationIds(favs);
            localStorage.setItem('meteogh_favorite_stations', JSON.stringify(favs));
          }
        }
      } catch {
        // graceful fallback to localStorage
      }
    }, () => {
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Guard against raw DOM Event objects (e.g. iframe script/WebSocket/HMR events) triggering "[object Event]" overlays
  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (event.reason instanceof Event) {
        event.preventDefault();
      }
    };
    window.addEventListener('unhandledrejection', handleUnhandledRejection, true);
    return () => window.removeEventListener('unhandledrejection', handleUnhandledRejection, true);
  }, []);

  // Track browser tab visibility to avoid unnecessary requests when inactive
  useEffect(() => {
    const handleVisibility = () => {
      isTabVisibleRef.current = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // SSE stream + configurable background polling
  useEffect(() => {
    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource('/api/weather/stream');
      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            type: string;
            generatedAt?: string;
          };
          if (payload.type === 'synop_sync' && payload.generatedAt) {
            setLastSyncAt(payload.generatedAt);
            setConnectionStatus('connected');
          } else if (payload.type === 'sync_error') {
            setConnectionStatus('degraded');
          }
        } catch {
          // ignore parse issue
        }
      };
      eventSource.onerror = () => {
        setConnectionStatus('degraded');
      };
    }

    const timer =
      pollingIntervalMs > 0
        ? setInterval(() => {
            if (isTabVisibleRef.current) {
              setConnectionStatus('syncing');
              queryClient
                .invalidateQueries()
                .then(() => {
                  setLastSyncAt(new Date().toISOString());
                  setConnectionStatus('connected');
                })
                .catch(() => setConnectionStatus('degraded'));
            }
          }, pollingIntervalMs)
        : null;

    const handlePageHide = () => {
      if (eventSource) eventSource.close();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      if (eventSource) eventSource.close();
      if (timer) clearInterval(timer);
    };
  }, [pollingIntervalMs, queryClient]);

  const setActiveLocation = useCallback((loc: ActiveLocation) => {
    setActiveLocationState(loc);
    try {
      localStorage.setItem('meteogh_active_location', JSON.stringify(loc));
    } catch {
      // ignore
    }
  }, []);

  const detectUserLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeolocationError('Geolocation is not supported by your browser.');
      toast.error('Geolocation is not supported in this browser.');
      return;
    }
    setIsLocating(true);
    setGeolocationError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const regionName = resolveRegionFromCoordinates(lat, lon);
        const insideGhana = lat >= 4.5 && lat <= 11.4 && lon >= -3.5 && lon <= 1.4;
        const name = insideGhana ? `My Location (${regionName.replace(' Region', '')})` : 'My GPS Location';
        setActiveLocation({
          name,
          regionName,
          latitude: lat,
          longitude: lon,
          source: 'geolocation',
        });
        setIsLocating(false);
        toast.success(`Location detected: ${lat.toFixed(3)}°, ${lon.toFixed(3)}°`);
      },
      (err) => {
        setIsLocating(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Search a city or click on the Ghana map.'
            : 'Unable to acquire GPS coordinates.';
        setGeolocationError(msg);
        toast.error(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [setActiveLocation]);

  const isAdmin = useMemo(
    () =>
      Boolean(
        user &&
          isAdminAccount(userProfile, {
            email: user.email ?? undefined,
            email_verified: user.emailVerified,
          })
      ),
    [user, userProfile]
  );

  const syncUserPrefsToServer = useCallback(
    async (nextUnit: UnitSystem, nextTheme: 'light' | 'dark') => {
      if (!user || !isAdmin) return;
      try {
        const token = await user.getIdToken();
        await fetch('/api/user/preferences', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ unitSystem: nextUnit, theme: nextTheme }),
        });
      } catch {
        // silent fallback
      }
    },
    [isAdmin, user]
  );

  const setUnitSystem = useCallback(
    (u: UnitSystem) => {
      setUnitSystemState(u);
      try {
        localStorage.setItem('meteogh_unit', u);
      } catch {
        // ignore
      }
      syncUserPrefsToServer(u, theme);
    },
    [syncUserPrefsToServer, theme]
  );

  const setSupplementaryProvider = useCallback((p: SupplementaryForecastProvider) => {
    setSupplementaryProviderState(p);
    try {
      localStorage.setItem('meteogh_provider', p);
    } catch {
      // ignore
    }
  }, []);

  const setTheme = useCallback(
    (t: 'light' | 'dark') => {
      setThemeState(t);
      document.documentElement.classList.toggle('dark', t === 'dark');
      try {
        localStorage.setItem('meteogh_theme', t);
      } catch {
        // ignore
      }
      syncUserPrefsToServer(unitSystem, t);
    },
    [syncUserPrefsToServer, unitSystem]
  );

  const triggerManualRefresh = useCallback(async () => {
    setConnectionStatus('syncing');
    try {
      await queryClient.invalidateQueries();
      setLastSyncAt(new Date().toISOString());
      setConnectionStatus('connected');
      toast.success('Meteorological telemetry refreshed');
    } catch {
      setConnectionStatus('degraded');
      toast.error('Refresh failed — displaying cached observations');
    }
  }, [queryClient]);

  const saveLocationItem = useCallback(
    async (loc: Omit<SavedLocationEntry, 'localId'>) => {
      const localId = `loc-${Date.now()}`;
      const nextList = [
        ...savedLocations.filter(
          (item) =>
            !(
              Math.abs(item.latitude - loc.latitude) < 0.01 &&
              Math.abs(item.longitude - loc.longitude) < 0.01
            )
        ),
        { ...loc, localId },
      ];
      setSavedLocations(nextList);
      localStorage.setItem('meteogh_saved_locations', JSON.stringify(nextList));

      if (user && isAdmin) {
        try {
          const token = await user.getIdToken();
          const res = await fetch('/api/user/preferences', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action: 'save_location', ...loc }),
          });
          if (res.ok) {
            const json = (await res.json()) as { savedLocation?: { id: number } };
            if (json.savedLocation?.id) {
              const updated = nextList.map((entry) =>
                entry.localId === localId ? { ...entry, id: json.savedLocation!.id } : entry
              );
              setSavedLocations(updated);
              localStorage.setItem('meteogh_saved_locations', JSON.stringify(updated));
            }
          }
        } catch {
          // keep local copy
        }
      }
      toast.success(`Saved ${loc.name} to your locations`);
    },
    [isAdmin, savedLocations, user]
  );

  const removeSavedLocation = useCallback(
    async (localId: string, dbId?: number) => {
      const next = savedLocations.filter((l) => l.localId !== localId);
      setSavedLocations(next);
      localStorage.setItem('meteogh_saved_locations', JSON.stringify(next));

      if (user && isAdmin && dbId) {
        try {
          const token = await user.getIdToken();
          await fetch(`/api/user/preferences?locationId=${dbId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch {
          // ignore
        }
      }
    },
    [isAdmin, savedLocations, user]
  );

  const toggleFavoriteStation = useCallback(
    async (wigosId: string, stationName: string) => {
      const exists = favoriteStationIds.includes(wigosId);
      const next = exists
        ? favoriteStationIds.filter((id) => id !== wigosId)
        : [...favoriteStationIds, wigosId];
      setFavoriteStationIds(next);
      localStorage.setItem('meteogh_favorite_stations', JSON.stringify(next));

      if (user && isAdmin) {
        try {
          const token = await user.getIdToken();
          await fetch('/api/user/preferences', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              action: 'toggle_favorite_station',
              wigosId,
              stationName,
            }),
          });
        } catch {
          // ignore
        }
      }
      toast.success(
        exists
          ? `Removed ${stationName} from favorites`
          : `Added ${stationName} to favorite stations`
      );
    },
    [favoriteStationIds, isAdmin, user]
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleAuthProvider);
      toast.success('Signed in with Google');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Google Sign-In failed');
    }
  }, []);

  const logout = useCallback(async () => {
    setMfaSessionToken(null);
    setMfaChallengeOpen(false);
    setUserProfile(null);
    await signOut(auth);
    toast.success('Signed out');
  }, []);

  const lockMfaSession = useCallback(() => {
    setMfaSessionToken(null);
    if (userProfile?.mfaEnabled) {
      setMfaChallengeOpen(true);
    }
    toast.info('MFA session locked — verification required for protected actions');
  }, [userProfile?.mfaEnabled]);

  const logUsageActivity = useCallback(
    async (eventType: string, detail: string, regionName?: string) => {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        await fetch('/api/user/usage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...(mfaSessionToken ? { 'X-MFA-Session': mfaSessionToken } : {}),
          },
          body: JSON.stringify({ eventType, detail, regionName }),
        });
      } catch {
        // silent telemetry log fallback
      }
    },
    [mfaSessionToken, user]
  );

  const getIdToken = useCallback(async () => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);

  const mfaVerified = !userProfile?.mfaEnabled || Boolean(mfaSessionToken);

  const value = useMemo<WeatherAppContextValue>(
    () => ({
      activeLocation,
      setActiveLocation,
      detectUserLocation,
      isLocating,
      geolocationError,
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
      saveLocationItem,
      removeSavedLocation,
      favoriteStationIds,
      toggleFavoriteStation,
      user,
      userProfile,
      isAdmin,
      setUserProfile,
      authLoading,
      signInWithGoogle,
      logout,
      getIdToken,
      mfaSessionToken,
      mfaVerified,
      mfaChallengeOpen,
      setMfaChallengeOpen,
      setMfaSessionToken,
      lockMfaSession,
      logUsageActivity,
    }),
    [
      activeLocation,
      setActiveLocation,
      detectUserLocation,
      isLocating,
      geolocationError,
      unitSystem,
      setUnitSystem,
      supplementaryProvider,
      setSupplementaryProvider,
      theme,
      setTheme,
      pollingIntervalMs,
      lastSyncAt,
      connectionStatus,
      triggerManualRefresh,
      savedLocations,
      saveLocationItem,
      removeSavedLocation,
      favoriteStationIds,
      toggleFavoriteStation,
      user,
      userProfile,
      isAdmin,
      authLoading,
      signInWithGoogle,
      logout,
      getIdToken,
      mfaSessionToken,
      mfaVerified,
      mfaChallengeOpen,
      lockMfaSession,
      logUsageActivity,
    ]
  );

  return <WeatherAppContext.Provider value={value}>{children}</WeatherAppContext.Provider>;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 120 * 1000,
            retry: 2,
            retryDelay: (attempt) => Math.min(4000, 500 * 2 ** attempt),
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <RootErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <WeatherStateProvider>
          {children}
          <Toaster richColors position="bottom-right" />
        </WeatherStateProvider>
      </QueryClientProvider>
    </RootErrorBoundary>
  );
}

export function useWeatherApp() {
  const ctx = useContext(WeatherAppContext);
  if (!ctx) {
    throw new Error('useWeatherApp must be used inside AppProviders');
  }
  return ctx;
}
