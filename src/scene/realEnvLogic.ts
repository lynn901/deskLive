import { DAYS_PER_YEAR, formatWorldDate } from './ecologyLogic';
import {
  clampPrecipitationIntensity,
  computeMoonPhaseAppearance,
  formatWindDirectionLabel,
  type TimeOfDay,
  type WeatherType,
} from './physicsLogic';
import type { TerrainPresetId } from './terrainMath';

export type DesktopSeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';

export const STANDARD_DESKLIVE_ENV_KEYS = [
  'DESKLIVE_LOCATION',
  'DESKLIVE_REGION',
  'DESKLIVE_LAT',
  'DESKLIVE_LON',
  'DESKLIVE_ELEVATION_M',
  'DESKLIVE_TIMEZONE',
  'DESKLIVE_WEATHER',
  'DESKLIVE_WEATHER_CODE',
  'DESKLIVE_TEMP_C',
  'DESKLIVE_CLOUD_PCT',
  'DESKLIVE_PRECIP_MM',
  'DESKLIVE_WIND_KMH',
  'DESKLIVE_WIND_DIR_DEG',
  'DESKLIVE_IS_DAY',
  'DESKLIVE_SEASON',
  'DESKLIVE_MOON_PHASE',
  'DESKLIVE_TERRAIN_PRESET',
] as const;

export type DesktopEnvKey = (typeof STANDARD_DESKLIVE_ENV_KEYS)[number];
export type DesktopEnvVariables = Record<DesktopEnvKey, string>;

export interface RealWeatherObservation {
  /** WMO weather interpretation code (0..99). */
  weatherCode: number;
  /** Ambient 2m temperature in Celsius. */
  temperatureC: number;
  /** Cloud cover percentage [0..100]. */
  cloudCoverPct: number;
  /** Total precipitation rate in mm/h. */
  precipitationMm: number;
  /** Liquid rain rate in mm/h. */
  rainMm: number;
  /** Snowfall rate in cm/h. */
  snowfallCm: number;
  /** 10m wind speed in km/h. */
  windSpeedKmh: number;
  /** Meteorological wind direction (degrees the wind blows FROM: 0=N, 90=E, 180=S, 270=W). */
  windDirectionFromDeg: number;
  /** Optional API daylight flag (true = daytime, false = nighttime). */
  isDay?: boolean;
}

export interface RealEnvironmentSnapshot {
  locationName: string;
  regionLabel?: string;
  latitude: number;
  longitude: number;
  /** Optional site elevation above sea level in meters (e.g. from Open-Meteo `elevation`). */
  elevationM?: number;
  /** Local UTC offset in seconds at the target location (e.g. +28800 for UTC+8, -28800 for UTC-8). */
  utcOffsetSeconds: number;
  timezone?: string;
  /** Observation instant (UTC timestamp). */
  observedAt: Date;
  /** Source of coordinates for gentle user feedback. */
  source: 'gps' | 'ip' | 'manual';
  weather: RealWeatherObservation;
}

export interface MappedForestWeather {
  weather: WeatherType;
  weatherLabel: string;
  rainIntensity: number;
  snowIntensity: number;
  windStrength: number;
  windDirectionDeg: number;
}

export interface RealCelestialState {
  timeOfDay: TimeOfDay;
  solarAltitudeDeg: number;
  solarCompassAzimuthDeg: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  moonPhase: number;
  moonPhaseLabel: string;
  localHourFloat: number;
}

export interface ForestEnvironmentConfig {
  locationName: string;
  regionLabel: string;
  source: 'gps' | 'ip' | 'manual';
  latitude: number;
  longitude: number;
  elevationM?: number;
  timezone: string;
  isSouthernHemisphere: boolean;
  localDateLabel: string;
  localTimeLabel: string;
  temperatureC: number;
  windSpeedKmh: number;
  windDirectionFromDeg: number;
  windDirectionLabel: string;
  weatherCode: number;
  cloudCoverPct: number;
  precipitationMm: number;
  weatherLabel: string;
  seasonLabel: string;
  seasonKey: DesktopSeasonKey;
  recommendedTerrainPreset: TerrainPresetId;
  solarTerm: string;
  moonPhaseLabel: string;
  /** Ready-to-apply StorybookWorld parameters */
  worldDay: number;
  timeOfDay: TimeOfDay;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  moonPhase: number;
  weather: WeatherType;
  rainIntensity: number;
  snowIntensity: number;
  windStrength: number;
  windDirectionDeg: number;
  /** Standardized DESKLIVE_* environment variables matching Bridge Contract v1. */
  envVars: DesktopEnvVariables;
}

export interface LocalWallClockParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  dayOfYear: number; // 0..364.999
  hourFloat: number; // 0..24
}

const SYNODIC_MONTH_DAYS = 29.530588853;
// Reference astronomical New Moon: 2000-01-06 18:14:00 UTC
const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function formatUtcOffsetTimezone(utcOffsetSeconds: number): string {
  const safeOffset = Number.isFinite(utcOffsetSeconds) ? Math.round(utcOffsetSeconds) : 0;
  const sign = safeOffset >= 0 ? '+' : '-';
  const absMin = Math.round(Math.abs(safeOffset) / 60);
  const hours = Math.floor(absMin / 60);
  const minutes = absMin % 60;
  return `UTC${sign}${pad2(hours)}:${pad2(minutes)}`;
}

/**
 * Recommends a 3D terrain preset ('highland' | 'valley' | 'plains') based on geographic elevation
 * and climate cues:
 * - >= 750 m elevation (or sub-arctic alpine cold plateau) -> 'highland'
 * - <= 65 m elevation (coastal deltas, river plains, low flatlands) -> 'plains'
 * - intermediate hills / basins / unknown elevation -> 'valley'
 */
export function recommendTerrainPresetForLocation(input: {
  elevationM?: number;
  latitude: number;
  longitude?: number;
  weather?: RealWeatherObservation;
}): TerrainPresetId {
  const elev = input.elevationM;
  if (typeof elev === 'number' && Number.isFinite(elev)) {
    if (elev >= 750) return 'highland';
    if (elev <= 65) return 'plains';
    return 'valley';
  }
  const absLat = Math.abs(Number.isFinite(input.latitude) ? input.latitude : 0);
  if (absLat >= 60 && (input.weather?.temperatureC ?? 10) <= 2) {
    return 'highland';
  }
  return 'valley';
}

/**
 * Sanitizes and escapes a string for safe inclusion inside POSIX shell single quotes (`'...'`).
 * Control characters (NUL/CR/LF) are neutralized so a value can never break out of an `export` line.
 */
export function escapePosixShellSingleQuoted(value: string): string {
  const cleaned = String(value)
    .replace(/\0/g, '')
    .replace(/[\r\n]+/g, ' ');
  return `'${cleaned.replace(/'/g, "'\\''")}'`;
}

/**
 * Formats a `DESKLIVE_*` environment variable dictionary as a POSIX-compliant shell script
 * (`export KEY='value'`), strictly rejecting unsafe key names and quoting all values.
 */
export function formatShellEnvExports(
  envVars: Record<string, string>,
  options: { includeHeader?: boolean } = {},
): string {
  const validKeyPattern = /^[A-Z_][A-Z0-9_]*$/;
  const standardSet = new Set<string>(STANDARD_DESKLIVE_ENV_KEYS);
  const orderedKeys: string[] = [];

  for (const key of STANDARD_DESKLIVE_ENV_KEYS) {
    if (Object.prototype.hasOwnProperty.call(envVars, key)) {
      orderedKeys.push(key);
    }
  }
  const extraKeys = Object.keys(envVars)
    .filter((k) => !standardSet.has(k) && validKeyPattern.test(k))
    .sort();
  orderedKeys.push(...extraKeys);

  const lines: string[] = [];
  if (options.includeHeader !== false) {
    lines.push('# DeskLive live geographic & weather environment variables');
  }
  for (const key of orderedKeys) {
    if (!validKeyPattern.test(key)) continue;
    const rawVal = envVars[key] ?? '';
    lines.push(`export ${key}=${escapePosixShellSingleQuoted(rawVal)}`);
  }
  return lines.join('\n');
}

/**
 * Extracts local wall-clock calendar & time components for a given UTC Date + location UTC offset.
 */
export function getLocalWallClockParts(
  date: Date,
  utcOffsetSeconds: number,
): LocalWallClockParts {
  const shifted = new Date(date.getTime() + utcOffsetSeconds * 1000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();

  const yearStartMs = Date.UTC(year, 0, 1, 0, 0, 0);
  const currentDayMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const rawDayOfYear = (currentDayMs - yearStartMs) / 86_400_000;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInYear = isLeap ? 366 : 365;
  const normalizedDayOfYear = clamp((rawDayOfYear / daysInYear) * DAYS_PER_YEAR, 0, DAYS_PER_YEAR - 0.001);
  const hourFloat = hour + minute / 60 + second / 3600;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfYear: normalizedDayOfYear,
    hourFloat,
  };
}

/**
 * Computes the forest's ecological worldDay (0..364 inside the chosen ecological year) from
 * real-world calendar date and latitude. Southern Hemisphere locations (< 0°) shift by half a
 * year so December renders as lush summer and June renders as winter dormancy.
 */
export function computeEcologicalWorldDay(
  date: Date,
  latitude: number,
  utcOffsetSeconds: number,
  baseYearIndex = 0,
): { worldDay: number; ecologicalDayOfYear: number; isSouthernHemisphere: boolean } {
  const clock = getLocalWallClockParts(date, utcOffsetSeconds);
  const isSouthernHemisphere = latitude < 0;
  const shiftedDayOfYear = isSouthernHemisphere
    ? (clock.dayOfYear + DAYS_PER_YEAR * 0.5) % DAYS_PER_YEAR
    : clock.dayOfYear;
  const safeYearIndex = Math.max(0, Math.floor(baseYearIndex));
  const worldDay = safeYearIndex * DAYS_PER_YEAR + Math.round(shiftedDayOfYear);
  return {
    worldDay,
    ecologicalDayOfYear: shiftedDayOfYear,
    isSouthernHemisphere,
  };
}

/**
 * Computes astronomical synodic lunar phase in [0, 1):
 * 0.00 = 新月, 0.25 = 上弦月, 0.50 = 满月, 0.75 = 下弦月.
 */
export function computeRealLunarPhase(date: Date): number {
  const daysSinceRef = (date.getTime() - NEW_MOON_EPOCH_MS) / 86_400_000;
  const cycles = daysSinceRef / SYNODIC_MONTH_DAYS;
  return ((cycles % 1) + 1) % 1;
}

/**
 * Computes real solar altitude & compass azimuth (NOAA simplified solar position)
 * and maps them into the 3D valley's daylight/nighttime lighting & visible moon sky arc.
 */
export function computeRealCelestialPosition(
  date: Date,
  latitude: number,
  longitude: number,
  utcOffsetSeconds: number,
  apiIsDay?: boolean,
): RealCelestialState {
  const safeLat = clamp(latitude, -89.5, 89.5);
  const safeLon = clamp(longitude, -180, 180);
  const clock = getLocalWallClockParts(date, utcOffsetSeconds);

  // Day of year in UTC for solar declination & equation of time
  const utcYearStart = Date.UTC(date.getUTCFullYear(), 0, 1, 0, 0, 0);
  const utcDoy = (date.getTime() - utcYearStart) / 86_400_000;
  const gamma = (2 * Math.PI * utcDoy) / 365;

  const eqTimeMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const declRad =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const utcMinutes =
    date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const trueSolarMinutes = ((utcMinutes + eqTimeMin + 4 * safeLon) % 1440 + 1440) % 1440;
  const hourAngleDeg = trueSolarMinutes / 4 - 180;
  const hourAngleRad = (hourAngleDeg * Math.PI) / 180;
  const latRad = (safeLat * Math.PI) / 180;

  const sinAlt =
    Math.sin(latRad) * Math.sin(declRad) +
    Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad);
  const altRad = Math.asin(clamp(sinAlt, -1, 1));
  const solarAltitudeDeg = (altRad * 180) / Math.PI;

  const cosAlt = Math.max(1e-5, Math.cos(altRad));
  const cosLat = Math.max(1e-5, Math.cos(latRad));
  const cosAz = clamp((Math.sin(declRad) - Math.sin(latRad) * sinAlt) / (cosLat * cosAlt), -1, 1);
  const rawAzDeg = (Math.acos(cosAz) * 180) / Math.PI;
  const solarCompassAzimuthDeg =
    hourAngleDeg > 0 ? (360 - rawAzDeg) % 360 : rawAzDeg % 360;

  const isDay = typeof apiIsDay === 'boolean' ? apiIsDay : solarAltitudeDeg > -1.5;
  const timeOfDay: TimeOfDay = isDay ? 'day' : 'night';

  const moonPhase = computeRealLunarPhase(date);
  const moonAppearance = computeMoonPhaseAppearance(moonPhase);

  if (timeOfDay === 'day') {
    // Map real compass azimuth (0=N, 90=E, 180=S, 270=W) into scene azimuth where 180=-Z(N), 90=+X(E), 0=+Z(S), 270=-X(W)
    const sceneAzimuth = Math.round(((180 - solarCompassAzimuthDeg) % 360 + 360) % 360) % 360;
    const sceneElevation = Math.round(clamp(solarAltitudeDeg, 10, 82));
    return {
      timeOfDay,
      solarAltitudeDeg,
      solarCompassAzimuthDeg,
      sunElevationDeg: sceneElevation,
      sunAzimuthDeg: sceneAzimuth,
      moonPhase,
      moonPhaseLabel: moonAppearance.phaseLabel,
      localHourFloat: clock.hourFloat,
    };
  }

  // Nighttime: place moon smoothly along the visible valley ridge arc (148°..212°) based on local night progress
  // Evening (18:00..24:00) -> east/right ridge (152°..180°); late night (00:00..06:00) -> west/left ridge (180°..208°)
  const hoursFromMidnight = clock.hourFloat >= 12 ? clock.hourFloat - 24 : clock.hourFloat; // [-12, +12)
  const nightProgress = clamp((hoursFromMidnight + 6) / 12, 0, 1); // 0 at 18:00, 0.5 at 00:00, 1 at 06:00
  const distFromMidnight = Math.abs(hoursFromMidnight);
  const moonElevation = Math.round(clamp(44 - distFromMidnight * 4.8, 13, 46));
  const moonAzimuth = Math.round(150 + nightProgress * 60) % 360;

  return {
    timeOfDay,
    solarAltitudeDeg,
    solarCompassAzimuthDeg,
    sunElevationDeg: moonElevation,
    sunAzimuthDeg: moonAzimuth,
    moonPhase,
    moonPhaseLabel: moonAppearance.phaseLabel,
    localHourFloat: clock.hourFloat,
  };
}

/**
 * Translates WMO weather code + precipitation + cloud + wind measurements into forest weather,
 * precipitation intensities, wind strength, and downwind blow direction.
 */
export function mapWmoWeatherToForest(obs: RealWeatherObservation): MappedForestWeather {
  const code = Math.round(obs.weatherCode);
  const cloud = clamp(obs.cloudCoverPct, 0, 100);
  const rainMm = Math.max(0, obs.rainMm);
  const snowCm = Math.max(0, obs.snowfallCm);
  const precipMm = Math.max(0, obs.precipitationMm);
  const tempC = obs.temperatureC;

  let weather: WeatherType = 'sunny';
  let weatherLabel = '晴朗';
  let rainIntensity = 0.8;
  let snowIntensity = 0.8;

  const isFogCode = code === 45 || code === 48;
  const isSnowCode =
    code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86;
  const isDrizzleCode = code === 51 || code === 53 || code === 55 || code === 56 || code === 57;
  const isRainCode =
    code === 61 || code === 63 || code === 65 || code === 66 || code === 67 ||
    code === 80 || code === 81 || code === 82;
  const isStormCode = code === 95 || code === 96 || code === 99;

  if (isSnowCode || snowCm > 0.05 || (tempC <= 0.3 && precipMm > 0.15 && !isRainCode)) {
    weather = 'snow';
    if (snowCm >= 4.0 || code === 86) {
      snowIntensity = 1.5;
      weatherLabel = '暴雪';
    } else if (snowCm >= 1.8 || code === 75) {
      snowIntensity = 1.2;
      weatherLabel = '大雪';
    } else if (snowCm >= 0.5 || code === 73 || code === 85) {
      snowIntensity = 0.8;
      weatherLabel = code === 85 ? '阵雪' : '中雪';
    } else {
      snowIntensity = 0.45;
      weatherLabel = '小雪';
    }
  } else if (isStormCode || isRainCode || isDrizzleCode || rainMm > 0.05 || precipMm > 0.15) {
    weather = 'rain';
    const effectiveMm = Math.max(rainMm, precipMm);
    if (isStormCode || effectiveMm >= 14) {
      rainIntensity = 1.55;
      weatherLabel = isStormCode ? '雷阵雨' : '暴雨';
    } else if (code === 65 || code === 82 || effectiveMm >= 6.0) {
      rainIntensity = 1.25;
      weatherLabel = '大雨';
    } else if (code === 63 || code === 81 || code === 55 || effectiveMm >= 1.8) {
      rainIntensity = 0.85;
      weatherLabel = code === 81 ? '阵雨' : '中雨';
    } else {
      rainIntensity = 0.45;
      weatherLabel = isDrizzleCode ? '细雨' : '小雨';
    }
  } else if (isFogCode) {
    weather = 'fog';
    weatherLabel = code === 48 ? '冻雾' : '薄雾';
  } else if (code === 3 || cloud >= 78) {
    weather = 'cloudy';
    weatherLabel = '阴天';
  } else if (code === 2 || cloud >= 52) {
    weather = 'cloudy';
    weatherLabel = '多云';
  } else if (code === 1 || cloud >= 22) {
    weather = 'sunny';
    weatherLabel = '少云';
  } else {
    weather = 'sunny';
    weatherLabel = '晴朗';
  }

  // Wind speed (km/h) -> forest wind strength [0.0..2.4], rounded to 0.1
  const kmh = Math.max(0, obs.windSpeedKmh);
  let rawWind = 0.1;
  if (kmh <= 2) {
    rawWind = 0.1;
  } else if (kmh <= 15) {
    rawWind = 0.2 + ((kmh - 2) / 13) * 0.6;
  } else if (kmh <= 35) {
    rawWind = 0.8 + ((kmh - 15) / 20) * 0.8;
  } else {
    rawWind = 1.6 + Math.min(0.8, ((kmh - 35) / 25) * 0.8);
  }
  const windStrength = Math.round(clamp(rawWind, 0, 2.4) * 10) / 10;

  // Meteorological wind direction is where wind comes FROM; forest windDirectionDeg is blow direction (TO)
  const blowDeg = (((obs.windDirectionFromDeg + 180) % 360) + 360) % 360;
  const windDirectionDeg = (Math.round(blowDeg / 5) * 5) % 360;

  return {
    weather,
    weatherLabel,
    rainIntensity: clampPrecipitationIntensity(rainIntensity),
    snowIntensity: clampPrecipitationIntensity(snowIntensity),
    windStrength,
    windDirectionDeg,
  };
}

/**
 * Builds the standardized 17 `DESKLIVE_*` environment variables defined in Bridge Contract v1
 * from a real-world location & weather snapshot.
 */
export function buildDesktopEnvVariables(
  snapshot: RealEnvironmentSnapshot,
  options: {
    currentWorldDay?: number;
    terrainPreset?: TerrainPresetId;
  } = {},
): DesktopEnvVariables {
  const currentYearIdx = Math.max(
    0,
    Math.floor((options.currentWorldDay ?? 0) / DAYS_PER_YEAR),
  );
  const { worldDay } = computeEcologicalWorldDay(
    snapshot.observedAt,
    snapshot.latitude,
    snapshot.utcOffsetSeconds,
    currentYearIdx,
  );
  const worldDate = formatWorldDate(worldDay);
  const celestial = computeRealCelestialPosition(
    snapshot.observedAt,
    snapshot.latitude,
    snapshot.longitude,
    snapshot.utcOffsetSeconds,
    snapshot.weather.isDay,
  );
  const mappedWeather = mapWmoWeatherToForest(snapshot.weather);
  const seasonKeyMap: Record<'春' | '夏' | '秋' | '冬', DesktopSeasonKey> = {
    春: 'spring',
    夏: 'summer',
    秋: 'autumn',
    冬: 'winter',
  };
  const recommendedTerrain =
    options.terrainPreset ??
    recommendTerrainPresetForLocation({
      elevationM: snapshot.elevationM,
      latitude: snapshot.latitude,
      longitude: snapshot.longitude,
      weather: snapshot.weather,
    });
  const timezone =
    snapshot.timezone?.trim() || formatUtcOffsetTimezone(snapshot.utcOffsetSeconds);
  const elevationRounded =
    typeof snapshot.elevationM === 'number' && Number.isFinite(snapshot.elevationM)
      ? Math.round(snapshot.elevationM)
      : 0;
  const windDirNorm =
    Math.round(((snapshot.weather.windDirectionFromDeg % 360) + 360) % 360) % 360;

  return {
    DESKLIVE_LOCATION: snapshot.locationName,
    DESKLIVE_REGION: snapshot.regionLabel ?? '',
    DESKLIVE_LAT: clamp(snapshot.latitude, -90, 90).toFixed(4),
    DESKLIVE_LON: clamp(snapshot.longitude, -180, 180).toFixed(4),
    DESKLIVE_ELEVATION_M: String(elevationRounded),
    DESKLIVE_TIMEZONE: timezone,
    DESKLIVE_WEATHER: mappedWeather.weather,
    DESKLIVE_WEATHER_CODE: String(Math.round(snapshot.weather.weatherCode)),
    DESKLIVE_TEMP_C: Number.isFinite(snapshot.weather.temperatureC)
      ? snapshot.weather.temperatureC.toFixed(1)
      : '0.0',
    DESKLIVE_CLOUD_PCT: String(Math.round(clamp(snapshot.weather.cloudCoverPct, 0, 100))),
    DESKLIVE_PRECIP_MM: Math.max(
      0,
      Number.isFinite(snapshot.weather.precipitationMm)
        ? snapshot.weather.precipitationMm
        : 0,
    ).toFixed(2),
    DESKLIVE_WIND_KMH: Math.max(
      0,
      Number.isFinite(snapshot.weather.windSpeedKmh) ? snapshot.weather.windSpeedKmh : 0,
    ).toFixed(1),
    DESKLIVE_WIND_DIR_DEG: String(windDirNorm),
    DESKLIVE_IS_DAY: celestial.timeOfDay === 'day' ? '1' : '0',
    DESKLIVE_SEASON: seasonKeyMap[worldDate.seasonName],
    DESKLIVE_MOON_PHASE: clamp(celestial.moonPhase, 0, 1).toFixed(2),
    DESKLIVE_TERRAIN_PRESET: recommendedTerrain,
  };
}

/**
 * Builds a complete, ready-to-apply 3D forest configuration from a real-world location & weather snapshot.
 */
export function buildLocalEnvironmentConfig(
  snapshot: RealEnvironmentSnapshot,
  currentWorldDay = 0,
  overrideEnvVars?: Record<string, string>,
): ForestEnvironmentConfig {
  const clock = getLocalWallClockParts(snapshot.observedAt, snapshot.utcOffsetSeconds);
  const currentYearIdx = Math.max(0, Math.floor(currentWorldDay / DAYS_PER_YEAR));
  const { worldDay, isSouthernHemisphere } = computeEcologicalWorldDay(
    snapshot.observedAt,
    snapshot.latitude,
    snapshot.utcOffsetSeconds,
    currentYearIdx,
  );
  const worldDate = formatWorldDate(worldDay);
  const celestial = computeRealCelestialPosition(
    snapshot.observedAt,
    snapshot.latitude,
    snapshot.longitude,
    snapshot.utcOffsetSeconds,
    snapshot.weather.isDay,
  );
  const mappedWeather = mapWmoWeatherToForest(snapshot.weather);

  const seasonWordMap: Record<'春' | '夏' | '秋' | '冬', string> = {
    春: '春季',
    夏: '夏季',
    秋: '秋季',
    冬: '冬季',
  };
  const seasonKeyMap: Record<'春' | '夏' | '秋' | '冬', DesktopSeasonKey> = {
    春: 'spring',
    夏: 'summer',
    秋: 'autumn',
    冬: 'winter',
  };

  const recommendedTerrainPreset = recommendTerrainPresetForLocation({
    elevationM: snapshot.elevationM,
    latitude: snapshot.latitude,
    longitude: snapshot.longitude,
    weather: snapshot.weather,
  });
  const timezone =
    snapshot.timezone?.trim() || formatUtcOffsetTimezone(snapshot.utcOffsetSeconds);
  const baseEnvVars = buildDesktopEnvVariables(snapshot, {
    currentWorldDay,
    terrainPreset: recommendedTerrainPreset,
  });
  const envVars: DesktopEnvVariables = { ...baseEnvVars };
  if (overrideEnvVars) {
    for (const key of STANDARD_DESKLIVE_ENV_KEYS) {
      if (typeof overrideEnvVars[key] === 'string') {
        envVars[key] = overrideEnvVars[key];
      }
    }
  }

  return {
    locationName: snapshot.locationName,
    regionLabel: snapshot.regionLabel ?? '',
    source: snapshot.source,
    latitude: snapshot.latitude,
    longitude: snapshot.longitude,
    elevationM:
      typeof snapshot.elevationM === 'number' && Number.isFinite(snapshot.elevationM)
        ? Math.round(snapshot.elevationM)
        : undefined,
    timezone,
    isSouthernHemisphere,
    localDateLabel: `${clock.month}月${clock.day}日`,
    localTimeLabel: `${pad2(clock.hour)}:${pad2(clock.minute)}`,
    temperatureC: Math.round(snapshot.weather.temperatureC),
    windSpeedKmh: Math.round(snapshot.weather.windSpeedKmh),
    windDirectionFromDeg:
      Math.round(((snapshot.weather.windDirectionFromDeg % 360) + 360) % 360) % 360,
    windDirectionLabel: formatWindDirectionLabel(snapshot.weather.windDirectionFromDeg),
    weatherCode: Math.round(snapshot.weather.weatherCode),
    cloudCoverPct: Math.round(clamp(snapshot.weather.cloudCoverPct, 0, 100)),
    precipitationMm: Math.max(0, snapshot.weather.precipitationMm),
    weatherLabel: mappedWeather.weatherLabel,
    seasonLabel: seasonWordMap[worldDate.seasonName],
    seasonKey: seasonKeyMap[worldDate.seasonName],
    recommendedTerrainPreset,
    solarTerm: worldDate.solarTerm,
    moonPhaseLabel: celestial.moonPhaseLabel,
    worldDay,
    timeOfDay: celestial.timeOfDay,
    sunElevationDeg: celestial.sunElevationDeg,
    sunAzimuthDeg: celestial.sunAzimuthDeg,
    moonPhase: celestial.moonPhase,
    weather: mappedWeather.weather,
    rainIntensity: mappedWeather.rainIntensity,
    snowIntensity: mappedWeather.snowIntensity,
    windStrength: mappedWeather.windStrength,
    windDirectionDeg: mappedWeather.windDirectionDeg,
    envVars,
  };
}
