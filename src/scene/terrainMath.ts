import {
  WORLD_AREA_MIN,
  clampWorldAreaMultiplier,
  computeWorldAreaBudget,
} from './worldScaleLogic';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface FoliagePlacement {
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotationY: number;
  colorIndex: number;
  variant: number;
  isRecruitment?: boolean;
}

export interface CypressPlacement {
  x: number;
  z: number;
  height: number;
  radius: number;
  leanX: number;
  leanZ: number;
  colorIndex: number;
  variant: number;
  isRecruitment?: boolean;
}

export interface SmallTreePlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  colorIndex: number;
  variant: number;
  isRecruitment?: boolean;
}

export interface AppleTreePlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  variant: number;
  isRecruitment?: boolean;
}

export interface WillowTreePlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  variant: number;
  isRecruitment?: boolean;
}

export interface SakuraTreePlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  variant: number;
  isRecruitment?: boolean;
}

export type SeasonalFlowerSpecies =
  | 'springRapeseed'
  | 'summerDaisyBell'
  | 'autumnCosmos'
  | 'winterSnowdrop';

export interface SeasonalFlowerPlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  species: SeasonalFlowerSpecies;
  colorVariant: number;
  phenologyOffsetDays: number;
}

export interface PondPropPlacement {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  kind: 'stone' | 'reed' | 'lilypad' | 'blossom';
}

export interface PondInfo {
  dist: number;
  radius: number;
  normalizedDist: number;
  inWater: boolean;
  angle: number;
  swirlX: number;
  swirlZ: number;
}

export type TerrainPresetId = 'valley' | 'highland' | 'plains';

export const TERRAIN_PRESETS: Record<
  TerrainPresetId,
  { id: TerrainPresetId; label: string; subtitle: string }
> = {
  valley: {
    id: 'valley',
    label: '绿野山谷',
    subtitle: '柔缓草坡与林间池塘',
  },
  highland: {
    id: 'highland',
    label: '湖畔梯岭',
    subtitle: '叠翠阶地、山岚湖湾与双峰垭口',
  },
  plains: {
    id: 'plains',
    label: '平原密林',
    subtitle: '广袤平川、林间镜湖与层叠浓荫',
  },
};

interface TerrainGeometryConfig {
  pondCenter: { x: number; z: number };
  pondRotation: number;
  pondRx: number;
  pondRz: number;
  heroLandmarks: {
    loneTree: { x: number; z: number };
    companion: { x: number; z: number };
    gentlemanStart: { x: number; z: number };
    signatureCypress: { x: number; z: number };
  };
}

const TERRAIN_CONFIGS: Record<TerrainPresetId, TerrainGeometryConfig> = {
  valley: {
    pondCenter: { x: 8.6, z: 10.5 },
    pondRotation: -0.22,
    pondRx: 3.45,
    pondRz: 2.35,
    heroLandmarks: {
      loneTree: { x: 2.9, z: 10.1 },
      companion: { x: 1.05, z: 10.65 },
      gentlemanStart: { x: -2.05, z: 11.45 },
      signatureCypress: { x: -3.7, z: -0.6 },
    },
  },
  highland: {
    pondCenter: { x: -7.8, z: 7.4 },
    pondRotation: 0.32,
    pondRx: 4.55,
    pondRz: 3.05,
    heroLandmarks: {
      loneTree: { x: -1.3, z: 10.7 },
      companion: { x: 1.8, z: 11.3 },
      gentlemanStart: { x: 4.4, z: 11.8 },
      signatureCypress: { x: 9.2, z: -2.2 },
    },
  },
  plains: {
    pondCenter: { x: 1.8, z: 3.4 },
    pondRotation: -0.14,
    pondRx: 4.85,
    pondRz: 2.35,
    heroLandmarks: {
      loneTree: { x: -4.2, z: 10.6 },
      companion: { x: -1.4, z: 11.2 },
      gentlemanStart: { x: 1.8, z: 11.5 },
      signatureCypress: { x: 11.4, z: -4.8 },
    },
  },
};

let activeTerrainPreset: TerrainPresetId = 'valley';
let activeWorldAreaScale = WORLD_AREA_MIN;
let activeWorldLinearScale = 1.0;
let activePondRotation = TERRAIN_CONFIGS.valley.pondRotation;
let activePondCos = Math.cos(activePondRotation);
let activePondSin = Math.sin(activePondRotation);
let activePondRx = TERRAIN_CONFIGS.valley.pondRx;
let activePondRz = TERRAIN_CONFIGS.valley.pondRz;

export const POND_CENTER: { x: number; z: number } = {
  x: TERRAIN_CONFIGS.valley.pondCenter.x,
  z: TERRAIN_CONFIGS.valley.pondCenter.z,
};

export const WORLD_BOUNDS: { minX: number; maxX: number; minZ: number; maxZ: number } = {
  minX: -193,
  maxX: 193,
  minZ: -210,
  maxZ: 114,
};

export const WALKABLE_BOUNDS = {
  minX: -14.5,
  maxX: 14.5,
  minZ: 5.5,
  maxZ: 17.2,
} as const;

/**
 * Full landscaped valley region across which woodland animals (fox, deer, rabbits)
 * can freely roam: foreground meadow & flanks, pond banks, midground wooded hollow,
 * left/right forested slopes, sunlit middle orchard hill, and distant mountain ridge.
 */
export const ANIMAL_ROAM_BOUNDS: { minX: number; maxX: number; minZ: number; maxZ: number } = {
  minX: -108,
  maxX: 108,
  minZ: -136,
  maxZ: 48,
};

export interface AnimalObstacle {
  x: number;
  z: number;
  radius: number;
}

export const HERO_LANDMARKS = {
  loneTree: { ...TERRAIN_CONFIGS.valley.heroLandmarks.loneTree },
  companion: { ...TERRAIN_CONFIGS.valley.heroLandmarks.companion },
  gentlemanStart: { ...TERRAIN_CONFIGS.valley.heroLandmarks.gentlemanStart },
  signatureCypress: { ...TERRAIN_CONFIGS.valley.heroLandmarks.signatureCypress },
};

export function getActiveTerrainPreset(): TerrainPresetId {
  return activeTerrainPreset;
}

export function getActiveWorldAreaScale(): number {
  return activeWorldAreaScale;
}

/**
 * Updates the active world area multiplier (1.0x to 4.0x), synchronously scaling
 * `WORLD_BOUNDS` and `ANIMAL_ROAM_BOUNDS` across the 4x-enlarged forest footprint.
 */
export function setActiveWorldAreaScale(areaMultiplier: number): void {
  const safeArea = clampWorldAreaMultiplier(areaMultiplier);
  activeWorldAreaScale = safeArea;
  const budget = computeWorldAreaBudget(safeArea, {
    isHighland: activeTerrainPreset === 'highland',
  });
  activeWorldLinearScale = budget.linearScale;

  const halfW = Math.round(budget.terrainWidth * 0.5 - 3);
  const halfD = Math.round(budget.terrainDepth * 0.5 - 4);
  WORLD_BOUNDS.minX = -halfW;
  WORLD_BOUNDS.maxX = halfW;
  WORLD_BOUNDS.minZ = budget.terrainCenterZ - halfD;
  WORLD_BOUNDS.maxZ = budget.terrainCenterZ + halfD;

  const roamExpand = 1 + (budget.linearScale - 1) * 0.72;
  ANIMAL_ROAM_BOUNDS.minX = -Math.round(108 * roamExpand);
  ANIMAL_ROAM_BOUNDS.maxX = Math.round(108 * roamExpand);
  ANIMAL_ROAM_BOUNDS.minZ = -Math.round(136 * roamExpand);
  ANIMAL_ROAM_BOUNDS.maxZ = Math.round(48 + (budget.linearScale - 1) * 36);
  cachedPondWaterY = null;
}

/**
 * Switches the active analytical terrain preset (`valley`, `highland`, or `plains`), keeping
 * `POND_CENTER`, `HERO_LANDMARKS`, pond geometry, and cached water elevation in sync.
 */
export function setActiveTerrainPreset(preset: TerrainPresetId): void {
  activeTerrainPreset = preset;
  const cfg = TERRAIN_CONFIGS[preset];
  POND_CENTER.x = cfg.pondCenter.x;
  POND_CENTER.z = cfg.pondCenter.z;
  activePondRotation = cfg.pondRotation;
  activePondCos = Math.cos(activePondRotation);
  activePondSin = Math.sin(activePondRotation);
  activePondRx = cfg.pondRx;
  activePondRz = cfg.pondRz;

  HERO_LANDMARKS.loneTree.x = cfg.heroLandmarks.loneTree.x;
  HERO_LANDMARKS.loneTree.z = cfg.heroLandmarks.loneTree.z;
  HERO_LANDMARKS.companion.x = cfg.heroLandmarks.companion.x;
  HERO_LANDMARKS.companion.z = cfg.heroLandmarks.companion.z;
  HERO_LANDMARKS.gentlemanStart.x = cfg.heroLandmarks.gentlemanStart.x;
  HERO_LANDMARKS.gentlemanStart.z = cfg.heroLandmarks.gentlemanStart.z;
  HERO_LANDMARKS.signatureCypress.x = cfg.heroLandmarks.signatureCypress.x;
  HERO_LANDMARKS.signatureCypress.z = cfg.heroLandmarks.signatureCypress.z;

  cachedPondWaterY = null;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian2D(
  x: number,
  z: number,
  cx: number,
  cz: number,
  sx: number,
  sz: number,
): number {
  const dx = (x - cx) / sx;
  const dz = (z - cz) / sz;
  return Math.exp(-0.5 * (dx * dx + dz * dz));
}

/**
 * Organic multi-lobed storybook pond radius at polar angle `theta` (in local pond frame).
 * Uses harmonic lobes so the shoreline forms a natural hand-drawn kidney/cove contour
 * rather than a geometric circle or ellipse.
 */
export function pondRadiusAtAngle(theta: number): number {
  const rx = activePondRx;
  const rz = activePondRz;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const baseR = (rx * rz) / Math.hypot(rz * c, rx * s);
  const organicLobe =
    activeTerrainPreset === 'highland'
      ? 1.0 +
        0.15 * Math.cos(2 * theta + 0.42) -
        0.13 * Math.sin(3 * theta - 0.55) +
        0.05 * Math.cos(4 * theta + 0.78)
      : activeTerrainPreset === 'plains'
        ? 1.0 +
          0.17 * Math.cos(2 * theta - 0.18) +
          0.08 * Math.sin(3 * theta + 0.62) -
          0.04 * Math.cos(4 * theta - 0.45)
        : 1.0 +
          0.13 * Math.cos(2 * theta - 0.55) +
          0.11 * Math.sin(3 * theta + 0.85) +
          0.05 * Math.cos(4 * theta - 1.1);
  return baseR * organicLobe;
}

/**
 * Converts a local pond-frame offset (lx, lz) into world (x, z).
 */
export function pondLocalToWorld(lx: number, lz: number): Vec2 {
  return {
    x: POND_CENTER.x + lx * activePondCos - lz * activePondSin,
    z: POND_CENTER.z + lx * activePondSin + lz * activePondCos,
  };
}

/**
 * Evaluates distance, organic shoreline radius, normalized radial coordinate (<= 1 inside water),
 * and gentle clockwise surface swirl tangent at any world (x, z).
 */
export function pondDistanceInfo(x: number, z: number): PondInfo {
  const dx = x - POND_CENTER.x;
  const dz = z - POND_CENTER.z;
  // Rotate into pond local frame
  const lx = dx * activePondCos + dz * activePondSin;
  const lz = -dx * activePondSin + dz * activePondCos;
  const dist = Math.hypot(lx, lz);
  const angle = Math.atan2(lz, lx);
  const radius = pondRadiusAtAngle(angle);
  const normalizedDist = dist / Math.max(0.1, radius);

  // Gentle circular surface drift tangent in world XZ
  const worldDist = Math.hypot(dx, dz) || 1;
  const swirlX = -dz / worldDist;
  const swirlZ = dx / worldDist;

  return {
    dist,
    radius,
    normalizedDist,
    inWater: normalizedDist <= 1.0,
    angle,
    swirlX,
    swirlZ,
  };
}

function softTerraceHeight(h: number, stepHeight: number, sharpness = 0.46): number {
  const band = h / stepHeight;
  const idx = Math.floor(band);
  const frac = band - idx;
  const edge0 = 0.5 - sharpness * 0.5;
  const t = Math.min(1, Math.max(0, (frac - edge0) / sharpness));
  const smooth = t * t * (3 - 2 * t);
  return (idx + smooth) * stepHeight;
}

function highlandBaseTerrainHeightAt(x: number, z: number): number {
  // Painterly highland rock & meadow micro-undulation
  const undulation =
    Math.sin(x * 0.062 - 0.35) * Math.cos(z * 0.052 + 0.45) * 0.85 +
    Math.cos(x * 0.12 + z * 0.09) * 0.32;

  // 1. Foreground lakeside shelf (left) + gently raised eastern sunlit promontory terrace (right)
  const fgLakeShelf = 2.65 * gaussian2D(x, z, -5.5, 9.5, 19, 9.0);
  const fgEastPromontory = 4.35 * gaussian2D(x, z, 9.5, 10.8, 13.5, 7.8);

  // 2. Sculpted midground terraced amphitheater rising gracefully from z = 2 back to z = -38
  //    Curved arc contour so terraced grass benches & limestone risers sweep panoramically around the alpine basin
  const curvedBackDist = Math.max(0, 3.6 - z - x * x * 0.0105);
  const rawTerraceClimb = Math.min(8.8, curvedBackDist * 0.26);
  const steppedTerrace =
    rawTerraceClimb * 0.22 + softTerraceHeight(rawTerraceClimb, 2.35, 0.25) * 0.78;

  // 3. Dramatic Eastern Limestone Bluff & Western Alpine Pine Ridge framing the central terraced bowl
  const eastBluff =
    8.2 * gaussian2D(x, z, 25.5, -7.5, 13.0, 16.0) +
    4.0 * gaussian2D(x, z, 21.0, 12.5, 10.5, 8.5);
  const westRidge =
    7.4 * gaussian2D(x, z, -26.5, -10.0, 13.5, 17.0) +
    3.2 * gaussian2D(x, z, -22.0, 14.5, 10.0, 8.0);

  // 4. Soaring Twin Alpine Peaks on the distant skyline framing a bright central V-shaped mountain pass
  const westAlpinePeak =
    17.8 * gaussian2D(x, z, -26.5, -63.0, 12.8, 13.0) +
    5.8 * gaussian2D(x, z, -16.5, -49.0, 9.5, 9.5);
  const eastAlpinePeak =
    19.4 * gaussian2D(x, z, 24.5, -65.0, 13.6, 13.5) +
    6.4 * gaussian2D(x, z, 15.5, -48.0, 10.0, 9.5);
  // Crisp V-shaped central mountain pass dipping clearly between the twin crags
  const passSaddle =
    3.6 * gaussian2D(x, z, -1.0, -73.0, 15.0, 12.0) -
    3.8 * gaussian2D(x, z, -1.0, -63.0, 9.5, 15.0);

  // Natural outer boundary hills + extended alpine range across the 4x-enlarged terrain
  const effectiveLinearScale = activeWorldLinearScale * 2.0;
  const outerRimRadius = 64 * effectiveLinearScale;
  const radialFromCenter = Math.hypot(x * 0.85, z + 18);
  const outerDist = Math.max(0, radialFromCenter - outerRimRadius);
  const outerLift = Math.min(7.5, outerDist * 0.12);
  let extendedRange = 0;
  if (radialFromCenter > 58) {
    const extT = Math.min(1, (radialFromCenter - 58) / 26);
    const smoothExt = extT * extT * (3 - 2 * extT);
    const ridgeWave =
      Math.sin(x * 0.036 + 0.8) * Math.cos(z * 0.032 - 0.5) * 6.4 +
      Math.cos(x * 0.022 - z * 0.028) * 4.2 +
      Math.max(0, -z - 64) * 0.065;
    extendedRange = smoothExt * (4.2 + ridgeWave);
  }

  let h =
    1.5 +
    undulation +
    fgLakeShelf +
    fgEastPromontory +
    steppedTerrace +
    eastBluff +
    westRidge +
    westAlpinePeak +
    eastAlpinePeak +
    passSaddle +
    outerLift +
    extendedRange;

  // Keep the foreground lakeside terrace & eastern promontory smoothly walkable and scenic
  const fgWeight = gaussian2D(x, z, 0.5, 10.8, 14.8, 5.8);
  const idealFgH = 4.35 + Math.max(0, x + 2.5) * 0.075 + (11.2 - z) * 0.08;
  h = h * (1 - fgWeight * 0.72) + idealFgH * (fgWeight * 0.72);

  return h;
}

function valleyBaseTerrainHeightAt(x: number, z: number): number {
  // Base gentle rolling organic undulation
  const undulation =
    Math.sin(x * 0.055 + 0.4) * Math.cos(z * 0.048 - 0.2) * 0.9 +
    Math.sin(x * 0.11 - z * 0.08) * 0.35;

  // 1. Foreground sunlit meadow terrace (z ~ 5 to 17)
  // Slightly tilted so it opens softly toward the viewer while keeping a natural gentle bowl
  const fgMeadow =
    3.1 * gaussian2D(x, z, 0, 11.5, 22, 8.5) +
    (z > 4 && z < 19 ? (12 - z) * 0.045 : 0);

  // 2. Gentle foreground framing flanks on far bottom-left and bottom-right (keeping central sightline wide open!)
  const fgLeftRim = 1.8 * gaussian2D(x, z, -18, 22, 10, 6.5);
  const fgRightRim = 2.0 * gaussian2D(x, z, 18, 21.5, 10, 6.5);

  // 3. Midground deep forested valley dip (z ~ -14 to 4) with rising wooded flanks
  const valleyDip = -3.2 * gaussian2D(x, z, -1, -4.5, 14, 9.5);
  const midLeftFlank = 6.0 * gaussian2D(x, z, -24, -4, 15, 16);
  const midRightFlank = 6.2 * gaussian2D(x, z, 23, -6, 14, 16);

  // 4. Iconic sunlit middle meadow hill (z ~ -38 to -14)
  const midSunlitHill =
    8.2 * gaussian2D(x, z, 2.5, -29.5, 21, 12.5) +
    3.1 * gaussian2D(x, z, -12, -26, 13, 10);

  // 5. Distant sweeping horizon mountain ridge (z ~ -80 to -45)
  const farRightRidge = 12.6 * gaussian2D(x, z, 14, -66, 28, 17);
  const farLeftRidge = 9.8 * gaussian2D(x, z, -22, -62, 26, 17);
  const farCenterSaddle = 8.6 * gaussian2D(x, z, -3, -72, 24, 15);

  // Outer perimeter natural hills + extended pastoral hills across the 4x-enlarged terrain
  const effectiveLinearScale = activeWorldLinearScale * 2.0;
  const outerRimRadius = 62 * effectiveLinearScale;
  const radialFromCenter = Math.hypot(x * 0.85, z + 18);
  const outerDist = Math.max(0, radialFromCenter - outerRimRadius);
  const outerLift = Math.min(7.5, outerDist * 0.12);
  let extendedHills = 0;
  if (radialFromCenter > 58) {
    const extT = Math.min(1, (radialFromCenter - 58) / 24);
    const smoothExt = extT * extT * (3 - 2 * extT);
    const rollingOuter =
      Math.sin(x * 0.034 - 0.5) * Math.cos(z * 0.031 + 0.3) * 4.4 +
      Math.sin(x * 0.062 + z * 0.048) * 1.9 +
      Math.max(0, -z - 68) * 0.045;
    extendedHills = smoothExt * (3.6 + rollingOuter);
  }

  let h =
    1.8 +
    undulation +
    fgMeadow +
    fgLeftRim +
    fgRightRim +
    valleyDip +
    midLeftFlank +
    midRightFlank +
    midSunlitHill +
    farRightRidge +
    farLeftRidge +
    farCenterSaddle +
    outerLift +
    extendedHills;

  // Gently smooth the hero meadow clearing around the two characters and lone tree
  // tilted softly toward the viewer so the bright sunlit clearing reads clearly
  const clearingWeight = gaussian2D(x, z, 0.2, 11.4, 13.0, 5.2);
  const idealClearingH = 4.45 + (11.4 - z) * 0.11 + Math.sin(x * 0.14) * 0.16;
  h = h * (1 - clearingWeight * 0.78) + idealClearingH * (clearingWeight * 0.78);

  return h;
}

function plainsBaseTerrainHeightAt(x: number, z: number): number {
  // Whisper-soft alluvial plain ripples — genuinely flat woodland floor (< 2.2m total relief across the forest)
  const gentleSwell =
    Math.sin(x * 0.045 + 0.6) * Math.cos(z * 0.042 - 0.4) * 0.36 +
    Math.cos(x * 0.095 - z * 0.075 + 0.9) * 0.16;

  // Barely perceptible mossy woodland mounds on distant flanks so the flat ground still feels alive & organic
  const softWestRise = 0.65 * gaussian2D(x, z, -30.0, -14.0, 22.0, 24.0);
  const softEastRise = 0.72 * gaussian2D(x, z, 31.0, -18.0, 22.0, 24.0);
  const softNorthRise = 0.58 * gaussian2D(x, z, -4.0, -48.0, 32.0, 18.0);

  // Subtle distant outer earth berm pushed smoothly to expanded 4x perimeter on larger plains
  const effectiveLinearScale = activeWorldLinearScale * 2.0;
  const outerDist = Math.max(0, Math.hypot(x * 0.82, z + 20) - 66 * effectiveLinearScale);
  const outerBerm = Math.min(1.6, outerDist * 0.045);

  let h = 3.75 + gentleSwell + softWestRise + softEastRise + softNorthRise + outerBerm;

  // Keep the central sunlit forest glade & brook-pool basin serenely level
  const gladeWeight = gaussian2D(x, z, 0.4, 8.8, 17.5, 9.5);
  const idealGladeH = 3.72 + Math.sin(x * 0.11) * 0.08;
  h = h * (1 - gladeWeight * 0.72) + idealGladeH * (gladeWeight * 0.72);

  return h;
}

function baseTerrainHeightAt(x: number, z: number): number {
  if (activeTerrainPreset === 'highland') {
    return highlandBaseTerrainHeightAt(x, z);
  }
  if (activeTerrainPreset === 'plains') {
    return plainsBaseTerrainHeightAt(x, z);
  }
  return valleyBaseTerrainHeightAt(x, z);
}

let cachedPondWaterY: number | null = null;

/**
 * Calm horizontal water surface elevation of the storybook meadow pond.
 * Anchored neatly below the surrounding sunlit grassy terrace so the water mirror stays level.
 */
export function pondWaterSurfaceY(): number {
  if (cachedPondWaterY !== null) return cachedPondWaterY;
  let sum = 0;
  const samples = 8;
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    const r = pondRadiusAtAngle(theta) * 1.08;
    const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
    sum += baseTerrainHeightAt(pt.x, pt.z);
  }
  cachedPondWaterY = sum / samples - 0.16;
  return cachedPondWaterY;
}

/**
 * Analytical rolling terrain height for the storybook valley, with a gently leveled
 * grassy shoreline terrace and shallow organic basin for the meadow pond.
 */
export function groundHeightAt(x: number, z: number): number {
  let h = baseTerrainHeightAt(x, z);

  const info = pondDistanceInfo(x, z);
  const rimOuter = 1.85;
  if (info.normalizedDist < rimOuter) {
    const waterY = pondWaterSurfaceY();
    const rimTargetY = waterY + 0.18;
    const bedTargetY = waterY - 0.58;

    // 1. Gently level the shoreline collar so the calm flat pond water never hovers above a downhill slope
    const collarT = Math.min(1, Math.max(0, (info.normalizedDist - 0.96) / (rimOuter - 0.96)));
    const smoothCollar = collarT * collarT * collarT * (collarT * (collarT * 6 - 15) + 10);
    const terraceBlend = 1 - smoothCollar;
    h = h * (1 - terraceBlend) + rimTargetY * terraceBlend;

    // 2. Carve the soft U-shaped pond bowl cleanly below the water mirror
    if (info.normalizedDist < 1.18) {
      const bowlT = Math.min(1, info.normalizedDist / 1.18);
      const smoothBowl = bowlT * bowlT * (3 - 2 * bowlT);
      const basinY = bedTargetY + (rimTargetY - bedTargetY) * Math.pow(smoothBowl, 1.35);
      h = Math.min(h, basinY);
    }
  }

  return h;
}

/**
 * Finite-difference unit surface normal at (x, z).
 */
export function groundNormalAt(x: number, z: number): Vec3 {
  const eps = 0.25;
  const hL = groundHeightAt(x - eps, z);
  const hR = groundHeightAt(x + eps, z);
  const hD = groundHeightAt(x, z - eps);
  const hU = groundHeightAt(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

/**
 * Returns 0..1 exposed rock / limestone strata blending weight at `(x, z)` for painterly
 * highland terrace risers, bluffs, and alpine crags (always 0 on classic `valley` terrain).
 */
export function terrainRockSlopeFactor(x: number, z: number): number {
  if (activeTerrainPreset !== 'highland') return 0;
  const n = groundNormalAt(x, z);
  const steepness = Math.max(0, 1 - n.y);
  // Smoothly reveal storybook warm limestone & slate strata on steep terrace risers and alpine cliffs
  const slopeT = Math.min(1, Math.max(0, (steepness - 0.026) / 0.125));
  const smoothSlope = slopeT * slopeT * (3 - 2 * slopeT);
  const h = groundHeightAt(x, z);
  const alpineCragT = Math.min(1, Math.max(0, (h - 14.2) / 8.0));
  const strataBand = 0.76 + 0.24 * Math.sin(h * 2.25 + x * 0.08);
  return Math.min(0.92, Math.max(smoothSlope * strataBand, alpineCragT * 0.80));
}

/**
 * Returns true if (x, z) is inside the sunlit open meadow clearings where dense forest
 * bushes should not spawn (keeps the foreground clearing and the sunlit middle hill clear).
 */
export function isInsideOpenMeadow(x: number, z: number): boolean {
  if (activeTerrainPreset === 'highland') {
    // Foreground lakeside basin & sunlit eastern promontory clearing
    const fgNorm =
      Math.pow((x + 0.8) / 16.5, 2) + Math.pow((z - 10.6) / 6.8, 2);
    if (fgNorm < 1.0) return true;

    // Open camera sightline corridor in front of the terrace
    if (z >= 14.5 && z <= 32.0 && Math.abs(x) < 11.5) return true;

    // Sweeping terraced central highland meadow leading smoothly toward the alpine mountain pass
    const terraceCenterX = -0.8 + (z + 18) * 0.12;
    const terraceNorm =
      Math.pow((x - terraceCenterX) / 13.2, 2) + Math.pow((z + 17.5) / 13.5, 2);
    if (terraceNorm < 1.0) return true;

    // High central pass sunlit alpine meadow window framing the sky between twin peaks
    const passNorm =
      Math.pow((x + 1.5) / 11.5, 2) + Math.pow((z + 48.0) / 11.0, 2);
    if (passNorm < 1.0) return true;

    return false;
  }

  if (activeTerrainPreset === 'plains') {
    // Broad sunlit foreground forest glade
    const fgNorm =
      Math.pow((x - 0.2) / 14.5, 2) + Math.pow((z - 11.4) / 5.8, 2);
    if (fgNorm < 1.0) return true;

    // Camera entry sightline corridor in front of the glade
    if (z >= 14.5 && z <= 32.0 && Math.abs(x) < 11.5) return true;

    // Meandering sunlit forest clearing corridor around the central brook-pool receding into the deep woods
    const corridorCenterX = 1.4 - Math.sin((z - 4.0) * 0.09) * 3.8;
    if (z >= -26.0 && z <= 9.5 && Math.abs(x - corridorCenterX) < 6.4) return true;

    // Quiet interior sunlit forest glade deeper in the flat woodland
    const deepGladeNorm =
      Math.pow((x + 3.2) / 9.2, 2) + Math.pow((z + 32.0) / 7.2, 2);
    if (deepGladeNorm < 1.0) return true;

    return false;
  }

  // Foreground hero clearing (broad sunlit band)
  const fgNorm =
    Math.pow((x - 0.2) / 17.5, 2) + Math.pow((z - 11.4) / 6.2, 2);
  if (fgNorm < 1.0) return true;

  // Keep camera sightline corridor in front of clearing unobstructed
  if (z >= 15.0 && z <= 32.0 && Math.abs(x) < 10.5) return true;

  // Second sunlit middle meadow hill (diagonal gentle clearing matching reference)
  const midCenterX = -1.2 + (z + 24) * -0.22;
  const midNorm =
    Math.pow((x - midCenterX) / 12.2, 2) + Math.pow((z + 25.8) / 10.8, 2);
  if (midNorm < 1.0) return true;

  // Far-left gentle meadow peek near distant ridge
  const farPeek =
    Math.pow((x + 19) / 10, 2) + Math.pow((z + 52) / 6.5, 2);
  if (farPeek < 1.0) return true;

  return false;
}

/**
 * Returns true if (x, z) is within the safe clearance radius of hero subjects
 * (characters, lone tree, footpath).
 */
export function isNearHeroSubject(x: number, z: number, minDist = 3.2): boolean {
  const pts = [
    HERO_LANDMARKS.loneTree,
    HERO_LANDMARKS.companion,
    HERO_LANDMARKS.gentlemanStart,
  ];
  for (const p of pts) {
    if (Math.hypot(x - p.x, z - p.z) < minDist) return true;
  }
  return false;
}

/**
 * Returns true if (x, z) is within the meadow pond or its mossy shoreline clearance.
 */
export function isNearPond(x: number, z: number, extraMargin = 1.6): boolean {
  const info = pondDistanceInfo(x, z);
  return info.dist < info.radius + extraMargin;
}

export interface DispersedPlacement {
  x: number;
  z: number;
  groundY: number;
  rotationY: number;
}

/**
 * Computes a natural wind-dispersed germination site when a tree dies and a new
 * generation sprouts (`generation >= 1`), so regrowing trees never pop back up on
 * the exact same fixed stump while always staying clear of the meadow, pond, and characters.
 */
export function computeGenerationSeedDispersal(
  baseX: number,
  baseZ: number,
  baseRotationY: number,
  plantId: number,
  generation: number,
  category: 'bush' | 'cypress' | 'smallTree' | 'appleTree' | 'willowTree' | 'sakuraTree',
  dispersalSeed = 202612,
): DispersedPlacement {
  if (generation <= 0) {
    return {
      x: baseX,
      z: baseZ,
      groundY: groundHeightAt(baseX, baseZ),
      rotationY: baseRotationY,
    };
  }

  const mixSeed =
    (((dispersalSeed * 1664525) ^ (plantId * 2246822519) ^ (generation * 3266489917)) >>> 0) || 1;
  const rand = mulberry32(mixSeed);
  const newRotY = rand() * Math.PI * 2;

  for (let attempt = 0; attempt < 18; attempt++) {
    const angle = rand() * Math.PI * 2;
    const isOrchardOrScenic =
      category === 'smallTree' ||
      category === 'appleTree' ||
      category === 'willowTree' ||
      category === 'sakuraTree';
    const minDist = isOrchardOrScenic ? 1.8 : 2.4;
    const maxDist = isOrchardOrScenic ? 5.6 : 7.8;
    const dist = minDist + rand() * (maxDist - minDist);
    const nx = baseX + Math.cos(angle) * dist;
    const nz = baseZ + Math.sin(angle) * dist;

    if (Math.abs(nx) > 54 || nz < -72 || nz > 20.5) continue;
    if (nz > 15.5 && Math.abs(nx) < 15.5) continue;
    if (isNearHeroSubject(nx, nz, 4.5)) continue;
    if (isNearPond(nx, nz, category === 'willowTree' ? 1.35 : 3.6)) continue;

    if (category === 'smallTree') {
      // Keep dispersed hillside saplings organically on the sunlit middle hill
      if (nx < -11.8 || nx > 12.2 || nz < -36.5 || nz > -18.5) continue;
    } else if (category === 'appleTree' || category === 'sakuraTree') {
      // Keep dispersed orchard & sakura saplings on sunlit slopes or meadow edges (clear of footpath)
      const onHill = nx >= -11.2 && nx <= 11.4 && nz >= -33.5 && nz <= -17.5;
      const onMeadowEdge = nx >= -11.5 && nx <= 14.5 && nz >= 3.2 && nz <= 13.0;
      if (!onHill && !onMeadowEdge) continue;
      if (nz > 10.0 && nz < 14.2 && nx > -8.2 && nx < 2.4) continue;
    } else if (category === 'willowTree') {
      // Keep dispersed willows along damp lower valley terraces & outer pond banks
      if (nx < -15.5 || nx > 16.5 || nz < -4.0 || nz > 14.0) continue;
      if (nz > 9.5 && nz < 14.4 && nx > -8.2 && nx < 3.6) continue;
    } else {
      if (isInsideOpenMeadow(nx, nz)) continue;
      if (
        category === 'cypress' &&
        Math.hypot(nx - HERO_LANDMARKS.signatureCypress.x, nz - HERO_LANDMARKS.signatureCypress.z) < 4.0
      ) {
        continue;
      }
    }

    return {
      x: nx,
      z: nz,
      groundY: groundHeightAt(nx, nz),
      rotationY: newRotY,
    };
  }

  return {
    x: baseX,
    z: baseZ,
    groundY: groundHeightAt(baseX, baseZ),
    rotationY: newRotY,
  };
}

/**
 * Generates placements for the puffy rounded watercolor bush domes, tall dark cypress spires,
 * small solitary meadow trees, footpath, and pond shore/lily props.
 * Core Year-1 framing uses `seed`, while newly growing multi-year recruitment trees use
 * `recruitmentSeed` so newly sprouting trees naturally appear in fresh random positions.
 */
/**
 * Lightweight O(1) 2D spatial hash grid for enforcing minimum plant-to-plant spacing
 * without string-key allocations or quadratic distance scans.
 */
class SpatialOccupancyGrid {
  private readonly invCell: number;
  private readonly buckets = new Map<number, Array<{ x: number; z: number; r: number }>>();

  constructor(cellSize: number) {
    this.invCell = 1 / Math.max(0.5, cellSize);
  }

  private key(cx: number, cz: number): number {
    return (cx + 4096) * 8192 + (cz + 4096);
  }

  insert(x: number, z: number, r: number): void {
    const cx = Math.floor(x * this.invCell);
    const cz = Math.floor(z * this.invCell);
    const k = this.key(cx, cz);
    let bucket = this.buckets.get(k);
    if (!bucket) {
      bucket = [];
      this.buckets.set(k, bucket);
    }
    bucket.push({ x, z, r });
  }

  isClear(x: number, z: number, minRadius: number, otherWeight = 1.0): boolean {
    const cx = Math.floor(x * this.invCell);
    const cz = Math.floor(z * this.invCell);
    const reach = Math.max(1, Math.ceil(minRadius * 2.2 * this.invCell));
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dz = -reach; dz <= reach; dz++) {
        const bucket = this.buckets.get(this.key(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          const minDist = minRadius + e.r * otherWeight;
          const ox = x - e.x;
          const oz = z - e.z;
          if (ox * ox + oz * oz < minDist * minDist) return false;
        }
      }
    }
    return true;
  }
}

/**
 * Smooth low-contrast ecological density wave in [0.42, 1.0] so groves breathe
 * naturally across the landscape without creating bare patches or dense blobs.
 */
function sampleEcologicalDensity(x: number, z: number, phase: number): number {
  const n1 =
    Math.sin(x * 0.045 + z * 0.028 + phase) *
    Math.cos(z * 0.041 - x * 0.022 + phase * 0.7);
  const n2 = Math.sin((x - z) * 0.024 + phase * 1.3) * 0.5;
  const norm = Math.max(0, Math.min(1, (n1 + n2 + 1.5) / 3.0));
  return 0.42 + 0.58 * norm;
}

export function generateLandscapePlacements(
  seed = 202604,
  recruitmentSeed?: number,
  options?: { isSoftwareGl?: boolean },
): {
  bushes: FoliagePlacement[];
  cypresses: CypressPlacement[];
  smallTrees: SmallTreePlacement[];
  appleTrees: AppleTreePlacement[];
  willowTrees: WillowTreePlacement[];
  sakuraTrees: SakuraTreePlacement[];
  seasonalFlowers: SeasonalFlowerPlacement[];
  footpathStones: Vec2[];
  pondProps: PondPropPlacement[];
} {
  const baseResult =
    activeTerrainPreset === 'highland'
      ? generateHighlandPlacements(seed, recruitmentSeed)
      : activeTerrainPreset === 'plains'
        ? generatePlainsPlacements(seed, recruitmentSeed)
        : generateValleyPlacements(seed, recruitmentSeed);

  return applyOuterAreaVistaAndCaps(baseResult, seed, options?.isSoftwareGl ?? false);
}

function generateValleyPlacements(
  seed = 202604,
  recruitmentSeed?: number,
): {
  bushes: FoliagePlacement[];
  cypresses: CypressPlacement[];
  smallTrees: SmallTreePlacement[];
  appleTrees: AppleTreePlacement[];
  willowTrees: WillowTreePlacement[];
  sakuraTrees: SakuraTreePlacement[];
  seasonalFlowers: SeasonalFlowerPlacement[];
  footpathStones: Vec2[];
  pondProps: PondPropPlacement[];
} {
  const rand = mulberry32(seed);
  const recruitRand = mulberry32((((recruitmentSeed ?? (seed + 7919)) >>> 0) || 1));
  const bushes: FoliagePlacement[] = [];
  const cypresses: CypressPlacement[] = [];

  // 1. Foreground corner framing dark bush clusters (rugged peaked & scalloped cloud archetypes)
  const fgClusters: Array<{ x: number; z: number; r: number; h: number; v: number }> = [
    { x: -16.2, z: 18.0, r: 3.4, h: 3.3, v: 2 },
    { x: -12.6, z: 18.8, r: 3.0, h: 2.8, v: 0 },
    { x: -9.5, z: 20.6, r: 2.6, h: 2.2, v: 1 },
    { x: -6.2, z: 22.8, r: 2.4, h: 1.75, v: 5 },
    { x: 6.8, z: 22.4, r: 2.6, h: 1.85, v: 5 },
    { x: 10.2, z: 20.2, r: 2.9, h: 2.6, v: 4 },
    { x: 13.4, z: 18.6, r: 3.3, h: 3.2, v: 2 },
    { x: 16.8, z: 17.6, r: 3.6, h: 3.5, v: 0 },
  ];
  const coreBushGrid = new SpatialOccupancyGrid(6);
  for (let i = 0; i < fgClusters.length; i++) {
    const c = fgClusters[i];
    const bx = c.x + (rand() - 0.5) * 0.5;
    const bz = c.z + (rand() - 0.5) * 0.4;
    bushes.push({
      x: bx,
      z: bz,
      scaleX: c.r * (0.94 + rand() * 0.18),
      scaleY: c.h * (0.92 + rand() * 0.16),
      scaleZ: c.r * (0.86 + rand() * 0.18),
      rotationY: rand() * Math.PI * 2,
      colorIndex: i % 2 === 0 ? 0 : 1,
      variant: c.v,
      isRecruitment: false,
    });
    coreBushGrid.insert(bx, bz, 1.3);
  }
  coreBushGrid.insert(5.5, -28.0, 1.1);
  coreBushGrid.insert(3.4, -27.2, 1.1);

  const sampleWoodlandBushes = (
    targetCount: number,
    rng: () => number,
    isRecruitment: boolean,
  ) => {
    const minRadius = isRecruitment ? 0.98 : 1.18;
    let placed = 0;
    const maxAttempts = targetCount * 7;
    for (let i = 0; i < maxAttempts && placed < targetCount; i++) {
      const x = (rng() - 0.5) * 116;
      const z = -74 + rng() * 94;

      // Exclude camera perch & sightline corridor
      if (z > 16.5 && Math.abs(x) < 15.5) continue;
      // Exclude sunlit open meadow clearings and the meadow pond shoreline & backdrop apron
      if (isInsideOpenMeadow(x, z)) continue;
      if (isNearHeroSubject(x, z, 4.5)) continue;
      if (isNearPond(x, z, 3.6)) continue;

      const distFromCenterZ = Math.abs(z + 4);
      if (distFromCenterZ > 32 && rng() < 0.25) continue;
      if (!coreBushGrid.isClear(x, z, minRadius)) continue;

      const isFarRidge = z < -42;
      const baseRadius = isFarRidge
        ? 2.4 + rng() * 2.1
        : 1.9 + rng() * 2.1;
      // Keep far-ridge silhouettes wider and more scalloped instead of giant tall balls
      const heightFactor = isFarRidge
        ? 0.62 + rng() * 0.34
        : 0.72 + rng() * 0.52;

      let colorIndex: number;
      let variant: number;
      if (z > 14) {
        colorIndex = rng() < 0.6 ? 0 : 1;
        variant = [0, 1, 2, 4][Math.floor(rng() * 4)];
      } else if (z > -20) {
        colorIndex = Math.floor(1 + rng() * 4);
        variant = Math.floor(rng() * 6);
      } else if (z > -46) {
        colorIndex = Math.floor(2 + rng() * 3);
        variant = [0, 1, 3, 4, 5][Math.floor(rng() * 5)];
      } else {
        colorIndex = rng() < 0.55 ? 5 : 4;
        // Favor undulating twin-crown, broad stepped, and 3-hump ridge hedges on the far skyline
        variant = [1, 3, 5, 5, 0][Math.floor(rng() * 5)];
      }

      bushes.push({
        x,
        z,
        scaleX: baseRadius * (0.92 + rng() * 0.32),
        scaleY: baseRadius * heightFactor,
        scaleZ: baseRadius * (0.82 + rng() * 0.28),
        rotationY: rng() * Math.PI * 2,
        colorIndex,
        variant,
        isRecruitment,
      });
      coreBushGrid.insert(x, z, minRadius);
      placed++;
    }
  };

  // 2A. Core Year-1 woodland foliage masses
  sampleWoodlandBushes(340, rand, false);

  // Add a small scalloped bush cluster on the right side of the middle sunlit meadow (like reference!)
  bushes.push(
    { x: 5.5, z: -28.0, scaleX: 2.2, scaleY: 1.9, scaleZ: 2.0, rotationY: 0.4, colorIndex: 2, variant: 1, isRecruitment: false },
    { x: 3.4, z: -27.2, scaleX: 1.5, scaleY: 1.25, scaleZ: 1.4, rotationY: 1.8, colorIndex: 3, variant: 5, isRecruitment: false },
  );

  // 2B. Multi-decade newly growing woodland recruitment sites (randomized fresh per session!)
  sampleWoodlandBushes(215, recruitRand, true);

  // 3. Tall slender dark cypress / poplar spires (3 hand-drawn curved variants)
  const heroCypresses: CypressPlacement[] = [
    // Iconic central-left dark spire rising tall behind the foreground clearing
    { x: HERO_LANDMARKS.signatureCypress.x, z: HERO_LANDMARKS.signatureCypress.z, height: 11.4, radius: 1.35, leanX: 0.015, leanZ: 0.01, colorIndex: 0, variant: 0, isRecruitment: false },
    // Foreground left & right framing sharp spires (tucked neatly at left & right edges)
    { x: -11.4, z: 16.8, height: 5.4, radius: 0.78, leanX: -0.02, leanZ: 0.01, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: -8.6, z: 18.2, height: 4.0, radius: 0.62, leanX: 0.01, leanZ: -0.01, colorIndex: 1, variant: 2, isRecruitment: false },
    { x: 10.8, z: 16.6, height: 5.6, radius: 0.82, leanX: 0.02, leanZ: 0.01, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: 14.2, z: 14.4, height: 9.2, radius: 1.18, leanX: -0.015, leanZ: 0.0, colorIndex: 0, variant: 2, isRecruitment: false },
    // Midground flanking spires framing the sunlit second hill
    { x: 9.5, z: -4.2, height: 10.4, radius: 1.28, leanX: 0.01, leanZ: 0.015, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: 13.2, z: -10.5, height: 9.0, radius: 1.15, leanX: -0.01, leanZ: 0.01, colorIndex: 1, variant: 0, isRecruitment: false },
    { x: -13.6, z: -7.5, height: 9.6, radius: 1.22, leanX: 0.02, leanZ: -0.01, colorIndex: 0, variant: 2, isRecruitment: false },
    { x: -11.2, z: -13.2, height: 8.5, radius: 1.08, leanX: -0.015, leanZ: 0.01, colorIndex: 1, variant: 1, isRecruitment: false },
    { x: -17.5, z: -15.0, height: 8.8, radius: 1.12, leanX: 0.01, leanZ: 0.0, colorIndex: 1, variant: 0, isRecruitment: false },
  ];
  cypresses.push(...heroCypresses);
  const coreCypressGrid = new SpatialOccupancyGrid(6);
  for (const hc of heroCypresses) {
    coreCypressGrid.insert(hc.x, hc.z, 1.6);
  }
  coreCypressGrid.insert(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z, 2.4);

  const sampleCypresses = (
    targetCount: number,
    farRidgeCut: number,
    rng: () => number,
    isRecruitment: boolean,
  ) => {
    let placed = 0;
    const maxAttempts = targetCount * 6;
    for (let i = 0; i < maxAttempts && placed < targetCount; i++) {
      const isFarRidge = placed < farRidgeCut;
      const x = isFarRidge ? (rng() - 0.5) * 104 : (rng() - 0.5) * 92;
      const z = isFarRidge ? -68 + rng() * 24 : -42 + rng() * 52;

      if (isInsideOpenMeadow(x, z)) continue;
      if (isNearPond(x, z, 1.8)) continue;
      if (z > 14 && Math.abs(x) < 16) continue;

      // Avoid crowding right next to hero signature cypress or existing cypresses
      if (Math.hypot(x - HERO_LANDMARKS.signatureCypress.x, z - HERO_LANDMARKS.signatureCypress.z) < 4.0) {
        continue;
      }
      if (!coreCypressGrid.isClear(x, z, 1.55)) continue;

      const height = isFarRidge ? 6.8 + rng() * 5.8 : 6.2 + rng() * 4.8;
      cypresses.push({
        x,
        z,
        height,
        radius: height * (0.115 + rng() * 0.025),
        leanX: (rng() - 0.5) * 0.04,
        leanZ: (rng() - 0.5) * 0.04,
        colorIndex: isFarRidge ? (rng() < 0.5 ? 2 : 1) : (rng() < 0.65 ? 0 : 1),
        variant: Math.floor(rng() * 3),
        isRecruitment,
      });
      coreCypressGrid.insert(x, z, 1.55);
      placed++;
    }
  };

  // 3A. Core Year-1 midground & horizon ridge cypresses
  sampleCypresses(66, 36, rand, false);
  // 3B. Multi-decade newly growing recruitment cypresses (randomized fresh per session!)
  sampleCypresses(36, 20, recruitRand, true);

  // 4. Small solitary trees scattered on the sunlit middle hill
  //    Indices 0..7 are present in Year 1; newly sprouting multi-year hillside saplings are sampled
  //    freshly using `recruitRand` with spacing checks so new trees never grow in fixed spots!
  const smallTrees: SmallTreePlacement[] = [
    { x: -1.8, z: -21.2, scale: 1.05, rotationY: 0.3, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: 1.4, z: -22.8, scale: 1.14, rotationY: 2.1, colorIndex: 1, variant: 2, isRecruitment: false },
    { x: 2.9, z: -20.6, scale: 0.78, rotationY: 4.0, colorIndex: 0, variant: 3, isRecruitment: false },
    { x: 6.4, z: -23.8, scale: 0.84, rotationY: 1.2, colorIndex: 1, variant: 1, isRecruitment: false },
    { x: 8.8, z: -28.6, scale: 1.28, rotationY: 3.4, colorIndex: 1, variant: 2, isRecruitment: false },
    { x: -4.2, z: -31.8, scale: 0.85, rotationY: 5.1, colorIndex: 0, variant: 3, isRecruitment: false },
    { x: -8.2, z: -33.2, scale: 0.62, rotationY: 0.9, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: -9.8, z: -36.0, scale: 0.58, rotationY: 2.7, colorIndex: 1, variant: 2, isRecruitment: false },
  ];

  // Randomly scatter 10 new multi-year hillside recruitment saplings across the sunlit middle meadow
  const accentBushSpots: ReadonlyArray<Vec2> = [
    { x: 5.5, z: -28.0 },
    { x: 3.4, z: -27.2 },
  ];
  const targetHillsideRecruits = 10;
  let hillAttempts = 0;
  while (smallTrees.length < 8 + targetHillsideRecruits && hillAttempts < 240) {
    hillAttempts++;
    const rz = -35.8 + recruitRand() * 17.0; // -35.8 .. -18.8 across the sunlit slope
    const slopeCenterX = -1.0 + (rz + 24) * -0.22;
    const rx = slopeCenterX + (recruitRand() - 0.5) * 21.5;

    if (rx < -11.8 || rx > 12.2) continue;
    if (isNearHeroSubject(rx, rz, 4.5) || isNearPond(rx, rz, 3.6)) continue;

    let tooClose = false;
    for (const existing of smallTrees) {
      if (Math.hypot(rx - existing.x, rz - existing.z) < 2.65) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    for (const ab of accentBushSpots) {
      if (Math.hypot(rx - ab.x, rz - ab.z) < 2.7) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    smallTrees.push({
      x: rx,
      z: rz,
      scale: 0.72 + recruitRand() * 0.44,
      rotationY: recruitRand() * Math.PI * 2,
      colorIndex: recruitRand() < 0.5 ? 0 : 1,
      variant: (Math.floor(recruitRand() * 3) + 1) as 1 | 2 | 3,
      isRecruitment: true,
    });
  }

  // 5. Dotted pebble footpath across the sunlit foreground meadow
  const footpathStones: Vec2[] = [];
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const fx = -7.6 + t * 9.0;
    const fz = 13.4 - t * 2.6 + Math.sin(t * Math.PI * 1.4) * 0.45;
    footpathStones.push({ x: fx, z: fz });
  }

  // 6. Storybook pond shoreline mossy stones, graceful ink reeds, floating lily pads & cream blossoms
  const pondProps: PondPropPlacement[] = [];

  // Hand-curated natural stone clusters nestled along the mossy pond banks (no uniform bead rings!)
  const stoneAngles = [
    { a: -2.45, rMult: 1.03, scale: 0.96 },
    { a: -2.28, rMult: 1.11, scale: 0.58 },
    { a: -1.15, rMult: 1.04, scale: 1.08 },
    { a: -0.96, rMult: 1.09, scale: 0.64 },
    { a: -0.18, rMult: 1.05, scale: 0.92 },
    { a: 0.04, rMult: 1.12, scale: 0.52 },
    { a: 1.08, rMult: 1.06, scale: 0.86 },
    { a: 1.24, rMult: 1.13, scale: 0.48 },
    { a: 2.68, rMult: 1.05, scale: 0.78 },
  ];
  for (const s of stoneAngles) {
    const rad = pondRadiusAtAngle(s.a) * s.rMult;
    const pt = pondLocalToWorld(Math.cos(s.a) * rad, Math.sin(s.a) * rad);
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: s.scale,
      rotationY: rand() * Math.PI * 2,
      kind: 'stone',
    });
  }

  // Graceful reed clusters tucked asymmetrically into 4 natural shoreline pockets (never a uniform row)
  const reedClusters = [
    // Back-left cluster beside mossy stones
    { a: -2.62, rMult: 1.05, scale: 1.02 },
    { a: -2.50, rMult: 1.10, scale: 0.72 },
    // Far-back-left rush pocket
    { a: -1.78, rMult: 1.06, scale: 0.94 },
    { a: -1.66, rMult: 1.11, scale: 0.64 },
    // Far-right lush reed clump
    { a: -0.54, rMult: 1.05, scale: 1.12 },
    { a: -0.40, rMult: 1.09, scale: 0.82 },
    { a: -0.28, rMult: 1.13, scale: 0.58 },
    // Delicate near-left accent tuft
    { a: 2.86, rMult: 1.06, scale: 0.74 },
  ];
  for (const rc of reedClusters) {
    const rad = pondRadiusAtAngle(rc.a) * rc.rMult;
    const pt = pondLocalToWorld(Math.cos(rc.a) * rad, Math.sin(rc.a) * rad);
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: rc.scale,
      rotationY: rand() * Math.PI * 2,
      kind: 'reed',
    });
  }

  // Floating notched watercolor lily pads grouped organically in 3 serene pond pockets
  const lilySpecs = [
    // Back-left cluster
    { a: -2.15, frac: 0.54, scale: 1.05, blossom: true },
    { a: -2.42, frac: 0.44, scale: 0.78, blossom: false },
    { a: -1.86, frac: 0.62, scale: 0.88, blossom: false },
    // Mid-right cluster
    { a: -0.45, frac: 0.52, scale: 1.12, blossom: true },
    { a: -0.18, frac: 0.41, scale: 0.74, blossom: false },
    { a: -0.68, frac: 0.64, scale: 0.84, blossom: false },
    // Front-left subtle pair
    { a: 1.85, frac: 0.48, scale: 0.94, blossom: true },
    { a: 2.18, frac: 0.58, scale: 0.68, blossom: false },
  ];
  for (const lp of lilySpecs) {
    const rad = pondRadiusAtAngle(lp.a) * lp.frac;
    const pt = pondLocalToWorld(Math.cos(lp.a) * rad, Math.sin(lp.a) * rad);
    const rot = rand() * Math.PI * 2;
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: lp.scale,
      rotationY: rot,
      kind: 'lilypad',
    });
    if (lp.blossom) {
      pondProps.push({
        x: pt.x + Math.cos(rot + 1.2) * 0.08,
        z: pt.z + Math.sin(rot + 1.2) * 0.08,
        scale: lp.scale * 0.88,
        rotationY: rand() * Math.PI * 2,
        kind: 'blossom',
      });
    }
  }

  // 7. Sunlit Storybook Apple Orchard Trees (prominent foreground clearing trees + sunlit middle-hill orchard
  //    + randomized multi-year recruitment apple saplings seeded by `recruitmentSeed`)
  const appleTrees: AppleTreePlacement[] = [
    // Prominent foreground sunlit meadow apple trees (clear of footpath, lone tree, and pond)
    { x: -6.1, z: 9.0, scale: 1.24, rotationY: 0.45, variant: 0, isRecruitment: false },
    { x: -2.8, z: 6.3, scale: 1.12, rotationY: 2.35, variant: 1, isRecruitment: false },
    { x: -9.0, z: 11.2, scale: 1.16, rotationY: 4.10, variant: 2, isRecruitment: false },
    { x: 5.4, z: 5.2, scale: 1.14, rotationY: 1.45, variant: 0, isRecruitment: false },
    // Sunlit middle-hill orchard trees (blossoming & fruiting visibly across the second slope)
    { x: -5.4, z: -21.4, scale: 1.18, rotationY: 3.15, variant: 1, isRecruitment: false },
    { x: -0.2, z: -24.6, scale: 1.12, rotationY: 5.05, variant: 2, isRecruitment: false },
    { x: 4.5, z: -21.8, scale: 1.08, rotationY: 0.92, variant: 0, isRecruitment: false },
  ];

  // Sample 5 randomized multi-year recruitment apple saplings across the sunlit orchard hillside
  const targetAppleRecruits = 5;
  let appleAttempts = 0;
  while (appleTrees.length < 7 + targetAppleRecruits && appleAttempts < 180) {
    appleAttempts++;
    const rz = -32.2 + recruitRand() * 13.8; // -32.2 .. -18.4 on the sunlit orchard slope
    const slopeCenterX = -1.0 + (rz + 24) * -0.22;
    const rx = slopeCenterX + (recruitRand() - 0.5) * 19.0;

    if (rx < -10.8 || rx > 10.8) continue;
    if (isNearHeroSubject(rx, rz, 4.5) || isNearPond(rx, rz, 3.6)) continue;

    let tooClose = false;
    for (const existing of appleTrees) {
      if (Math.hypot(rx - existing.x, rz - existing.z) < 3.0) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    for (const existing of smallTrees) {
      if (Math.hypot(rx - existing.x, rz - existing.z) < 2.65) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    for (const ab of accentBushSpots) {
      if (Math.hypot(rx - ab.x, rz - ab.z) < 2.8) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    appleTrees.push({
      x: rx,
      z: rz,
      scale: 0.92 + recruitRand() * 0.34,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 3),
      isRecruitment: true,
    });
  }

  // 8. Graceful Weeping Willows (垂柳) framing the meadow pond banks & damp valley swales
  const willowTrees: WillowTreePlacement[] = [
    // Iconic pond-bank weeping willows arching gently toward the water mirror
    { x: 11.4, z: 7.1, scale: 1.24, rotationY: 2.45, variant: 0, isRecruitment: false },
    { x: 5.2, z: 7.9, scale: 1.06, rotationY: 0.68, variant: 1, isRecruitment: false },
    // Damp valley hollow & lower bank willows
    { x: -11.4, z: 7.6, scale: 1.18, rotationY: 4.05, variant: 0, isRecruitment: false },
    { x: 13.8, z: 3.4, scale: 1.20, rotationY: 1.55, variant: 1, isRecruitment: false },
  ];

  // Sample 3 multi-year recruitment willows along lower valley damp edges
  let willowAttempts = 0;
  while (willowTrees.length < 7 && willowAttempts < 120) {
    willowAttempts++;
    const wx = -14.5 + recruitRand() * 30.0;
    const wz = -2.5 + recruitRand() * 14.5;
    if (isNearHeroSubject(wx, wz, 4.2) || isNearPond(wx, wz, 1.45)) continue;
    if (wz > 9.6 && wz < 14.4 && wx > -8.5 && wx < 3.6) continue;
    let crowd = false;
    for (const w of willowTrees) {
      if (Math.hypot(wx - w.x, wz - w.z) < 3.8) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const a of appleTrees) {
      if (Math.hypot(wx - a.x, wz - a.z) < 3.0) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    willowTrees.push({
      x: wx,
      z: wz,
      scale: 0.94 + recruitRand() * 0.30,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 2),
      isRecruitment: true,
    });
  }

  // 9. Mountain Sakura / Cherry Blossom Trees (山樱树) on sunlit meadow terraces & scenic slopes
  const sakuraTrees: SakuraTreePlacement[] = [
    // Prominent foreground & midground meadow sakura trees
    { x: -8.2, z: 5.2, scale: 1.26, rotationY: 0.92, variant: 0, isRecruitment: false },
    { x: 13.2, z: 11.2, scale: 1.18, rotationY: 3.18, variant: 1, isRecruitment: false },
    { x: 1.5, z: 4.2, scale: 1.14, rotationY: 5.05, variant: 0, isRecruitment: false },
    // Sunlit middle-hill sakura trees (pink spring clouds & coral-crimson autumn accent!)
    { x: -3.2, z: -18.8, scale: 1.22, rotationY: 1.82, variant: 1, isRecruitment: false },
    { x: 6.8, z: -19.6, scale: 1.16, rotationY: 4.35, variant: 0, isRecruitment: false },
  ];

  // Sample 3 multi-year recruitment sakura saplings across sunlit slopes
  let sakuraAttempts = 0;
  while (sakuraTrees.length < 8 && sakuraAttempts < 140) {
    sakuraAttempts++;
    const sz = -31.5 + recruitRand() * 14.0;
    const slopeCenterX = -1.0 + (sz + 24) * -0.22;
    const sx = slopeCenterX + (recruitRand() - 0.5) * 19.5;
    if (sx < -11.2 || sx > 11.4) continue;
    if (isNearHeroSubject(sx, sz, 4.5) || isNearPond(sx, sz, 3.6)) continue;
    let crowd = false;
    for (const s of sakuraTrees) {
      if (Math.hypot(sx - s.x, sz - s.z) < 3.4) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const a of appleTrees) {
      if (Math.hypot(sx - a.x, sz - a.z) < 2.8) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const sm of smallTrees) {
      if (Math.hypot(sx - sm.x, sz - sm.z) < 2.6) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    sakuraTrees.push({
      x: sx,
      z: sz,
      scale: 0.94 + recruitRand() * 0.30,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 2),
      isRecruitment: true,
    });
  }

  // 10. Seasonal Meadow Wildflowers (春油菜/樱草 · 夏雏菊/风铃草 · 秋波斯菊/秋菊 · 冬雪滴花/寒梅簇)
  //     Clustered organically in sunlit drifts across the foreground meadow, footpath edges,
  //     pond terrace, and sunny middle hillside (never inside pond water or under footpath stones).
  const seasonalFlowers: SeasonalFlowerPlacement[] = [];
  const flowerRand = mulberry32(((seed ^ 0x51a9f3) >>> 0) || 1);

  const isTooCloseToFootpath = (fx: number, fz: number): boolean => {
    for (let i = 0; i < footpathStones.length; i++) {
      if (Math.hypot(fx - footpathStones[i].x, fz - footpathStones[i].z) < 0.68) {
        return true;
      }
    }
    return false;
  };

  const addFlowerDrifts = (
    species: SeasonalFlowerSpecies,
    anchors: ReadonlyArray<{ x: number; z: number; count: number; spread: number; scaleBoost?: number }>,
  ) => {
    for (const anchor of anchors) {
      let placed = 0;
      let tries = 0;
      const boost = anchor.scaleBoost ?? 1.0;
      while (placed < anchor.count && tries < anchor.count * 6) {
        tries++;
        const ang = flowerRand() * Math.PI * 2;
        const rad = Math.sqrt(flowerRand()) * anchor.spread;
        const fx = anchor.x + Math.cos(ang) * rad;
        const fz = anchor.z + Math.sin(ang) * rad * 0.84;

        if (isNearPond(fx, fz, 0.42)) continue;
        if (isTooCloseToFootpath(fx, fz)) continue;
        if (Math.hypot(fx - HERO_LANDMARKS.loneTree.x, fz - HERO_LANDMARKS.loneTree.z) < 0.85) continue;

        seasonalFlowers.push({
          x: fx,
          z: fz,
          scale: (0.78 + flowerRand() * 0.56) * boost,
          rotationY: flowerRand() * Math.PI * 2,
          species,
          colorVariant: Math.floor(flowerRand() * 3),
          phenologyOffsetDays: (flowerRand() - 0.5) * 18,
        });
        placed++;
      }
    }
  };

  // Spring drifts: golden rapeseed & blush primrose ribbons sweeping across foreground meadow & sunlit hillside!
  addFlowerDrifts('springRapeseed', [
    { x: -4.8, z: 11.4, count: 14, spread: 2.9 },
    { x: 1.6, z: 12.2, count: 12, spread: 2.5 },
    { x: 5.4, z: 13.0, count: 10, spread: 2.4 },
    { x: -7.8, z: 6.4, count: 11, spread: 2.6 },
    { x: 11.8, z: 12.6, count: 9, spread: 2.3 },
    // Sweeping sunlit mountain slope spring floral ribbons (clearly visible from 绘本构图 & 林谷俯瞰)
    { x: -2.2, z: -17.8, count: 22, spread: 4.8, scaleBoost: 1.42 },
    { x: 4.4, z: -21.5, count: 20, spread: 5.0, scaleBoost: 1.48 },
    { x: -6.8, z: -25.6, count: 22, spread: 5.2, scaleBoost: 1.54 },
    { x: 0.8, z: -30.4, count: 20, spread: 5.6, scaleBoost: 1.62 },
  ]);

  // Summer drifts: bright white daisies & violet-blue bellflowers dotting meadow, pond bank & sunlit emerald hillside!
  addFlowerDrifts('summerDaisyBell', [
    { x: -2.4, z: 10.2, count: 14, spread: 2.8 },
    { x: 3.8, z: 11.6, count: 13, spread: 2.5 },
    { x: -7.4, z: 13.6, count: 11, spread: 2.4 },
    { x: 5.6, z: 8.6, count: 10, spread: 2.0 },
    { x: 11.8, z: 9.2, count: 9, spread: 2.2 },
    // Sunlit emerald hillside summer daisy & bellflower ribbons
    { x: 2.6, z: -18.8, count: 22, spread: 4.8, scaleBoost: 1.44 },
    { x: -4.8, z: -22.6, count: 20, spread: 5.0, scaleBoost: 1.50 },
    { x: 6.2, z: -26.8, count: 18, spread: 4.8, scaleBoost: 1.56 },
    { x: -1.8, z: -31.2, count: 20, spread: 5.5, scaleBoost: 1.62 },
  ]);

  // Autumn drifts: warm rosy-magenta cosmos & golden-orange marigolds carpeting golden-ochre hillside & meadow!
  addFlowerDrifts('autumnCosmos', [
    { x: -5.6, z: 12.4, count: 13, spread: 2.8 },
    { x: 0.8, z: 9.6, count: 12, spread: 2.6 },
    { x: 4.8, z: 13.6, count: 11, spread: 2.4 },
    { x: -8.6, z: 9.4, count: 10, spread: 2.5 },
    { x: 12.4, z: 11.8, count: 10, spread: 2.4 },
    // Sweeping sunlit autumn cosmos & marigold ribbons across the golden mountain slope
    { x: -3.6, z: -18.4, count: 24, spread: 5.0, scaleBoost: 1.46 },
    { x: 4.8, z: -22.4, count: 22, spread: 5.2, scaleBoost: 1.52 },
    { x: -6.2, z: -27.2, count: 20, spread: 5.2, scaleBoost: 1.58 },
    { x: 1.2, z: -31.6, count: 20, spread: 5.5, scaleBoost: 1.64 },
  ]);

  // Winter drifts: resilient pearl-white snowdrops & honey-gold wintersweet nestled near stones, roots & frosty slopes
  addFlowerDrifts('winterSnowdrop', [
    { x: 4.5, z: 10.6, count: 10, spread: 1.9 },
    { x: 11.4, z: 8.2, count: 9, spread: 1.8 },
    { x: -4.6, z: 9.6, count: 9, spread: 2.2 },
    { x: 0.4, z: 13.2, count: 10, spread: 2.3 },
    { x: -7.4, z: 11.8, count: 8, spread: 2.0 },
    // Quieter frosty hillside clusters of snowdrops & wintersweet tucked beside slope trees
    { x: -1.6, z: -19.8, count: 14, spread: 4.2, scaleBoost: 1.38 },
    { x: 4.6, z: -24.2, count: 12, spread: 4.4, scaleBoost: 1.44 },
    { x: -5.4, z: -29.4, count: 12, spread: 4.6, scaleBoost: 1.48 },
  ]);

  return {
    bushes,
    cypresses,
    smallTrees,
    appleTrees,
    willowTrees,
    sakuraTrees,
    seasonalFlowers,
    footpathStones,
    pondProps,
  };
}

/**
 * Curated storybook placement solver for the `highland` (`湖畔梯岭`) terrain:
 * - Left-center crescent alpine mirror lake ringed by weeping willows, reeds & mossy boulders
 * - Sunlit eastern promontory with curved pebble causeway overlooking the lake
 * - Three sweeping midground grass terraces dotted with mountain sakura, orchard apples & wildflowers
 * - Towering twin alpine pine & cypress crag ridges framing a bright central mountain pass
 */
function generateHighlandPlacements(
  seed: number,
  recruitmentSeed?: number,
): {
  bushes: FoliagePlacement[];
  cypresses: CypressPlacement[];
  smallTrees: SmallTreePlacement[];
  appleTrees: AppleTreePlacement[];
  willowTrees: WillowTreePlacement[];
  sakuraTrees: SakuraTreePlacement[];
  seasonalFlowers: SeasonalFlowerPlacement[];
  footpathStones: Vec2[];
  pondProps: PondPropPlacement[];
} {
  const rand = mulberry32(((seed ^ 0x3c91a7) >>> 0) || 1);
  const recruitRand = mulberry32((((recruitmentSeed ?? (seed + 15817)) ^ 0x4b12d) >>> 0) || 1);
  const bushes: FoliagePlacement[] = [];
  const cypresses: CypressPlacement[] = [];

  // 1. Foreground flanking highland bush clusters framing the lake cove & eastern terrace
  const fgClusters: Array<{ x: number; z: number; r: number; h: number; v: number }> = [
    { x: -17.5, z: 16.4, r: 3.5, h: 3.1, v: 2 },
    { x: -13.8, z: 18.2, r: 3.0, h: 2.5, v: 0 },
    { x: -9.8, z: 20.6, r: 2.5, h: 2.0, v: 1 },
    { x: 9.2, z: 20.4, r: 2.8, h: 2.3, v: 4 },
    { x: 13.8, z: 18.2, r: 3.4, h: 3.1, v: 2 },
    { x: 17.6, z: 15.8, r: 3.6, h: 3.4, v: 0 },
  ];
  const coreBushGrid = new SpatialOccupancyGrid(6);
  for (let i = 0; i < fgClusters.length; i++) {
    const c = fgClusters[i];
    const bx = c.x + (rand() - 0.5) * 0.5;
    const bz = c.z + (rand() - 0.5) * 0.4;
    bushes.push({
      x: bx,
      z: bz,
      scaleX: c.r * (0.94 + rand() * 0.18),
      scaleY: c.h * (0.92 + rand() * 0.16),
      scaleZ: c.r * (0.86 + rand() * 0.18),
      rotationY: rand() * Math.PI * 2,
      colorIndex: i % 2 === 0 ? 0 : 1,
      variant: c.v,
      isRecruitment: false,
    });
    coreBushGrid.insert(bx, bz, 1.3);
  }

  // 2. Woodland foliage masses clothing the western pine ridge, eastern bluff & twin alpine shoulders
  const sampleHighlandBushes = (
    targetCount: number,
    rng: () => number,
    isRecruitment: boolean,
  ) => {
    const minRadius = isRecruitment ? 0.98 : 1.18;
    let placed = 0;
    const maxAttempts = targetCount * 7;
    for (let i = 0; i < maxAttempts && placed < targetCount; i++) {
      const x = (rng() - 0.5) * 116;
      const z = -74 + rng() * 94;

      if (z > 16.0 && Math.abs(x) < 15.5) continue;
      if (isInsideOpenMeadow(x, z)) continue;
      if (isNearHeroSubject(x, z, 4.4)) continue;
      if (isNearPond(x, z, 3.2)) continue;
      // Keep the central terraced sightline behind the lake & Hero Lone Tree open so curved limestone terraces shine
      if (z > -8.0 && z < 7.0 && x > -6.5 && x < 5.5) continue;
      // Leave dramatic rocky crag peaks lightly wooded rather than smothering the summits
      if (groundHeightAt(x, z) > 22.5 && rng() < 0.55) continue;
      if (!coreBushGrid.isClear(x, z, minRadius)) continue;

      const isFarPeak = z < -42;
      const baseRadius = isFarPeak ? 2.2 + rng() * 1.9 : 1.85 + rng() * 2.0;
      const heightFactor = isFarPeak ? 0.58 + rng() * 0.34 : 0.72 + rng() * 0.48;
      const colorIndex = isFarPeak
        ? rng() < 0.55
          ? 5
          : 4
        : z > 12
          ? rng() < 0.55
            ? 0
            : 1
          : Math.floor(1 + rng() * 4);
      const variant = isFarPeak
        ? [1, 3, 5, 5, 0][Math.floor(rng() * 5)]
        : Math.floor(rng() * 6);

      bushes.push({
        x,
        z,
        scaleX: baseRadius * (0.92 + rng() * 0.32),
        scaleY: baseRadius * heightFactor,
        scaleZ: baseRadius * (0.82 + rng() * 0.28),
        rotationY: rng() * Math.PI * 2,
        colorIndex,
        variant,
        isRecruitment,
      });
      coreBushGrid.insert(x, z, minRadius);
      placed++;
    }
  };
  sampleHighlandBushes(310, rand, false);
  sampleHighlandBushes(190, recruitRand, true);

  // 3. Tall Alpine Cypress Spires accentuating the eastern rocky bluff & soaring twin skyline peaks
  const heroCypresses: CypressPlacement[] = [
    // Iconic eastern bluff spire crowning the terrace overlook
    { x: HERO_LANDMARKS.signatureCypress.x, z: HERO_LANDMARKS.signatureCypress.z, height: 11.8, radius: 1.38, leanX: -0.015, leanZ: 0.01, colorIndex: 0, variant: 0, isRecruitment: false },
    { x: 14.4, z: -7.6, height: 10.8, radius: 1.28, leanX: 0.012, leanZ: 0.01, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: 17.8, z: -2.4, height: 9.6, radius: 1.15, leanX: -0.01, leanZ: 0.01, colorIndex: 1, variant: 2, isRecruitment: false },
    { x: 14.8, z: 14.2, height: 8.6, radius: 1.08, leanX: -0.015, leanZ: 0.0, colorIndex: 0, variant: 1, isRecruitment: false },
    // Western alpine pine promontory behind the crescent lake
    { x: -16.8, z: 2.2, height: 10.6, radius: 1.24, leanX: 0.018, leanZ: -0.01, colorIndex: 0, variant: 2, isRecruitment: false },
    { x: -15.4, z: -8.8, height: 11.2, radius: 1.30, leanX: -0.012, leanZ: 0.01, colorIndex: 0, variant: 0, isRecruitment: false },
    { x: -19.2, z: -15.6, height: 10.2, radius: 1.22, leanX: 0.01, leanZ: 0.0, colorIndex: 1, variant: 1, isRecruitment: false },
    { x: -14.2, z: 16.4, height: 6.4, radius: 0.88, leanX: 0.015, leanZ: 0.01, colorIndex: 0, variant: 1, isRecruitment: false },
    // Twin mountain pass sentinel spires framing the distant V-saddle
    { x: -13.6, z: -34.5, height: 11.4, radius: 1.32, leanX: 0.01, leanZ: 0.01, colorIndex: 1, variant: 0, isRecruitment: false },
    { x: 13.4, z: -36.0, height: 11.8, radius: 1.36, leanX: -0.01, leanZ: 0.01, colorIndex: 1, variant: 2, isRecruitment: false },
  ];
  cypresses.push(...heroCypresses);
  const coreCypressGrid = new SpatialOccupancyGrid(6);
  for (const hc of heroCypresses) {
    coreCypressGrid.insert(hc.x, hc.z, 1.6);
  }
  coreCypressGrid.insert(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z, 2.4);

  const sampleHighlandCypresses = (
    targetCount: number,
    farRidgeCut: number,
    rng: () => number,
    isRecruitment: boolean,
  ) => {
    let placed = 0;
    const maxAttempts = targetCount * 6;
    for (let i = 0; i < maxAttempts && placed < targetCount; i++) {
      const isFarRidge = placed < farRidgeCut;
      const x = isFarRidge ? (rng() - 0.5) * 102 : (rng() - 0.5) * 90;
      const z = isFarRidge ? -70 + rng() * 26 : -44 + rng() * 52;

      if (isInsideOpenMeadow(x, z)) continue;
      if (isNearPond(x, z, 2.0)) continue;
      if (z > 14 && Math.abs(x) < 16) continue;
      if (Math.hypot(x - HERO_LANDMARKS.signatureCypress.x, z - HERO_LANDMARKS.signatureCypress.z) < 4.0) {
        continue;
      }
      if (!coreCypressGrid.isClear(x, z, 1.55)) continue;

      const height = isFarRidge ? 7.4 + rng() * 6.2 : 6.6 + rng() * 5.2;
      cypresses.push({
        x,
        z,
        height,
        radius: height * (0.112 + rng() * 0.024),
        leanX: (rng() - 0.5) * 0.04,
        leanZ: (rng() - 0.5) * 0.04,
        colorIndex: isFarRidge ? (rng() < 0.5 ? 2 : 1) : rng() < 0.65 ? 0 : 1,
        variant: Math.floor(rng() * 3),
        isRecruitment,
      });
      coreCypressGrid.insert(x, z, 1.55);
      placed++;
    }
  };
  sampleHighlandCypresses(72, 40, rand, false);
  sampleHighlandCypresses(36, 20, recruitRand, true);

  // 4. Solitary deciduous terrace trees dotting the stepped highland ledges & pass approach
  const smallTrees: SmallTreePlacement[] = [
    { x: -7.2, z: -13.4, scale: 1.06, rotationY: 0.6, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: 4.8, z: -12.6, scale: 1.12, rotationY: 2.2, colorIndex: 1, variant: 2, isRecruitment: false },
    { x: -3.2, z: -20.8, scale: 0.94, rotationY: 3.8, colorIndex: 0, variant: 3, isRecruitment: false },
    { x: 6.2, z: -21.4, scale: 1.18, rotationY: 1.1, colorIndex: 1, variant: 1, isRecruitment: false },
    { x: -8.6, z: -25.2, scale: 1.04, rotationY: 4.5, colorIndex: 0, variant: 2, isRecruitment: false },
    { x: 1.8, z: -29.2, scale: 0.92, rotationY: 5.2, colorIndex: 1, variant: 3, isRecruitment: false },
    { x: -5.4, z: -34.2, scale: 0.84, rotationY: 0.9, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: 7.4, z: -31.8, scale: 0.88, rotationY: 2.8, colorIndex: 1, variant: 2, isRecruitment: false },
  ];
  let hillAttempts = 0;
  while (smallTrees.length < 18 && hillAttempts < 240) {
    hillAttempts++;
    const rz = -36.5 + recruitRand() * 24.0;
    const rx = -10.8 + recruitRand() * 22.0;
    if (isNearHeroSubject(rx, rz, 4.5) || isNearPond(rx, rz, 3.6)) continue;
    let tooClose = false;
    for (const existing of smallTrees) {
      if (Math.hypot(rx - existing.x, rz - existing.z) < 2.8) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    smallTrees.push({
      x: rx,
      z: rz,
      scale: 0.74 + recruitRand() * 0.42,
      rotationY: recruitRand() * Math.PI * 2,
      colorIndex: recruitRand() < 0.5 ? 0 : 1,
      variant: (Math.floor(recruitRand() * 3) + 1) as 1 | 2 | 3,
      isRecruitment: true,
    });
  }

  // 5. Curved pebble footpath winding across the sunlit eastern lakeside promontory
  const footpathStones: Vec2[] = [];
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const fx = 0.6 + t * 9.8;
    const fz = 13.8 - t * 3.8 + Math.sin(t * Math.PI * 1.25) * 0.65;
    footpathStones.push({ x: fx, z: fz });
  }

  // 6. Crescent alpine lake shoreline mossy boulders, graceful reeds & floating lily pads
  const pondProps: PondPropPlacement[] = [];
  const stoneAngles = [
    { a: -2.65, rMult: 1.03, scale: 1.08 },
    { a: -2.42, rMult: 1.11, scale: 0.68 },
    { a: -1.45, rMult: 1.04, scale: 1.16 },
    { a: -1.24, rMult: 1.10, scale: 0.66 },
    { a: -0.35, rMult: 1.05, scale: 0.98 },
    { a: -0.12, rMult: 1.12, scale: 0.56 },
    { a: 0.92, rMult: 1.05, scale: 0.94 },
    { a: 1.14, rMult: 1.13, scale: 0.54 },
    { a: 2.45, rMult: 1.05, scale: 0.88 },
  ];
  for (const s of stoneAngles) {
    const rad = pondRadiusAtAngle(s.a) * s.rMult;
    const pt = pondLocalToWorld(Math.cos(s.a) * rad, Math.sin(s.a) * rad);
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: s.scale,
      rotationY: rand() * Math.PI * 2,
      kind: 'stone',
    });
  }

  const reedClusters = [
    { a: -2.85, rMult: 1.05, scale: 1.06 },
    { a: -2.72, rMult: 1.10, scale: 0.74 },
    { a: -1.92, rMult: 1.06, scale: 0.98 },
    { a: -1.78, rMult: 1.11, scale: 0.68 },
    { a: -0.68, rMult: 1.05, scale: 1.12 },
    { a: -0.52, rMult: 1.09, scale: 0.82 },
    { a: 1.48, rMult: 1.05, scale: 0.92 },
    { a: 1.66, rMult: 1.10, scale: 0.64 },
  ];
  for (const rc of reedClusters) {
    const rad = pondRadiusAtAngle(rc.a) * rc.rMult;
    const pt = pondLocalToWorld(Math.cos(rc.a) * rad, Math.sin(rc.a) * rad);
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: rc.scale,
      rotationY: rand() * Math.PI * 2,
      kind: 'reed',
    });
  }

  const lilySpecs = [
    { a: -2.18, frac: 0.52, scale: 1.08, blossom: true },
    { a: -2.45, frac: 0.44, scale: 0.80, blossom: false },
    { a: -1.88, frac: 0.60, scale: 0.90, blossom: false },
    { a: -0.42, frac: 0.50, scale: 1.14, blossom: true },
    { a: -0.15, frac: 0.42, scale: 0.76, blossom: false },
    { a: -0.72, frac: 0.62, scale: 0.86, blossom: false },
    { a: 1.92, frac: 0.48, scale: 0.96, blossom: true },
    { a: 2.24, frac: 0.58, scale: 0.70, blossom: false },
  ];
  for (const lp of lilySpecs) {
    const rad = pondRadiusAtAngle(lp.a) * lp.frac;
    const pt = pondLocalToWorld(Math.cos(lp.a) * rad, Math.sin(lp.a) * rad);
    const rot = rand() * Math.PI * 2;
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: lp.scale,
      rotationY: rot,
      kind: 'lilypad',
    });
    if (lp.blossom) {
      pondProps.push({
        x: pt.x + Math.cos(rot + 1.2) * 0.08,
        z: pt.z + Math.sin(rot + 1.2) * 0.08,
        scale: lp.scale * 0.88,
        rotationY: rand() * Math.PI * 2,
        kind: 'blossom',
      });
    }
  }

  // 7. Highland Terraced Apple Orchard Trees (eastern promontory + stepped central terraces)
  const appleTrees: AppleTreePlacement[] = [
    { x: 6.4, z: 7.4, scale: 1.22, rotationY: 0.55, variant: 0, isRecruitment: false },
    { x: 10.6, z: 5.2, scale: 1.16, rotationY: 2.25, variant: 1, isRecruitment: false },
    { x: 2.4, z: 5.8, scale: 1.10, rotationY: 4.15, variant: 2, isRecruitment: false },
    { x: 11.4, z: 12.2, scale: 1.12, rotationY: 1.35, variant: 0, isRecruitment: false },
    // Stepped midground highland terrace orchard
    { x: -4.6, z: -15.4, scale: 1.18, rotationY: 3.05, variant: 1, isRecruitment: false },
    { x: 1.4, z: -18.8, scale: 1.14, rotationY: 5.15, variant: 2, isRecruitment: false },
    { x: -0.8, z: -26.2, scale: 1.10, rotationY: 0.85, variant: 0, isRecruitment: false },
  ];
  let appleAttempts = 0;
  while (appleTrees.length < 12 && appleAttempts < 180) {
    appleAttempts++;
    const rz = -33.5 + recruitRand() * 19.0;
    const rx = -10.5 + recruitRand() * 21.0;
    if (isNearHeroSubject(rx, rz, 4.5) || isNearPond(rx, rz, 3.6)) continue;
    let tooClose = false;
    for (const existing of appleTrees) {
      if (Math.hypot(rx - existing.x, rz - existing.z) < 3.0) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    for (const sm of smallTrees) {
      if (Math.hypot(rx - sm.x, rz - sm.z) < 2.6) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    appleTrees.push({
      x: rx,
      z: rz,
      scale: 0.92 + recruitRand() * 0.34,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 3),
      isRecruitment: true,
    });
  }

  // 8. Lakeside Weeping Willows curving around the left crescent alpine lake
  const willowTrees: WillowTreePlacement[] = [
    { x: -13.4, z: 5.6, scale: 1.28, rotationY: 1.25, variant: 0, isRecruitment: false },
    { x: -3.2, z: 4.4, scale: 1.16, rotationY: 3.45, variant: 1, isRecruitment: false },
    { x: -12.8, z: 11.2, scale: 1.20, rotationY: 0.55, variant: 0, isRecruitment: false },
    { x: -7.2, z: 2.2, scale: 1.18, rotationY: 2.15, variant: 1, isRecruitment: false },
  ];
  let willowAttempts = 0;
  while (willowTrees.length < 7 && willowAttempts < 120) {
    willowAttempts++;
    const wx = -16.5 + recruitRand() * 18.0;
    const wz = -2.0 + recruitRand() * 15.0;
    if (isNearHeroSubject(wx, wz, 4.2) || isNearPond(wx, wz, 1.45)) continue;
    let crowd = false;
    for (const w of willowTrees) {
      if (Math.hypot(wx - w.x, wz - w.z) < 3.8) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const a of appleTrees) {
      if (Math.hypot(wx - a.x, wz - a.z) < 3.0) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    willowTrees.push({
      x: wx,
      z: wz,
      scale: 0.94 + recruitRand() * 0.30,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 2),
      isRecruitment: true,
    });
  }

  // 9. Mountain Sakura Trees gracing the eastern bluff rim & terraced highland amphitheater
  const sakuraTrees: SakuraTreePlacement[] = [
    { x: 13.6, z: 8.6, scale: 1.26, rotationY: 0.85, variant: 0, isRecruitment: false },
    { x: -12.6, z: -0.6, scale: 1.22, rotationY: 2.95, variant: 1, isRecruitment: false },
    { x: 7.4, z: 2.4, scale: 1.16, rotationY: 4.85, variant: 0, isRecruitment: false },
    // Stepped highland terrace sakura blossoms
    { x: -8.2, z: -18.6, scale: 1.24, rotationY: 1.65, variant: 1, isRecruitment: false },
    { x: 4.6, z: -24.4, scale: 1.20, rotationY: 4.15, variant: 0, isRecruitment: false },
  ];
  let sakuraAttempts = 0;
  while (sakuraTrees.length < 8 && sakuraAttempts < 140) {
    sakuraAttempts++;
    const sz = -32.5 + recruitRand() * 18.0;
    const sx = -10.8 + recruitRand() * 21.6;
    if (isNearHeroSubject(sx, sz, 4.5) || isNearPond(sx, sz, 3.6)) continue;
    let crowd = false;
    for (const s of sakuraTrees) {
      if (Math.hypot(sx - s.x, sz - s.z) < 3.4) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const a of appleTrees) {
      if (Math.hypot(sx - a.x, sz - a.z) < 2.8) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const sm of smallTrees) {
      if (Math.hypot(sx - sm.x, sz - sm.z) < 2.6) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    sakuraTrees.push({
      x: sx,
      z: sz,
      scale: 0.94 + recruitRand() * 0.30,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 2),
      isRecruitment: true,
    });
  }

  // 10. Four Seasonal Wildflower Waves sweeping across the lakeside meadow & stepped highland terraces
  const seasonalFlowers: SeasonalFlowerPlacement[] = [];
  const flowerRand = mulberry32(((seed ^ 0x67c2e1) >>> 0) || 1);

  const isTooCloseToFootpath = (fx: number, fz: number): boolean => {
    for (let i = 0; i < footpathStones.length; i++) {
      if (Math.hypot(fx - footpathStones[i].x, fz - footpathStones[i].z) < 0.68) {
        return true;
      }
    }
    return false;
  };

  const addFlowerDrifts = (
    species: SeasonalFlowerSpecies,
    anchors: ReadonlyArray<{ x: number; z: number; count: number; spread: number; scaleBoost?: number }>,
  ) => {
    for (const anchor of anchors) {
      let placed = 0;
      let tries = 0;
      const boost = anchor.scaleBoost ?? 1.0;
      while (placed < anchor.count && tries < anchor.count * 7) {
        tries++;
        const ang = flowerRand() * Math.PI * 2;
        const rad = Math.sqrt(flowerRand()) * anchor.spread;
        const fx = anchor.x + Math.cos(ang) * rad;
        const fz = anchor.z + Math.sin(ang) * rad * 0.84;

        if (isNearPond(fx, fz, 0.48)) continue;
        if (isTooCloseToFootpath(fx, fz)) continue;
        if (Math.hypot(fx - HERO_LANDMARKS.loneTree.x, fz - HERO_LANDMARKS.loneTree.z) < 0.85) continue;

        seasonalFlowers.push({
          x: fx,
          z: fz,
          scale: (0.78 + flowerRand() * 0.56) * boost,
          rotationY: flowerRand() * Math.PI * 2,
          species,
          colorVariant: Math.floor(flowerRand() * 3),
          phenologyOffsetDays: (flowerRand() - 0.5) * 18,
        });
        placed++;
      }
    }
  };

  addFlowerDrifts('springRapeseed', [
    { x: 2.2, z: 10.6, count: 14, spread: 2.8 },
    { x: 7.4, z: 12.6, count: 12, spread: 2.6 },
    { x: -3.2, z: 13.4, count: 11, spread: 2.5 },
    { x: 9.8, z: 8.6, count: 10, spread: 2.5 },
    { x: -1.8, z: -11.4, count: 22, spread: 4.8, scaleBoost: 1.44 },
    { x: 5.2, z: -17.6, count: 20, spread: 5.0, scaleBoost: 1.50 },
    { x: -6.4, z: -22.2, count: 22, spread: 5.2, scaleBoost: 1.56 },
    { x: 1.4, z: -28.6, count: 20, spread: 5.4, scaleBoost: 1.62 },
  ]);

  addFlowerDrifts('summerDaisyBell', [
    { x: 3.6, z: 9.4, count: 14, spread: 2.7 },
    { x: -1.8, z: 13.6, count: 12, spread: 2.4 },
    { x: 8.8, z: 11.4, count: 11, spread: 2.4 },
    { x: -11.4, z: 12.4, count: 10, spread: 2.2 },
    { x: 2.6, z: -13.2, count: 22, spread: 4.8, scaleBoost: 1.44 },
    { x: -5.4, z: -18.8, count: 20, spread: 5.0, scaleBoost: 1.50 },
    { x: 5.8, z: -24.4, count: 18, spread: 4.8, scaleBoost: 1.56 },
    { x: -2.2, z: -29.8, count: 20, spread: 5.4, scaleBoost: 1.62 },
  ]);

  addFlowerDrifts('autumnCosmos', [
    { x: 4.8, z: 12.4, count: 13, spread: 2.8 },
    { x: -0.6, z: 8.4, count: 12, spread: 2.4 },
    { x: 10.6, z: 9.6, count: 11, spread: 2.5 },
    { x: -4.2, z: 13.2, count: 10, spread: 2.4 },
    { x: -3.4, z: -14.2, count: 24, spread: 5.0, scaleBoost: 1.46 },
    { x: 4.4, z: -19.8, count: 22, spread: 5.2, scaleBoost: 1.52 },
    { x: -5.8, z: -24.8, count: 20, spread: 5.2, scaleBoost: 1.58 },
    { x: 1.6, z: -30.2, count: 20, spread: 5.5, scaleBoost: 1.64 },
  ]);

  addFlowerDrifts('winterSnowdrop', [
    { x: 1.6, z: 11.8, count: 10, spread: 2.1 },
    { x: 8.2, z: 10.2, count: 9, spread: 2.0 },
    { x: -2.8, z: 12.6, count: 9, spread: 2.0 },
    { x: 5.4, z: 7.4, count: 9, spread: 2.1 },
    { x: -1.6, z: -15.6, count: 14, spread: 4.2, scaleBoost: 1.38 },
    { x: 4.2, z: -22.2, count: 12, spread: 4.4, scaleBoost: 1.44 },
    { x: -5.2, z: -27.8, count: 12, spread: 4.6, scaleBoost: 1.48 },
  ]);

  return {
    bushes,
    cypresses,
    smallTrees,
    appleTrees,
    willowTrees,
    sakuraTrees,
    seasonalFlowers,
    footpathStones,
    pondProps,
  };
}

/**
 * Generates curated & procedurally dispersed placements for the `plains` (平原密林) terrain:
 * a vast, level sunlit woodland plain carpeted with dense broad-crowned forest groves,
 * a central meandering brook-pool ringed with weeping willows, sunlit wildflower glades,
 * winding stepping-stone woodland paths, and a lush multi-tiered forest horizon.
 */
function generatePlainsPlacements(
  seed = 202604,
  recruitmentSeed?: number,
): {
  bushes: FoliagePlacement[];
  cypresses: CypressPlacement[];
  smallTrees: SmallTreePlacement[];
  appleTrees: AppleTreePlacement[];
  willowTrees: WillowTreePlacement[];
  sakuraTrees: SakuraTreePlacement[];
  seasonalFlowers: SeasonalFlowerPlacement[];
  footpathStones: Vec2[];
  pondProps: PondPropPlacement[];
} {
  const rand = mulberry32(((seed ^ 0x51a7c3) >>> 0) || 1);
  const recruitRand = mulberry32((((recruitmentSeed ?? (seed + 23173)) ^ 0x7e21b) >>> 0) || 1);
  const bushes: FoliagePlacement[] = [];
  const cypresses: CypressPlacement[] = [];

  // 1. Modest forest-understory bush clusters framing the foreground glade corners
  const fgClusters: Array<{ x: number; z: number; r: number; h: number; v: number }> = [
    { x: -16.8, z: 16.5, r: 2.9, h: 2.3, v: 2 },
    { x: -12.6, z: 18.6, r: 2.4, h: 1.9, v: 0 },
    { x: 11.4, z: 18.4, r: 2.6, h: 2.1, v: 4 },
    { x: 16.4, z: 16.0, r: 3.1, h: 2.4, v: 1 },
  ];
  const coreBushGrid = new SpatialOccupancyGrid(6);
  for (let i = 0; i < fgClusters.length; i++) {
    const c = fgClusters[i];
    const bx = c.x + (rand() - 0.5) * 0.45;
    const bz = c.z + (rand() - 0.5) * 0.4;
    bushes.push({
      x: bx,
      z: bz,
      scaleX: c.r * (0.94 + rand() * 0.16),
      scaleY: c.h * (0.92 + rand() * 0.15),
      scaleZ: c.r * (0.88 + rand() * 0.16),
      rotationY: rand() * Math.PI * 2,
      colorIndex: i % 2 === 0 ? 0 : 1,
      variant: c.v,
      isRecruitment: false,
    });
    coreBushGrid.insert(bx, bz, 1.3);
  }

  // 2. Understory woodland fern & shrub mounds scattered beneath the flat forest canopy
  //    Kept slightly lower than hillside bushes so tall tree trunks & layered broadleaf crowns shine!
  const samplePlainsBushes = (
    targetCount: number,
    rng: () => number,
    isRecruitment: boolean,
  ) => {
    const minRadius = isRecruitment ? 1.02 : 1.22;
    let placed = 0;
    const maxAttempts = targetCount * 7;
    for (let i = 0; i < maxAttempts && placed < targetCount; i++) {
      const x = (rng() - 0.5) * 124;
      const z = -76 + rng() * 96;

      if (z > 15.5 && Math.abs(x) < 15.0) continue;
      if (isInsideOpenMeadow(x, z)) continue;
      if (isNearHeroSubject(x, z, 4.2)) continue;
      if (isNearPond(x, z, 3.0)) continue;
      if (!coreBushGrid.isClear(x, z, minRadius)) continue;

      const isFarWoods = z < -40;
      const baseRadius = isFarWoods ? 2.1 + rng() * 1.8 : 1.55 + rng() * 1.65;
      const heightFactor = isFarWoods ? 0.62 + rng() * 0.30 : 0.58 + rng() * 0.34;
      const colorIndex = isFarWoods
        ? rng() < 0.55
          ? 5
          : 4
        : z > 10
          ? rng() < 0.55
            ? 0
            : 1
          : Math.floor(1 + rng() * 4);
      const variant = isFarWoods
        ? [1, 3, 5, 0][Math.floor(rng() * 4)]
        : Math.floor(rng() * 6);

      bushes.push({
        x,
        z,
        scaleX: baseRadius * (0.94 + rng() * 0.28),
        scaleY: baseRadius * heightFactor,
        scaleZ: baseRadius * (0.86 + rng() * 0.24),
        rotationY: rng() * Math.PI * 2,
        colorIndex,
        variant,
        isRecruitment,
      });
      coreBushGrid.insert(x, z, minRadius);
      placed++;
    }
  };
  samplePlainsBushes(240, rand, false);
  samplePlainsBushes(140, recruitRand, true);

  // 3. Stately Woodland Cypress Spires woven into the flat forest & distant horizon treeline
  const heroCypresses: CypressPlacement[] = [
    { x: HERO_LANDMARKS.signatureCypress.x, z: HERO_LANDMARKS.signatureCypress.z, height: 11.4, radius: 1.32, leanX: -0.012, leanZ: 0.008, colorIndex: 0, variant: 0, isRecruitment: false },
    { x: -13.2, z: -3.4, height: 10.8, radius: 1.26, leanX: 0.014, leanZ: 0.01, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: -18.4, z: 9.2, height: 9.6, radius: 1.14, leanX: 0.01, leanZ: -0.01, colorIndex: 1, variant: 2, isRecruitment: false },
    { x: 16.6, z: 8.8, height: 10.2, radius: 1.18, leanX: -0.012, leanZ: 0.01, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: -11.8, z: -21.5, height: 11.8, radius: 1.34, leanX: 0.01, leanZ: 0.008, colorIndex: 1, variant: 0, isRecruitment: false },
    { x: 13.8, z: -23.0, height: 11.5, radius: 1.30, leanX: -0.01, leanZ: 0.01, colorIndex: 1, variant: 2, isRecruitment: false },
  ];
  cypresses.push(...heroCypresses);

  const samplePlainsCypresses = (
    count: number,
    farTreeBand: number,
    rng: () => number,
    isRecruitment: boolean,
  ) => {
    for (let i = 0; i < count; i++) {
      const isHorizonTree = i >= farTreeBand;
      let x: number;
      let z: number;

      if (isHorizonTree) {
        // Sweeping forest horizon silhouette across the vast flat plain
        x = (rng() - 0.5) * 124;
        z = -74 + rng() * 34;
      } else {
        x = (rng() - 0.5) * 108;
        z = -46 + rng() * 62;
        if (isInsideOpenMeadow(x, z)) continue;
      }

      if (z > 15.0 && Math.abs(x) < 16.0) continue;
      if (isNearHeroSubject(x, z, 4.6)) continue;
      if (isNearPond(x, z, 3.6)) continue;

      let tooClose = false;
      for (const c of cypresses) {
        if (Math.hypot(x - c.x, z - c.z) < (isHorizonTree ? 2.8 : 3.2)) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const far = z < -38;
      cypresses.push({
        x,
        z,
        height: far ? 8.8 + rng() * 6.4 : 7.6 + rng() * 4.8,
        radius: far ? 1.05 + rng() * 0.55 : 0.92 + rng() * 0.44,
        leanX: (rng() - 0.5) * 0.04,
        leanZ: (rng() - 0.5) * 0.04,
        colorIndex: far ? (rng() < 0.6 ? 2 : 1) : rng() < 0.65 ? 0 : 1,
        variant: Math.floor(rng() * 3),
        isRecruitment,
      });
    }
  };
  samplePlainsCypresses(72, 34, rand, false);
  samplePlainsCypresses(32, 16, recruitRand, true);

  // 4. Curved Woodland Stepping-Stone Path skirting the Hero Lone Tree & southern bank of the mirror pool
  const footpathStones: Vec2[] = [];
  const pathCount = 24;
  for (let i = 0; i < pathCount; i++) {
    const t = i / (pathCount - 1);
    const px = -10.8 + t * 21.8;
    const pz = 12.2 - Math.sin(t * Math.PI) * 2.5 + Math.sin(t * Math.PI * 2) * 0.55;
    if (isNearPond(px, pz, 0.92)) continue;
    footpathStones.push({ x: px, z: pz });
  }

  // 5. Pond shoreline stones, reeds, lily pads & floating lotus blossoms around the central forest pool
  const pondProps: PondPropPlacement[] = [];
  const stoneCount = 13;
  for (let i = 0; i < stoneCount; i++) {
    const theta = (i / stoneCount) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    const r = pondRadiusAtAngle(theta) * (0.97 + rand() * 0.14);
    const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: 0.45 + rand() * 0.52,
      rotationY: rand() * Math.PI * 2,
      kind: 'stone',
    });
  }
  const reedAngles = [0.22, 0.68, 1.38, 2.05, 2.58, 3.24, 3.92, 4.78, 5.45, 5.95];
  for (const ang of reedAngles) {
    const r = pondRadiusAtAngle(ang) * (1.03 + rand() * 0.12);
    const pt = pondLocalToWorld(Math.cos(ang) * r, Math.sin(ang) * r);
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: 0.85 + rand() * 0.46,
      rotationY: rand() * Math.PI * 2,
      kind: 'reed',
    });
  }
  const lilyCount = 12;
  for (let i = 0; i < lilyCount; i++) {
    const theta = (i / lilyCount) * Math.PI * 2 + (rand() - 0.5) * 0.34;
    const r = pondRadiusAtAngle(theta) * (0.24 + rand() * 0.46);
    const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
    pondProps.push({
      x: pt.x,
      z: pt.z,
      scale: 0.72 + rand() * 0.45,
      rotationY: rand() * Math.PI * 2,
      kind: 'lilypad',
    });
    if (i % 3 === 0) {
      pondProps.push({
        x: pt.x + (rand() - 0.5) * 0.14,
        z: pt.z + (rand() - 0.5) * 0.14,
        scale: 0.65 + rand() * 0.30,
        rotationY: rand() * Math.PI * 2,
        kind: 'blossom',
      });
    }
  }

  // 6. Rich Multi-Layered Broadleaf Forest Trees (the signature of the flat woodland plain!)
  const smallTrees: SmallTreePlacement[] = [
    // Curated stately broadleaf oaks framing the sunlit forest glade & woodland avenues
    { x: -10.4, z: 7.4, scale: 1.38, rotationY: 0.45, colorIndex: 0, variant: 0, isRecruitment: false },
    { x: -8.6, z: -1.8, scale: 1.44, rotationY: 1.85, colorIndex: 1, variant: 1, isRecruitment: false },
    { x: 10.8, z: 5.4, scale: 1.36, rotationY: 3.12, colorIndex: 0, variant: 2, isRecruitment: false },
    { x: 8.6, z: -6.4, scale: 1.42, rotationY: 4.58, colorIndex: 2, variant: 0, isRecruitment: false },
    { x: -6.4, z: -11.2, scale: 1.48, rotationY: 0.92, colorIndex: 1, variant: 1, isRecruitment: false },
    { x: 4.8, z: -14.6, scale: 1.40, rotationY: 2.34, colorIndex: 2, variant: 2, isRecruitment: false },
    { x: -14.2, z: -12.6, scale: 1.46, rotationY: 3.76, colorIndex: 1, variant: 0, isRecruitment: false },
    { x: 14.4, z: -11.4, scale: 1.42, rotationY: 5.14, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: -3.2, z: -20.8, scale: 1.45, rotationY: 1.28, colorIndex: 2, variant: 2, isRecruitment: false },
    { x: 8.8, z: -21.2, scale: 1.38, rotationY: 2.75, colorIndex: 1, variant: 0, isRecruitment: false },
    { x: -11.6, z: -27.4, scale: 1.50, rotationY: 4.18, colorIndex: 2, variant: 1, isRecruitment: false },
    { x: 2.6, z: -27.8, scale: 1.42, rotationY: 5.42, colorIndex: 1, variant: 2, isRecruitment: false },
    { x: 15.6, z: -27.2, scale: 1.44, rotationY: 0.64, colorIndex: 2, variant: 0, isRecruitment: false },
    { x: -19.8, z: -4.2, scale: 1.38, rotationY: 2.15, colorIndex: 0, variant: 1, isRecruitment: false },
    { x: 20.4, z: -3.6, scale: 1.40, rotationY: 3.88, colorIndex: 1, variant: 2, isRecruitment: false },
  ];

  // Fill the vast flat woodland plain with abundant broad-crowned deciduous forest trees
  let plainsTreeAttempts = 0;
  while (smallTrees.length < 58 && plainsTreeAttempts < 520) {
    plainsTreeAttempts++;
    const tx = (rand() - 0.5) * 96;
    const tz = -64 + rand() * 76;

    if (tz > 13.5 && Math.abs(tx) < 16.0) continue;
    if (isInsideOpenMeadow(tx, tz)) continue;
    if (isNearHeroSubject(tx, tz, 4.4)) continue;
    if (isNearPond(tx, tz, 3.2)) continue;

    let crowd = false;
    for (const st of smallTrees) {
      if (Math.hypot(tx - st.x, tz - st.z) < 4.2) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const c of cypresses) {
      if (Math.hypot(tx - c.x, tz - c.z) < 2.8) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;

    smallTrees.push({
      x: tx,
      z: tz,
      scale: 1.08 + rand() * 0.56,
      rotationY: rand() * Math.PI * 2,
      colorIndex: tz < -36 ? (rand() < 0.6 ? 2 : 3) : Math.floor(rand() * 3),
      variant: Math.floor(rand() * 3),
      isRecruitment: false,
    });
  }

  let recruitTreeAttempts = 0;
  while (smallTrees.length < 74 && recruitTreeAttempts < 240) {
    recruitTreeAttempts++;
    const tx = (recruitRand() - 0.5) * 84;
    const tz = -56 + recruitRand() * 68;
    if (tz > 13.5 && Math.abs(tx) < 16.0) continue;
    if (isInsideOpenMeadow(tx, tz)) continue;
    if (isNearHeroSubject(tx, tz, 4.5)) continue;
    if (isNearPond(tx, tz, 3.4)) continue;

    let crowd = false;
    for (const st of smallTrees) {
      if (Math.hypot(tx - st.x, tz - st.z) < 3.6) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;

    smallTrees.push({
      x: tx,
      z: tz,
      scale: 0.98 + recruitRand() * 0.44,
      rotationY: recruitRand() * Math.PI * 2,
      colorIndex: tz < -36 ? 2 : Math.floor(recruitRand() * 3),
      variant: Math.floor(recruitRand() * 3),
      isRecruitment: true,
    });
  }

  // 7. Sun-Dappled Wild Apple Groves along the forest glade rims & interior clearings
  const appleTrees: AppleTreePlacement[] = [
    { x: -8.8, z: 11.8, scale: 1.22, rotationY: 0.65, variant: 0, isRecruitment: false },
    { x: 9.4, z: 11.2, scale: 1.24, rotationY: 2.45, variant: 1, isRecruitment: false },
    { x: 11.6, z: 1.8, scale: 1.18, rotationY: 4.10, variant: 2, isRecruitment: false },
    { x: -11.2, z: 1.6, scale: 1.20, rotationY: 1.35, variant: 0, isRecruitment: false },
    { x: -4.2, z: -6.8, scale: 1.24, rotationY: 3.15, variant: 1, isRecruitment: false },
    { x: 6.4, z: -10.8, scale: 1.20, rotationY: 5.05, variant: 2, isRecruitment: false },
    { x: -7.8, z: -18.2, scale: 1.26, rotationY: 0.92, variant: 0, isRecruitment: false },
    { x: 3.4, z: -22.6, scale: 1.22, rotationY: 2.68, variant: 1, isRecruitment: false },
    { x: -4.8, z: -34.2, scale: 1.24, rotationY: 4.45, variant: 2, isRecruitment: false },
    { x: 7.2, z: -32.8, scale: 1.18, rotationY: 1.85, variant: 0, isRecruitment: false },
  ];
  let appleAttempts = 0;
  while (appleTrees.length < 14 && appleAttempts < 180) {
    appleAttempts++;
    const ax = (recruitRand() - 0.5) * 44;
    const az = -42 + recruitRand() * 52;
    if (isNearHeroSubject(ax, az, 4.4) || isNearPond(ax, az, 3.6)) continue;
    let crowd = false;
    for (const a of appleTrees) {
      if (Math.hypot(ax - a.x, az - a.z) < 4.0) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const sm of smallTrees) {
      if (Math.hypot(ax - sm.x, az - sm.z) < 3.0) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    appleTrees.push({
      x: ax,
      z: az,
      scale: 0.96 + recruitRand() * 0.34,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 3),
      isRecruitment: true,
    });
  }

  // 8. Graceful Weeping Willows draping around the central forest brook-pool
  const willowTrees: WillowTreePlacement[] = [
    { x: -4.9, z: 4.1, scale: 1.28, rotationY: 0.85, variant: 0, isRecruitment: false },
    { x: 8.8, z: 2.0, scale: 1.24, rotationY: 3.25, variant: 1, isRecruitment: false },
    { x: -1.6, z: -0.6, scale: 1.20, rotationY: 2.05, variant: 0, isRecruitment: false },
    { x: 5.8, z: -0.6, scale: 1.18, rotationY: 4.55, variant: 1, isRecruitment: false },
    { x: -5.2, z: 7.4, scale: 1.14, rotationY: 1.45, variant: 1, isRecruitment: false },
  ];
  let willowAttempts = 0;
  while (willowTrees.length < 8 && willowAttempts < 140) {
    willowAttempts++;
    const wx = -12.0 + recruitRand() * 26.0;
    const wz = -8.0 + recruitRand() * 19.0;
    if (isNearHeroSubject(wx, wz, 4.4) || isNearPond(wx, wz, 1.45)) continue;
    let crowd = false;
    for (const w of willowTrees) {
      if (Math.hypot(wx - w.x, wz - w.z) < 4.0) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const a of appleTrees) {
      if (Math.hypot(wx - a.x, wz - a.z) < 3.2) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    willowTrees.push({
      x: wx,
      z: wz,
      scale: 0.96 + recruitRand() * 0.30,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 2),
      isRecruitment: true,
    });
  }

  // 9. Flowering Woodland Sakura Trees brightening the sunlit flat-forest glades
  const sakuraTrees: SakuraTreePlacement[] = [
    { x: -12.6, z: 10.6, scale: 1.26, rotationY: 1.15, variant: 0, isRecruitment: false },
    { x: 12.8, z: 8.6, scale: 1.24, rotationY: 3.65, variant: 1, isRecruitment: false },
    { x: -8.6, z: -8.8, scale: 1.22, rotationY: 2.25, variant: 0, isRecruitment: false },
    { x: 10.4, z: -14.8, scale: 1.24, rotationY: 4.85, variant: 1, isRecruitment: false },
    { x: -1.8, z: -26.8, scale: 1.26, rotationY: 0.45, variant: 0, isRecruitment: false },
    { x: -11.4, z: -33.6, scale: 1.22, rotationY: 3.10, variant: 1, isRecruitment: false },
  ];
  let sakuraAttempts = 0;
  while (sakuraTrees.length < 9 && sakuraAttempts < 160) {
    sakuraAttempts++;
    const sx = (recruitRand() - 0.5) * 42;
    const sz = -44 + recruitRand() * 48;
    if (isNearHeroSubject(sx, sz, 4.5) || isNearPond(sx, sz, 3.6)) continue;
    let crowd = false;
    for (const s of sakuraTrees) {
      if (Math.hypot(sx - s.x, sz - s.z) < 4.0) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    for (const a of appleTrees) {
      if (Math.hypot(sx - a.x, sz - a.z) < 3.0) {
        crowd = true;
        break;
      }
    }
    if (crowd) continue;
    sakuraTrees.push({
      x: sx,
      z: sz,
      scale: 0.96 + recruitRand() * 0.30,
      rotationY: recruitRand() * Math.PI * 2,
      variant: Math.floor(recruitRand() * 2),
      isRecruitment: true,
    });
  }

  // 10. Four Seasonal Woodland Wildflower Waves carpeting the sunlit glade & dappled forest aisles
  const seasonalFlowers: SeasonalFlowerPlacement[] = [];
  const flowerRand = mulberry32(((seed ^ 0x89d41b) >>> 0) || 1);

  const isTooCloseToFootpath = (fx: number, fz: number): boolean => {
    for (let i = 0; i < footpathStones.length; i++) {
      if (Math.hypot(fx - footpathStones[i].x, fz - footpathStones[i].z) < 0.68) {
        return true;
      }
    }
    return false;
  };

  const addFlowerDrifts = (
    species: SeasonalFlowerSpecies,
    anchors: ReadonlyArray<{ x: number; z: number; count: number; spread: number; scaleBoost?: number }>,
  ) => {
    for (const anchor of anchors) {
      let placed = 0;
      let tries = 0;
      const boost = anchor.scaleBoost ?? 1.0;
      while (placed < anchor.count && tries < anchor.count * 7) {
        tries++;
        const ang = flowerRand() * Math.PI * 2;
        const rad = Math.sqrt(flowerRand()) * anchor.spread;
        const fx = anchor.x + Math.cos(ang) * rad;
        const fz = anchor.z + Math.sin(ang) * rad * 0.86;

        if (isNearPond(fx, fz, 0.52)) continue;
        if (isTooCloseToFootpath(fx, fz)) continue;
        if (Math.hypot(fx - HERO_LANDMARKS.loneTree.x, fz - HERO_LANDMARKS.loneTree.z) < 0.88) continue;

        seasonalFlowers.push({
          x: fx,
          z: fz,
          scale: (0.78 + flowerRand() * 0.54) * boost,
          rotationY: flowerRand() * Math.PI * 2,
          species,
          colorVariant: Math.floor(flowerRand() * 3),
          phenologyOffsetDays: (flowerRand() - 0.5) * 18,
        });
        placed++;
      }
    }
  };

  addFlowerDrifts('springRapeseed', [
    { x: -6.8, z: 12.2, count: 14, spread: 2.8 },
    { x: 6.8, z: 12.4, count: 14, spread: 2.8 },
    { x: 0.4, z: 9.2, count: 11, spread: 2.4 },
    { x: -8.4, z: 4.8, count: 12, spread: 2.8 },
    { x: 0.6, z: -8.6, count: 22, spread: 4.6, scaleBoost: 1.38 },
    { x: -2.4, z: -16.8, count: 22, spread: 4.8, scaleBoost: 1.46 },
    { x: 1.8, z: -25.4, count: 20, spread: 5.0, scaleBoost: 1.52 },
  ]);

  addFlowerDrifts('summerDaisyBell', [
    { x: -2.6, z: 13.4, count: 14, spread: 2.6 },
    { x: 7.8, z: 8.6, count: 13, spread: 2.6 },
    { x: -7.8, z: 8.4, count: 12, spread: 2.5 },
    { x: 2.8, z: -5.4, count: 16, spread: 3.6, scaleBoost: 1.25 },
    { x: -1.6, z: -13.4, count: 22, spread: 4.6, scaleBoost: 1.40 },
    { x: 2.4, z: -21.8, count: 20, spread: 4.8, scaleBoost: 1.48 },
    { x: -3.2, z: -30.6, count: 18, spread: 5.0, scaleBoost: 1.54 },
  ]);

  addFlowerDrifts('autumnCosmos', [
    { x: 4.8, z: 13.2, count: 13, spread: 2.8 },
    { x: -7.4, z: 11.4, count: 13, spread: 2.6 },
    { x: 9.6, z: 5.4, count: 11, spread: 2.5 },
    { x: -0.8, z: -9.8, count: 22, spread: 4.6, scaleBoost: 1.40 },
    { x: 2.6, z: -18.2, count: 20, spread: 4.8, scaleBoost: 1.46 },
    { x: -2.8, z: -27.2, count: 20, spread: 5.0, scaleBoost: 1.52 },
  ]);

  addFlowerDrifts('winterSnowdrop', [
    { x: -5.2, z: 11.6, count: 10, spread: 2.2 },
    { x: 6.4, z: 10.6, count: 10, spread: 2.2 },
    { x: 1.2, z: 8.6, count: 9, spread: 2.0 },
    { x: 0.4, z: -12.4, count: 14, spread: 4.0, scaleBoost: 1.32 },
    { x: -2.2, z: -22.8, count: 12, spread: 4.2, scaleBoost: 1.38 },
  ]);

  return {
    bushes,
    cypresses,
    smallTrees,
    appleTrees,
    willowTrees,
    sakuraTrees,
    seasonalFlowers,
    footpathStones,
    pondProps,
  };
}

/**
 * Populates the expanded outer landscape ring from `1.0x` up to `4.0x` using
 * equal-area stratified jittered blue-noise sampling, complementary ecological
 * density waves, and cross-layer spatial occupancy hashing so foliage breathes
 * organically across all 4 quadrants without clumping, stacking, or overlapping.
 */
function applyOuterAreaVistaAndCaps(
  result: {
    bushes: FoliagePlacement[];
    cypresses: CypressPlacement[];
    smallTrees: SmallTreePlacement[];
    appleTrees: AppleTreePlacement[];
    willowTrees: WillowTreePlacement[];
    sakuraTrees: SakuraTreePlacement[];
    seasonalFlowers: SeasonalFlowerPlacement[];
    footpathStones: Vec2[];
    pondProps: PondPropPlacement[];
  },
  seed: number,
  isSoftwareGl: boolean,
) {
  const budget = computeWorldAreaBudget(activeWorldAreaScale, {
    isHighland: activeTerrainPreset === 'highland',
    isSoftwareGl,
  });

  const outerRand = mulberry32((((seed ^ 0x9f3b21) >>> 0) + Math.round(activeWorldAreaScale * 97)) || 1);
  const minX = WORLD_BOUNDS.minX + 7;
  const maxX = WORLD_BOUNDS.maxX - 7;
  const minZ = WORLD_BOUNDS.minZ + 9;
  const maxZ = WORLD_BOUNDS.maxZ - 7;
  const spanX = Math.max(20, maxX - minX);
  const spanZ = Math.max(20, maxZ - minZ);

  const isPlains = activeTerrainPreset === 'plains';
  const isHighland = activeTerrainPreset === 'highland';

  // Pre-seed shared spatial occupancy grids with ALL core plants so outer-ring flora
  // never overlaps core placements along the inner/outer transition seam.
  const canopyTreeGrid = new SpatialOccupancyGrid(10);
  canopyTreeGrid.insert(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z, 3.0);
  for (const c of result.cypresses) canopyTreeGrid.insert(c.x, c.z, 1.6);
  for (const t of result.smallTrees) canopyTreeGrid.insert(t.x, t.z, 2.0);
  for (const a of result.appleTrees) canopyTreeGrid.insert(a.x, a.z, 2.0);
  for (const w of result.willowTrees) canopyTreeGrid.insert(w.x, w.z, 2.2);
  for (const s of result.sakuraTrees) canopyTreeGrid.insert(s.x, s.z, 2.0);

  const bushGrid = new SpatialOccupancyGrid(8);
  for (const b of result.bushes) bushGrid.insert(b.x, b.z, 1.3);

  const flowerGrid = new SpatialOccupancyGrid(6);
  for (const f of result.seasonalFlowers) flowerGrid.insert(f.x, f.z, 0.7);

  // Core exclusion ellipse (slightly tighter; shared grids prevent any seam overlap)
  const isInOuterRing = (x: number, z: number): boolean => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
    // Keep foreground camera entry lane clear right in front of default storybook vantage
    if (z > 18.0 && z < 44.0 && Math.abs(x) < 13.0) return false;
    if (isInsideOpenMeadow(x, z)) return false;
    if (isNearPond(x, z, 3.6) || isNearHeroSubject(x, z, 5.2)) return false;
    const coreNorm = Math.pow(x / 50.0, 2) + Math.pow((z + 22.0) / 42.0, 2);
    return coreNorm >= 1.0;
  };

  // Equal-area stratified jittered grid over the entire outer rectangle, then Fisher–Yates shuffled.
  // Eliminates polar center-pileup and produces balanced density across all 4 quadrants.
  const buildStratifiedCandidates = (
    targetCount: number,
    oversampleFactor: number,
    rng: () => number,
  ): Vec2[] => {
    if (targetCount <= 0) return [];
    const desired = Math.max(64, Math.ceil(targetCount * oversampleFactor));
    const aspect = spanX / spanZ;
    const cols = Math.max(4, Math.ceil(Math.sqrt(desired * aspect)));
    const rows = Math.max(4, Math.ceil(desired / cols));
    const cellW = spanX / cols;
    const cellH = spanZ / rows;
    const pts: Vec2[] = [];
    for (let r = 0; r < rows; r++) {
      const z0 = minZ + r * cellH;
      for (let c = 0; c < cols; c++) {
        const x = minX + (c + 0.12 + rng() * 0.76) * cellW;
        const z = z0 + (0.12 + rng() * 0.76) * cellH;
        if (isInOuterRing(x, z)) pts.push({ x, z });
      }
    }
    for (let i = pts.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pts[i];
      pts[i] = pts[j];
      pts[j] = tmp;
    }
    return pts;
  };

  // Two-pass ecological selection helper: first pass respects gentle ecological density waves,
  // second pass fills any remaining quota from deferred candidates while keeping spacing intact.
  const selectOuterPoints = (
    quota: number,
    oversampleFactor: number,
    weightFn: (pt: Vec2) => number,
    canPlace: (pt: Vec2) => boolean,
    onPlace: (pt: Vec2) => void,
  ): void => {
    if (quota <= 0) return;
    const candidates = buildStratifiedCandidates(quota, oversampleFactor, outerRand);
    const deferred: Vec2[] = [];
    let placed = 0;

    for (let i = 0; i < candidates.length && placed < quota; i++) {
      const pt = candidates[i];
      if (outerRand() > weightFn(pt)) {
        deferred.push(pt);
        continue;
      }
      if (!canPlace(pt)) continue;
      onPlace(pt);
      placed++;
    }

    for (let i = 0; i < deferred.length && placed < quota; i++) {
      const pt = deferred[i];
      if (!canPlace(pt)) continue;
      onPlace(pt);
      placed++;
    }
  };

  const scaleSpacing = 1 + (budget.linearScale - 1) * 0.45;

  // 1. Outer-ring broad-crowned deciduous woodland groves (phase 0.4)
  const smallTreeQuota = Math.min(
    budget.outerSmallTreesCap,
    Math.max(0, budget.maxSmallTrees - result.smallTrees.length),
  );
  const smallTreeRadius = 3.2 * scaleSpacing;
  selectOuterPoints(
    smallTreeQuota,
    3.6,
    (pt) => sampleEcologicalDensity(pt.x, pt.z, 0.4),
    (pt) => canopyTreeGrid.isClear(pt.x, pt.z, smallTreeRadius),
    (pt) => {
      canopyTreeGrid.insert(pt.x, pt.z, smallTreeRadius);
      result.smallTrees.push({
        x: pt.x,
        z: pt.z,
        scale: (isPlains ? 1.3 : 1.24) + outerRand() * 0.64,
        rotationY: outerRand() * Math.PI * 2,
        colorIndex: outerRand() < 0.48 ? 2 : outerRand() < 0.82 ? 3 : 1,
        variant: Math.floor(outerRand() * 3),
        isRecruitment: false,
      });
    },
  );

  // 2. Outer-ring cypress groves (complementary phase 2.6 keeps conifers & broadleafs naturally woven)
  const cypressQuota = Math.min(
    budget.outerCypressesCap,
    Math.max(0, budget.maxCypresses - result.cypresses.length),
  );
  const cypressRadius = 2.8 * scaleSpacing;
  selectOuterPoints(
    cypressQuota,
    3.6,
    (pt) => sampleEcologicalDensity(pt.x, pt.z, 2.6),
    (pt) => canopyTreeGrid.isClear(pt.x, pt.z, cypressRadius),
    (pt) => {
      canopyTreeGrid.insert(pt.x, pt.z, cypressRadius);
      result.cypresses.push({
        x: pt.x,
        z: pt.z,
        height: (isPlains ? 9.5 : 10.6) + outerRand() * 7.6,
        radius: 1.16 + outerRand() * 0.62,
        leanX: (outerRand() - 0.5) * 0.04,
        leanZ: (outerRand() - 0.5) * 0.04,
        colorIndex: outerRand() < 0.58 ? 2 : outerRand() < 0.85 ? 1 : 0,
        variant: Math.floor(outerRand() * 3),
        isRecruitment: false,
      });
    },
  );

  // 3. Outer-ring wild apple & mountain sakura accent trees
  const appleQuota = Math.min(
    budget.outerAppleTreesCap,
    Math.max(0, budget.maxAppleTrees - result.appleTrees.length),
  );
  const appleRadius = 3.6 * scaleSpacing;
  selectOuterPoints(
    appleQuota,
    4.5,
    (pt) => sampleEcologicalDensity(pt.x, pt.z, 3.8),
    (pt) => canopyTreeGrid.isClear(pt.x, pt.z, appleRadius),
    (pt) => {
      canopyTreeGrid.insert(pt.x, pt.z, appleRadius);
      result.appleTrees.push({
        x: pt.x,
        z: pt.z,
        scale: 1.1 + outerRand() * 0.38,
        rotationY: outerRand() * Math.PI * 2,
        variant: Math.floor(outerRand() * 3),
        isRecruitment: false,
      });
    },
  );

  const sakuraQuota = Math.min(
    budget.outerSakuraTreesCap,
    Math.max(0, budget.maxSakuraTrees - result.sakuraTrees.length),
  );
  const sakuraRadius = 3.6 * scaleSpacing;
  selectOuterPoints(
    sakuraQuota,
    4.5,
    (pt) => sampleEcologicalDensity(pt.x, pt.z, 5.1),
    (pt) => canopyTreeGrid.isClear(pt.x, pt.z, sakuraRadius),
    (pt) => {
      canopyTreeGrid.insert(pt.x, pt.z, sakuraRadius);
      result.sakuraTrees.push({
        x: pt.x,
        z: pt.z,
        scale: 1.16 + outerRand() * 0.42,
        rotationY: outerRand() * Math.PI * 2,
        variant: Math.floor(outerRand() * 2),
        isRecruitment: false,
      });
    },
  );

  // 4. Outer-ring woodland bush masses tucked smoothly between canopy trees
  const bushQuota = Math.min(
    budget.outerBushesCap,
    Math.max(0, budget.maxBushes - result.bushes.length),
  );
  const bushRadius = 2.8 * scaleSpacing;
  selectOuterPoints(
    bushQuota,
    3.4,
    (pt) => sampleEcologicalDensity(pt.x, pt.z, 1.2),
    (pt) => {
      if (isHighland && groundHeightAt(pt.x, pt.z) > 26 && outerRand() < 0.35) return false;
      return bushGrid.isClear(pt.x, pt.z, bushRadius) && canopyTreeGrid.isClear(pt.x, pt.z, 1.4, 0.55);
    },
    (pt) => {
      bushGrid.insert(pt.x, pt.z, bushRadius);
      const baseRadius = (isPlains ? 2.2 : 2.5) + outerRand() * 2.4;
      const heightFactor = (isPlains ? 0.62 : 0.74) + outerRand() * 0.34;
      result.bushes.push({
        x: pt.x,
        z: pt.z,
        scaleX: baseRadius * (0.94 + outerRand() * 0.34),
        scaleY: baseRadius * heightFactor,
        scaleZ: baseRadius * (0.88 + outerRand() * 0.30),
        rotationY: outerRand() * Math.PI * 2,
        colorIndex: outerRand() < 0.45 ? 5 : outerRand() < 0.78 ? 4 : 3,
        variant: Math.floor(outerRand() * 6),
        isRecruitment: false,
      });
    },
  );

  // 5. Outer-ring seasonal wildflower meadows favoring sunlit openings between trees & shrubs
  const flowerQuota = Math.min(
    budget.outerFlowersCap,
    Math.max(0, budget.maxFlowers - result.seasonalFlowers.length),
  );
  const flowerRadius = 2.4 * scaleSpacing;
  const speciesList: SeasonalFlowerSpecies[] = [
    'springRapeseed',
    'summerDaisyBell',
    'autumnCosmos',
    'winterSnowdrop',
  ];
  let flowerIdx = 0;
  selectOuterPoints(
    flowerQuota,
    3.5,
    (pt) => 1.32 - sampleEcologicalDensity(pt.x, pt.z, 0.8) * 0.65,
    (pt) =>
      flowerGrid.isClear(pt.x, pt.z, flowerRadius) &&
      bushGrid.isClear(pt.x, pt.z, 1.0, 0.45) &&
      canopyTreeGrid.isClear(pt.x, pt.z, 1.0, 0.45),
    (pt) => {
      flowerGrid.insert(pt.x, pt.z, flowerRadius);
      result.seasonalFlowers.push({
        x: pt.x,
        z: pt.z,
        scale: 1.18 + outerRand() * 0.62,
        rotationY: outerRand() * Math.PI * 2,
        species: speciesList[flowerIdx % speciesList.length],
        colorVariant: Math.floor(outerRand() * 3),
        phenologyOffsetDays: (outerRand() - 0.5) * 18,
      });
      flowerIdx++;
    },
  );

  // Final hard-ceiling enforcement so no terrain preset can ever exceed OOM safety limits
  if (result.bushes.length > budget.maxBushes) result.bushes.length = budget.maxBushes;
  if (result.cypresses.length > budget.maxCypresses) result.cypresses.length = budget.maxCypresses;
  if (result.smallTrees.length > budget.maxSmallTrees) result.smallTrees.length = budget.maxSmallTrees;
  if (result.appleTrees.length > budget.maxAppleTrees) result.appleTrees.length = budget.maxAppleTrees;
  if (result.willowTrees.length > budget.maxWillowTrees) result.willowTrees.length = budget.maxWillowTrees;
  if (result.sakuraTrees.length > budget.maxSakuraTrees) result.sakuraTrees.length = budget.maxSakuraTrees;
  if (result.seasonalFlowers.length > budget.maxFlowers) result.seasonalFlowers.length = budget.maxFlowers;

  return result;
}
