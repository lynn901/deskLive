import {
  ANIMAL_ROAM_BOUNDS,
  groundHeightAt,
  pondDistanceInfo,
  type AnimalObstacle,
} from './terrainMath';
import type { TimeOfDay, WeatherType } from './physicsLogic';
import {
  computeSmartDetourSteering,
  resolveSafeAnimalPosition,
  updateStuckTracker,
  type NavProfile,
} from './animalNavLogic';

export type SparrowActivity = 'hop' | 'peck' | 'look' | 'perch' | 'fly' | 'flutter' | 'sleep';

export interface SparrowPerch {
  /** Stable identifier linking a perched/sleeping sparrow to a live 3D wooden branch. */
  id?: string;
  x: number;
  y: number;
  z: number;
  /** True when a woven twig & straw cup nest sits directly on this wooden branch fork. */
  isNest?: boolean;
}

export interface SparrowState {
  id: number;
  x: number;
  y: number; // world-space elevation (equals groundY on meadow, perchY on branches, or arc height in flight)
  z: number;
  yaw: number;
  speed: number;
  activity: SparrowActivity;
  stateTimer: number;
  stateDuration: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  /** Stable ID of the live wooden branch the sparrow is currently perched or sleeping on. */
  perchId?: string;
  /** Stable ID of the live wooden branch the sparrow is currently flying toward. */
  targetPerchId?: string;
  flightStartX: number;
  flightStartY: number;
  flightStartZ: number;
  flightProgress: number; // 0..1 during fly / flutter
  flightDuration: number;
  flightArcPeak: number; // extra height above chord midpoint
  flightLandingActivity: 'look' | 'peck' | 'perch' | 'sleep';
  hopPhase: number;
  hopOffset: number;
  wingPhase: number;
  peckPhase: number;
  bankAngle: number; // smoothed flight roll angle (rad)
  pitchAngle: number; // smoothed climb/dive pitch (rad)
  headLookYaw: number;
  headLookTilt: number;
  headLookTimer: number;
  /** Smoothly blended nighttime roosting sleep weight [0..1]. */
  sleepBlend?: number;
  /** Temporary wake timer (seconds) when clicked while asleep at night. */
  wakeTimer?: number;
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

export interface SparrowWorldContext {
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  windStrength: number;
  pondExtent: number;
  appleSpots?: ReadonlyArray<{ x: number; z: number }>;
  peerPositions?: ReadonlyArray<{ x: number; y: number; z: number }>;
  perches?: ReadonlyArray<SparrowPerch>;
  obstacles?: ReadonlyArray<AnimalObstacle>;
}

export interface SparrowPoseAngles {
  bodyPitchX: number;
  bodyRollZ: number;
  bodyBobY: number;
  headPitchX: number;
  headYawY: number;
  headRollZ: number;
  tailPitchX: number;
  wingSpread: number; // 0 folded snugly .. 1 spread in flight
  wingFlapZ: number; // dihedral flap angle (rad)
  wingSweepY: number;
  legTuck: number; // 0 standing on feet .. 1 tucked against belly in flight
  hopOffset: number;
  blinkScaleY: number;
}

export const SPARROW_ROAM_BOUNDS = ANIMAL_ROAM_BOUNDS;

function nextRng(state: number): { value: number; next: number } {
  const next = (Math.imul(state >>> 0, 1664525) + 1013904223) >>> 0;
  return { value: next / 4294967296, next };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function approachAngle(current: number, target: number, maxDelta: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return wrapAngle(current + Math.sign(diff) * maxDelta);
}

/**
 * Checks whether a ground landing coordinate is dry and outside tree trunks.
 */
export function isValidSparrowGroundSpot(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles?: ReadonlyArray<AnimalObstacle>,
): boolean {
  if (
    x < SPARROW_ROAM_BOUNDS.minX ||
    x > SPARROW_ROAM_BOUNDS.maxX ||
    z < SPARROW_ROAM_BOUNDS.minZ ||
    z > SPARROW_ROAM_BOUNDS.maxZ
  ) {
    return false;
  }
  const pond = pondDistanceInfo(x, z);
  const safePondMargin = Math.max(1.12, pondExtent * 1.14 + 0.06);
  if (pond.normalizedDist < safePondMargin) return false;

  if (obstacles) {
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minR = obs.radius * 0.72;
      if (Math.abs(dx) < minR && Math.abs(dz) < minR && dx * dx + dz * dz < minR * minR) {
        return false;
      }
    }
  }
  return true;
}

function buildSparrowNavProfile(pondExtent: number): NavProfile {
  return {
    obstaclePadding: -0.22,
    steerClearance: 0.45,
    pondHardMargin: Math.max(1.14, pondExtent * 1.16 + 0.08),
    pondSteerMargin: Math.max(1.34, pondExtent * 1.32 + 0.08),
    lookaheadDist: 2.8,
    bounds: SPARROW_ROAM_BOUNDS,
  };
}

function clampSparrowGroundSpot(
  x: number,
  z: number,
  pondExtent = 1.0,
  obstacles?: ReadonlyArray<AnimalObstacle>,
): { x: number; z: number } {
  const safePondMargin = Math.max(1.14, pondExtent * 1.16 + 0.08);
  return resolveSafeAnimalPosition(
    x,
    z,
    -0.22,
    safePondMargin,
    SPARROW_ROAM_BOUNDS,
    obstacles ?? [],
  );
}

function pickGroundWaypoint(
  curX: number,
  curZ: number,
  rngState: number,
  pondExtent: number,
  obstacles: ReadonlyArray<AnimalObstacle> | undefined,
  longFlight: boolean,
): { x: number; z: number; nextRng: number } {
  let r = rngState;
  const spanX = SPARROW_ROAM_BOUNDS.maxX - SPARROW_ROAM_BOUNDS.minX;
  const spanZ = SPARROW_ROAM_BOUNDS.maxZ - SPARROW_ROAM_BOUNDS.minZ;

  for (let attempt = 0; attempt < 22; attempt++) {
    const r1 = nextRng(r);
    const r2 = nextRng(r1.next);
    r = r2.next;

    let wx: number;
    let wz: number;
    if (longFlight && attempt < 12) {
      wx = SPARROW_ROAM_BOUNDS.minX + 2.5 + r1.value * (spanX - 5.0);
      wz = SPARROW_ROAM_BOUNDS.minZ + 2.5 + r2.value * (spanZ - 5.0);
    } else {
      const angle = r1.value * Math.PI * 2;
      const dist = longFlight ? 7.0 + r2.value * 24.0 : 1.4 + r2.value * 4.4;
      wx = curX + Math.cos(angle) * dist;
      wz = curZ + Math.sin(angle) * dist;
    }

    if (isValidSparrowGroundSpot(wx, wz, pondExtent, obstacles)) {
      const d = Math.hypot(wx - curX, wz - curZ);
      if (longFlight ? d >= 5.5 : d >= 1.1) {
        return { x: wx, z: wz, nextRng: r };
      }
    }
  }

  const safe = clampSparrowGroundSpot(curX + 3.2, curZ - 2.4, pondExtent, obstacles);
  return { x: safe.x, z: safe.z, nextRng: r };
}

function findPerchById(
  perches: ReadonlyArray<SparrowPerch> | undefined,
  id: string | undefined,
): SparrowPerch | undefined {
  if (!perches || !id) return undefined;
  for (let i = 0; i < perches.length; i++) {
    if (perches[i].id === id) return perches[i];
  }
  return undefined;
}

/**
 * Picks naturally from among the closest `poolSize` real wooden branches to `(x, z)`
 * so sparrows roost on nearby trees rather than crossing the entire valley.
 */
function pickNearbyPerch(
  perches: ReadonlyArray<SparrowPerch>,
  x: number,
  z: number,
  rngVal: number,
  idBias: number,
  poolSize = 6,
): SparrowPerch {
  if (perches.length <= 1) return perches[0];
  const scored = perches.map((p, idx) => ({
    p,
    dSq: (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) + (idx === idBias % perches.length ? -0.5 : 0),
  }));
  scored.sort((a, b) => a.dSq - b.dSq);
  const cap = Math.min(poolSize, scored.length);
  const chosen = (idBias + Math.floor(rngVal * cap)) % cap;
  return scored[chosen].p;
}

function startFlightTo(
  s: SparrowState,
  tx: number,
  ty: number,
  tz: number,
  landingActivity: 'look' | 'peck' | 'perch' | 'sleep',
  activity: 'fly' | 'flutter',
  rngState: number,
  targetPerchId?: string,
): SparrowState {
  const horizDist = Math.hypot(tx - s.x, tz - s.z);
  const vertDiff = Math.abs(ty - s.y);
  const r1 = nextRng(rngState);
  const cruiseSpeed = activity === 'flutter' ? 7.2 : 8.4 + r1.value * 2.4;
  const duration = clamp(
    Math.max(horizDist, vertDiff * 1.4) / cruiseSpeed + (activity === 'flutter' ? 0.55 : 0.45),
    0.85,
    7.5,
  );
  const arcPeak = clamp(
    (activity === 'flutter' ? 1.8 : 1.35) + horizDist * 0.14 + r1.value * 1.4,
    1.2,
    8.5,
  );
  const desiredYaw = horizDist > 0.08 ? Math.atan2(tx - s.x, tz - s.z) : s.yaw;

  return {
    ...s,
    activity,
    stateTimer: 0,
    stateDuration: duration,
    perchId: undefined,
    targetPerchId,
    flightStartX: s.x,
    flightStartY: s.y,
    flightStartZ: s.z,
    targetX: tx,
    targetY: ty,
    targetZ: tz,
    flightProgress: 0,
    flightDuration: duration,
    flightArcPeak: arcPeak,
    flightLandingActivity: landingActivity,
    yaw: desiredYaw,
    hopOffset: 0,
    rngState: r1.next,
  };
}

/**
 * Creates a lively flock of 4 Eurasian tree sparrows (`麻雀`):
 * 2 foraging visibly in the foreground sunlit meadow, 1 perched near the hero lone tree,
 * and 1 already soaring gently across the midground valley.
 */
export function createInitialSparrowStates(seed = 5283): SparrowState[] {
  const specs: Array<{
    x: number;
    z: number;
    yaw: number;
    activity: SparrowActivity;
    scaleFactor: number;
    airOffset?: number;
  }> = [
    // Foreground meadow pair — immediately visible near the clearing & pond bank
    { x: 2.3, z: 11.4, yaw: -0.65, activity: 'look', scaleFactor: 0.96 },
    { x: 3.6, z: 10.7, yaw: -1.85, activity: 'peck', scaleFactor: 0.90 },
    // Mid-foreground sunlit orchard edge
    { x: -7.8, z: 8.6, yaw: 0.95, activity: 'hop', scaleFactor: 0.93 },
    // Graceful mid-valley flyer sweeping over the valley hollow
    { x: 6.5, z: -6.5, yaw: -2.2, activity: 'fly', scaleFactor: 0.92, airOffset: 4.8 },
  ];

  return specs.map((sp, i) => {
    const gy = groundHeightAt(sp.x, sp.z);
    const y = gy + (sp.airOffset ?? 0);
    const base: SparrowState = {
      id: i,
      x: sp.x,
      y,
      z: sp.z,
      yaw: sp.yaw,
      speed: 0,
      activity: sp.activity,
      stateTimer: 0,
      stateDuration: 2.0 + i * 0.6,
      targetX: sp.x + (i % 2 === 0 ? 2.4 : -2.2),
      targetY: gy,
      targetZ: sp.z - 1.6,
      flightStartX: sp.x,
      flightStartY: y,
      flightStartZ: sp.z,
      flightProgress: 0,
      flightDuration: 3.4,
      flightArcPeak: 2.8,
      flightLandingActivity: 'look',
      hopPhase: i * 1.3,
      hopOffset: 0,
      wingPhase: i * 1.7,
      peckPhase: i * 0.9,
      bankAngle: 0,
      pitchAngle: 0,
      headLookYaw: 0,
      headLookTilt: 0,
      headLookTimer: 0.6 + i * 0.4,
      sleepBlend: 0,
      wakeTimer: 0,
      scaleFactor: sp.scaleFactor,
      rngState: ((seed ^ Math.imul(i + 1, 2654435761)) >>> 0) || (1337 + i),
      detourSign: 0,
      detourTimer: 0,
      navAnchorX: sp.x,
      navAnchorZ: sp.z,
      navProgressTimer: 0,
      stuckRecoveries: 0,
    };

    if (sp.activity === 'fly') {
      const landX = -6.0;
      const landZ = -18.5;
      return startFlightTo(base, landX, groundHeightAt(landX, landZ), landZ, 'look', 'fly', base.rngState);
    }
    return base;
  });
}

/**
 * Click interaction:
 * - Direct click on a sparrow makes it burst joyfully into a playful flutter loop nearby.
 * - Clicking terrain invites the sparrow to fly or hop over curiously to inspect the spot.
 */
export function triggerSparrowInterest(
  state: SparrowState,
  targetX: number,
  targetZ: number,
  directClick: boolean,
  pondExtent = 1.0,
  obstacles?: ReadonlyArray<AnimalObstacle>,
): SparrowState {
  if (directClick) {
    const r1 = nextRng(state.rngState);
    const r2 = nextRng(r1.next);
    const angle = r1.value * Math.PI * 2;
    const dist = 3.2 + r2.value * 4.5;
    const dest = clampSparrowGroundSpot(
      state.x + Math.cos(angle) * dist,
      state.z + Math.sin(angle) * dist,
      pondExtent,
      obstacles,
    );
    return startFlightTo(
      { ...state, wakeTimer: 4.5 },
      dest.x,
      groundHeightAt(dest.x, dest.z),
      dest.z,
      'look',
      'flutter',
      r2.next,
    );
  }

  // Sleeping roosted sparrows stay resting unless clicked directly
  if (state.activity === 'sleep') {
    return state;
  }

  const dest = clampSparrowGroundSpot(targetX, targetZ, pondExtent, obstacles);
  const dist = Math.hypot(dest.x - state.x, dest.z - state.z);
  const destY = groundHeightAt(dest.x, dest.z);
  if (dist > 3.6 || state.activity === 'perch' || state.activity === 'fly' || state.activity === 'flutter') {
    return startFlightTo(state, dest.x, destY, dest.z, 'peck', 'fly', state.rngState);
  }

  return {
    ...state,
    activity: 'hop',
    perchId: undefined,
    targetPerchId: undefined,
    stateTimer: 0,
    stateDuration: clamp(dist / 1.35 + 1.2, 1.5, 4.5),
    targetX: dest.x,
    targetY: destY,
    targetZ: dest.z,
    hopOffset: 0,
    detourSign: 0,
    detourTimer: 0,
    navAnchorX: state.x,
    navAnchorZ: state.z,
    navProgressTimer: 0,
    stuckRecoveries: 0,
  };
}

/**
 * Advances one sparrow's autonomous state machine (ground foraging, hopping, treetop perching,
 * and undulating 3D valley-wide flight).
 */
export function stepSparrowBehavior(
  prev: SparrowState,
  dt: number,
  ctx: SparrowWorldContext,
): SparrowState {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  let s: SparrowState = {
    ...prev,
    stateTimer: prev.stateTimer + safeDt,
    wakeTimer: Math.max(0, (prev.wakeTimer ?? 0) - safeDt),
  };

  const shouldNightRoost = ctx.timeOfDay === 'night' && (s.wakeTimer ?? 0) <= 0;
  const targetSleep = s.activity === 'sleep' ? 1 : 0;
  const prevSleep = s.sleepBlend ?? 0;
  s.sleepBlend = prevSleep + (targetSleep - prevSleep) * (1 - Math.exp(-3.6 * safeDt));

  // Wake promptly at dawn if sleeping
  if (s.activity === 'sleep' && !shouldNightRoost) {
    s.activity = 'perch';
    s.stateTimer = 0;
    s.stateDuration = 1.4;
  }

  const perches = ctx.perches;
  const hasPerches = !!perches && perches.length > 0;
  const perchesHaveIds = hasPerches && perches[0].id !== undefined;

  // Keep perched & sleeping sparrows strictly locked to their live wooden branch
  // across tree growth, wind sway, and tree death/fall (never floating in midair!)
  if (s.activity === 'perch' || s.activity === 'sleep') {
    if (s.perchId) {
      const livePerch = findPerchById(perches, s.perchId);
      if (livePerch) {
        s.x = livePerch.x;
        s.y = livePerch.y;
        s.z = livePerch.z;
      } else {
        // Host tree died/fell/decomposed — immediately fly to a surviving wooden branch or meadow
        s.perchId = undefined;
        if (hasPerches) {
          const rPick = nextRng(s.rngState);
          s.rngState = rPick.next;
          const nextPerch = perches[(s.id * 2 + Math.floor(rPick.value * perches.length)) % perches.length];
          return startFlightTo(
            s,
            nextPerch.x,
            nextPerch.y,
            nextPerch.z,
            shouldNightRoost ? 'sleep' : 'perch',
            'fly',
            s.rngState,
            nextPerch.id,
          );
        }
        const safe = clampSparrowGroundSpot(s.x, s.z, ctx.pondExtent, ctx.obstacles);
        return startFlightTo(
          s,
          safe.x,
          groundHeightAt(safe.x, safe.z),
          safe.z,
          'look',
          'fly',
          s.rngState,
        );
      }
    } else if (perchesHaveIds) {
      // Elevated perched/sleeping sparrow without a bound branch ID: snap if touching a real branch, else fly to one
      let matched: SparrowPerch | undefined;
      let bestDistSq = 0.35 * 0.35;
      for (let i = 0; i < perches.length; i++) {
        const p = perches[i];
        const dSq = (p.x - s.x) ** 2 + (p.y - s.y) ** 2 + (p.z - s.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          matched = p;
        }
      }
      if (matched) {
        s.perchId = matched.id;
        s.x = matched.x;
        s.y = matched.y;
        s.z = matched.z;
      } else if (s.y - groundHeightAt(s.x, s.z) > 0.25) {
        const rPick = nextRng(s.rngState);
        s.rngState = rPick.next;
        const nextPerch = perches[(s.id * 2 + Math.floor(rPick.value * perches.length)) % perches.length];
        return startFlightTo(
          s,
          nextPerch.x,
          nextPerch.y,
          nextPerch.z,
          shouldNightRoost ? 'sleep' : 'perch',
          'fly',
          s.rngState,
          nextPerch.id,
        );
      }
    }
  }

  // Strictly diurnal habit: at night, sparrows fly up to a woven twig nest (when available) or wooden branch to sleep
  if (shouldNightRoost && s.activity !== 'fly' && s.activity !== 'flutter' && s.activity !== 'sleep') {
    const nestPerches = hasPerches ? perches.filter((p) => p.isNest) : [];
    const roostPool = nestPerches.length > 0 ? nestPerches : perches;
    const alreadyInNest =
      nestPerches.length === 0 ||
      (s.perchId !== undefined && nestPerches.some((p) => p.id === s.perchId));

    if ((s.activity === 'perch' && alreadyInNest) || !hasPerches) {
      s.activity = 'sleep';
      s.stateTimer = 0;
      s.stateDuration = 12.0;
      s.speed = 0;
      s.hopOffset = 0;
      if (!hasPerches) {
        s.y = groundHeightAt(s.x, s.z);
        s.perchId = undefined;
      }
      return s;
    }
    const rPick = nextRng(s.rngState);
    s.rngState = rPick.next;
    const chosenPool = roostPool ?? perches;
    const perch =
      nestPerches.length > 0
        ? nestPerches[s.id % nestPerches.length]
        : pickNearbyPerch(chosenPool, s.x, s.z, rPick.value, s.id, 4);
    return startFlightTo(s, perch.x, perch.y, perch.z, 'sleep', 'fly', s.rngState, perch.id);
  }

  if (s.activity === 'sleep') {
    s.speed = 0;
    s.hopOffset = 0;
    s.bankAngle *= Math.max(0, 1 - safeDt * 8);
    s.pitchAngle *= Math.max(0, 1 - safeDt * 8);
    s.headLookYaw *= Math.max(0, 1 - safeDt * 5);
    s.headLookTilt *= Math.max(0, 1 - safeDt * 5);
    return s;
  }

  // Twitchy curious sparrow head-glances while grounded or perched
  s.headLookTimer -= safeDt;
  if (s.headLookTimer <= 0) {
    const r1 = nextRng(s.rngState);
    const r2 = nextRng(r1.next);
    const r3 = nextRng(r2.next);
    s.rngState = r3.next;
    s.headLookTimer = 0.45 + r1.value * 1.15;
    s.headLookYaw = (r2.value - 0.5) * 1.15;
    s.headLookTilt = (r3.value - 0.5) * 0.42;
  }

  // 1. Flight & Flutter 3D parabolic arc with terrain clearance & smooth bank/pitch
  if (s.activity === 'fly' || s.activity === 'flutter') {
    // Track live branch motion/growth/survival while flying toward a wooden perch
    if (s.targetPerchId) {
      const liveTarget = findPerchById(perches, s.targetPerchId);
      if (liveTarget) {
        s.targetX = liveTarget.x;
        s.targetY = liveTarget.y;
        s.targetZ = liveTarget.z;
      } else if (s.flightLandingActivity === 'perch' || s.flightLandingActivity === 'sleep') {
        if (hasPerches) {
          const rPick = nextRng(s.rngState);
          s.rngState = rPick.next;
          const fallback = perches[Math.floor(rPick.value * perches.length)];
          s.targetPerchId = fallback.id;
          s.targetX = fallback.x;
          s.targetY = fallback.y;
          s.targetZ = fallback.z;
        } else {
          const safe = clampSparrowGroundSpot(s.targetX, s.targetZ, ctx.pondExtent, ctx.obstacles);
          s.targetPerchId = undefined;
          s.targetX = safe.x;
          s.targetY = groundHeightAt(safe.x, safe.z);
          s.targetZ = safe.z;
          s.flightLandingActivity = 'look';
        }
      }
    }

    const nextProgress = Math.min(1, s.flightProgress + safeDt / Math.max(0.25, s.flightDuration));
    const t = nextProgress;
    // Smooth ease-in-out on horizontal travel for graceful takeoff & landing flare
    const horizT = t * t * (3 - 2 * t);
    const nx = s.flightStartX + (s.targetX - s.flightStartX) * horizT;
    const nz = s.flightStartZ + (s.targetZ - s.flightStartZ) * horizT;

    // Parabolic flight arc with guaranteed clearance above intermediate valley hills
    const chordY = s.flightStartY + (s.targetY - s.flightStartY) * horizT;
    const arcLift = 4 * t * (1 - t) * s.flightArcPeak;
    const terrainBelow = groundHeightAt(nx, nz);
    const landingClearance = t > 0.85 ? ((1 - t) / 0.15) * 0.45 : 0.45;
    const ny = Math.max(chordY + arcLift, terrainBelow + landingClearance);

    const dx = nx - s.x;
    const dy = ny - s.y;
    const dz = nz - s.z;
    const horizStep = Math.hypot(dx, dz);
    const instSpeed = safeDt > 1e-4 ? Math.hypot(dx, dy, dz) / safeDt : 0;

    let nextYaw = s.yaw;
    let targetBank = 0;
    if (horizStep > 1e-4) {
      const moveYaw = Math.atan2(dx, dz);
      const yawDiff = wrapAngle(moveYaw - s.yaw);
      nextYaw = approachAngle(s.yaw, moveYaw, safeDt * 6.5);
      targetBank = clamp(-yawDiff * 1.4, -0.52, 0.52);
    }
    const targetPitch = horizStep > 1e-4 ? clamp(-Math.atan2(dy, horizStep), -0.55, 0.48) : 0;

    s.x = nx;
    s.y = ny;
    s.z = nz;
    s.yaw = nextYaw;
    s.speed = instSpeed;
    s.flightProgress = nextProgress;
    s.wingPhase += safeDt * (s.activity === 'flutter' ? 30.0 : 25.0);
    s.bankAngle += (targetBank - s.bankAngle) * Math.min(1, safeDt * 8.0);
    s.pitchAngle += (targetPitch - s.pitchAngle) * Math.min(1, safeDt * 7.5);
    s.hopOffset = 0;

    if (nextProgress >= 1) {
      const isElevatedLanding = s.flightLandingActivity === 'perch' || s.flightLandingActivity === 'sleep';
      const landY = isElevatedLanding ? s.targetY : groundHeightAt(s.targetX, s.targetZ);
      const r1 = nextRng(s.rngState);
      s.rngState = r1.next;
      s.x = s.targetX;
      s.y = landY;
      s.z = s.targetZ;
      s.perchId = isElevatedLanding ? s.targetPerchId : undefined;
      s.targetPerchId = undefined;
      s.speed = 0;
      s.bankAngle = 0;
      s.pitchAngle = 0;
      s.activity = shouldNightRoost && isElevatedLanding ? 'sleep' : s.flightLandingActivity === 'sleep' ? 'perch' : s.flightLandingActivity;
      s.stateTimer = 0;
      s.stateDuration =
        s.activity === 'sleep'
          ? 12.0
          : s.activity === 'perch'
            ? 3.8 + r1.value * 5.2
            : 1.6 + r1.value * 2.6;
    }
    return s;
  }

  // 2. Ground Hopping (brisk two-footed sparrow bounds)
  if (s.activity === 'hop') {
    const dx = s.targetX - s.x;
    const dz = s.targetZ - s.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.22 && s.stateTimer < s.stateDuration) {
      const obstacles = ctx.obstacles ?? [];
      const navProfile = buildSparrowNavProfile(ctx.pondExtent);
      const navMem = {
        detourSign: s.detourSign ?? 0,
        detourTimer: s.detourTimer ?? 0,
        navAnchorX: Number.isFinite(s.navAnchorX) ? s.navAnchorX : s.x,
        navAnchorZ: Number.isFinite(s.navAnchorZ) ? s.navAnchorZ : s.z,
        navProgressTimer: s.navProgressTimer ?? 0,
        stuckRecoveries: s.stuckRecoveries ?? 0,
      };
      const steer = computeSmartDetourSteering(
        s.x,
        s.z,
        s.yaw,
        s.targetX,
        s.targetZ,
        safeDt,
        navMem,
        navProfile,
        obstacles,
      );
      s.detourSign = steer.detourSign;
      s.detourTimer = steer.detourTimer;
      s.yaw = approachAngle(s.yaw, steer.desiredYaw, safeDt * 10.5);

      const prevCycle = s.hopPhase % 1;
      s.hopPhase += safeDt * 3.8; // brisk sparrow hop cadence (~3.8 hops/sec)
      const cycle = s.hopPhase % 1;
      const inAir = cycle < 0.72;
      const airT = inAir ? cycle / 0.72 : 0;
      s.hopOffset = inAir ? Math.sin(airT * Math.PI) * 0.17 : 0;

      const hopSpeed = inAir ? 1.55 : 0.12;
      const stepDist = Math.min(dist, hopSpeed * safeDt);
      const candX = s.x + Math.sin(s.yaw) * stepDist;
      const candZ = s.z + Math.cos(s.yaw) * stepDist;
      const safe = clampSparrowGroundSpot(candX, candZ, ctx.pondExtent, obstacles);
      s.x = safe.x;
      s.z = safe.z;
      s.y = groundHeightAt(s.x, s.z);
      s.speed = hopSpeed;
      s.bankAngle *= Math.max(0, 1 - safeDt * 8);
      s.pitchAngle *= Math.max(0, 1 - safeDt * 8);

      const rStuck = nextRng(s.rngState);
      s.rngState = rStuck.next;
      const newDist = Math.hypot(s.targetX - s.x, s.targetZ - s.z);
      const stuck = updateStuckTracker(
        s.x,
        s.z,
        safeDt,
        {
          ...navMem,
          detourSign: s.detourSign,
          detourTimer: s.detourTimer,
          bestGoalDist: s.bestGoalDist,
          orbitTimer: s.orbitTimer,
        },
        steer.blockedRatio,
        rStuck.value,
        newDist,
      );
      s.navAnchorX = stuck.navAnchorX;
      s.navAnchorZ = stuck.navAnchorZ;
      s.navProgressTimer = stuck.navProgressTimer;
      s.bestGoalDist = stuck.bestGoalDist;
      s.orbitTimer = stuck.orbitTimer;
      s.detourSign = stuck.detourSign;
      s.detourTimer = stuck.detourTimer;
      s.stuckRecoveries = stuck.stuckRecoveries;

      // If blocked on the ground while hopping, a sparrow naturally takes flight over the obstacle!
      if (stuck.action === 'reroute') {
        return startFlightTo(
          s,
          s.targetX,
          groundHeightAt(s.targetX, s.targetZ),
          s.targetZ,
          'look',
          'fly',
          s.rngState,
        );
      }

      // Tiny wing-flick assist if jumping cleanly
      if (cycle < prevCycle) {
        s.wingPhase += 0.6;
      }
      return s;
    }

    // Arrived — transition cleanly to peck or alert look
    const r1 = nextRng(s.rngState);
    s.rngState = r1.next;
    s.hopOffset = 0;
    s.speed = 0;
    s.y = groundHeightAt(s.x, s.z);
    s.activity = r1.value < 0.58 ? 'peck' : 'look';
    s.stateTimer = 0;
    s.stateDuration = 1.6 + r1.value * 2.4;
    return s;
  }

  // 3. Ground Pecking, Alert Looking, or Treetop Perching
  s.speed = 0;
  s.hopOffset = 0;
  s.bankAngle *= Math.max(0, 1 - safeDt * 8);
  s.pitchAngle *= Math.max(0, 1 - safeDt * 8);
  if (s.activity === 'peck') {
    s.peckPhase += safeDt * 6.5;
    s.y = groundHeightAt(s.x, s.z);
  } else if (s.activity === 'look') {
    s.y = groundHeightAt(s.x, s.z);
  }

  // Choose next natural behavior when current state timer completes
  if (s.stateTimer >= s.stateDuration) {
    const r1 = nextRng(s.rngState);
    const r2 = nextRng(r1.next);
    const r3 = nextRng(r2.next);
    s.rngState = r3.next;

    const shelterBias =
      ctx.timeOfDay === 'night' || ctx.weather === 'rain' || ctx.weather === 'snow';

    // When perched in bad weather or night, mostly stay cozy or hop to another branch
    if (shelterBias && hasPerches) {
      if (s.activity === 'perch' && r1.value < 0.58) {
        s.stateTimer = 0;
        s.stateDuration = 4.5 + r2.value * 5.0;
        return s;
      }
      const pIdx = Math.floor(r2.value * perches.length);
      const perch = perches[pIdx];
      return startFlightTo(s, perch.x, perch.y, perch.z, 'perch', 'fly', s.rngState, perch.id);
    }

    // Daytime fair-weather autonomous cycle:
    // ~36% valley-wide flight to meadow or fallen apple, ~26% treetop perch flight, ~22% meadow hop, ~16% peck/look
    const roll = r1.value;
    if (s.activity !== 'perch' && roll < 0.24) {
      // Short brisk ground hop (occasionally near a peer or fallen apple!)
      let dest = pickGroundWaypoint(s.x, s.z, s.rngState, ctx.pondExtent, ctx.obstacles, false);
      s.rngState = dest.nextRng;
      if (ctx.appleSpots && ctx.appleSpots.length > 0 && r2.value < 0.35) {
        const apple = ctx.appleSpots[Math.floor(r3.value * ctx.appleSpots.length)];
        if (Math.hypot(apple.x - s.x, apple.z - s.z) < 8.5) {
          const safe = clampSparrowGroundSpot(apple.x + 0.45, apple.z + 0.35, ctx.pondExtent, ctx.obstacles);
          dest = { x: safe.x, z: safe.z, nextRng: s.rngState };
        }
      }
      return {
        ...s,
        activity: 'hop',
        stateTimer: 0,
        stateDuration: 3.6 + r2.value * 2.2,
        targetX: dest.x,
        targetY: groundHeightAt(dest.x, dest.z),
        targetZ: dest.z,
        detourSign: 0,
        detourTimer: 0,
        navAnchorX: s.x,
        navAnchorZ: s.z,
        navProgressTimer: 0,
        stuckRecoveries: 0,
      };
    }

    if (roll < 0.62) {
      // Sweeping flight across the entire landscaped valley (or grouping briefly near peers)
      let destX: number;
      let destZ: number;
      if (ctx.peerPositions && ctx.peerPositions.length > 0 && r2.value < 0.28) {
        const peer = ctx.peerPositions[Math.floor(r3.value * ctx.peerPositions.length)];
        const safe = clampSparrowGroundSpot(
          peer.x + (r2.value - 0.5) * 4.5,
          peer.z + (r3.value - 0.5) * 4.5,
          ctx.pondExtent,
          ctx.obstacles,
        );
        destX = safe.x;
        destZ = safe.z;
      } else {
        const wp = pickGroundWaypoint(s.x, s.z, s.rngState, ctx.pondExtent, ctx.obstacles, true);
        s.rngState = wp.nextRng;
        destX = wp.x;
        destZ = wp.z;
      }
      return startFlightTo(
        s,
        destX,
        groundHeightAt(destX, destZ),
        destZ,
        r3.value < 0.55 ? 'peck' : 'look',
        'fly',
        s.rngState,
      );
    }

    if (roll < 0.86 && hasPerches) {
      // Fly up to perch on a sunlit tree crown / orchard branch anywhere in the valley
      const pIdx = Math.floor(r2.value * perches.length);
      const perch = perches[pIdx];
      return startFlightTo(s, perch.x, perch.y, perch.z, 'perch', 'fly', s.rngState, perch.id);
    }

    // Brief peck or alert look in place
    s.activity = s.activity === 'perch' ? 'perch' : r2.value < 0.55 ? 'peck' : 'look';
    s.stateTimer = 0;
    s.stateDuration = 1.6 + r3.value * 2.4;
  }

  return s;
}

/**
 * Pure kinematic pose solver for a storybook Eurasian tree sparrow (`麻雀`).
 */
export function computeSparrowPose(
  state: SparrowState,
  elapsed: number,
  windStrength: number,
): SparrowPoseAngles {
  const isAirborne = state.activity === 'fly' || state.activity === 'flutter';
  const isPecking = state.activity === 'peck';
  const isHopping = state.activity === 'hop';
  const sleep = state.sleepBlend ?? (state.activity === 'sleep' ? 1 : 0);
  const awake = Math.max(0, 1 - sleep);

  // Wing spread & authentic passerine flap-and-glide rhythm
  let wingSpread = 0;
  let wingFlapZ = 0;
  let wingSweepY = 0;
  let legTuck = 0;
  let bodyBobY = 0;
  let bodyPitchX = 0;
  let tailPitchX = 0.24; // jaunty upturned sparrow tail at rest

  if (isAirborne) {
    // Passerines alternate brisk bursts of wingbeats with brief tucked glides!
    const burstCycle = (state.wingPhase * 0.11) % 1;
    const isGliding = state.activity === 'fly' && burstCycle > 0.76 && state.flightProgress > 0.14 && state.flightProgress < 0.86;
    wingSpread = isGliding ? 0.65 : 1.0;
    wingFlapZ = isGliding ? 0.16 : Math.sin(state.wingPhase) * 0.92 + 0.12;
    wingSweepY = isGliding ? -0.32 : Math.cos(state.wingPhase) * 0.18;
    legTuck = 1.0;
    bodyBobY = isGliding ? -0.02 : -Math.sin(state.wingPhase) * 0.035;
    bodyPitchX = state.pitchAngle;
    tailPitchX = -0.12 - state.pitchAngle * 0.4;
  } else if (isHopping) {
    const airRatio = clamp(state.hopOffset / 0.17, 0, 1);
    wingSpread = airRatio * 0.28;
    wingFlapZ = airRatio * 0.42;
    legTuck = airRatio * 0.35;
    bodyPitchX = -0.14 + airRatio * 0.22;
    tailPitchX = 0.34 + airRatio * 0.22;
  } else if (isPecking) {
    const peckPulse = Math.max(0, Math.sin(state.peckPhase));
    const sharpPeck = peckPulse * peckPulse * peckPulse;
    bodyPitchX = 0.18 + sharpPeck * 0.68;
    tailPitchX = 0.28 + sharpPeck * 0.42;
    bodyBobY = -sharpPeck * 0.04;
  } else {
    // Perched / looking / roosting asleep — feet stay planted gripping the branch while puffed belly settles down
    const awakeBob = Math.sin(elapsed * 3.4 + state.id * 1.9) * 0.008;
    const sleepBob = Math.sin(elapsed * 1.65 + state.id * 1.9) * 0.009 - 0.024;
    bodyBobY = awakeBob * awake + sleepBob * sleep;
    bodyPitchX = -0.06 * awake + 0.08 * sleep;
    tailPitchX = (0.26 + Math.sin(elapsed * 2.6 + state.id) * 0.07 + windStrength * 0.04) * awake - 0.04 * sleep;
    legTuck = 0;
  }

  // Head pitch, yaw & iconic curious bird head-tilt (or tucked warmly into feathers when asleep)
  let headPitchX = 0;
  let headYawY = 0;
  let headRollZ = 0;
  if (isAirborne) {
    headPitchX = -bodyPitchX * 0.55;
    headYawY = 0;
    headRollZ = -state.bankAngle * 0.35;
  } else if (isPecking) {
    const peckPulse = Math.max(0, Math.sin(state.peckPhase));
    headPitchX = 0.24 + peckPulse * peckPulse * 0.52;
    headYawY = Math.sin(state.peckPhase * 0.35) * 0.16;
  } else {
    const tuckDir = state.id % 2 === 0 ? 1 : -1;
    headPitchX = -0.05 * awake + 0.34 * sleep;
    headYawY = state.headLookYaw * awake + tuckDir * 0.68 * sleep;
    headRollZ = state.headLookTilt * awake + tuckDir * 0.22 * sleep;
  }

  // Periodic natural blink -> tightly closed eyes when roosting asleep
  const blinkPhase = (elapsed * 0.29 + state.id * 0.41) % 1;
  const awakeBlink = blinkPhase > 0.965 ? 0.12 : 1.0;
  const blinkScaleY = awakeBlink * awake + 0.08 * sleep;

  return {
    bodyPitchX,
    bodyRollZ: state.bankAngle,
    bodyBobY,
    headPitchX,
    headYawY,
    headRollZ,
    tailPitchX,
    wingSpread,
    wingFlapZ,
    wingSweepY,
    legTuck,
    hopOffset: state.hopOffset,
    blinkScaleY,
  };
}
