import type { Vec3 } from './terrainMath';

export type InteractionTool = 'scatter' | 'wind' | 'bounce';
export type GravityMode = 'earth' | 'breeze';
export type WeatherType = 'sunny' | 'cloudy' | 'rain' | 'snow' | 'fog';
export type TimeOfDay = 'day' | 'night';
export type CameraPresetId =
  | 'storybook'
  | 'meadow'
  | 'fox'
  | 'deer'
  | 'rabbit'
  | 'sparrow'
  | 'owl'
  | 'hedgehog'
  | 'overlook';
export type PropKind = 'leaf' | 'dandelion';

export interface WindGust {
  id: number;
  origin: Vec3;
  direction: Vec3; // unit horizontal direction
  strength: number;
  radius: number;
  age: number;
  duration: number;
}

export interface SpringState {
  value: number;
  velocity: number;
}

export interface ImpactBurstSpec {
  shouldEmit: boolean;
  count: number;
  spreadSpeed: number;
  intensity: number; // 0..1
}

export const GRAVITY_VALUES: Record<GravityMode, number> = {
  earth: -9.81,
  breeze: -3.2,
};

export const CAMERA_PRESETS: Record<
  CameraPresetId,
  {
    label: string;
    position: [number, number, number];
    target: [number, number, number];
  }
> = {
  storybook: {
    label: '绘本构图',
    position: [0.0, 14.2, 36.0],
    target: [0.0, 8.2, -12.0],
  },
  meadow: {
    label: '草坪近景',
    position: [-5.4, 7.6, 19.8],
    target: [0.7, 5.5, 10.4],
  },
  fox: {
    label: '小狐狸',
    position: [1.5, 6.7, 15.2],
    target: [-1.1, 5.2, 11.4],
  },
  deer: {
    label: '小鹿',
    position: [7.95, 6.8, 11.15],
    target: [10.6, 5.8, 7.2],
  },
  rabbit: {
    label: '兔子',
    position: [-2.65, 6.05, 13.65],
    target: [-4.1, 5.1, 10.7],
  },
  sparrow: {
    label: '麻雀',
    position: [3.4, 5.95, 13.3],
    target: [2.3, 5.2, 11.4],
  },
  owl: {
    label: '猫头鹰',
    position: [4.6, 8.9, 13.6],
    target: [3.2, 8.1, 10.7],
  },
  hedgehog: {
    label: '刺猬',
    position: [-3.9, 6.2, 11.4],
    target: [-5.2, 5.1, 8.6],
  },
  overlook: {
    label: '林谷俯瞰',
    position: [-18.5, 25.5, 29.0],
    target: [1.0, 6.2, -14.0],
  },
};

export function getCameraPresetForTerrain(
  presetId: CameraPresetId,
  terrain: 'valley' | 'highland' | 'plains',
  worldAreaScale = 1.0,
): {
  label: string;
  position: [number, number, number];
  target: [number, number, number];
} {
  const base = CAMERA_PRESETS[presetId];
  let result = base;
  if (terrain === 'highland') {
    if (presetId === 'storybook') {
      result = {
        ...base,
        position: [2.2, 16.4, 37.8],
        target: [-1.0, 9.6, -15.5],
      };
    } else if (presetId === 'meadow') {
      result = {
        ...base,
        position: [7.4, 8.8, 20.6],
        target: [-1.6, 5.4, 9.2],
      };
    } else if (presetId === 'overlook') {
      result = {
        ...base,
        position: [16.8, 22.4, 29.0],
        target: [-2.0, 9.2, -16.0],
      };
    }
  } else if (terrain === 'plains') {
    if (presetId === 'storybook') {
      result = {
        ...base,
        position: [-0.8, 10.6, 31.8],
        target: [0.4, 5.2, -16.0],
      };
    } else if (presetId === 'meadow') {
      result = {
        ...base,
        position: [6.4, 6.4, 18.8],
        target: [-1.8, 4.4, 9.6],
      };
    } else if (presetId === 'overlook') {
      result = {
        ...base,
        position: [-15.8, 20.5, 29.5],
        target: [0.8, 4.5, -14.0],
      };
    }
  }

  // Pull back overlook panoramas smoothly on expanded 2x-4x worlds so the wider landscape is framed cleanly
  const safeArea = Number.isFinite(worldAreaScale) ? Math.max(1.0, Math.min(4.0, worldAreaScale)) : 1.0;
  if (presetId === 'overlook' && safeArea > 1.02) {
    const linearBoost = Math.sqrt(safeArea) - 1.0;
    const pull = 1.0 + linearBoost * 0.72;
    const lift = 1.0 + linearBoost * 0.56;
    const [tx, ty, tz] = result.target;
    const [px, py, pz] = result.position;
    return {
      ...result,
      position: [
        tx + (px - tx) * pull,
        ty + (py - ty) * lift,
        tz + (pz - tz) * pull,
      ],
      target: [tx, ty, tz - linearBoost * 10.0],
    };
  }

  return result;
}

export const TOP_DOWN_PITCH_MIN = 15;
export const TOP_DOWN_PITCH_MAX = 85;
export const TOP_DOWN_PITCH_DEFAULT = 62;
export const TOP_DOWN_YAW_MIN = 0;
export const TOP_DOWN_YAW_MAX = 360;
export const TOP_DOWN_YAW_DEFAULT = 0;
export const TOP_DOWN_ZOOM_MIN = 0.65;
export const TOP_DOWN_ZOOM_MAX = 4.0;
export const TOP_DOWN_ZOOM_DEFAULT = 1.0;
export const VIEWPOINT_OFFSET_MIN = -140;
export const VIEWPOINT_OFFSET_MAX = 140;

export interface ViewpointPreset {
  id: 'center' | 'pond' | 'orchard' | 'ridge';
  label: string;
  x: number;
  z: number;
}

export const VIEWPOINT_PRESETS: ReadonlyArray<ViewpointPreset> = [
  { id: 'center', label: '林谷中心', x: 0, z: 0 },
  { id: 'pond', label: '溪畔池塘', x: 6, z: 16 },
  { id: 'orchard', label: '果林花坡', x: -48, z: -18 },
  { id: 'ridge', label: '远山密林', x: 42, z: -64 },
];

export interface TopDownCameraPose {
  position: [number, number, number];
  target: [number, number, number];
  pitchDeg: number;
  yawDeg: number;
  zoom: number;
  distance: number;
  fov: number;
}

export interface ParallelSliceBounds {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export function clampViewpointOffset(
  x: number,
  z: number,
): { x: number; z: number } {
  const safeX = Number.isFinite(x)
    ? Math.max(VIEWPOINT_OFFSET_MIN, Math.min(VIEWPOINT_OFFSET_MAX, x))
    : 0;
  const safeZ = Number.isFinite(z)
    ? Math.max(VIEWPOINT_OFFSET_MIN, Math.min(VIEWPOINT_OFFSET_MAX, z))
    : 0;
  return { x: safeX, z: safeZ };
}

export function clampTopDownCameraParams(
  pitchDeg: number,
  yawDeg: number,
  zoom: number,
): { pitchDeg: number; yawDeg: number; zoom: number } {
  const safePitch = Number.isFinite(pitchDeg)
    ? Math.max(TOP_DOWN_PITCH_MIN, Math.min(TOP_DOWN_PITCH_MAX, pitchDeg))
    : TOP_DOWN_PITCH_DEFAULT;
  const safeYaw = Number.isFinite(yawDeg)
    ? yawDeg === 360
      ? 360
      : ((yawDeg % 360) + 360) % 360
    : TOP_DOWN_YAW_DEFAULT;
  const safeZoom = Number.isFinite(zoom)
    ? Math.max(TOP_DOWN_ZOOM_MIN, Math.min(TOP_DOWN_ZOOM_MAX, zoom))
    : TOP_DOWN_ZOOM_DEFAULT;
  return {
    pitchDeg: safePitch,
    yawDeg: safeYaw,
    zoom: safeZoom,
  };
}

/**
 * Computes a spherical top-down / bird's-eye camera pose centered over the living
 * storybook woodland, pond, lone tree, and roaming animals, with optional custom viewpoint offset.
 *
 * - `pitchDeg` (15°..85°): elevation angle from ground plane (15° low oblique vista -> 85° near-vertical top-down).
 * - `yawDeg` (0°..360°): horizontal azimuth orbiting around the forest center (0° looks North from +Z toward -Z).
 * - `zoom` (0.65..4.0): viewing distance multiplier (0.65 closer canopy detail, 1.0 balanced desktop view, 4.0 ultra-wide aerial view).
 */
export function computeTopDownCameraPose(
  pitchDeg: number = TOP_DOWN_PITCH_DEFAULT,
  yawDeg: number = TOP_DOWN_YAW_DEFAULT,
  zoom: number = TOP_DOWN_ZOOM_DEFAULT,
  terrain: 'valley' | 'highland' | 'plains' = 'valley',
  worldAreaScale = 1.0,
  spanAspect = 16 / 9,
  viewpointOffset?: { x: number; z: number },
  sampleGroundY?: (x: number, z: number) => number,
): TopDownCameraPose {
  const clamped = clampTopDownCameraParams(pitchDeg, yawDeg, zoom);
  const safeArea = Number.isFinite(worldAreaScale)
    ? Math.max(1.0, Math.min(4.0, worldAreaScale))
    : 1.0;
  const safeAspect = Number.isFinite(spanAspect) && spanAspect > 0.2 ? spanAspect : 16 / 9;

  let baseTarget: [number, number, number] = [1.0, 6.2, -6.0];
  let baseDistance = 28.5;
  if (terrain === 'highland') {
    baseTarget = [-1.5, 9.6, -7.5];
    baseDistance = 29.0;
  } else if (terrain === 'plains') {
    baseTarget = [0.4, 5.8, -6.0];
    baseDistance = 28.0;
  }

  const vpClamped = clampViewpointOffset(viewpointOffset?.x ?? 0, viewpointOffset?.z ?? 0);
  const areaOffsetScale = Math.sqrt(safeArea);
  const targetX = baseTarget[0] + vpClamped.x * areaOffsetScale;
  const targetZ = baseTarget[2] + vpClamped.z * areaOffsetScale;
  let targetY = baseTarget[1];
  if (sampleGroundY && (Math.abs(vpClamped.x) > 0.01 || Math.abs(vpClamped.z) > 0.01)) {
    const gy = sampleGroundY(targetX, targetZ);
    if (Number.isFinite(gy)) {
      targetY = Math.max(2.5, gy + 1.4);
    }
  }
  const target: [number, number, number] = [targetX, targetY, targetZ];

  // Smoothly narrow vertical FOV and pull back slightly on ultra-wide multi-display spans (single frustum mode)
  const spanFactor =
    safeAspect > 2.0 ? Math.min(2.8, Math.max(1.0, safeAspect / (16 / 9))) : 1.0;
  const fov = spanFactor > 1.0 ? Math.max(31, 45 - (spanFactor - 1.0) * 9.5) : 44;
  const spanDistanceBoost = 1.0 + (spanFactor - 1.0) * 0.26;

  const areaDistanceBoost = 1.0 + (areaOffsetScale - 1.0) * 0.44;
  const distance = baseDistance * areaDistanceBoost * spanDistanceBoost * clamped.zoom;

  const pitchRad = (clamped.pitchDeg * Math.PI) / 180;
  const yawRad = (clamped.yawDeg * Math.PI) / 180;
  const horizDist = distance * Math.cos(pitchRad);
  const vertDist = distance * Math.sin(pitchRad);

  const posX = target[0] + Math.sin(yawRad) * horizDist;
  const posY = target[1] + vertDist;
  const posZ = target[2] + Math.cos(yawRad) * horizDist;

  return {
    position: [posX, posY, posZ],
    target,
    pitchDeg: clamped.pitchDeg,
    yawDeg: clamped.yawDeg,
    zoom: clamped.zoom,
    distance,
    fov,
  };
}

/**
 * Computes a parallel multi-viewpoint camera pose for one screen inside a multi-display setup.
 * Every display shares the exact same sightline direction `(target - position)`, pitch, yaw, zoom,
 * and native aspect ratio while translating horizontally across the forest ground plane in lockstep
 * with its display offset—eliminating wide-angle perspective stretching across multiple monitors.
 */
export function computeParallelViewportCameraPose(
  basePose: TopDownCameraPose,
  slice: ParallelSliceBounds,
  fullWidth: number,
  fullHeight: number,
  _sampleGroundY?: (x: number, z: number) => number,
): TopDownCameraPose {
  const safeFullW = Math.max(1, Number.isFinite(fullWidth) ? fullWidth : slice.width);
  const safeFullH = Math.max(1, Number.isFinite(fullHeight) ? fullHeight : slice.height);
  const safeSliceH = Math.max(1, Number.isFinite(slice.height) ? slice.height : safeFullH);

  const dxPx = slice.offsetX + slice.width * 0.5 - safeFullW * 0.5;
  const rawDyPx = slice.offsetY + slice.height * 0.5 - safeFullH * 0.5;
  // Side-by-side monitors of different heights (e.g. MacBook + external display aligned at bottom/top)
  // have a small vertical center offset that is purely bezel alignment, not vertical stacking.
  // Only apply depth shift when monitors are genuinely stacked vertically.
  const dyPx = Math.abs(rawDyPx) <= Math.min(safeSliceH, safeFullH) * 0.45 ? 0 : rawDyPx;

  const halfFovRad = (basePose.fov * Math.PI) / 360;
  // Always use the shared fullHeight so heterogenous multi-monitor setups share one world-per-pixel scale.
  const worldPerPx = (2 * basePose.distance * Math.tan(halfFovRad)) / safeFullH;

  const yawRad = (basePose.yawDeg * Math.PI) / 180;
  const pitchRad = (basePose.pitchDeg * Math.PI) / 180;
  const pitchSin = Math.max(0.28, Math.sin(pitchRad));

  // Horizontal screen-space basis on the XZ ground plane
  const rightX = Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);
  const groundDownX = Math.sin(yawRad);
  const groundDownZ = Math.cos(yawRad);

  // At oblique pitches (15°..55°), upper-screen terrain sits 1.8x..2.8x farther from the camera
  // than the target plane D. Spreading parallel viewpoints proportionally prevents adjacent
  // perspective frustums from overlapping and showing the same forest patch on both displays.
  const obliqueFactor = Math.max(0, Math.min(1, (78 - basePose.pitchDeg) / 63));
  const overlapSpread = 1.45 + obliqueFactor * 1.15;

  const shiftRight = dxPx * worldPerPx * overlapSpread;
  const shiftDown = (dyPx * worldPerPx) / Math.max(0.55, pitchSin);

  const offsetX = rightX * shiftRight + groundDownX * shiftDown;
  const offsetZ = rightZ * shiftRight + groundDownZ * shiftDown;

  // Keep camera altitude and target plane strictly identical across every parallel display
  // so horizon lines, sky/ground split, and viewing angles match 100% across monitors.
  const nextTargetX = basePose.target[0] + offsetX;
  const nextTargetZ = basePose.target[2] + offsetZ;

  return {
    position: [
      basePose.position[0] + offsetX,
      basePose.position[1],
      basePose.position[2] + offsetZ,
    ],
    target: [nextTargetX, basePose.target[1], nextTargetZ],
    pitchDeg: basePose.pitchDeg,
    yawDeg: basePose.yawDeg,
    zoom: basePose.zoom,
    distance: basePose.distance,
    fov: basePose.fov,
  };
}

/**
 * Advances a 1D second-order damped spring toward a target.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): SpringState {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const accel = (target - state.value) * stiffness - state.velocity * damping;
  const nextVel = state.velocity + accel * safeDt;
  const nextVal = state.value + nextVel * safeDt;
  return { value: nextVal, velocity: nextVel };
}

/**
 * Converts a compass/screen wind direction angle in degrees into a unit horizontal vector.
 * 0° = up-valley (-Z / 北), 90° = right (+X / 东), 180° = toward foreground (+Z / 南), 270° = left (-X / 西).
 */
export function windDirectionVector(angleDeg: number): { x: number; z: number } {
  const rad = (((angleDeg % 360) + 360) % 360) * (Math.PI / 180);
  return {
    x: Math.sin(rad),
    z: -Math.cos(rad),
  };
}

/**
 * Formats a compass angle in degrees into a concise Chinese 8-point wind direction label.
 */
export function formatWindDirectionLabel(angleDeg: number): string {
  const normalized = ((angleDeg % 360) + 360) % 360;
  const labels = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  const index = Math.round(normalized / 45) % 8;
  return labels[index];
}

/**
 * Computes physical Euler lean target (rotationX, rotationZ in radians) for a rooted tree
 * responding to wind strength, compass wind direction, and accumulated wind-wave phase.
 * Leaning downwind along (+X, +Z) corresponds to (rotZ = -leanX, rotX = +leanZ) in right-handed Y-up space.
 */
export function computeTreeWindSwayTarget(
  windStrength: number,
  windDirectionDeg: number,
  windPhase: number,
): { targetX: number; targetZ: number } {
  const strength = Math.max(0, windStrength);
  if (strength <= 0.0001) {
    return { targetX: 0, targetZ: 0 };
  }
  const dir = windDirectionVector(windDirectionDeg);
  const gustOsc =
    Math.sin(windPhase * 1.35) * 0.038 + Math.sin(windPhase * 2.55 + 0.9) * 0.018;
  const leanMag = Math.max(-0.34, Math.min(0.34, strength * (0.076 + gustOsc)));
  const crossMag = strength * 0.022 * Math.sin(windPhase * 1.9 + 1.4);

  const perpX = -dir.z;
  const perpZ = dir.x;
  const leanX = dir.x * leanMag + perpX * crossMag;
  const leanZ = dir.z * leanMag + perpZ * crossMag;

  return {
    targetX: leanZ,
    targetZ: -leanX,
  };
}

/**
 * Computes combined aerodynamic wind force vector acting on a physics body or particle
 * from ambient breeze (along windDirectionDeg) plus any active user-triggered wind gusts.
 */
export function computeWindForce(
  pos: Vec3,
  ambientWindStrength: number,
  elapsedTime: number,
  gusts: readonly WindGust[],
  windDirectionDeg = 75,
): Vec3 {
  const dir = windDirectionVector(windDirectionDeg);
  const wavePhase = pos.x * dir.x * 0.14 + pos.z * dir.z * 0.14;
  const sway = Math.sin(elapsedTime * 0.85 + wavePhase) * 0.42 + 0.78;
  let fx = ambientWindStrength * 1.75 * dir.x * sway;
  let fy = ambientWindStrength * 0.18 * Math.sin(elapsedTime * 1.4 + pos.x * 0.25);
  let fz = ambientWindStrength * 1.75 * dir.z * sway;

  for (const gust of gusts) {
    if (gust.age < 0 || gust.age >= gust.duration) continue;
    const dx = pos.x - gust.origin.x;
    const dy = pos.y - gust.origin.y;
    const dz = pos.z - gust.origin.z;
    const dist = Math.hypot(dx, dy * 0.65, dz);
    if (dist >= gust.radius) continue;

    // Smooth temporal envelope (quick ramp-in, silky tail fade)
    const t = gust.age / gust.duration;
    const timeEnv = Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (1 - t) * (1 - t);
    // Radial falloff
    const radialEnv = 1 - dist / gust.radius;
    const weight = gust.strength * timeEnv * radialEnv * radialEnv;

    // Directional push + subtle swirling lift
    const swirlX = -dz / (dist + 1.2);
    const swirlZ = dx / (dist + 1.2);
    fx += (gust.direction.x * 1.15 + swirlX * 0.45) * weight;
    fy += (0.55 + radialEnv * 0.45) * weight * 0.75;
    fz += (gust.direction.z * 1.15 + swirlZ * 0.45) * weight;
  }

  return { x: fx, y: fy, z: fz };
}

/**
 * Computes radial upward bounce impulse for the "波纹弹跳" interaction wave.
 */
export function computeBounceImpulse(
  bodyPos: Vec3,
  waveOrigin: Vec3,
  maxRadius = 11.0,
  baseImpulse = 7.6,
): Vec3 | null {
  const dx = bodyPos.x - waveOrigin.x;
  const dz = bodyPos.z - waveOrigin.z;
  const dist = Math.hypot(dx, dz);
  if (dist > maxRadius) return null;

  const falloff = 1 - dist / maxRadius;
  const smooth = falloff * falloff;
  const horiz = dist > 0.05 ? 1 / dist : 0;

  return {
    x: dx * horiz * baseImpulse * 0.45 * smooth,
    y: baseImpulse * (0.55 + 0.65 * smooth),
    z: dz * horiz * baseImpulse * 0.45 * smooth,
  };
}

/**
 * Classifies a rigid-body collision impact speed into a particle burst specification.
 */
export function classifyCollisionImpact(impactSpeed: number): ImpactBurstSpec {
  if (impactSpeed < 1.35) {
    return { shouldEmit: false, count: 0, spreadSpeed: 0, intensity: 0 };
  }
  const intensity = Math.min(1, (impactSpeed - 1.35) / 7.5);
  return {
    shouldEmit: true,
    count: Math.round(5 + intensity * 14),
    spreadSpeed: 1.6 + intensity * 3.8,
    intensity,
  };
}

/**
 * Clamps a character's X/Z coordinates smoothly inside the foreground sunlit meadow clearing.
 */
export function clampToClearing(
  x: number,
  z: number,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): { x: number; z: number } {
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, x)),
    z: Math.max(bounds.minZ, Math.min(bounds.maxZ, z)),
  };
}

export interface SunLightingState {
  position: Vec3;
  rimPosition: Vec3;
  direction: Vec3; // unit vector toward the sun
  sunColorHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  skyTopHex: number;
  skyHorizonHex: number;
  fogHex: number;
  phaseLabel: string;
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function lerpHexColor(hexA: number, hexB: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const rA = (hexA >> 16) & 0xff;
  const gA = (hexA >> 8) & 0xff;
  const bA = hexA & 0xff;
  const rB = (hexB >> 16) & 0xff;
  const gB = (hexB >> 8) & 0xff;
  const bB = hexB & 0xff;
  return (
    (lerpChannel(rA, rB, clamped) << 16) |
    (lerpChannel(gA, gB, clamped) << 8) |
    lerpChannel(bA, bB, clamped)
  );
}

/**
 * Computes storybook directional sunlight coordinates, shadow orientation, and harmonious
 * paper-sky / fog color temperature from solar elevation (10°–82°) and azimuth (0°–360°).
 */
export function computeSunLighting(
  elevationDeg: number,
  azimuthDeg: number,
  distance = 46,
): SunLightingState {
  const elev = Math.max(8, Math.min(85, elevationDeg));
  const azim = ((azimuthDeg % 360) + 360) % 360;
  const elevRad = (elev * Math.PI) / 180;
  const azimRad = (azim * Math.PI) / 180;

  const cosE = Math.cos(elevRad);
  const sinE = Math.sin(elevRad);
  const dirX = cosE * Math.sin(azimRad);
  const dirY = sinE;
  const dirZ = cosE * Math.cos(azimRad);

  const position: Vec3 = {
    x: dirX * distance,
    y: dirY * distance,
    z: dirZ * distance,
  };
  const rimPosition: Vec3 = {
    x: -position.x * 0.65,
    y: Math.max(10, position.y * 0.52),
    z: -position.z * 0.65,
  };

  // Smooth golden-hour warmth at low sun (<= 45°) vs crisp airy midday above 48°
  const lowT = Math.max(0, Math.min(1, (46 - elev) / 36));
  const highT = Math.max(0, Math.min(1, (elev - 48) / 34));

  const sunColorHex =
    lowT > 0
      ? lerpHexColor(0xfff6dc, 0xffcc88, lowT)
      : lerpHexColor(0xfff6dc, 0xfffdf4, highT);

  const sunIntensity = 1.55 - lowT * 0.22 + highT * 0.16;

  const hemiSkyHex =
    lowT > 0
      ? lerpHexColor(0xfffef2, 0xffe8c2, lowT * 0.85)
      : lerpHexColor(0xfffef2, 0xf8fff6, highT * 0.6);
  const hemiGroundHex = lerpHexColor(0x355c3c, 0x2c4738, lowT * 0.85);
  const hemiIntensity = 1.05 - lowT * 0.18 + highT * 0.08;

  const skyTopHex =
    lowT > 0
      ? lerpHexColor(0xfcfbf1, 0xfaebd0, lowT * 0.85)
      : lerpHexColor(0xfcfbf1, 0xfdfef7, highT * 0.6);
  const skyHorizonHex =
    lowT > 0
      ? lerpHexColor(0xf3f4e2, 0xf4dfba, lowT * 0.9)
      : lerpHexColor(0xf3f4e2, 0xf5f7ec, highT * 0.6);
  const fogHex = lerpHexColor(skyHorizonHex, skyTopHex, 0.22);

  let phaseLabel = '午后';
  if (elev <= 24) phaseLabel = '斜阳';
  else if (elev <= 40) phaseLabel = '暖阳';
  else if (elev >= 66) phaseLabel = '正午';

  return {
    position,
    rimPosition,
    direction: { x: dirX, y: dirY, z: dirZ },
    sunColorHex,
    sunIntensity,
    hemiSkyHex,
    hemiGroundHex,
    hemiIntensity,
    skyTopHex,
    skyHorizonHex,
    fogHex,
    phaseLabel,
  };
}

export interface WeatherAtmosphere extends SunLightingState {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  fogNear: number;
  fogFar: number;
  sunGlowStrength: number;
  starVisibility: number;
  fireflyIntensity: number;
  lanternIntensity: number;
  rimColorHex: number;
  rimIntensity: number;
}

export interface MoonPhaseAppearance {
  phase: number; // normalized [0, 1): 0 = 新月, 0.25 = 上弦月, 0.5 = 满月, 0.75 = 下弦月
  illumination: number; // [0, 1] fraction of lunar disc illuminated
  phaseLabel: string;
  lightScale: number; // scales moonlight intensity & sky moon halo
  starBoost: number; // brighter stars on darker crescent/new moon nights
  fireflyBoost: number; // livelier fireflies under darker moon phases
  lanternBoost: number; // warmer lantern presence when moonlight dims
}

export const MOON_PHASE_PRESETS: ReadonlyArray<{ phase: number; label: string }> = [
  { phase: 0.18, label: '蛾眉月' },
  { phase: 0.25, label: '上弦月' },
  { phase: 0.38, label: '盈凸月' },
  { phase: 0.50, label: '满月' },
  { phase: 0.64, label: '亏凸月' },
  { phase: 0.75, label: '下弦月' },
  { phase: 0.84, label: '残月' },
  { phase: 0.00, label: '新月' },
];

/**
 * Computes astronomical illumination, Chinese lunar phase name, and harmonious
 * storybook lighting scales for a continuous lunar phase cycle in [0, 1).
 */
export function computeMoonPhaseAppearance(moonPhase: number): MoonPhaseAppearance {
  const phase = ((moonPhase % 1) + 1) % 1;
  const illumination = 0.5 * (1 - Math.cos(phase * Math.PI * 2));

  let phaseLabel = '满月';
  if (phase < 0.05 || phase >= 0.95) {
    phaseLabel = '新月';
  } else if (phase < 0.21) {
    phaseLabel = '蛾眉月';
  } else if (phase < 0.29) {
    phaseLabel = '上弦月';
  } else if (phase < 0.46) {
    phaseLabel = '盈凸月';
  } else if (phase < 0.54) {
    phaseLabel = '满月';
  } else if (phase < 0.71) {
    phaseLabel = '亏凸月';
  } else if (phase < 0.79) {
    phaseLabel = '下弦月';
  } else {
    phaseLabel = '残月';
  }

  return {
    phase,
    illumination,
    phaseLabel,
    lightScale: 0.42 + illumination * 0.58,
    starBoost: 1.0 + (1 - illumination) * 0.28,
    fireflyBoost: 1.0 + (1 - illumination) * 0.2,
    lanternBoost: 1.0 + (1 - illumination) * 0.26,
  };
}

/**
 * Formats a concise Chinese lunar altitude label when in night mode.
 */
export function formatLunarPhaseLabel(elevationDeg: number): string {
  if (elevationDeg <= 24) return '低月';
  if (elevationDeg >= 62) return '皓月';
  return '月色';
}

/**
 * Composes real weather conditions (晴阳/晴夜 / 阴天 / 细雨 / 飘雪 / 晨雾/夜雾)
 * with both daytime sunlight and storybook moonlit night atmospheres.
 */
export function computeWeatherAtmosphere(
  weather: WeatherType,
  elevationDeg: number,
  azimuthDeg: number,
  timeOfDay: TimeOfDay = 'day',
  moonPhase = 0.5,
): WeatherAtmosphere {
  const base = computeSunLighting(elevationDeg, azimuthDeg);

  if (timeOfDay === 'night') {
    const elev = Math.max(8, Math.min(85, elevationDeg));
    const lowMoonT = Math.max(0, Math.min(1, (38 - elev) / 28));
    const lunar = computeMoonPhaseAppearance(moonPhase);
    const hemiScale = 0.76 + lunar.illumination * 0.24;
    const nightBase: WeatherAtmosphere = {
      ...base,
      weather,
      timeOfDay: 'night',
      phaseLabel: formatLunarPhaseLabel(elev),
      sunColorHex: lerpHexColor(0xd2e4fa, 0xffe4b8, lowMoonT * 0.45),
      sunIntensity: (0.68 - lowMoonT * 0.08) * lunar.lightScale,
      hemiSkyHex: 0x3b587c,
      hemiGroundHex: 0x111f1e,
      hemiIntensity: 0.58 * hemiScale,
      skyTopHex: 0x121e32,
      skyHorizonHex: 0x253a52,
      fogHex: 0x23374d,
      fogNear: 48,
      fogFar: 138,
      sunGlowStrength: 1.0,
      starVisibility: Math.min(1.15, 1.0 * lunar.starBoost),
      fireflyIntensity: Math.min(1.2, 1.0 * lunar.fireflyBoost),
      lanternIntensity: 1.0 * lunar.lanternBoost,
      rimColorHex: 0x7da7cf,
      rimIntensity: 0.42 * (0.65 + lunar.illumination * 0.35),
    };

    if (weather === 'sunny') {
      return nightBase;
    }

    if (weather === 'cloudy') {
      return {
        ...nightBase,
        sunColorHex: 0x9bb0c2,
        sunIntensity: 0.34 * lunar.lightScale,
        hemiSkyHex: 0x33475c,
        hemiGroundHex: 0x101c1c,
        hemiIntensity: 0.54 * hemiScale,
        skyTopHex: 0x1a2534,
        skyHorizonHex: 0x2b3a4a,
        fogHex: 0x283746,
        fogNear: 36,
        fogFar: 112,
        sunGlowStrength: 0.24,
        starVisibility: 0.16 * lunar.starBoost,
        fireflyIntensity: 0.6 * lunar.fireflyBoost,
        lanternIntensity: 1.1 * lunar.lanternBoost,
        rimIntensity: 0.26 * (0.65 + lunar.illumination * 0.35),
      };
    }

    if (weather === 'rain') {
      return {
        ...nightBase,
        sunColorHex: 0x89a3b6,
        sunIntensity: 0.28 * lunar.lightScale,
        hemiSkyHex: 0x2c4252,
        hemiGroundHex: 0x0d1819,
        hemiIntensity: 0.52 * hemiScale,
        skyTopHex: 0x14202c,
        skyHorizonHex: 0x223340,
        fogHex: 0x20313d,
        fogNear: 24,
        fogFar: 88,
        sunGlowStrength: 0.08,
        starVisibility: 0.0,
        fireflyIntensity: 0.03,
        lanternIntensity: 1.25 * lunar.lanternBoost,
        rimIntensity: 0.24 * (0.65 + lunar.illumination * 0.35),
      };
    }

    if (weather === 'snow') {
      return {
        ...nightBase,
        sunColorHex: 0xdbe9f8,
        sunIntensity: 0.52 * lunar.lightScale,
        hemiSkyHex: 0x526f8f,
        hemiGroundHex: 0x23353e,
        hemiIntensity: 0.72 * hemiScale,
        skyTopHex: 0x1b2b40,
        skyHorizonHex: 0x344a63,
        fogHex: 0x31465e,
        fogNear: 28,
        fogFar: 102,
        sunGlowStrength: 0.45,
        starVisibility: 0.38 * lunar.starBoost,
        fireflyIntensity: 0.35 * lunar.fireflyBoost,
        lanternIntensity: 1.15 * lunar.lanternBoost,
        rimColorHex: 0xa4c4e4,
        rimIntensity: 0.38 * (0.65 + lunar.illumination * 0.35),
      };
    }

    // Night fog (夜雾)
    return {
      ...nightBase,
      weather: 'fog',
      sunColorHex: 0xc2d8e4,
      sunIntensity: 0.36 * lunar.lightScale,
      hemiSkyHex: 0x456070,
      hemiGroundHex: 0x192a2b,
      hemiIntensity: 0.64 * hemiScale,
      skyTopHex: 0x1f313e,
      skyHorizonHex: 0x324b58,
      fogHex: 0x314955,
      fogNear: 12,
      fogFar: 58,
      sunGlowStrength: 0.52,
      starVisibility: 0.25 * lunar.starBoost,
      fireflyIntensity: 0.85 * lunar.fireflyBoost,
      lanternIntensity: 1.28 * lunar.lanternBoost,
      rimIntensity: 0.3 * (0.65 + lunar.illumination * 0.35),
    };
  }

  // Daytime atmospheres
  if (weather === 'sunny') {
    return {
      ...base,
      weather,
      timeOfDay: 'day',
      fogNear: 56,
      fogFar: 152,
      sunGlowStrength: 1.0,
      starVisibility: 0,
      fireflyIntensity: 0,
      lanternIntensity: 0,
      rimColorHex: 0xeef5d2,
      rimIntensity: 0.42,
    };
  }

  if (weather === 'cloudy') {
    return {
      ...base,
      weather,
      timeOfDay: 'day',
      sunColorHex: lerpHexColor(base.sunColorHex, 0xd8e0dc, 0.7),
      sunIntensity: base.sunIntensity * 0.48,
      hemiSkyHex: lerpHexColor(base.hemiSkyHex, 0xd4ddd8, 0.75),
      hemiGroundHex: lerpHexColor(base.hemiGroundHex, 0x2f4638, 0.55),
      hemiIntensity: base.hemiIntensity * 1.05,
      skyTopHex: lerpHexColor(base.skyTopHex, 0xd4dcd8, 0.85),
      skyHorizonHex: lerpHexColor(base.skyHorizonHex, 0xc7d2cb, 0.85),
      fogHex: lerpHexColor(base.fogHex, 0xcbd5ce, 0.86),
      fogNear: 40,
      fogFar: 124,
      sunGlowStrength: 0.12,
      starVisibility: 0,
      fireflyIntensity: 0,
      lanternIntensity: 0,
      rimColorHex: 0xdce4e0,
      rimIntensity: 0.34,
    };
  }

  if (weather === 'rain') {
    return {
      ...base,
      weather,
      timeOfDay: 'day',
      sunColorHex: lerpHexColor(base.sunColorHex, 0xbcccd0, 0.82),
      sunIntensity: base.sunIntensity * 0.34,
      hemiSkyHex: lerpHexColor(base.hemiSkyHex, 0xbacbd0, 0.82),
      hemiGroundHex: lerpHexColor(base.hemiGroundHex, 0x223831, 0.7),
      hemiIntensity: base.hemiIntensity * 0.96,
      skyTopHex: lerpHexColor(base.skyTopHex, 0xbecfd2, 0.9),
      skyHorizonHex: lerpHexColor(base.skyHorizonHex, 0xb1c3c5, 0.9),
      fogHex: lerpHexColor(base.fogHex, 0xb6c7c8, 0.9),
      fogNear: 26,
      fogFar: 96,
      sunGlowStrength: 0.04,
      starVisibility: 0,
      fireflyIntensity: 0,
      lanternIntensity: 0,
      rimColorHex: 0xc4d4d8,
      rimIntensity: 0.28,
    };
  }

  if (weather === 'snow') {
    return {
      ...base,
      weather,
      timeOfDay: 'day',
      sunColorHex: lerpHexColor(base.sunColorHex, 0xf2f7fb, 0.72),
      sunIntensity: base.sunIntensity * 0.68,
      hemiSkyHex: lerpHexColor(base.hemiSkyHex, 0xeef5fa, 0.8),
      hemiGroundHex: lerpHexColor(base.hemiGroundHex, 0x5c726d, 0.55),
      hemiIntensity: base.hemiIntensity * 1.18,
      skyTopHex: lerpHexColor(base.skyTopHex, 0xe4ecef, 0.88),
      skyHorizonHex: lerpHexColor(base.skyHorizonHex, 0xd8e3e8, 0.88),
      fogHex: lerpHexColor(base.fogHex, 0xdce6ea, 0.88),
      fogNear: 30,
      fogFar: 108,
      sunGlowStrength: 0.28,
      starVisibility: 0,
      fireflyIntensity: 0,
      lanternIntensity: 0,
      rimColorHex: 0xecf4fa,
      rimIntensity: 0.4,
    };
  }

  // 'fog' (晨雾)
  return {
    ...base,
    weather: 'fog',
    timeOfDay: 'day',
    sunColorHex: lerpHexColor(base.sunColorHex, 0xf3f2e3, 0.55),
    sunIntensity: base.sunIntensity * 0.52,
    hemiSkyHex: lerpHexColor(base.hemiSkyHex, 0xecefe6, 0.75),
    hemiGroundHex: lerpHexColor(base.hemiGroundHex, 0x566b57, 0.5),
    hemiIntensity: base.hemiIntensity * 1.12,
    skyTopHex: lerpHexColor(base.skyTopHex, 0xeaece2, 0.82),
    skyHorizonHex: lerpHexColor(base.skyHorizonHex, 0xe2e7db, 0.88),
    fogHex: lerpHexColor(base.fogHex, 0xe4e9dd, 0.92),
    fogNear: 12,
    fogFar: 58,
    sunGlowStrength: 0.36,
    starVisibility: 0,
    fireflyIntensity: 0,
    lanternIntensity: 0,
    rimColorHex: 0xeaf0e4,
    rimIntensity: 0.34,
  };
}

export interface SunShadowRig {
  target: Vec3;
  position: Vec3;
  halfExtent: number;
  near: number;
  far: number;
}

/**
 * Computes the directional light's orthographic shadow camera placement so every
 * tree across the sunlit meadow, flanks, and far ridge stays inside the shadow
 * frustum at any sun elevation (10°–84°) and azimuth (0°–360°).
 */
export function computeSunShadowRig(
  sunDirection: Vec3,
  focusCenter?: { x: number; y: number; z: number },
  halfExtentOverride?: number,
): SunShadowRig {
  const target: Vec3 = focusCenter
    ? { x: focusCenter.x, y: focusCenter.y, z: focusCenter.z }
    : { x: 0, y: 9.0, z: -20.0 };
  const sunDistance = 112;
  const halfExtent =
    typeof halfExtentOverride === 'number' && Number.isFinite(halfExtentOverride)
      ? Math.max(48, Math.min(115, halfExtentOverride))
      : 68;
  return {
    target,
    position: {
      x: target.x + sunDirection.x * sunDistance,
      y: target.y + sunDirection.y * sunDistance,
      z: target.z + sunDirection.z * sunDistance,
    },
    halfExtent,
    near: 10,
    far: 245,
  };
}

export interface FallingApplePhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  radius: number;
  grounded: boolean;
}

export interface FallingAppleStepResult {
  bounced: boolean;
  impactSpeed: number;
  settled: boolean;
}

/**
 * Pure ballistic + bounce + meadow-slope rolling physics step for a ripe apple detaching from a branch.
 * Falls under gravity, bounces softly on the meadow turf, rolls downhill along the terrain normal,
 * and settles naturally onto its side in the grass.
 */
export function stepFallingApplePhysics(
  body: FallingApplePhysicsState,
  dt: number,
  gravityY: number,
  windX: number,
  windZ: number,
  groundY: number,
  groundNormal: Vec3,
): FallingAppleStepResult {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  if (safeDt <= 0) {
    return { bounced: false, impactSpeed: 0, settled: body.grounded && Math.hypot(body.vx, body.vz) < 0.04 };
  }

  let bounced = false;
  let impactSpeed = 0;

  // Apply gravity & gentle aerodynamic drag/wind while airborne
  if (!body.grounded) {
    body.vy += gravityY * safeDt;
    body.vx += windX * 0.42 * safeDt;
    body.vz += windZ * 0.42 * safeDt;
    const airDrag = Math.max(0, 1 - 0.16 * safeDt);
    body.vx *= airDrag;
    body.vz *= airDrag;
  } else {
    // Downhill gravitational slope component along meadow normal + lush grass rolling friction
    const gMag = Math.abs(gravityY);
    const slopeAccelX = groundNormal.x * gMag * 0.46;
    const slopeAccelZ = groundNormal.z * gMag * 0.46;
    body.vx += slopeAccelX * safeDt;
    body.vz += slopeAccelZ * safeDt;
    const grassFriction = Math.exp(-3.4 * safeDt);
    body.vx *= grassFriction;
    body.vz *= grassFriction;
    if (Math.hypot(body.vx, body.vz) < 0.035) {
      body.vx = 0;
      body.vz = 0;
    }
  }

  body.x += body.vx * safeDt;
  body.y += body.vy * safeDt;
  body.z += body.vz * safeDt;

  const restY = groundY + body.radius * 0.84;
  if (body.y <= restY) {
    body.y = restY;
    if (body.vy < -0.55) {
      impactSpeed = -body.vy;
      bounced = true;
      // Soft meadow-turf restitution + slight downhill kick
      body.vy = impactSpeed * 0.34;
      body.vx = body.vx * 0.68 + groundNormal.x * impactSpeed * 0.24;
      body.vz = body.vz * 0.68 + groundNormal.z * impactSpeed * 0.24;
      body.grounded = false;
    } else {
      body.vy = 0;
      body.grounded = true;
    }
  } else if (body.y > restY + 0.06) {
    body.grounded = false;
  }

  // Realistic rolling rotation proportional to horizontal velocity (or gentle tumble in mid-air)
  if (body.grounded) {
    const invR = 1 / Math.max(0.05, body.radius);
    body.rotX += body.vz * invR * safeDt;
    body.rotZ -= body.vx * invR * safeDt;
  } else {
    body.rotX += (body.vz * 2.2 + 1.4) * safeDt;
    body.rotZ -= (body.vx * 2.2 + 0.9) * safeDt;
  }

  const speedHoriz = Math.hypot(body.vx, body.vz);
  const settled = body.grounded && speedHoriz < 0.04;
  return { bounced, impactSpeed, settled };
}

export interface FallenAppleRotState {
  /** Normalized decomposition progress [0..1] after landing on the ground. */
  rotProgress: number;
  /** Blended surface pigment transitioning from fresh ripe crimson -> bruised russet -> dark brown rot -> soil humus. */
  colorHex: number;
  /** Non-uniform scale factors modeling soft vertical collapse followed by rapid shriveling into the turf. */
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  /** True once the apple has fully decomposed and vanished. */
  disappeared: boolean;
}

function rotSmoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the visual rot & short-lifespan disappearance of a fallen apple resting on the ground:
 * - First ~22%: freshly fallen crimson with subtle impact bruising
 * - 22%..58%: visibly turns soft rotting brown and gently sags/flattens
 * - 58%..100%: darkens to earthy compost umber, shrivels rapidly, and disappears cleanly into the soil
 */
export function computeFallenAppleRotState(
  groundedAge: number,
  rotDuration: number,
  freshColorHex: number,
): FallenAppleRotState {
  const safeDuration = Math.max(0.1, rotDuration);
  if (groundedAge >= safeDuration) {
    return {
      rotProgress: 1,
      colorHex: 0x3b2a1d,
      scaleX: 0,
      scaleY: 0,
      scaleZ: 0,
      disappeared: true,
    };
  }
  const rotProgress = Math.max(0, groundedAge / safeDuration);

  const bruisedRusset = 0xa63c24;
  const rottingBrown = 0x6b4228;
  const compostUmber = 0x3d2c1e;

  let colorHex: number;
  if (rotProgress < 0.22) {
    colorHex = lerpHexColor(freshColorHex, bruisedRusset, rotProgress / 0.22);
  } else if (rotProgress < 0.58) {
    colorHex = lerpHexColor(bruisedRusset, rottingBrown, (rotProgress - 0.22) / 0.36);
  } else {
    colorHex = lerpHexColor(rottingBrown, compostUmber, (rotProgress - 0.58) / 0.42);
  }

  const squash = rotSmoothstep(0.16, 0.58, rotProgress);
  const shrivel = rotSmoothstep(0.56, 1.0, rotProgress);
  const fade = Math.max(0, 1 - shrivel);

  const scaleXZ = (1.0 + 0.07 * squash) * fade;
  const scaleY = (1.0 - 0.34 * squash) * fade * (1 - 0.25 * shrivel);

  return {
    rotProgress,
    colorHex,
    scaleX: scaleXZ,
    scaleY,
    scaleZ: scaleXZ,
    disappeared: fade <= 0.005,
  };
}

export const PRECIPITATION_INTENSITY_MIN = 0.2;
export const PRECIPITATION_INTENSITY_MAX = 2.0;
export const DEFAULT_PRECIPITATION_INTENSITY = 1.0;
export const PRECIPITATION_INTENSITY_PRESETS = [0.4, 1.0, 1.5, 2.0] as const;

export function clampPrecipitationIntensity(intensity: number): number {
  if (!Number.isFinite(intensity)) return DEFAULT_PRECIPITATION_INTENSITY;
  return Math.max(PRECIPITATION_INTENSITY_MIN, Math.min(PRECIPITATION_INTENSITY_MAX, intensity));
}

export function formatRainIntensityLabel(intensity: number): string {
  const clamped = clampPrecipitationIntensity(intensity);
  if (clamped <= 0.55) return '小雨';
  if (clamped <= 1.05) return '中雨';
  if (clamped <= 1.55) return '大雨';
  return '暴雨';
}

export function formatSnowIntensityLabel(intensity: number): string {
  const clamped = clampPrecipitationIntensity(intensity);
  if (clamped <= 0.55) return '小雪';
  if (clamped <= 1.05) return '中雪';
  if (clamped <= 1.55) return '大雪';
  return '暴雪';
}

export interface SnowStepParams {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  sunElevationDeg: number;
  /** Seasonal warmth [0..1] (winter ~0.05..0.2, spring/autumn ~0.5, summer ~0.95). */
  seasonalWarmth: number;
  /** Optional snowfall intensity [0.2..2.0], defaults to 1.0 (medium snow). */
  snowIntensity?: number;
  /** Optional rainfall intensity [0.2..2.0], defaults to 1.0 (medium rain wash). */
  rainIntensity?: number;
}

export interface SnowStepResult {
  /** Accumulated snow blanket coverage [0..1] on meadow grass and tree crowns/branches. */
  snowDepth: number;
  /** Active snowmelt rate (>= 0 per second) available to recharge pond hydrology. */
  meltRate: number;
  accumulating: boolean;
}

/**
 * Pure snow accumulation & temperature/sunlight-driven melt step:
 * - While snowing (`weather === 'snow'`), snow steadily piles onto grass & trees (faster in colder seasons
 *   and scaled smoothly by `snowIntensity`).
 * - Once snowfall stops, snow melts at a rate governed by seasonal temperature (`seasonalWarmth`),
 *   solar irradiation (`timeOfDay`, `sunElevationDeg`, and sky clarity `weather`), and rainfall wash.
 */
export function stepSnowAccumulation(
  currentSnowDepth: number,
  dt: number,
  params: SnowStepParams,
): SnowStepResult {
  const totalDt = Math.min(Math.max(dt, 0), 1.5);
  const clampedDepth = Math.max(0, Math.min(1, currentSnowDepth));
  const warmth = Math.max(0, Math.min(1, params.seasonalWarmth));

  if (params.weather === 'snow') {
    const snowScale = clampPrecipitationIntensity(
      params.snowIntensity ?? DEFAULT_PRECIPITATION_INTENSITY,
    );
    const coldBoost = 0.82 + (1 - warmth) * 0.42;
    const accumRate = 0.135 * coldBoost * (0.10 + 0.90 * snowScale);
    return {
      snowDepth: Math.min(1, clampedDepth + accumRate * totalDt),
      meltRate: 0,
      accumulating: true,
    };
  }

  if (clampedDepth <= 0.0001) {
    return { snowDepth: 0, meltRate: 0, accumulating: false };
  }

  // Temperature factor: cold winter air preserves snow much longer than warm summer air
  const tempFactor = 0.14 + 0.86 * warmth;

  // Sunlight irradiation factor: high sunny sky melts quickest; clouds/fog weaken it; night pauses solar melt
  let sunFactor = 0;
  if (params.timeOfDay === 'day') {
    const elevClamped = Math.max(6, Math.min(85, params.sunElevationDeg));
    const sinElev = Math.sin((elevClamped * Math.PI) / 180);
    const skyTransmit =
      params.weather === 'sunny'
        ? 1.0
        : params.weather === 'rain'
          ? 0.82
          : params.weather === 'fog'
            ? 0.42
            : 0.34; // cloudy
    sunFactor = sinElev * skyTransmit;
  }

  const rainScale = clampPrecipitationIntensity(
    params.rainIntensity ?? DEFAULT_PRECIPITATION_INTENSITY,
  );
  const rainWash = params.weather === 'rain' ? 0.052 * (0.30 + 0.70 * rainScale) : 0;
  const baseThermalMelt = 0.011 * tempFactor;
  const solarMelt = (0.048 + 0.098 * tempFactor) * sunFactor;
  const meltRate = baseThermalMelt + solarMelt + rainWash;
  const nextDepth = Math.max(0, clampedDepth - meltRate * totalDt);

  return {
    snowDepth: nextDepth,
    meltRate: nextDepth < clampedDepth ? meltRate : 0,
    accumulating: false,
  };
}

export const POND_OVERFLOW_THRESHOLD = 0.08;
export const POND_MAX_WATER_DELTA = 0.24;
export const POND_MIN_WATER_DELTA = -0.27;

export interface PondHydrologyState {
  /** Dynamic rainfall/drought water-surface offset (meters) relative to base seasonal pond level. */
  waterDelta: number;
  /** Seconds elapsed without rain or strong snowmelt (tracks prolonged dry spell). */
  drySeconds: number;
  /** Normalized meadow overflow runoff extent [0..1]: 0 below rim, expands up to 1 onto the grass when overflowing. */
  overflowExtent: number;
}

export interface PondHydrologyParams {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  sunElevationDeg: number;
  seasonalWarmth: number;
  /** Active snowmelt rate (>= 0) gently recharging the pond during thaws. */
  snowMeltRate: number;
  /** Optional rainfall intensity [0.2..2.0], defaults to 1.0 (medium rain). */
  rainIntensity?: number;
}

/**
 * Pure dynamic pond hydrology step:
 * - During rain: water level steadily rises at a speed scaled by `rainIntensity`, overtops the low
 *   grassy bank (`POND_OVERFLOW_THRESHOLD`), and drives meadow overflow runoff (`overflowExtent` -> 1).
 * - After rain stops: excess overflow recedes smoothly back into the basin.
 * - During prolonged dry weather: evaporation (accelerated by warmth & bright sun) lowers the pond
 *   water level down into its carved basin (`waterDelta` -> `POND_MIN_WATER_DELTA`).
 */
export function stepPondHydrology(
  prev: PondHydrologyState,
  dt: number,
  params: PondHydrologyParams,
): PondHydrologyState {
  const totalDt = Math.min(Math.max(dt, 0), 1.5);
  const subSteps = Math.max(1, Math.ceil(totalDt / 0.2));
  const stepDt = totalDt / subSteps;
  const warmth = Math.max(0, Math.min(1, params.seasonalWarmth));
  const rainScale = clampPrecipitationIntensity(
    params.rainIntensity ?? DEFAULT_PRECIPITATION_INTENSITY,
  );
  const rainRateScale = 0.10 + 0.90 * rainScale;

  let waterDelta = Math.max(POND_MIN_WATER_DELTA, Math.min(POND_MAX_WATER_DELTA, prev.waterDelta));
  let drySeconds = Math.max(0, prev.drySeconds);
  let overflowExtent = Math.max(0, Math.min(1, prev.overflowExtent));

  const sinElev =
    params.timeOfDay === 'day'
      ? Math.sin((Math.max(6, Math.min(85, params.sunElevationDeg)) * Math.PI) / 180)
      : 0;
  const sunEvapBoost =
    params.timeOfDay === 'day' && params.weather === 'sunny' ? 0.52 * sinElev : 0;
  const climateFactor = 0.46 + 0.68 * warmth + sunEvapBoost;

  for (let s = 0; s < subSteps; s++) {
    if (params.weather === 'rain') {
      drySeconds = 0;
      const riseRate = (waterDelta >= POND_OVERFLOW_THRESHOLD ? 0.054 : 0.068) * rainRateScale;
      waterDelta = Math.min(POND_MAX_WATER_DELTA, waterDelta + riseRate * stepDt);
    } else {
      const meltInflow = Math.max(0, params.snowMeltRate) * 0.12;
      if (meltInflow > 0.005) {
        drySeconds = Math.max(0, drySeconds - stepDt * 0.4);
      } else {
        drySeconds += stepDt;
      }

      // Overflow spills & drains smoothly back down to rim once rain stops
      const overflowDrain = waterDelta > POND_OVERFLOW_THRESHOLD ? 0.032 : 0;

      // Stay near normal level briefly, then draw down steadily during prolonged dry spells
      const droughtRamp = rotSmoothstep(4.0, 11.0, drySeconds);
      const evapRate = (0.0018 + 0.028 * droughtRamp) * climateFactor;

      waterDelta = Math.max(
        POND_MIN_WATER_DELTA,
        Math.min(POND_MAX_WATER_DELTA, waterDelta + (meltInflow - overflowDrain - evapRate) * stepDt),
      );
    }

    const rawOverflow = Math.max(
      0,
      Math.min(
        1,
        (waterDelta - POND_OVERFLOW_THRESHOLD) /
          Math.max(0.01, POND_MAX_WATER_DELTA - POND_OVERFLOW_THRESHOLD),
      ),
    );
    const dampSpeed = rawOverflow > overflowExtent ? 2.8 : 1.3;
    overflowExtent =
      overflowExtent + (rawOverflow - overflowExtent) * (1 - Math.exp(-dampSpeed * stepDt));
  }

  return {
    waterDelta,
    drySeconds,
    overflowExtent: overflowExtent < 0.002 ? 0 : overflowExtent,
  };
}

/**
 * Computes effective pond shoreline radial extent from seasonal base extent and live rainfall/drought delta.
 */
export function computePondEffectiveExtent(seasonalExtent: number, waterDelta: number): number {
  const deltaFactor = waterDelta >= 0 ? waterDelta * 0.92 : waterDelta * 1.65;
  return Math.max(0.50, Math.min(1.26, seasonalExtent + deltaFactor));
}

export interface WeatherSkyCloudProfile {
  zenithColorHex: number;
  midSkyColorHex: number;
  horizonColorHex: number;
  warmGlowHex: number;
  warmGlowStrength: number;
  /** High-altitude watercolor sky cloud coverage [0..1]. */
  cloudCoverage: number;
  /** High-altitude watercolor sky cloud opacity [0..1]. */
  cloudOpacity: number;
  cloudLightHex: number;
  cloudShadowHex: number;
  cloudRimHex: number;
  /** Edge softness [0..1]: lower = crisper cumulus puffs, higher = misty stratus sheet. */
  cloudSoftness: number;
  cloudAltitudeScale: number;
  cloudSpeedScale: number;
  /** Active 3D volumetric storybook cloud puffs (0..28). */
  activePuffCount: number;
  puffScaleXZ: number;
  puffScaleY: number;
}

export interface WeatherSkyCloudParams {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  sunElevationDeg: number;
  rainIntensity?: number;
  snowIntensity?: number;
  cloudCoverPct?: number | null;
  moonPhase?: number;
}

/**
 * Pure sky & cloud visual profile synchronized with live weather, real cloud cover,
 * solar/lunar elevation, precipitation intensity, and day/night cycle.
 */
export function computeWeatherSkyCloudProfile(
  params: WeatherSkyCloudParams,
): WeatherSkyCloudProfile {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const weather = params.weather;
  const isNight = params.timeOfDay === 'night';
  const elev = Math.max(6, Math.min(85, Number.isFinite(params.sunElevationDeg) ? params.sunElevationDeg : 48));
  const lowSunT = isNight ? 0 : clamp01((32 - elev) / 22);
  const rainScale = clampPrecipitationIntensity(params.rainIntensity ?? DEFAULT_PRECIPITATION_INTENSITY);
  const snowScale = clampPrecipitationIntensity(params.snowIntensity ?? DEFAULT_PRECIPITATION_INTENSITY);
  const rainBoost = clamp01((rainScale - 0.2) / 1.8);
  const snowBoost = clamp01((snowScale - 0.2) / 1.8);
  const hasRealCloud =
    typeof params.cloudCoverPct === 'number' && Number.isFinite(params.cloudCoverPct);
  const realCloudT = hasRealCloud ? clamp01(params.cloudCoverPct! / 100) : null;
  const lunar = computeMoonPhaseAppearance(params.moonPhase ?? 0.5);

  if (isNight) {
    const moonLitScale = 0.55 + lunar.illumination * 0.45;
    if (weather === 'cloudy') {
      return {
        zenithColorHex: 0x162232,
        midSkyColorHex: 0x203042,
        horizonColorHex: 0x2c3e50,
        warmGlowHex: 0x5c738a,
        warmGlowStrength: 0.14 * moonLitScale,
        cloudCoverage: realCloudT !== null ? 0.58 + realCloudT * 0.28 : 0.74,
        cloudOpacity: 0.80,
        cloudLightHex: lerpHexColor(0x52677c, 0x7a92a8, moonLitScale),
        cloudShadowHex: 0x1d2b3a,
        cloudRimHex: 0x99b3cc,
        cloudSoftness: 0.56,
        cloudAltitudeScale: 0.92,
        cloudSpeedScale: 1.05,
        activePuffCount: 20,
        puffScaleXZ: 1.04,
        puffScaleY: 0.84,
      };
    }
    if (weather === 'rain') {
      return {
        zenithColorHex: 0x101a26,
        midSkyColorHex: 0x192836,
        horizonColorHex: 0x223442,
        warmGlowHex: 0x455a6e,
        warmGlowStrength: 0.06,
        cloudCoverage: 0.86 + rainBoost * 0.11,
        cloudOpacity: 0.88 + rainBoost * 0.08,
        cloudLightHex: lerpHexColor(0x4b5f70, 0x3b4d5c, rainBoost),
        cloudShadowHex: 0x14202b,
        cloudRimHex: 0x6f8799,
        cloudSoftness: 0.66,
        cloudAltitudeScale: 0.80,
        cloudSpeedScale: 1.38 + rainBoost * 0.35,
        activePuffCount: 28,
        puffScaleXZ: 1.14,
        puffScaleY: 0.92,
      };
    }
    if (weather === 'snow') {
      return {
        zenithColorHex: 0x19283d,
        midSkyColorHex: 0x253952,
        horizonColorHex: 0x354b64,
        warmGlowHex: 0x7896b3,
        warmGlowStrength: 0.20 * moonLitScale,
        cloudCoverage: 0.76 + snowBoost * 0.14,
        cloudOpacity: 0.78 + snowBoost * 0.10,
        cloudLightHex: lerpHexColor(0x7c97b0, 0xa2b8cc, moonLitScale),
        cloudShadowHex: 0x2d4158,
        cloudRimHex: 0xc2d5e8,
        cloudSoftness: 0.74,
        cloudAltitudeScale: 0.86,
        cloudSpeedScale: 0.88,
        activePuffCount: 24,
        puffScaleXZ: 1.08,
        puffScaleY: 0.82,
      };
    }
    if (weather === 'fog') {
      return {
        zenithColorHex: 0x1c2e3d,
        midSkyColorHex: 0x273e4d,
        horizonColorHex: 0x344d5b,
        warmGlowHex: 0x6b8996,
        warmGlowStrength: 0.22 * moonLitScale,
        cloudCoverage: 0.56,
        cloudOpacity: 0.58,
        cloudLightHex: 0x6d8998,
        cloudShadowHex: 0x273c48,
        cloudRimHex: 0x9ab8c4,
        cloudSoftness: 0.86,
        cloudAltitudeScale: 0.78,
        cloudSpeedScale: 0.55,
        activePuffCount: 14,
        puffScaleXZ: 1.16,
        puffScaleY: 0.58,
      };
    }
    // Clear starry night ('sunny')
    return {
      zenithColorHex: 0x0f1b2f,
      midSkyColorHex: 0x182b44,
      horizonColorHex: 0x253a54,
      warmGlowHex: 0x6f8fb5,
      warmGlowStrength: 0.26 * moonLitScale,
      cloudCoverage: realCloudT !== null ? 0.14 + realCloudT * 0.22 : 0.20,
      cloudOpacity: 0.44 + lunar.illumination * 0.16,
      cloudLightHex: lerpHexColor(0x5d7899, 0x94b0cf, moonLitScale),
      cloudShadowHex: 0x1b2b42,
      cloudRimHex: 0xc2d8f0,
      cloudSoftness: 0.52,
      cloudAltitudeScale: 1.05,
      cloudSpeedScale: 0.85,
      activePuffCount: 7,
      puffScaleXZ: 0.88,
      puffScaleY: 0.76,
    };
  }

  // Daytime sky & cloud profiles
  if (weather === 'cloudy') {
    const coverage = realCloudT !== null ? Math.max(0.66, 0.52 + realCloudT * 0.36) : 0.76;
    return {
      zenithColorHex: lerpHexColor(0x9fb2ba, 0xb8c3c2, lowSunT * 0.35),
      midSkyColorHex: lerpHexColor(0xbac8cc, 0xd4d2c6, lowSunT * 0.35),
      horizonColorHex: lerpHexColor(0xcdd7d4, 0xdfd8c9, lowSunT * 0.35),
      warmGlowHex: 0xe6d4b5,
      warmGlowStrength: 0.14 + lowSunT * 0.18,
      cloudCoverage: coverage,
      cloudOpacity: 0.86,
      cloudLightHex: lerpHexColor(0xe6eeef, 0xf2e4cf, lowSunT * 0.4),
      cloudShadowHex: 0x8296a3,
      cloudRimHex: 0xf4f7f5,
      cloudSoftness: 0.58,
      cloudAltitudeScale: 0.92,
      cloudSpeedScale: 1.05,
      activePuffCount: 22,
      puffScaleXZ: 1.06,
      puffScaleY: 0.86,
    };
  }

  if (weather === 'rain') {
    const coverage = Math.min(0.96, 0.84 + rainBoost * 0.12);
    return {
      zenithColorHex: lerpHexColor(0x7c909c, 0x627582, rainBoost),
      midSkyColorHex: lerpHexColor(0x97aab2, 0x7e9199, rainBoost),
      horizonColorHex: lerpHexColor(0xb2c3c6, 0x99abae, rainBoost),
      warmGlowHex: 0xaec0c2,
      warmGlowStrength: 0.06,
      cloudCoverage: coverage,
      cloudOpacity: Math.min(0.96, 0.90 + rainBoost * 0.06),
      cloudLightHex: lerpHexColor(0xc1cfd5, 0xa2b1b9, rainBoost),
      cloudShadowHex: lerpHexColor(0x5d7280, 0x455866, rainBoost),
      cloudRimHex: 0xd3e0e3,
      cloudSoftness: 0.68,
      cloudAltitudeScale: 0.78,
      cloudSpeedScale: 1.42 + rainBoost * 0.38,
      activePuffCount: 28,
      puffScaleXZ: 1.16,
      puffScaleY: 0.94,
    };
  }

  if (weather === 'snow') {
    const coverage = Math.min(0.90, 0.76 + snowBoost * 0.14);
    return {
      zenithColorHex: lerpHexColor(0xb8ccd9, 0xa8bccb, snowBoost * 0.4),
      midSkyColorHex: 0xd1dfe7,
      horizonColorHex: 0xe3ebef,
      warmGlowHex: 0xf4f8fb,
      warmGlowStrength: 0.18,
      cloudCoverage: coverage,
      cloudOpacity: 0.82 + snowBoost * 0.08,
      cloudLightHex: 0xf6fafd,
      cloudShadowHex: 0x9ab0c2,
      cloudRimHex: 0xffffff,
      cloudSoftness: 0.74,
      cloudAltitudeScale: 0.86,
      cloudSpeedScale: 0.85,
      activePuffCount: 24,
      puffScaleXZ: 1.10,
      puffScaleY: 0.82,
    };
  }

  if (weather === 'fog') {
    return {
      zenithColorHex: 0xc9d7d4,
      midSkyColorHex: 0xdde5dc,
      horizonColorHex: 0xe8ecdf,
      warmGlowHex: 0xf7f1dc,
      warmGlowStrength: 0.28 + lowSunT * 0.18,
      cloudCoverage: 0.56,
      cloudOpacity: 0.62,
      cloudLightHex: 0xf7f6ec,
      cloudShadowHex: 0xc1d0ca,
      cloudRimHex: 0xfffcf0,
      cloudSoftness: 0.88,
      cloudAltitudeScale: 0.78,
      cloudSpeedScale: 0.52,
      activePuffCount: 15,
      puffScaleXZ: 1.18,
      puffScaleY: 0.58,
    };
  }

  // Sunny clear storybook sky (sensitive to real Open-Meteo cloudCoverPct & golden-hour sun angle)
  const sunnyCoverage = realCloudT !== null ? 0.18 + realCloudT * 0.34 : 0.30;
  const sunnyPuffs = realCloudT !== null ? Math.round(7 + realCloudT * 9) : 11;
  return {
    zenithColorHex: lerpHexColor(0x63a6d6, 0x6f8fb8, lowSunT),
    midSkyColorHex: lerpHexColor(0x9ecbe4, 0xd8b99e, lowSunT * 0.78),
    horizonColorHex: lerpHexColor(0xe6f0e6, 0xf7d7ab, lowSunT),
    warmGlowHex: lerpHexColor(0xfff4d4, 0xffbe7b, lowSunT),
    warmGlowStrength: 0.26 + lowSunT * 0.68,
    cloudCoverage: sunnyCoverage,
    cloudOpacity: lerpHexColor(0, 100, 0.72 + (realCloudT ?? 0.3) * 0.14) / 100,
    cloudLightHex: lerpHexColor(0xfffdf6, 0xffe4bf, lowSunT * 0.82),
    cloudShadowHex: lerpHexColor(0xb6cfe0, 0xc9a99d, lowSunT * 0.65),
    cloudRimHex: lerpHexColor(0xfffaf0, 0xffd79e, lowSunT * 0.8),
    cloudSoftness: 0.44,
    cloudAltitudeScale: 1.05,
    cloudSpeedScale: 1.0,
    activePuffCount: Math.max(6, Math.min(18, sunnyPuffs)),
    puffScaleXZ: 0.90,
    puffScaleY: 0.84,
  };
}

export interface UnifiedHorizonMistPalette {
  /** Base horizon color shared by sky dome, horizon skirt, distant forest belt & clouds. */
  horizonBaseHex: number;
  /** Ambient (non-sun-axis) horizon mist color applied to THREE.Fog so terrain & trees match the sky seam exactly. */
  ambientFogHex: number;
}

/**
 * Unifies the sky dome horizon color and scene fog color so distant forests,
 * wooded horizon ridges, and the sky dome share one exact sRGB/linear mist anchor
 * with zero color step across all weathers and day/night phases.
 */
export function computeUnifiedHorizonMistHex(
  atmo: Pick<WeatherAtmosphere, 'fogHex' | 'timeOfDay'>,
  skyCloud: Pick<WeatherSkyCloudProfile, 'horizonColorHex' | 'warmGlowHex' | 'warmGlowStrength'>,
): UnifiedHorizonMistPalette {
  const isNight = atmo.timeOfDay === 'night';
  const atmoBlend = isNight ? 0.10 : 0.16;
  const horizonBaseHex = lerpHexColor(skyCloud.horizonColorHex, atmo.fogHex, atmoBlend);
  const ambientWarmFactor = Math.max(
    0,
    Math.min(0.20, 0.16 * Math.max(0, skyCloud.warmGlowStrength) * 0.48),
  );
  const ambientFogHex = lerpHexColor(horizonBaseHex, skyCloud.warmGlowHex, ambientWarmFactor);
  return {
    horizonBaseHex,
    ambientFogHex,
  };
}

export interface HorizonFogRangeParams {
  weather: WeatherType;
  baseFogNear: number;
  baseFogFar: number;
  fogNearScale: number;
  fogFarScale: number;
  rainIntensity: number;
  snowIntensity: number;
  cameraDistance: number;
  cameraPitchDeg: number;
  skyRadius: number;
}

/**
 * Computes pitch-aware, weather-aware, and world-scale-aware atmospheric fog bounds.
 * - Keeps steep top-down desktop views crisp (near ground unaffected by fog).
 * - Gives low oblique horizon views a deep, multi-layered aerial perspective transition
 *   across the outer forest, distant canopy belt, and wooded horizon hills before melting
 *   100% into the sky mist well inside the horizon skirt outer radius.
 */
export function computeHorizonFogRange(
  params: HorizonFogRangeParams,
): { fogNear: number; fogFar: number } {
  const safeDist = Number.isFinite(params.cameraDistance)
    ? Math.max(4, params.cameraDistance)
    : 28.5;
  const safePitch = Number.isFinite(params.cameraPitchDeg)
    ? Math.max(10, Math.min(89, params.cameraPitchDeg))
    : 58;
  const safeSkyRadius = Number.isFinite(params.skyRadius)
    ? Math.max(300, params.skyRadius)
    : 1280;

  const rainDelta =
    params.weather === 'rain' ? clampPrecipitationIntensity(params.rainIntensity) - 1.0 : 0;
  const snowDelta =
    params.weather === 'snow' ? clampPrecipitationIntensity(params.snowIntensity) - 1.0 : 0;
  const effNearScale = Math.max(
    0.45,
    (1 - rainDelta * 0.13 - snowDelta * 0.15) * Math.max(0.5, params.fogNearScale),
  );
  const effFarScale = Math.max(
    0.45,
    (1 - rainDelta * 0.18 - snowDelta * 0.20) * Math.max(0.5, params.fogFarScale),
  );

  // 0 at low oblique 15deg horizon view -> 1 at steep top-down >= 65deg
  const pitchT = Math.max(0, Math.min(1, (safePitch - 15) / 50));
  const minCamNear = Math.max(20, safeDist * (0.94 + pitchT * 0.26));
  const weatherNear = params.baseFogNear * effNearScale;
  const fogNear = Math.max(14, Math.max(minCamNear, weatherNear));

  // Clearer weathers open a deeper layered aerial perspective span so distant treeline belts read gracefully
  const vistaStretch =
    params.weather === 'sunny'
      ? 1.52
      : params.weather === 'cloudy'
        ? 1.38
        : params.weather === 'snow'
          ? 1.24
          : params.weather === 'rain'
            ? 1.18
            : 1.08;
  const weatherFar = params.baseFogFar * effFarScale * vistaStretch;

  const skirtOuterRadius = Math.round(safeSkyRadius * 0.93);
  const skirtFadeCeiling = Math.round(skirtOuterRadius * (0.58 + pitchT * 0.18));
  const minDepthSpan = params.weather === 'fog' ? 76 : params.weather === 'rain' ? 118 : 185;
  const desiredFogFar = Math.max(
    fogNear + minDepthSpan,
    weatherFar,
    safeDist * (2.25 + (1 - pitchT) * 0.45) + (params.weather === 'fog' ? 68 : 135),
  );
  const fogFar = Math.max(fogNear + 48, Math.min(skirtFadeCeiling, desiredFogFar));

  return {
    fogNear: Math.round(fogNear * 10) / 10,
    fogFar: Math.round(fogFar * 10) / 10,
  };
}





