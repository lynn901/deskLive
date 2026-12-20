import type { RealEnvironmentSnapshot } from '../scene/realEnvLogic';

export interface GeoLocationChoice {
  name: string;
  regionLabel?: string;
  latitude: number;
  longitude: number;
  source: 'gps' | 'ip' | 'manual';
}

export const QUICK_CITY_PRESETS: ReadonlyArray<GeoLocationChoice> = [
  { name: '北京', regionLabel: '中国', latitude: 39.9042, longitude: 116.4074, source: 'manual' },
  { name: '上海', regionLabel: '中国', latitude: 31.2304, longitude: 121.4737, source: 'manual' },
  { name: '东京', regionLabel: '日本', latitude: 35.6762, longitude: 139.6503, source: 'manual' },
  { name: '旧金山', regionLabel: '美国', latitude: 37.7749, longitude: -122.4194, source: 'manual' },
  { name: '伦敦', regionLabel: '英国', latitude: 51.5072, longitude: -0.1276, source: 'manual' },
  { name: '悉尼', regionLabel: '澳大利亚', latitude: -33.8688, longitude: 151.2093, source: 'manual' },
];

interface OpenMeteoCurrentResponse {
  elevation?: number;
  utc_offset_seconds?: number;
  timezone?: string;
  current?: {
    temperature_2m?: number;
    is_day?: number;
    precipitation?: number;
    rain?: number;
    snowfall?: number;
    weather_code?: number;
    cloud_cover?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
  };
}

interface NominatimReverseResponse {
  address?: {
    city?: string;
    town?: string;
    municipality?: string;
    county?: string;
    state?: string;
    country?: string;
  };
  name?: string;
}

interface GeoJsIpResponse {
  city?: string;
  region?: string;
  country?: string;
  latitude?: string | number;
  longitude?: string | number;
}

interface OpenMeteoGeocodeResponse {
  results?: Array<{
    name?: string;
    admin1?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
  }>;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 7000,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

function requestBrowserGeolocation(timeoutMs = 6500): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('浏览器不支持地理定位'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      (err) => {
        reject(new Error(err.message || '定位权限未开启'));
      },
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 5 * 60 * 1000,
      },
    );
  });
}

async function reverseGeocodePlaceName(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<{ name: string; regionLabel?: string } | null> {
  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude.toFixed(4))}` +
      `&lon=${encodeURIComponent(longitude.toFixed(4))}&zoom=10&accept-language=zh-CN`;
    const data = await fetchJsonWithTimeout<NominatimReverseResponse>(url, 4500, signal);
    const addr = data.address;
    const rawName =
      addr?.city?.trim() ||
      addr?.municipality?.trim() ||
      addr?.town?.trim() ||
      addr?.county?.trim() ||
      addr?.state?.trim() ||
      data.name?.trim();
    if (!rawName) return null;
    const cleanName = rawName.endsWith('市') && rawName.length >= 3 ? rawName.slice(0, -1) : rawName;
    const region = addr?.country?.trim();
    return {
      name: cleanName,
      regionLabel: region && region !== rawName && region !== cleanName ? region : undefined,
    };
  } catch {
    return null;
  }
}

async function detectIpLocation(signal?: AbortSignal): Promise<GeoLocationChoice> {
  const data = await fetchJsonWithTimeout<GeoJsIpResponse>(
    'https://get.geojs.io/v1/ip/geo.json',
    5500,
    signal,
  );
  const lat = Number(data.latitude);
  const lon = Number(data.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('无法解析当前位置坐标');
  }
  const localized = await reverseGeocodePlaceName(lat, lon, signal);
  return {
    name: localized?.name || data.city?.trim() || data.region?.trim() || '当前位置',
    regionLabel: localized?.regionLabel || data.country?.trim(),
    latitude: lat,
    longitude: lon,
    source: 'ip',
  };
}

/**
 * Resolves the user's current real-world location:
 * 1) Prefers browser Geolocation API
 * 2) Falls back seamlessly to IP-based approximate location if permission is denied or unavailable
 */
export async function detectCurrentLocation(signal?: AbortSignal): Promise<GeoLocationChoice> {
  try {
    const coords = await requestBrowserGeolocation(6000);
    const place = await reverseGeocodePlaceName(coords.latitude, coords.longitude, signal);
    return {
      name: place?.name || '当前位置',
      regionLabel: place?.regionLabel,
      latitude: coords.latitude,
      longitude: coords.longitude,
      source: 'gps',
    };
  } catch {
    return detectIpLocation(signal);
  }
}

function formatCoordinateFallback(latitude: number, longitude: number): string {
  const ns = latitude >= 0 ? 'N' : 'S';
  const ew = longitude >= 0 ? 'E' : 'W';
  return `${Math.abs(latitude).toFixed(1)}°${ns} ${Math.abs(longitude).toFixed(1)}°${ew}`;
}

/**
 * Fetches live local weather, timezone offset, wind, and daylight state for given coordinates
 * via Open-Meteo (free, CORS-enabled, real meteorological data).
 */
export async function fetchRealEnvironmentForLocation(
  location: GeoLocationChoice,
  signal?: AbortSignal,
): Promise<RealEnvironmentSnapshot> {
  const lat = Number(location.latitude.toFixed(4));
  const lon = Number(location.longitude.toFixed(4));
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current:
      'temperature_2m,is_day,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m',
    timezone: 'auto',
    wind_speed_unit: 'kmh',
  });
  const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
  const data = await fetchJsonWithTimeout<OpenMeteoCurrentResponse>(url, 7500, signal);
  const cur = data.current;
  if (!cur) {
    throw new Error('气象服务返回数据不完整');
  }

  const fallbackOffsetSec = -new Date().getTimezoneOffset() * 60;
  const utcOffsetSeconds =
    typeof data.utc_offset_seconds === 'number' && Number.isFinite(data.utc_offset_seconds)
      ? data.utc_offset_seconds
      : fallbackOffsetSec;

  const cleanName =
    location.name && location.name !== '当前位置'
      ? location.name
      : formatCoordinateFallback(lat, lon);

  return {
    locationName: cleanName,
    regionLabel: location.regionLabel,
    latitude: lat,
    longitude: lon,
    elevationM:
      typeof data.elevation === 'number' && Number.isFinite(data.elevation)
        ? data.elevation
        : undefined,
    utcOffsetSeconds,
    timezone: data.timezone,
    observedAt: new Date(),
    source: location.source,
    weather: {
      weatherCode: typeof cur.weather_code === 'number' ? cur.weather_code : 0,
      temperatureC: typeof cur.temperature_2m === 'number' ? cur.temperature_2m : 18,
      cloudCoverPct: typeof cur.cloud_cover === 'number' ? cur.cloud_cover : 15,
      precipitationMm: typeof cur.precipitation === 'number' ? cur.precipitation : 0,
      rainMm: typeof cur.rain === 'number' ? cur.rain : 0,
      snowfallCm: typeof cur.snowfall === 'number' ? cur.snowfall : 0,
      windSpeedKmh: typeof cur.wind_speed_10m === 'number' ? cur.wind_speed_10m : 8,
      windDirectionFromDeg:
        typeof cur.wind_direction_10m === 'number' ? cur.wind_direction_10m : 255,
      isDay: typeof cur.is_day === 'number' ? cur.is_day === 1 : undefined,
    },
  };
}

/**
 * Searches real cities worldwide by Chinese or English name using Open-Meteo Geocoding API.
 */
export async function searchRealCities(
  query: string,
  signal?: AbortSignal,
): Promise<GeoLocationChoice[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const params = new URLSearchParams({
    name: trimmed,
    count: '5',
    language: 'zh',
    format: 'json',
  });
  const url = `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`;
  const data = await fetchJsonWithTimeout<OpenMeteoGeocodeResponse>(url, 6000, signal);
  const results = data.results ?? [];
  return results
    .filter(
      (r): r is { name: string; admin1?: string; country?: string; latitude: number; longitude: number } =>
        Boolean(r.name) && typeof r.latitude === 'number' && typeof r.longitude === 'number',
    )
    .map((r) => ({
      name: r.name,
      regionLabel: [r.admin1, r.country].filter((s) => s && s !== r.name).join(' · '),
      latitude: r.latitude,
      longitude: r.longitude,
      source: 'manual' as const,
    }));
}
