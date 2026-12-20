import type { TimeOfDay, WeatherType } from './physicsLogic';

export interface SoundscapeSceneState {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  windStrength: number; // 0 .. 2.4
  rainIntensity: number; // 0.2 .. 1.8
  snowIntensity: number; // 0.2 .. 1.8
  snowDepth: number; // 0 .. 1
  pondIceCoverage: number; // 0 .. 1
  seasonalWarmth: number; // 0 .. 1 (0 winter .. 1 summer)
  cameraAltitude: number; // meters above terrain
  pondDistance: number; // meters from pond center
  activeGustStrength: number; // 0 .. 1
}

export interface SoundscapeMixProfile {
  /** Soft continuous pink/brown room tone anchoring the valley ambience */
  bedGain: number;
  bedLowpassHz: number;
  /** Low-mid sweeping valley breeze */
  windBaseGain: number;
  windFilterHz: number;
  windQ: number;
  windModRateHz: number;
  /** High-band leafy tree canopy shimmer */
  foliageRustleGain: number;
  foliageFilterHz: number;
  /** Rain white-noise curtain + warm low-mid body + droplet cadence */
  rainSheetGain: number;
  rainBodyGain: number;
  rainHighpassHz: number;
  rainLowpassHz: number;
  rainDropRate: number; // droplets per second
  /** Silky crystalline falling snow / winter frost drift */
  snowDriftGain: number;
  snowFilterHz: number;
  /** Soft velvety brown-noise valley mist cushion */
  fogHumGain: number;
  fogFilterHz: number;
  /** Calm pond shoreline water lapping */
  pondLapGain: number;
  pondFilterHz: number;
  /** Natural acoustic absorption from snow cover & dense fog (0..0.45) */
  acousticDamping: number;
  /** Organic sparse storybook accents (events per second) */
  birdRate: number;
  cricketRate: number;
  thunderRate: number;
  /** Concise Chinese label describing the live weather + scene soundscape */
  profileLabel: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

/**
 * Computes a concise Chinese label reflecting the active weather & scene soundscape.
 */
export function formatSoundscapeLabel(scene: SoundscapeSceneState): string {
  const isNight = scene.timeOfDay === 'night';
  const windNorm = clamp(scene.windStrength / 2.4, 0, 1);

  if (scene.weather === 'rain') {
    if (scene.rainIntensity >= 1.35) {
      return isNight ? '夜雨滂沱' : '倾盆暴雨';
    }
    if (scene.rainIntensity >= 0.9) {
      return isNight ? '夜雨听林' : '山林中雨';
    }
    return isNight ? '夜雨微澜' : '林间细雨';
  }

  if (scene.weather === 'snow') {
    if (scene.snowIntensity >= 1.35 || windNorm > 0.68) {
      return isNight ? '风雪夜谷' : '朔风飞雪';
    }
    return isNight ? '雪夜静谷' : '落雪静谷';
  }

  if (scene.weather === 'fog') {
    return isNight ? '静夜岚雾' : '山谷晨雾';
  }

  if (isNight) {
    if (scene.seasonalWarmth >= 0.34 && scene.snowDepth < 0.28) {
      return windNorm > 0.58 ? '夜风虫鸣' : '夏夜虫鸣';
    }
    return windNorm > 0.52 ? '寒夜松风' : '静夜清风';
  }

  if (scene.weather === 'cloudy') {
    return windNorm > 0.52 ? '阴谷松涛' : '云林微风';
  }

  if (scene.snowDepth > 0.42 || scene.seasonalWarmth < 0.18) {
    return windNorm > 0.52 ? '冬日松风' : '晴冬静野';
  }

  if (windNorm > 0.58) {
    return '林涛清风';
  }
  if (scene.pondDistance < 14 && scene.pondIceCoverage < 0.45) {
    return '碧塘轻风';
  }
  return '晴日林风';
}

/**
 * Pure deterministic mapper translating live 3D valley weather, time of day, season,
 * snow/ice coverage, wind gusts, and camera vantage into continuous white-noise &
 * ambient soundscape synthesis parameters.
 */
export function computeSoundscapeMix(scene: SoundscapeSceneState): SoundscapeMixProfile {
  const isNight = scene.timeOfDay === 'night';
  const windNorm = clamp(scene.windStrength / 2.4, 0, 1);
  const gust = clamp(scene.activeGustStrength, 0, 1);
  const effectiveWind = clamp(windNorm + gust * 0.55, 0, 1.35);
  const rainNorm = clamp((scene.rainIntensity - 0.2) / 1.6, 0, 1);
  const snowNorm = clamp((scene.snowIntensity - 0.2) / 1.6, 0, 1);
  const snowCover = clamp(scene.snowDepth, 0, 1);
  const iceCover = clamp(scene.pondIceCoverage, 0, 1);
  const warmth = clamp(scene.seasonalWarmth, 0, 1);

  // Vantage factors: higher camera altitude broadens open-air wind; close pond proximity reveals lapping water
  const altitudeFactor = clamp((scene.cameraAltitude - 1.5) / 18, 0, 1);
  const pondProximity = 1 - clamp((scene.pondDistance - 5) / 28, 0, 1);

  // Natural acoustic damping: fluffy snow & dense fog soften high-frequency reflections
  const snowAcousticDamp = snowCover * 0.28 + (scene.weather === 'snow' ? 0.1 + snowNorm * 0.08 : 0);
  const fogAcousticDamp = scene.weather === 'fog' ? 0.16 : 0;
  const acousticDamping = clamp(snowAcousticDamp + fogAcousticDamp, 0, 0.45);
  const brightnessFactor = 1 - acousticDamping;

  // 1. Continuous Valley Room-Tone Bed (pink/brown noise base)
  let bedGain = isNight ? 0.068 : 0.082;
  let bedLowpassHz = isNight ? 520 : 880;
  if (scene.weather === 'cloudy') {
    bedGain += 0.015;
    bedLowpassHz = lerp(bedLowpassHz, 640, 0.5);
  } else if (scene.weather === 'fog') {
    bedGain += 0.028;
    bedLowpassHz = 360;
  } else if (scene.weather === 'snow') {
    bedGain += 0.018;
    bedLowpassHz = lerp(460, 320, snowNorm);
  } else if (scene.weather === 'rain') {
    bedGain += 0.025 + rainNorm * 0.02;
    bedLowpassHz = lerp(740, 520, rainNorm);
  }
  bedLowpassHz *= 1 - snowCover * 0.24;

  // 2. Valley Wind & Canopy Foliage Rustle
  const windCurve = Math.pow(clamp(effectiveWind, 0, 1.35), 1.25);
  const windBaseGain = clamp(
    (0.024 + windCurve * 0.17) *
      (1 + altitudeFactor * 0.22) *
      (scene.weather === 'fog' ? 0.72 : 1.0),
    0.015,
    0.26,
  );
  const windFilterHz = clamp(
    lerp(240, 860, clamp(effectiveWind, 0, 1)) *
      (scene.weather === 'snow' ? 0.85 : 1.0) *
      (1 + altitudeFactor * 0.12),
    200,
    1050,
  );
  const windQ = lerp(0.85, 2.3, clamp(effectiveWind, 0, 1)) * (scene.weather === 'snow' ? 1.15 : 1.0);
  const windModRateHz = lerp(0.09, 0.34, clamp(effectiveWind, 0, 1));

  // Foliage shimmer is fuller when deciduous canopies are lush (warm seasons), softer in winter/snow or heavy rain
  const canopyFullness = lerp(0.45, 1.0, warmth) * (1 - snowCover * 0.45);
  const foliageRustleGain = clamp(
    (0.008 + windCurve * 0.092) *
      canopyFullness *
      (1 - altitudeFactor * 0.28) *
      (scene.weather === 'rain' ? 0.48 : 1.0) *
      brightnessFactor,
    0.003,
    0.12,
  );
  const foliageFilterHz = lerp(1800, 3100, clamp(effectiveWind, 0, 1)) * brightnessFactor;

  // 3. Rain Curtain + Warm Rain Body + Droplets
  const isRaining = scene.weather === 'rain';
  const rainSheetGain = isRaining ? lerp(0.075, 0.30, Math.pow(rainNorm, 0.85)) : 0;
  const rainBodyGain = isRaining ? lerp(0.035, 0.22, Math.pow(rainNorm, 1.1)) : 0;
  const rainHighpassHz = isRaining ? lerp(1150, 620, rainNorm) : 900;
  const rainLowpassHz = isRaining ? lerp(5200, 7400, rainNorm) * (isNight ? 0.92 : 1.0) : 5200;
  const rainDropRate = isRaining ? lerp(2.5, 16.0, rainNorm) : 0;

  // 4. Falling Snow / Crystalline Frost Drift
  const isSnowing = scene.weather === 'snow';
  const snowDriftGain = isSnowing
    ? clamp(lerp(0.032, 0.135, snowNorm) * (0.75 + windNorm * 0.55), 0.02, 0.19)
    : snowCover > 0.3 && windNorm > 0.25
      ? clamp((snowCover - 0.3) * windNorm * 0.035, 0, 0.03)
      : 0;
  const snowFilterHz = lerp(1750, 3150, snowNorm * 0.65 + windNorm * 0.35);

  // 5. Fog / Valley Mist Soft Resonance
  const fogHumGain = scene.weather === 'fog' ? (isNight ? 0.095 : 0.082) : 0;
  const fogFilterHz = isNight ? 250 : 310;

  // 6. Calm Meadow Pond Lapping (fades smoothly with distance & freezes quiet in winter ice)
  const liquidPondFactor = clamp(1 - iceCover * 1.15, 0, 1);
  const pondLapGain = clamp(
    (0.012 + pondProximity * 0.068) *
      liquidPondFactor *
      (0.82 + windNorm * 0.35) *
      (isRaining ? 0.55 : 1.0),
    0,
    0.095,
  );
  const pondFilterHz = lerp(620, 1180, clamp(pondProximity * 0.6 + windNorm * 0.4, 0, 1)) * brightnessFactor;

  // 7. Living Organic Accents (birds in warm daytime, crickets on warm clear nights, distant thunder in heavy storms)
  const birdRate =
    !isNight && (scene.weather === 'sunny' || scene.weather === 'cloudy' || scene.weather === 'fog')
      ? clamp(
          (scene.weather === 'sunny' ? 0.24 : scene.weather === 'cloudy' ? 0.13 : 0.08) *
            lerp(0.25, 1.0, warmth) *
            (1 - snowCover * 0.72) *
            (1 - windNorm * 0.35),
          0,
          0.26,
        )
      : 0;

  const cricketRate =
    isNight &&
    scene.weather !== 'rain' &&
    scene.weather !== 'snow' &&
    warmth >= 0.32 &&
    snowCover < 0.28
      ? clamp(
          lerp(0.18, 0.65, (warmth - 0.32) / 0.68) *
            (scene.weather === 'fog' ? 0.6 : 1.0) *
            (1 - windNorm * 0.4),
          0,
          0.65,
        )
      : 0;

  const thunderRate =
    isRaining && scene.rainIntensity >= 1.35
      ? clamp(lerp(0.035, 0.09, (scene.rainIntensity - 1.35) / 0.45), 0.03, 0.095)
      : 0;

  return {
    bedGain,
    bedLowpassHz,
    windBaseGain,
    windFilterHz,
    windQ,
    windModRateHz,
    foliageRustleGain,
    foliageFilterHz,
    rainSheetGain,
    rainBodyGain,
    rainHighpassHz,
    rainLowpassHz,
    rainDropRate,
    snowDriftGain,
    snowFilterHz,
    fogHumGain,
    fogFilterHz,
    pondLapGain,
    pondFilterHz,
    acousticDamping,
    birdRate,
    cricketRate,
    thunderRate,
    profileLabel: formatSoundscapeLabel(scene),
  };
}
