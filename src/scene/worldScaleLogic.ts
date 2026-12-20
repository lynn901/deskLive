/**
 * Pure world-area scaling & memory-budget calculations.
 *
 * Allows users to expand and configure the total terrain area (1.0x to 4.0x area,
 * i.e. ~3.25 ha up to ~13.0 ha) while enforcing strict hard ceilings on terrain
 * vertex buffers, instanced foliage counts, physics/navigation obstacles, and
 * render/cull distances so large scenes never trigger OOM or GPU stalls.
 */

export const WORLD_AREA_MIN = 1.0;
export const WORLD_AREA_MAX = 4.0;
export const BASE_TERRAIN_WIDTH = 196;
export const BASE_TERRAIN_DEPTH = 166;
export const BASE_TERRAIN_CENTER_Z = -26;

/** Hard memory-safety ceilings (never exceeded even at 4.0x scene area). */
export const MAX_TERRAIN_VERTICES = 19_200;
export const MAX_TOTAL_FOLIAGE_INSTANCES = 1_980;
export const MAX_ANIMAL_OBSTACLES = 420;
export const MAX_WORLD_GPU_MEMORY_MB = 48;

export interface WorldAreaPreset {
  id: 'standard' | 'wide' | 'expansive' | 'vast';
  label: string;
  shortLabel: string;
  areaMultiplier: number;
  description: string;
}

export const WORLD_AREA_PRESETS: ReadonlyArray<WorldAreaPreset> = [
  {
    id: 'standard',
    label: '标准画幅',
    shortLabel: '1×',
    areaMultiplier: 1.0,
    description: '经典绘本尺度，林木与小动物细节最紧凑',
  },
  {
    id: 'wide',
    label: '广袤原野',
    shortLabel: '2×',
    areaMultiplier: 2.0,
    description: '两倍地貌面积，外圈延展远山与林带',
  },
  {
    id: 'expansive',
    label: '辽阔疆域',
    shortLabel: '3×',
    areaMultiplier: 3.0,
    description: '三倍全景画幅，更深远的林谷层次与视野',
  },
  {
    id: 'vast',
    label: '无垠天地',
    shortLabel: '4×',
    areaMultiplier: 4.0,
    description: '四倍超大场景面积，智能控载不卡顿',
  },
];

export interface WorldAreaBudget {
  areaMultiplier: number;
  linearScale: number;
  terrainWidth: number;
  terrainDepth: number;
  terrainCenterZ: number;
  areaHectares: number;
  segX: number;
  segZ: number;
  vertexCount: number;
  /** Non-uniform center-concentration exponent (1.0 at standard 1x; >1 keeps foreground pond/meadow dense at large scales). */
  radialConcentration: number;
  /** Sublinear outer-ring vegetation quotas capped strictly to avoid OOM. */
  outerBushesCap: number;
  outerCypressesCap: number;
  outerSmallTreesCap: number;
  outerAppleTreesCap: number;
  outerSakuraTreesCap: number;
  outerFlowersCap: number;
  /** Global hard ceilings across core + outer ring combined. */
  maxBushes: number;
  maxCypresses: number;
  maxSmallTrees: number;
  maxAppleTrees: number;
  maxWillowTrees: number;
  maxSakuraTrees: number;
  maxFlowers: number;
  maxObstacles: number;
  /** Expanded camera, orbit controls, sky, moon, fog, and LOD culling ranges. */
  cameraFar: number;
  controlsMaxDistance: number;
  skyRadius: number;
  starRadius: number;
  moonDistance: number;
  fogNearScale: number;
  fogFarScale: number;
  flowerCullRadius: number;
  detailCullRadius: number;
  /** Conservative GPU+CPU buffer footprint estimate in MB for verification tests. */
  estimatedGpuMemoryMB: number;
}

export function clampWorldAreaMultiplier(value: number): number {
  if (!Number.isFinite(value)) return WORLD_AREA_MIN;
  const clamped = Math.min(WORLD_AREA_MAX, Math.max(WORLD_AREA_MIN, value));
  return Math.round(clamped * 10) / 10;
}

export function formatWorldAreaLabel(areaMultiplier: number): string {
  const safe = clampWorldAreaMultiplier(areaMultiplier);
  const formatted = Number.isInteger(safe) ? `${safe}` : safe.toFixed(1);
  return `${formatted}×`;
}

export function computeWorldAreaBudget(
  rawAreaMultiplier: number,
  options: { isHighland?: boolean; isSoftwareGl?: boolean } = {},
): WorldAreaBudget {
  const areaMultiplier = clampWorldAreaMultiplier(rawAreaMultiplier);
  const linearScale = Math.sqrt(areaMultiplier);
  const isHighland = Boolean(options.isHighland);
  const isSoftwareGl = Boolean(options.isSoftwareGl);

  const terrainWidth = Math.round(BASE_TERRAIN_WIDTH * linearScale);
  const terrainDepth = Math.round(BASE_TERRAIN_DEPTH * linearScale);
  const terrainCenterZ = Math.round(BASE_TERRAIN_CENTER_Z * (0.72 + 0.28 * linearScale));
  const areaHectares = Math.round(((terrainWidth * terrainDepth) / 10_000) * 10) / 10;

  // Adaptive sublinear tessellation: keeps foreground crisp while strictly capping vertexCount <= MAX_TERRAIN_VERTICES
  const baseSegX = isHighland ? 104 : 88;
  const baseSegZ = isHighland ? 92 : 76;
  const segBoost = 1 + Math.log2(areaMultiplier) * (isSoftwareGl ? 0.08 : 0.14);
  let segX = Math.min(isSoftwareGl ? 104 : 128, Math.round(baseSegX * segBoost));
  let segZ = Math.min(isSoftwareGl ? 92 : 112, Math.round(baseSegZ * segBoost));

  while ((segX + 1) * (segZ + 1) > MAX_TERRAIN_VERTICES) {
    segX = Math.max(64, segX - 2);
    segZ = Math.max(56, segZ - 2);
  }
  const vertexCount = (segX + 1) * (segZ + 1);

  // Subtle radial focus at larger scales keeps foreground pond/terrace geometry crisp without exploding vertices
  const radialConcentration = 1.0 + Math.max(0, linearScale - 1.0) * 0.28;

  // Sublinear extra outer-ring vegetation factor (0 at 1x, smoothly saturating toward 1.0 at 4x)
  const extraAreaFactor = Math.min(1, Math.pow(Math.max(0, areaMultiplier - 1.0) / 3.0, 0.72));
  const softScale = isSoftwareGl ? 0.72 : 1.0;

  const outerBushesCap = Math.round(180 * extraAreaFactor * softScale);
  const outerCypressesCap = Math.round(78 * extraAreaFactor * softScale);
  const outerSmallTreesCap = Math.round(42 * extraAreaFactor * softScale);
  const outerAppleTreesCap = Math.round(10 * extraAreaFactor * softScale);
  const outerSakuraTreesCap = Math.round(8 * extraAreaFactor * softScale);
  const outerFlowersCap = Math.round(110 * extraAreaFactor * softScale);

  const maxBushes = isSoftwareGl ? 760 : 940;
  const maxCypresses = isSoftwareGl ? 200 : 250;
  const maxSmallTrees = isSoftwareGl ? 115 : 145;
  const maxAppleTrees = 34;
  const maxWillowTrees = 16;
  const maxSakuraTrees = 22;
  const maxFlowers = isSoftwareGl ? 460 : 570;

  // Camera, controls, sky dome, moon & fog smoothly scale with linearScale so expanded horizons never clip
  const skyRadius = Math.round(180 * Math.max(1.0, linearScale * 1.08));
  const starRadius = Math.round(166 * Math.max(1.0, linearScale * 1.08));
  const moonDistance = Math.round(150 * Math.max(1.0, linearScale * 1.06));
  const cameraFar = Math.round(Math.max(240, skyRadius * 1.48));
  const controlsMaxDistance = Math.round(64 * (1 + (linearScale - 1) * 1.05));

  // Fog pulls back gracefully on larger worlds so distant expanded landscapes remain atmospheric and legible
  const fogNearScale = 1 + (linearScale - 1) * 0.34;
  const fogFarScale = 1 + (linearScale - 1) * 0.72;

  // Distance culling thresholds keep distant micro-details off the GPU when far away
  const flowerCullRadius = Math.round(72 + (linearScale - 1) * 28);
  const detailCullRadius = Math.round(125 + (linearScale - 1) * 62);

  // Conservative memory footprint calculation (terrain buffers + shared textures + instanced matrices + shadow map)
  const terrainBytes = vertexCount * (12 + 12 + 8 + 12 + 4 + 24) + segX * segZ * 24;
  const totalInstancedUpper =
    maxBushes + maxCypresses + maxSmallTrees + maxAppleTrees + maxWillowTrees + maxSakuraTrees + maxFlowers;
  // Each instanced item uses ~64B matrix + 12B color across ~3 layers (fill/outline/snag) + JS spec overhead
  const instancedBytes = totalInstancedUpper * 320;
  const sharedTexturesAndShadowBytes = (isSoftwareGl ? 10 : 22) * 1024 * 1024;
  const estimatedGpuMemoryMB =
    Math.round(((terrainBytes + instancedBytes + sharedTexturesAndShadowBytes) / (1024 * 1024)) * 10) / 10;

  return {
    areaMultiplier,
    linearScale,
    terrainWidth,
    terrainDepth,
    terrainCenterZ,
    areaHectares,
    segX,
    segZ,
    vertexCount,
    radialConcentration,
    outerBushesCap,
    outerCypressesCap,
    outerSmallTreesCap,
    outerAppleTreesCap,
    outerSakuraTreesCap,
    outerFlowersCap,
    maxBushes,
    maxCypresses,
    maxSmallTrees,
    maxAppleTrees,
    maxWillowTrees,
    maxSakuraTrees,
    maxFlowers,
    maxObstacles: MAX_ANIMAL_OBSTACLES,
    cameraFar,
    controlsMaxDistance,
    skyRadius,
    starRadius,
    moonDistance,
    fogNearScale,
    fogFarScale,
    flowerCullRadius,
    detailCullRadius,
    estimatedGpuMemoryMB,
  };
}

/**
 * Maps normalized plane coordinate `u` in [-1, 1] with smooth center concentration
 * (`exponent >= 1`), preserving high vertex density near the hero pond/meadow while
 * smoothly stretching outer perimeter triangles across large world areas.
 */
export function mapConcentratedAxis(u: number, exponent: number): number {
  if (exponent <= 1.001) return u;
  const sign = u < 0 ? -1 : 1;
  const absU = Math.min(1, Math.abs(u));
  const linearPart = 0.56 * absU;
  const curvedPart = 0.44 * Math.pow(absU, exponent);
  return sign * (linearPart + curvedPart);
}
