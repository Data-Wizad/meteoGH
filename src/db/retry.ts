export function isTransientSqlDisconnect(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { message?: string; code?: string };
  const msg = (err.message || '').toLowerCase();
  const code = err.code || '';

  return (
    msg.includes('connection terminated') ||
    msg.includes('connection closed') ||
    msg.includes('client has encountered a connection error') ||
    msg.includes('terminating connection due to administrator command') ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03'
  );
}

export async function withSqlRetry<T>(operation: () => Promise<T>, retries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (attempt < retries && isTransientSqlDisconnect(error)) {
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 150));
        continue;
      }
      throw error;
    }
  }
}
