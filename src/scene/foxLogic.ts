import {
  ANIMAL_ROAM_BOUNDS,
  HERO_LANDMARKS,
  POND_CENTER,
  getActiveTerrainPreset,
  groundHeightAt,
  mulberry32,
  pondDistanceInfo,
  pondLocalToWorld,
  pondRadiusAtAngle,
  type AnimalObstacle,
  type Vec2,
} from './terrainMath';
import type { TimeOfDay, WeatherType } from './physicsLogic';
import {
  computeSmartDetourSteering,
  pickOpenEscapeWaypoint,
  resolveSafeAnimalPosition,
  updateStuckTracker,
  type NavProfile,
} from './animalNavLogic';

export type FoxActivity = 'survey' | 'walk' | 'trot' | 'sit' | 'sniff' | 'drink' | 'hop' | 'sleep';

export interface FoxState {
  x: number;
  z: number;
  /** Heading in radians where 0 = +Z, +PI/2 = +X (standard atan2(dx, dz)). */
  yaw: number;
  speed: number;
  activity: FoxActivity;
  stateTimer: number;
  stateDuration: number;
  gaitPhase: number;
  targetX: number;
  targetZ: number;
  /** Optional world point the fox glances toward while surveying or investigating. */
  lookAtX: number;
  lookAtZ: number;
  /** Vertical hop height offset in meters (>= 0) during playful hops. */
  hopOffset: number;
  /** Normalized progress [0..1] of current hop arc. */
  hopProgress: number;
  /** Smoothly blended sit posture weight [0..1]. */
  sitBlend: number;
  /** Smoothly blended curled-up midday nap posture weight [0..1]. */
  sleepBlend?: number;
  /** Temporary wake timer (seconds) when clicked while napping. */
  wakeTimer?: number;
  /** Bounded timer while trotting back to the hillside earth den before napping. */
  homingTimer?: number;
  /** Smoothly blended head-down posture weight [0..1] for sniffing or drinking. */
  headDownBlend: number;
  /** Excitement [0..1] boosting tail wag and ear alertness after interaction. */
  excitement: number;
  /** Deterministic RNG seed counter so state transitions stay pure and reproducible. */
  rngState: number;
  /** Committed detour side (-1 right, 0 none, +1 left) to prevent obstacle oscillation. */
  detourSign: number;
  /** Remaining seconds of committed detour side. */
  detourTimer: number;
  /** Progress anchor used to detect stalls and re-route around dense thickets. */
  navAnchorX: number;
  navAnchorZ: number;
  navProgressTimer: number;
  bestGoalDist?: number;
  orbitTimer?: number;
  stuckRecoveries: number;
}

export interface FoxWorldContext {
  weather: WeatherType;
  windStrength: number;
  /** Effective pond shoreline extent multiplier (expands when pond overflows in rain). */
  pondExtent: number;
  /** Optional time of day (defaults to 'day'). Foxes are lively at night & dawn/dusk, napping at bright midday. */
  timeOfDay?: TimeOfDay;
  /** Optional solar elevation in degrees (defaults to 48° afternoon). Values >= 62° during day trigger midday nap. */
  sunElevationDeg?: number;
  /** Optional nearby fallen apple spots the fox may wander over to sniff. */
  appleSpots?: ReadonlyArray<Vec2>;
  /** Optional valley-wide tree & bush obstacles so the fox curves gracefully around woodland trunks. */
  obstacles?: ReadonlyArray<AnimalObstacle>;
  /** Optional hillside earth den entrance apron where the fox returns to curl up for its midday nap. */
  denRestSpot?: { x: number; z: number; yaw: number };
}

export interface FoxPoseAngles {
  bodyBobY: number;
  bodyPitchX: number;
  bodyRollZ: number;
  neckPitchX: number;
  neckYawY: number;
  headPitchX: number;
  headYawY: number;
  headRollZ: number;
  earLeftPitchX: number;
  earLeftRollZ: number;
  earRightPitchX: number;
  earRightRollZ: number;
  eyeScaleY: number;
  /** Front-left, front-right, back-left, back-right upper & lower leg pitch angles (rad). */
  frontLeftUpperX: number;
  frontLeftLowerX: number;
  frontRightUpperX: number;
  frontRightLowerX: number;
  backLeftUpperX: number;
  backLeftLowerX: number;
  backRightUpperX: number;
  backRightLowerX: number;
  /** 3-segment articulated tail pitch & yaw (phase-offset travelling sine wave). */
  tailSeg1PitchX: number;
  tailSeg1YawY: number;
  tailSeg2PitchX: number;
  tailSeg2YawY: number;
  tailSeg3PitchX: number;
  tailSeg3YawY: number;
}

export const FOX_HOME_POS: Vec2 = { x: -1.4, z: 9.8 };

export const FOX_ROAM_BOUNDS = ANIMAL_ROAM_BOUNDS;

const DEFAULT_TREE_AVOID_OBSTACLES: ReadonlyArray<AnimalObstacle> = [
  { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z, radius: 1.55 },
  { x: HERO_LANDMARKS.signatureCypress.x, z: HERO_LANDMARKS.signatureCypress.z, radius: 1.55 },
  // Curated foreground & middle-hill apple trees so the fox gracefully curves around their trunks
  { x: -6.1, z: 9.0, radius: 1.35 },
  { x: -2.8, z: 6.3, radius: 1.25 },
  { x: -9.0, z: 11.2, radius: 1.25 },
  { x: 5.4, z: 5.2, radius: 1.25 },
  { x: -5.4, z: -21.4, radius: 1.25 },
  { x: -0.2, z: -24.6, radius: 1.25 },
  { x: 4.5, z: -21.8, radius: 1.25 },
];

function nextRand(state: { rngState: number }): number {
  state.rngState = (state.rngState + 1) >>> 0;
  return mulberry32(state.rngState * 2654435761 + 0x9e3779b9)();
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Checks whether a world (x, z) point lies safely inside the fox's full-valley roaming region,
 * dry of the pond shoreline and clear of tree trunks.
 */
export function isValidFoxPosition(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_TREE_AVOID_OBSTACLES,
): boolean {
  if (
    x < FOX_ROAM_BOUNDS.minX ||
    x > FOX_ROAM_BOUNDS.maxX ||
    z < FOX_ROAM_BOUNDS.minZ ||
    z > FOX_ROAM_BOUNDS.maxZ
  ) {
    return false;
  }

  const pondInfo = pondDistanceInfo(x, z);
  const safePondMargin = Math.max(1.16, pondExtent * 1.15);
  if (pondInfo.normalizedDist < safePondMargin) {
    return false;
  }

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const dx = x - obs.x;
    const dz = z - obs.z;
    if (Math.abs(dx) >= obs.radius || Math.abs(dz) >= obs.radius) continue;
    if (dx * dx + dz * dz < obs.radius * obs.radius) {
      return false;
    }
  }

  return Number.isFinite(groundHeightAt(x, z));
}

function buildFoxNavProfile(pondExtent: number): NavProfile {
  return {
    obstaclePadding: 0,
    steerClearance: 0.72,
    pondHardMargin: Math.max(1.18, pondExtent * 1.16),
    pondSteerMargin: Math.max(1.46, pondExtent * 1.40),
    lookaheadDist: 4.8,
    bounds: FOX_ROAM_BOUNDS,
  };
}

/**
 * Projects any candidate (x, z) safely inside the full valley bounds, out of the pond,
 * and clear of tree trunks via multi-pass obstacle relaxation.
 */
export function clampFoxToSafeMeadow(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_TREE_AVOID_OBSTACLES,
): Vec2 {
  const safeNorm = Math.max(1.18, pondExtent * 1.16);
  return resolveSafeAnimalPosition(x, z, 0, safeNorm, FOX_ROAM_BOUNDS, obstacles);
}

/**
 * Computes a charming shoreline drinking spot on the west/southwest grassy bank of the pond.
 */
export function pickPondDrinkingSpot(
  randVal: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_TREE_AVOID_OBSTACLES,
): Vec2 {
  // Angle around PI (west) to 0.72*PI (southwest) faces the clearing & camera nicely
  const theta = Math.PI * (0.76 + randVal * 0.44);
  const safeNorm = Math.max(1.22, pondExtent * 1.18);
  const r = pondRadiusAtAngle(theta) * safeNorm;
  const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
  return clampFoxToSafeMeadow(pt.x, pt.z, pondExtent, obstacles);
}

/**
 * Creates the initial little fox state perched in a crisp three-quarter profile
 * in the sunlit foreground meadow clearing.
 */
export function createInitialFoxState(seed = 2026): FoxState {
  const activePreset = getActiveTerrainPreset();
  const baseHome =
    activePreset === 'highland'
      ? { x: 3.4, z: 10.2 }
      : activePreset === 'plains'
        ? { x: 1.2, z: 10.6 }
        : FOX_HOME_POS;
  const activeObstacles: ReadonlyArray<AnimalObstacle> =
    activePreset !== 'valley'
      ? [
          { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z, radius: 1.75 },
          { x: HERO_LANDMARKS.signatureCypress.x, z: HERO_LANDMARKS.signatureCypress.z, radius: 1.55 },
        ]
      : DEFAULT_TREE_AVOID_OBSTACLES;
  const start = clampFoxToSafeMeadow(baseHome.x, baseHome.z, 1.0, activeObstacles);
  return {
    x: start.x,
    z: start.z,
    // Three-quarter profile facing gently toward foreground-right (or toward lake/Hero Lone Tree on highland & plains)
    yaw: activePreset === 'highland' ? -0.82 : activePreset === 'plains' ? -0.52 : 0.78,
    speed: 0,
    activity: 'survey',
    stateTimer: 0,
    stateDuration: 2.6,
    gaitPhase: 0,
    targetX: start.x + 2.4,
    targetZ: start.z + 0.9,
    lookAtX: start.x + 3.2,
    lookAtZ: start.z + 2.2,
    hopOffset: 0,
    hopProgress: 0,
    sitBlend: 0,
    sleepBlend: 0,
    wakeTimer: 0,
    headDownBlend: 0,
    excitement: 0.2,
    rngState: (seed >>> 0) || 1,
    detourSign: 0,
    detourTimer: 0,
    navAnchorX: start.x,
    navAnchorZ: start.z,
    navProgressTimer: 0,
    stuckRecoveries: 0,
  };
}

function pickMeadowWaypoint(
  state: FoxState,
  pondExtent: number,
  appleSpots?: ReadonlyArray<Vec2>,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_TREE_AVOID_OBSTACLES,
): { x: number; z: number; preferSniff: boolean } {
  // Occasionally wander toward a fallen apple on the meadow or middle-hill orchard to sniff it curiously
  if (appleSpots && appleSpots.length > 0 && nextRand(state) < 0.22) {
    const pick = appleSpots[Math.floor(nextRand(state) * appleSpots.length) % appleSpots.length];
    const safe = clampFoxToSafeMeadow(
      pick.x + (nextRand(state) - 0.5) * 0.8,
      pick.z + 0.6,
      pondExtent,
      obstacles,
    );
    if (Math.hypot(safe.x - state.x, safe.z - state.z) > 1.2) {
      return { x: safe.x, z: safe.z, preferSniff: true };
    }
  }

  const width = FOX_ROAM_BOUNDS.maxX - FOX_ROAM_BOUNDS.minX - 4.0;
  const depth = FOX_ROAM_BOUNDS.maxZ - FOX_ROAM_BOUNDS.minZ - 4.0;
  const preferLongExcursion = nextRand(state) < 0.52;

  for (let attempt = 0; attempt < 24; attempt++) {
    let cx: number;
    let cz: number;
    if (preferLongExcursion && attempt < 14) {
      // Wide full-valley sampling across hills, wooded flanks, hollow & far ridge
      cx = FOX_ROAM_BOUNDS.minX + 2.0 + nextRand(state) * width;
      cz = FOX_ROAM_BOUNDS.minZ + 2.0 + nextRand(state) * depth;
    } else {
      // Organic radial exploration step anywhere around current position inside full valley bounds
      const angle = nextRand(state) * Math.PI * 2;
      const radius = 5.5 + nextRand(state) * 20.5;
      cx = Math.max(
        FOX_ROAM_BOUNDS.minX + 1.5,
        Math.min(FOX_ROAM_BOUNDS.maxX - 1.5, state.x + Math.cos(angle) * radius),
      );
      cz = Math.max(
        FOX_ROAM_BOUNDS.minZ + 1.5,
        Math.min(FOX_ROAM_BOUNDS.maxZ - 1.5, state.z + Math.sin(angle) * radius),
      );
    }

    const dist = Math.hypot(cx - state.x, cz - state.z);
    if (dist >= 4.0 && dist <= 56.0 && isValidFoxPosition(cx, cz, pondExtent, obstacles)) {
      return { x: cx, z: cz, preferSniff: false };
    }
  }

  const angle = nextRand(state) * Math.PI * 2;
  const fallback = clampFoxToSafeMeadow(
    state.x + Math.cos(angle) * 10.0,
    state.z + Math.sin(angle) * 10.0,
    pondExtent,
    obstacles,
  );
  return { x: fallback.x, z: fallback.z, preferSniff: false };
}

/**
 * Triggers a lively interactive response when the user clicks on the little fox
 * or anywhere across the valley terrain.
 */
export function triggerFoxInterest(
  prev: FoxState,
  targetX: number,
  targetZ: number,
  clickedDirectly: boolean,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_TREE_AVOID_OBSTACLES,
): FoxState {
  const next: FoxState = { ...prev };
  next.excitement = 1.0;

  if (clickedDirectly) {
    next.wakeTimer = 6.0;
    next.activity = 'hop';
    next.stateTimer = 0;
    next.stateDuration = 0.72;
    next.hopProgress = 0;
    next.hopOffset = 0;
    next.speed = 0.35;
    next.lookAtX = targetX;
    next.lookAtZ = targetZ;
    return next;
  }

  // Terrain clicks gently wake a napping fox only if close, or call an awake fox over
  if (next.activity === 'sleep') {
    const clickDist = Math.hypot(targetX - next.x, targetZ - next.z);
    if (clickDist > 6.0) return next;
    next.wakeTimer = 5.5;
  }

  const clamped = clampFoxToSafeMeadow(targetX, targetZ, pondExtent, obstacles);
  const dist = Math.hypot(clamped.x - next.x, clamped.z - next.z);
  next.lookAtX = clamped.x;
  next.lookAtZ = clamped.z;
  if (dist > 1.35) {
    next.targetX = clamped.x;
    next.targetZ = clamped.z;
    next.activity = dist > 4.2 ? 'trot' : 'walk';
    next.stateTimer = 0;
    next.stateDuration = Math.min(36.0, 2.5 + dist * 0.92);
    next.detourSign = 0;
    next.detourTimer = 0;
    next.navAnchorX = next.x;
    next.navAnchorZ = next.z;
    next.navProgressTimer = 0;
    next.bestGoalDist = dist;
    next.orbitTimer = 0;
    next.stuckRecoveries = 0;
  } else {
    next.activity = 'survey';
    next.stateTimer = 0;
    next.stateDuration = 2.4;
  }
  return next;
}

/**
 * Advances the little fox's autonomous full-valley behavior, smooth obstacle-aware steering,
 * and quadruped locomotion phase. Pure & deterministic for unit tests.
 */
export function stepFoxBehavior(
  prev: FoxState,
  dt: number,
  ctx: FoxWorldContext,
): FoxState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  const next: FoxState = { ...prev };
  const pondExtent = Math.max(0.7, ctx.pondExtent || 1.0);
  const obstacles = ctx.obstacles ?? DEFAULT_TREE_AVOID_OBSTACLES;

  next.stateTimer += safeDt;
  next.excitement = Math.max(0, next.excitement - safeDt * 0.24);
  next.wakeTimer = Math.max(0, (next.wakeTimer ?? 0) - safeDt);

  // Foxes are crepuscular/nocturnal: lively at night & morning/afternoon, curling into a cozy midday nap
  const timeOfDay: TimeOfDay = ctx.timeOfDay ?? 'day';
  const sunElev = ctx.sunElevationDeg ?? 48;
  const shouldMiddayNap = timeOfDay === 'day' && sunElev >= 62 && next.wakeTimer <= 0;

  if (shouldMiddayNap && next.activity !== 'hop') {
    const den = ctx.denRestSpot;
    if (den) {
      const distToDen = Math.hypot(den.x - next.x, den.z - next.z);
      const homingElapsed = next.homingTimer ?? 0;
      if (distToDen > 0.78 && homingElapsed < 45.0 && next.activity !== 'sleep') {
        next.homingTimer = homingElapsed + safeDt;
        next.targetX = den.x;
        next.targetZ = den.z;
        if (next.activity !== 'trot' && next.activity !== 'walk') {
          next.activity = distToDen > 3.2 ? 'trot' : 'walk';
          next.stateTimer = 0;
          next.stateDuration = 48.0;
        }
      } else {
        next.homingTimer = 0;
        next.speed = dampValue(next.speed, 0, 5.2, safeDt);
        next.hopOffset = dampValue(next.hopOffset, 0, 12.0, safeDt);
        next.hopProgress = 0;
        if (next.activity !== 'sleep') {
          next.activity = 'sleep';
          next.stateTimer = 0;
          next.stateDuration = 12.0;
        }
        if (distToDen <= 1.2) {
          const yawDiff = wrapAngleRad(den.yaw - next.yaw);
          next.yaw = wrapAngleRad(next.yaw + yawDiff * Math.min(1, safeDt * 3.5));
        }
        next.sitBlend = dampValue(next.sitBlend, 0, 4.2, safeDt);
        next.headDownBlend = dampValue(next.headDownBlend, 0, 4.2, safeDt);
        next.sleepBlend = dampValue(next.sleepBlend ?? 0, 1, 2.6, safeDt);
        return next;
      }
    } else {
      next.speed = dampValue(next.speed, 0, 5.2, safeDt);
      next.hopOffset = dampValue(next.hopOffset, 0, 12.0, safeDt);
      next.hopProgress = 0;
      if (next.activity !== 'sleep') {
        next.activity = 'sleep';
        next.stateTimer = 0;
        next.stateDuration = 12.0;
      }
      next.sitBlend = dampValue(next.sitBlend, 0, 4.2, safeDt);
      next.headDownBlend = dampValue(next.headDownBlend, 0, 4.2, safeDt);
      next.sleepBlend = dampValue(next.sleepBlend ?? 0, 1, 2.6, safeDt);
      return next;
    }
  } else {
    next.homingTimer = 0;
  }

  // Wake cleanly from midday nap when sun drops, night falls, or clicked
  if (next.activity === 'sleep' && !shouldMiddayNap) {
    next.activity = 'survey';
    next.stateTimer = 0;
    next.stateDuration = 1.6 + nextRand(next) * 1.2;
  }

  // Target speed by activity (inspired by Khronos Fox Survey/Walk/Run & procedural quadruped gaits)
  const isStormy = ctx.weather === 'rain' || ctx.weather === 'snow';
  const weatherPace = isStormy ? 1.12 : 1.0;

  if (next.activity === 'hop') {
    next.hopProgress = Math.min(1, next.stateTimer / Math.max(0.2, next.stateDuration));
    next.hopOffset = Math.sin(next.hopProgress * Math.PI) * 0.56;
    next.speed = dampValue(next.speed, 0.3, 6.0, safeDt);
    next.gaitPhase += safeDt * 9.5;
    if (next.stateTimer >= next.stateDuration) {
      next.hopOffset = 0;
      next.hopProgress = 0;
      next.activity = 'survey';
      next.stateTimer = 0;
      next.stateDuration = 1.9 + nextRand(next) * 1.4;
    }
  } else {
    next.hopOffset = dampValue(next.hopOffset, 0, 12.0, safeDt);
    next.hopProgress = 0;
  }

  const isLocomoting = next.activity === 'walk' || next.activity === 'trot';
  if (isLocomoting) {
    const dx = next.targetX - next.x;
    const dz = next.targetZ - next.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.55 || next.stateTimer >= next.stateDuration) {
      // Arrived at waypoint: decide whether to drink (near pond), sniff, sit, or survey
      const pondInfo = pondDistanceInfo(next.x, next.z);
      const nearPondBank = pondInfo.normalizedDist < Math.max(1.48, pondExtent * 1.38);
      const r = nextRand(next);

      if (nearPondBank && r < 0.72) {
        next.activity = 'drink';
        next.stateTimer = 0;
        next.stateDuration = 3.2 + nextRand(next) * 2.2;
        next.lookAtX = POND_CENTER.x;
        next.lookAtZ = POND_CENTER.z;
      } else if (r < 0.42) {
        next.activity = 'sniff';
        next.stateTimer = 0;
        next.stateDuration = 2.6 + nextRand(next) * 1.8;
      } else if (r < 0.72) {
        next.activity = 'sit';
        next.stateTimer = 0;
        next.stateDuration = 4.0 + nextRand(next) * 3.0;
        next.lookAtX = next.x + Math.sin(next.yaw + (nextRand(next) - 0.5) * 0.9) * 4.0;
        next.lookAtZ = next.z + Math.cos(next.yaw + (nextRand(next) - 0.5) * 0.9) * 4.0;
      } else {
        next.activity = 'survey';
        next.stateTimer = 0;
        next.stateDuration = 2.4 + nextRand(next) * 2.0;
      }
    } else {
      // Context-based multi-ray obstacle & pond detour steering with committed detour side
      const navProfile = buildFoxNavProfile(pondExtent);
      const navMem = {
        detourSign: next.detourSign ?? 0,
        detourTimer: next.detourTimer ?? 0,
        navAnchorX: Number.isFinite(next.navAnchorX) ? next.navAnchorX : next.x,
        navAnchorZ: Number.isFinite(next.navAnchorZ) ? next.navAnchorZ : next.z,
        navProgressTimer: next.navProgressTimer ?? 0,
        stuckRecoveries: next.stuckRecoveries ?? 0,
      };
      const steer = computeSmartDetourSteering(
        next.x,
        next.z,
        next.yaw,
        next.targetX,
        next.targetZ,
        safeDt,
        navMem,
        navProfile,
        obstacles,
      );
      next.detourSign = steer.detourSign;
      next.detourTimer = steer.detourTimer;

      const yawDiff = wrapAngleRad(steer.desiredYaw - next.yaw);
      const baseTurnRate = next.activity === 'trot' ? 4.4 : 3.4;
      const turnRate = Math.abs(yawDiff) > 0.85 || steer.isDetouring ? baseTurnRate * 1.45 : baseTurnRate;
      next.yaw = wrapAngleRad(next.yaw + Math.max(-turnRate * safeDt, Math.min(turnRate * safeDt, yawDiff)));

      const baseSpeed = next.activity === 'trot' ? 2.95 * weatherPace : 1.48 * weatherPace;
      const slowNearArrival = Math.min(1, dist / 1.6);
      // Pivot cleanly before moving forward if facing sharply into a tree/pond, preventing trunk rubbing
      const alignFactor =
        Math.abs(yawDiff) > 1.35
          ? 0.22
          : Math.max(0.38, Math.cos(Math.min(Math.PI * 0.5, Math.abs(yawDiff))));
      const targetSpeed = baseSpeed * (0.45 + 0.55 * slowNearArrival) * alignFactor;
      next.speed = dampValue(next.speed, targetSpeed, 6.5, safeDt);

      const stepX = next.x + Math.sin(next.yaw) * next.speed * safeDt;
      const stepZ = next.z + Math.cos(next.yaw) * next.speed * safeDt;
      const safePos = clampFoxToSafeMeadow(stepX, stepZ, pondExtent, obstacles);
      next.x = safePos.x;
      next.z = safePos.z;

      // Monitor real net displacement & goal closure to recover cleanly from pockets or unreachable rings
      const newDist = Math.hypot(next.targetX - next.x, next.targetZ - next.z);
      const stuck = updateStuckTracker(
        next.x,
        next.z,
        safeDt,
        {
          ...navMem,
          detourSign: next.detourSign,
          detourTimer: next.detourTimer,
          bestGoalDist: next.bestGoalDist,
          orbitTimer: next.orbitTimer,
        },
        steer.blockedRatio,
        nextRand(next),
        newDist,
      );
      next.navAnchorX = stuck.navAnchorX;
      next.navAnchorZ = stuck.navAnchorZ;
      next.navProgressTimer = stuck.navProgressTimer;
      next.bestGoalDist = stuck.bestGoalDist;
      next.orbitTimer = stuck.orbitTimer;
      next.detourSign = stuck.detourSign;
      next.detourTimer = stuck.detourTimer;
      next.stuckRecoveries = stuck.stuckRecoveries;

      if (stuck.action === 'reroute') {
        const escapeWp = pickOpenEscapeWaypoint(
          next.x,
          next.z,
          navProfile,
          obstacles,
          () => nextRand(next),
          5.0,
          20.0,
        );
        const travelDist = Math.hypot(escapeWp.x - next.x, escapeWp.z - next.z);
        next.targetX = escapeWp.x;
        next.targetZ = escapeWp.z;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stateTimer = 0;
        next.stateDuration = Math.min(30.0, Math.max(6.5, travelDist * 0.95 + 3.0));
      }

      const gaitFreq = next.activity === 'trot' ? 3.55 : 2.95;
      next.gaitPhase += next.speed * gaitFreq * safeDt;
      next.lookAtX = next.targetX;
      next.lookAtZ = next.targetZ;
    }
  } else if (next.activity !== 'hop') {
    next.speed = dampValue(next.speed, 0, 7.0, safeDt);

    // Gently face the pond while drinking
    if (next.activity === 'drink') {
      const toPondYaw = Math.atan2(POND_CENTER.x - next.x, POND_CENTER.z - next.z);
      const diff = wrapAngleRad(toPondYaw - next.yaw);
      next.yaw = wrapAngleRad(next.yaw + Math.max(-2.6 * safeDt, Math.min(2.6 * safeDt, diff)));
    }

    // Check state completion -> pick next valley activity
    if (next.stateTimer >= next.stateDuration) {
      const distToPond = Math.hypot(next.x - POND_CENTER.x, next.z - POND_CENTER.z);
      const drinkChance = distToPond < 26 ? 0.18 : 0.08;
      const roll = nextRand(next);
      if (roll < drinkChance) {
        // Trot over to the pond bank to drink!
        const drinkSpot = pickPondDrinkingSpot(nextRand(next), pondExtent, obstacles);
        const travelDist = Math.hypot(drinkSpot.x - next.x, drinkSpot.z - next.z);
        next.targetX = drinkSpot.x;
        next.targetZ = drinkSpot.z;
        next.activity = travelDist > 4.5 ? 'trot' : 'walk';
        next.stateTimer = 0;
        next.stateDuration = Math.min(34.0, Math.max(6.5, travelDist * 0.72 + 3.0));
        next.detourSign = 0;
        next.detourTimer = 0;
        next.navAnchorX = next.x;
        next.navAnchorZ = next.z;
        next.navProgressTimer = 0;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stuckRecoveries = 0;
      } else if (roll < 0.54) {
        // Leisurely full-valley walk (or trot if destination is far across the hills)
        const wp = pickMeadowWaypoint(next, pondExtent, ctx.appleSpots, obstacles);
        const travelDist = Math.hypot(wp.x - next.x, wp.z - next.z);
        next.targetX = wp.x;
        next.targetZ = wp.z;
        next.activity = travelDist > 16.0 ? 'trot' : 'walk';
        next.stateTimer = 0;
        const speedEst = next.activity === 'trot' ? 2.6 : 1.35;
        next.stateDuration = Math.min(34.0, Math.max(6.5, (travelDist / speedEst) * 1.45 + 2.5));
        next.detourSign = 0;
        next.detourTimer = 0;
        next.navAnchorX = next.x;
        next.navAnchorZ = next.z;
        next.navProgressTimer = 0;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stuckRecoveries = 0;
      } else if (roll < 0.86) {
        // Lively jaunty trot across the valley meadows, hollows & wooded hills
        const wp = pickMeadowWaypoint(next, pondExtent, ctx.appleSpots, obstacles);
        const travelDist = Math.hypot(wp.x - next.x, wp.z - next.z);
        next.targetX = wp.x;
        next.targetZ = wp.z;
        next.activity = 'trot';
        next.stateTimer = 0;
        next.stateDuration = Math.min(32.0, Math.max(6.0, (travelDist / 2.65) * 1.45 + 2.5));
        next.detourSign = 0;
        next.detourTimer = 0;
        next.navAnchorX = next.x;
        next.navAnchorZ = next.z;
        next.navProgressTimer = 0;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stuckRecoveries = 0;
      } else if (next.activity !== 'sit' && !isStormy) {
        // Relaxed sit & watch the valley
        next.activity = 'sit';
        next.stateTimer = 0;
        next.stateDuration = 3.8 + nextRand(next) * 2.4;
      } else {
        // Curious survey pause
        next.activity = 'survey';
        next.stateTimer = 0;
        next.stateDuration = 2.4 + nextRand(next) * 1.6;
      }
    }
  }

  // Smooth posture blends for sitting, sleeping & head-down sniffing/drinking
  const targetSit = next.activity === 'sit' ? 1 : 0;
  const targetSleep = next.activity === 'sleep' ? 1 : 0;
  const targetHeadDown = next.activity === 'sniff' || next.activity === 'drink' ? 1 : 0;
  next.sitBlend = dampValue(next.sitBlend, targetSit, 4.8, safeDt);
  next.sleepBlend = dampValue(next.sleepBlend ?? 0, targetSleep, 3.6, safeDt);
  next.headDownBlend = dampValue(next.headDownBlend, targetHeadDown, 5.2, safeDt);

  return next;
}

/**
 * Computes procedural articulated joint angles for the little fox:
 * - Authentic quadruped diagonal trot (FL+BR paired opposite FR+BL) & 4-beat walk phasing,
 * - Phase-offset travelling sine wave across the 3-segment fluffy tail (inspired by procedural-animals),
 * - Expressive Khronos-style curious head tilts, ear swivels, blinking, sitting tuck, and drinking laps.
 */
export function computeFoxPose(
  state: FoxState,
  elapsed: number,
  windStrength: number,
): FoxPoseAngles {
  const moveFactor = Math.min(1, state.speed / 1.15);
  const trotBlend = Math.max(0, Math.min(1, (state.speed - 1.45) / 0.95));
  const sit = state.sitBlend;
  const sleep = state.sleepBlend ?? 0;
  const awakeFactor = Math.max(0, 1 - sleep);
  const headDown = state.headDownBlend * awakeFactor;
  const hop = state.activity === 'hop' ? Math.sin(state.hopProgress * Math.PI) : 0;

  // Breathing micro-motion + locomotion vertical bounce (slower deeper breathing during sleep)
  const breath =
    Math.sin(elapsed * 2.4) * 0.012 * awakeFactor +
    Math.sin(elapsed * 1.35) * 0.015 * sleep;
  const gaitBob = Math.abs(Math.sin(state.gaitPhase)) * (0.042 + 0.036 * trotBlend) * moveFactor * awakeFactor;
  const bodyBobY = breath + gaitBob - sit * 0.14 - sleep * 0.30 + state.hopOffset;

  // Spine pitch: tilts upward cleanly when sitting, settles level & snug when sleeping
  const hopPitch = state.activity === 'hop' ? -Math.cos(state.hopProgress * Math.PI) * 0.34 : 0;
  const gaitPitch = Math.sin(state.gaitPhase * 2) * (0.035 + 0.03 * trotBlend) * moveFactor * awakeFactor;
  const bodyPitchX = (-sit * 0.42 + headDown * 0.14 + gaitPitch + hopPitch) * awakeFactor + sleep * 0.04;
  const bodyRollZ = Math.sin(state.gaitPhase) * 0.045 * moveFactor * awakeFactor + sleep * 0.08;

  // Quadruped leg phasing:
  // - Trot: diagonal pairs (FL & BR at phase 0, FR & BL at phase PI)
  // - Walk: 4-beat lateral sequence (BL -> FL -> BR -> FR)
  const pFL = state.gaitPhase;
  const pFR = state.gaitPhase + Math.PI;
  const pBR = state.gaitPhase + (1 - trotBlend) * (Math.PI * 0.5);
  const pBL = state.gaitPhase + Math.PI + (1 - trotBlend) * (Math.PI * 0.5);

  const strideAmp = (0.44 + 0.24 * trotBlend) * moveFactor * awakeFactor;
  const kneeAmp = (0.42 + 0.28 * trotBlend) * moveFactor * awakeFactor;

  const legUpper = (phase: number) => Math.sin(phase) * strideAmp;
  const legLower = (phase: number) => Math.max(0, -Math.cos(phase)) * kneeAmp;

  // Blend locomotion gait with sitting tuck, playful hop tuck, and cozy sleeping leg fold
  const frontLeftUpperX =
    (legUpper(pFL) * (1 - sit) + sit * 0.36 - hop * 0.52) * awakeFactor - sleep * 1.28;
  const frontLeftLowerX =
    (legLower(pFL) * (1 - sit) + hop * 0.65) * awakeFactor - sleep * 0.14;
  const frontRightUpperX =
    (legUpper(pFR) * (1 - sit) + sit * 0.36 - hop * 0.48) * awakeFactor - sleep * 1.24;
  const frontRightLowerX =
    (legLower(pFR) * (1 - sit) + hop * 0.62) * awakeFactor - sleep * 0.16;

  const backLeftUpperX =
    (legUpper(pBL) * (1 - sit) - sit * 0.92 + hop * 0.55) * awakeFactor - sleep * 1.26;
  const backLeftLowerX =
    (legLower(pBL) * (1 - sit) + sit * 1.48 + hop * 0.45) * awakeFactor + sleep * 2.18;
  const backRightUpperX =
    (legUpper(pBR) * (1 - sit) - sit * 0.92 + hop * 0.52) * awakeFactor - sleep * 1.24;
  const backRightLowerX =
    (legLower(pBR) * (1 - sit) + sit * 1.48 + hop * 0.42) * awakeFactor + sleep * 2.15;

  // Head & neck curiosity (curls warmly onto paws during midday sleep)
  const surveyLookYaw =
    state.activity === 'survey' || state.activity === 'sit'
      ? Math.sin(elapsed * 0.95) * 0.42 + Math.sin(elapsed * 2.1) * 0.10
      : Math.sin(elapsed * 0.7) * 0.10;
  const surveyTiltZ =
    state.activity === 'survey' || state.activity === 'sit'
      ? Math.sin(elapsed * 0.95 + 0.5) * 0.18
      : 0;
  const sniffBob =
    state.activity === 'sniff'
      ? Math.sin(elapsed * 9.0) * 0.08
      : state.activity === 'drink'
        ? Math.sin(elapsed * 6.4) * 0.11
        : 0;

  const neckPitchX = (sit * 0.30 + headDown * 0.58 + sniffBob * 0.45 - hop * 0.16) * awakeFactor + sleep * 0.44;
  const neckYawY = surveyLookYaw * 0.45 * awakeFactor + sleep * 0.50;
  const headPitchX = (sit * 0.08 + headDown * 0.36 + sniffBob - hop * 0.12) * awakeFactor + sleep * 0.24;
  const headYawY = surveyLookYaw * 0.55 * awakeFactor + sleep * 0.62;
  const headRollZ = surveyTiltZ * awakeFactor + sleep * 0.22;

  // Expressive independent ear swivels (relaxed backward & soft during sleep)
  const earTwitchCycle = Math.pow(Math.max(0, Math.sin(elapsed * 1.9 + 0.4)), 14) * awakeFactor;
  const earAlert = (state.excitement * 0.18 + hop * 0.18) * awakeFactor;
  const earLeftPitchX = (-earAlert + earTwitchCycle * 0.22 + Math.sin(elapsed * 1.1) * 0.05) * awakeFactor - sleep * 0.26;
  const earRightPitchX = (-earAlert + Math.sin(elapsed * 1.35 + 1.4) * 0.06) * awakeFactor - sleep * 0.28;
  const earLeftRollZ = (0.14 + earTwitchCycle * 0.16) * awakeFactor + sleep * 0.34;
  const earRightRollZ = (-0.14 - Math.sin(elapsed * 1.2 + 0.7) * 0.06) * awakeFactor - sleep * 0.34;

  // Periodic natural eye blink (~every 4.2s) -> softly closed slits when napping
  const blinkPhase = (elapsed * 0.24 + 0.17) % 1;
  const blinkWave = blinkPhase > 0.94 ? Math.sin(((blinkPhase - 0.94) / 0.06) * Math.PI) : 0;
  const awakeEye = Math.max(0.12, 1 - blinkWave * 0.88);
  const eyeScaleY = awakeEye * awakeFactor + 0.08 * sleep;

  // 3-segment bushy tail: lively wave when awake, curled warmly around flank toward nose when sleeping!
  const wagFreq = 2.6 + moveFactor * 2.2 + state.excitement * 4.4;
  const wagAmp =
    (0.18 + moveFactor * 0.14 + sit * 0.14 + state.excitement * 0.26 + Math.min(0.12, windStrength * 0.05)) *
    awakeFactor;
  const tailLiftBase = (0.24 + moveFactor * 0.20 - sit * 0.44 + hop * 0.34) * awakeFactor - sleep * 0.18;

  const tailSeg1PitchX = tailLiftBase + Math.sin(elapsed * 2.1) * 0.05 * awakeFactor;
  const tailSeg1YawY = Math.sin(elapsed * wagFreq) * wagAmp - sleep * 0.96;

  const tailSeg2PitchX = (0.12 - sit * 0.10 + Math.sin(elapsed * 2.1 - 0.75) * 0.06) * awakeFactor - sleep * 0.04;
  const tailSeg2YawY = Math.sin(elapsed * wagFreq - 0.85) * wagAmp * 1.25 - sleep * 1.06;

  const tailSeg3PitchX = (0.08 + Math.sin(elapsed * 2.1 - 1.5) * 0.07) * awakeFactor;
  const tailSeg3YawY = Math.sin(elapsed * wagFreq - 1.7) * wagAmp * 1.45 - sleep * 0.94;

  return {
    bodyBobY,
    bodyPitchX,
    bodyRollZ,
    neckPitchX,
    neckYawY,
    headPitchX,
    headYawY,
    headRollZ,
    earLeftPitchX,
    earLeftRollZ,
    earRightPitchX,
    earRightRollZ,
    eyeScaleY,
    frontLeftUpperX,
    frontLeftLowerX,
    frontRightUpperX,
    frontRightLowerX,
    backLeftUpperX,
    backLeftLowerX,
    backRightUpperX,
    backRightLowerX,
    tailSeg1PitchX,
    tailSeg1YawY,
    tailSeg2PitchX,
    tailSeg2YawY,
    tailSeg3PitchX,
    tailSeg3YawY,
  };
}
