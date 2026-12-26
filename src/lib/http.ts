export const RATE_LIMIT_WAIT_MS = 5000;

export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  rateLimited: boolean;
  data: T | null;
  error: string | null;
  rawText: string;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRateLimitedResponse(status: number, rawText: string): boolean {
  if (status === 429) return true;
  if (!rawText) return false;
  return /rate\s*exceeded|too many requests|rate\s*limit/i.test(rawText);
}

export async function parseResponseSafe<T = any>(res: Response): Promise<SafeJsonResult<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      rateLimited: res.status === 429,
      data: null,
      error: res.status === 429
        ? 'Rate exceeded. Please wait 5 seconds and try again.'
        : 'Could not read server response.',
      rawText: '',
    };
  }

  const rateLimited = isRateLimitedResponse(res.status, rawText);
  if (rateLimited) {
    return {
      ok: false,
      status: res.status || 429,
      rateLimited: true,
      data: null,
      error: 'Rate exceeded. Waiting 5 seconds before trying again...',
      rawText,
    };
  }

  if (!rawText.trim()) {
    return {
      ok: res.ok,
      status: res.status,
      rateLimited: false,
      data: null,
      error: res.ok ? null : `Request failed (${res.status}).`,
      rawText,
    };
  }

  try {
    const parsed = JSON.parse(rawText) as T;
    const errorMsg =
      !res.ok && parsed && typeof parsed === 'object' && 'error' in (parsed as any)
        ? String((parsed as any).error || `Request failed (${res.status}).`)
        : !res.ok
        ? `Request failed (${res.status}).`
        : null;

    return {
      ok: res.ok,
      status: res.status,
      rateLimited: false,
      data: parsed,
      error: errorMsg,
      rawText,
    };
  } catch {
    return {
      ok: false,
      status: res.status,
      rateLimited: false,
      data: null,
      error: res.ok
        ? 'Server returned an unexpected response.'
        : rawText.trim().slice(0, 140) || `Request failed (${res.status}).`,
      rawText,
    };
  }
}

export interface RateLimitRetryOptions {
  retries?: number;
  waitMs?: number;
  onRateLimitWait?: (waitMs: number, attempt: number) => void;
}

export async function fetchJsonWithRateLimitWait<T = any>(
  url: string,
  init?: RequestInit,
  options?: RateLimitRetryOptions
): Promise<SafeJsonResult<T>> {
  const retries = options?.retries ?? 1;
  const waitMs = options?.waitMs ?? RATE_LIMIT_WAIT_MS;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, init);
    const parsed = await parseResponseSafe<T>(res);

    if (parsed.rateLimited && attempt < retries) {
      options?.onRateLimitWait?.(waitMs, attempt + 1);
      await sleep(waitMs);
      continue;
    }

    return parsed;
  }

  return {
    ok: false,
    status: 429,
    rateLimited: true,
    data: null,
    error: 'Rate exceeded. Please wait 5 seconds and try again.',
    rawText: '',
  };
}
