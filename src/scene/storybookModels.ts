import * as THREE from 'three';
import type { StorybookTexturePack } from './storybookTextures';
import type { PropKind } from './physicsLogic';
import type { SeasonalFlowerSpecies } from './terrainMath';

export const INK_COLOR = 0x1e2c22;

export interface HorizonAtmosphereUniforms {
  uHorizonColor: { value: THREE.Color };
  uMidSkyColor: { value: THREE.Color };
  uTopColor: { value: THREE.Color };
  uWarmGlowColor: { value: THREE.Color };
  uWarmGlowStrength: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uIsNight: { value: number };
  uFogRange: { value: THREE.Vector2 };
  uValleyMistBaseY: { value: number };
  uValleyMistStrength: { value: number };
  uDistantForestDark: { value: THREE.Color };
  uDistantForestLight: { value: THREE.Color };
}

export function createHorizonAtmosphereUniforms(): HorizonAtmosphereUniforms {
  return {
    uHorizonColor: { value: new THREE.Color('#E6F0E6') },
    uMidSkyColor: { value: new THREE.Color('#9ECBE4') },
    uTopColor: { value: new THREE.Color('#63A6D6') },
    uWarmGlowColor: { value: new THREE.Color('#FFF4D4') },
    uWarmGlowStrength: { value: 0.28 },
    uSunDir: { value: new THREE.Vector3(-0.45, 0.74, 0.5).normalize() },
    uIsNight: { value: 0.0 },
    uFogRange: { value: new THREE.Vector2(56, 360) },
    uValleyMistBaseY: { value: 4.5 },
    uValleyMistStrength: { value: 0.34 },
    uDistantForestDark: { value: new THREE.Color('#2E503C') },
    uDistantForestLight: { value: new THREE.Color('#5A8254') },
  };
}

/**
 * Shared directional + elevation-aware atmospheric sky mist GLSL helpers used identically
 * by the sky dome, moon backdrop, clouds, main terrain, main forest trees/outlines,
 * 3D distant forest belt, and horizon skirt so every pixel dissolves 100% seamlessly
 * into the exact sky dome color directly behind it along the same camera ray.
 */
export const HORIZON_SKY_MIST_GLSL = `
vec3 computeHorizonSkyMist(
  vec3 viewDir,
  vec3 horizonColor,
  vec3 warmGlowColor,
  float warmGlowStrength,
  vec3 sunDir,
  float azimWeight
) {
  vec2 hView = viewDir.xz;
  vec2 hSun = sunDir.xz;
  float vLen = length(hView);
  float sLen = length(hSun);
  float azimDot = (vLen > 0.0001 && sLen > 0.0001)
    ? max(dot(hView / vLen, hSun / sLen), 0.0)
    : 0.0;
  float sunAzimGlow = pow(azimDot, 2.4) * clamp(azimWeight, 0.0, 1.0);
  float glowMix = clamp((0.16 + 0.84 * sunAzimGlow) * warmGlowStrength * 0.48, 0.0, 0.52);
  return mix(horizonColor, warmGlowColor, glowMix);
}

vec3 computeAtmosphericSkyBase(
  vec3 viewDir,
  vec3 horizonColor,
  vec3 midSkyColor,
  vec3 topColor,
  vec3 warmGlowColor,
  float warmGlowStrength,
  vec3 sunDir
) {
  float up = clamp(viewDir.y, 0.0, 1.0);
  vec3 horizonMist = computeHorizonSkyMist(
    viewDir,
    horizonColor,
    warmGlowColor,
    warmGlowStrength,
    sunDir,
    1.0
  );
  // Smooth horizon mist cushion -> delicate storybook mid-sky -> zenith (rich depth even at 15deg pitch)
  vec3 col = mix(horizonMist, midSkyColor, smoothstep(0.010, 0.24, up));
  col = mix(col, topColor, smoothstep(0.18, 0.72, up));

  // Upper low-elevation warm glow continuation above horizon mist cushion
  float sunDot = max(dot(viewDir, sunDir), 0.0);
  float upperWarmBand = smoothstep(0.0, 0.12, up) * (1.0 - smoothstep(0.08, 0.38, up));
  float sunAzimuthGlow = pow(sunDot, 2.4);
  col = mix(
    col,
    warmGlowColor,
    clamp(upperWarmBand * (0.14 + 0.86 * sunAzimuthGlow) * warmGlowStrength * 0.44, 0.0, 0.48)
  );
  return col;
}
`;

export const UNIFIED_ATMO_FOG_UNIFORM_DECLS = `
uniform vec3 uAtmoHorizonColor;
uniform vec3 uAtmoMidSkyColor;
uniform vec3 uAtmoTopColor;
uniform vec3 uAtmoWarmGlowColor;
uniform float uAtmoWarmGlowStrength;
uniform vec3 uAtmoSunDir;
uniform float uAtmoIsNight;
varying vec3 vAtmoWorldPos;
${HORIZON_SKY_MIST_GLSL}
`;

export const UNIFIED_ATMO_FOG_FRAGMENT_CHUNK = `
#ifdef USE_FOG
  vec3 atmoDelta = vAtmoWorldPos - cameraPosition;
  float atmoDist = length(atmoDelta);
  vec3 atmoViewDir = atmoDist > 0.0001 ? (atmoDelta / atmoDist) : vec3(0.0, 0.0, -1.0);
  vec3 atmoSunNorm = normalize(uAtmoSunDir);
  float distFog = smoothstep(fogNear, fogFar, atmoDist);

  vec3 atmoSkyLinear = computeAtmosphericSkyBase(
    atmoViewDir,
    uAtmoHorizonColor,
    uAtmoMidSkyColor,
    uAtmoTopColor,
    uAtmoWarmGlowColor,
    uAtmoWarmGlowStrength,
    atmoSunNorm
  );
  vec3 atmoAerialLinear = mix(atmoSkyLinear, uAtmoMidSkyColor, uAtmoIsNight > 0.5 ? 0.30 : 0.22);
  vec3 atmoAerialOut = linearToOutputTexel(vec4(atmoAerialLinear, 1.0)).rgb;
  vec3 atmoSkyOut = linearToOutputTexel(vec4(atmoSkyLinear, 1.0)).rgb;

  // Stage 1: Subtle mid-far aerial haze peaking gracefully before full sky dissolution
  float aerialMask = smoothstep(fogNear * 0.68, fogFar * 0.84, atmoDist) * (1.0 - distFog) * (uAtmoIsNight > 0.5 ? 0.24 : 0.26);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, atmoAerialOut, clamp(aerialMask, 0.0, 0.32));

  // Stage 2: Exact monotonic 100% sky-dome dissolution at fogFar (zero depth inversion, zero color step)
  gl_FragColor.rgb = mix(gl_FragColor.rgb, atmoSkyOut, distFog);
#endif
`;

function bindAtmoFogUniforms(
  uniforms: Record<string, THREE.IUniform>,
  atmo: HorizonAtmosphereUniforms,
): void {
  uniforms.uAtmoHorizonColor = atmo.uHorizonColor;
  uniforms.uAtmoMidSkyColor = atmo.uMidSkyColor;
  uniforms.uAtmoTopColor = atmo.uTopColor;
  uniforms.uAtmoWarmGlowColor = atmo.uWarmGlowColor;
  uniforms.uAtmoWarmGlowStrength = atmo.uWarmGlowStrength;
  uniforms.uAtmoSunDir = atmo.uSunDir;
  uniforms.uAtmoIsNight = atmo.uIsNight;
}

export interface ForestWindUniforms {
  uWindTime: { value: number };
  uWindPhase: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uWindStrength: { value: number };
  uGustOrigin: { value: THREE.Vector4 }; // (x, z, radius, strength)
  uGustDir: { value: THREE.Vector2 };
  uSnowAmount: { value: number }; // [0..1] accumulated snow depth on trees & grass
  atmo?: HorizonAtmosphereUniforms;
}

export interface WindSwayConfig {
  heightRef: number;
  flex: number;
  baseOffset?: number;
}

export interface SnowSurfaceConfig {
  slopeMin?: number;
  slopeMax?: number;
  maxBlend?: number;
  useTerrainSuppress?: boolean;
}

export function createForestWindUniforms(): ForestWindUniforms {
  return {
    uWindTime: { value: 0 },
    uWindPhase: { value: 0 },
    uWindDir: { value: new THREE.Vector2(Math.sin((75 * Math.PI) / 180), -Math.cos((75 * Math.PI) / 180)) },
    uWindStrength: { value: 0.7 },
    uGustOrigin: { value: new THREE.Vector4(0, 0, 0, 0) },
    uGustDir: { value: new THREE.Vector2(1, 0) },
    uSnowAmount: { value: 0 },
  };
}

const WIND_SWAY_UNIFORM_DECLS = `
uniform float uWindTime;
uniform float uWindPhase;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform vec4 uGustOrigin;
uniform vec2 uGustDir;
uniform float uWindHeightRef;
uniform float uWindFlex;
uniform float uWindBaseOffset;

vec3 computeStorybookWindOffset(vec3 worldBase, vec3 origWorldPos, float localY, float baseScaleY) {
  float hNorm = clamp((localY + uWindBaseOffset) / max(0.05, uWindHeightRef), 0.0, 1.45);
  float hCurve = hNorm * sqrt(hNorm);
  float worldH = max(0.0, origWorldPos.y - worldBase.y) + uWindBaseOffset * baseScaleY;

  float waveCoord = dot(worldBase.xz, uWindDir) * 0.105;
  float crossCoord = dot(worldBase.xz, vec2(-uWindDir.y, uWindDir.x)) * 0.075;
  float treeSeed = fract(sin(dot(worldBase.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.28318;

  float primaryWave = sin(uWindPhase * 1.35 - waveCoord + sin(crossCoord) * 1.35);
  float secondaryWave = sin(uWindPhase * 2.45 + treeSeed) * 0.42;
  float crossFlutter = sin(uWindPhase * 1.95 + treeSeed * 1.65 - waveCoord * 0.55) * 0.25;

  float leanAngle = clamp(
    uWindStrength * (0.076 + 0.038 * primaryWave + 0.018 * secondaryWave),
    -0.36,
    0.36
  );
  float crossAngle = uWindStrength * 0.022 * crossFlutter;

  vec2 toTree = worldBase.xz - uGustOrigin.xy;
  float gustDist = length(toTree);
  float gustMask = uGustOrigin.z > 0.01 ? (smoothstep(uGustOrigin.z, 0.0, gustDist) * uGustOrigin.w) : 0.0;
  float gustWave = sin(uWindTime * 6.2 - gustDist * 0.52) * 0.28 + 0.72;
  vec2 gustPush = uGustDir * (gustMask * gustWave * 0.28);

  vec2 perpDir = vec2(-uWindDir.y, uWindDir.x);
  vec2 horiz = (uWindDir * leanAngle + perpDir * crossAngle + gustPush) * (worldH * hCurve * uWindFlex);
  float dropY = -min(length(horiz) * 0.16 * hCurve, worldH * 0.18);
  return vec3(horiz.x, dropY, horiz.y);
}
`;

/**
 * Exact CPU mirror of the GLSL `computeStorybookWindOffset` vertex shader so birds perched
 * on instanced bare branches stay 1:1 locked to swaying wood even in strong winds & gusts.
 */
export function computeStorybookWindOffsetCpu(
  worldBaseX: number,
  worldBaseY: number,
  worldBaseZ: number,
  origWorldY: number,
  localY: number,
  baseScaleY: number,
  windUniforms: ForestWindUniforms,
  config: WindSwayConfig,
  out: THREE.Vector3,
): THREE.Vector3 {
  const baseOffset = config.baseOffset ?? 0;
  const heightRef = Math.max(0.05, config.heightRef);
  const hNorm = Math.min(1.45, Math.max(0, (localY + baseOffset) / heightRef));
  const hCurve = hNorm * Math.sqrt(hNorm);
  const worldH = Math.max(0, origWorldY - worldBaseY) + baseOffset * baseScaleY;

  const wd = windUniforms.uWindDir.value;
  const windPhase = windUniforms.uWindPhase.value;
  const windStrength = windUniforms.uWindStrength.value;
  const windTime = windUniforms.uWindTime.value;
  const gustOrigin = windUniforms.uGustOrigin.value;
  const gustDir = windUniforms.uGustDir.value;

  const waveCoord = (worldBaseX * wd.x + worldBaseZ * wd.y) * 0.105;
  const crossCoord = (worldBaseX * -wd.y + worldBaseZ * wd.x) * 0.075;
  const sinSeed = Math.sin(worldBaseX * 12.9898 + worldBaseZ * 78.233) * 43758.5453;
  const treeSeed = (sinSeed - Math.floor(sinSeed)) * 6.28318;

  const primaryWave = Math.sin(windPhase * 1.35 - waveCoord + Math.sin(crossCoord) * 1.35);
  const secondaryWave = Math.sin(windPhase * 2.45 + treeSeed) * 0.42;
  const crossFlutter = Math.sin(windPhase * 1.95 + treeSeed * 1.65 - waveCoord * 0.55) * 0.25;

  const leanAngle = Math.max(
    -0.36,
    Math.min(0.36, windStrength * (0.076 + 0.038 * primaryWave + 0.018 * secondaryWave)),
  );
  const crossAngle = windStrength * 0.022 * crossFlutter;

  const toTreeX = worldBaseX - gustOrigin.x;
  const toTreeZ = worldBaseZ - gustOrigin.y;
  const gustDist = Math.hypot(toTreeX, toTreeZ);
  let gustMask = 0;
  if (gustOrigin.z > 0.01) {
    const t = Math.max(0, Math.min(1, (gustOrigin.z - gustDist) / gustOrigin.z));
    gustMask = t * t * (3 - 2 * t) * gustOrigin.w;
  }
  const gustWave = Math.sin(windTime * 6.2 - gustDist * 0.52) * 0.28 + 0.72;
  const gustPushX = gustDir.x * (gustMask * gustWave * 0.28);
  const gustPushZ = gustDir.y * (gustMask * gustWave * 0.28);

  const perpX = -wd.y;
  const perpZ = wd.x;
  const scaleFactor = worldH * hCurve * config.flex;
  const horizX = (wd.x * leanAngle + perpX * crossAngle + gustPushX) * scaleFactor;
  const horizZ = (wd.y * leanAngle + perpZ * crossAngle + gustPushZ) * scaleFactor;
  const horizLen = Math.hypot(horizX, horizZ);
  const dropY = -Math.min(horizLen * 0.16 * hCurve, worldH * 0.18);
  return out.set(horizX, dropY, horizZ);
}

const WIND_PROJECT_VERTEX_CHUNK = `
vec4 windOrigLocal = vec4( position, 1.0 );
vec4 windTransLocal = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  vec3 windWorldBase = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  vec3 windOrigWorld = ( modelMatrix * instanceMatrix * windOrigLocal ).xyz;
  vec4 windWorldPos = modelMatrix * instanceMatrix * windTransLocal;
  float windScaleY = length( instanceMatrix[1].xyz );
#else
  vec3 windWorldBase = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  vec3 windOrigWorld = ( modelMatrix * windOrigLocal ).xyz;
  vec4 windWorldPos = modelMatrix * windTransLocal;
  float windScaleY = length( modelMatrix[1].xyz );
#endif
windWorldPos.xyz += computeStorybookWindOffset( windWorldBase, windOrigWorld, position.y, windScaleY );
vec4 mvPosition = viewMatrix * windWorldPos;
gl_Position = projectionMatrix * mvPosition;
`;

const SNOW_FRAG_UNIFORM_DECLS = `
uniform float uSnowAmount;
uniform float uSnowSlopeMin;
uniform float uSnowSlopeMax;
uniform float uSnowMaxBlend;
varying float vSnowUp;
varying vec3 vSnowWorldPos;
varying float vSnowSuppress;
`;

const SNOW_COLOR_FRAGMENT_CHUNK = `
#include <color_fragment>
if (uSnowAmount > 0.004) {
  float snowPatch1 = sin(vSnowWorldPos.x * 0.34 + sin(vSnowWorldPos.z * 0.27) * 1.45) * 0.5 + 0.5;
  float snowPatch2 = cos(vSnowWorldPos.x * 1.08 - vSnowWorldPos.z * 0.92 + sin(vSnowWorldPos.y * 1.4) * 0.6) * 0.5 + 0.5;
  float snowNoise = snowPatch1 * 0.62 + snowPatch2 * 0.38;
  float upScore = smoothstep(uSnowSlopeMin, uSnowSlopeMax, vSnowUp);
  float snowThresh = mix(0.96, -0.14, uSnowAmount);
  float snowMask = smoothstep(snowThresh, snowThresh + 0.32, upScore * 0.86 + snowNoise * 0.38)
                 * smoothstep(0.0, 0.12, uSnowAmount)
                 * (1.0 - clamp(vSnowSuppress, 0.0, 1.0));
  vec3 snowColor = mix(vec3(0.84, 0.90, 0.96), vec3(0.97, 0.985, 1.0), clamp(vSnowUp * 0.55 + 0.45, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowMask * uSnowMaxBlend);
}
`;

/**
 * Injects GPU world-space snow accumulation & patchy sunlight-melting into a static Three.js material
 * (meadow terrain, shoreline stones, footpath stones, or hero tree trunk).
 */
export function applySnowCoverToMaterial<T extends THREE.Material>(
  mat: T,
  snowUniform: { value: number },
  config: SnowSurfaceConfig = {},
  atmoUniforms?: HorizonAtmosphereUniforms,
): T {
  const slopeMin = config.slopeMin ?? 0.24;
  const slopeMax = config.slopeMax ?? 0.82;
  const maxBlend = config.maxBlend ?? 0.92;
  const useSuppress = Boolean(config.useTerrainSuppress);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowAmount = snowUniform;
    shader.uniforms.uSnowSlopeMin = { value: slopeMin };
    shader.uniforms.uSnowSlopeMax = { value: slopeMax };
    shader.uniforms.uSnowMaxBlend = { value: maxBlend };
    if (atmoUniforms) {
      bindAtmoFogUniforms(shader.uniforms, atmoUniforms);
    }

    const attrDecl = useSuppress ? `attribute float aSnowSuppress;\n` : '';
    const snowVertChunk = `
#include <project_vertex>
#ifdef USE_INSTANCING
  vec3 snowWN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal );
  vec3 snowWP = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
#else
  vec3 snowWN = normalize( mat3( modelMatrix ) * objectNormal );
  vec3 snowWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
#endif
vSnowUp = snowWN.y;
vSnowWorldPos = snowWP;
vSnowSuppress = ${useSuppress ? 'aSnowSuppress' : '0.0'};
${atmoUniforms ? 'vAtmoWorldPos = snowWP;' : ''}
`;

    shader.vertexShader =
      attrDecl +
      `varying float vSnowUp;\nvarying vec3 vSnowWorldPos;\nvarying float vSnowSuppress;\n` +
      (atmoUniforms ? `varying vec3 vAtmoWorldPos;\n` : '') +
      shader.vertexShader.replace('#include <project_vertex>', snowVertChunk);

    let fs =
      SNOW_FRAG_UNIFORM_DECLS +
      (atmoUniforms ? UNIFIED_ATMO_FOG_UNIFORM_DECLS : '') +
      shader.fragmentShader.replace('#include <color_fragment>', SNOW_COLOR_FRAGMENT_CHUNK);
    if (atmoUniforms) {
      fs = fs.replace('#include <fog_fragment>', UNIFIED_ATMO_FOG_FRAGMENT_CHUNK);
    }
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () =>
    `static_snow_${mat.type}_${useSuppress ? 'sup' : 'plain'}_${atmoUniforms ? 'atmo' : 'std'}`;
  return mat;
}

/**
 * Injects GPU world-space wind sway + top-facing watercolor snow-cap accumulation into a standard Three.js material.
 * Uses identical world-space wind math to outline and leaf-cluster shaders so silhouettes stay 100% locked.
 */
export function applyForestWindToMaterial<T extends THREE.Material>(
  mat: T,
  windUniforms: ForestWindUniforms,
  config: WindSwayConfig,
  snowConfig: SnowSurfaceConfig = {},
): T {
  const baseOffset = config.baseOffset ?? 0;
  const slopeMin = snowConfig.slopeMin ?? 0.12;
  const slopeMax = snowConfig.slopeMax ?? 0.66;
  const maxBlend = snowConfig.maxBlend ?? 0.92;
  const atmo = windUniforms.atmo;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindPhase = windUniforms.uWindPhase;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uGustOrigin = windUniforms.uGustOrigin;
    shader.uniforms.uGustDir = windUniforms.uGustDir;
    shader.uniforms.uWindHeightRef = { value: config.heightRef };
    shader.uniforms.uWindFlex = { value: config.flex };
    shader.uniforms.uWindBaseOffset = { value: baseOffset };
    shader.uniforms.uSnowAmount = windUniforms.uSnowAmount;
    shader.uniforms.uSnowSlopeMin = { value: slopeMin };
    shader.uniforms.uSnowSlopeMax = { value: slopeMax };
    shader.uniforms.uSnowMaxBlend = { value: maxBlend };
    if (atmo) {
      bindAtmoFogUniforms(shader.uniforms, atmo);
    }

    const windAndSnowChunk =
      WIND_PROJECT_VERTEX_CHUNK +
      `
#ifdef USE_INSTANCING
  vec3 snowWN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal );
#else
  vec3 snowWN = normalize( mat3( modelMatrix ) * objectNormal );
#endif
vSnowUp = snowWN.y;
vSnowWorldPos = windWorldPos.xyz;
vSnowSuppress = 0.0;
${atmo ? 'vAtmoWorldPos = windWorldPos.xyz;' : ''}
`;

    shader.vertexShader =
      `varying float vSnowUp;\nvarying vec3 vSnowWorldPos;\nvarying float vSnowSuppress;\n` +
      (atmo ? `varying vec3 vAtmoWorldPos;\n` : '') +
      WIND_SWAY_UNIFORM_DECLS +
      shader.vertexShader.replace('#include <project_vertex>', windAndSnowChunk);

    let fs =
      SNOW_FRAG_UNIFORM_DECLS +
      (atmo ? UNIFIED_ATMO_FOG_UNIFORM_DECLS : '') +
      shader.fragmentShader.replace('#include <color_fragment>', SNOW_COLOR_FRAGMENT_CHUNK);
    if (atmo) {
      fs = fs.replace('#include <fog_fragment>', UNIFIED_ATMO_FOG_FRAGMENT_CHUNK);
    }
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `forest_wind_snow_${mat.type}_${atmo ? 'atmo' : 'std'}`;
  return mat;
}

/**
 * Creates a GPU wind-synchronized RGBADepthPacking material for shadow maps so
 * tree, bush, cypress, and snag shadows bend cleanly in 1:1 lockstep with wind sway.
 */
export function createForestWindDepthMaterial(
  windUniforms: ForestWindUniforms,
  config: WindSwayConfig,
): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });
  const baseOffset = config.baseOffset ?? 0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindPhase = windUniforms.uWindPhase;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uGustOrigin = windUniforms.uGustOrigin;
    shader.uniforms.uGustDir = windUniforms.uGustDir;
    shader.uniforms.uWindHeightRef = { value: config.heightRef };
    shader.uniforms.uWindFlex = { value: config.flex };
    shader.uniforms.uWindBaseOffset = { value: baseOffset };

    shader.vertexShader =
      WIND_SWAY_UNIFORM_DECLS +
      shader.vertexShader.replace('#include <project_vertex>', WIND_PROJECT_VERTEX_CHUNK);
  };
  mat.customProgramCacheKey = () => 'forest_wind_depth';
  return mat;
}

/**
 * Creates a crisp inverted-hull charcoal ink outline material.
 * Extrudes vertices cleanly along smooth normals in vertex shader so silhouettes
 * read like fine storybook pen lines on both standard Mesh and InstancedMesh.
 * Optionally synchronizes exact GPU wind sway with its paired fill mesh.
 */
export function createInkOutlineMaterial(
  thickness = 0.032,
  color = INK_COLOR,
  wind?: { uniforms: ForestWindUniforms; config: WindSwayConfig },
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: 0x000000,
    emissive: color,
    emissiveIntensity: 1.0,
    side: THREE.BackSide,
    fog: true,
  });
  const atmo = wind?.uniforms.atmo;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = { value: thickness };
    if (atmo) {
      shader.uniforms.uAtmoFogRange = atmo.uFogRange;
      bindAtmoFogUniforms(shader.uniforms, atmo);
    }
    const outlineBeginChunk = atmo
      ? `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec3 outlineWorldRef = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
         #else
           vec3 outlineWorldRef = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
         #endif
         float outlineCamDist = length( outlineWorldRef - cameraPosition );
         float outlineFadeScale = 1.0 - 0.58 * smoothstep( uAtmoFogRange.x * 0.42, uAtmoFogRange.y * 0.85, outlineCamDist );
         transformed += normalize(objectNormal) * (uOutlineThickness * outlineFadeScale);`
      : `#include <begin_vertex>
         transformed += normalize(objectNormal) * uOutlineThickness;`;

    let vs =
      `uniform float uOutlineThickness;\n` +
      (atmo ? `uniform vec2 uAtmoFogRange;\nvarying vec3 vAtmoWorldPos;\n` : '') +
      shader.vertexShader.replace('#include <begin_vertex>', outlineBeginChunk);
    if (wind) {
      shader.uniforms.uWindTime = wind.uniforms.uWindTime;
      shader.uniforms.uWindPhase = wind.uniforms.uWindPhase;
      shader.uniforms.uWindDir = wind.uniforms.uWindDir;
      shader.uniforms.uWindStrength = wind.uniforms.uWindStrength;
      shader.uniforms.uGustOrigin = wind.uniforms.uGustOrigin;
      shader.uniforms.uGustDir = wind.uniforms.uGustDir;
      shader.uniforms.uWindHeightRef = { value: wind.config.heightRef };
      shader.uniforms.uWindFlex = { value: wind.config.flex };
      shader.uniforms.uWindBaseOffset = { value: wind.config.baseOffset ?? 0 };
      vs =
        WIND_SWAY_UNIFORM_DECLS +
        vs.replace(
          '#include <project_vertex>',
          WIND_PROJECT_VERTEX_CHUNK + (atmo ? `\nvAtmoWorldPos = windWorldPos.xyz;` : ''),
        );
    } else if (atmo) {
      vs = vs.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vAtmoWorldPos = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
         #else
           vAtmoWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
         #endif`,
      );
    }
    shader.vertexShader = vs;
    if (atmo) {
      shader.fragmentShader =
        UNIFIED_ATMO_FOG_UNIFORM_DECLS +
        shader.fragmentShader.replace('#include <fog_fragment>', UNIFIED_ATMO_FOG_FRAGMENT_CHUNK);
    }
  };
  mat.customProgramCacheKey = () =>
    `ink_outline_${thickness.toFixed(4)}_${color}_${wind ? 'wind' : 'static'}_${atmo ? 'atmo' : 'std'}`;
  return mat;
}

export interface LeafClusterHandle {
  uLeafDensity: { value: number };
  uTime: { value: number };
}

/**
 * GitHub-inspired stylized botanical leaf-cluster material
 * (synthesizing craftzdog/ghibli-style-shader, dgreenheck/ez-tree, & PabloMesquida/three-living-trees):
 * - Discrete hand-painted watercolor + fine-ink botanical leaf-cluster cards (`alphaTest`, depthWrite)
 * - Camera-facing view-space billboard expansion in vertex shader (zero edge-on paper-thin artifacts)
 * - Transferred smooth outward crown normals so MeshToonMaterial cel-shades the canopy as one unified cloud
 * - Whole-cluster deterministic seasonal thinning (`aClusterMeta.x` vs `aLeafDensity`/`uLeafDensity`)
 * - Synchronized world-space wind sway locked 1:1 with the 3D twigs + wind-reactive leaf flutter!
 */
export function createLeafClusterCrownMaterial(
  textures: StorybookTexturePack,
  options: {
    instanced: boolean;
    color?: number;
    timeUniform?: { value: number };
    windUniforms?: ForestWindUniforms;
    windConfig?: WindSwayConfig;
  },
): {
  material: THREE.MeshToonMaterial;
  depthMaterial: THREE.MeshDepthMaterial;
  handle: LeafClusterHandle;
} {
  const windUniforms = options.windUniforms ?? createForestWindUniforms();
  const handle: LeafClusterHandle = {
    uLeafDensity: { value: 1.0 },
    uTime: options.timeUniform ?? windUniforms.uWindTime,
  };
  const mat = new THREE.MeshToonMaterial({
    color: options.color ?? 0xffffff,
    map: textures.leafClusterMap,
    gradientMap: textures.toonGradient,
    alphaTest: 0.40,
    side: THREE.DoubleSide,
  });

  const isInstanced = options.instanced;
  const bendFlex = options.windConfig ? options.windConfig.flex : 0.0;
  const bendHeightRef = options.windConfig ? options.windConfig.heightRef : 1.25;
  const bendBaseOffset = options.windConfig?.baseOffset ?? 0.0;

  const leafProjectChunk = `vec4 windLocal = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           vec3 windWorldBase = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
           vec4 windWorldPos = modelMatrix * instanceMatrix * windLocal;
           float windScaleY = length( instanceMatrix[1].xyz );
           float cardScale = (length(instanceMatrix[0].xyz) + windScaleY + length(instanceMatrix[2].xyz)) * 0.3333333;
         #else
           vec3 windWorldBase = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
           vec4 windWorldPos = modelMatrix * windLocal;
           float windScaleY = length( modelMatrix[1].xyz );
           float cardScale = (length(modelMatrix[0].xyz) + windScaleY + length(modelMatrix[2].xyz)) * 0.3333333;
         #endif
         if (uWindFlex > 0.001) {
           windWorldPos.xyz += computeStorybookWindOffset( windWorldBase, windWorldPos.xyz, position.y, windScaleY );
         }
         vec4 mvPosition = viewMatrix * windWorldPos;
         float dVal = clamp(${isInstanced ? 'aLeafDensity' : 'uLeafDensity'}, 0.0, 1.0);
         float cardVis = dVal <= 0.015 ? 0.0 : smoothstep(aClusterMeta.x - 0.085, aClusterMeta.x + 0.04, dVal);
         if (cardVis <= 0.004 || cardScale <= 0.001) {
           gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
         } else {
           float flutterAmp = 0.016 + uWindStrength * 0.068;
           float rustle = sin(uWindPhase * 2.15 + aClusterMeta.y + dot(windWorldBase.xz, uWindDir) * 0.22) * flutterAmp;
           float cR = cos(rustle);
           float sR = sin(rustle);
           vec2 rotCorner = vec2(aCorner.x * cR - aCorner.y * sR, aCorner.x * sR + aCorner.y * cR);
           mvPosition.xy += rotCorner * (cardScale * cardVis);
           gl_Position = projectionMatrix * mvPosition;
         }`;

  const atmo = windUniforms.atmo;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafDensity = handle.uLeafDensity;
    shader.uniforms.uTime = handle.uTime;
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindPhase = windUniforms.uWindPhase;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uGustOrigin = windUniforms.uGustOrigin;
    shader.uniforms.uGustDir = windUniforms.uGustDir;
    shader.uniforms.uWindHeightRef = { value: bendHeightRef };
    shader.uniforms.uWindFlex = { value: bendFlex };
    shader.uniforms.uWindBaseOffset = { value: bendBaseOffset };
    shader.uniforms.uSnowAmount = windUniforms.uSnowAmount;
    shader.uniforms.uSnowSlopeMin = { value: 0.06 };
    shader.uniforms.uSnowSlopeMax = { value: 0.62 };
    shader.uniforms.uSnowMaxBlend = { value: 0.92 };
    if (atmo) {
      bindAtmoFogUniforms(shader.uniforms, atmo);
    }

    const leafSnowVertTail = `
#ifdef USE_INSTANCING
  vec3 snowWN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal );
#else
  vec3 snowWN = normalize( mat3( modelMatrix ) * objectNormal );
#endif
vSnowUp = snowWN.y;
vSnowWorldPos = windWorldPos.xyz;
vSnowSuppress = 0.0;
${atmo ? 'vAtmoWorldPos = windWorldPos.xyz;' : ''}
`;

    shader.vertexShader =
      `attribute vec2 aCorner;\n` +
      `attribute vec3 aClusterMeta;\n` +
      `uniform float uTime;\n` +
      (isInstanced
        ? `attribute float aLeafDensity;\n`
        : `uniform float uLeafDensity;\n`) +
      `varying float vClusterTint;\n` +
      `varying float vSnowUp;\nvarying vec3 vSnowWorldPos;\nvarying float vSnowSuppress;\n` +
      (atmo ? `varying vec3 vAtmoWorldPos;\n` : '') +
      WIND_SWAY_UNIFORM_DECLS +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `vClusterTint = aClusterMeta.z;\n${leafProjectChunk}\n${leafSnowVertTail}`,
      );

    let fs =
      `varying float vClusterTint;\n` +
      SNOW_FRAG_UNIFORM_DECLS +
      (atmo ? UNIFIED_ATMO_FOG_UNIFORM_DECLS : '') +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         diffuseColor.rgb *= (1.0 + vClusterTint);
         if (uSnowAmount > 0.004) {
           float snowPatch1 = sin(vSnowWorldPos.x * 0.34 + sin(vSnowWorldPos.z * 0.27) * 1.45) * 0.5 + 0.5;
           float snowPatch2 = cos(vSnowWorldPos.x * 1.08 - vSnowWorldPos.z * 0.92 + sin(vSnowWorldPos.y * 1.4) * 0.6) * 0.5 + 0.5;
           float snowNoise = snowPatch1 * 0.62 + snowPatch2 * 0.38;
           float upScore = smoothstep(uSnowSlopeMin, uSnowSlopeMax, vSnowUp);
           float snowThresh = mix(0.96, -0.14, uSnowAmount);
           float snowMask = smoothstep(snowThresh, snowThresh + 0.32, upScore * 0.86 + snowNoise * 0.38)
                          * smoothstep(0.0, 0.12, uSnowAmount);
           vec3 snowColor = mix(vec3(0.84, 0.90, 0.96), vec3(0.97, 0.985, 1.0), clamp(vSnowUp * 0.55 + 0.45, 0.0, 1.0));
           diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowMask * uSnowMaxBlend);
         }`,
      );
    if (atmo) {
      fs = fs.replace('#include <fog_fragment>', UNIFIED_ATMO_FOG_FRAGMENT_CHUNK);
    }
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () =>
    `leaf_cluster_crown_snow_${isInstanced ? 'inst' : 'single'}_${bendFlex > 0.001 ? 'wind' : 'pivot'}_${atmo ? 'atmo' : 'std'}`;

  // Matching alpha-tested shadow depth material (expands leaf cards perpendicular to sun rays,
  // thins naturally in autumn, vanishes in bare winter, and sways 1:1 with wind!)
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: textures.leafClusterMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
  });
  depthMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafDensity = handle.uLeafDensity;
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindPhase = windUniforms.uWindPhase;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uGustOrigin = windUniforms.uGustOrigin;
    shader.uniforms.uGustDir = windUniforms.uGustDir;
    shader.uniforms.uWindHeightRef = { value: bendHeightRef };
    shader.uniforms.uWindFlex = { value: bendFlex };
    shader.uniforms.uWindBaseOffset = { value: bendBaseOffset };

    shader.vertexShader =
      `attribute vec2 aCorner;\n` +
      `attribute vec3 aClusterMeta;\n` +
      (isInstanced
        ? `attribute float aLeafDensity;\n`
        : `uniform float uLeafDensity;\n`) +
      WIND_SWAY_UNIFORM_DECLS +
      shader.vertexShader.replace('#include <project_vertex>', leafProjectChunk);
  };
  depthMaterial.customProgramCacheKey = () =>
    `leaf_cluster_depth_${isInstanced ? 'inst' : 'single'}_${bendFlex > 0.001 ? 'wind' : 'pivot'}`;

  return { material: mat, depthMaterial, handle };
}

const APPLE_ORGAN_BEGIN_VERTEX = `
#include <begin_vertex>
float organScale = aOrganState.x;
float organDensity = aOrganState.y;
float organVis = organDensity <= 0.015
  ? 0.0
  : smoothstep(aOrganMeta.x - 0.11, aOrganMeta.x + 0.05, organDensity);
float finalOrganScale = organScale * organVis;
float organBob = sin(uWindPhase * 2.6 + aOrganMeta.y) * (0.014 + uWindStrength * 0.032) * finalOrganScale;
vec3 organOffset = (position - aPivot) * finalOrganScale;
organOffset.x += organBob * uWindDir.x;
organOffset.z += organBob * uWindDir.y;
transformed = aPivot + organOffset;
`;

const APPLE_ORGAN_OUTLINE_BEGIN_VERTEX = `
#include <begin_vertex>
float organScale = aOrganState.x;
float organDensity = aOrganState.y;
float organVis = organDensity <= 0.015
  ? 0.0
  : smoothstep(aOrganMeta.x - 0.11, aOrganMeta.x + 0.05, organDensity);
float finalOrganScale = organScale * organVis;
float organBob = sin(uWindPhase * 2.6 + aOrganMeta.y) * (0.014 + uWindStrength * 0.032) * finalOrganScale;
vec3 organOffset = (position - aPivot) * finalOrganScale;
organOffset.x += organBob * uWindDir.x;
organOffset.z += organBob * uWindDir.y;
transformed = aPivot + organOffset + normalize(objectNormal) * (uOutlineThickness * finalOrganScale);
`;

const APPLE_ORGAN_PROJECT_VERTEX = `
vec4 mvPosition = vec4( 0.0, 0.0, 0.0, 1.0 );
vec3 organAtmoWorldPos = vec3( 0.0 );
if (finalOrganScale <= 0.004) {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
} else {
  vec4 windOrigLocal = vec4( aPivot, 1.0 );
  vec4 windTransLocal = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    vec3 windWorldBase = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    vec3 windOrigWorld = ( modelMatrix * instanceMatrix * windOrigLocal ).xyz;
    vec4 windWorldPos = modelMatrix * instanceMatrix * windTransLocal;
    float windScaleY = length( instanceMatrix[1].xyz );
  #else
    vec3 windWorldBase = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    vec3 windOrigWorld = ( modelMatrix * windOrigLocal ).xyz;
    vec4 windWorldPos = modelMatrix * windTransLocal;
    float windScaleY = length( modelMatrix[1].xyz );
  #endif
  windWorldPos.xyz += computeStorybookWindOffset( windWorldBase, windOrigWorld, aPivot.y, windScaleY );
  organAtmoWorldPos = windWorldPos.xyz;
  mvPosition = viewMatrix * windWorldPos;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const WILLOW_CURTAIN_BEGIN_VERTEX = `
#include <begin_vertex>
float organScale = aOrganState.x;
float organDensity = aOrganState.y;
float organVis = organDensity <= 0.015
  ? 0.0
  : smoothstep(aOrganMeta.x - 0.14, aOrganMeta.x + 0.06, organDensity);
float finalOrganScale = organScale * organVis;
float hangDist = max(0.0, aPivot.y - position.y);
float swayWave = sin(uWindPhase * 2.05 + aOrganMeta.y - hangDist * 3.2) * (0.045 + uWindStrength * 0.13);
float crossWave = cos(uWindPhase * 1.48 + aOrganMeta.y * 1.37 - hangDist * 2.5) * (0.022 + uWindStrength * 0.052);
float windDrift = (0.055 + uWindStrength * 0.30) * hangDist * hangDist;
vec2 perpDir = vec2(-uWindDir.y, uWindDir.x);
vec3 organOffset = (position - aPivot) * finalOrganScale;
vec2 curtainShift = (uWindDir * (windDrift + swayWave * hangDist) + perpDir * (crossWave * hangDist)) * finalOrganScale;
organOffset.x += curtainShift.x;
organOffset.z += curtainShift.y;
organOffset.y += min(length(curtainShift) * 0.22, hangDist * 0.26 * finalOrganScale);
transformed = aPivot + organOffset;
`;

const WILLOW_CURTAIN_OUTLINE_BEGIN_VERTEX = `
#include <begin_vertex>
float organScale = aOrganState.x;
float organDensity = aOrganState.y;
float organVis = organDensity <= 0.015
  ? 0.0
  : smoothstep(aOrganMeta.x - 0.14, aOrganMeta.x + 0.06, organDensity);
float finalOrganScale = organScale * organVis;
float hangDist = max(0.0, aPivot.y - position.y);
float swayWave = sin(uWindPhase * 2.05 + aOrganMeta.y - hangDist * 3.2) * (0.045 + uWindStrength * 0.13);
float crossWave = cos(uWindPhase * 1.48 + aOrganMeta.y * 1.37 - hangDist * 2.5) * (0.022 + uWindStrength * 0.052);
float windDrift = (0.055 + uWindStrength * 0.30) * hangDist * hangDist;
vec2 perpDir = vec2(-uWindDir.y, uWindDir.x);
vec3 organOffset = (position - aPivot) * finalOrganScale;
vec2 curtainShift = (uWindDir * (windDrift + swayWave * hangDist) + perpDir * (crossWave * hangDist)) * finalOrganScale;
organOffset.x += curtainShift.x;
organOffset.z += curtainShift.y;
organOffset.y += min(length(curtainShift) * 0.22, hangDist * 0.26 * finalOrganScale);
transformed = aPivot + organOffset + normalize(objectNormal) * (uOutlineThickness * finalOrganScale);
`;

/**
 * Creates a GPU wind-synchronized MeshToonMaterial for twig-anchored 3D blossoms, hanging apples,
 * or pendulous weeping-willow foliage curtains (`pendulous: true`).
 * Scales each organ cleanly around its own branch attachment pivot (`aPivot`) via per-instance
 * `aOrganState = (scale, density)` and drops individual clusters smoothly via `aOrganMeta.x`.
 */
export function createAppleOrganMaterial(
  textures: StorybookTexturePack,
  windUniforms: ForestWindUniforms,
  windConfig: WindSwayConfig,
  options?: { side?: THREE.Side; pendulous?: boolean },
): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: textures.toonGradient,
    side: options?.side ?? THREE.FrontSide,
  });
  const baseOffset = windConfig.baseOffset ?? 0;
  const isPendulous = options?.pendulous === true;
  const atmo = windUniforms.atmo;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindPhase = windUniforms.uWindPhase;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uGustOrigin = windUniforms.uGustOrigin;
    shader.uniforms.uGustDir = windUniforms.uGustDir;
    shader.uniforms.uWindHeightRef = { value: windConfig.heightRef };
    shader.uniforms.uWindFlex = { value: windConfig.flex };
    shader.uniforms.uWindBaseOffset = { value: baseOffset };
    if (atmo) {
      bindAtmoFogUniforms(shader.uniforms, atmo);
    }

    shader.vertexShader =
      `attribute vec3 aPivot;\n` +
      `attribute vec2 aOrganMeta;\n` +
      `attribute vec2 aOrganState;\n` +
      (atmo ? `varying vec3 vAtmoWorldPos;\n` : '') +
      WIND_SWAY_UNIFORM_DECLS +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          isPendulous ? WILLOW_CURTAIN_BEGIN_VERTEX : APPLE_ORGAN_BEGIN_VERTEX,
        )
        .replace(
          '#include <project_vertex>',
          APPLE_ORGAN_PROJECT_VERTEX + (atmo ? `\nvAtmoWorldPos = organAtmoWorldPos;` : ''),
        );
    if (atmo) {
      shader.fragmentShader =
        UNIFIED_ATMO_FOG_UNIFORM_DECLS +
        shader.fragmentShader.replace('#include <fog_fragment>', UNIFIED_ATMO_FOG_FRAGMENT_CHUNK);
    }
  };
  mat.customProgramCacheKey = () =>
    `apple_organ_toon_${options?.side ?? THREE.FrontSide}_${isPendulous ? 'pend' : 'std'}_${atmo ? 'atmo' : 'std'}`;
  return mat;
}

/**
 * Paired fine charcoal ink outline material for 3D hanging apples, blossoms, or willow curtains
 * (scales & sways 1:1 with fill mesh).
 */
export function createAppleOrganOutlineMaterial(
  thickness: number,
  color: number,
  windUniforms: ForestWindUniforms,
  windConfig: WindSwayConfig,
  options?: { pendulous?: boolean },
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: 0x000000,
    emissive: color,
    emissiveIntensity: 1.0,
    side: THREE.BackSide,
    fog: true,
  });
  const baseOffset = windConfig.baseOffset ?? 0;
  const isPendulous = options?.pendulous === true;
  const atmo = windUniforms.atmo;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = { value: thickness };
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindPhase = windUniforms.uWindPhase;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uGustOrigin = windUniforms.uGustOrigin;
    shader.uniforms.uGustDir = windUniforms.uGustDir;
    shader.uniforms.uWindHeightRef = { value: windConfig.heightRef };
    shader.uniforms.uWindFlex = { value: windConfig.flex };
    shader.uniforms.uWindBaseOffset = { value: baseOffset };
    if (atmo) {
      bindAtmoFogUniforms(shader.uniforms, atmo);
    }

    shader.vertexShader =
      `uniform float uOutlineThickness;\n` +
      `attribute vec3 aPivot;\n` +
      `attribute vec2 aOrganMeta;\n` +
      `attribute vec2 aOrganState;\n` +
      (atmo ? `varying vec3 vAtmoWorldPos;\n` : '') +
      WIND_SWAY_UNIFORM_DECLS +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          isPendulous ? WILLOW_CURTAIN_OUTLINE_BEGIN_VERTEX : APPLE_ORGAN_OUTLINE_BEGIN_VERTEX,
        )
        .replace(
          '#include <project_vertex>',
          APPLE_ORGAN_PROJECT_VERTEX + (atmo ? `\nvAtmoWorldPos = organAtmoWorldPos;` : ''),
        );
    if (atmo) {
      shader.fragmentShader =
        UNIFIED_ATMO_FOG_UNIFORM_DECLS +
        shader.fragmentShader.replace('#include <fog_fragment>', UNIFIED_ATMO_FOG_FRAGMENT_CHUNK);
    }
  };
  mat.customProgramCacheKey = () =>
    `apple_organ_outline_${thickness.toFixed(4)}_${color}_${isPendulous ? 'pend' : 'std'}_${atmo ? 'atmo' : 'std'}`;
  return mat;
}

/**
 * Matching shadow depth material for 3D blossoms, hanging apples, or willow curtains
 * so cast shadows match seasonal scale & wind sway.
 */
export function createAppleOrganDepthMaterial(
  windUniforms: ForestWindUniforms,
  windConfig: WindSwayConfig,
  options?: { pendulous?: boolean },
): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });
  const baseOffset = windConfig.baseOffset ?? 0;
  const isPendulous = options?.pendulous === true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindPhase = windUniforms.uWindPhase;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uGustOrigin = windUniforms.uGustOrigin;
    shader.uniforms.uGustDir = windUniforms.uGustDir;
    shader.uniforms.uWindHeightRef = { value: windConfig.heightRef };
    shader.uniforms.uWindFlex = { value: windConfig.flex };
    shader.uniforms.uWindBaseOffset = { value: baseOffset };

    shader.vertexShader =
      `attribute vec3 aPivot;\n` +
      `attribute vec2 aOrganMeta;\n` +
      `attribute vec2 aOrganState;\n` +
      WIND_SWAY_UNIFORM_DECLS +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          isPendulous ? WILLOW_CURTAIN_BEGIN_VERTEX : APPLE_ORGAN_BEGIN_VERTEX,
        )
        .replace('#include <project_vertex>', APPLE_ORGAN_PROJECT_VERTEX);
  };
  mat.customProgramCacheKey = () => `apple_organ_depth_${isPendulous ? 'pend' : 'std'}`;
  return mat;
}

/**
 * Adds a matching inverted-hull ink outline child to a mesh.
 */
function addInkHull(
  mesh: THREE.Mesh,
  outlineMat: THREE.Material,
): THREE.Mesh {
  const hull = new THREE.Mesh(mesh.geometry, outlineMat);
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.raycast = () => {}; // never intercept raycasting
  mesh.add(hull);
  return hull;
}

/**
 * Creates a ground contact shadow plane sitting flush just above the ground.
 */
export function createContactShadowDisc(
  radius: number,
  shadowMap: THREE.Texture,
  opacity = 0.55,
): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 20);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowMap,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.03;
  mesh.renderOrder = 2;
  mesh.raycast = () => {};
  return mesh;
}

type EllipsoidLobe = readonly [
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
];

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function evalLobeClusterSdf(
  px: number,
  py: number,
  pz: number,
  lobes: readonly EllipsoidLobe[],
  smoothK: number,
  phase: number,
  ruffleAmp: number,
): number {
  let d = 1e6;
  for (let i = 0; i < lobes.length; i++) {
    const [cx, cy, cz, rx, ry, rz] = lobes[i];
    const qx = (px - cx) / rx;
    const qy = (py - cy) / ry;
    const qz = (pz - cz) / rz;
    const k0 = Math.hypot(qx, qy, qz);
    const minR = Math.min(rx, ry, rz);
    const sd = (k0 - 1.0) * minR;
    d = i === 0 ? sd : smin(d, sd, smoothK);
  }
  if (ruffleAmp > 0) {
    const ruffle =
      ruffleAmp *
        Math.sin(px * 4.5 + py * 3.2 + phase) *
        Math.cos(pz * 4.3 - phase * 0.7) +
      ruffleAmp * 0.55 * Math.sin(px * 7.6 - pz * 6.8 + phase * 1.4);
    d += ruffle;
  }
  return d;
}

/**
 * Sculpts a watertight single-manifold organic botanical canopy by ray-bisecting
 * a multi-lobe smooth-union (metaball) SDF from an interior origin and computing
 * exact analytical SDF gradient normals (zero UV seam cracks on inverted-hull ink outlines).
 */
function sculptOrganicCanopyGeometry(
  lobes: readonly EllipsoidLobe[],
  origin: readonly [number, number, number],
  smoothK: number,
  phase: number,
  ruffleAmp: number,
  widthSegments = 28,
  heightSegments = 20,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, widthSegments, heightSegments);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const [ox, oy, oz] = origin;

  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i);
    const dy = pos.getY(i);
    const dz = pos.getZ(i);

    let lo = 0.05;
    let hi = 2.65;
    for (let step = 0; step < 14; step++) {
      const mid = (lo + hi) * 0.5;
      const val = evalLobeClusterSdf(
        ox + dx * mid,
        oy + dy * mid,
        oz + dz * mid,
        lobes,
        smoothK,
        phase,
        ruffleAmp,
      );
      if (val < 0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const t = (lo + hi) * 0.5;
    const px = ox + dx * t;
    const py = oy + dy * t;
    const pz = oz + dz * t;
    pos.setXYZ(i, px, py, pz);

    // Exact analytical gradient normal guarantees continuous outlines across seams & poles
    const eps = 0.006;
    const gx =
      evalLobeClusterSdf(px + eps, py, pz, lobes, smoothK, phase, ruffleAmp) -
      evalLobeClusterSdf(px - eps, py, pz, lobes, smoothK, phase, ruffleAmp);
    const gy =
      evalLobeClusterSdf(px, py + eps, pz, lobes, smoothK, phase, ruffleAmp) -
      evalLobeClusterSdf(px, py - eps, pz, lobes, smoothK, phase, ruffleAmp);
    const gz =
      evalLobeClusterSdf(px, py, pz + eps, lobes, smoothK, phase, ruffleAmp) -
      evalLobeClusterSdf(px, py, pz - eps, lobes, smoothK, phase, ruffleAmp);
    const gLen = Math.hypot(gx, gy, gz) || 1;
    norm.setXYZ(i, gx / gLen, gy / gLen, gz / gLen);
  }

  pos.needsUpdate = true;
  norm.needsUpdate = true;
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export const BUSH_VARIANT_COUNT = 6;

const BUSH_ARCHETYPES: ReadonlyArray<{
  origin: readonly [number, number, number];
  smoothK: number;
  ruffle: number;
  lobes: readonly EllipsoidLobe[];
}> = [
  // 0: Scalloped multi-lobe cloud cluster (asymmetric billows + nestled base skirt)
  {
    origin: [0.0, 0.58, 0.0],
    smoothK: 0.25,
    ruffle: 0.045,
    lobes: [
      [0.0, 0.58, 0.0, 0.72, 0.62, 0.68],
      [-0.42, 1.06, 0.12, 0.54, 0.52, 0.48],
      [0.54, 0.76, -0.08, 0.54, 0.48, 0.48],
      [-0.66, 0.36, -0.16, 0.52, 0.44, 0.48],
      [0.36, 0.32, 0.46, 0.50, 0.42, 0.46],
      [0.08, 1.18, -0.28, 0.48, 0.46, 0.46],
    ],
  },
  // 1: Twin-crowned woodland mound (clear double-humped silhouette with saddle dip)
  {
    origin: [0.0, 0.52, 0.0],
    smoothK: 0.22,
    ruffle: 0.042,
    lobes: [
      [0.0, 0.50, 0.0, 0.68, 0.54, 0.64],
      [-0.48, 1.12, 0.06, 0.52, 0.60, 0.48],
      [0.54, 0.92, -0.10, 0.50, 0.52, 0.48],
      [-0.68, 0.34, -0.14, 0.48, 0.42, 0.46],
      [0.66, 0.32, 0.22, 0.48, 0.42, 0.44],
      [-0.04, 0.48, 0.46, 0.46, 0.42, 0.42],
    ],
  },
  // 2: Rugged peaked foreground shrub (irregular stepped shoulders & bumpy crest)
  {
    origin: [0.0, 0.56, 0.0],
    smoothK: 0.24,
    ruffle: 0.052,
    lobes: [
      [0.0, 0.56, 0.0, 0.68, 0.60, 0.64],
      [0.16, 1.30, 0.04, 0.42, 0.54, 0.42],
      [-0.58, 0.72, 0.14, 0.52, 0.46, 0.48],
      [0.58, 0.52, -0.16, 0.54, 0.46, 0.50],
      [-0.18, 0.30, 0.50, 0.50, 0.42, 0.44],
      [-0.22, 0.94, -0.34, 0.46, 0.48, 0.46],
    ],
  },
  // 3: Broad stepped broadleaf/oak canopy (flat-shouldered overhanging perimeter puffs)
  {
    origin: [0.0, 0.64, 0.0],
    smoothK: 0.24,
    ruffle: 0.044,
    lobes: [
      [0.0, 0.64, 0.0, 0.72, 0.54, 0.68],
      [-0.74, 0.76, 0.08, 0.54, 0.46, 0.48],
      [0.74, 0.70, -0.10, 0.54, 0.46, 0.50],
      [-0.16, 1.04, 0.34, 0.52, 0.44, 0.46],
      [0.26, 1.06, -0.32, 0.52, 0.44, 0.48],
      [0.0, 0.28, 0.0, 0.56, 0.38, 0.52],
    ],
  },
  // 4: Leaning asymmetric pear-cloud with nested lower side shrub
  {
    origin: [0.0, 0.60, 0.0],
    smoothK: 0.23,
    ruffle: 0.046,
    lobes: [
      [0.0, 0.58, 0.0, 0.68, 0.60, 0.64],
      [0.36, 1.22, 0.08, 0.54, 0.58, 0.50],
      [-0.66, 0.42, 0.16, 0.54, 0.48, 0.50],
      [-0.30, 0.88, -0.24, 0.48, 0.46, 0.46],
      [0.56, 0.40, -0.20, 0.48, 0.44, 0.46],
    ],
  },
  // 5: Wide undulating 3-hump ridge-line hedge cluster (breaks horizon into scalloped skyline)
  {
    origin: [0.0, 0.52, 0.0],
    smoothK: 0.22,
    ruffle: 0.044,
    lobes: [
      [0.0, 0.50, 0.0, 0.70, 0.52, 0.62],
      [-0.84, 0.60, 0.06, 0.54, 0.50, 0.48],
      [0.86, 0.54, -0.08, 0.54, 0.48, 0.48],
      [-0.14, 0.96, -0.04, 0.54, 0.50, 0.48],
      [0.44, 0.84, 0.22, 0.46, 0.44, 0.44],
      [-0.44, 0.30, 0.36, 0.46, 0.38, 0.44],
    ],
  },
];

/**
 * Hand-drawn multi-lobed scalloped foliage bush geometry (6 distinct botanical archetypes)
 * replacing uniform geometric ovals with rich, bumpy storybook cloud silhouettes.
 */
export function createPuffyBushGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % BUSH_ARCHETYPES.length) + BUSH_ARCHETYPES.length) % BUSH_ARCHETYPES.length;
  const spec = BUSH_ARCHETYPES[idx];
  return sculptOrganicCanopyGeometry(
    spec.lobes,
    spec.origin,
    spec.smoothK,
    idx * 1.73 + 0.4,
    spec.ruffle,
    16,
    12,
  );
}

export const CYPRESS_VARIANT_COUNT = 3;

/**
 * Tall slender hand-drawn cypress / poplar spire geometry with subtle organic S-sway
 * and ruffled vertical foliage undulations (3 distinct non-geometric variants).
 */
export function createCypressGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % CYPRESS_VARIANT_COUNT) + CYPRESS_VARIANT_COUNT) % CYPRESS_VARIANT_COUNT;
  const geo = new THREE.CylinderGeometry(0.012, 0.75, 1.0, 10, 10, false);
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position;
  const phase = idx * 2.17 + 0.5;
  const bendDirX = idx === 0 ? 0.08 : idx === 1 ? -0.11 : 0.05;
  const bendDirZ = idx === 0 ? -0.04 : idx === 1 ? 0.06 : 0.09;
  const bellyShift = idx === 0 ? 0.22 : idx === 1 ? 0.16 : 0.28;

  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i);
    const oz = pos.getZ(i);
    const t = Math.max(0, Math.min(1, oy));

    // Hand-drawn flame-like spire taper (full lower belly, gently pinched organic tip)
    const baseBulge = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const profile =
      t < 0.02
        ? 0.45
        : Math.pow(1 - t, 1.18) * (0.95 + 0.45 * Math.exp(-Math.pow((t - bellyShift) / 0.22, 2))) +
          baseBulge * 0.16 * (1 - t);

    const theta = Math.atan2(oz, ox);
    const origR = Math.hypot(ox, oz);
    const unitX = origR > 1e-5 ? ox / origR : 0;
    const unitZ = origR > 1e-5 ? oz / origR : 0;

    // Subtle botanical needle-tuft waviness along edges (breaks ruler-straight cone)
    const ruffle =
      1.0 +
      (0.11 * Math.sin(theta * 4 + t * 8.5 + phase) +
        0.07 * Math.cos(theta * 3 - t * 13.0 + phase * 1.3) +
        0.05 * Math.sin(t * 19.0 + phase)) *
        Math.sin(t * Math.PI);

    const r = origR > 1e-5 ? profile * ruffle : 0;

    // Subtle organic brushstroke centerline bend near upper spire
    const sway = Math.pow(t, 1.6) * (1.0 + 0.35 * Math.sin(t * Math.PI * 1.4));
    const nx = unitX * r + bendDirX * sway;
    const nz = unitZ * r + bendDirZ * sway;

    pos.setXYZ(i, nx, oy, nz);
  }

  geo.computeVertexNormals();
  return geo;
}

export const SMALL_TREE_VARIANT_COUNT = 3;

const TREE_CANOPY_ARCHETYPES: ReadonlyArray<{
  origin: readonly [number, number, number];
  smoothK: number;
  ruffle: number;
  lobes: readonly EllipsoidLobe[];
}> = [
  // 0: Hero Lone Tree — hand-drawn organic pear-leaf crown with cozy fuller lower shoulder
  //    and gently tapered asymmetric crest (matches reference tree the girl points to!)
  {
    origin: [0.0, 0.68, 0.0],
    smoothK: 0.26,
    ruffle: 0.032,
    lobes: [
      [0.0, 0.64, 0.0, 0.66, 0.56, 0.62],
      [0.08, 1.06, 0.03, 0.50, 0.48, 0.48],
      [-0.14, 0.42, 0.12, 0.54, 0.40, 0.50],
      [0.18, 0.52, -0.10, 0.52, 0.44, 0.48],
    ],
  },
  // 1: Small meadow tree — plump bumpy multi-tuft broadleaf crown
  {
    origin: [0.0, 0.64, 0.0],
    smoothK: 0.22,
    ruffle: 0.042,
    lobes: [
      [0.0, 0.62, 0.0, 0.60, 0.56, 0.58],
      [-0.28, 0.92, 0.08, 0.44, 0.44, 0.42],
      [0.32, 0.72, -0.10, 0.44, 0.42, 0.42],
      [0.06, 1.12, -0.06, 0.38, 0.40, 0.38],
    ],
  },
  // 2: Small meadow tree — slender leaning wind-sculpted pear crown + lower side tuft
  {
    origin: [0.0, 0.68, 0.0],
    smoothK: 0.22,
    ruffle: 0.038,
    lobes: [
      [0.0, 0.62, 0.0, 0.54, 0.58, 0.52],
      [0.18, 1.12, 0.05, 0.42, 0.50, 0.40],
      [-0.28, 0.48, -0.08, 0.42, 0.38, 0.40],
    ],
  },
  // 3: Small meadow tree — wider scalloped twin-puff miniature oak
  {
    origin: [0.0, 0.60, 0.0],
    smoothK: 0.22,
    ruffle: 0.044,
    lobes: [
      [0.0, 0.58, 0.0, 0.62, 0.50, 0.58],
      [-0.40, 0.82, 0.08, 0.46, 0.44, 0.44],
      [0.42, 0.74, -0.08, 0.46, 0.44, 0.44],
      [0.04, 0.96, -0.14, 0.42, 0.40, 0.42],
    ],
  },
];

/**
 * Hand-sculpted organic botanical canopy geometry for the Hero Lone Tree (variant 0)
 * and the varied solitary meadow trees on the middle sunlit hill (variants 1..3).
 */
export function createOvalCanopyGeometry(variant = 0): THREE.BufferGeometry {
  const idx =
    ((variant % TREE_CANOPY_ARCHETYPES.length) + TREE_CANOPY_ARCHETYPES.length) %
    TREE_CANOPY_ARCHETYPES.length;
  const spec = TREE_CANOPY_ARCHETYPES[idx];
  return sculptOrganicCanopyGeometry(
    spec.lobes,
    spec.origin,
    spec.smoothK,
    idx * 1.9 + 0.3,
    spec.ruffle,
    16,
    12,
  );
}

/**
 * Merges multiple BufferGeometries (positions + normals + indices) into a single watertight
 * geometry so organic multi-branched tree skeletons can be rendered in one InstancedMesh draw call.
 */
function mergeSimpleGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geometries) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vertOffset = 0;
  let idxOffset = 0;

  for (const g of geometries) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      positions[(vertOffset + i) * 3 + 0] = pos.getX(i);
      positions[(vertOffset + i) * 3 + 1] = pos.getY(i);
      positions[(vertOffset + i) * 3 + 2] = pos.getZ(i);
      if (norm) {
        normals[(vertOffset + i) * 3 + 0] = norm.getX(i);
        normals[(vertOffset + i) * 3 + 1] = norm.getY(i);
        normals[(vertOffset + i) * 3 + 2] = norm.getZ(i);
      }
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[idxOffset + i] = g.index.getX(i) + vertOffset;
      }
      idxOffset += g.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices[idxOffset + i] = vertOffset + i;
      }
      idxOffset += pos.count;
    }
    vertOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Extrudes a smooth, organically curved & continuously tapered botanical branch/trunk tube
 * along a 3D cubic Catmull-Rom spline with optional buttressed root flare at the base.
 * Produces fluid calligraphic S-curves and fine pointed twig tips (never straight rigid sticks!).
 */
function createBotanicalBranchTube(
  points: readonly THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  radialSegs = 6,
  lengthSegs = 6,
  rootFlare = 0,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => p.clone()));
  const ringVerts = radialSegs + 1;
  const totalRings = lengthSegs + 1;
  const positions = new Float32Array(totalRings * ringVerts * 3);
  const normals = new Float32Array(totalRings * ringVerts * 3);
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const prevTangent = new THREE.Vector3();
  const frameNormal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const rotQuat = new THREE.Quaternion();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    curve.getPoint(t, pt);
    curve.getTangent(t, tangent).normalize();

    if (i === 0) {
      const ref = Math.abs(tangent.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      frameNormal.crossVectors(tangent, ref).normalize();
    } else {
      rotQuat.setFromUnitVectors(prevTangent, tangent);
      frameNormal.applyQuaternion(rotQuat).normalize();
    }
    prevTangent.copy(tangent);
    binormal.crossVectors(tangent, frameNormal).normalize();

    // Smooth botanical taper + optional organic flared root buttress at trunk base
    const baseR = radiusStart * Math.pow(Math.max(0.04, radiusEnd / Math.max(0.0005, radiusStart)), Math.pow(t, 0.92));
    const flareFactor = rootFlare > 0 && t < 0.24 ? 1 + rootFlare * Math.pow(1 - t / 0.24, 2.1) : 1;

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      // Subtle 4-lobe organic root buttress flutes near trunk base
      const flute =
        rootFlare > 0 && t < 0.24
          ? 1 + 0.16 * Math.cos(ang * 4 + 0.5) * Math.pow(1 - t / 0.24, 1.8)
          : 1;
      const r = baseR * flareFactor * flute;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      const nx = frameNormal.x * ca + binormal.x * sa;
      const ny = frameNormal.y * ca + binormal.y * sa;
      const nz = frameNormal.z * ca + binormal.z * sa;

      const idx = (i * ringVerts + j) * 3;
      positions[idx + 0] = pt.x + nx * r;
      positions[idx + 1] = pt.y + ny * r;
      positions[idx + 2] = pt.z + nz * r;
      normals[idx + 0] = nx;
      normals[idx + 1] = ny;
      normals[idx + 2] = nz;
    }
  }

  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = a + 1;
      const c = (i + 1) * ringVerts + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

interface BranchSeedSpec {
  yaw: number;
  startT: number;
  length: number;
  elevation: number; // angle up from horizontal in radians
  droopEnd: number;  // upward sweep (+) or gentle willow arch (-)
  sway: number;
  radiusRatio: number;
  subCount: number;
}

interface LeafAnchor {
  pos: THREE.Vector3;
  radius: number;
  outerWeight: number; // 0 = inner crown fork, 1 = outer terminal twig tip
}

/**
 * Generates a delicate 3-tier calligraphic hand-drawn deciduous tree skeleton
 * AND returns exact 3D twig/limb anchor coordinates so discrete leaf-cluster bouquets
 * sit mathematically locked to real branches (zero floating detached leaf blobs!).
 */
function buildGracefulBotanicalTreeParts(config: {
  trunkHeight: number;
  trunkRadiusBase: number;
  trunkRadiusTop: number;
  trunkCurveX: number;
  trunkCurveZ: number;
  boughs: readonly BranchSeedSpec[];
  detailLevel: 'hero' | 'woodland';
  seedOffset: number;
}): {
  parts: THREE.BufferGeometry[];
  leafAnchors: LeafAnchor[];
  primaryBoughPerch: THREE.Vector3;
  secondaryBoughPerch: THREE.Vector3;
} {
  const parts: THREE.BufferGeometry[] = [];
  const leafAnchors: LeafAnchor[] = [];
  const { trunkHeight, trunkRadiusBase, trunkRadiusTop, trunkCurveX, trunkCurveZ, boughs, detailLevel, seedOffset } = config;
  let primaryBoughPerch = new THREE.Vector3(0, trunkHeight * 0.9, 0);
  let secondaryBoughPerch = primaryBoughPerch.clone();
  const isHero = detailLevel === 'hero';
  const baseLeafR = isHero ? 0.72 : 0.46;

  // Deterministic helper for tiny organic daughter-tuft offsets around twig tips
  let rng = (seedOffset + 17) * 9301 + 49297;
  const nextRand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };
  const pushCluster = (
    origin: THREE.Vector3,
    radiusMul: number,
    outerWeight: number,
    jitterScale = 0.0,
  ) => {
    const pos = origin.clone();
    if (jitterScale > 0) {
      pos.x += (nextRand() - 0.5) * jitterScale;
      pos.y += (nextRand() - 0.42) * jitterScale * 0.85;
      pos.z += (nextRand() - 0.5) * jitterScale;
    }
    leafAnchors.push({
      pos,
      radius: baseLeafR * radiusMul * (0.86 + nextRand() * 0.28),
      outerWeight,
    });
  };

  // 1. Sinuous tapered trunk with flared root buttress gripping the hillside
  const trunkSpine = [
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(trunkCurveX * 0.45, trunkHeight * 0.34, trunkCurveZ * 0.4),
    new THREE.Vector3(trunkCurveX * 0.92, trunkHeight * 0.68, trunkCurveZ * 0.85),
    new THREE.Vector3(trunkCurveX * 0.65, trunkHeight, trunkCurveZ * 0.55),
  ];
  const trunkCurve = new THREE.CatmullRomCurve3(trunkSpine);
  parts.push(
    createBotanicalBranchTube(
      trunkSpine,
      trunkRadiusBase,
      trunkRadiusTop,
      isHero ? 10 : 5,
      isHero ? 10 : 4,
      0.58,
    ),
  );

  // Subtle surface root tendrils hugging the soil for the Hero Lone Tree
  if (isHero) {
    for (let r = 0; r < 4; r++) {
      const ra = r * (Math.PI * 0.5) + 0.35;
      const rootPts = [
        new THREE.Vector3(Math.cos(ra) * trunkRadiusBase * 0.45, 0.22, Math.sin(ra) * trunkRadiusBase * 0.45),
        new THREE.Vector3(Math.cos(ra) * trunkRadiusBase * 1.15, 0.06, Math.sin(ra) * trunkRadiusBase * 1.15),
        new THREE.Vector3(Math.cos(ra) * trunkRadiusBase * 1.85, -0.04, Math.sin(ra) * trunkRadiusBase * 1.85),
      ];
      parts.push(createBotanicalBranchTube(rootPts, trunkRadiusBase * 0.48, trunkRadiusBase * 0.14, 5, 4, 0));
    }
  }

  // 2. Primary sweeping boughs -> Secondary limbs -> Delicate tapering terminal twigs
  for (let b = 0; b < boughs.length; b++) {
    const spec = boughs[b];
    const bStart = trunkCurve.getPoint(spec.startT);
    const cosY = Math.cos(spec.yaw);
    const sinY = Math.sin(spec.yaw);
    const horiz = Math.cos(spec.elevation);
    const vert = Math.sin(spec.elevation);
    const perpX = -sinY;
    const perpZ = cosY;

    const bMid = bStart.clone().add(
      new THREE.Vector3(
        cosY * horiz * spec.length * 0.52 + perpX * spec.sway * spec.length,
        vert * spec.length * 0.48 + spec.droopEnd * 0.22,
        sinY * horiz * spec.length * 0.52 + perpZ * spec.sway * spec.length,
      ),
    );
    const bEnd = bStart.clone().add(
      new THREE.Vector3(
        cosY * horiz * spec.length + perpX * spec.sway * spec.length * 0.4,
        vert * spec.length + spec.droopEnd,
        sinY * horiz * spec.length + perpZ * spec.sway * spec.length * 0.4,
      ),
    );

    const bR0 = trunkRadiusTop * spec.radiusRatio;
    const bR1 = bR0 * 0.36;
    const boughPts = [bStart, bMid, bEnd];
    const boughCurve = new THREE.CatmullRomCurve3(boughPts);
    parts.push(createBotanicalBranchTube(boughPts, bR0, bR1, isHero ? 7 : 4, isHero ? 6 : 3, 0));

    if (b === 0) {
      const pt = boughCurve.getPoint(0.46);
      const rAt = bR0 + (bR1 - bR0) * 0.46;
      primaryBoughPerch = new THREE.Vector3(pt.x, pt.y + rAt * 0.88, pt.z);
      if (boughs.length < 2) {
        secondaryBoughPerch = primaryBoughPerch.clone();
      }
    } else if (b === 1) {
      const pt = boughCurve.getPoint(0.50);
      const rAt = bR0 + (bR1 - bR0) * 0.50;
      secondaryBoughPerch = new THREE.Vector3(pt.x, pt.y + rAt * 0.88, pt.z);
    }

    // Inner-crown leaf tufts nestled along upper bough forks (fill summer crown volume softly)
    pushCluster(boughCurve.getPoint(0.70), 1.06, 0.22, baseLeafR * 0.28);
    if (isHero) {
      pushCluster(boughCurve.getPoint(0.52), 0.96, 0.16, baseLeafR * 0.42);
      pushCluster(bEnd, 1.0, 0.48, baseLeafR * 0.32);
    }

    // Secondary sweeping limbs forking gracefully off each primary bough
    for (let s = 0; s < spec.subCount; s++) {
      const subT = 0.44 + (s / Math.max(1, spec.subCount)) * 0.48;
      const sStart = boughCurve.getPoint(subT);
      const side = s % 2 === 0 ? 1 : -1;
      const subYaw = spec.yaw + side * (0.46 + ((b + s + seedOffset) % 3) * 0.14);
      const subLen = spec.length * (0.56 - s * 0.08);
      const subElev = Math.min(1.26, spec.elevation + 0.18 + (s % 2) * 0.12);

      const sHoriz = Math.cos(subElev);
      const sVert = Math.sin(subElev);
      const sMid = sStart.clone().add(
        new THREE.Vector3(
          Math.cos(subYaw) * sHoriz * subLen * 0.54,
          sVert * subLen * 0.5 + 0.04 * subLen,
          Math.sin(subYaw) * sHoriz * subLen * 0.54,
        ),
      );
      const sEnd = sStart.clone().add(
        new THREE.Vector3(
          Math.cos(subYaw) * sHoriz * subLen,
          sVert * subLen + 0.11 * subLen,
          Math.sin(subYaw) * sHoriz * subLen,
        ),
      );

      const sR0 = bR0 * (0.62 - subT * 0.25);
      const sR1 = Math.max(0.0055, sR0 * 0.28);
      const subPts = [sStart, sMid, sEnd];
      const subCurve = new THREE.CatmullRomCurve3(subPts);
      parts.push(createBotanicalBranchTube(subPts, sR0, sR1, isHero ? 5 : 3, isHero ? 4 : 2, 0));

      if (isHero) {
        pushCluster(sMid, 0.98, 0.36, baseLeafR * 0.26);
      }
      pushCluster(sEnd, 1.04, 0.68, baseLeafR * 0.20);

      // Tier 3: Fine whisper-thin forked terminal twigs creating the airy lacework crown!
      const twigCount = isHero ? 2 : 1;
      for (let tw = 0; tw < twigCount; tw++) {
        const twT = tw === 0 ? 0.62 : 0.86;
        const twStart = subCurve.getPoint(twT);
        const twSide = (tw + s + b) % 2 === 0 ? 1 : -1;
        const twYaw = subYaw + twSide * (0.42 + tw * 0.18);
        const twLen = subLen * (0.52 - tw * 0.1);
        const twElev = Math.min(1.36, subElev + 0.15);

        const twMid = twStart.clone().add(
          new THREE.Vector3(
            Math.cos(twYaw) * Math.cos(twElev) * twLen * 0.52,
            Math.sin(twElev) * twLen * 0.54,
            Math.sin(twYaw) * Math.cos(twElev) * twLen * 0.52,
          ),
        );
        const twEnd = twStart.clone().add(
          new THREE.Vector3(
            Math.cos(twYaw) * Math.cos(twElev) * twLen,
            Math.sin(twElev) * twLen + 0.06 * twLen,
            Math.sin(twYaw) * Math.cos(twElev) * twLen,
          ),
        );
        parts.push(
          createBotanicalBranchTube(
            [twStart, twMid, twEnd],
            Math.max(0.006, sR0 * 0.42),
            isHero ? 0.0055 : 0.0042,
            isHero ? 4 : 3,
            isHero ? 3 : 2,
            0,
          ),
        );

        // Anchor crisp leaf-cluster bouquets right onto each delicate terminal twig
        if (isHero) {
          pushCluster(twMid, 0.88, 0.68, baseLeafR * 0.18);
          pushCluster(twEnd, 0.95, 0.94, baseLeafR * 0.16);
          pushCluster(twEnd, 0.82, 0.84, baseLeafR * 0.46);
        } else {
          pushCluster(twEnd, 1.0, 0.92, baseLeafR * 0.14);
        }
      }
    }

    // Delicate forked tip right off the end of each primary bough
    const tipYawA = spec.yaw + 0.34;
    const tipYawB = spec.yaw - 0.38;
    const tipLen = spec.length * 0.34;
    for (const tyaw of [tipYawA, tipYawB]) {
      const tEnd = bEnd.clone().add(
        new THREE.Vector3(
          Math.cos(tyaw) * tipLen * 0.72,
          tipLen * 0.76,
          Math.sin(tyaw) * tipLen * 0.72,
        ),
      );
      const tMid = bEnd.clone().lerp(tEnd, 0.5).add(new THREE.Vector3(0, tipLen * 0.08, 0));
      parts.push(
        createBotanicalBranchTube(
          [bEnd, tMid, tEnd],
          bR1 * 0.92,
          isHero ? 0.005 : 0.004,
          isHero ? 4 : 3,
          2,
          0,
        ),
      );

      pushCluster(tEnd, 0.98, 0.88, baseLeafR * 0.16);
      if (isHero) {
        pushCluster(tMid, 0.92, 0.60, baseLeafR * 0.24);
      }
    }
  }

  return { parts, leafAnchors, primaryBoughPerch, secondaryBoughPerch };
}

/**
 * Converts twig-anchored LeafAnchors into a single draw-call billboarded leaf-cluster crown geometry
 * with transferred spherical outward crown normals (Ghibli-style unified cel shading across cards).
 */
function buildLeafClusterCrownGeometry(
  anchors: readonly LeafAnchor[],
  seedOffset: number,
): THREE.BufferGeometry {
  const count = anchors.length;
  const positions = new Float32Array(count * 4 * 3);
  const normals = new Float32Array(count * 4 * 3);
  const uvs = new Float32Array(count * 4 * 2);
  const corners = new Float32Array(count * 4 * 2);
  const meta = new Float32Array(count * 4 * 3);
  const indices = new Uint32Array(count * 6);

  // Compute crown centroid so transferred normals radiate smoothly outward from the whole canopy
  const crownCenter = new THREE.Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    crownCenter.add(anchors[i].pos);
    if (anchors[i].pos.y < minY) minY = anchors[i].pos.y;
    if (anchors[i].pos.y > maxY) maxY = anchors[i].pos.y;
  }
  if (count > 0) {
    crownCenter.divideScalar(count);
    // Shift normal center slightly downward so top & sunlit shoulders catch bright Ghibli toon band
    crownCenter.y -= (maxY - minY) * 0.16;
  }
  const ySpan = Math.max(0.01, maxY - minY);

  const quadCorners: ReadonlyArray<readonly [number, number, number, number]> = [
    [-1, -1, 0, 0],
    [1, -1, 1, 0],
    [1, 1, 1, 1],
    [-1, 1, 0, 1],
  ];

  // Golden-ratio quasi-random sequence guarantees evenly distributed whole-cluster thinning across every bough!
  const phi = 0.61803398875;
  const outNormal = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const a = anchors[i];
    outNormal.subVectors(a.pos, crownCenter);
    // Gentle upward bias gives warm watercolor top-lit canopy shading
    outNormal.y += ySpan * 0.22;
    if (outNormal.lengthSq() < 1e-6) {
      outNormal.set(0, 1, 0);
    } else {
      outNormal.normalize();
    }

    const frac = (i * phi + seedOffset * 0.137) % 1;
    // Slight outer-tip preference in abscission (outer tips shed first, inner fork tufts linger longest!)
    const dropThreshold = Math.min(
      0.97,
      Math.max(0.03, frac * 0.78 + a.outerWeight * 0.22),
    );
    const rustlePhase = ((i * 2.39996 + seedOffset * 1.17) % (Math.PI * 2));
    const heightFrac = Math.min(1, Math.max(0, (a.pos.y - minY) / ySpan));
    // Subtle sunlit-top / deep-understory watercolor value shift per cluster
    const tintVar = (heightFrac - 0.45) * 0.16 + ((frac - 0.5) * 0.10);

    // Pre-rotate each quad uniquely so repeating bouquet sprites never look stamped
    const rotAngle = ((i * 1.61803 + seedOffset * 0.71) % 1) * Math.PI * 2;
    const ca = Math.cos(rotAngle);
    const sa = Math.sin(rotAngle);
    const flipX = i % 2 === 0 ? 1 : -1;

    const vBase = i * 4;
    for (let c = 0; c < 4; c++) {
      const [qx, qy, u, v] = quadCorners[c];
      const sx = qx * a.radius * flipX;
      const sy = qy * a.radius;
      const rx = sx * ca - sy * sa;
      const ry = sx * sa + sy * ca;

      const vi3 = (vBase + c) * 3;
      const vi2 = (vBase + c) * 2;
      positions[vi3 + 0] = a.pos.x;
      positions[vi3 + 1] = a.pos.y;
      positions[vi3 + 2] = a.pos.z;

      normals[vi3 + 0] = outNormal.x;
      normals[vi3 + 1] = outNormal.y;
      normals[vi3 + 2] = outNormal.z;

      uvs[vi2 + 0] = u;
      uvs[vi2 + 1] = v;

      corners[vi2 + 0] = rx;
      corners[vi2 + 1] = ry;

      meta[vi3 + 0] = dropThreshold;
      meta[vi3 + 1] = rustlePhase;
      meta[vi3 + 2] = tintVar;
    }

    const iBase = i * 6;
    indices[iBase + 0] = vBase + 0;
    indices[iBase + 1] = vBase + 1;
    indices[iBase + 2] = vBase + 2;
    indices[iBase + 3] = vBase + 0;
    indices[iBase + 4] = vBase + 2;
    indices[iBase + 5] = vBase + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setAttribute('aClusterMeta', new THREE.BufferAttribute(meta, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export const BARE_TREE_VARIANT_COUNT = 3;

const BARE_TREE_CONFIGS = [
  // 0: Graceful spreading woodland oak/beech with sweeping symmetrical-asymmetric crown
  {
    trunkHeight: 0.48,
    trunkRadiusBase: 0.082,
    trunkRadiusTop: 0.048,
    trunkCurveX: 0.04,
    trunkCurveZ: 0.025,
    boughs: [
      { yaw: 0.25, startT: 0.84, length: 0.56, elevation: 0.72, droopEnd: 0.14, sway: 0.10, radiusRatio: 0.78, subCount: 2 },
      { yaw: 1.62, startT: 0.90, length: 0.52, elevation: 0.86, droopEnd: 0.12, sway: -0.09, radiusRatio: 0.74, subCount: 2 },
      { yaw: 2.95, startT: 0.80, length: 0.58, elevation: 0.66, droopEnd: 0.15, sway: 0.11, radiusRatio: 0.80, subCount: 2 },
      { yaw: 4.48, startT: 0.88, length: 0.50, elevation: 0.78, droopEnd: 0.12, sway: -0.10, radiusRatio: 0.70, subCount: 2 },
      { yaw: 5.45, startT: 0.98, length: 0.46, elevation: 1.16, droopEnd: 0.10, sway: 0.06, radiusRatio: 0.64, subCount: 2 },
    ],
  },
  // 1: Broad twin-crown storybook maple/birch with airy arching side boughs
  {
    trunkHeight: 0.42,
    trunkRadiusBase: 0.085,
    trunkRadiusTop: 0.046,
    trunkCurveX: -0.055,
    trunkCurveZ: 0.03,
    boughs: [
      { yaw: -0.12, startT: 0.78, length: 0.64, elevation: 0.60, droopEnd: 0.16, sway: 0.12, radiusRatio: 0.82, subCount: 2 },
      { yaw: 3.04, startT: 0.82, length: 0.62, elevation: 0.64, droopEnd: 0.16, sway: -0.11, radiusRatio: 0.80, subCount: 2 },
      { yaw: 1.38, startT: 0.92, length: 0.54, elevation: 0.96, droopEnd: 0.12, sway: 0.08, radiusRatio: 0.68, subCount: 2 },
      { yaw: 4.72, startT: 0.90, length: 0.52, elevation: 0.82, droopEnd: 0.14, sway: -0.08, radiusRatio: 0.68, subCount: 2 },
    ],
  },
  // 2: Slender wind-sculpted hillside elm with lofty sweeping upper forks
  {
    trunkHeight: 0.56,
    trunkRadiusBase: 0.076,
    trunkRadiusTop: 0.044,
    trunkCurveX: 0.05,
    trunkCurveZ: -0.035,
    boughs: [
      { yaw: 0.52, startT: 0.86, length: 0.52, elevation: 0.84, droopEnd: 0.14, sway: 0.09, radiusRatio: 0.76, subCount: 2 },
      { yaw: 2.38, startT: 0.82, length: 0.54, elevation: 0.78, droopEnd: 0.15, sway: -0.10, radiusRatio: 0.76, subCount: 2 },
      { yaw: 4.18, startT: 0.90, length: 0.48, elevation: 0.88, droopEnd: 0.13, sway: 0.08, radiusRatio: 0.70, subCount: 2 },
      { yaw: 1.42, startT: 0.98, length: 0.48, elevation: 1.20, droopEnd: 0.11, sway: -0.06, radiusRatio: 0.64, subCount: 2 },
    ],
  },
] as const;

/**
 * Exquisite hand-drawn deciduous bare trunk & 3-tier fine-twig crown skeleton (3 organic archetypes).
 * Paired 1:1 with `createDeciduousLeafCrownGeometry(variant)` so leaf bouquets cling to exact twig tips!
 */
export function createBareTreeSkeletonGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % BARE_TREE_VARIANT_COUNT) + BARE_TREE_VARIANT_COUNT) % BARE_TREE_VARIANT_COUNT;
  const cfg = BARE_TREE_CONFIGS[idx];
  const { parts } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: idx * 3,
  });
  return mergeSimpleGeometries(parts);
}

/**
 * Exact local-space top-of-bough wooden perch coordinate on `createBareTreeSkeletonGeometry(variant)`.
 */
export function getBareTreePerchLocal(variant = 0): THREE.Vector3 {
  const idx = ((variant % BARE_TREE_VARIANT_COUNT) + BARE_TREE_VARIANT_COUNT) % BARE_TREE_VARIANT_COUNT;
  const cfg = BARE_TREE_CONFIGS[idx];
  const { parts, primaryBoughPerch } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: idx * 3,
  });
  for (const p of parts) p.dispose();
  return primaryBoughPerch;
}

/**
 * Twig-anchored discrete watercolor leaf-cluster crown matching `createBareTreeSkeletonGeometry(variant)` 1:1.
 * Uses view-space billboarded botanical bouquets + transferred smooth crown normals for Ghibli-style cel shading.
 */
export function createDeciduousLeafCrownGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % BARE_TREE_VARIANT_COUNT) + BARE_TREE_VARIANT_COUNT) % BARE_TREE_VARIANT_COUNT;
  const cfg = BARE_TREE_CONFIGS[idx];
  const { parts, leafAnchors } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: idx * 3,
  });
  for (const p of parts) p.dispose();
  return buildLeafClusterCrownGeometry(leafAnchors, idx * 7 + 3);
}

export const APPLE_TREE_VARIANT_COUNT = 3;

const APPLE_TREE_CONFIGS = [
  // 0: Classic broad-domed storybook orchard apple tree with welcoming spreading lower boughs
  {
    trunkHeight: 0.42,
    trunkRadiusBase: 0.088,
    trunkRadiusTop: 0.052,
    trunkCurveX: 0.048,
    trunkCurveZ: 0.022,
    boughs: [
      { yaw: 0.18, startT: 0.78, length: 0.64, elevation: 0.56, droopEnd: 0.08, sway: 0.11, radiusRatio: 0.82, subCount: 2 },
      { yaw: 1.46, startT: 0.84, length: 0.60, elevation: 0.66, droopEnd: 0.07, sway: -0.09, radiusRatio: 0.76, subCount: 2 },
      { yaw: 2.74, startT: 0.76, length: 0.66, elevation: 0.54, droopEnd: 0.09, sway: 0.10, radiusRatio: 0.82, subCount: 2 },
      { yaw: 4.02, startT: 0.82, length: 0.58, elevation: 0.62, droopEnd: 0.08, sway: -0.10, radiusRatio: 0.74, subCount: 2 },
      { yaw: 5.26, startT: 0.94, length: 0.52, elevation: 1.02, droopEnd: 0.06, sway: 0.06, radiusRatio: 0.68, subCount: 2 },
    ],
  },
  // 1: Gnarled leaning heritage apple tree with asymmetrical sunlit orchard canopy
  {
    trunkHeight: 0.39,
    trunkRadiusBase: 0.092,
    trunkRadiusTop: 0.050,
    trunkCurveX: -0.058,
    trunkCurveZ: 0.032,
    boughs: [
      { yaw: -0.22, startT: 0.76, length: 0.68, elevation: 0.50, droopEnd: 0.09, sway: 0.12, radiusRatio: 0.84, subCount: 2 },
      { yaw: 1.18, startT: 0.86, length: 0.58, elevation: 0.76, droopEnd: 0.07, sway: -0.08, radiusRatio: 0.74, subCount: 2 },
      { yaw: 2.52, startT: 0.80, length: 0.64, elevation: 0.58, droopEnd: 0.08, sway: 0.09, radiusRatio: 0.78, subCount: 2 },
      { yaw: 3.94, startT: 0.84, length: 0.60, elevation: 0.64, droopEnd: 0.08, sway: -0.11, radiusRatio: 0.74, subCount: 2 },
      { yaw: 5.05, startT: 0.95, length: 0.50, elevation: 1.06, droopEnd: 0.05, sway: 0.05, radiusRatio: 0.66, subCount: 2 },
    ],
  },
  // 2: Rounded upright orchard apple tree with balanced layered blossom & fruiting boughs
  {
    trunkHeight: 0.45,
    trunkRadiusBase: 0.084,
    trunkRadiusTop: 0.049,
    trunkCurveX: 0.038,
    trunkCurveZ: -0.034,
    boughs: [
      { yaw: 0.52, startT: 0.80, length: 0.62, elevation: 0.62, droopEnd: 0.08, sway: 0.09, radiusRatio: 0.80, subCount: 2 },
      { yaw: 1.88, startT: 0.84, length: 0.60, elevation: 0.68, droopEnd: 0.07, sway: -0.09, radiusRatio: 0.76, subCount: 2 },
      { yaw: 3.24, startT: 0.78, length: 0.64, elevation: 0.56, droopEnd: 0.09, sway: 0.10, radiusRatio: 0.80, subCount: 2 },
      { yaw: 4.62, startT: 0.86, length: 0.56, elevation: 0.72, droopEnd: 0.07, sway: -0.08, radiusRatio: 0.72, subCount: 2 },
      { yaw: 2.55, startT: 0.96, length: 0.48, elevation: 1.12, droopEnd: 0.05, sway: 0.05, radiusRatio: 0.64, subCount: 2 },
    ],
  },
] as const;

interface OrganPartSpec {
  geo: THREE.BufferGeometry;
  pivot: THREE.Vector3;
  dropThreshold: number;
  phase: number;
  color: THREE.Color;
}

/**
 * Merges colored 3D organ parts (blossom petals/stamens or apples/stems) into a single
 * non-indexed BufferGeometry carrying `position`, `normal`, `color`, `aPivot`, and `aOrganMeta`.
 */
function mergeAppleOrganParts(specs: readonly OrganPartSpec[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed: THREE.BufferGeometry[] = [];
  for (const s of specs) {
    const g = s.geo.index ? s.geo.toNonIndexed() : s.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    nonIndexed.push(g);
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const pivots = new Float32Array(totalVerts * 3);
  const meta = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const g = nonIndexed[i];
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const colAttr = g.attributes.color;
    const count = pos.count;

    for (let v = 0; v < count; v++) {
      const dst3 = (offset + v) * 3;
      const dst2 = (offset + v) * 2;
      positions[dst3 + 0] = pos.getX(v);
      positions[dst3 + 1] = pos.getY(v);
      positions[dst3 + 2] = pos.getZ(v);

      normals[dst3 + 0] = norm.getX(v);
      normals[dst3 + 1] = norm.getY(v);
      normals[dst3 + 2] = norm.getZ(v);

      if (colAttr) {
        colors[dst3 + 0] = colAttr.getX(v);
        colors[dst3 + 1] = colAttr.getY(v);
        colors[dst3 + 2] = colAttr.getZ(v);
      } else {
        colors[dst3 + 0] = s.color.r;
        colors[dst3 + 1] = s.color.g;
        colors[dst3 + 2] = s.color.b;
      }

      pivots[dst3 + 0] = s.pivot.x;
      pivots[dst3 + 1] = s.pivot.y;
      pivots[dst3 + 2] = s.pivot.z;

      meta[dst2 + 0] = s.dropThreshold;
      meta[dst2 + 1] = s.phase;
    }

    offset += count;
    if (g !== s.geo) g.dispose();
    s.geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setAttribute('aPivot', new THREE.BufferAttribute(pivots, 3));
  merged.setAttribute('aOrganMeta', new THREE.BufferAttribute(meta, 2));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Builds a single sculptural 3D 5-petal apple blossom (cupped blush-white petals + warm golden stamen core)
 * oriented outward along `outDir` around `pivot`.
 */
function buildSingleAppleBlossomParts(
  pivot: THREE.Vector3,
  outDir: THREE.Vector3,
  blossomRadius: number,
  spinAngle: number,
  dropThreshold: number,
  phase: number,
): OrganPartSpec[] {
  const parts: OrganPartSpec[] = [];
  const up = outDir.clone().normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  const spinQ = new THREE.Quaternion().setFromAxisAngle(up, spinAngle);
  quat.premultiply(spinQ);

  const petalColorOuter = new THREE.Color(0xfff6f8);
  const petalColorBlush = new THREE.Color(0xf7b9cc);
  const stamenColor = new THREE.Color(0xf4c446);

  // 5 cupped rounded watercolor petals radiating around the blossom center
  for (let p = 0; p < 5; p++) {
    const ang = (p / 5) * Math.PI * 2;
    const petalGeo = new THREE.SphereGeometry(blossomRadius * 0.48, 6, 4);
    // Flatten into a delicate cupped oval petal
    petalGeo.scale(0.84, 0.22, 1.12);
    // Slight upward cup tilt & radial placement
    petalGeo.rotateX(-0.26);
    petalGeo.translate(0, blossomRadius * 0.08, blossomRadius * 0.44);
    petalGeo.rotateY(ang);

    // Subtle rosy blush near petal base, creamy snow-white toward outer rim
    const pos = petalGeo.attributes.position;
    const vCols = new Float32Array(pos.count * 3);
    const tmpCol = new THREE.Color();
    for (let v = 0; v < pos.count; v++) {
      const rDist = Math.hypot(pos.getX(v), pos.getZ(v)) / Math.max(0.001, blossomRadius * 0.92);
      const t = Math.min(1, Math.max(0, rDist));
      tmpCol.copy(petalColorBlush).lerp(petalColorOuter, Math.pow(t, 0.72));
      vCols[v * 3 + 0] = tmpCol.r;
      vCols[v * 3 + 1] = tmpCol.g;
      vCols[v * 3 + 2] = tmpCol.b;
    }
    petalGeo.setAttribute('color', new THREE.BufferAttribute(vCols, 3));

    petalGeo.applyQuaternion(quat);
    petalGeo.translate(pivot.x, pivot.y, pivot.z);
    parts.push({ geo: petalGeo, pivot, dropThreshold, phase, color: petalColorOuter });
  }

  // Warm golden stamen dome at the flower heart
  const coreGeo = new THREE.SphereGeometry(blossomRadius * 0.24, 6, 4);
  coreGeo.scale(1.0, 0.65, 1.0);
  coreGeo.translate(0, blossomRadius * 0.10, 0);
  coreGeo.applyQuaternion(quat);
  coreGeo.translate(pivot.x, pivot.y, pivot.z);
  parts.push({ geo: coreGeo, pivot, dropThreshold, phase, color: stamenColor });

  return parts;
}

/**
 * Builds a single plump hand-drawn 3D apple hanging downward from `pivot` with subtle top/bottom dimples,
 * warm sunlit cheek shading (multiplied by dynamic ripening instanceColor), and a tiny dark woody stem.
 */
function buildSingleAppleFruitParts(
  pivot: THREE.Vector3,
  radius: number,
  tiltX: number,
  tiltZ: number,
  dropThreshold: number,
  phase: number,
): OrganPartSpec[] {
  const stemLen = radius * 0.62;
  const appleCenterY = -(stemLen + radius * 0.78);

  // 1. Plump sculpted apple body (wider shoulders, gently tapered base, subtle top/bottom indents)
  const bodyGeo = new THREE.SphereGeometry(radius, 9, 7);
  const pos = bodyGeo.attributes.position;
  const vCols = new Float32Array(pos.count * 3);
  const brightCheek = new THREE.Color(1.0, 1.0, 0.98);
  const shadedBase = new THREE.Color(0.75, 0.72, 0.73);
  const tmpCol = new THREE.Color();

  for (let v = 0; v < pos.count; v++) {
    let x = pos.getX(v);
    let y = pos.getY(v);
    let z = pos.getZ(v);
    const yn = y / radius; // -1..+1
    const rHoriz = Math.hypot(x, z) / radius;

    // Classic apple profile: fuller upper shoulders (+y), slightly narrower bottom (-y)
    const waist = 1.02 + 0.10 * yn - 0.08 * yn * yn;
    x *= waist;
    z *= waist;
    // Slight oblate squash + subtle dimple at top calyx and bottom blossom end
    y *= 0.92;
    if (yn > 0.65) {
      y -= (1 - rHoriz) * radius * 0.22 * ((yn - 0.65) / 0.35);
    } else if (yn < -0.70) {
      y += (1 - rHoriz) * radius * 0.14 * ((-0.70 - yn) / 0.30);
    }
    pos.setXYZ(v, x, y, z);

    const lightT = Math.min(1, Math.max(0, (yn + 1) * 0.5));
    tmpCol.copy(shadedBase).lerp(brightCheek, Math.pow(lightT, 0.8));
    vCols[v * 3 + 0] = tmpCol.r;
    vCols[v * 3 + 1] = tmpCol.g;
    vCols[v * 3 + 2] = tmpCol.b;
  }
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(vCols, 3));
  bodyGeo.computeVertexNormals();
  bodyGeo.translate(0, appleCenterY, 0);
  bodyGeo.rotateX(tiltX);
  bodyGeo.rotateZ(tiltZ);
  bodyGeo.translate(pivot.x, pivot.y, pivot.z);

  // 2. Tiny curved-looking woody pedicel stem linking the apple dimple up to the twig pivot
  const stemGeo = new THREE.CylinderGeometry(radius * 0.09, radius * 0.13, stemLen * 1.18, 5, 1);
  stemGeo.translate(0, -stemLen * 0.52, 0);
  stemGeo.rotateX(tiltX);
  stemGeo.rotateZ(tiltZ);
  stemGeo.translate(pivot.x, pivot.y, pivot.z);

  return [
    { geo: bodyGeo, pivot, dropThreshold, phase, color: brightCheek },
    { geo: stemGeo, pivot, dropThreshold, phase, color: new THREE.Color(0.32, 0.24, 0.18) },
  ];
}

/**
 * Spreading storybook orchard apple tree trunk & 3-tier bough skeleton (3 variants).
 */
export function createAppleTreeSkeletonGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % APPLE_TREE_VARIANT_COUNT) + APPLE_TREE_VARIANT_COUNT) % APPLE_TREE_VARIANT_COUNT;
  const cfg = APPLE_TREE_CONFIGS[idx];
  const { parts } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 41 + idx * 5,
  });
  return mergeSimpleGeometries(parts);
}

/**
 * Exact local-space top-of-bough wooden perch coordinate on `createAppleTreeSkeletonGeometry(variant)`.
 */
export function getAppleTreePerchLocal(variant = 0): THREE.Vector3 {
  const idx = ((variant % APPLE_TREE_VARIANT_COUNT) + APPLE_TREE_VARIANT_COUNT) % APPLE_TREE_VARIANT_COUNT;
  const cfg = APPLE_TREE_CONFIGS[idx];
  const { parts, primaryBoughPerch } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 41 + idx * 5,
  });
  for (const p of parts) p.dispose();
  return primaryBoughPerch;
}

/**
 * Exact local-space wooden secondary-bough perch for sparrows on `createAppleTreeSkeletonGeometry(variant)`.
 */
export function getAppleTreeSparrowPerchLocal(variant = 0): THREE.Vector3 {
  const idx = ((variant % APPLE_TREE_VARIANT_COUNT) + APPLE_TREE_VARIANT_COUNT) % APPLE_TREE_VARIANT_COUNT;
  const cfg = APPLE_TREE_CONFIGS[idx];
  const { parts, secondaryBoughPerch } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 41 + idx * 5,
  });
  for (const p of parts) p.dispose();
  return secondaryBoughPerch;
}

/**
 * Twig-anchored lush watercolor leaf-cluster crown matching `createAppleTreeSkeletonGeometry(variant)` 1:1.
 */
export function createAppleLeafCrownGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % APPLE_TREE_VARIANT_COUNT) + APPLE_TREE_VARIANT_COUNT) % APPLE_TREE_VARIANT_COUNT;
  const cfg = APPLE_TREE_CONFIGS[idx];
  const { parts, leafAnchors } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 41 + idx * 5,
  });
  for (const p of parts) p.dispose();
  return buildLeafClusterCrownGeometry(leafAnchors, 23 + idx * 7);
}

/**
 * Twig-anchored 3D spring apple-blossom clusters (5-petal blush-white flowers with golden stamen cores)
 * matching `createAppleTreeSkeletonGeometry(variant)` 1:1.
 */
export function createAppleBlossomGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % APPLE_TREE_VARIANT_COUNT) + APPLE_TREE_VARIANT_COUNT) % APPLE_TREE_VARIANT_COUNT;
  const cfg = APPLE_TREE_CONFIGS[idx];
  const { parts, leafAnchors } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 41 + idx * 5,
  });
  for (const p of parts) p.dispose();

  // Compute crown center so blossoms face outward/upward around the sunlit dome silhouette
  const center = new THREE.Vector3();
  for (const a of leafAnchors) center.add(a.pos);
  if (leafAnchors.length > 0) center.divideScalar(leafAnchors.length);

  let rng = (idx + 7) * 7919 + 104729;
  const nextRand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  const organParts: OrganPartSpec[] = [];
  const phi = 0.61803398875;

  for (let i = 0; i < leafAnchors.length; i++) {
    const a = leafAnchors[i];
    const out = a.pos.clone().sub(center);
    if (out.lengthSq() < 1e-5) out.set(0, 1, 0);
    else out.normalize();

    // Place 2–3 lush 5-petal blossoms in a corymb bouquet nestled snugly right onto each twig tip
    const clusterCount = a.outerWeight > 0.55 ? 2 : 1;
    for (let k = 0; k < clusterCount; k++) {
      const jitter = new THREE.Vector3(
        (nextRand() - 0.5) * 0.13,
        (nextRand() - 0.28) * 0.12,
        (nextRand() - 0.5) * 0.13,
      );
      const pushOut = 0.11 + nextRand() * 0.10;
      const pivot = a.pos.clone().addScaledVector(out, pushOut).add(jitter);
      const faceDir = out
        .clone()
        .add(new THREE.Vector3((nextRand() - 0.5) * 0.45, 0.35 + nextRand() * 0.35, (nextRand() - 0.5) * 0.45))
        .normalize();

      const radius = 0.102 + nextRand() * 0.032;
      const dropThreshold = Math.min(0.94, Math.max(0.06, ((i * 2 + k) * phi + idx * 0.23) % 1));
      const phase = nextRand() * Math.PI * 2;

      organParts.push(
        ...buildSingleAppleBlossomParts(pivot, faceDir, radius, nextRand() * Math.PI * 2, dropThreshold, phase),
      );
    }
  }

  return mergeAppleOrganParts(organParts);
}

export interface AppleFruitAnchor {
  pivot: THREE.Vector3;
  radius: number;
  tiltX: number;
  tiltZ: number;
  dropThreshold: number;
  phase: number;
}

/**
 * Deterministic bough-anchored local positions & drop thresholds for every hanging apple
 * on `createAppleTreeSkeletonGeometry(variant)`. Shared 1:1 between the hanging fruit mesh
 * and live falling apple spawning so ripe apples detach from their exact branch positions!
 */
export function getAppleFruitLocalAnchors(variant = 0): AppleFruitAnchor[] {
  const idx = ((variant % APPLE_TREE_VARIANT_COUNT) + APPLE_TREE_VARIANT_COUNT) % APPLE_TREE_VARIANT_COUNT;
  const cfg = APPLE_TREE_CONFIGS[idx];
  const { parts, leafAnchors } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 41 + idx * 5,
  });
  for (const p of parts) p.dispose();

  const center = new THREE.Vector3();
  for (const a of leafAnchors) center.add(a.pos);
  if (leafAnchors.length > 0) center.divideScalar(leafAnchors.length);

  let rng = (idx + 19) * 12997 + 33179;
  const nextRand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  const anchors: AppleFruitAnchor[] = [];
  const phi = 0.61803398875;

  // Select ~26–30 well-spaced outer & lower-mid bough positions for plump hanging apples
  for (let i = 0; i < leafAnchors.length; i++) {
    const a = leafAnchors[i];
    // Favor outer & lower-to-mid boughs so apples dangle visibly beneath & along the canopy edge
    if (a.outerWeight < 0.32 && i % 2 === 0) continue;

    const out = a.pos.clone().sub(center);
    const outHoriz = new THREE.Vector3(out.x, 0, out.z);
    if (outHoriz.lengthSq() < 1e-5) outHoriz.set(1, 0, 0);
    else outHoriz.normalize();

    const pushOut = 0.09 + nextRand() * 0.11;
    const dropY = -(0.02 + nextRand() * 0.05);
    const pivot = a.pos
      .clone()
      .addScaledVector(outHoriz, pushOut)
      .add(new THREE.Vector3((nextRand() - 0.5) * 0.09, dropY, (nextRand() - 0.5) * 0.09));

    const radius = 0.058 + nextRand() * 0.015;
    const tiltX = (nextRand() - 0.5) * 0.24;
    const tiltZ = (nextRand() - 0.5) * 0.24;
    const dropThreshold = Math.min(0.95, Math.max(0.05, (i * phi + idx * 0.31) % 1));
    const phase = nextRand() * Math.PI * 2;

    anchors.push({ pivot, radius, tiltX, tiltZ, dropThreshold, phase });
  }

  return anchors;
}

/**
 * Bough-anchored 3D hanging apples (sculpted oblate apple silhouettes with tiny dark woody stems)
 * matching `createAppleTreeSkeletonGeometry(variant)` 1:1.
 * Apples hang snugly beneath the outer & mid boughs so they nestle among the leaves with zero floating detachment!
 */
export function createAppleFruitGeometry(variant = 0): THREE.BufferGeometry {
  const anchors = getAppleFruitLocalAnchors(variant);
  const organParts: OrganPartSpec[] = [];

  for (const a of anchors) {
    organParts.push(
      ...buildSingleAppleFruitParts(a.pivot, a.radius, a.tiltX, a.tiltZ, a.dropThreshold, a.phase),
    );
  }

  return mergeAppleOrganParts(organParts);
}

/**
 * Standalone sculpted 3D apple mesh centered at `(0, 0, 0)` (oblate dimpled fruit body + tiny woody stem)
 * for live falling/bouncing apples and ground-resting windfall apples.
 * Carries `position`, `normal`, and `color` vertex attributes matching `buildSingleAppleFruitParts`
 * so `InstancedMesh` instance colors tint seamlessly from ripe crimson to late-autumn russet-burgundy.
 */
export function createSingleAppleMeshGeometry(radius = 1.0): THREE.BufferGeometry {
  const bodyGeo = new THREE.SphereGeometry(radius, 9, 7);
  const pos = bodyGeo.attributes.position as THREE.BufferAttribute;
  const vCols = new Float32Array(pos.count * 3);
  const brightCheek = new THREE.Color(1.0, 0.99, 0.95);
  const shadedBase = new THREE.Color(0.76, 0.72, 0.68);
  const tmpCol = new THREE.Color();

  for (let v = 0; v < pos.count; v++) {
    let x = pos.getX(v);
    let y = pos.getY(v);
    let z = pos.getZ(v);
    const yn = y / radius;
    const rHoriz = Math.hypot(x, z) / radius;

    const waist = 1.02 + 0.10 * yn - 0.08 * yn * yn;
    x *= waist;
    z *= waist;
    y *= 0.92;
    if (yn > 0.65) {
      y -= (1 - rHoriz) * radius * 0.22 * ((yn - 0.65) / 0.35);
    } else if (yn < -0.70) {
      y += (1 - rHoriz) * radius * 0.14 * ((-0.70 - yn) / 0.30);
    }
    pos.setXYZ(v, x, y, z);

    const lightT = Math.min(1, Math.max(0, (yn + 1) * 0.5));
    tmpCol.copy(shadedBase).lerp(brightCheek, Math.pow(lightT, 0.8));
    vCols[v * 3 + 0] = tmpCol.r;
    vCols[v * 3 + 1] = tmpCol.g;
    vCols[v * 3 + 2] = tmpCol.b;
  }
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(vCols, 3));
  bodyGeo.computeVertexNormals();

  // Tiny curved-feeling woody stem poking out of the top dimple
  const stemLen = radius * 0.44;
  const stemGeo = new THREE.CylinderGeometry(radius * 0.09, radius * 0.13, stemLen, 5, 1);
  stemGeo.translate(0, radius * 0.84 + stemLen * 0.36, 0);
  stemGeo.rotateZ(0.16);
  const stemPos = stemGeo.attributes.position as THREE.BufferAttribute;
  const stemCols = new Float32Array(stemPos.count * 3);
  for (let v = 0; v < stemPos.count; v++) {
    stemCols[v * 3 + 0] = 0.32;
    stemCols[v * 3 + 1] = 0.24;
    stemCols[v * 3 + 2] = 0.18;
  }
  stemGeo.setAttribute('color', new THREE.BufferAttribute(stemCols, 3));
  stemGeo.computeVertexNormals();

  const nonIdxParts = [bodyGeo, stemGeo].map((g) => (g.index ? g.toNonIndexed() : g));
  bodyGeo.dispose();
  stemGeo.dispose();

  let totalVerts = 0;
  for (const g of nonIdxParts) totalVerts += g.attributes.position.count;

  const mergedPos = new Float32Array(totalVerts * 3);
  const mergedNorm = new Float32Array(totalVerts * 3);
  const mergedCol = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const g of nonIdxParts) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const c = g.attributes.color as THREE.BufferAttribute;
    mergedPos.set(p.array as Float32Array, offset * 3);
    mergedNorm.set(n.array as Float32Array, offset * 3);
    mergedCol.set(c.array as Float32Array, offset * 3);
    offset += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(mergedCol, 3));
  return out;
}

/**
 * Weathered needle-stripped dead cypress snag geometry (normalized height 0..0.90)
 * with graceful curved spire trunk, flared root base, and slender drooping dead side limbs.
 */
export function createDeadCypressSnagGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % CYPRESS_VARIANT_COUNT) + CYPRESS_VARIANT_COUNT) % CYPRESS_VARIANT_COUNT;
  const parts: THREE.BufferGeometry[] = [];

  const snagHeight = idx === 0 ? 0.86 : idx === 1 ? 0.78 : 0.90;
  const swayX = idx === 1 ? -0.06 : 0.05;
  const swayZ = idx === 2 ? 0.04 : -0.03;
  const trunkSpine = [
    new THREE.Vector3(0, -0.03, 0),
    new THREE.Vector3(swayX * 0.4, snagHeight * 0.35, swayZ * 0.3),
    new THREE.Vector3(swayX * 0.95, snagHeight * 0.72, swayZ * 0.8),
    new THREE.Vector3(swayX * 0.85, snagHeight, swayZ * 0.9),
  ];
  const trunkCurve = new THREE.CatmullRomCurve3(trunkSpine);
  parts.push(createBotanicalBranchTube(trunkSpine, 0.19, 0.02, 5, 5, 0.42));

  // Slender drooping weathered conifer limbs with fine broken sub-twigs
  const stubLevels = [0.26, 0.36, 0.46, 0.56, 0.66, 0.76, 0.84];
  for (let s = 0; s < stubLevels.length; s++) {
    const t = stubLevels[s];
    const start = trunkCurve.getPoint(t);
    const ang = idx * 1.4 + s * 2.28;
    const len = (0.28 - t * 0.16) * (0.85 + (s % 3) * 0.12);
    const mid = start.clone().add(
      new THREE.Vector3(Math.cos(ang) * len * 0.55, -0.025 + (s % 2) * 0.02, Math.sin(ang) * len * 0.55),
    );
    const end = start.clone().add(
      new THREE.Vector3(Math.cos(ang) * len, -0.055 + (s % 2) * 0.04, Math.sin(ang) * len),
    );
    parts.push(createBotanicalBranchTube([start, mid, end], 0.038 * (1 - t * 0.45), 0.006, 3, 2, 0));

    if (s % 2 === 0 && len > 0.14) {
      const subStart = mid.clone();
      const subAng = ang + 0.65;
      const subEnd = subStart.clone().add(
        new THREE.Vector3(Math.cos(subAng) * len * 0.42, 0.015, Math.sin(subAng) * len * 0.42),
      );
      parts.push(
        createBotanicalBranchTube(
          [subStart, subStart.clone().lerp(subEnd, 0.5), subEnd],
          0.014,
          0.004,
          3,
          2,
          0,
        ),
      );
    }
  }

  return mergeSimpleGeometries(parts);
}

export interface LoneTreeRig {
  root: THREE.Group;
  swayPivot: THREE.Group;
  hitProxy: THREE.Mesh;
  canopyMesh: THREE.Mesh;
  canopyMat: THREE.MeshToonMaterial;
  canopyDensityHandle: LeafClusterHandle;
  trunkMat: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
  /** Exact local-space top-of-branch coordinate on the hero lone tree's exposed owl roost bough. */
  owlPerchLocal: THREE.Vector3;
  /** Exact local-space top-of-branch coordinates on two hero lone tree boughs for perching sparrows. */
  sparrowPerchLocals: THREE.Vector3[];
}

/**
 * Hero Lone Tree standing in the foreground sunlit meadow.
 * Composite multi-part Group: flared root buttress, gracefully curved tapered trunk,
 * exquisite 3-tier multi-forked fine twig crown, discrete twig-anchored watercolor leaf-cluster
 * bouquets (Ghibli transferred normals + whole-cluster seasonal thinning), and contact shadow.
 */
export function createLoneOvalTree(
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
): LoneTreeRig {
  const root = new THREE.Group();
  root.name = 'hero-lone-tree';

  // Refined calligraphic ink outline for graceful trunk & whisper-fine twigs
  const outlineTrunk = createInkOutlineMaterial(0.0085);

  // Sway pivot sits at trunk base so the whole tree flexes naturally on spring impact
  const swayPivot = new THREE.Group();
  root.add(swayPivot);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5a4a3a,
    roughness: 0.92,
    metalness: 0.02,
  });
  if (windUniforms) {
    applySnowCoverToMaterial(trunkMat, windUniforms.uSnowAmount, {
      slopeMin: 0.28,
      slopeMax: 0.78,
      maxBlend: 0.88,
    });
  }

  // 1. Exquisite Hero Botanical Trunk + Flared Roots + 5 Sweeping Boughs + 12 Limbs + 26 Fine Twigs
  const heroResult = buildGracefulBotanicalTreeParts({
    trunkHeight: 2.24,
    trunkRadiusBase: 0.145,
    trunkRadiusTop: 0.072,
    trunkCurveX: 0.095,
    trunkCurveZ: 0.032,
    detailLevel: 'hero',
    seedOffset: 1,
    boughs: [
      { yaw: 0.28, startT: 0.84, length: 1.22, elevation: 0.72, droopEnd: 0.26, sway: 0.12, radiusRatio: 0.76, subCount: 3 },
      { yaw: 1.62, startT: 0.90, length: 1.14, elevation: 0.88, droopEnd: 0.24, sway: -0.10, radiusRatio: 0.72, subCount: 2 },
      { yaw: 2.84, startT: 0.80, length: 1.28, elevation: 0.64, droopEnd: 0.28, sway: 0.13, radiusRatio: 0.78, subCount: 3 },
      { yaw: 4.34, startT: 0.86, length: 1.18, elevation: 0.76, droopEnd: 0.24, sway: -0.11, radiusRatio: 0.74, subCount: 2 },
      { yaw: 5.58, startT: 0.97, length: 1.12, elevation: 1.18, droopEnd: 0.20, sway: 0.08, radiusRatio: 0.66, subCount: 2 },
    ],
  });
  // Dedicated sturdy, clearly visible exposed wooden owl-roost limb extending forward-right
  // with a gently level perch saddle beneath the canopy so perched owls visibly clasp real wood!
  const roostLimbPts = [
    new THREE.Vector3(0.085, 1.48, 0.028),
    new THREE.Vector3(0.48, 1.67, 0.34),
    new THREE.Vector3(0.96, 1.68, 0.56),
    new THREE.Vector3(1.28, 1.79, 0.68),
  ];
  const roostLimbCurve = new THREE.CatmullRomCurve3(roostLimbPts);
  const roostR0 = 0.072;
  const roostR1 = 0.024;
  heroResult.parts.push(createBotanicalBranchTube(roostLimbPts, roostR0, roostR1, 8, 6, 0));
  // Small natural upward forked twig off the outer tip so the roost limb reads organically as part of the tree
  const roostTipBase = roostLimbCurve.getPoint(0.78);
  const roostTwigPts = [
    roostTipBase,
    roostTipBase.clone().add(new THREE.Vector3(0.14, 0.16, 0.02)),
    roostTipBase.clone().add(new THREE.Vector3(0.24, 0.34, -0.04)),
  ];
  heroResult.parts.push(createBotanicalBranchTube(roostTwigPts, 0.026, 0.007, 4, 3, 0));
  const perchT = 0.56;
  const perchPt = roostLimbCurve.getPoint(perchT);
  const perchBranchRadius = roostR0 + (roostR1 - roostR0) * perchT;
  const owlPerchLocal = new THREE.Vector3(
    perchPt.x,
    perchPt.y + perchBranchRadius * 0.88,
    perchPt.z,
  );

  // Lift any lower leaf-cluster anchors that would clip into the owl's upright body/face volume
  // so the owl perches beneath a leafy canopy overhang with both eyes cleanly unobstructed day & night
  const owlClearCenter = owlPerchLocal.clone().add(new THREE.Vector3(0, 0.44, 0.08));
  for (const anchor of heroResult.leafAnchors) {
    const dist = anchor.pos.distanceTo(owlClearCenter);
    const minClear = anchor.radius * 0.65 + 0.52;
    if (dist < minClear) {
      const lift = minClear - dist + 0.18;
      anchor.pos.y += lift;
      anchor.pos.z -= lift * 0.35;
    }
  }

  const heroSkeletonGeo = mergeSimpleGeometries(heroResult.parts);
  const heroSkeletonMesh = new THREE.Mesh(heroSkeletonGeo, trunkMat);
  heroSkeletonMesh.castShadow = true;
  heroSkeletonMesh.receiveShadow = true;
  addInkHull(heroSkeletonMesh, outlineTrunk);
  swayPivot.add(heroSkeletonMesh);

  // 2. Discrete hand-painted watercolor + fine-ink leaf-cluster bouquets anchored directly to the hero's 3D twigs!
  const canopyGeo = buildLeafClusterCrownGeometry(heroResult.leafAnchors, 11);
  const {
    material: canopyMat,
    depthMaterial: canopyDepthMat,
    handle: canopyDensityHandle,
  } = createLeafClusterCrownMaterial(textures, {
    instanced: false,
    color: 0x52824e,
    windUniforms,
  });
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;
  canopyMesh.customDepthMaterial = canopyDepthMat;
  canopyMesh.frustumCulled = false;
  swayPivot.add(canopyMesh);

  // 3. Contact shadow disc
  const contactShadow = createContactShadowDisc(1.35, textures.contactShadowMap, 0.52);
  root.add(contactShadow);

  // Invisible simplified hit proxy for clean raycasting when user clicks the lone tree
  const hitProxy = new THREE.Mesh(
    new THREE.CapsuleGeometry(1.25, 2.3, 6, 10),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitProxy.position.y = 2.4;
  hitProxy.userData.interactType = 'loneTree';
  swayPivot.add(hitProxy);

  return {
    root,
    swayPivot,
    hitProxy,
    canopyMesh,
    canopyMat,
    canopyDensityHandle,
    trunkMat,
    contactShadow,
    owlPerchLocal,
    sparrowPerchLocals: [heroResult.primaryBoughPerch, heroResult.secondaryBoughPerch],
  };
}

export interface GentlemanRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  headGroup: THREE.Group;
  lanternGroup: THREE.Group;
  lanternLight: THREE.PointLight;
}

/**
 * Storybook Top-Hat Gentleman in dark-green long coat.
 * Composite 10-part Group with bottom-center pivot, articulated limbs, ink outlines,
 * and varied roughness across wool coat, satin hatband, and leather boots.
 */
export function createTopHatGentleman(textures: StorybookTexturePack): GentlemanRig {
  const root = new THREE.Group();
  root.name = 'top-hat-gentleman';

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const inkThin = createInkOutlineMaterial(0.018);

  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x222925,
    roughness: 0.85,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e1c,
    roughness: 0.42,
    metalness: 0.1,
  });
  const coatMat = new THREE.MeshToonMaterial({
    color: 0x30533f,
    gradientMap: textures.toonGradient,
  });
  const skinMat = new THREE.MeshToonMaterial({
    color: 0xf4e3cf,
    gradientMap: textures.toonGradient,
  });
  const hatMat = new THREE.MeshStandardMaterial({
    color: 0x202724,
    roughness: 0.72,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0x7b8f64,
    roughness: 0.32,
    metalness: 0.25,
  });

  // Legs & boots
  const makeLeg = (offsetX: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(offsetX, 0.72, 0);

    const legMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.048, 0.66, 10),
      trouserMat,
    );
    legMesh.position.y = -0.33;
    legMesh.castShadow = true;
    addInkHull(legMesh, inkThin);
    pivot.add(legMesh);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.2), bootMat);
    boot.position.set(0, -0.67, 0.04);
    addInkHull(boot, inkThin);
    pivot.add(boot);

    return pivot;
  };

  const leftLeg = makeLeg(-0.085);
  const rightLeg = makeLeg(0.085);
  bodyGroup.add(leftLeg, rightLeg);

  // Flared dark-green long overcoat (LatheGeometry)
  const coatPts = [
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.25, 0.35),
    new THREE.Vector2(0.21, 0.72),
    new THREE.Vector2(0.17, 0.96),
    new THREE.Vector2(0.11, 1.04),
  ];
  const coatMesh = new THREE.Mesh(new THREE.LatheGeometry(coatPts, 14), coatMat);
  coatMesh.position.y = 0.56;
  coatMesh.castShadow = true;
  addInkHull(coatMesh, inkThin);
  bodyGroup.add(coatMesh);

  // Crisp ivory shirt collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.09, 12),
    new THREE.MeshToonMaterial({ color: 0xf7f4e8, gradientMap: textures.toonGradient }),
  );
  collar.position.y = 1.6;
  bodyGroup.add(collar);

  // Arms
  const makeArm = (offsetX: number, tiltZ: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(offsetX, 1.5, 0);
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.046, 0.56, 10),
      coatMat,
    );
    sleeve.position.y = -0.26;
    sleeve.castShadow = true;
    addInkHull(sleeve, inkThin);
    pivot.add(sleeve);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
    hand.position.y = -0.56;
    pivot.add(hand);

    pivot.rotation.z = tiltZ;
    return pivot;
  };

  const leftArm = makeArm(-0.22, 0.12);
  const rightArm = makeArm(0.22, -0.12);

  // Hand-drawn brass lantern carried in right hand during nighttime strolls
  const lanternGroup = new THREE.Group();
  lanternGroup.name = 'gentleman-lantern';
  lanternGroup.position.set(0.03, -0.66, 0.08);
  lanternGroup.visible = false;

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x3b3528,
    roughness: 0.45,
    metalness: 0.55,
  });
  const lanternGlassMat = new THREE.MeshBasicMaterial({
    color: 0xffe084,
  });

  const handleRing = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 12), brassMat);
  handleRing.position.y = 0.09;
  const roofCap = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.06, 6), brassMat);
  roofCap.position.y = 0.045;
  addInkHull(roofCap, inkThin);
  const glassCore = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.11, 8), lanternGlassMat);
  glassCore.position.y = -0.025;
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.024, 6), brassMat);
  basePlate.position.y = -0.09;
  addInkHull(basePlate, inkThin);

  const lanternLight = new THREE.PointLight(0xffbd59, 0, 18, 1.35);
  lanternLight.position.set(0, -0.02, 0.06);

  lanternGroup.add(handleRing, roofCap, glassCore, basePlate, lanternLight);
  rightArm.add(lanternGroup);

  bodyGroup.add(leftArm, rightArm);

  // Head + Tall Top Hat
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.76;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), skinMat);
  head.scale.set(0.92, 1.05, 0.95);
  head.castShadow = true;
  addInkHull(head, inkThin);
  headGroup.add(head);

  // Small storybook nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.06, 6), skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.01, 0.15);
  headGroup.add(nose);

  // Top hat brim
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.032, 16), hatMat);
  brim.position.y = 0.13;
  brim.rotation.z = -0.08;
  brim.castShadow = true;
  addInkHull(brim, inkThin);
  headGroup.add(brim);

  // Top hat tall slightly flared crown
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.44, 14), hatMat);
  crown.position.set(0.015, 0.35, 0);
  crown.rotation.z = -0.08;
  crown.castShadow = true;
  addInkHull(crown, inkThin);
  headGroup.add(crown);

  // Subtle satin hatband
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.129, 0.124, 0.065, 14), bandMat);
  band.position.set(0.005, 0.18, 0);
  band.rotation.z = -0.08;
  headGroup.add(band);

  // Ground contact shadow
  root.add(createContactShadowDisc(0.55, textures.contactShadowMap, 0.56));

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    headGroup,
    lanternGroup,
    lanternLight,
  };
}

export interface CompanionRig {
  root: THREE.Group;
  pointArm: THREE.Object3D;
  headGroup: THREE.Group;
}

/**
 * Storybook Companion Girl in sage-green coat-dress with blonde bob hair and little pack,
 * gesturing warmly toward the lone oval tree.
 */
export function createCompanionCharacter(textures: StorybookTexturePack): CompanionRig {
  const root = new THREE.Group();
  root.name = 'storybook-companion';

  const inkThin = createInkOutlineMaterial(0.018);

  const dressMat = new THREE.MeshToonMaterial({
    color: 0x45734c,
    gradientMap: textures.toonGradient,
  });
  const skinMat = new THREE.MeshToonMaterial({
    color: 0xf6e6d3,
    gradientMap: textures.toonGradient,
  });
  const hairMat = new THREE.MeshToonMaterial({
    color: 0xeae1c4,
    gradientMap: textures.toonGradient,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x262e28,
    roughness: 0.5,
  });
  const packMat = new THREE.MeshToonMaterial({
    color: 0x678f58,
    gradientMap: textures.toonGradient,
  });
  const claspMat = new THREE.MeshStandardMaterial({
    color: 0xd4b66a,
    roughness: 0.28,
    metalness: 0.7,
  });

  // Boots & legs
  for (const ox of [-0.075, 0.075]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.44, 10), bootMat);
    leg.position.set(ox, 0.24, 0);
    addInkHull(leg, inkThin);
    root.add(leg);
  }

  // Flared coat-dress (LatheGeometry)
  const dressPts = [
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.27, 0.26),
    new THREE.Vector2(0.21, 0.56),
    new THREE.Vector2(0.15, 0.8),
    new THREE.Vector2(0.1, 0.88),
  ];
  const dress = new THREE.Mesh(new THREE.LatheGeometry(dressPts, 14), dressMat);
  dress.position.y = 0.36;
  dress.castShadow = true;
  addInkHull(dress, inkThin);
  root.add(dress);

  // Little satchel / backpack on back with brass clasp
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.14), packMat);
  pack.position.set(0, 0.94, -0.17);
  pack.rotation.x = 0.14;
  pack.castShadow = true;
  addInkHull(pack, inkThin);
  root.add(pack);

  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.03), claspMat);
  clasp.position.set(0, 0.95, -0.245);
  root.add(clasp);

  // Left resting arm
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.44, 10), dressMat);
  leftArm.position.set(-0.2, 0.95, 0.02);
  leftArm.rotation.z = 0.25;
  addInkHull(leftArm, inkThin);
  root.add(leftArm);

  // Right gesturing arm pointing gently toward the lone oval tree
  const pointArm = new THREE.Group();
  pointArm.position.set(0.15, 1.12, 0.04);
  const armMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.036, 0.46, 10), dressMat);
  armMesh.rotation.z = -Math.PI / 2 + 0.18;
  armMesh.position.set(0.21, 0.03, 0.06);
  addInkHull(armMesh, inkThin);
  pointArm.add(armMesh);

  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), skinMat);
  hand.position.set(0.45, 0.06, 0.08);
  pointArm.add(hand);
  root.add(pointArm);

  // Head + Pale Blonde Bob Hair
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.38;
  root.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), skinMat);
  head.castShadow = true;
  addInkHull(head, inkThin);
  headGroup.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.158, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.68),
    hairMat,
  );
  hair.position.set(0, 0.02, -0.025);
  hair.rotation.x = -0.35;
  hair.scale.set(1.04, 1.02, 1.08);
  hair.castShadow = true;
  addInkHull(hair, inkThin);
  headGroup.add(hair);

  // Ground contact shadow
  root.add(createContactShadowDisc(0.5, textures.contactShadowMap, 0.52));

  return { root, pointArm, headGroup };
}

const LEAF_COLORS = [0x6e9e51, 0x89b359, 0x4f7f48, 0xb8cf62];

/**
 * Builds delicate, illustration-native physics meshes (curved botanical leaf and
 * airy dandelion seed fluff) with zero bulky fruits cluttering the sunlit meadow.
 */
export function createPhysicsPropMesh(
  kind: PropKind,
  radius: number,
  textures: StorybookTexturePack,
  variant = 0,
): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'leaf') {
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, -1.0);
    leafShape.quadraticCurveTo(0.68, -0.25, 0.52, 0.45);
    leafShape.quadraticCurveTo(0.28, 0.92, 0, 1.15);
    leafShape.quadraticCurveTo(-0.28, 0.92, -0.52, 0.45);
    leafShape.quadraticCurveTo(-0.68, -0.25, 0, -1.0);

    const bladeGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 8,
    });
    bladeGeo.center();
    // Add subtle organic cup curve to the leaf blade
    const pos = bladeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      pos.setZ(i, z + (x * x) * 0.24 - (y * y) * 0.08);
    }
    bladeGeo.computeVertexNormals();
    bladeGeo.scale(radius * 1.1, radius * 1.15, radius * 1.1);

    const bladeMat = new THREE.MeshToonMaterial({
      color: LEAF_COLORS[variant % LEAF_COLORS.length],
      gradientMap: textures.toonGradient,
    });
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.rotation.x = Math.PI * 0.42;
    blade.castShadow = true;
    addInkHull(blade, createInkOutlineMaterial(0.014, 0x1e2c22));
    group.add(blade);

    // Subtle dark central midrib & petiole stem
    const stemMat = new THREE.MeshStandardMaterial({
      color: 0x33472d,
      roughness: 0.9,
    });
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.04, radius * 0.055, radius * 1.55, 6),
      stemMat,
    );
    stem.rotation.x = Math.PI * 0.42;
    stem.position.set(0, -radius * 0.08, radius * 0.35);
    group.add(stem);
  } else {
    // Airy ivory dandelion seed tuft (seed body + thin stalk + pale radiating pappus crown)
    const seedMat = new THREE.MeshStandardMaterial({
      color: 0x746b48,
      roughness: 0.85,
    });
    const seed = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius * 0.14, radius * 0.34, 4, 8),
      seedMat,
    );
    seed.position.y = -radius * 0.52;
    group.add(seed);

    const stalk = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.025, radius * 0.03, radius * 0.72, 6),
      new THREE.MeshBasicMaterial({ color: 0xe9e6cf }),
    );
    stalk.position.y = -radius * 0.06;
    group.add(stalk);

    const fluffMat = new THREE.MeshToonMaterial({
      color: 0xfcfbee,
      gradientMap: textures.toonGradient,
    });
    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * 0.52, 1),
      fluffMat,
    );
    crown.position.y = radius * 0.36;
    crown.scale.set(1.15, 0.65, 1.15);
    addInkHull(crown, createInkOutlineMaterial(0.012, 0x566952));
    group.add(crown);
  }

  return group;
}

// ═══════════════════════════════════════════════════════════════════════════════
// NEW TREE SPECIES 1: WEEPING WILLOW (垂柳 — Pond Shoreline & Valley Swales)
// ═══════════════════════════════════════════════════════════════════════════════

export const WILLOW_TREE_VARIANT_COUNT = 2;

interface WillowCurtainAnchor {
  pivot: THREE.Vector3;
  length: number;
  archOutX: number;
  archOutZ: number;
  dropThreshold: number;
  phase: number;
  sunlitBias: number;
}

function buildWillowTreeData(variant: number): {
  woodParts: THREE.BufferGeometry[];
  curtainAnchors: WillowCurtainAnchor[];
  primaryBoughPerch: THREE.Vector3;
  secondaryBoughPerch: THREE.Vector3;
} {
  const idx = ((variant % WILLOW_TREE_VARIANT_COUNT) + WILLOW_TREE_VARIANT_COUNT) % WILLOW_TREE_VARIANT_COUNT;
  const woodParts: THREE.BufferGeometry[] = [];
  const curtainAnchors: WillowCurtainAnchor[] = [];
  let primaryBoughPerch = new THREE.Vector3(0, 0.72, 0);
  let secondaryBoughPerch = new THREE.Vector3(0, 0.72, 0);

  let rng = (idx + 11) * 9137 + 55103;
  const nextRand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  // Sculpted leaning willow trunk with gnarled root flare
  const leanX = idx === 0 ? 0.14 : -0.16;
  const leanZ = idx === 0 ? 0.06 : -0.05;
  const trunkH = idx === 0 ? 0.70 : 0.66;
  const trunkPts = [
    new THREE.Vector3(0, -0.04, 0),
    new THREE.Vector3(leanX * 0.25, trunkH * 0.34, leanZ * 0.28),
    new THREE.Vector3(leanX * 0.72, trunkH * 0.70, leanZ * 0.72),
    new THREE.Vector3(leanX, trunkH, leanZ),
  ];
  const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
  woodParts.push(createBotanicalBranchTube(trunkPts, 0.106, 0.052, 7, 6, 0.45));

  // Exposed flared willow surface roots gripping the moist bank
  for (let r = 0; r < 4; r++) {
    const rAng = r * 1.58 + idx * 0.65 + (nextRand() - 0.5) * 0.3;
    const rLen = 0.20 + nextRand() * 0.08;
    const rPts = [
      new THREE.Vector3(Math.cos(rAng) * 0.05, 0.11, Math.sin(rAng) * 0.05),
      new THREE.Vector3(Math.cos(rAng) * rLen * 0.58, 0.03, Math.sin(rAng) * rLen * 0.58),
      new THREE.Vector3(Math.cos(rAng) * rLen, -0.04, Math.sin(rAng) * rLen),
    ];
    woodParts.push(createBotanicalBranchTube(rPts, 0.042, 0.011, 4, 3, 0));
  }

  // 6 sweeping arching primary boughs rising into a dome and drooping gracefully at outer tips
  const boughCount = 6;
  const phi = 0.61803398875;
  let anchorSeq = 0;

  const pushShoot = (
    pivot: THREE.Vector3,
    length: number,
    outDirX: number,
    outDirZ: number,
    archAmt: number,
    sunlitBias: number,
  ) => {
    curtainAnchors.push({
      pivot: pivot.clone(),
      length,
      archOutX: outDirX * archAmt,
      archOutZ: outDirZ * archAmt,
      dropThreshold: Math.min(0.95, Math.max(0.05, ((anchorSeq++) * phi + idx * 0.23) % 1)),
      phase: nextRand() * Math.PI * 2,
      sunlitBias,
    });
  };

  for (let b = 0; b < boughCount; b++) {
    const yaw = (b / boughCount) * Math.PI * 2 + idx * 0.48 + (nextRand() - 0.5) * 0.24;
    const startT = 0.76 + (b % 3) * 0.10;
    const base = trunkCurve.getPoint(Math.min(0.98, startT));
    const reach = 0.64 + nextRand() * 0.19;
    const archPeak = 0.35 + (b % 2) * 0.10 + nextRand() * 0.07;
    const dirX = Math.cos(yaw);
    const dirZ = Math.sin(yaw);
    const perpX = -dirZ;
    const perpZ = dirX;

    const p1 = base.clone().add(new THREE.Vector3(dirX * reach * 0.34, archPeak * 0.88, dirZ * reach * 0.34));
    const p2 = base.clone().add(new THREE.Vector3(dirX * reach * 0.72, archPeak * 1.04, dirZ * reach * 0.72));
    const p3 = base.clone().add(new THREE.Vector3(dirX * reach, archPeak * 0.58, dirZ * reach));

    const boughPts = [base, p1, p2, p3];
    const boughCurve = new THREE.CatmullRomCurve3(boughPts);
    woodParts.push(createBotanicalBranchTube(boughPts, 0.038, 0.0085, 5, 5, 0));
    if (b === 0) {
      const pt = boughCurve.getPoint(0.36);
      const rAt = 0.038 + (0.0085 - 0.038) * 0.36;
      primaryBoughPerch = new THREE.Vector3(pt.x, pt.y + rAt * 0.88, pt.z);
    } else if (b === 1) {
      const pt = boughCurve.getPoint(0.42);
      const rAt = 0.038 + (0.0085 - 0.038) * 0.42;
      secondaryBoughPerch = new THREE.Vector3(pt.x, pt.y + rAt * 0.88, pt.z);
    }

    // Lush cascading leafy willow shoots along the entire arch of each primary bough
    const primaryTs = [0.18, 0.34, 0.50, 0.66, 0.82, 0.99];
    for (const st of primaryTs) {
      const pt = boughCurve.getPoint(st);
      const maxHang = Math.max(0.32, Math.min(pt.y - 0.11, 0.40 + st * 0.56));
      const pairCount = st >= 0.48 ? 2 : 1;
      for (let p = 0; p < pairCount; p++) {
        const latSign = pairCount === 1 ? (nextRand() > 0.5 ? 1 : -1) : p === 0 ? -1 : 1;
        const latOff = (0.025 + nextRand() * 0.045) * latSign;
        const shootPivot = pt.clone().add(new THREE.Vector3(perpX * latOff, 0.015 * (1 - p), perpZ * latOff));
        const jitterAng = yaw + latSign * (0.25 + nextRand() * 0.45);
        pushShoot(
          shootPivot,
          maxHang * (0.80 + nextRand() * 0.28),
          Math.cos(jitterAng),
          Math.sin(jitterAng),
          0.055 + (1 - st) * 0.075,
          st < 0.62 ? 0.92 : 0.65,
        );
      }
    }

    // 2 lateral arching secondary limbs per bough carrying dense drooping leafy whips
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? 1 : -1;
      const subStart = boughCurve.getPoint(0.40 + s * 0.24);
      const subYaw = yaw + side * (0.52 + nextRand() * 0.24);
      const subReach = 0.36 + nextRand() * 0.14;
      const sdx = Math.cos(subYaw);
      const sdz = Math.sin(subYaw);
      const sp1 = subStart.clone().add(new THREE.Vector3(sdx * subReach * 0.55, 0.10, sdz * subReach * 0.55));
      const sp2 = subStart.clone().add(new THREE.Vector3(sdx * subReach, -0.04, sdz * subReach));
      const subCurve = new THREE.CatmullRomCurve3([subStart, sp1, sp2]);
      woodParts.push(createBotanicalBranchTube([subStart, sp1, sp2], 0.018, 0.006, 4, 3, 0));

      for (const sst of [0.24, 0.48, 0.72, 0.98]) {
        const spt = subCurve.getPoint(sst);
        const hang = Math.max(0.30, Math.min(spt.y - 0.12, 0.38 + sst * 0.52));
        const jYaw = subYaw + (nextRand() - 0.5) * 0.75;
        pushShoot(
          spt,
          hang * (0.80 + nextRand() * 0.26),
          Math.cos(jYaw),
          Math.sin(jYaw),
          0.045 + (1 - sst) * 0.055,
          0.62 + (1 - sst) * 0.32,
        );
      }
    }
  }

  // Central lofty apex bough fanning out a lush sunlit crown dome of overarching leafy willow shoots
  const apexBase = trunkCurve.getPoint(0.98);
  const apexMid = apexBase.clone().add(new THREE.Vector3(leanX * 0.3, 0.27, leanZ * 0.3));
  const apexTip = apexBase.clone().add(new THREE.Vector3(leanX * 0.62, 0.40, leanZ * 0.62));
  woodParts.push(createBotanicalBranchTube([apexBase, apexMid, apexTip], 0.030, 0.008, 4, 3, 0));

  for (let a = 0; a < 14; a++) {
    const ring = a < 6 ? 0 : 1;
    const countInRing = ring === 0 ? 6 : 8;
    const ringIdx = ring === 0 ? a : a - 6;
    const aYaw = (ringIdx / countInRing) * Math.PI * 2 + idx * 0.55 + ring * 0.39 + (nextRand() - 0.5) * 0.26;
    const anchorPt = ring === 0 ? apexTip : apexMid.clone().lerp(apexTip, 0.45);
    const rad = ring === 0 ? 0.05 : 0.11;
    pushShoot(
      anchorPt.clone().add(new THREE.Vector3(Math.cos(aYaw) * rad, ring === 0 ? 0.03 : 0.0, Math.sin(aYaw) * rad)),
      (ring === 0 ? 0.42 : 0.48) + nextRand() * 0.22,
      Math.cos(aYaw),
      Math.sin(aYaw),
      (ring === 0 ? 0.15 : 0.21) + nextRand() * 0.07,
      1.0,
    );
  }

  return { woodParts, curtainAnchors, primaryBoughPerch, secondaryBoughPerch };
}

/**
 * Sculpted leaning weeping willow trunk & arching weeping boughs (2 organic variants).
 * Paired 1:1 with `createWillowCurtainGeometry(variant)`.
 */
export function createWillowSkeletonGeometry(variant = 0): THREE.BufferGeometry {
  const { woodParts } = buildWillowTreeData(variant);
  return mergeSimpleGeometries(woodParts);
}

/**
 * Exact local-space top-of-bough wooden perch coordinate on `createWillowSkeletonGeometry(variant)`.
 */
export function getWillowTreePerchLocal(variant = 0): THREE.Vector3 {
  const { woodParts, primaryBoughPerch } = buildWillowTreeData(variant);
  for (const p of woodParts) p.dispose();
  return primaryBoughPerch;
}

/**
 * Exact local-space wooden secondary-bough perch for sparrows on `createWillowSkeletonGeometry(variant)`.
 */
export function getWillowTreeSparrowPerchLocal(variant = 0): THREE.Vector3 {
  const { woodParts, secondaryBoughPerch } = buildWillowTreeData(variant);
  for (const p of woodParts) p.dispose();
  return secondaryBoughPerch;
}

/**
 * Builds a single realistic drooping weeping-willow branchlet: a hair-thin curved olive twig
 * densely lined along its entire length with 18–40 small, slender, curved lance-shaped willow leaves!
 */
function buildSingleWillowCurtainParts(
  anchor: WillowCurtainAnchor,
  seedSpin: number,
): OrganPartSpec[] {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const stemTopCol = new THREE.Color(0x768950);
  const stemTipCol = new THREE.Color(0x5c7040);
  const leafSunCol = new THREE.Color(0xf6ffd6);
  const leafMidCol = new THREE.Color(0xd2efb0);
  const leafShadeCol = new THREE.Color(0x9ec882);
  const leafBaseCol = new THREE.Color(0x89b36d);
  const tmpCol = new THREE.Color();

  // Smooth curve along the drooping whip-branch: arches gently outward near the bough then cascades downward
  const sampleTwigPos = (t: number, out: THREE.Vector3) => {
    const archEase = 1 - Math.pow(1 - t, 2.2);
    const gentleWave = Math.sin(t * Math.PI * 1.15 + seedSpin) * 0.017 * t;
    const waveX = Math.cos(seedSpin) * gentleWave;
    const waveZ = Math.sin(seedSpin) * gentleWave;
    const archLift = Math.sin(t * Math.PI) * Math.min(0.065, Math.hypot(anchor.archOutX, anchor.archOutZ) * 0.48);
    out.set(
      anchor.pivot.x + anchor.archOutX * archEase + waveX,
      anchor.pivot.y - t * anchor.length + archLift * (1 - t),
      anchor.pivot.z + anchor.archOutZ * archEase + waveZ,
    );
  };

  // 1. Hair-thin central drooping willow twig (2 crossed ultra-slim tapered strips)
  const twigSegs = 5;
  const pCur = new THREE.Vector3();
  for (let cross = 0; cross < 2; cross++) {
    const cYaw = seedSpin + cross * (Math.PI * 0.5);
    const rx = Math.cos(cYaw);
    const rz = Math.sin(cYaw);
    const baseVert = positions.length / 3;

    for (let s = 0; s <= twigSegs; s++) {
      const t = s / twigSegs;
      sampleTwigPos(t, pCur);
      const halfW = 0.0044 * (1 - t * 0.55);
      tmpCol.copy(stemTopCol).lerp(stemTipCol, t);
      for (let side = -1; side <= 1; side += 2) {
        positions.push(pCur.x + rx * side * halfW, pCur.y, pCur.z + rz * side * halfW);
        normals.push(-rz * 0.5, 0.72, rx * 0.5);
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }
    }
    for (let s = 0; s < twigSegs; s++) {
      const r0 = baseVert + s * 2;
      const r1 = baseVert + (s + 1) * 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
  }

  // 2. Dense individual small narrow lance-shaped willow leaves spiralling along the entire drooping twig
  const leafCount = Math.max(16, Math.min(40, Math.round(anchor.length / 0.0185)));
  const goldenAngle = 2.399963229728653;
  const nodePos = new THREE.Vector3();

  for (let k = 0; k < leafCount; k++) {
    const t = 0.03 + (k / Math.max(1, leafCount - 1)) * 0.95;
    sampleTwigPos(t, nodePos);

    // Deterministic subtle variation per leaf
    const hash = Math.sin(seedSpin * 13.7 + k * 7.31) * 0.5 + 0.5;
    const leafYaw = seedSpin + k * goldenAngle + (hash - 0.5) * 0.25;
    const cosY = Math.cos(leafYaw);
    const sinY = Math.sin(leafYaw);
    // Perpendicular width axis for the slender leaf blade
    const perpX = -sinY;
    const perpZ = cosY;

    // Classic narrow willow-leaf proportions (~4.2 : 1 length-to-width ratio), slightly finer near twig tip
    const tipScale = 1.0 - 0.22 * Math.pow(t, 1.5);
    const leafLen = (0.068 + hash * 0.026) * tipScale;
    const leafHalfW = (0.0108 + hash * 0.0036) * tipScale;
    // Angle outward & downward gracefully from the drooping twig
    const outReach = leafLen * (0.58 + hash * 0.16);
    const dropMid = leafLen * 0.34;
    const dropTip = leafLen * (0.86 + hash * 0.12);

    // 4-vertex curved slender willow lance blade (2 crisp triangles: petiole -> mid-left/mid-right -> pointed tip)
    const v0x = nodePos.x;
    const v0y = nodePos.y;
    const v0z = nodePos.z;

    const midReach = outReach * 0.62;
    const midCenterX = nodePos.x + cosY * midReach;
    const midCenterY = nodePos.y - dropMid;
    const midCenterZ = nodePos.z + sinY * midReach;

    const v1x = midCenterX - perpX * leafHalfW;
    const v1y = midCenterY + 0.003;
    const v1z = midCenterZ - perpZ * leafHalfW;

    const v2x = midCenterX + perpX * leafHalfW;
    const v2y = midCenterY + 0.003;
    const v2z = midCenterZ + perpZ * leafHalfW;

    const tipReach = outReach * 1.04;
    const v3x = nodePos.x + cosY * tipReach;
    const v3y = nodePos.y - dropTip;
    const v3z = nodePos.z + sinY * tipReach;

    // Soft sunlit-to-shaded leaf vertex tint so individual narrow leaves shimmer and separate crisply
    const lightScore = THREE.MathUtils.clamp(anchor.sunlitBias * 0.56 + (1 - t) * 0.44 + (hash - 0.5) * 0.22, 0, 1);
    const bladeCol = tmpCol
      .copy(leafShadeCol)
      .lerp(lightScore > 0.5 ? leafSunCol : leafMidCol, lightScore > 0.5 ? (lightScore - 0.5) * 2 : lightScore * 2);
    const br = bladeCol.r;
    const bg = bladeCol.g;
    const bb = bladeCol.b;

    // Outward-upward normal for clean storybook toon lighting
    const nx = cosY * 0.55;
    const ny = 0.72;
    const nz = sinY * 0.55;

    const baseIdx = positions.length / 3;
    positions.push(
      v0x, v0y, v0z,
      v1x, v1y, v1z,
      v2x, v2y, v2z,
      v3x, v3y, v3z,
    );
    normals.push(
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
      nx, ny * 0.72, nz,
    );
    colors.push(
      leafBaseCol.r, leafBaseCol.g, leafBaseCol.b,
      br, bg, bb,
      br, bg, bb,
      Math.min(1, br * 1.04), Math.min(1, bg * 1.04), Math.min(1, bb * 1.02),
    );

    indices.push(
      baseIdx, baseIdx + 1, baseIdx + 2,
      baseIdx + 1, baseIdx + 3, baseIdx + 2,
    );
  }

  const shootGeo = new THREE.BufferGeometry();
  shootGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shootGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  shootGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shootGeo.setIndex(indices);

  return [
    {
      geo: shootGeo,
      pivot: anchor.pivot,
      dropThreshold: anchor.dropThreshold,
      phase: anchor.phase,
      color: leafMidCol,
    },
  ];
}

/**
 * Cascading pendulous weeping willow foliage shoots (slender drooping twigs covered in dense
 * small lance-shaped willow leaves) paired 1:1 with `createWillowSkeletonGeometry(variant)`.
 * Designed for `createAppleOrganMaterial(..., { side: THREE.DoubleSide, pendulous: true })`.
 */
export function createWillowCurtainGeometry(variant = 0): THREE.BufferGeometry {
  const { woodParts, curtainAnchors } = buildWillowTreeData(variant);
  for (const p of woodParts) p.dispose();

  const organParts: OrganPartSpec[] = [];
  for (let i = 0; i < curtainAnchors.length; i++) {
    organParts.push(...buildSingleWillowCurtainParts(curtainAnchors[i], i * 1.17 + variant * 0.9));
  }
  return mergeAppleOrganParts(organParts);
}

// ═══════════════════════════════════════════════════════════════════════════════
// NEW TREE SPECIES 2: MOUNTAIN SAKURA / CHERRY BLOSSOM TREE (山樱树)
// ═══════════════════════════════════════════════════════════════════════════════

export const SAKURA_TREE_VARIANT_COUNT = 2;

const SAKURA_TREE_CONFIGS = [
  // 0: Wide architectural umbrella-spreading mountain cherry tree
  {
    trunkHeight: 0.48,
    trunkRadiusBase: 0.092,
    trunkRadiusTop: 0.052,
    trunkCurveX: 0.055,
    trunkCurveZ: 0.028,
    boughs: [
      { yaw: 0.14, startT: 0.78, length: 0.74, elevation: 0.48, droopEnd: 0.08, sway: 0.13, radiusRatio: 0.82, subCount: 2 },
      { yaw: 1.42, startT: 0.84, length: 0.68, elevation: 0.58, droopEnd: 0.07, sway: -0.10, radiusRatio: 0.76, subCount: 2 },
      { yaw: 2.68, startT: 0.76, length: 0.72, elevation: 0.46, droopEnd: 0.09, sway: 0.12, radiusRatio: 0.80, subCount: 2 },
      { yaw: 3.96, startT: 0.84, length: 0.66, elevation: 0.56, droopEnd: 0.08, sway: -0.11, radiusRatio: 0.74, subCount: 2 },
      { yaw: 5.18, startT: 0.94, length: 0.56, elevation: 0.94, droopEnd: 0.06, sway: 0.07, radiusRatio: 0.68, subCount: 2 },
    ],
  },
  // 1: Gracefully leaning storybook hillside sakura with layered tiered blossom clouds
  {
    trunkHeight: 0.44,
    trunkRadiusBase: 0.094,
    trunkRadiusTop: 0.050,
    trunkCurveX: -0.070,
    trunkCurveZ: 0.036,
    boughs: [
      { yaw: -0.18, startT: 0.74, length: 0.76, elevation: 0.44, droopEnd: 0.09, sway: 0.14, radiusRatio: 0.84, subCount: 2 },
      { yaw: 1.12, startT: 0.84, length: 0.64, elevation: 0.68, droopEnd: 0.07, sway: -0.09, radiusRatio: 0.74, subCount: 2 },
      { yaw: 2.48, startT: 0.78, length: 0.70, elevation: 0.52, droopEnd: 0.08, sway: 0.11, radiusRatio: 0.78, subCount: 2 },
      { yaw: 3.88, startT: 0.86, length: 0.62, elevation: 0.60, droopEnd: 0.07, sway: -0.10, radiusRatio: 0.72, subCount: 2 },
      { yaw: 5.06, startT: 0.96, length: 0.54, elevation: 1.00, droopEnd: 0.06, sway: 0.06, radiusRatio: 0.66, subCount: 2 },
    ],
  },
] as const;

/**
 * Wide-spreading mountain cherry tree trunk & sweeping layered boughs (2 organic variants).
 */
export function createSakuraSkeletonGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % SAKURA_TREE_VARIANT_COUNT) + SAKURA_TREE_VARIANT_COUNT) % SAKURA_TREE_VARIANT_COUNT;
  const cfg = SAKURA_TREE_CONFIGS[idx];
  const { parts } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 73 + idx * 9,
  });
  return mergeSimpleGeometries(parts);
}

/**
 * Exact local-space top-of-bough wooden perch coordinate on `createSakuraSkeletonGeometry(variant)`.
 */
export function getSakuraTreePerchLocal(variant = 0): THREE.Vector3 {
  const idx = ((variant % SAKURA_TREE_VARIANT_COUNT) + SAKURA_TREE_VARIANT_COUNT) % SAKURA_TREE_VARIANT_COUNT;
  const cfg = SAKURA_TREE_CONFIGS[idx];
  const { parts, primaryBoughPerch } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 73 + idx * 9,
  });
  for (const p of parts) p.dispose();
  return primaryBoughPerch;
}

/**
 * Exact local-space wooden secondary-bough perch for sparrows on `createSakuraSkeletonGeometry(variant)`.
 */
export function getSakuraTreeSparrowPerchLocal(variant = 0): THREE.Vector3 {
  const idx = ((variant % SAKURA_TREE_VARIANT_COUNT) + SAKURA_TREE_VARIANT_COUNT) % SAKURA_TREE_VARIANT_COUNT;
  const cfg = SAKURA_TREE_CONFIGS[idx];
  const { parts, secondaryBoughPerch } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 73 + idx * 9,
  });
  for (const p of parts) p.dispose();
  return secondaryBoughPerch;
}

/**
 * Paired 1:1 twig-anchored leaf crown for Mountain Sakura (emerald summer -> fiery coral-crimson autumn).
 */
export function createSakuraLeafCrownGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % SAKURA_TREE_VARIANT_COUNT) + SAKURA_TREE_VARIANT_COUNT) % SAKURA_TREE_VARIANT_COUNT;
  const cfg = SAKURA_TREE_CONFIGS[idx];
  const { parts, leafAnchors } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 73 + idx * 9,
  });
  for (const p of parts) p.dispose();
  return buildLeafClusterCrownGeometry(leafAnchors, 59 + idx * 11);
}

/**
 * Builds a single lush rosy-pink sakura cherry blossom flower (5 cupped blush-pink petals with
 * deeper rose center & creamy pale tips + warm golden-pink stamen core).
 */
function buildSingleSakuraBlossomParts(
  pivot: THREE.Vector3,
  outDir: THREE.Vector3,
  blossomRadius: number,
  spinAngle: number,
  dropThreshold: number,
  phase: number,
): OrganPartSpec[] {
  const parts: OrganPartSpec[] = [];
  const up = outDir.clone().normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  const spinQ = new THREE.Quaternion().setFromAxisAngle(up, spinAngle);
  quat.premultiply(spinQ);

  const petalOuter = new THREE.Color(0xfff0f5);
  const petalRose = new THREE.Color(0xf698b6);
  const stamenCol = new THREE.Color(0xf5bf52);

  for (let p = 0; p < 5; p++) {
    const ang = (p / 5) * Math.PI * 2;
    const petalGeo = new THREE.SphereGeometry(blossomRadius * 0.52, 6, 4);
    petalGeo.scale(0.88, 0.24, 1.14);
    petalGeo.rotateX(-0.24);
    petalGeo.translate(0, blossomRadius * 0.08, blossomRadius * 0.46);
    petalGeo.rotateY(ang);

    const pos = petalGeo.attributes.position;
    const vCols = new Float32Array(pos.count * 3);
    const tmpCol = new THREE.Color();
    for (let v = 0; v < pos.count; v++) {
      const rDist = Math.hypot(pos.getX(v), pos.getZ(v)) / Math.max(0.001, blossomRadius * 0.96);
      const t = Math.min(1, Math.max(0, rDist));
      tmpCol.copy(petalRose).lerp(petalOuter, Math.pow(t, 0.78));
      vCols[v * 3 + 0] = tmpCol.r;
      vCols[v * 3 + 1] = tmpCol.g;
      vCols[v * 3 + 2] = tmpCol.b;
    }
    petalGeo.setAttribute('color', new THREE.BufferAttribute(vCols, 3));
    petalGeo.applyQuaternion(quat);
    petalGeo.translate(pivot.x, pivot.y, pivot.z);
    parts.push({ geo: petalGeo, pivot, dropThreshold, phase, color: petalOuter });
  }

  const coreGeo = new THREE.SphereGeometry(blossomRadius * 0.25, 5, 4);
  coreGeo.scale(1.0, 0.65, 1.0);
  coreGeo.translate(0, blossomRadius * 0.11, 0);
  coreGeo.applyQuaternion(quat);
  coreGeo.translate(pivot.x, pivot.y, pivot.z);
  parts.push({ geo: coreGeo, pivot, dropThreshold, phase, color: stamenCol });

  return parts;
}

/**
 * Abundant twig-anchored 3D spring sakura cherry-blossom cloud paired 1:1 with
 * `createSakuraSkeletonGeometry(variant)`. Peaks in early-to-mid spring (`春分–清明`).
 */
export function createSakuraBlossomGeometry(variant = 0): THREE.BufferGeometry {
  const idx = ((variant % SAKURA_TREE_VARIANT_COUNT) + SAKURA_TREE_VARIANT_COUNT) % SAKURA_TREE_VARIANT_COUNT;
  const cfg = SAKURA_TREE_CONFIGS[idx];
  const { parts, leafAnchors } = buildGracefulBotanicalTreeParts({
    ...cfg,
    detailLevel: 'woodland',
    seedOffset: 73 + idx * 9,
  });
  for (const p of parts) p.dispose();

  const center = new THREE.Vector3();
  for (const a of leafAnchors) center.add(a.pos);
  if (leafAnchors.length > 0) center.divideScalar(leafAnchors.length);

  let rng = (idx + 13) * 8831 + 91457;
  const nextRand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  const organParts: OrganPartSpec[] = [];
  const phi = 0.61803398875;

  for (let i = 0; i < leafAnchors.length; i++) {
    const a = leafAnchors[i];
    const out = a.pos.clone().sub(center);
    if (out.lengthSq() < 1e-5) out.set(0, 1, 0);
    else out.normalize();

    // Generous rosy sakura cloud: 2–3 lush blossom rosettes + soft pink puff per twig tip
    const clusterCount = a.outerWeight > 0.42 ? 3 : 2;
    for (let k = 0; k < clusterCount; k++) {
      const jitter = new THREE.Vector3(
        (nextRand() - 0.5) * 0.18,
        (nextRand() - 0.25) * 0.14,
        (nextRand() - 0.5) * 0.18,
      );
      const pushOut = 0.08 + nextRand() * 0.14;
      const pivot = a.pos.clone().addScaledVector(out, pushOut).add(jitter);
      const faceDir = out
        .clone()
        .add(new THREE.Vector3((nextRand() - 0.5) * 0.55, 0.32 + nextRand() * 0.42, (nextRand() - 0.5) * 0.55))
        .normalize();

      const radius = 0.125 + nextRand() * 0.042;
      const dropThreshold = Math.min(0.95, Math.max(0.05, ((i * 3 + k) * phi + idx * 0.29) % 1));
      const phase = nextRand() * Math.PI * 2;

      organParts.push(
        ...buildSingleSakuraBlossomParts(pivot, faceDir, radius, nextRand() * Math.PI * 2, dropThreshold, phase),
      );
    }
  }

  return mergeAppleOrganParts(organParts);
}

// ═══════════════════════════════════════════════════════════════════════════════
// SEASONAL MEADOW WILDFLOWERS (春油菜报春 / 夏雏菊风铃 / 秋波斯菊 / 冬雪滴花蜡梅)
// ═══════════════════════════════════════════════════════════════════════════════

function mergeVertexColoredParts(
  parts: Array<{ geo: THREE.BufferGeometry; color: THREE.Color }>,
): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed: THREE.BufferGeometry[] = [];
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    nonIndexed.push(g);
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const g = nonIndexed[i];
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const colAttr = g.attributes.color;
    const count = pos.count;

    for (let v = 0; v < count; v++) {
      const dst = (offset + v) * 3;
      positions[dst + 0] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);

      normals[dst + 0] = norm.getX(v);
      normals[dst + 1] = norm.getY(v);
      normals[dst + 2] = norm.getZ(v);

      if (colAttr) {
        colors[dst + 0] = colAttr.getX(v);
        colors[dst + 1] = colAttr.getY(v);
        colors[dst + 2] = colAttr.getZ(v);
      } else {
        colors[dst + 0] = p.color.r;
        colors[dst + 1] = p.color.g;
        colors[dst + 2] = p.color.b;
      }
    }

    offset += count;
    if (g !== p.geo) g.dispose();
    p.geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Builds a sculpted 3D vertex-colored seasonal wildflower tuft (slender curving stems, basal leaves,
 * and species-distinct multi-petal blooms) for instanced valley meadow flower drifts.
 */
export function createSeasonalFlowerClusterGeometry(
  species: SeasonalFlowerSpecies,
): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; color: THREE.Color }> = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  const addStemAndLeaves = (
    topPos: THREE.Vector3,
    stemColor: THREE.Color,
    leafColor: THREE.Color,
    baseRadius = 0.011,
  ) => {
    const mid = new THREE.Vector3(topPos.x * 0.45, topPos.y * 0.54, topPos.z * 0.45);
    const stemGeo = createBotanicalBranchTube(
      [new THREE.Vector3(topPos.x * 0.14, -0.02, topPos.z * 0.14), mid, topPos],
      baseRadius,
      baseRadius * 0.65,
      4,
      3,
      0,
    );
    parts.push({ geo: stemGeo, color: stemColor });

    // Small basal leaf blade arching out from lower stem
    const leafYaw = Math.atan2(topPos.z, topPos.x) + 0.55;
    const leafGeo = new THREE.SphereGeometry(0.055, 5, 4);
    leafGeo.scale(0.42, 0.18, 1.55);
    leafGeo.rotateX(-0.42);
    leafGeo.rotateY(leafYaw);
    leafGeo.translate(
      topPos.x * 0.28 + Math.cos(leafYaw) * 0.04,
      Math.max(0.05, topPos.y * 0.24),
      topPos.z * 0.28 + Math.sin(leafYaw) * 0.04,
    );
    parts.push({ geo: leafGeo, color: leafColor });
  };

  const addRadialFlowerHead = (
    center: THREE.Vector3,
    faceDir: THREE.Vector3,
    petalCount: number,
    radius: number,
    petalColor: THREE.Color,
    centerColor: THREE.Color,
    cupTilt = -0.22,
  ) => {
    const quat = new THREE.Quaternion().setFromUnitVectors(upVec, faceDir.clone().normalize());
    for (let p = 0; p < petalCount; p++) {
      const ang = (p / petalCount) * Math.PI * 2;
      const pGeo = new THREE.SphereGeometry(radius * 0.44, 5, 4);
      pGeo.scale(0.76, 0.22, 1.28);
      pGeo.rotateX(cupTilt);
      pGeo.translate(0, radius * 0.06, radius * 0.48);
      pGeo.rotateY(ang);
      pGeo.applyQuaternion(quat);
      pGeo.translate(center.x, center.y, center.z);
      parts.push({ geo: pGeo, color: petalColor });
    }
    const coreGeo = new THREE.SphereGeometry(radius * 0.28, 5, 4);
    coreGeo.scale(1.0, 0.58, 1.0);
    coreGeo.translate(0, radius * 0.08, 0);
    coreGeo.applyQuaternion(quat);
    coreGeo.translate(center.x, center.y, center.z);
    parts.push({ geo: coreGeo, color: centerColor });
  };

  if (species === 'springRapeseed') {
    // Golden rapeseed & tender blush-pink primrose spring meadow sprays on bright tender spring stems
    const stemCol = new THREE.Color(0x63a642);
    const leafCol = new THREE.Color(0x74b84c);
    const goldPetal = new THREE.Color(0xfce144);
    const warmGold = new THREE.Color(0xf8c632);
    const blushPrimrose = new THREE.Color(0xf8a8c2);
    const coreCol = new THREE.Color(0xdc881e);
    const stems = [
      { x: 0.0, y: 0.54, z: 0.0, r: 0.090 },
      { x: 0.14, y: 0.45, z: 0.09, r: 0.082 },
      { x: -0.13, y: 0.48, z: 0.08, r: 0.084 },
      { x: -0.07, y: 0.41, z: -0.14, r: 0.074 },
      { x: 0.12, y: 0.38, z: -0.11, r: 0.072 },
    ];
    for (let i = 0; i < stems.length; i++) {
      const s = stems[i];
      const top = new THREE.Vector3(s.x, s.y, s.z);
      addStemAndLeaves(top, stemCol, leafCol, 0.012);
      const face = new THREE.Vector3(s.x * 0.65, 1.0, s.z * 0.65);
      // Primary crown bloom + side floret bud (with one delicate blush-pink spring primrose accent)
      const mainPetal = i === 3 ? blushPrimrose : i % 2 === 0 ? goldPetal : warmGold;
      addRadialFlowerHead(top, face, 4, s.r, mainPetal, coreCol, -0.26);
      const subPos = top.clone().add(new THREE.Vector3((i % 2 === 0 ? 1 : -1) * 0.045, -0.085, 0.03));
      addRadialFlowerHead(subPos, face, 4, s.r * 0.78, goldPetal, coreCol, -0.28);
    }
  } else if (species === 'summerDaisyBell') {
    // Crisp white meadow daisies paired with vivid sky-violet bellflowers on deep summer emerald stems
    const stemCol = new THREE.Color(0x3a733b);
    const leafCol = new THREE.Color(0x488846);
    const daisyWhite = new THREE.Color(0xfffef8);
    const daisyCenter = new THREE.Color(0xf5be2e);
    const bellViolet = new THREE.Color(0x7e88f4);
    const bellInner = new THREE.Color(0xe6ecff);

    const daisies = [
      { x: -0.08, y: 0.47, z: 0.06, r: 0.108 },
      { x: 0.13, y: 0.43, z: -0.06, r: 0.098 },
      { x: 0.02, y: 0.37, z: 0.15, r: 0.092 },
    ];
    for (const d of daisies) {
      const top = new THREE.Vector3(d.x, d.y, d.z);
      addStemAndLeaves(top, stemCol, leafCol, 0.011);
      addRadialFlowerHead(
        top,
        new THREE.Vector3(d.x * 0.55, 1.0, d.z * 0.55),
        6,
        d.r,
        daisyWhite,
        daisyCenter,
        -0.12,
      );
    }

    // 2 nodding sky-violet bellflowers
    const bells = [
      { x: -0.15, y: 0.50, z: -0.10 },
      { x: 0.11, y: 0.52, z: 0.11 },
    ];
    for (const b of bells) {
      const top = new THREE.Vector3(b.x, b.y, b.z);
      addStemAndLeaves(top, stemCol, leafCol, 0.010);
      const bellGeo = new THREE.ConeGeometry(0.068, 0.112, 6, 1, false);
      bellGeo.rotateZ(b.x > 0 ? -0.45 : 0.45);
      bellGeo.translate(top.x + (b.x > 0 ? 0.025 : -0.025), top.y - 0.03, top.z);
      parts.push({ geo: bellGeo, color: bellViolet });
      const clapper = new THREE.SphereGeometry(0.025, 5, 4);
      clapper.translate(top.x + (b.x > 0 ? 0.03 : -0.03), top.y - 0.075, top.z);
      parts.push({ geo: clapper, color: bellInner });
    }
  } else if (species === 'autumnCosmos') {
    // Tall graceful autumn cosmos (rose-magenta & fiery marigold-orange) on warm autumn-ochre stems
    const stemCol = new THREE.Color(0x887d3e);
    const leafCol = new THREE.Color(0x9a8c44);
    const rosePetal = new THREE.Color(0xeb6e98);
    const marigoldPetal = new THREE.Color(0xf68c2e);
    const creamRose = new THREE.Color(0xf8aec6);
    const coreCol = new THREE.Color(0xf4c430);

    const cosmos = [
      { x: -0.06, y: 0.59, z: 0.04, r: 0.122, col: rosePetal },
      { x: 0.14, y: 0.53, z: 0.09, r: 0.112, col: marigoldPetal },
      { x: -0.14, y: 0.47, z: -0.11, r: 0.104, col: creamRose },
      { x: 0.09, y: 0.45, z: -0.14, r: 0.102, col: rosePetal },
    ];
    for (const c of cosmos) {
      const top = new THREE.Vector3(c.x, c.y, c.z);
      addStemAndLeaves(top, stemCol, leafCol, 0.010);
      addRadialFlowerHead(
        top,
        new THREE.Vector3(c.x * 0.72, 1.0, c.z * 0.72),
        6,
        c.r,
        c.col,
        coreCol,
        -0.14,
      );
    }
  } else {
    // winterSnowdrop: Delicate nodding snow-white snowdrop bells + warm honey-gold wintersweet buds on frosted sage-umber stems
    const stemCol = new THREE.Color(0x6c725a);
    const leafCol = new THREE.Color(0x7a8066);
    const snowPetal = new THREE.Color(0xfbfdff);
    const jadeTip = new THREE.Color(0xbce2c4);
    const wintersweetGold = new THREE.Color(0xf5c84e);

    const drops = [
      { x: -0.09, y: 0.36, z: 0.07 },
      { x: 0.10, y: 0.33, z: 0.05 },
      { x: -0.02, y: 0.38, z: -0.11 },
      { x: 0.08, y: 0.30, z: -0.09 },
    ];
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const top = new THREE.Vector3(d.x, d.y, d.z);
      addStemAndLeaves(top, stemCol, leafCol, 0.010);
      if (i < 3) {
        // Nodding pearl-white snowdrop lantern bell
        const bellGeo = new THREE.ConeGeometry(0.058, 0.095, 6);
        bellGeo.rotateZ(d.x >= 0 ? -0.52 : 0.52);
        bellGeo.translate(top.x + (d.x >= 0 ? 0.028 : -0.028), top.y - 0.032, top.z);
        parts.push({ geo: bellGeo, color: snowPetal });
        const innerTip = new THREE.SphereGeometry(0.024, 5, 4);
        innerTip.translate(top.x + (d.x >= 0 ? 0.038 : -0.038), top.y - 0.072, top.z);
        parts.push({ geo: innerTip, color: jadeTip });
      } else {
        // Warm golden wintersweet blossom accent peeking above frost
        addRadialFlowerHead(top, new THREE.Vector3(0.3, 1.0, 0.2), 5, 0.072, wintersweetGold, new THREE.Color(0xc86442), -0.35);
      }
    }
  }

  return mergeVertexColoredParts(parts);
}

export const CLOUD_VARIANT_COUNT = 3;

/**
 * Builds a fluffy, Ghibli/storybook-style cumulus cloud geometry by merging
 * soft flattened spheres with smooth normals and an `aCloudHeight` attribute [0..1]
 * used for warm lit tops and cool shaded cloud bellies.
 */
export function createStorybookCloudGeometry(variant = 0): THREE.BufferGeometry {
  const v = ((variant % CLOUD_VARIANT_COUNT) + CLOUD_VARIANT_COUNT) % CLOUD_VARIANT_COUNT;

  const lobeSpecs: Array<Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }>> = [
    // Variant 0: Classic balanced cumulus crown
    [
      { x: 0.0, y: 0.25, z: 0.0, rx: 1.55, ry: 0.82, rz: 1.18 },
      { x: -1.15, y: 0.02, z: 0.14, rx: 1.12, ry: 0.58, rz: 0.96 },
      { x: 1.12, y: 0.04, z: -0.1, rx: 1.08, ry: 0.60, rz: 0.94 },
      { x: -0.46, y: 0.56, z: -0.12, rx: 0.92, ry: 0.68, rz: 0.82 },
      { x: 0.52, y: 0.44, z: 0.22, rx: 0.84, ry: 0.58, rz: 0.78 },
      { x: 0.0, y: -0.14, z: 0.0, rx: 1.88, ry: 0.34, rz: 1.24 },
    ],
    // Variant 1: Wide drifting storybook bank
    [
      { x: -0.25, y: 0.22, z: 0.04, rx: 1.72, ry: 0.72, rz: 1.08 },
      { x: -1.55, y: -0.02, z: -0.08, rx: 1.02, ry: 0.48, rz: 0.84 },
      { x: 1.18, y: 0.12, z: 0.16, rx: 1.32, ry: 0.62, rz: 0.96 },
      { x: 2.02, y: -0.08, z: -0.06, rx: 0.86, ry: 0.42, rz: 0.72 },
      { x: -0.78, y: 0.48, z: 0.12, rx: 0.88, ry: 0.56, rz: 0.78 },
      { x: 0.58, y: 0.42, z: -0.14, rx: 0.96, ry: 0.58, rz: 0.80 },
      { x: 0.12, y: -0.16, z: 0.0, rx: 2.25, ry: 0.30, rz: 1.16 },
    ],
    // Variant 2: Tall sunlit summer puff
    [
      { x: 0.0, y: 0.18, z: 0.0, rx: 1.32, ry: 0.72, rz: 1.20 },
      { x: 0.06, y: 0.72, z: -0.08, rx: 0.96, ry: 0.82, rz: 0.92 },
      { x: -0.92, y: 0.04, z: 0.24, rx: 0.95, ry: 0.55, rz: 0.88 },
      { x: 0.88, y: 0.06, z: -0.18, rx: 0.92, ry: 0.56, rz: 0.86 },
      { x: 0.48, y: 0.50, z: 0.26, rx: 0.70, ry: 0.54, rz: 0.68 },
      { x: 0.0, y: -0.15, z: 0.02, rx: 1.56, ry: 0.32, rz: 1.18 },
    ],
  ];

  const lobes = lobeSpecs[v];
  const parts: THREE.BufferGeometry[] = [];
  for (const lobe of lobes) {
    const sph = new THREE.SphereGeometry(1, 10, 7);
    sph.scale(lobe.rx, lobe.ry, lobe.rz);
    sph.translate(lobe.x, lobe.y, lobe.z);
    // Gently flatten the underside of each cloud puff for authentic cumulus bases
    const pos = sph.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py < -0.22) {
        pos.setY(i, -0.22 + (py + 0.22) * 0.28);
      }
    }
    sph.computeVertexNormals();
    parts.push(sph);
  }

  const merged = mergeSimpleGeometries(parts);
  for (const part of parts) {
    part.dispose();
  }
  merged.computeBoundingBox();
  const bb = merged.boundingBox!;
  const heightSpan = Math.max(0.01, bb.max.y - bb.min.y);
  const posAttr = merged.attributes.position;
  const heightAttr = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    heightAttr[i] = Math.max(0, Math.min(1, (posAttr.getY(i) - bb.min.y) / heightSpan));
  }
  merged.setAttribute('aCloudHeight', new THREE.BufferAttribute(heightAttr, 1));
  merged.computeVertexNormals();
  return merged;
}

export const DISTANT_GROVE_VARIANT_COUNT = 2;

/**
 * Builds a lightweight 3D multi-lobed distant woodland canopy grove geometry
 * (Variant 0: billowy broadleaf canopy cluster; Variant 1: tapered conifer/cypress ridge tuft)
 * normalized to height [0..1] with upward-biased normals and an `aCanopyHeight` attribute
 * so distant treeline belts look organic from both 15-degree low oblique vistas and 85-degree top-down views.
 */
export function createDistantForestGroveGeometry(variant = 0): THREE.BufferGeometry {
  const v = ((variant % DISTANT_GROVE_VARIANT_COUNT) + DISTANT_GROVE_VARIANT_COUNT) % DISTANT_GROVE_VARIANT_COUNT;
  const parts: THREE.BufferGeometry[] = [];

  if (v === 1) {
    // Variant 1: Conifer / cypress spire cluster tucked in soft woodland cushions
    const cones: Array<{ x: number; z: number; r: number; h: number }> = [
      { x: 0.0, z: 0.0, r: 0.34, h: 1.0 },
      { x: -0.32, z: 0.14, r: 0.27, h: 0.78 },
      { x: 0.28, z: -0.16, r: 0.29, h: 0.84 },
    ];
    for (const c of cones) {
      const cone = new THREE.ConeGeometry(c.r, c.h, 6, 1, true);
      cone.translate(c.x, c.h * 0.5, c.z);
      parts.push(cone);
    }
    const cushions: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }> = [
      { x: -0.18, y: 0.26, z: -0.22, rx: 0.42, ry: 0.30, rz: 0.38 },
      { x: 0.24, y: 0.24, z: 0.20, rx: 0.38, ry: 0.28, rz: 0.36 },
    ];
    for (const s of cushions) {
      const sph = new THREE.SphereGeometry(1, 7, 5);
      sph.scale(s.rx, s.ry, s.rz);
      sph.translate(s.x, s.y, s.z);
      parts.push(sph);
    }
  } else {
    // Variant 0: Billowy mixed broadleaf woodland canopy mass
    const puffs: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }> = [
      { x: 0.0, y: 0.52, z: 0.0, rx: 0.54, ry: 0.48, rz: 0.50 },
      { x: -0.38, y: 0.38, z: 0.14, rx: 0.42, ry: 0.38, rz: 0.40 },
      { x: 0.36, y: 0.40, z: -0.12, rx: 0.44, ry: 0.40, rz: 0.42 },
      { x: 0.08, y: 0.34, z: 0.34, rx: 0.38, ry: 0.34, rz: 0.36 },
      { x: -0.14, y: 0.32, z: -0.32, rx: 0.40, ry: 0.35, rz: 0.38 },
    ];
    for (const p of puffs) {
      const sph = new THREE.SphereGeometry(1, 7, 5);
      sph.scale(p.rx, p.ry, p.rz);
      sph.translate(p.x, p.y, p.z);
      parts.push(sph);
    }
  }

  const merged = mergeSimpleGeometries(parts);
  for (const part of parts) {
    part.dispose();
  }
  merged.computeBoundingBox();
  const bb = merged.boundingBox!;
  const minY = bb.min.y;
  const heightSpan = Math.max(0.01, bb.max.y - minY);
  const posAttr = merged.attributes.position;
  const heightAttr = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    const normY = (posAttr.getY(i) - minY) / heightSpan;
    posAttr.setY(i, normY);
    heightAttr[i] = Math.max(0, Math.min(1, normY));
  }
  merged.setAttribute('aCanopyHeight', new THREE.BufferAttribute(heightAttr, 1));
  merged.computeVertexNormals();

  // Gently lift normals upward so distant forest crowns read like soft painterly canopies without dark undersides
  const normAttr = merged.attributes.normal;
  for (let i = 0; i < normAttr.count; i++) {
    const nx = normAttr.getX(i);
    const ny = Math.max(0.08, normAttr.getY(i) * 0.72 + 0.48);
    const nz = normAttr.getZ(i);
    const len = Math.hypot(nx, ny, nz) || 1;
    normAttr.setXYZ(i, nx / len, ny / len, nz / len);
  }
  normAttr.needsUpdate = true;
  return merged;
}

