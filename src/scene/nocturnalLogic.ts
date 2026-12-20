import {
  ANIMAL_ROAM_BOUNDS,
  HERO_LANDMARKS,
  POND_CENTER,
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

// ============================================================================
// SHARED HELPERS
// ============================================================================

const DEFAULT_NOCTURNAL_OBSTACLES: ReadonlyArray<AnimalObstacle> = [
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function approachAngle(current: number, target: number, maxDelta: number): number {
  const diff = wrapAngleRad(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return wrapAngleRad(current + Math.sign(diff) * maxDelta);
}

function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

// ============================================================================
// 1. WOODLAND OWL (森林猫头鹰) — Nocturnal Rooster & Silent Moonlit Glider
// ============================================================================

export type OwlActivity = 'sleep' | 'perch' | 'scan' | 'hoot' | 'glide' | 'swoop';

export interface OwlPerch {
  x: number;
  y: number;
  z: number;
  /** Stable identifier of the host tree branch so perched owls stay locked through growth & sway. */
  id?: string;
  /** True when this perch sits right beside a sculpted tree-trunk owl hollow (`树洞巢穴`). */
  isHollow?: boolean;
}

export interface OwlState {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  activity: OwlActivity;
  stateTimer: number;
  stateDuration: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  perchId?: string;
  targetPerchId?: string;
  flightStartX: number;
  flightStartY: number;
  flightStartZ: number;
  flightProgress: number;
  flightDuration: number;
  flightArcPeak: number;
  flightLandingActivity: 'sleep' | 'perch' | 'scan' | 'hoot';
  /** True when currently in a swoop's return climb back to a perch. */
  swoopDipDepth: number;
  wingPhase: number;
  hootPhase: number;
  bankAngle: number;
  pitchAngle: number;
  headLookYaw: number;
  headLookTilt: number;
  headLookTimer: number;
  /** Smoothly blended daytime sleep posture [0 = awake .. 1 = sound asleep]. */
  sleepBlend: number;
  /** Temporary wake timer (seconds) triggered if user clicks a sleeping owl during the day. */
  wakeTimer: number;
  scaleFactor: number;
  rngState: number;
}

export interface OwlWorldContext {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  windStrength: number;
  perches?: ReadonlyArray<OwlPerch>;
}

export interface OwlPoseAngles {
  bodyBobY: number;
  bodyPitchX: number;
  bodyRollZ: number;
  puffScale: number;
  headPitchX: number;
  headYawY: number;
  headRollZ: number;
  earTuftPitchX: number;
  wingSpread: number;
  wingFlapZ: number;
  wingSweepY: number;
  tailPitchX: number;
  legTuck: number;
  eyeScaleY: number;
  /** 0 when sleeping/blinking, 1 when wide awake with luminous golden-amber eyes at night. */
  eyeGlow: number;
}

export const OWL_ROAM_BOUNDS = ANIMAL_ROAM_BOUNDS;

function getFallbackOwlPerches(): OwlPerch[] {
  const heroX = HERO_LANDMARKS.loneTree.x + 1.1;
  const heroZ = HERO_LANDMARKS.loneTree.z + 1.3;
  const compX = HERO_LANDMARKS.signatureCypress.x - 1.2;
  const compZ = HERO_LANDMARKS.signatureCypress.z + 1.1;
  return [
    { x: heroX, y: groundHeightAt(heroX, heroZ) + 4.4, z: heroZ },
    { x: -2.6, y: groundHeightAt(-2.6, 6.4) + 3.8, z: 6.4 },
    { x: 5.4, y: groundHeightAt(5.4, 5.2) + 4.1, z: 5.2 },
    { x: compX, y: groundHeightAt(compX, compZ) + 4.8, z: compZ },
    { x: -5.4, y: groundHeightAt(-5.4, -21.4) + 4.5, z: -21.4 },
    { x: 4.5, y: groundHeightAt(4.5, -21.8) + 4.3, z: -21.8 },
  ];
}

function pickForegroundRoostPerch(
  perches: ReadonlyArray<OwlPerch>,
  slot: number,
  excludeId?: string,
): OwlPerch {
  if (perches.length === 0) {
    const fb = getFallbackOwlPerches();
    return fb[slot % fb.length];
  }
  if (slot === 0) {
    const heroBranch = perches.find((p) => p.id === 'loneTree');
    if (heroBranch) return heroBranch;
  }
  // Prefer sculpted tree-trunk hollows (`isHollow`) for daytime roosting when available
  const hollows = perches.filter((p) => p.isHollow && (!excludeId || p.id !== excludeId));
  if (hollows.length > 0) {
    return hollows[slot % hollows.length];
  }
  // Prefer prominent, easily-viewed wooden tree branches around the foreground clearing & pond
  const foreground = perches.filter(
    (p) =>
      (!excludeId || p.id !== excludeId) &&
      p.z > 0.5 &&
      p.z < 14.5 &&
      Math.abs(p.x) < 15.0 &&
      p.y - groundHeightAt(p.x, p.z) >= 1.05,
  );
  if (foreground.length > 0) {
    return foreground[Math.min(slot, foreground.length - 1)];
  }
  const fallbackPool = excludeId ? perches.filter((p) => p.id !== excludeId) : perches;
  const activePool = fallbackPool.length > 0 ? fallbackPool : perches;
  return activePool[(slot * 3) % activePool.length];
}

function startOwlFlight(
  s: OwlState,
  tx: number,
  ty: number,
  tz: number,
  landingActivity: 'sleep' | 'perch' | 'scan' | 'hoot',
  activity: 'glide' | 'swoop',
  targetPerchId?: string,
): OwlState {
  const horizDist = Math.hypot(tx - s.x, tz - s.z);
  const vertDiff = Math.abs(ty - s.y);
  const r = nextRand(s);
  const cruiseSpeed = activity === 'swoop' ? 6.8 : 5.4 + r * 1.4;
  const duration = clamp(
    Math.max(horizDist, vertDiff * 1.3) / cruiseSpeed + (activity === 'swoop' ? 1.15 : 0.85),
    1.5,
    8.5,
  );
  const arcPeak =
    activity === 'swoop'
      ? 0.45
      : clamp(1.1 + horizDist * 0.11 + r * 1.1, 1.0, 6.2);
  const swoopDipDepth =
    activity === 'swoop'
      ? clamp(1.8 + Math.min(2.6, (s.y - groundHeightAt((s.x + tx) * 0.5, (s.z + tz) * 0.5)) * 0.52), 1.4, 3.6)
      : 0;
  const desiredYaw = horizDist > 0.1 ? Math.atan2(tx - s.x, tz - s.z) : s.yaw;

  return {
    ...s,
    activity,
    stateTimer: 0,
    stateDuration: duration,
    flightStartX: s.x,
    flightStartY: s.y,
    flightStartZ: s.z,
    targetX: tx,
    targetY: ty,
    targetZ: tz,
    perchId: undefined,
    targetPerchId,
    flightProgress: 0,
    flightDuration: duration,
    flightArcPeak: arcPeak,
    flightLandingActivity: landingActivity,
    swoopDipDepth,
    yaw: desiredYaw,
  };
}

/**
 * Creates 2 storybook woodland owls (`猫头鹰`):
 * - Owl 0 (hero): roosts visibly on the Hero Lone Tree's exposed wooden bough.
 * - Owl 1 (companion): roosts on a second nearby valley tree branch overlooking the meadow.
 * Both start peacefully asleep for the default daytime opening, waking automatically at night.
 */
export function createInitialOwlStates(
  perches?: ReadonlyArray<OwlPerch>,
  seed = 8421,
): OwlState[] {
  const pool = perches && perches.length > 0 ? perches : getFallbackOwlPerches();
  const p0 = pickForegroundRoostPerch(pool, 0);
  const p1 = pickForegroundRoostPerch(pool, 1, p0.id);

  return [
    { perch: p0, yaw: 0.34, scaleFactor: 1.02 },
    { perch: p1, yaw: -0.62, scaleFactor: 0.94 },
  ].map((spec, idx) => ({
    id: idx,
    x: spec.perch.x,
    y: spec.perch.y,
    z: spec.perch.z,
    yaw: spec.yaw,
    speed: 0,
    activity: 'sleep',
    stateTimer: 0,
    stateDuration: 6.0 + idx * 2.0,
    targetX: spec.perch.x,
    targetY: spec.perch.y,
    targetZ: spec.perch.z,
    perchId: spec.perch.id,
    targetPerchId: spec.perch.id,
    flightStartX: spec.perch.x,
    flightStartY: spec.perch.y,
    flightStartZ: spec.perch.z,
    flightProgress: 0,
    flightDuration: 3.2,
    flightArcPeak: 2.0,
    flightLandingActivity: 'sleep',
    swoopDipDepth: 0,
    wingPhase: idx * 2.1,
    hootPhase: 0,
    bankAngle: 0,
    pitchAngle: 0,
    headLookYaw: 0,
    headLookTilt: 0,
    headLookTimer: 1.2 + idx * 0.6,
    sleepBlend: 1,
    wakeTimer: 0,
    scaleFactor: spec.scaleFactor,
    rngState: ((seed + idx * 3191) >>> 0) || 1,
  }));
}

/**
 * Click interaction for a woodland owl:
 * - Direct click during daytime gently wakes the owl with startled golden eyes & a sleepy hoot before it dozes back off.
 * - Direct click at night triggers an expressive hoot or a silent moonlit glide to another perch.
 * - Clicking valley terrain at night invites the owl to glide toward the nearest lookout perch.
 */
export function triggerOwlInterest(
  prev: OwlState,
  targetX: number,
  targetZ: number,
  clickedDirectly: boolean,
  perches?: ReadonlyArray<OwlPerch>,
): OwlState {
  const next: OwlState = { ...prev };
  const pool = perches && perches.length > 0 ? perches : getFallbackOwlPerches();

  if (clickedDirectly) {
    next.wakeTimer = 4.6;
    if (next.activity === 'sleep') {
      // Gently wake on the branch with an adorable startled hoot & wide blinking eyes
      next.activity = 'hoot';
      next.stateTimer = 0;
      next.stateDuration = 2.6;
      next.hootPhase = 0;
      next.headLookYaw = 0.25;
      next.headLookTilt = 0.16;
      return next;
    }

    // Already awake: glide silently to a different scenic perch!
    const candidates = pool.filter((p) => Math.hypot(p.x - next.x, p.z - next.z) > 4.0);
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(nextRand(next) * candidates.length) % candidates.length];
      return startOwlFlight(next, pick.x, pick.y, pick.z, 'hoot', 'glide', pick.id);
    }
    next.activity = 'hoot';
    next.stateTimer = 0;
    next.stateDuration = 2.4;
    next.hootPhase = 0;
    return next;
  }

  // Terrain click: if awake at night, glide to the perch closest to the clicked area
  if (next.activity !== 'sleep') {
    let nearest = pool[0];
    let bestD = Infinity;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      const d = Math.hypot(p.x - targetX, p.z - targetZ);
      const fromSelf = Math.hypot(p.x - next.x, p.z - next.z);
      if (fromSelf > 3.0 && d < bestD) {
        bestD = d;
        nearest = p;
      }
    }
    if (nearest && bestD < 26.0) {
      return startOwlFlight(next, nearest.x, nearest.y, nearest.z, 'scan', 'glide', nearest.id);
    }
  }
  return next;
}

/**
 * Advances one woodland owl's circadian state machine:
 * - Daytime (`timeOfDay === 'day'` and `wakeTimer <= 0`): roosts quietly in a sheltered tree crown & sleeps.
 * - Nighttime (`timeOfDay === 'night'`): wakes with luminous golden eyes, swivels head to scan, hoots,
 *   and glides / swoops silently between trees across the valley.
 */
export function stepOwlBehavior(
  prev: OwlState,
  dt: number,
  ctx: OwlWorldContext,
): OwlState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  const next: OwlState = {
    ...prev,
    stateTimer: prev.stateTimer + safeDt,
    wakeTimer: Math.max(0, prev.wakeTimer - safeDt),
  };

  const pool = ctx.perches && ctx.perches.length > 0 ? ctx.perches : getFallbackOwlPerches();
  const shouldSleep = ctx.timeOfDay === 'day' && next.wakeTimer <= 0;

  // 1. Silent 3D Glide or Hunting Swoop between valley perches
  if (next.activity === 'glide' || next.activity === 'swoop') {
    // Keep landing coordinates synced to the live destination tree branch while in flight
    if (next.targetPerchId && ctx.perches && ctx.perches.length > 0) {
      const liveTarget = ctx.perches.find((p) => p.id === next.targetPerchId);
      if (liveTarget) {
        next.targetX = liveTarget.x;
        next.targetY = liveTarget.y;
        next.targetZ = liveTarget.z;
      }
    }
    const nextProgress = Math.min(1, next.flightProgress + safeDt / Math.max(0.4, next.flightDuration));
    const t = nextProgress;
    const horizT = t * t * (3 - 2 * t);
    const nx = next.flightStartX + (next.targetX - next.flightStartX) * horizT;
    const nz = next.flightStartZ + (next.targetZ - next.flightStartZ) * horizT;

    const chordY = next.flightStartY + (next.targetY - next.flightStartY) * horizT;
    const verticalCurve =
      next.activity === 'swoop'
        ? -Math.sin(t * Math.PI) * next.swoopDipDepth
        : 4 * t * (1 - t) * next.flightArcPeak;
    const terrainBelow = groundHeightAt(nx, nz);
    const minClearance = next.activity === 'swoop' ? 1.35 : 1.65;
    const ny = Math.max(chordY + verticalCurve, terrainBelow + minClearance);

    const dx = nx - next.x;
    const dy = ny - next.y;
    const dz = nz - next.z;
    const horizStep = Math.hypot(dx, dz);
    const instSpeed = safeDt > 1e-4 ? Math.hypot(dx, dy, dz) / safeDt : 0;

    let nextYaw = next.yaw;
    let targetBank = 0;
    if (horizStep > 1e-4) {
      const moveYaw = Math.atan2(dx, dz);
      const yawDiff = wrapAngleRad(moveYaw - next.yaw);
      nextYaw = approachAngle(next.yaw, moveYaw, safeDt * 4.8);
      targetBank = clamp(-yawDiff * 1.25, -0.46, 0.46);
    }
    const targetPitch = horizStep > 1e-4 ? clamp(-Math.atan2(dy, horizStep), -0.45, 0.42) : 0;

    next.x = nx;
    next.y = ny;
    next.z = nz;
    next.yaw = nextYaw;
    next.speed = instSpeed;
    next.flightProgress = nextProgress;
    // Slow, velvety silent owl wingbeats
    next.wingPhase += safeDt * (next.activity === 'swoop' ? 8.2 : 9.4);
    next.bankAngle += (targetBank - next.bankAngle) * Math.min(1, safeDt * 6.5);
    next.pitchAngle += (targetPitch - next.pitchAngle) * Math.min(1, safeDt * 6.0);
    next.sleepBlend = dampValue(next.sleepBlend, 0, 5.5, safeDt);

    if (nextProgress >= 1) {
      next.x = next.targetX;
      next.y = next.targetY;
      next.z = next.targetZ;
      next.perchId = next.targetPerchId;
      next.speed = 0;
      next.bankAngle = 0;
      next.pitchAngle = 0;
      next.stateTimer = 0;
      // Face gently out toward valley center on landing
      next.yaw = Math.atan2(-next.x * 0.4, 8.0 - next.z);
      if (shouldSleep) {
        next.activity = 'sleep';
        next.stateDuration = 8.0;
      } else {
        next.activity = next.flightLandingActivity === 'sleep' ? 'scan' : next.flightLandingActivity;
        next.stateDuration = 3.2 + nextRand(next) * 3.4;
      }
    }
    return next;
  }

  // Perched states: lock talons directly onto the live host tree branch (rides growth & gentle wind sway)
  if (ctx.perches && ctx.perches.length > 0 && next.perchId) {
    const liveBranch = ctx.perches.find((p) => p.id === next.perchId);
    if (liveBranch) {
      next.x = liveBranch.x;
      next.y = liveBranch.y;
      next.z = liveBranch.z;
    } else {
      // Host tree died/toppled over decades -> immediately glide to a living tree branch!
      const fallbackDest = pickForegroundRoostPerch(ctx.perches, next.id);
      return startOwlFlight(
        next,
        fallbackDest.x,
        fallbackDest.y,
        fallbackDest.z,
        shouldSleep ? 'sleep' : 'scan',
        'glide',
        fallbackDest.id,
      );
    }
  }
  next.speed = 0;
  next.bankAngle = dampValue(next.bankAngle, 0, 7.0, safeDt);
  next.pitchAngle = dampValue(next.pitchAngle, 0, 7.0, safeDt);

  // Daytime circadian sleep: if roosted away from a tree hollow at dawn, glide home to a tree hollow first
  if (shouldSleep) {
    const hollowPool = pool.filter((p) => p.isHollow);
    const onHollow =
      hollowPool.length === 0 ||
      (next.perchId !== undefined && hollowPool.some((p) => p.id === next.perchId));
    if (!onHollow && next.activity !== 'sleep') {
      const homeHollow = hollowPool[next.id % hollowPool.length];
      return startOwlFlight(
        next,
        homeHollow.x,
        homeHollow.y,
        homeHollow.z,
        'sleep',
        'glide',
        homeHollow.id,
      );
    }
    if (next.activity !== 'sleep') {
      next.activity = 'sleep';
      next.stateTimer = 0;
      next.stateDuration = 10.0;
    }
    next.headLookYaw = dampValue(next.headLookYaw, 0, 3.8, safeDt);
    next.headLookTilt = dampValue(next.headLookTilt, 0, 3.8, safeDt);
    next.sleepBlend = dampValue(next.sleepBlend, 1, 2.8, safeDt);
    return next;
  }

  // Nighttime (or briefly woken by user click): wake immediately if asleep!
  if (next.activity === 'sleep') {
    next.activity = 'scan';
    next.stateTimer = 0;
    next.stateDuration = 2.6 + nextRand(next) * 1.8;
    next.headLookYaw = (nextRand(next) - 0.5) * 1.4;
    next.headLookTilt = (nextRand(next) - 0.5) * 0.25;
  }

  next.sleepBlend = dampValue(next.sleepBlend, 0, 4.2, safeDt);

  // Iconic wide owl head swivels while scanning/perched
  next.headLookTimer -= safeDt;
  if (next.headLookTimer <= 0) {
    next.headLookTimer = 1.0 + nextRand(next) * 1.9;
    const range = next.activity === 'scan' ? 1.85 : 1.05;
    next.headLookYaw = (nextRand(next) - 0.5) * range * 2;
    next.headLookTilt = (nextRand(next) - 0.5) * 0.34;
  }

  if (next.activity === 'hoot') {
    next.hootPhase += safeDt * 5.2;
  }

  // Pick next nocturnal activity when timer completes
  if (next.stateTimer >= next.stateDuration) {
    // If awake only because of a daytime click, stay on branch until wakeTimer expires
    if (ctx.timeOfDay === 'day') {
      next.activity = next.activity === 'hoot' ? 'scan' : 'perch';
      next.stateTimer = 0;
      next.stateDuration = 2.4;
      return next;
    }

    const roll = nextRand(next);
    const isStormy = ctx.weather === 'rain' || ctx.weather === 'snow';
    const flightChance = isStormy ? 0.26 : 0.54;

    if (roll < flightChance && pool.length > 1) {
      const candidates = pool.filter((p) => Math.hypot(p.x - next.x, p.z - next.z) > 4.2);
      const chosenPool = candidates.length > 0 ? candidates : pool;
      const dest = chosenPool[Math.floor(nextRand(next) * chosenPool.length) % chosenPool.length];
      const useSwoop = !isStormy && nextRand(next) < 0.36;
      const landingAct: 'scan' | 'hoot' | 'perch' =
        nextRand(next) < 0.38 ? 'hoot' : nextRand(next) < 0.75 ? 'scan' : 'perch';
      return startOwlFlight(next, dest.x, dest.y, dest.z, landingAct, useSwoop ? 'swoop' : 'glide', dest.id);
    }

    if (roll < flightChance + 0.22) {
      next.activity = 'hoot';
      next.stateTimer = 0;
      next.stateDuration = 2.5 + nextRand(next) * 1.6;
      next.hootPhase = 0;
    } else if (roll < flightChance + 0.38) {
      next.activity = 'scan';
      next.stateTimer = 0;
      next.stateDuration = 3.2 + nextRand(next) * 2.4;
    } else {
      next.activity = 'perch';
      next.stateTimer = 0;
      next.stateDuration = 3.0 + nextRand(next) * 2.5;
    }
  }

  return next;
}

/**
 * Pure kinematic pose solver for a storybook woodland owl (`猫头鹰`).
 */
export function computeOwlPose(
  state: OwlState,
  elapsed: number,
  windStrength: number,
): OwlPoseAngles {
  const isAirborne = state.activity === 'glide' || state.activity === 'swoop';
  const sleep = state.sleepBlend;
  const isHooting = state.activity === 'hoot';

  let wingSpread = 0;
  let wingFlapZ = 0;
  let wingSweepY = 0;
  let legTuck = 0;
  let bodyBobY = 0;
  let bodyPitchX = 0;
  let tailPitchX = -0.18;
  let puffScale = 1.0 + sleep * 0.065;

  if (isAirborne) {
    // Broad, hushed owl flight: 3 slow deep flaps followed by long outstretched silent glides
    const glideCycle = (state.wingPhase * 0.14) % 1;
    const isGliding =
      state.activity === 'swoop'
        ? state.flightProgress > 0.20 && state.flightProgress < 0.78
        : glideCycle > 0.56 && state.flightProgress > 0.14 && state.flightProgress < 0.85;
    wingSpread = 1.0;
    wingFlapZ = isGliding
      ? 0.08 + Math.sin(elapsed * 2.2) * 0.04
      : Math.sin(state.wingPhase) * 0.68 + 0.08;
    wingSweepY = isGliding ? -0.14 : Math.cos(state.wingPhase) * 0.16;
    legTuck = 1.0;
    bodyBobY = isGliding ? 0 : -Math.sin(state.wingPhase) * 0.032;
    bodyPitchX = 0.52 + state.pitchAngle; // horizontal streamlined flight posture
    tailPitchX = 0.12 - state.pitchAngle * 0.35;
    puffScale = 0.96;
  } else if (isHooting) {
    // Rhythmic two-beat owl hoot ("hoo-hoo"): subtle forward bow & chest puff
    const hootPulse = Math.pow(Math.max(0, Math.sin(state.hootPhase)), 2);
    bodyBobY = Math.sin(elapsed * 2.1 + state.id) * 0.008 - hootPulse * 0.025;
    bodyPitchX = 0.14 * hootPulse;
    tailPitchX = -0.18 + hootPulse * 0.16;
    puffScale = 1.0 + hootPulse * 0.08;
  } else {
    // Perched awake vs soundly asleep
    const breathFreq = sleep > 0.5 ? 1.35 : 2.2;
    const breathAmp = sleep > 0.5 ? 0.015 : 0.008;
    bodyBobY = Math.sin(elapsed * breathFreq + state.id * 1.7) * breathAmp - sleep * 0.038;
    bodyPitchX = 0.06 * sleep;
    tailPitchX = -0.20 + Math.sin(elapsed * 1.8 + state.id) * 0.035 + windStrength * 0.03;
  }

  let headPitchX = 0;
  let headYawY = 0;
  let headRollZ = 0;
  let earTuftPitchX = 0;

  if (isAirborne) {
    headPitchX = -bodyPitchX * 0.68;
    headYawY = 0;
    headRollZ = -state.bankAngle * 0.45;
    earTuftPitchX = -0.45; // swept sleekly back in flight
  } else if (isHooting) {
    const hootPulse = Math.pow(Math.max(0, Math.sin(state.hootPhase)), 2);
    headPitchX = 0.12 * hootPulse;
    headYawY = state.headLookYaw * 0.45;
    headRollZ = state.headLookTilt * 0.5;
    earTuftPitchX = 0.22 * hootPulse; // perked ear tufts!
  } else {
    // Awake wide scanning swivel smoothly transitions into tucked-down sleepy head rest
    headPitchX = 0.24 * sleep - 0.04 * (1 - sleep);
    headYawY = state.headLookYaw * (1 - sleep);
    headRollZ = state.headLookTilt * (1 - sleep) + 0.09 * sleep;
    earTuftPitchX = -0.34 * sleep + 0.08 * (1 - sleep);
  }

  // Eyes: tightly closed slits during sleep, wide luminous golden-amber eyes when awake (with periodic blink)
  const blinkPhase = (elapsed * 0.20 + state.id * 0.47) % 1;
  const blinkWave = blinkPhase > 0.945 ? Math.sin(((blinkPhase - 0.945) / 0.055) * Math.PI) : 0;
  const awakeEyeScale = Math.max(0.10, 1 - blinkWave * 0.90);
  const eyeScaleY = awakeEyeScale * (1 - sleep) + 0.08 * sleep;
  const eyeGlow = Math.max(0, (1 - sleep * 1.15) * (1 - blinkWave * 0.8));

  return {
    bodyBobY,
    bodyPitchX,
    bodyRollZ: state.bankAngle,
    puffScale,
    headPitchX,
    headYawY,
    headRollZ,
    earTuftPitchX,
    wingSpread,
    wingFlapZ,
    wingSweepY,
    tailPitchX,
    legTuck,
    eyeScaleY,
    eyeGlow,
  };
}

// ============================================================================
// 2. WOODLAND HEDGEHOGS (林间小刺猬) — Daytime Curled Sleeper & Night Forager
// ============================================================================

export type HedgehogActivity = 'sleep' | 'waddle' | 'sniff' | 'forage' | 'drink' | 'curl';

export interface HedgehogState {
  id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  activity: HedgehogActivity;
  stateTimer: number;
  stateDuration: number;
  gaitPhase: number;
  targetX: number;
  targetZ: number;
  /** Smoothly blended daytime sleep posture [0..1]. */
  sleepBlend: number;
  /** Smoothly blended curled-ball posture [0 = uncurled .. 1 = tight cozy quill ball]. */
  curlBlend: number;
  /** Smoothly blended nose-down sniffing/foraging weight [0..1]. */
  sniffBlend: number;
  /** Temporary wake timer (seconds) when user taps a sleeping hedgehog in daytime. */
  wakeTimer: number;
  /** Bounded timer while waddling home to its hollow-log leaf nest at dawn. */
  homingTimer?: number;
  excitement: number;
  scaleFactor: number;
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

export interface HedgehogWorldContext {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  windStrength: number;
  pondExtent: number;
  appleSpots?: ReadonlyArray<Vec2>;
  peerPositions?: ReadonlyArray<Vec2>;
  obstacles?: ReadonlyArray<AnimalObstacle>;
  /** Optional hollow-log dry-leaf nest alcove where the hedgehog curls up during daytime. */
  nestSpot?: { x: number; z: number; yaw: number };
}

export interface HedgehogPoseAngles {
  bodyBobY: number;
  bodyPitchX: number;
  bodyRollZ: number;
  curlBlend: number;
  headPitchX: number;
  headYawY: number;
  noseTwitchY: number;
  eyeScaleY: number;
  legPhase: number;
  legAmp: number;
  quillPuff: number;
}

export const HEDGEHOG_HOME_POSITIONS: ReadonlyArray<{
  x: number;
  z: number;
  yaw: number;
  scaleFactor: number;
}> = [
  { x: -5.2, z: 8.6, yaw: 0.72, scaleFactor: 1.04 },
  { x: 4.3, z: 9.7, yaw: -0.95, scaleFactor: 0.94 },
];

export const HEDGEHOG_ROAM_BOUNDS = ANIMAL_ROAM_BOUNDS;

export function isValidHedgehogPosition(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_NOCTURNAL_OBSTACLES,
): boolean {
  if (
    x < HEDGEHOG_ROAM_BOUNDS.minX ||
    x > HEDGEHOG_ROAM_BOUNDS.maxX ||
    z < HEDGEHOG_ROAM_BOUNDS.minZ ||
    z > HEDGEHOG_ROAM_BOUNDS.maxZ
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
    const minClear = Math.max(0.42, obs.radius - 0.14);
    const dx = x - obs.x;
    const dz = z - obs.z;
    if (Math.abs(dx) >= minClear || Math.abs(dz) >= minClear) continue;
    if (dx * dx + dz * dz < minClear * minClear) {
      return false;
    }
  }
  return Number.isFinite(groundHeightAt(x, z));
}

function buildHedgehogNavProfile(pondExtent: number): NavProfile {
  return {
    obstaclePadding: -0.14,
    steerClearance: 0.50,
    pondHardMargin: Math.max(1.18, pondExtent * 1.16),
    pondSteerMargin: Math.max(1.42, pondExtent * 1.36),
    lookaheadDist: 3.4,
    bounds: HEDGEHOG_ROAM_BOUNDS,
  };
}

export function clampHedgehogToSafeMeadow(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_NOCTURNAL_OBSTACLES,
): Vec2 {
  const safeNorm = Math.max(1.18, pondExtent * 1.16);
  return resolveSafeAnimalPosition(x, z, -0.14, safeNorm, HEDGEHOG_ROAM_BOUNDS, obstacles);
}

function pickHedgehogDrinkingSpot(
  randVal: number,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_NOCTURNAL_OBSTACLES,
): Vec2 {
  const theta = Math.PI * (0.45 + randVal * 0.65);
  const safeNorm = Math.max(1.22, pondExtent * 1.18);
  const r = pondRadiusAtAngle(theta) * safeNorm;
  const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
  return clampHedgehogToSafeMeadow(pt.x, pt.z, pondExtent, obstacles);
}

function pickHedgehogWaypoint(
  state: HedgehogState,
  pondExtent: number,
  appleSpots?: ReadonlyArray<Vec2>,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_NOCTURNAL_OBSTACLES,
): Vec2 {
  // Hedgehogs love snuffling over to fallen apples!
  if (appleSpots && appleSpots.length > 0 && nextRand(state) < 0.34) {
    const pick = appleSpots[Math.floor(nextRand(state) * appleSpots.length) % appleSpots.length];
    const safe = clampHedgehogToSafeMeadow(
      pick.x + (nextRand(state) - 0.5) * 0.65,
      pick.z + 0.45,
      pondExtent,
      obstacles,
    );
    if (Math.hypot(safe.x - state.x, safe.z - state.z) > 0.85) {
      return safe;
    }
  }

  const width = HEDGEHOG_ROAM_BOUNDS.maxX - HEDGEHOG_ROAM_BOUNDS.minX - 4.0;
  const depth = HEDGEHOG_ROAM_BOUNDS.maxZ - HEDGEHOG_ROAM_BOUNDS.minZ - 4.0;
  const preferBroadRoam = nextRand(state) < 0.38;

  for (let i = 0; i < 22; i++) {
    let cx: number;
    let cz: number;
    if (preferBroadRoam && i < 12) {
      cx = HEDGEHOG_ROAM_BOUNDS.minX + 2.0 + nextRand(state) * width;
      cz = HEDGEHOG_ROAM_BOUNDS.minZ + 2.0 + nextRand(state) * depth;
    } else {
      const angle = nextRand(state) * Math.PI * 2;
      const radius = 2.8 + nextRand(state) * 12.5;
      cx = clamp(state.x + Math.cos(angle) * radius, HEDGEHOG_ROAM_BOUNDS.minX + 1.5, HEDGEHOG_ROAM_BOUNDS.maxX - 1.5);
      cz = clamp(state.z + Math.sin(angle) * radius, HEDGEHOG_ROAM_BOUNDS.minZ + 1.5, HEDGEHOG_ROAM_BOUNDS.maxZ - 1.5);
    }

    const dist = Math.hypot(cx - state.x, cz - state.z);
    if (dist >= 2.0 && dist <= 32.0 && isValidHedgehogPosition(cx, cz, pondExtent, obstacles)) {
      return { x: cx, z: cz };
    }
  }

  const angle = nextRand(state) * Math.PI * 2;
  return clampHedgehogToSafeMeadow(
    state.x + Math.cos(angle) * 6.5,
    state.z + Math.sin(angle) * 6.5,
    pondExtent,
    obstacles,
  );
}

/**
 * Creates 2 woodland hedgehogs (`刺猬`) tucked peacefully in the foreground meadow
 * during daytime (curled into cozy quill balls) and ready to forage under moonlight.
 */
export function createInitialHedgehogStates(
  seed = 9157,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_NOCTURNAL_OBSTACLES,
): HedgehogState[] {
  return HEDGEHOG_HOME_POSITIONS.map((home, idx) => {
    const safe = clampHedgehogToSafeMeadow(home.x, home.z, 1.0, obstacles);
    return {
      id: idx,
      x: safe.x,
      z: safe.z,
      yaw: home.yaw,
      speed: 0,
      activity: 'sleep',
      stateTimer: 0,
      stateDuration: 8.0 + idx * 1.5,
      gaitPhase: idx * 1.8,
      targetX: safe.x + (idx === 0 ? 2.6 : -2.4),
      targetZ: safe.z - 1.4,
      sleepBlend: 1,
      curlBlend: 1,
      sniffBlend: 0,
      wakeTimer: 0,
      excitement: 0,
      scaleFactor: home.scaleFactor,
      rngState: ((seed + idx * 2411) >>> 0) || 1,
      detourSign: 0,
      detourTimer: 0,
      navAnchorX: safe.x,
      navAnchorZ: safe.z,
      navProgressTimer: 0,
      stuckRecoveries: 0,
    };
  });
}

/**
 * Interactive click response for woodland hedgehogs:
 * - Direct click during daytime sleep: peeks out & wiggles its nose for ~4s before curling back to sleep.
 * - Direct click at night: adorable brief defensive curl-ball tuck (~1.25s), then uncurls and continues!
 * - Terrain click at night: waddles over curiously to sniff the clicked spot.
 */
export function triggerHedgehogInterest(
  prev: HedgehogState,
  targetX: number,
  targetZ: number,
  clickedDirectly: boolean,
  pondExtent = 1.0,
  obstacles: ReadonlyArray<AnimalObstacle> = DEFAULT_NOCTURNAL_OBSTACLES,
): HedgehogState {
  const next: HedgehogState = { ...prev };
  next.excitement = 1.0;

  if (clickedDirectly) {
    next.wakeTimer = 4.6;
    if (next.activity === 'sleep') {
      // Gently peek out & sniff curiously before curling back up
      next.activity = 'sniff';
      next.stateTimer = 0;
      next.stateDuration = 3.2;
      next.speed = 0;
      return next;
    }
    // Nighttime defensive quill-ball tuck!
    next.activity = 'curl';
    next.stateTimer = 0;
    next.stateDuration = 1.35;
    next.speed = 0;
    return next;
  }

  // Terrain click only calls awake hedgehogs
  if (next.activity !== 'sleep') {
    const safe = clampHedgehogToSafeMeadow(targetX, targetZ, pondExtent, obstacles);
    const dist = Math.hypot(safe.x - next.x, safe.z - next.z);
    if (dist > 0.9) {
      next.targetX = safe.x;
      next.targetZ = safe.z;
      next.activity = 'waddle';
      next.stateTimer = 0;
      next.stateDuration = Math.min(34.0, 2.8 + dist * 1.45);
      next.detourSign = 0;
      next.detourTimer = 0;
      next.navAnchorX = next.x;
      next.navAnchorZ = next.z;
      next.navProgressTimer = 0;
      next.bestGoalDist = dist;
      next.orbitTimer = 0;
      next.stuckRecoveries = 0;
    } else {
      next.activity = 'sniff';
      next.stateTimer = 0;
      next.stateDuration = 2.4;
    }
  }
  return next;
}

/**
 * Advances one woodland hedgehog's nocturnal state machine with full valley smart-detour navigation.
 */
export function stepHedgehogBehavior(
  prev: HedgehogState,
  dt: number,
  ctx: HedgehogWorldContext,
): HedgehogState {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  const next: HedgehogState = {
    ...prev,
    stateTimer: prev.stateTimer + safeDt,
    wakeTimer: Math.max(0, prev.wakeTimer - safeDt),
    excitement: Math.max(0, prev.excitement - safeDt * 0.25),
  };

  const pondExtent = Math.max(0.7, ctx.pondExtent || 1.0);
  const obstacles = ctx.obstacles ?? DEFAULT_NOCTURNAL_OBSTACLES;
  const shouldSleep = ctx.timeOfDay === 'day' && next.wakeTimer <= 0;

  // Daytime rest: waddle home to the hollow-log leaf nest (when configured) and curl up inside its dry-leaf alcove
  if (shouldSleep) {
    const nest = ctx.nestSpot;
    if (nest) {
      const distToNest = Math.hypot(nest.x - next.x, nest.z - next.z);
      const homingElapsed = next.homingTimer ?? 0;
      if (distToNest > 0.62 && homingElapsed < 45.0 && next.activity !== 'sleep') {
        next.homingTimer = homingElapsed + safeDt;
        next.targetX = nest.x;
        next.targetZ = nest.z;
        if (next.activity !== 'waddle') {
          next.activity = 'waddle';
          next.stateTimer = 0;
          next.stateDuration = 48.0;
        }
      } else {
        next.homingTimer = 0;
        next.speed = dampValue(next.speed, 0, 5.5, safeDt);
        if (next.activity !== 'sleep') {
          next.activity = 'sleep';
          next.stateTimer = 0;
          next.stateDuration = 10.0;
        }
        if (distToNest <= 0.95) {
          const yawDiff = wrapAngleRad(nest.yaw - next.yaw);
          next.yaw = wrapAngleRad(next.yaw + yawDiff * Math.min(1, safeDt * 3.8));
        }
        next.sleepBlend = dampValue(next.sleepBlend, 1, 2.8, safeDt);
        next.curlBlend = dampValue(next.curlBlend, 1, 2.8, safeDt);
        next.sniffBlend = dampValue(next.sniffBlend, 0, 4.0, safeDt);
        return next;
      }
    } else {
      next.speed = dampValue(next.speed, 0, 5.5, safeDt);
      if (next.activity !== 'sleep') {
        next.activity = 'sleep';
        next.stateTimer = 0;
        next.stateDuration = 10.0;
      }
      next.sleepBlend = dampValue(next.sleepBlend, 1, 2.8, safeDt);
      next.curlBlend = dampValue(next.curlBlend, 1, 2.8, safeDt);
      next.sniffBlend = dampValue(next.sniffBlend, 0, 4.0, safeDt);
      return next;
    }
  } else {
    next.homingTimer = 0;
  }

  // Nighttime (or briefly woken in daytime): uncurl and wake up!
  if (next.activity === 'sleep') {
    next.activity = 'sniff';
    next.stateTimer = 0;
    next.stateDuration = 1.6 + nextRand(next) * 1.2;
  }

  if (next.activity === 'curl') {
    next.speed = dampValue(next.speed, 0, 8.0, safeDt);
    if (next.stateTimer >= next.stateDuration) {
      next.activity = 'sniff';
      next.stateTimer = 0;
      next.stateDuration = 1.8 + nextRand(next) * 1.0;
    }
  } else if (next.activity === 'waddle') {
    const dx = next.targetX - next.x;
    const dz = next.targetZ - next.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.45 || next.stateTimer >= next.stateDuration) {
      const pondInfo = pondDistanceInfo(next.x, next.z);
      const nearPond = pondInfo.normalizedDist < Math.max(1.48, pondExtent * 1.38);
      const r = nextRand(next);
      if (nearPond && r < 0.72) {
        next.activity = 'drink';
        next.stateTimer = 0;
        next.stateDuration = 3.2 + nextRand(next) * 2.0;
      } else if (r < 0.56) {
        next.activity = 'forage';
        next.stateTimer = 0;
        next.stateDuration = 3.0 + nextRand(next) * 2.4;
      } else {
        next.activity = 'sniff';
        next.stateTimer = 0;
        next.stateDuration = 2.0 + nextRand(next) * 1.6;
      }
    } else {
      const navProfile = buildHedgehogNavProfile(pondExtent);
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
      const turnRate = Math.abs(yawDiff) > 0.85 || steer.isDetouring ? 5.6 : 4.2;
      next.yaw = wrapAngleRad(next.yaw + Math.max(-turnRate * safeDt, Math.min(turnRate * safeDt, yawDiff)));

      const weatherBoost = ctx.weather === 'rain' || ctx.weather === 'snow' ? 1.12 : 1.0;
      const baseSpeed = 0.96 * weatherBoost;
      const slowFactor = Math.min(1, dist / 1.1);
      const alignFactor =
        Math.abs(yawDiff) > 1.35
          ? 0.25
          : Math.max(0.4, Math.cos(Math.min(Math.PI * 0.5, Math.abs(yawDiff))));
      const targetSpeed = baseSpeed * (0.48 + 0.52 * slowFactor) * alignFactor;
      next.speed = dampValue(next.speed, targetSpeed, 6.2, safeDt);

      const stepX = next.x + Math.sin(next.yaw) * next.speed * safeDt;
      const stepZ = next.z + Math.cos(next.yaw) * next.speed * safeDt;
      const safePos = clampHedgehogToSafeMeadow(stepX, stepZ, pondExtent, obstacles);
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
          3.2,
          12.0,
        );
        const travelDist = Math.hypot(escapeWp.x - next.x, escapeWp.z - next.z);
        next.targetX = escapeWp.x;
        next.targetZ = escapeWp.z;
        next.bestGoalDist = travelDist;
        next.orbitTimer = 0;
        next.stateTimer = 0;
        next.stateDuration = Math.min(28.0, Math.max(6.0, travelDist * 1.45 + 2.5));
      }

      // Cute rapid tiny hedgehog feet pattering cadence
      next.gaitPhase += next.speed * 10.5 * safeDt;
    }
  } else {
    // Stationary sniff / forage / drink
    next.speed = dampValue(next.speed, 0, 6.8, safeDt);

    if (next.activity === 'drink') {
      const toPondYaw = Math.atan2(POND_CENTER.x - next.x, POND_CENTER.z - next.z);
      const diff = wrapAngleRad(toPondYaw - next.yaw);
      next.yaw = wrapAngleRad(next.yaw + Math.max(-2.4 * safeDt, Math.min(2.4 * safeDt, diff)));
    }

    if (next.stateTimer >= next.stateDuration) {
      if (ctx.timeOfDay === 'day') {
        // Woken briefly during day: keep sniffing quietly until wakeTimer finishes
        next.activity = 'sniff';
        next.stateTimer = 0;
        next.stateDuration = 2.0;
      } else {
        const distToPond = Math.hypot(next.x - POND_CENTER.x, next.z - POND_CENTER.z);
        const drinkChance = distToPond < 22 ? 0.16 : 0.06;
        const roll = nextRand(next);

        if (roll < drinkChance) {
          const drinkPt = pickHedgehogDrinkingSpot(nextRand(next), pondExtent, obstacles);
          const travelDist = Math.hypot(drinkPt.x - next.x, drinkPt.z - next.z);
          next.targetX = drinkPt.x;
          next.targetZ = drinkPt.z;
          next.activity = 'waddle';
          next.stateTimer = 0;
          next.stateDuration = Math.min(34.0, Math.max(6.0, travelDist * 1.45 + 3.0));
          next.detourSign = 0;
          next.detourTimer = 0;
          next.navAnchorX = next.x;
          next.navAnchorZ = next.z;
          next.navProgressTimer = 0;
          next.bestGoalDist = travelDist;
          next.orbitTimer = 0;
          next.stuckRecoveries = 0;
        } else if (roll < 0.78) {
          const wp = pickHedgehogWaypoint(next, pondExtent, ctx.appleSpots, obstacles);
          const travelDist = Math.hypot(wp.x - next.x, wp.z - next.z);
          next.targetX = wp.x;
          next.targetZ = wp.z;
          next.activity = 'waddle';
          next.stateTimer = 0;
          next.stateDuration = Math.min(34.0, Math.max(6.0, travelDist * 1.55 + 2.8));
          next.detourSign = 0;
          next.detourTimer = 0;
          next.navAnchorX = next.x;
          next.navAnchorZ = next.z;
          next.navProgressTimer = 0;
          next.bestGoalDist = travelDist;
          next.orbitTimer = 0;
          next.stuckRecoveries = 0;
        } else if (next.activity !== 'forage') {
          next.activity = 'forage';
          next.stateTimer = 0;
          next.stateDuration = 2.8 + nextRand(next) * 2.0;
        } else {
          next.activity = 'sniff';
          next.stateTimer = 0;
          next.stateDuration = 2.0 + nextRand(next) * 1.5;
        }
      }
    }
  }

  const targetCurl = next.activity === 'curl' ? 1 : 0;
  const targetSniff = next.activity === 'forage' || next.activity === 'drink' ? 1 : 0;
  next.sleepBlend = dampValue(next.sleepBlend, 0, 4.0, safeDt);
  next.curlBlend = dampValue(next.curlBlend, targetCurl, 5.2, safeDt);
  next.sniffBlend = dampValue(next.sniffBlend, targetSniff, 5.0, safeDt);

  return next;
}

/**
 * Pure kinematic pose solver for a woodland hedgehog (`刺猬`).
 */
export function computeHedgehogPose(
  state: HedgehogState,
  elapsed: number,
  _windStrength: number,
): HedgehogPoseAngles {
  const curl = Math.max(state.curlBlend, state.sleepBlend);
  const sleep = state.sleepBlend;
  const moveFactor = Math.min(1, state.speed / 0.75) * (1 - curl);

  const breathFreq = sleep > 0.5 ? 1.55 : 3.2;
  const breath = Math.sin(elapsed * breathFreq + state.id * 1.8) * (sleep > 0.5 ? 0.011 : 0.006);
  const waddleBob = Math.abs(Math.sin(state.gaitPhase)) * 0.018 * moveFactor;
  // Settles snugly onto grass when curled/sleeping
  const bodyBobY = breath + waddleBob - curl * 0.036;

  // Classic adorable side-to-side hedgehog waddle!
  const bodyRollZ = Math.sin(state.gaitPhase) * 0.11 * moveFactor;
  const bodyPitchX = state.sniffBlend * 0.16 * (1 - curl) + Math.sin(state.gaitPhase * 2) * 0.025 * moveFactor;

  const sniffActive = state.activity === 'sniff' || state.activity === 'forage' || state.activity === 'drink';
  const noseTwitchY = (1 - curl) * Math.sin(elapsed * (sniffActive ? 14.0 : 8.5) + state.id) * 0.008;
  const snuffleBob = state.activity === 'forage' ? Math.sin(elapsed * 9.5 + state.id) * 0.10 : 0;
  const headPitchX = (state.sniffBlend * 0.24 + snuffleBob) * (1 - curl) + curl * 0.42;
  const headYawY =
    (1 - curl) *
    (state.activity === 'sniff'
      ? Math.sin(elapsed * 2.1 + state.id * 1.7) * 0.34
      : Math.sin(elapsed * 1.3 + state.id) * 0.12);

  // Eyes closed during sleep/curl, glossy open with natural blink when awake
  const blinkPhase = (elapsed * 0.26 + state.id * 0.37) % 1;
  const blinkWave = blinkPhase > 0.94 ? Math.sin(((blinkPhase - 0.94) / 0.06) * Math.PI) : 0;
  const awakeEye = Math.max(0.12, 1 - blinkWave * 0.88);
  const eyeScaleY = awakeEye * (1 - curl) + 0.08 * curl;

  // Defensive curl puffs quills slightly outward; sleeping curl stays compact and cozy
  const quillPuff = state.activity === 'curl' ? 0.14 * state.curlBlend : 0;

  return {
    bodyBobY,
    bodyPitchX,
    bodyRollZ,
    curlBlend: curl,
    headPitchX,
    headYawY,
    noseTwitchY,
    eyeScaleY,
    legPhase: state.gaitPhase,
    legAmp: moveFactor,
    quillPuff,
  };
}
