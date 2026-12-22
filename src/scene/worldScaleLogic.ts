/**
 * Pure world-area scaling, memory-budget & exploration-bounds calculations.
 *
 * Allows users to expand and configure the total terrain area (1.0x to 4.0x area,
 * i.e. ~13.0 ha up to ~52.1 ha) with lush multi-layered outer forests while
 * enforcing strict hard ceilings on terrain vertex buffers, instanced foliage
 * counts, physics/navigation obstacles, and render/cull distances so large scenes
 * never trigger OOM or GPU stalls.
 */

export const WORLD_AREA_MIN = 1.0;
export const WORLD_AREA_MAX = 4.0;
export const BASE_TERRAIN_WIDTH = 392;
export const BASE_TERRAIN_DEPTH = 332;
export const BASE_TERRAIN_CENTER_Z = -48;

export type PowerProfile = 'balanced' | 'eco' | 'ultraEco';

export interface PowerProfilePreset {
  id: PowerProfile;
  label: string;
  shortLabel: string;
  description: string;
}

export const POWER_PROFILE_PRESETS: ReadonlyArray<PowerProfilePreset> = [
  {
    id: 'balanced',
    label: '均衡',
    shortLabel: '均衡',
    description: '30 FPS 流畅画质与实时柔影，被软件遮挡的屏幕自动休眠',
  },
  {
    id: 'eco',
    label: '省电',
    shortLabel: '省电',
    description: '20 FPS + 1× 渲染比例 + 遮挡自动休眠，大幅降耗',
  },
  {
    id: 'ultraEco',
    label: '极致省电',
    shortLabel: '极致',
    description: '12 FPS + 关闭动态阴影 + 遮挡自动休眠，适合电池续航',
  },
];

export interface PowerProfileRuntimeConfig {
  profile: PowerProfile;
  steadyFrameMs: number;
  transitionFrameMs: number;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowWindInterval: number;
  shadowCooldown: number;
  shadowRotThreshold: number;
  cloudUpdateInterval: number;
  ecosystemSyncInterval: number;
  pauseWhenOccluded: boolean;
}

export function sanitizePowerProfile(value: unknown, fallback: PowerProfile = 'balanced'): PowerProfile {
  if (value === 'balanced' || value === 'eco' || value === 'ultraEco') {
    return value;
  }
  return fallback;
}

export function computePowerProfileConfig(
  rawProfile: PowerProfile,
  options: { isWallpaperMode?: boolean; isSoftwareGl?: boolean } = {},
): PowerProfileRuntimeConfig {
  const profile = sanitizePowerProfile(rawProfile);
  const isWallpaperMode = Boolean(options.isWallpaperMode);
  const isSoftwareGl = Boolean(options.isSoftwareGl);

  if (profile === 'ultraEco') {
    return {
      profile,
      steadyFrameMs: 1000 / 12,
      transitionFrameMs: 1000 / 24,
      maxPixelRatio: isSoftwareGl ? 0.85 : 0.85,
      shadowsEnabled: false,
      shadowWindInterval: 2.0,
      shadowCooldown: 1.0,
      shadowRotThreshold: 0.08,
      cloudUpdateInterval: 0.33,
      ecosystemSyncInterval: 0.25,
      pauseWhenOccluded: true,
    };
  }

  if (profile === 'eco') {
    return {
      profile,
      steadyFrameMs: 1000 / 20,
      transitionFrameMs: 1000 / 30,
      maxPixelRatio: 1.0,
      shadowsEnabled: !isSoftwareGl,
      shadowWindInterval: 1.25,
      shadowCooldown: 0.65,
      shadowRotThreshold: 0.06,
      cloudUpdateInterval: 0.20,
      ecosystemSyncInterval: 0.16,
      pauseWhenOccluded: true,
    };
  }

  return {
    profile: 'balanced',
    steadyFrameMs: isWallpaperMode ? 1000 / 30 : 0,
    transitionFrameMs: isWallpaperMode ? 1000 / 45 : 0,
    maxPixelRatio: isSoftwareGl ? 1.0 : isWallpaperMode ? 1.25 : 1.5,
    shadowsEnabled: !isSoftwareGl,
    shadowWindInterval: isWallpaperMode ? 0.55 : 0.15,
    shadowCooldown: isWallpaperMode ? 0.30 : 0.065,
    shadowRotThreshold: isWallpaperMode ? 0.045 : 0.018,
    cloudUpdateInterval: isWallpaperMode ? 0.10 : 0.033,
    ecosystemSyncInterval: 0.10,
    pauseWhenOccluded: true,
  };
}

/** Hard memory-safety ceilings (never exceeded even at 4.0x scene area). */
export const MAX_TERRAIN_VERTICES = 22_500;
export const MAX_TOTAL_FOLIAGE_INSTANCES = 6_800;
export const MAX_ANIMAL_OBSTACLES = 720;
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
    description: '四倍标准广袤森林（约 13 公顷），林谷与外圈密林连绵自然',
  },
  {
    id: 'wide',
    label: '广袤原野',
    shortLabel: '2×',
    areaMultiplier: 2.0,
    description: '双倍广袤林域（约 26 公顷），更深远的密林群落与山脊层次',
  },
  {
    id: 'expansive',
    label: '辽阔疆域',
    shortLabel: '3×',
    areaMultiplier: 3.0,
    description: '三倍辽阔林海（约 39 公顷），全景俯瞰起伏林谷',
  },
  {
    id: 'vast',
    label: '无垠天地',
    shortLabel: '4×',
    areaMultiplier: 4.0,
    description: '四倍无垠森林疆域（约 52 公顷），全图漫游且控载防溢出',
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
  /** Lush outer-ring vegetation quotas (all sharing existing instanced geometries -> 0 extra draw calls). */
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
  const baseSegX = isHighland ? 116 : 104;
  const baseSegZ = isHighland ? 104 : 92;
  const segBoost = 1 + Math.log2(areaMultiplier) * (isSoftwareGl ? 0.08 : 0.14);
  let segX = Math.min(isSoftwareGl ? 116 : 148, Math.round(baseSegX * segBoost));
  let segZ = Math.min(isSoftwareGl ? 104 : 132, Math.round(baseSegZ * segBoost));

  while ((segX + 1) * (segZ + 1) > MAX_TERRAIN_VERTICES) {
    segX = Math.max(64, segX - 2);
    segZ = Math.max(56, segZ - 2);
  }
  const vertexCount = (segX + 1) * (segZ + 1);

  // Subtle radial focus keeps foreground pond/terrace geometry crisp on the expanded 392x332+ world
  const radialConcentration = 1.26 + Math.max(0, linearScale - 1.0) * 0.28;

  // Rich outer-ring woodland growth active from 1.0x up to 4.0x (reuses shared InstancedMesh geometries/materials)
  const outerAreaFactor = 0.56 + 0.44 * Math.min(1, Math.pow(Math.max(0, areaMultiplier - 1.0) / 3.0, 0.78));
  const softScale = isSoftwareGl ? 0.72 : 1.0;

  const outerBushesCap = Math.round(2_050 * outerAreaFactor * softScale);
  const outerCypressesCap = Math.round(920 * outerAreaFactor * softScale);
  const outerSmallTreesCap = Math.round(900 * outerAreaFactor * softScale);
  const outerAppleTreesCap = Math.round(120 * outerAreaFactor * softScale);
  const outerSakuraTreesCap = Math.round(108 * outerAreaFactor * softScale);
  const outerFlowersCap = Math.round(1_080 * outerAreaFactor * softScale);

  const maxBushes = isSoftwareGl ? 1_950 : 2_650;
  const maxCypresses = isSoftwareGl ? 780 : 1_080;
  const maxSmallTrees = isSoftwareGl ? 720 : 1_020;
  const maxAppleTrees = isSoftwareGl ? 110 : 150;
  const maxWillowTrees = 24;
  const maxSakuraTrees = isSoftwareGl ? 95 : 130;
  const maxFlowers = isSoftwareGl ? 1_150 : 1_550;

  // Camera, controls, sky dome, moon & fog smoothly scale so 4x zoom & low oblique pitches never expose edges
  const skyRadius = Math.round(1280 * Math.max(1.0, linearScale * 0.85));
  const starRadius = Math.round(skyRadius * 0.94);
  const moonDistance = Math.round(skyRadius * 0.84);
  const cameraFar = Math.round(Math.max(2400, skyRadius * 1.75));
  const controlsMaxDistance = Math.round(110 * (1 + (linearScale - 1) * 1.15));

  // Fog pulls back gracefully on larger worlds so distant expanded landscapes remain atmospheric and legible
  const fogNearScale = 1.25 + (linearScale - 1) * 0.55;
  const fogFarScale = 1.45 + (linearScale - 1) * 0.95;

  // Camera-relative distance culling thresholds keep distant micro-details off the GPU when exploring far regions
  const flowerCullRadius = Math.round(125 + (linearScale - 1) * 45);
  const detailCullRadius = Math.round(210 + (linearScale - 1) * 95);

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

export interface CameraExploreBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ClampedCameraPose {
  targetX: number;
  targetY: number;
  targetZ: number;
  camX: number;
  camY: number;
  camZ: number;
}

/**
 * Keeps interactive mouse-panned camera & orbit focus cleanly inside the expanded
 * terrain bounds and gracefully above hillsides so users can explore any corner
 * of the 1x–4x landscape without clipping underground or leaving the world.
 */
export function clampCameraExplorePose(
  targetX: number,
  targetY: number,
  targetZ: number,
  camX: number,
  camY: number,
  camZ: number,
  bounds: CameraExploreBounds,
  sampleGroundY: (x: number, z: number) => number,
  margin = 34,
): ClampedCameraPose {
  const safeMargin = Math.min(margin, Math.max(12, (bounds.maxX - bounds.minX) * 0.24));
  const minX = bounds.minX + safeMargin;
  const maxX = bounds.maxX - safeMargin;
  const minZ = bounds.minZ + safeMargin;
  const maxZ = bounds.maxZ - safeMargin;

  const nextTargetX = Math.max(minX, Math.min(maxX, targetX));
  const nextTargetZ = Math.max(minZ, Math.min(maxZ, targetZ));
  const dx = nextTargetX - targetX;
  const dz = nextTargetZ - targetZ;

  const targetGroundY = sampleGroundY(nextTargetX, nextTargetZ);
  const minTargetY = targetGroundY + 0.5;
  const maxTargetY = targetGroundY + 9.0;
  const nextTargetY = Math.max(minTargetY, Math.min(maxTargetY, targetY));
  const dy = nextTargetY - targetY;

  const camMargin = Math.max(10, safeMargin * 0.45);
  const nextCamX = Math.max(bounds.minX + camMargin, Math.min(bounds.maxX - camMargin, camX + dx));
  const nextCamZ = Math.max(bounds.minZ + camMargin, Math.min(bounds.maxZ - camMargin, camZ + dz));
  const camGroundY = sampleGroundY(nextCamX, nextCamZ);
  const nextCamY = Math.max(camGroundY + 1.6, camY + dy);

  return {
    targetX: nextTargetX,
    targetY: nextTargetY,
    targetZ: nextTargetZ,
    camX: nextCamX,
    camY: nextCamY,
    camZ: nextCamZ,
  };
}

export function computeHorizonSkirtRadius(skyRadius: number): number {
  const safeSky = Number.isFinite(skyRadius) ? Math.max(300, skyRadius) : 920;
  return Math.round(safeSky * 0.93);
}

/**
 * Samples a point on the seamless inner-rectangle-to-outer-circle horizon terrain skirt.
 * `s` in [0, 1) traverses the 4 edges of the main terrain perimeter; `t` in [0, 1] moves radially
 * outward from slightly inside the terrain seam (`t = 0`) to a full 360° circle (`t = 1`).
 */
export function sampleHorizonSkirtPoint(
  s: number,
  t: number,
  halfW: number,
  halfD: number,
  centerZ: number,
  outerRadius: number,
  terrainPreset: 'valley' | 'highland' | 'plains',
  sampleBaseHeight: (x: number, z: number) => number,
): { x: number; y: number; z: number; ridgeFactor: number; farBlend: number } {
  const wrappedS = ((s % 1) + 1) % 1;
  const clampedT = Math.max(0, Math.min(1, t));
  const innerHalfW = Math.max(10, halfW - 1.5);
  const innerHalfD = Math.max(10, halfD - 1.5);

  const edgePos = wrappedS * 4;
  let innerX = 0;
  let innerZ = centerZ;
  if (edgePos < 1) {
    const u = edgePos * 2 - 1;
    innerX = u * innerHalfW;
    innerZ = centerZ + innerHalfD;
  } else if (edgePos < 2) {
    const u = (edgePos - 1) * 2 - 1;
    innerX = innerHalfW;
    innerZ = centerZ + innerHalfD - (u + 1) * innerHalfD;
  } else if (edgePos < 3) {
    const u = (edgePos - 2) * 2 - 1;
    innerX = innerHalfW - (u + 1) * innerHalfW;
    innerZ = centerZ - innerHalfD;
  } else {
    const u = (edgePos - 3) * 2 - 1;
    innerX = -innerHalfW;
    innerZ = centerZ - innerHalfD + (u + 1) * innerHalfD;
  }

  const angle = Math.atan2(innerZ - centerZ, innerX);
  const outerX = Math.cos(angle) * outerRadius;
  const outerZ = centerZ + Math.sin(angle) * outerRadius;

  const progress = Math.pow(clampedT, 1.85);
  const x = innerX + (outerX - innerX) * progress;
  const z = innerZ + (outerZ - innerZ) * progress;

  const baseY = sampleBaseHeight(innerX, innerZ);
  let y: number;
  let ridgeFactor = 0;

  if (clampedT <= 0.001) {
    // Tuck slightly under the main terrain edge to prevent z-fighting with zero visible gap
    y = baseY - 0.04;
  } else {
    const sampleY = sampleBaseHeight(x, z);
    // Smoothly blend away from detailed inner terrain toward calm layered horizon hills
    const farEase = clampedT * clampedT * (3 - 2 * clampedT);
    const wave1 = Math.sin(x * 0.013 + 0.5) * Math.cos(z * 0.011 - 0.4);
    const wave2 = Math.sin(x * 0.024 - z * 0.019 + 1.1) * 0.52;
    const wave3 = Math.cos(x * 0.0065 + z * 0.0075) * 0.85;

    const amp =
      terrainPreset === 'highland' ? 26.0 : terrainPreset === 'plains' ? 4.8 : 15.5;
    const horizonBase =
      terrainPreset === 'highland' ? 9.5 : terrainPreset === 'plains' ? 3.5 : 5.4;
    // Smoothly calm distant ridge undulations toward a level atmospheric horizon rim near t -> 1
    const rimT = Math.max(0, Math.min(1, (clampedT - 0.56) / 0.40));
    const rimSmooth = rimT * rimT * (3 - 2 * rimT);
    const edgeFade = 1.0 - rimSmooth;
    const rollingHills = horizonBase + (wave1 + wave2 + wave3) * amp * 0.42 * edgeFade;

    ridgeFactor = Math.max(0, Math.min(1, (wave1 + wave2) * 0.5 + 0.5)) * (0.3 + 0.7 * edgeFade);
    const hillWeight = Math.min(1, clampedT * 1.45);
    const seamSafeSample = sampleY * (1 - farEase * 0.85) + rollingHills * (farEase * 0.85);
    const blended = baseY * (1 - hillWeight) + seamSafeSample * hillWeight;
    const seamDrop = (1 - Math.min(1, clampedT / 0.08)) * 0.04;
    y = blended - seamDrop;
  }

  return {
    x,
    y,
    z,
    ridgeFactor,
    farBlend: Math.min(1, Math.pow(clampedT, 0.75)),
  };
}

export interface DistantForestGrovePlacement {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yaw: number;
  radialT: number;
  farBlend: number;
  evergreenMix: number;
  colorVariant: number;
  variant: 0 | 1;
}

/**
 * Generates deterministic 3D distant forest canopy groves extending organically beyond
 * the main rectangular terrain edge onto the inner-to-mid horizon skirt (`t in [0.006, 0.36]`).
 * Breaks up the straight forest perimeter into natural wooded bays & distant treeline silhouettes
 * that dissolve progressively into aerial mountain haze and the sky dome.
 */
export function generateDistantForestBeltPlacements(params: {
  halfW: number;
  halfD: number;
  centerZ: number;
  outerRadius: number;
  terrainPreset: 'valley' | 'highland' | 'plains';
  linearScale: number;
  sampleBaseHeight: (x: number, z: number) => number;
  seed?: number;
  isSoftwareGl?: boolean;
}): DistantForestGrovePlacement[] {
  const {
    halfW,
    halfD,
    centerZ,
    outerRadius,
    terrainPreset,
    linearScale,
    sampleBaseHeight,
    seed = 202607,
    isSoftwareGl = false,
  } = params;

  let s = ((seed >>> 0) || 1) % 2147483647;
  if (s <= 0) s = 1337;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const angularBins = isSoftwareGl ? 68 : 104;
  const radialLayers = isSoftwareGl ? 6 : 8;
  const isPlains = terrainPreset === 'plains';
  const isHighland = terrainPreset === 'highland';
  const scaleBoost = 0.94 + Math.max(0, linearScale - 1.0) * 0.28;

  const placements: DistantForestGrovePlacement[] = [];

  for (let layer = 0; layer < radialLayers; layer++) {
    const layerNorm = (layer + 0.5) / radialLayers;
    // Denser near the inner forest seam, gradually widening as canopy masses become broader farther out
    const baseLayerT = 0.008 + Math.pow(layerNorm, 1.32) * 0.29;

    for (let bin = 0; bin < angularBins; bin++) {
      const jitterS = (bin + 0.14 + rand() * 0.72) / angularBins;
      const angle = jitterS * Math.PI * 2;
      // Organic multi-harmonic treeline wave so outer canopy never forms a rigid rectangle or ring
      const waveReach =
        0.25 +
        0.055 * Math.sin(angle * 3.0 + 0.7) +
        0.038 * Math.cos(angle * 5.0 - 1.15) +
        0.022 * Math.sin(angle * 9.0 + 2.3);
      const jitterT = baseLayerT + (rand() - 0.5) * (0.028 + layerNorm * 0.026);
      const t = Math.max(0.005, Math.min(0.38, jitterT));

      // Feathered thinning near outer treeline boundary for natural misty grove pockets
      if (t > waveReach) {
        const excess = (t - waveReach) / 0.10;
        if (excess >= 1.0 || rand() < excess * 0.85) continue;
      }

      const pt = sampleHorizonSkirtPoint(
        jitterS,
        t,
        halfW,
        halfD,
        centerZ,
        outerRadius,
        terrainPreset,
        sampleBaseHeight,
      );

      // Delicate multi-layered treeline proportions: finer near the 3D forest edge, gently tapering into rolling wooded hills near waveReach
      const depthGrow = 0.84 + Math.min(1, t / 0.24) * 0.44;
      const taperProgress = Math.max(
        0,
        Math.min(1, (t - waveReach * 0.56) / Math.max(0.06, waveReach * 0.52)),
      );
      const outerTaper = 1.0 - Math.pow(taperProgress, 1.25) * 0.46;
      const baseWidth = (4.0 + rand() * 3.4) * depthGrow * scaleBoost;
      const heightVar = 0.78 + Math.pow(rand(), 1.32) * 0.78;
      const baseHeight = Math.max(
        2.2,
        ((isPlains ? 4.8 : isHighland ? 5.6 : 5.2) * heightVar) *
          depthGrow *
          outerTaper *
          scaleBoost,
      );

      const variant: 0 | 1 =
        isHighland
          ? rand() < 0.62
            ? 1
            : 0
          : isPlains
            ? rand() < 0.32
              ? 1
              : 0
            : rand() < 0.48
              ? 1
              : 0;

      // Embed base gently into the skirt slope so groves never float on hillsides
      const seatedY = pt.y - baseHeight * 0.22;

      placements.push({
        x: pt.x,
        y: seatedY,
        z: pt.z,
        scaleX: baseWidth * (0.90 + rand() * 0.24),
        scaleY: baseHeight,
        scaleZ: baseWidth * (0.88 + rand() * 0.24),
        yaw: rand() * Math.PI * 2,
        radialT: t,
        farBlend: pt.farBlend,
        evergreenMix: variant === 1 ? 0.62 + rand() * 0.34 : 0.18 + rand() * 0.46,
        colorVariant: rand(),
        variant,
      });
    }
  }

  return placements;
}
