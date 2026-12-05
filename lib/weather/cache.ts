interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
}

declare global {
  var _meteoGhCache: Map<string, CacheEntry<unknown>> | undefined;
  var _meteoGhRateLimits: Map<string, { count: number; resetAt: number }> | undefined;
}

const memoryCache: Map<string, CacheEntry<unknown>> =
  global._meteoGhCache ?? new Map<string, CacheEntry<unknown>>();
global._meteoGhCache = memoryCache;

const rateLimitStore: Map<string, { count: number; resetAt: number }> =
  global._meteoGhRateLimits ?? new Map<string, { count: number; resetAt: number }>();
global._meteoGhRateLimits = rateLimitStore;

export async function getCachedValue<T>(key: string): Promise<T | null> {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export async function setCachedValue<T>(
  key: string,
  value: T,
  ttlSeconds: number
): Promise<void> {
  memoryCache.set(key, {
    value,
    createdAt: Date.now(),
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

export function checkRateLimit(
  identifier: string,
  maxRequests = 120,
  windowSeconds = 60
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const current = rateLimitStore.get(identifier);
  if (!current || now > current.resetAt) {
    const next = { count: 1, resetAt: now + windowSeconds * 1000 };
    rateLimitStore.set(identifier, next);
    return { allowed: true, remaining: maxRequests - 1, resetAt: next.resetAt };
  }
  if (current.count >= maxRequests) {
    return { allowed: false, remaining: 0, resetAt: current.resetAt };
  }
  current.count += 1;
  return { allowed: true, remaining: maxRequests - current.count, resetAt: current.resetAt };
}

export async function fetchWithRetry(
  url: string,
  options: RequestInit & { timeoutMs?: number; retries?: number } = {}
): Promise<Response> {
  const { timeoutMs = 8000, retries = 2, ...init } = options;
  const safeUrl = url.split('?')[0];
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status} from ${safeUrl}`);
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? new Error(err.message.split('?')[0]) : err;
    }
    if (attempt < retries) {
      const backoffMs = Math.min(3000, 350 * 2 ** attempt);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Request failed: ${safeUrl}`);
}
