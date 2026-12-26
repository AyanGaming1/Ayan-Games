import { parseResponseSafe } from './http';

export type ServerRegionId = 'eu-west3' | 'us-east1' | 'me-central1' | 'ap-south1';
export type PreferredRegionId = 'auto' | ServerRegionId;

export interface GameServerRegion {
  id: ServerRegionId;
  label: string;
  city: string;
  flag: string;
  description: string;
  isPrimary?: boolean;
}

export const GAME_SERVER_REGIONS: GameServerRegion[] = [
  {
    id: 'eu-west3',
    label: 'Europe',
    city: 'Frankfurt',
    flag: '🇪🇺',
    description: 'Primary low-latency global hub',
    isPrimary: true,
  },
  {
    id: 'us-east1',
    label: 'Americas',
    city: 'US-East',
    flag: '🇺🇸',
    description: 'North & South America routing',
  },
  {
    id: 'me-central1',
    label: 'Middle East',
    city: 'Doha / Gulf',
    flag: '🇶🇦',
    description: 'Gulf & MENA regional tag',
  },
  {
    id: 'ap-south1',
    label: 'Asia-Pacific',
    city: 'Mumbai / APAC',
    flag: '🌏',
    description: 'Asia & Oceania regional tag',
  },
];

const REGION_STORAGE_KEY = 'ayangames_server_region';

export function getSavedPreferredRegion(): PreferredRegionId {
  try {
    const val = localStorage.getItem(REGION_STORAGE_KEY);
    if (
      val === 'auto' ||
      val === 'eu-west3' ||
      val === 'us-east1' ||
      val === 'me-central1' ||
      val === 'ap-south1'
    ) {
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function savePreferredRegion(region: PreferredRegionId): void {
  try {
    localStorage.setItem(REGION_STORAGE_KEY, region);
  } catch {
    // ignore storage errors
  }
}

export function resolveConcreteRegion(preferred: PreferredRegionId): ServerRegionId {
  if (preferred !== 'auto') return preferred;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.startsWith('America/')) return 'us-east1';
    if (
      tz.startsWith('Asia/Qatar') ||
      tz.startsWith('Asia/Dubai') ||
      tz.startsWith('Asia/Riyadh') ||
      tz.startsWith('Asia/Kuwait') ||
      tz.startsWith('Asia/Bahrain') ||
      tz.startsWith('Asia/Muscat')
    ) {
      return 'me-central1';
    }
    if (tz.startsWith('Asia/') || tz.startsWith('Australia/') || tz.startsWith('Pacific/')) {
      return 'ap-south1';
    }
  } catch {
    // fallback below
  }
  return 'eu-west3';
}

export function getRegionMeta(regionId?: string): GameServerRegion {
  return GAME_SERVER_REGIONS.find(r => r.id === regionId) || GAME_SERVER_REGIONS[0];
}

export async function measureServerLatencyMs(): Promise<number | null> {
  const start = performance.now();
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    const parsed = await parseResponseSafe(res);
    if (!parsed.ok) return null;
    return Math.max(1, Math.round(performance.now() - start));
  } catch {
    return null;
  }
}
