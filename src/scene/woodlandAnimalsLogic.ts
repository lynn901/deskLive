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

// Shared default tree-trunk obstacles so woodland animals steer gracefully around trunks
const DEFAULT_MEADOW_TREE_OBSTACLES: ReadonlyArray<AnimalObstacle> = [
  { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z, radius: 1.55 },
  { x: HERO_LANDMARKS.signatureCypress.x, z: HERO_LANDMARKS.signatureCypress.z, radius: 1.55 },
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

// ============================================================================
// 1. LITTLE SPOTTED DEER / FAWN (小鹿)
// ============================================================================

export type DeerActivity = 'idle' | 'walk' | 'canter' | 'graze' | 'drink' | 'alert' | 'leap' | 'sleep';

export interface DeerState {
  x: number;
  z: number;
  /** Heading in radians where 0 = +Z, +PI/2 = +X. */
  yaw: number;
  speed: number;
  activity: DeerActivity;
  stateTimer: number;
  stateDuration: number;
  gaitPhase: number;
  targetX: number;
  targetZ: number;
  /** Vertical leap offset in meters (>= 0) during graceful bounding leaps. */
  leapOffset: number;
  leapProgress: number;
  /** Smoothly blended grazing/drinking neck-down weight [0..1]. */
  grazeBlend: number;
  /** Smoothly blended nighttime bedded sleep posture weight [0..1]. */
  sleepBlend?: number;
  /** Temporary wake timer (seconds) when user clicks the sleeping deer at night. */
  wakeTimer?: number;
  /** Bounded timer while walking home to the woodland fern & moss bed at night. */
  homingTimer?: number;
  /** Alertness [0..1] raising head & swiveling ears toward stimuli. */
  alertness: number;
  rngState: number;
  detourSign: number;
  detourTimer: number;
  navAnchorX: number;
  navAnchorZ: number;
  navProgressTimer: number;
  bestGoalDist?: number;
  orbitTimer?: number;
  stuckRecoveries: number;
}

export interface DeerWorldContext {
  weather: WeatherType;
  windStrength: number;
  pondExtent: number;
  /** Optional time of day (defaults to 'day'). Deer are diurnal and bed down to sleep at night. */
  timeOfDay?: TimeOfDay;
  appleSpots?: ReadonlyArray<Vec2>;
  obstacles?: ReadonlyArray<AnimalObstacle>;
  /** Optional sheltered woodland moss & fern bedding hollow where the deer sleeps at night. */
  bedSpot?: { x: number; z: number; yaw: number };
}

export interface DeerPoseAngles {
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
  frontLeftUpperX: number;
  frontLeftLowerX: number;
  frontRightUpperX: number;
  frontRightLowerX: number;
  backLeftUpperX: number;
  backLeftLowerX: number;
  backRightUpperX: number;
  backRightLowerX: number;
  tailPitchX: number;
  tailYawY: number;
}

export const DEER_HOME_POS: Vec2 = { x: 10.6, z: 7.2 };

export const DEER_ROAM_BOUNDS = ANIMAL_ROAM_BOUNDS;

export function isValidDeerPosition(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): boolean {
  if (
    x < DEER_ROAM_BOUNDS.minX ||
    x > DEER_ROAM_BOUNDS.maxX ||
    z < DEER_ROAM_BOUNDS.minZ ||
    z > DEER_ROAM_BOUNDS.maxZ
  ) {
    return false;
  }
  const pondInfo = pondDistanceInfo(x, z);
  const safePondMargin = Math.max(1.18, pondExtent * 1.16);
  if (pondInfo.normalizedDist < safePondMargin) {
    return false;
  }
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const minClear = obs.radius + 0.15;
    const dx = x - obs.x;
    const dz = z - obs.z;
    if (Math.abs(dx) >= minClear || Math.abs(dz) >= minClear) continue;
    if (dx * dx + dz * dz < minClear * minClear) {
      return false;
    }
  }
  return Number.isFinite(groundHeightAt(x, z));
}

function buildDeerNavProfile(pondExtent: number): NavProfile {
  return {
    obstaclePadding: 0.15,
    steerClearance: 0.85,
    pondHardMargin: Math.max(1.20, pondExtent * 1.18),
    pondSteerMargin: Math.max(1.48, pondExtent * 1.42),
    lookaheadDist: 5.2,
    bounds: DEER_ROAM_BOUNDS,
  };
}

export function clampDeerToSafeMeadow(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): Vec2 {
  const safeNorm = Math.max(1.20, pondExtent * 1.18);
  return resolveSafeAnimalPosition(x, z, 0.15, safeNorm, DEER_ROAM_BOUNDS, obstacles);
}

export function pickDeerDrinkingSpot(
  randVal: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): Vec2 {
  // North / northwest gentle grassy bank so the deer poses nicely overlooking the water
  const theta = Math.PI * (-0.72 + randVal * 0.56);
  const safeNorm = Math.max(1.24, pondExtent * 1.20);
  const r = pondRadiusAtAngle(theta) * safeNorm;
  const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
  return clampDeerToSafeMeadow(pt.x, pt.z, pondExtent, obstacles);
}

export function createInitialDeerState(seed = 4088): DeerState {
  const start = clampDeerToSafeMeadow(DEER_HOME_POS.x, DEER_HOME_POS.z, 1.0);
  return {
    x: start.x,
    z: start.z,
    // Three-quarter profile facing slightly left toward the sunlit clearing & pond
    yaw: -0.72,
    speed: 0,
    activity: 'alert',
    stateTimer: 0,
    stateDuration: 3.1,
    gaitPhase: 0,
    targetX: start.x - 2.2,
    targetZ: start.z + 1.2,
    leapOffset: 0,
    leapProgress: 0,
    grazeBlend: 0,
    sleepBlend: 0,
    wakeTimer: 0,
    alertness: 0.35,
    rngState: (seed >>> 0) || 1,
    detourSign: 0,
    detourTimer: 0,
    navAnchorX: start.x,
    navAnchorZ: start.z,
    navProgressTimer: 0,
    stuckRecoveries: 0,
  };
}

function pickDeerWaypoint(
  state: DeerState,
  pondExtent: number,
  appleSpots?: ReadonlyArray<Vec2>,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): Vec2 {
  if (appleSpots && appleSpots.length > 0 && nextRand(state) < 0.20) {
    const pick = appleSpots[Math.floor(nextRand(state) * appleSpots.length) % appleSpots.length];
    const safe = clampDeerToSafeMeadow(
      pick.x + (nextRand(state) - 0.5) * 1.0,
      pick.z + 0.8,
      pondExtent,
      obstacles,
    );
    if (Math.hypot(safe.x - state.x, safe.z - state.z) > 1.5) {
      return safe;
    }
  }

  const width = DEER_ROAM_BOUNDS.maxX - DEER_ROAM_BOUNDS.minX - 4.0;
  const depth = DEER_ROAM_BOUNDS.maxZ - DEER_ROAM_BOUNDS.minZ - 4.0;
  const preferLongExcursion = nextRand(state) < 0.56;

  for (let i = 0; i < 24; i++) {
    let cx: number;
    let cz: number;
    if (preferLongExcursion && i < 14) {
      cx = DEER_ROAM_BOUNDS.minX + 2.0 + nextRand(state) * width;
      cz = DEER_ROAM_BOUNDS.minZ + 2.0 + nextRand(state) * depth;
    } else {
      const angle = nextRand(state) * Math.PI * 2;
      const radius = 6.5 + nextRand(state) * 24.0;
      cx = Math.max(
        DEER_ROAM_BOUNDS.minX + 1.5,
        Math.min(DEER_ROAM_BOUNDS.maxX - 1.5, state.x + Math.cos(angle) * radius),
      );
      cz = Math.max(
        DEER_ROAM_BOUNDS.minZ + 1.5,
        Math.min(DEER_ROAM_BOUNDS.maxZ - 1.5, state.z + Math.sin(angle) * radius),
      );
    }
    const dist = Math.hypot(cx - state.x, cz - state.z);
    if (dist >= 4.5 && dist <= 62.0 && isValidDeerPosition(cx, cz, pondExtent, obstacles)) {
      return { x: cx, z: cz };
    }
  }

  const angle = nextRand(state) * Math.PI * 2;
  return clampDeerToSafeMeadow(
    state.x + Math.cos(angle) * 12.0,
    state.z + Math.sin(angle) * 12.0,
    pondExtent,
    obstacles,
  );
}

export function triggerDeerInterest(
  prev: DeerState,
  targetX: number,
  targetZ: number,
  clickedDirectly: boolean,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): DeerState {
  const next: DeerState = { ...prev };
  next.alertness = 1.0;

  if (clickedDirectly) {
    next.wakeTimer = 6.5;
    next.activity = 'leap';
    next.stateTimer = 0;
    next.stateDuration = 0.82;
    next.leapProgress = 0;
    next.leapOffset = 0;
    next.speed = 0.65;
    return next;
  }

  // Terrain clicks don't disturb a soundly sleeping deer unless clicked very close
  if (next.activity === 'sleep') {
    const clickDist = Math.hypot(targetX - next.x, targetZ - next.z);
    if (clickDist > 5.5) return next;
    next.wakeTimer = 5.5;
  }

  const safe = clampDeerToSafeMeadow(targetX, targetZ, pondExtent, obstacles);
  const dist = Math.hypot(safe.x - next.x, safe.z - next.z);
  if (dist > 1.8) {
    next.targetX = safe.x;
    next.targetZ = safe.z;
    next.activity = dist > 5.8 ? 'canter' : 'walk';
    next.stateTimer = 0;
    next.stateDuration = Math.min(38.0, 2.5 + dist * 0.90);
    next.detourSign = 0;
    next.detourTimer = 0;
    next.navAnchorX = next.x;
    next.navAnchorZ = next.z;
    next.navProgressTimer = 0;
    next.bestGoalDist = dist;
    next.orbitTimer = 0;
    next.stuckRecoveries = 0;
  } else {
    next.activity = 'alert';
    next.stateTimer = 0;
    next.stateDuration = 2.8;
  }
  return next;
}

export function stepDeerBehavior(
  prev: DeerState,
  dt: number,
  ctx: DeerWorldContext,
): DeerState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  const next: DeerState = { ...prev };
  const pondExtent = Math.max(0.7, ctx.pondExtent || 1.0);
  const obstacles = ctx.obstacles ?? DEFAULT_MEADOW_TREE_OBSTACLES;

  next.stateTimer += safeDt;
  next.alertness = Math.max(0, next.alertness - safeDt * 0.22);
  next.wakeTimer = Math.max(0, (next.wakeTimer ?? 0) - safeDt);

  // Diurnal habit: deer bed down serenely to sleep at night (unless briefly woken by click)
  const timeOfDay: TimeOfDay = ctx.timeOfDay ?? 'day';
  const shouldSleep = timeOfDay === 'night' && next.wakeTimer <= 0;

  if (shouldSleep && next.activity !== 'leap') {
    const bed = ctx.bedSpot;
    if (bed) {
      const distToBed = Math.hypot(bed.x - next.x, bed.z - next.z);
      const homingElapsed = next.homingTimer ?? 0;
      if (distToBed > 0.88 && homingElapsed < 45.0 && next.activity !== 'sleep') {
        next.homingTimer = homingElapsed + safeDt;
        next.targetX = bed.x;
        next.targetZ = bed.z;
        if (next.activity !== 'walk' && next.activity !== 'canter') {
          next.activity = distToBed > 4.5 ? 'canter' : 'walk';
          next.stateTimer = 0;
          next.stateDuration = 48.0;
        }
      } else {
        next.homingTimer = 0;
        next.speed = dampValue(next.speed, 0, 4.8, safeDt);
        next.leapOffset = dampValue(next.leapOffset, 0, 10.0, safeDt);
        next.leapProgress = 0;
        if (next.activity !== 'sleep') {
          next.activity = 'sleep';
          next.stateTimer = 0;
          next.stateDuration = 12.0;
        }
        if (distToBed <= 1.35) {
          const yawDiff = wrapAngleRad(bed.yaw - next.yaw);
          next.yaw = wrapAngleRad(next.yaw + yawDiff * Math.min(1, safeDt * 3.2));
        }
        next.grazeBlend = dampValue(next.grazeBlend, 0, 4.0, safeDt);
        next.sleepBlend = dampValue(next.sleepBlend ?? 0, 1, 2.5, safeDt);
        return next;
      }
    } else {
      next.speed = dampValue(next.speed, 0, 4.8, safeDt);
      next.leapOffset = dampValue(next.leapOffset, 0, 10.0, safeDt);
      next.leapProgress = 0;
      if (next.activity !== 'sleep') {
        next.activity = 'sleep';
        next.stateTimer = 0;
        next.stateDuration = 12.0;
      }
      next.grazeBlend = dampValue(next.grazeBlend, 0, 4.0, safeDt);
      next.sleepBlend = dampValue(next.sleepBlend ?? 0, 1, 2.5, safeDt);
      return next;
    }
  } else {
    next.homingTimer = 0;
  }

  if (next.activity === 'sleep' && !shouldSleep) {
    next.activity = 'alert';
    next.stateTimer = 0;
    next.stateDuration = 2.0 + nextRand(next) * 1.4;
  }

  if (next.activity === 'leap') {
    next.leapProgress = Math.min(1, next.stateTimer / Math.max(0.25, next.stateDuration));
    next.leapOffset = Math.sin(next.leapProgress * Math.PI) * 0.82;
    next.speed = dampValue(next.speed, 0.8, 5.0, safeDt);
    next.gaitPhase += safeDt * 8.5;
    const stepX = next.x + Math.sin(next.yaw) * next.speed * safeDt * 0.7;
    const stepZ = next.z + Math.cos(next.yaw) * next.speed * safeDt * 0.7;
    const safePos = clampDeerToSafeMeadow(stepX, stepZ, pondExtent, obstacles);
    next.x = safePos.x;
    next.z = safePos.z;
    if (next.stateTimer >= next.stateDuration) {
      next.leapOffset = 0;
      next.leapProgress = 0;
      next.activity = 'alert';
      next.stateTimer = 0;
      next.stateDuration = 2.2 + nextRand(next) * 1.5;
    }
  } else {
    next.leapOffset = dampValue(next.leapOffset, 0, 10.0, safeDt);
    next.leapProgress = 0;
  }

  const isMoving = next.activity === 'walk' || next.activity === 'canter';
  if (isMoving) {
    const dx = next.targetX - next.x;
    const dz = next.targetZ - next.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.65 || next.stateTimer >= next.stateDuration) {
      const pondInfo = pondDistanceInfo(next.x, next.z);
      const nearPond = pondInfo.normalizedDist < Math.max(1.52, pondExtent * 1.42);
      const r = nextRand(next);
      if (nearPond && r < 0.74) {
        next.activity = 'drink';
        next.stateTimer = 0;
        next.stateDuration = 3.6 + nextRand(next) * 2.4;
      } else if (r < 0.55) {
        next.activity = 'graze';
        next.stateTimer = 0;
        next.stateDuration = 4.0 + nextRand(next) * 2.8;
      } else if (r < 0.82) {
        next.activity = 'alert';
        next.stateTimer = 0;
        next.stateDuration = 2.5 + nextRand(next) * 1.6;
      } else {
        next.activity = 'idle';
        next.stateTimer = 0;
        next.stateDuration = 2.4 + nextRand(next) * 1.8;
      }
    } else {
      const navProfile = buildDeerNavProfile(pondExtent);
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
      const baseTurnRate = next.activity === 'canter' ? 3.7 : 2.8;
      const turnRate = Math.abs(yawDiff) > 0.85 || steer.isDetouring ? baseTurnRate * 1.45 : baseTurnRate;
      next.yaw = wrapAngleRad(next.yaw + Math.max(-turnRate * safeDt, Math.min(turnRate * safeDt, yawDiff)));

      const weatherScale = ctx.weather === 'rain' || ctx.weather === 'snow' ? 1.12 : 1.0;
      const baseSpeed = next.activity === 'canter' ? 3.25 * weatherScale : 1.44 * weatherScale;
      const slowFactor = Math.min(1, dist / 1.8);
      const alignFactor =
        Math.abs(yawDiff) > 1.35
          ? 0.22
          : Math.max(0.35, Math.cos(Math.min(Math.PI * 0.5, Math.abs(yawDiff))));
      const targetSpeed = baseSpeed * (0.45 + 0.55 * slowFactor) * alignFactor;
      next.speed = dampValue(next.speed, targetSpeed, 5.5, safeDt);

      const stepX = next.x + Math.sin(next.yaw) * next.speed * safeDt;
      const stepZ = next.z + Math.cos(next.yaw) * next.speed * safeDt;
      const safePos = clampDeerToSafeMeadow(stepX, stepZ, pondExtent, obstacles);
      next.x = safePos.x;
      next.z = safePos.z;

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
          5.5,
          22.0,
        );
        const travelDist = Math.hypot(escapeWp.x - next.x, escapeWp.z - next.z);
        next.targetX = escapeWp.x;
        next.targetZ = escapeWp.z;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stateTimer = 0;
        next.stateDuration = Math.min(34.0, Math.max(7.0, travelDist * 0.95 + 3.0));
      }

      const gaitFreq = next.activity === 'canter' ? 3.15 : 2.55;
      next.gaitPhase += next.speed * gaitFreq * safeDt;
    }
  } else if (next.activity !== 'leap') {
    next.speed = dampValue(next.speed, 0, 6.2, safeDt);

    if (next.activity === 'drink') {
      const toPondYaw = Math.atan2(POND_CENTER.x - next.x, POND_CENTER.z - next.z);
      const diff = wrapAngleRad(toPondYaw - next.yaw);
      next.yaw = wrapAngleRad(next.yaw + Math.max(-2.2 * safeDt, Math.min(2.2 * safeDt, diff)));
    }

    if (next.stateTimer >= next.stateDuration) {
      const distToPond = Math.hypot(next.x - POND_CENTER.x, next.z - POND_CENTER.z);
      const drinkChance = distToPond < 28 ? 0.19 : 0.09;
      const roll = nextRand(next);
      if (roll < drinkChance) {
        const drinkPt = pickDeerDrinkingSpot(nextRand(next), pondExtent, obstacles);
        const travelDist = Math.hypot(drinkPt.x - next.x, drinkPt.z - next.z);
        next.targetX = drinkPt.x;
        next.targetZ = drinkPt.z;
        next.activity = travelDist > 5.5 ? 'canter' : 'walk';
        next.stateTimer = 0;
        next.stateDuration = Math.min(36.0, Math.max(7.0, travelDist * 0.68 + 3.0));
        next.detourSign = 0;
        next.detourTimer = 0;
        next.navAnchorX = next.x;
        next.navAnchorZ = next.z;
        next.navProgressTimer = 0;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stuckRecoveries = 0;
      } else if (roll < 0.58) {
        const wp = pickDeerWaypoint(next, pondExtent, ctx.appleSpots, obstacles);
        const travelDist = Math.hypot(wp.x - next.x, wp.z - next.z);
        next.targetX = wp.x;
        next.targetZ = wp.z;
        next.activity = travelDist > 18.0 ? 'canter' : 'walk';
        next.stateTimer = 0;
        const speedEst = next.activity === 'canter' ? 2.9 : 1.35;
        next.stateDuration = Math.min(38.0, Math.max(7.5, (travelDist / speedEst) * 1.45 + 3.0));
        next.detourSign = 0;
        next.detourTimer = 0;
        next.navAnchorX = next.x;
        next.navAnchorZ = next.z;
        next.navProgressTimer = 0;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stuckRecoveries = 0;
      } else if (roll < 0.84) {
        const wp = pickDeerWaypoint(next, pondExtent, ctx.appleSpots, obstacles);
        const travelDist = Math.hypot(wp.x - next.x, wp.z - next.z);
        next.targetX = wp.x;
        next.targetZ = wp.z;
        next.activity = 'canter';
        next.stateTimer = 0;
        next.stateDuration = Math.min(34.0, Math.max(6.5, (travelDist / 2.95) * 1.45 + 2.5));
        next.detourSign = 0;
        next.detourTimer = 0;
        next.navAnchorX = next.x;
        next.navAnchorZ = next.z;
        next.navProgressTimer = 0;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stuckRecoveries = 0;
      } else if (next.activity !== 'graze') {
        next.activity = 'graze';
        next.stateTimer = 0;
        next.stateDuration = 4.0 + nextRand(next) * 2.6;
      } else {
        next.activity = 'alert';
        next.stateTimer = 0;
        next.stateDuration = 2.5 + nextRand(next) * 1.6;
      }
    }
  }

  const targetGraze = next.activity === 'graze' || next.activity === 'drink' ? 1 : 0;
  const targetSleep = next.activity === 'sleep' ? 1 : 0;
  next.grazeBlend = dampValue(next.grazeBlend, targetGraze, 3.8, safeDt);
  next.sleepBlend = dampValue(next.sleepBlend ?? 0, targetSleep, 3.4, safeDt);

  return next;
}

export function computeDeerPose(
  state: DeerState,
  elapsed: number,
  windStrength: number,
): DeerPoseAngles {
  const moveFactor = Math.min(1, state.speed / 1.1);
  const canterBlend = Math.max(0, Math.min(1, (state.speed - 1.55) / 1.0));
  const sleep = state.sleepBlend ?? 0;
  const awake = Math.max(0, 1 - sleep);
  const graze = state.grazeBlend * awake;
  const leap = state.activity === 'leap' ? Math.sin(state.leapProgress * Math.PI) : 0;

  const breath =
    Math.sin(elapsed * 2.0 + 0.7) * 0.011 * awake +
    Math.sin(elapsed * 1.2 + 0.7) * 0.016 * sleep;
  const gaitBob = Math.abs(Math.sin(state.gaitPhase)) * (0.044 + 0.055 * canterBlend) * moveFactor * awake;
  // Bedded deer lowers smoothly onto folded legs so belly rests snugly on the meadow grass
  const bodyBobY = breath + gaitBob + state.leapOffset - sleep * 0.50;

  const leapPitch = state.activity === 'leap' ? -Math.cos(state.leapProgress * Math.PI) * 0.38 : 0;
  const gaitPitch = Math.sin(state.gaitPhase * 2) * (0.032 + 0.055 * canterBlend) * moveFactor * awake;
  const bodyPitchX = (graze * 0.16 + gaitPitch + leapPitch) * awake + sleep * 0.06;
  const bodyRollZ = Math.sin(state.gaitPhase) * 0.036 * moveFactor * awake + sleep * 0.05;

  // Authentic 4-beat deer walk transitioning smoothly into bounding canter (or neatly tucked under when bedded)
  const pFL = state.gaitPhase;
  const pFR = state.gaitPhase + Math.PI * (1 - 0.65 * canterBlend);
  const pBR = state.gaitPhase + Math.PI * (0.5 + 0.42 * canterBlend);
  const pBL = state.gaitPhase + Math.PI * (1.5 - 0.35 * canterBlend);

  const strideAmp = (0.42 + 0.28 * canterBlend) * moveFactor * awake;
  const kneeAmp = (0.48 + 0.34 * canterBlend) * moveFactor * awake;
  const legUpper = (p: number) => Math.sin(p) * strideAmp;
  const legLower = (p: number) => Math.max(0, -Math.cos(p)) * kneeAmp;

  const frontLeftUpperX = (legUpper(pFL) - leap * 0.72 + graze * 0.10) * awake - sleep * 1.32;
  const frontLeftLowerX = (legLower(pFL) + leap * 1.15) * awake + sleep * 2.45;
  const frontRightUpperX = (legUpper(pFR) - leap * 0.66 - graze * 0.08) * awake - sleep * 1.28;
  const frontRightLowerX = (legLower(pFR) + leap * 1.08) * awake + sleep * 2.42;

  const backLeftUpperX = (legUpper(pBL) + leap * 0.68) * awake - sleep * 1.28;
  const backLeftLowerX = (legLower(pBL) + leap * 0.52) * awake + sleep * 2.38;
  const backRightUpperX = (legUpper(pBR) + leap * 0.64) * awake - sleep * 1.25;
  const backRightLowerX = (legLower(pBR) + leap * 0.48) * awake + sleep * 2.35;

  // Long graceful neck dipping to graze or curving peacefully downward when bedded asleep
  const scanYaw =
    state.activity === 'alert' || state.activity === 'idle'
      ? Math.sin(elapsed * 0.78 + 0.3) * 0.38 + Math.sin(elapsed * 1.7) * 0.08
      : Math.sin(elapsed * 0.6) * 0.09;
  const nibbleBob =
    state.activity === 'graze'
      ? Math.sin(elapsed * 7.2) * 0.075
      : state.activity === 'drink'
        ? Math.sin(elapsed * 5.2) * 0.06
        : 0;

  const neckPitchX = (graze * 1.22 + nibbleBob * 0.4 - leap * 0.24 - state.alertness * 0.08) * awake + sleep * 0.54;
  const neckYawY = scanYaw * 0.46 * awake + sleep * 0.38;
  const headPitchX = (-graze * 0.28 + nibbleBob + leap * 0.14) * awake - sleep * 0.18;
  const headYawY = scanYaw * 0.54 * awake + sleep * 0.42;
  const headRollZ = (state.activity === 'alert' ? Math.sin(elapsed * 0.85) * 0.12 : 0) * awake + sleep * 0.14;

  // Expressive large leaf-shaped deer ears (softly relaxed outward during sleep)
  const earFlick = Math.pow(Math.max(0, Math.sin(elapsed * 1.65 + 1.1)), 16) * awake;
  const earLeftPitchX = (-state.alertness * 0.18 + earFlick * 0.25 + Math.sin(elapsed * 0.9) * 0.05) * awake - sleep * 0.22;
  const earRightPitchX = (-state.alertness * 0.18 + Math.sin(elapsed * 1.1 + 1.8) * 0.06) * awake - sleep * 0.22;
  const earLeftRollZ = (0.36 + earFlick * 0.14) * awake + sleep * 0.62;
  const earRightRollZ = (-0.36 - Math.sin(elapsed * 1.0 + 0.5) * 0.07) * awake - sleep * 0.62;

  // Periodic natural eye blink -> softly closed during nighttime sleep
  const blinkPhase = (elapsed * 0.21 + 0.52) % 1;
  const blinkWave = blinkPhase > 0.94 ? Math.sin(((blinkPhase - 0.94) / 0.06) * Math.PI) : 0;
  const awakeEye = Math.max(0.12, 1 - blinkWave * 0.88);
  const eyeScaleY = awakeEye * awake + 0.08 * sleep;

  // Cute white-flag deer bobtail: rests calmly down when asleep
  const tailFlick = Math.pow(Math.max(0, Math.sin(elapsed * 2.8)), 10) * awake;
  const tailPitchX = (0.18 + leap * 0.85 + state.alertness * 0.45 + tailFlick * 0.35) * awake - sleep * 0.16;
  const tailYawY =
    Math.sin(elapsed * (3.4 + moveFactor * 2.5)) *
    (0.16 + tailFlick * 0.35 + Math.min(0.1, windStrength * 0.04)) *
    awake;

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
    tailPitchX,
    tailYawY,
  };
}

// ============================================================================
// 2. FLUFFY MEADOW RABBITS (兔子)
// ============================================================================

export type RabbitActivity = 'idle' | 'hop' | 'forage' | 'periscope' | 'startle' | 'sleep';
export type RabbitCoatVariant = 'white' | 'fawn';

export interface RabbitState {
  id: number;
  variant: RabbitCoatVariant;
  x: number;
  z: number;
  yaw: number;
  activity: RabbitActivity;
  stateTimer: number;
  stateDuration: number;
  /** Periodic single-hop phase [0..1] driving rhythmic bunny bounds. */
  hopPhase: number;
  /** Vertical airborne hop height in meters (>= 0). */
  hopOffset: number;
  targetX: number;
  targetZ: number;
  /** Smoothly blended upright periscope posture [0..1] (sitting tall on haunches). */
  periscopeBlend: number;
  /** Smoothly blended nose-down clover foraging posture [0..1]. */
  forageBlend: number;
  /** Smoothly blended cozy sleeping bunny-loaf posture [0..1]. */
  sleepBlend?: number;
  /** Temporary wake timer (seconds) when clicked while asleep at night. */
  wakeTimer?: number;
  /** Bounded timer while hopping back to the meadow rabbit warren entrance at night. */
  homingTimer?: number;
  /** Excitement [0..1] boosting nose twitch & ear alertness. */
  excitement: number;
  rngState: number;
  detourSign: number;
  detourTimer: number;
  navAnchorX: number;
  navAnchorZ: number;
  navProgressTimer: number;
  bestGoalDist?: number;
  orbitTimer?: number;
  stuckRecoveries: number;
}

export interface RabbitWorldContext {
  weather: WeatherType;
  windStrength: number;
  pondExtent: number;
  /** Optional time of day (defaults to 'day'). Rabbits tuck into cozy sleeping bunny-loaves at night. */
  timeOfDay?: TimeOfDay;
  appleSpots?: ReadonlyArray<Vec2>;
  /** Optional sibling rabbit positions for gentle friendly spacing. */
  peerPositions?: ReadonlyArray<Vec2>;
  obstacles?: ReadonlyArray<AnimalObstacle>;
  /** Optional assigned rabbit warren burrow entrance apron for nighttime sleep. */
  warrenSpot?: { x: number; z: number; yaw: number };
}

export interface RabbitPoseAngles {
  bodyBobY: number;
  bodyPitchX: number;
  headPitchX: number;
  headYawY: number;
  headRollZ: number;
  noseTwitchY: number;
  earLeftPitchX: number;
  earLeftRollZ: number;
  earRightPitchX: number;
  earRightRollZ: number;
  eyeScaleY: number;
  frontLegX: number;
  backLegX: number;
  tailBobX: number;
}

export const RABBIT_HOME_POSITIONS: ReadonlyArray<{ x: number; z: number; yaw: number; variant: RabbitCoatVariant }> = [
  { x: -4.1, z: 10.7, yaw: 0.92, variant: 'white' },
  { x: -2.9, z: 11.3, yaw: -0.68, variant: 'fawn' },
];

export const RABBIT_ROAM_BOUNDS = ANIMAL_ROAM_BOUNDS;

export function isValidRabbitPosition(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): boolean {
  if (
    x < RABBIT_ROAM_BOUNDS.minX ||
    x > RABBIT_ROAM_BOUNDS.maxX ||
    z < RABBIT_ROAM_BOUNDS.minZ ||
    z > RABBIT_ROAM_BOUNDS.maxZ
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
    const minClear = Math.max(0.45, obs.radius - 0.15);
    const dx = x - obs.x;
    const dz = z - obs.z;
    if (Math.abs(dx) >= minClear || Math.abs(dz) >= minClear) continue;
    if (dx * dx + dz * dz < minClear * minClear) {
      return false;
    }
  }
  return Number.isFinite(groundHeightAt(x, z));
}

function buildRabbitNavProfile(pondExtent: number): NavProfile {
  return {
    obstaclePadding: -0.1,
    steerClearance: 0.56,
    pondHardMargin: Math.max(1.18, pondExtent * 1.16),
    pondSteerMargin: Math.max(1.42, pondExtent * 1.36),
    lookaheadDist: 3.8,
    bounds: RABBIT_ROAM_BOUNDS,
  };
}

export function clampRabbitToSafeMeadow(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): Vec2 {
  const safeNorm = Math.max(1.18, pondExtent * 1.16);
  return resolveSafeAnimalPosition(x, z, -0.1, safeNorm, RABBIT_ROAM_BOUNDS, obstacles);
}

export function createInitialRabbitStates(seed = 7731): RabbitState[] {
  const activePreset = getActiveTerrainPreset();
  const homes: ReadonlyArray<{ x: number; z: number; yaw: number; variant: RabbitCoatVariant }> =
    activePreset === 'highland'
      ? [
          { x: 1.9, z: 12.6, yaw: -0.78, variant: 'white' },
          { x: 5.8, z: 11.9, yaw: -1.12, variant: 'fawn' },
        ]
      : activePreset === 'plains'
        ? [
            { x: -1.4, z: 12.6, yaw: 0.72, variant: 'white' },
            { x: 4.8, z: 11.8, yaw: -0.95, variant: 'fawn' },
          ]
        : RABBIT_HOME_POSITIONS;
  const activeObstacles: ReadonlyArray<AnimalObstacle> =
    activePreset !== 'valley'
      ? [
          { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z, radius: 1.75 },
          { x: HERO_LANDMARKS.signatureCypress.x, z: HERO_LANDMARKS.signatureCypress.z, radius: 1.55 },
        ]
      : DEFAULT_MEADOW_TREE_OBSTACLES;

  return homes.map((home, idx) => {
    const safe = clampRabbitToSafeMeadow(home.x, home.z, 1.0, activeObstacles);
    return {
      id: idx,
      variant: home.variant,
      x: safe.x,
      z: safe.z,
      yaw: home.yaw,
      activity: idx === 0 ? 'periscope' : 'forage',
      stateTimer: 0,
      stateDuration: 2.8 + idx * 1.1,
      hopPhase: 0,
      hopOffset: 0,
      targetX: safe.x + (idx === 0 ? 2.1 : -1.8),
      targetZ: safe.z + 0.8,
      periscopeBlend: idx === 0 ? 0.85 : 0,
      forageBlend: idx === 1 ? 0.75 : 0,
      sleepBlend: 0,
      wakeTimer: 0,
      excitement: 0.15,
      rngState: ((seed + idx * 1973) >>> 0) || 1,
      detourSign: 0,
      detourTimer: 0,
      navAnchorX: safe.x,
      navAnchorZ: safe.z,
      navProgressTimer: 0,
      stuckRecoveries: 0,
    };
  });
}

function pickRabbitWaypoint(
  state: RabbitState,
  pondExtent: number,
  appleSpots?: ReadonlyArray<Vec2>,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): Vec2 {
  if (appleSpots && appleSpots.length > 0 && nextRand(state) < 0.24) {
    const pick = appleSpots[Math.floor(nextRand(state) * appleSpots.length) % appleSpots.length];
    const safe = clampRabbitToSafeMeadow(
      pick.x + (nextRand(state) - 0.5) * 0.7,
      pick.z + 0.5,
      pondExtent,
      obstacles,
    );
    if (Math.hypot(safe.x - state.x, safe.z - state.z) > 0.9) {
      return safe;
    }
  }

  const width = RABBIT_ROAM_BOUNDS.maxX - RABBIT_ROAM_BOUNDS.minX - 4.0;
  const depth = RABBIT_ROAM_BOUNDS.maxZ - RABBIT_ROAM_BOUNDS.minZ - 4.0;
  const preferBroadRoam = nextRand(state) < 0.45;

  for (let i = 0; i < 24; i++) {
    let cx: number;
    let cz: number;
    if (preferBroadRoam && i < 14) {
      cx = RABBIT_ROAM_BOUNDS.minX + 2.0 + nextRand(state) * width;
      cz = RABBIT_ROAM_BOUNDS.minZ + 2.0 + nextRand(state) * depth;
    } else {
      const angle = nextRand(state) * Math.PI * 2;
      const radius = 3.5 + nextRand(state) * 16.5;
      cx = Math.max(
        RABBIT_ROAM_BOUNDS.minX + 1.5,
        Math.min(RABBIT_ROAM_BOUNDS.maxX - 1.5, state.x + Math.cos(angle) * radius),
      );
      cz = Math.max(
        RABBIT_ROAM_BOUNDS.minZ + 1.5,
        Math.min(RABBIT_ROAM_BOUNDS.maxZ - 1.5, state.z + Math.sin(angle) * radius),
      );
    }

    const dist = Math.hypot(cx - state.x, cz - state.z);
    if (dist >= 2.5 && dist <= 40.0 && isValidRabbitPosition(cx, cz, pondExtent, obstacles)) {
      return { x: cx, z: cz };
    }
  }

  const angle = nextRand(state) * Math.PI * 2;
  return clampRabbitToSafeMeadow(
    state.x + Math.cos(angle) * 8.0,
    state.z + Math.sin(angle) * 8.0,
    pondExtent,
    obstacles,
  );
}

export function triggerRabbitInterest(
  prev: RabbitState,
  targetX: number,
  targetZ: number,
  clickedDirectly: boolean,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_MEADOW_TREE_OBSTACLES,
): RabbitState {
  const next: RabbitState = { ...prev };
  next.excitement = 1.0;

  if (clickedDirectly) {
    // Joyful bunny binky hop straight up!
    next.wakeTimer = 5.5;
    next.activity = 'startle';
    next.stateTimer = 0;
    next.stateDuration = 0.64;
    next.hopPhase = 0;
    next.hopOffset = 0;
    return next;
  }

  if (next.activity === 'sleep') {
    const clickDist = Math.hypot(targetX - next.x, targetZ - next.z);
    if (clickDist > 4.5) return next;
    next.wakeTimer = 5.0;
  }

  const safe = clampRabbitToSafeMeadow(targetX, targetZ, pondExtent, obstacles);
  const dist = Math.hypot(safe.x - next.x, safe.z - next.z);
  if (dist > 1.1) {
    next.targetX = safe.x;
    next.targetZ = safe.z;
    next.activity = 'hop';
    next.stateTimer = 0;
    next.stateDuration = Math.min(30.0, 2.2 + dist * 1.05);
    next.hopPhase = 0;
    next.detourSign = 0;
    next.detourTimer = 0;
    next.navAnchorX = next.x;
    next.navAnchorZ = next.z;
    next.navProgressTimer = 0;
    next.bestGoalDist = dist;
    next.orbitTimer = 0;
    next.stuckRecoveries = 0;
  } else {
    next.activity = 'periscope';
    next.stateTimer = 0;
    next.stateDuration = 2.6;
  }
  return next;
}

export function stepRabbitBehavior(
  prev: RabbitState,
  dt: number,
  ctx: RabbitWorldContext,
): RabbitState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  const next: RabbitState = { ...prev };
  const pondExtent = Math.max(0.7, ctx.pondExtent || 1.0);
  const obstacles = ctx.obstacles ?? DEFAULT_MEADOW_TREE_OBSTACLES;

  next.stateTimer += safeDt;
  next.excitement = Math.max(0, next.excitement - safeDt * 0.28);
  next.wakeTimer = Math.max(0, (next.wakeTimer ?? 0) - safeDt);

  // Diurnal habit: rabbits finish any active mid-air hop and tuck into cozy sleeping bunny-loaves at night
  const timeOfDay: TimeOfDay = ctx.timeOfDay ?? 'day';
  const shouldSleep = timeOfDay === 'night' && next.wakeTimer <= 0;
  const onGroundForSleep = next.activity !== 'hop' || next.hopPhase >= 0.72 || next.hopPhase <= 0.06;

  if (shouldSleep && next.activity !== 'startle') {
    const warren = ctx.warrenSpot;
    if (warren) {
      const distToWarren = Math.hypot(warren.x - next.x, warren.z - next.z);
      const homingElapsed = next.homingTimer ?? 0;
      if (distToWarren > 0.72 && homingElapsed < 42.0 && next.activity !== 'sleep') {
        next.homingTimer = homingElapsed + safeDt;
        next.targetX = warren.x;
        next.targetZ = warren.z;
        if (next.activity !== 'hop') {
          next.activity = 'hop';
          next.stateTimer = 0;
          next.stateDuration = 46.0;
          next.hopPhase = 0;
        }
      } else if (onGroundForSleep) {
        next.homingTimer = 0;
        next.hopOffset = dampValue(next.hopOffset, 0, 14.0, safeDt);
        next.hopPhase = 0;
        if (next.activity !== 'sleep') {
          next.activity = 'sleep';
          next.stateTimer = 0;
          next.stateDuration = 12.0;
        }
        if (distToWarren <= 1.2) {
          const yawDiff = wrapAngleRad(warren.yaw - next.yaw);
          next.yaw = wrapAngleRad(next.yaw + yawDiff * Math.min(1, safeDt * 3.8));
        }
        next.periscopeBlend = dampValue(next.periscopeBlend, 0, 4.5, safeDt);
        next.forageBlend = dampValue(next.forageBlend, 0, 4.5, safeDt);
        next.sleepBlend = dampValue(next.sleepBlend ?? 0, 1, 2.8, safeDt);
        return next;
      }
    } else if (onGroundForSleep) {
      next.hopOffset = dampValue(next.hopOffset, 0, 14.0, safeDt);
      next.hopPhase = 0;
      if (next.activity !== 'sleep') {
        next.activity = 'sleep';
        next.stateTimer = 0;
        next.stateDuration = 12.0;
      }
      next.periscopeBlend = dampValue(next.periscopeBlend, 0, 4.5, safeDt);
      next.forageBlend = dampValue(next.forageBlend, 0, 4.5, safeDt);
      next.sleepBlend = dampValue(next.sleepBlend ?? 0, 1, 2.8, safeDt);
      return next;
    }
  } else {
    next.homingTimer = 0;
  }

  if (next.activity === 'sleep' && !shouldSleep) {
    next.activity = 'periscope';
    next.stateTimer = 0;
    next.stateDuration = 1.8 + nextRand(next) * 1.4;
  }

  if (next.activity === 'startle') {
    const progress = Math.min(1, next.stateTimer / Math.max(0.2, next.stateDuration));
    next.hopPhase = progress;
    next.hopOffset = Math.sin(progress * Math.PI) * 0.58;
    // Playful tiny spin-binky on direct click
    next.yaw = wrapAngleRad(next.yaw + safeDt * 2.2);
    if (next.stateTimer >= next.stateDuration) {
      next.hopOffset = 0;
      next.hopPhase = 0;
      next.activity = 'periscope';
      next.stateTimer = 0;
      next.stateDuration = 2.0 + nextRand(next) * 1.4;
    }
  } else if (next.activity === 'hop') {
    const dx = next.targetX - next.x;
    const dz = next.targetZ - next.z;
    const dist = Math.hypot(dx, dz);

    // Finish hopping cleanly only near the ground of a hop cycle so rabbit doesn't stop mid-air
    const onGroundPause = next.hopPhase >= 0.72 || next.hopPhase <= 0.05;
    if ((dist < 0.45 || next.stateTimer >= next.stateDuration) && onGroundPause) {
      next.hopOffset = 0;
      next.hopPhase = 0;
      const r = nextRand(next);
      if (r < 0.45) {
        next.activity = 'forage';
        next.stateTimer = 0;
        next.stateDuration = 2.8 + nextRand(next) * 2.2;
      } else if (r < 0.80) {
        next.activity = 'periscope';
        next.stateTimer = 0;
        next.stateDuration = 2.4 + nextRand(next) * 1.8;
      } else {
        next.activity = 'idle';
        next.stateTimer = 0;
        next.stateDuration = 2.0 + nextRand(next) * 1.6;
      }
    } else {
      const navProfile = buildRabbitNavProfile(pondExtent);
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
        ctx.peerPositions,
      );
      next.detourSign = steer.detourSign;
      next.detourTimer = steer.detourTimer;

      const yawDiff = wrapAngleRad(steer.desiredYaw - next.yaw);
      const turnRate = Math.abs(yawDiff) > 0.85 || steer.isDetouring ? 7.2 : 5.4;
      next.yaw = wrapAngleRad(next.yaw + Math.max(-turnRate * safeDt, Math.min(turnRate * safeDt, yawDiff)));

      // Authentic rhythmic bunny hop cycle: 0..0.72 airborne bounding arc, 0.72..1.0 brief landing gather
      const hopRate = ctx.weather === 'rain' || ctx.weather === 'snow' ? 2.2 : 1.95;
      next.hopPhase = (next.hopPhase + safeDt * hopRate) % 1;
      const inAir = next.hopPhase < 0.72;
      const airT = inAir ? next.hopPhase / 0.72 : 0;
      next.hopOffset = inAir ? Math.sin(airT * Math.PI) * 0.34 : 0;

      // Forward surge happens primarily while airborne during the hop!
      const alignScale = Math.abs(yawDiff) > 1.35 ? 0.32 : 1.0;
      const hopSpeed = (inAir ? 2.15 * Math.sin(airT * Math.PI) + 0.65 : 0.14) * alignScale;
      const stepX = next.x + Math.sin(next.yaw) * hopSpeed * safeDt;
      const stepZ = next.z + Math.cos(next.yaw) * hopSpeed * safeDt;
      const safePos = clampRabbitToSafeMeadow(stepX, stepZ, pondExtent, obstacles);
      next.x = safePos.x;
      next.z = safePos.z;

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
          3.8,
          14.0,
        );
        const travelDist = Math.hypot(escapeWp.x - next.x, escapeWp.z - next.z);
        next.targetX = escapeWp.x;
        next.targetZ = escapeWp.z;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stateTimer = 0;
        next.stateDuration = Math.min(26.0, Math.max(5.5, travelDist * 1.1 + 2.5));
      }
    }
  } else {
    next.hopOffset = dampValue(next.hopOffset, 0, 14.0, safeDt);
    next.hopPhase = 0;

    if (next.stateTimer >= next.stateDuration) {
      const roll = nextRand(next);
      if (roll < 0.62) {
        const wp = pickRabbitWaypoint(next, pondExtent, ctx.appleSpots, obstacles);
        const travelDist = Math.hypot(wp.x - next.x, wp.z - next.z);
        next.targetX = wp.x;
        next.targetZ = wp.z;
        next.activity = 'hop';
        next.stateTimer = 0;
        next.stateDuration = Math.min(28.0, Math.max(5.5, travelDist * 1.05 + 2.5));
        next.hopPhase = 0;
        next.detourSign = 0;
        next.detourTimer = 0;
        next.navAnchorX = next.x;
        next.navAnchorZ = next.z;
        next.navProgressTimer = 0;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stuckRecoveries = 0;
      } else if (roll < 0.82 && next.activity !== 'periscope') {
        next.activity = 'periscope';
        next.stateTimer = 0;
        next.stateDuration = 2.6 + nextRand(next) * 1.8;
      } else {
        next.activity = 'forage';
        next.stateTimer = 0;
        next.stateDuration = 3.0 + nextRand(next) * 2.0;
      }
    }
  }

  const targetPeriscope = next.activity === 'periscope' ? 1 : 0;
  const targetForage = next.activity === 'forage' ? 1 : 0;
  const targetSleep = next.activity === 'sleep' ? 1 : 0;
  next.periscopeBlend = dampValue(next.periscopeBlend, targetPeriscope, 5.2, safeDt);
  next.forageBlend = dampValue(next.forageBlend, targetForage, 5.5, safeDt);
  next.sleepBlend = dampValue(next.sleepBlend ?? 0, targetSleep, 3.8, safeDt);

  return next;
}

export function computeRabbitPose(
  state: RabbitState,
  elapsed: number,
  windStrength: number,
): RabbitPoseAngles {
  const sleep = state.sleepBlend ?? 0;
  const awake = Math.max(0, 1 - sleep);
  const periscope = state.periscopeBlend * awake;
  const forage = state.forageBlend * awake;
  const inHop = state.activity === 'hop' && state.hopPhase < 0.72;
  const airT = inHop ? state.hopPhase / 0.72 : state.activity === 'startle' ? state.hopPhase : 0;
  const isAirborne = inHop || state.activity === 'startle';

  const breath =
    Math.sin(elapsed * 3.1 + state.id * 1.4) * 0.008 * awake +
    Math.sin(elapsed * 1.55 + state.id * 1.4) * 0.011 * sleep;
  // Tucks warmly down into a round sleeping bunny-loaf on the meadow grass
  const bodyBobY = breath + state.hopOffset + periscope * 0.13 - sleep * 0.075;

  const hopPitch = isAirborne ? -Math.cos(airT * Math.PI) * 0.42 : 0;
  const bodyPitchX = (-periscope * 0.68 + forage * 0.22 + hopPitch) * awake + sleep * 0.08;

  // Nose twitches slow down peacefully when sleeping
  const noseTwitchY =
    Math.sin(elapsed * (11.5 + state.excitement * 6.0) + state.id) * 0.006 * (1 - sleep * 0.85);
  const nibbleBob = state.activity === 'forage' ? Math.sin(elapsed * 10.5 + state.id) * 0.09 : 0;
  const lookYaw =
    state.activity === 'periscope' || state.activity === 'idle'
      ? Math.sin(elapsed * 1.25 + state.id * 2.1) * 0.36
      : Math.sin(elapsed * 0.9 + state.id) * 0.08;

  const headPitchX =
    (periscope * 0.56 + forage * 0.34 + nibbleBob - (isAirborne ? hopPitch * 0.35 : 0)) * awake +
    sleep * 0.24;
  const headYawY = lookYaw * awake + sleep * (state.id === 0 ? 0.14 : -0.14);
  const headRollZ =
    (state.activity === 'periscope' ? Math.sin(elapsed * 1.3 + state.id) * 0.14 : 0) * awake +
    sleep * 0.08;

  // Tall bunny ears fold flat & cozy backward along the spine when sleeping!
  const windEar = Math.min(0.18, windStrength * 0.08) * awake;
  const earBack =
    ((isAirborne ? 0.48 * Math.sin(airT * Math.PI) : 0) + windEar - periscope * 0.22 - state.excitement * 0.20) *
    awake;
  const earTwitch = Math.pow(Math.max(0, Math.sin(elapsed * 2.3 + state.id * 1.9)), 12) * awake;
  const earLeftPitchX = (-0.18 - earBack + earTwitch * 0.16) * awake - sleep * 1.18;
  const earRightPitchX = (-0.22 - earBack + Math.sin(elapsed * 1.4 + state.id) * 0.06) * awake - sleep * 1.22;
  const earLeftRollZ = (0.16 + earTwitch * 0.14) * awake + sleep * 0.24;
  const earRightRollZ = (-0.20 - Math.sin(elapsed * 1.25 + state.id) * 0.06) * awake - sleep * 0.24;

  // Periodic natural blink -> softly closed sleeping eyes
  const blinkPhase = (elapsed * 0.27 + 0.31 * (state.id + 1)) % 1;
  const blinkWave = blinkPhase > 0.94 ? Math.sin(((blinkPhase - 0.94) / 0.06) * Math.PI) : 0;
  const awakeEye = Math.max(0.12, 1 - blinkWave * 0.88);
  const eyeScaleY = awakeEye * awake + 0.08 * sleep;

  // Front paws tuck warmly beneath chin in sleeping loaf
  const frontLegX = isAirborne
    ? -0.58 * Math.sin(airT * Math.PI)
    : periscope * 0.72 + sleep * 0.52;
  const backLegX = isAirborne
    ? 0.78 * Math.sin(airT * Math.PI)
    : -periscope * 0.18;

  const tailBobX =
    ((isAirborne ? 0.32 * Math.sin(airT * Math.PI) : 0) + Math.sin(elapsed * 4.0 + state.id) * 0.06) * awake;

  return {
    bodyBobY,
    bodyPitchX,
    headPitchX,
    headYawY,
    headRollZ,
    noseTwitchY,
    earLeftPitchX,
    earLeftRollZ,
    earRightPitchX,
    earRightRollZ,
    eyeScaleY,
    frontLegX,
    backLegX,
    tailBobX,
  };
}
