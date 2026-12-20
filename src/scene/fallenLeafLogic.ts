import {
  computeWindForce,
  GRAVITY_VALUES,
  windDirectionVector,
  type GravityMode,
  type WeatherType,
  type WindGust,
} from './physicsLogic';
import {
  groundHeightAt,
  groundNormalAt,
  pondDistanceInfo,
} from './terrainMath';

export type DeciduousTreeCategory =
  | 'loneTree'
  | 'deciduousWoodland'
  | 'smallDeciduous'
  | 'appleTree'
  | 'willowTree'
  | 'sakuraTree';

export interface DeciduousCanopyEmitter {
  x: number;
  /** Center height of leafy canopy in world space. */
  canopyY: number;
  z: number;
  /** Horizontal radius of the leafy crown. */
  canopyRadius: number;
  /** Vertical half-height of the leafy crown. */
  canopyHalfHeight: number;
  /** Live seasonal foliage fullness [0..1]; 0 when bare in winter or dead. */
  foliageDensity: number;
  /** Current seasonal pigment hex of this specific tree's canopy. */
  foliageColorHex: number;
  category: DeciduousTreeCategory;
  /** Relative selection weight (balances foreground/midground visibility & crown volume). */
  weight: number;
}

export type FallenLeafPhase = 'airborne' | 'grounded' | 'floating';

export interface FallenLeafState {
  active: boolean;
  phaseState: FallenLeafPhase;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  /** Base leaf scale when freshly detached (~0.75..1.35). */
  baseScale: number;
  /** Live rendered scale after drying/curling/decomposition shrinkage. */
  renderScaleX: number;
  renderScaleY: number;
  renderScaleZ: number;
  /** Original parent tree canopy color hex at detachment. */
  baseColorHex: number;
  /** Live rendered color hex after progressive withering/browning. */
  renderColorHex: number;
  /** Seconds elapsed since detachment. */
  age: number;
  /** Seconds accumulated resting on ground or water (drives natural withering). */
  groundedAge: number;
  /** Total resting lifespan in seconds before fully decomposing into soil. */
  decayDuration: number;
  /** Normalized withering/decay progress [0..1]. */
  decayProgress: number;
  /** Unique aerodynamic flutter phase offset (rad). */
  flutterPhase: number;
  /** Unique aerodynamic flutter frequency (rad/s). */
  flutterFreq: number;
  /** Subtle per-leaf aerodynamic mass/drag variation (0.8..1.25). */
  massFactor: number;
}

export interface FallenLeafWorldContext {
  elapsed: number;
  windStrength: number;
  windDirectionDeg: number;
  gusts: ReadonlyArray<WindGust>;
  gravityMode: GravityMode;
  weather: WeatherType;
  rainIntensity: number;
  snowDepth: number;
  pondSurfaceY: number;
  pondIceCoverage: number;
  /** Ecological time speed (days/sec); accelerates ground decomposition proportionally at fast-forward speeds. */
  timeSpeed: number;
  /** Seasonal warmth [0..1] (warm damp soil decomposes fallen leaves slightly faster than freezing winter). */
  warmth: number;
}

export interface LeafDecayVisual {
  colorHex: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  sinkY: number;
  curlRoll: number;
  disappeared: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/**
 * Smoothly blends two 24-bit RGB hex colors.
 */
export function blendLeafHex(hexA: number, hexB: number, t: number): number {
  const f = clamp(t, 0, 1);
  const rA = (hexA >> 16) & 0xff;
  const gA = (hexA >> 8) & 0xff;
  const bA = hexA & 0xff;
  const rB = (hexB >> 16) & 0xff;
  const gB = (hexB >> 8) & 0xff;
  const bB = hexB & 0xff;
  const r = lerpChannel(rA, rB, f);
  const g = lerpChannel(gA, gB, f);
  const b = lerpChannel(bA, bB, f);
  return (r << 16) | (g << 8) | b;
}

/**
 * Computes realistic progressive botanical withering, curling, browning & decomposition
 * for a fallen leaf across its normalized decay progress [0..1]:
 * - 0.00..0.22: Freshly fallen (retains parent tree's lush green / golden / crimson pigment)
 * - 0.22..0.58: Sun-drying & yellowing/browning toward warm dry ochre & russet
 * - 0.58..0.88: Brittle & withered toward dark earthy humus umber, curling & shrinking
 * - 0.88..1.00: Decomposing gently into the meadow soil (soft sink & smooth shrink to 0)
 */
export function computeLeafDecayVisual(
  decayProgress: number,
  baseColorHex: number,
): LeafDecayVisual {
  const p = clamp(decayProgress, 0, 1);
  if (p >= 1) {
    return {
      colorHex: 0x3b2a1a,
      scaleX: 0,
      scaleY: 0,
      scaleZ: 0,
      sinkY: -0.04,
      curlRoll: 0.4,
      disappeared: true,
    };
  }

  // Stage-wise botanical pigment shift: fresh -> warm dry ochre -> russet brown -> dark leaf-mold umber
  const dryOchre = 0xa37b3d;
  const russetBrown = 0x6f4a26;
  const humusUmber = 0x3f2d1c;

  let colorHex: number;
  if (p < 0.20) {
    colorHex = blendLeafHex(baseColorHex, dryOchre, (p / 0.20) * 0.14);
  } else if (p < 0.55) {
    const t = (p - 0.20) / 0.35;
    const mid = blendLeafHex(baseColorHex, dryOchre, 0.14 + t * 0.68);
    colorHex = blendLeafHex(mid, russetBrown, t * 0.42);
  } else if (p < 0.86) {
    const t = (p - 0.55) / 0.31;
    const startCol = blendLeafHex(blendLeafHex(baseColorHex, dryOchre, 0.82), russetBrown, 0.42);
    colorHex = blendLeafHex(startCol, humusUmber, t * 0.88);
  } else {
    colorHex = humusUmber;
  }

  // Progressive drying curl (narrowing slightly across width, arching slightly upward) and soil-return shrink
  const dryCurl = clamp((p - 0.22) / 0.66, 0, 1);
  const witherShrink = p < 0.55 ? 1.0 : 1.0 - ((p - 0.55) / 0.35) * 0.38;
  const finalFade = p > 0.86 ? Math.max(0, 1 - (p - 0.86) / 0.14) : 1.0;

  const baseS = Math.max(0, witherShrink * finalFade);
  const scaleX = baseS * (1.0 - dryCurl * 0.26);
  const scaleY = baseS * (1.0 + dryCurl * 0.55);
  const scaleZ = baseS * (1.0 - dryCurl * 0.12);
  const sinkY = p > 0.72 ? -((p - 0.72) / 0.28) * 0.032 : 0;
  const curlRoll = dryCurl * 0.26;

  return {
    colorHex,
    scaleX,
    scaleY,
    scaleZ,
    sinkY,
    curlRoll,
    disappeared: finalFade <= 0.005,
  };
}

/**
 * Computes the natural valley-wide deciduous leaf shedding rate (leaves/second) from:
 * - active living deciduous canopy coverage across the valley,
 * - seasonal autumn abscission surge (with gentle spring/summer background shedding),
 * - ambient wind strength (non-linear dislodgement in strong breezes),
 * - rainfall impact (raindrops knocking loose weakened leaves).
 * Returns 0 when no deciduous trees currently carry leaves (e.g., deep bare winter).
 */
export function computeValleyLeafShedRate(params: {
  activeEmitterCount: number;
  averageFoliageDensity: number;
  autumnLeafDropRate: number;
  windStrength: number;
  weather: WeatherType;
  rainIntensity: number;
}): number {
  if (params.activeEmitterCount <= 0 || params.averageFoliageDensity <= 0.025) {
    return 0;
  }

  const densityFactor = clamp(params.averageFoliageDensity / 0.55, 0.08, 1.0);
  const autumn = clamp(params.autumnLeafDropRate, 0, 1);
  const wind = Math.max(0, params.windStrength);

  // Subtle background shedding in lush summer (0.85/s), surging richly in autumn abscission (up to ~12/s)
  const seasonalBase = 0.85 + Math.pow(autumn, 1.15) * 11.5;
  const windMult = 0.42 + Math.pow(wind, 1.35) * 1.35;
  const rainBonus = params.weather === 'rain' ? 1.0 + clamp(params.rainIntensity, 0, 2.5) * 0.38 : 1.0;

  return seasonalBase * densityFactor * windMult * rainBonus;
}

/**
 * Selects a deciduous tree emitter weighted by crown volume & visibility weight.
 */
export function pickWeightedDeciduousEmitter(
  emitters: ReadonlyArray<DeciduousCanopyEmitter>,
  randVal: number,
): DeciduousCanopyEmitter | null {
  if (emitters.length === 0) return null;
  let totalWeight = 0;
  for (let i = 0; i < emitters.length; i++) {
    const e = emitters[i];
    if (e.foliageDensity > 0.025 && e.weight > 0) {
      totalWeight += e.weight * (0.25 + 0.75 * e.foliageDensity);
    }
  }
  if (totalWeight <= 0) return null;

  let cursor = clamp(randVal, 0, 0.999999) * totalWeight;
  for (let i = 0; i < emitters.length; i++) {
    const e = emitters[i];
    if (e.foliageDensity <= 0.025 || e.weight <= 0) continue;
    const w = e.weight * (0.25 + 0.75 * e.foliageDensity);
    cursor -= w;
    if (cursor <= 0) return e;
  }
  return emitters[emitters.length - 1];
}

/**
 * Creates a freshly detached leaf from a deciduous canopy emitter (or arbitrary world point).
 */
export function createDetachedLeafState(
  x: number,
  y: number,
  z: number,
  colorHex: number,
  initialVx: number,
  initialVy: number,
  initialVz: number,
  rand: () => number,
  alreadyGrounded = false,
): FallenLeafState {
  const baseScale = 0.82 + rand() * 0.62;
  const decayDuration = 26 + rand() * 18; // 26..44s visible organic withering & decomposition
  const initialGroundedAge = alreadyGrounded ? rand() * decayDuration * 0.62 : 0;
  const decayProgress = clamp(initialGroundedAge / decayDuration, 0, 0.99);
  const visual = computeLeafDecayVisual(decayProgress, colorHex);

  return {
    active: true,
    phaseState: alreadyGrounded ? 'grounded' : 'airborne',
    x,
    y: alreadyGrounded ? groundHeightAt(x, z) + 0.032 + visual.sinkY : y,
    z,
    vx: alreadyGrounded ? 0 : initialVx + (rand() - 0.5) * 0.95,
    vy: alreadyGrounded ? 0 : initialVy + (rand() - 0.35) * 0.65,
    vz: alreadyGrounded ? 0 : initialVz + (rand() - 0.5) * 0.95,
    rx: alreadyGrounded ? 0 : rand() * Math.PI * 2,
    ry: rand() * Math.PI * 2,
    rz: alreadyGrounded ? 0 : (rand() - 0.5) * 1.4,
    vrx: (rand() - 0.5) * 3.8,
    vry: (rand() - 0.5) * 4.2,
    baseScale,
    renderScaleX: baseScale * visual.scaleX,
    renderScaleY: baseScale * visual.scaleY,
    renderScaleZ: baseScale * visual.scaleZ,
    baseColorHex: colorHex,
    renderColorHex: visual.colorHex,
    age: initialGroundedAge,
    groundedAge: initialGroundedAge,
    decayDuration,
    decayProgress,
    flutterPhase: rand() * Math.PI * 2,
    flutterFreq: 3.4 + rand() * 2.2,
    massFactor: 0.82 + rand() * 0.38,
  };
}

/**
 * Advances a single fallen leaf by `dt` seconds with physically grounded laws:
 * 1. Airborne: anisotropic aerodynamic drag, low terminal velocity scaled by gravity mode,
 *    pendulum flutter lift/rocking, rain weight, and 3D ambient + gust wind transport.
 * 2. Pond water: floats gently at `pondSurfaceY`, drifting with wind + water swirl (or stills on shore ice).
 * 3. Grounded: aligns smoothly with local terrain slope (`groundNormalAt`), skitters downwind in moderate wind,
 *    and lifts back into the air (`airborne`) when strong wind or gusts exceed surface adhesion (higher in rain/snow).
 * 4. Decay: gradually withers, browns, curls, shrinks, and returns to soil (`active = false`) instead of popping away.
 */
export function stepFallenLeaf(
  leaf: FallenLeafState,
  dt: number,
  ctx: FallenLeafWorldContext,
): void {
  if (!leaf.active) return;
  const safeDt = Math.min(Math.max(dt, 0), 0.06);
  if (safeDt <= 0) return;

  leaf.age += safeDt;

  const wf = computeWindForce(
    { x: leaf.x, y: leaf.y, z: leaf.z },
    ctx.windStrength,
    ctx.elapsed,
    ctx.gusts,
    ctx.windDirectionDeg,
  );
  const windHorizMag = Math.hypot(wf.x, wf.z);
  const gravityRatio = Math.abs(GRAVITY_VALUES[ctx.gravityMode]) / 9.81;
  const isRaining = ctx.weather === 'rain';
  const wetness = isRaining ? 1.0 + clamp(ctx.rainIntensity, 0, 2.5) * 0.55 : 0;

  // Ecological decomposition rate: real-time gentle decay + faster progression during fast-forward seasons or damp warmth
  const seasonSpeedBoost = ctx.timeSpeed > 1.5 ? 1.0 + Math.min(3.2, (ctx.timeSpeed - 1.5) * 0.08) : 1.0;
  const moistureBoost = (isRaining ? 1.35 : 1.0) * (0.78 + ctx.warmth * 0.42);
  const decayRate = seasonSpeedBoost * moistureBoost;

  if (leaf.phaseState === 'airborne') {
    // Very slight drying while tumbling in air (12% of ground decomposition speed)
    leaf.groundedAge += safeDt * 0.12 * decayRate;

    const flutterSin = Math.sin(ctx.elapsed * leaf.flutterFreq + leaf.flutterPhase);
    const flutterCos = Math.cos(ctx.elapsed * (leaf.flutterFreq * 0.78) + leaf.flutterPhase * 1.3);

    // Aerodynamic broadside gliding & pendulum swoop (wet leaves flutter less & fall faster)
    const flutterAmp = (isRaining ? 0.55 : 1.0) * (1.15 - leaf.massFactor * 0.2);
    const glideAccelX = flutterSin * 1.15 * flutterAmp;
    const glideAccelZ = flutterCos * 0.95 * flutterAmp;

    // Anisotropic air drag: high vertical drag creates gentle real-world terminal velocity (~0.85 m/s)
    const airDragHoriz = 1.95;
    const airDragVert = isRaining ? 2.1 : 3.2;
    const rainWeightMult = isRaining ? 1.28 : 1.0;
    const gravAccel = -2.65 * gravityRatio * leaf.massFactor * rainWeightMult;
    // Slight gliding lift from broad flat surface during pendulum swings
    const flutterLift = Math.abs(flutterCos) * 0.36 * flutterAmp;

    leaf.vx += (wf.x * 0.92 + glideAccelX - leaf.vx * airDragHoriz) * safeDt;
    leaf.vz += (wf.z * 0.92 + glideAccelZ - leaf.vz * airDragHoriz) * safeDt;
    leaf.vy += (gravAccel + flutterLift + wf.y * 0.95 - leaf.vy * airDragVert) * safeDt;

    leaf.x += leaf.vx * safeDt;
    leaf.y += leaf.vy * safeDt;
    leaf.z += leaf.vz * safeDt;

    // Tumbling & banking into the flutter swing
    leaf.ry += (leaf.vry + flutterSin * 1.4) * safeDt;
    const targetRx = clamp(-leaf.vz * 0.18 + flutterCos * 0.55, -1.25, 1.25);
    const targetRz = clamp(leaf.vx * 0.18 + flutterSin * 0.85, -1.35, 1.35);
    leaf.rx += (targetRx - leaf.rx) * Math.min(1, safeDt * 6.0);
    leaf.rz += (targetRz - leaf.rz) * Math.min(1, safeDt * 6.5);

    // Check landing on pond surface or sloped valley terrain
    const gy = groundHeightAt(leaf.x, leaf.z);
    const pond = pondDistanceInfo(leaf.x, leaf.z);
    const waterY = ctx.pondSurfaceY + 0.024;
    if (pond.inWater && waterY > gy + 0.02 && leaf.y <= waterY) {
      leaf.y = waterY;
      leaf.vy = 0;
      leaf.vx *= 0.35;
      leaf.vz *= 0.35;
      leaf.phaseState = 'floating';
    } else if (leaf.y <= gy + 0.036) {
      leaf.y = gy + 0.036;
      leaf.vy = 0;
      leaf.vx *= 0.32;
      leaf.vz *= 0.32;
      leaf.phaseState = 'grounded';
    }
  } else if (leaf.phaseState === 'floating') {
    // Floating leaves absorb water & decompose ~1.35x faster
    leaf.groundedAge += safeDt * 1.35 * decayRate;

    const pond = pondDistanceInfo(leaf.x, leaf.z);
    const gy = groundHeightAt(leaf.x, leaf.z);
    const waterY = ctx.pondSurfaceY + 0.024;
    const onShoreIce =
      pond.inWater &&
      ctx.pondIceCoverage > 0.25 &&
      pond.normalizedDist > 1.0 - ctx.pondIceCoverage * 0.78;

    if (!pond.inWater || gy + 0.03 >= waterY) {
      leaf.phaseState = 'grounded';
      leaf.y = gy + 0.036;
    } else {
      const liquidMobility = onShoreIce ? 0.02 : Math.max(0.12, 1 - ctx.pondIceCoverage * 1.1);
      const windDir = windDirectionVector(ctx.windDirectionDeg);
      const targetVx =
        (windDir.x * ctx.windStrength * 0.34 + wf.x * 0.08 + pond.swirlX * 0.16) * liquidMobility;
      const targetVz =
        (windDir.z * ctx.windStrength * 0.34 + wf.z * 0.08 + pond.swirlZ * 0.16) * liquidMobility;

      leaf.vx += (targetVx - leaf.vx) * Math.min(1, safeDt * 2.4);
      leaf.vz += (targetVz - leaf.vz) * Math.min(1, safeDt * 2.4);
      leaf.x += leaf.vx * safeDt;
      leaf.z += leaf.vz * safeDt;
      leaf.y = waterY + (onShoreIce ? 0 : Math.sin(ctx.elapsed * 1.8 + leaf.flutterPhase) * 0.008 * liquidMobility);
      leaf.ry += (0.22 + windHorizMag * 0.08) * liquidMobility * safeDt;
      // Lie flat on the pond mirror
      leaf.rx += (0 - leaf.rx) * Math.min(1, safeDt * 7.0);
      leaf.rz += (0 - leaf.rz) * Math.min(1, safeDt * 7.0);
    }
  } else {
    // Grounded leaf: gradually withers on the grass, aligns to terrain slope, and responds physically to wind!
    leaf.groundedAge += safeDt * decayRate;

    // Surface adhesion: dry/slightly curled leaves lift easily; rain-soaked or snow-buried leaves cling heavily
    const dryLightness = leaf.decayProgress > 0.2 && leaf.decayProgress < 0.82 ? 0.82 : 1.0;
    const snowBurial = ctx.snowDepth > 0.25 ? 2.4 : 1.0;
    const adhesion = (1.0 + wetness * 1.25) * snowBurial * dryLightness * leaf.massFactor;

    const slideThreshold = 1.65 * adhesion;
    const liftThreshold = 3.85 * adhesion;

    // Strong gust or high ambient wind scoops dry fallen leaves back into the air!
    const effectiveLiftForce = windHorizMag + Math.max(0, wf.y) * 1.85;
    if (
      leaf.decayProgress < 0.82 &&
      (effectiveLiftForce > liftThreshold || (wf.y > 1.35 * adhesion && windHorizMag > 2.2))
    ) {
      leaf.phaseState = 'airborne';
      const liftRatio = clamp((effectiveLiftForce - liftThreshold) / 6.0, 0.25, 1.3);
      leaf.vx = wf.x * 0.45 + Math.sin(leaf.flutterPhase) * 0.4;
      leaf.vz = wf.z * 0.45 + Math.cos(leaf.flutterPhase) * 0.4;
      leaf.vy = Math.max(0.85, (1.15 + liftRatio * 1.45 + Math.max(0, wf.y) * 0.45) / Math.sqrt(gravityRatio));
      leaf.y += 0.08;
    } else {
      // Moderate breeze makes dry grounded leaves skitter & tumble gently across the meadow downwind
      if (windHorizMag > slideThreshold) {
        const excess = windHorizMag - slideThreshold;
        const dirX = wf.x / Math.max(0.001, windHorizMag);
        const dirZ = wf.z / Math.max(0.001, windHorizMag);
        leaf.vx += (dirX * excess * 0.55 - leaf.vx * 3.8) * safeDt;
        leaf.vz += (dirZ * excess * 0.55 - leaf.vz * 3.8) * safeDt;
        leaf.ry += (excess * 0.65 * (leaf.vry >= 0 ? 1 : -1)) * safeDt;
      } else {
        const damp = Math.exp(-7.5 * safeDt);
        leaf.vx *= damp;
        leaf.vz *= damp;
      }

      leaf.x += leaf.vx * safeDt;
      leaf.z += leaf.vz * safeDt;

      // If wind blew a grounded leaf right onto the pond surface, let it transition cleanly to floating!
      const gy = groundHeightAt(leaf.x, leaf.z);
      const pond = pondDistanceInfo(leaf.x, leaf.z);
      const waterY = ctx.pondSurfaceY + 0.024;
      if (pond.inWater && waterY > gy + 0.02) {
        leaf.phaseState = 'floating';
        leaf.y = waterY;
      } else {
        // Align smoothly with local sloped terrain normal so resting leaves hug hillsides naturally
        const n = groundNormalAt(leaf.x, leaf.z);
        const slopePitchX = Math.atan2(n.z, Math.max(0.2, n.y));
        const slopeRollZ = -Math.atan2(n.x, Math.max(0.2, n.y));
        const decayVisPreview = computeLeafDecayVisual(
          clamp(leaf.groundedAge / Math.max(1, leaf.decayDuration), 0, 1),
          leaf.baseColorHex,
        );
        leaf.rx += (slopePitchX - leaf.rx) * Math.min(1, safeDt * 7.5);
        leaf.rz += (slopeRollZ + decayVisPreview.curlRoll - leaf.rz) * Math.min(1, safeDt * 7.5);
        leaf.y = gy + 0.032 + decayVisPreview.sinkY;
      }
    }
  }

  // Deactivate if blown far beyond valley bounds or fully decomposed into humus
  if (Math.abs(leaf.x) > 78 || leaf.z < -85 || leaf.z > 42 || leaf.age > leaf.decayDuration + 32) {
    leaf.active = false;
    return;
  }

  leaf.decayProgress = clamp(leaf.groundedAge / Math.max(1, leaf.decayDuration), 0, 1);
  const visual = computeLeafDecayVisual(leaf.decayProgress, leaf.baseColorHex);
  if (visual.disappeared) {
    leaf.active = false;
    leaf.renderScaleX = 0;
    leaf.renderScaleY = 0;
    leaf.renderScaleZ = 0;
    return;
  }

  leaf.renderColorHex = visual.colorHex;
  leaf.renderScaleX = leaf.baseScale * visual.scaleX;
  leaf.renderScaleY = leaf.baseScale * visual.scaleY;
  leaf.renderScaleZ = leaf.baseScale * visual.scaleZ;
}
