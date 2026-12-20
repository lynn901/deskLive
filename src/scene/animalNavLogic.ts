import {
  groundHeightAt,
  pondDistanceInfo,
  pondLocalToWorld,
  type AnimalObstacle,
  type Vec2,
} from './terrainMath';

export interface RoamBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface AnimalNavMemory {
  /** Committed tangent detour side: -1 (right/CW), 0 (none), +1 (left/CCW). */
  detourSign: number;
  /** Seconds remaining to stay committed to the current detour side. */
  detourTimer: number;
  /** Position anchor used to detect stalls / insufficient net progress. */
  navAnchorX: number;
  navAnchorZ: number;
  /** Seconds spent locomoting without moving past the progress threshold from anchor. */
  navProgressTimer: number;
  /** Closest distance to current target achieved so far on this leg (detects endless orbiting). */
  bestGoalDist?: number;
  /** Seconds elapsed without reducing distance to the current target. */
  orbitTimer?: number;
  /** Consecutive stuck-recovery escalations on the current leg. */
  stuckRecoveries: number;
}

export interface NavProfile {
  /** Added on top of each obstacle's base radius for hard collision resolution. */
  obstaclePadding: number;
  /** Soft lookahead clearance margin around obstacles when scoring candidate rays. */
  steerClearance: number;
  /** Normalized pond shoreline distance below which the point is considered wet/unsafe. */
  pondHardMargin: number;
  /** Normalized pond shoreline distance where soft detour steering begins. */
  pondSteerMargin: number;
  /** Forward lookahead ray distance in meters. */
  lookaheadDist: number;
  /** World roaming bounds. */
  bounds: RoamBounds;
}

export interface DetourSteeringResult {
  desiredYaw: number;
  detourSign: number;
  detourTimer: number;
  /** 0 = completely open ahead, 1 = completely blocked immediately ahead. */
  blockedRatio: number;
  /** True when the chosen steering direction is sharply detouring around an obstacle. */
  isDetouring: boolean;
}

export interface StuckUpdateResult {
  navAnchorX: number;
  navAnchorZ: number;
  navProgressTimer: number;
  bestGoalDist: number;
  orbitTimer: number;
  detourSign: number;
  detourTimer: number;
  stuckRecoveries: number;
  /** 'none' | 'flip_detour' | 'reroute' */
  action: 'none' | 'flip_detour' | 'reroute';
}

export interface RayClearance {
  /** 0..1 fraction of ray length completely clear of obstacles, pond, and world edge. */
  freeFraction: number;
  /** 0..1 normalized minimum side clearance along the clear portion of the ray. */
  minClearance: number;
}

// 17 candidate steering angle offsets (radians) covering forward, gentle curve, wide curve, and U-pocket escape
const CANDIDATE_OFFSETS_RAD: ReadonlyArray<number> = [
  0,
  0.24, -0.24,
  0.50, -0.50,
  0.80, -0.80,
  1.14, -1.14,
  1.52, -1.52,
  1.94, -1.94,
  2.38, -2.38,
  2.84, -2.84,
];

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Multi-pass safe position resolver.
 * Unlike single-pass clamping (which can push an animal out of obstacle A directly into obstacle B
 * or the pond, causing frame-to-frame ping-ponging), this relaxes across up to 4 passes with
 * accumulated separation vectors so positions settle cleanly outside every obstacle and the pond.
 */
export function resolveSafeAnimalPosition(
  x: number,
  z: number,
  obstaclePadding: number,
  pondHardMargin: number,
  bounds: RoamBounds,
  obstacles: ReadonlyArray<AnimalObstacle>,
): Vec2 {
  let cx = Math.max(bounds.minX, Math.min(bounds.maxX, x));
  let cz = Math.max(bounds.minZ, Math.min(bounds.maxZ, z));

  for (let pass = 0; pass < 4; pass++) {
    let pushedAny = false;

    // 1. Keep dry outside organic pond shoreline
    const pondInfo = pondDistanceInfo(cx, cz);
    if (pondInfo.normalizedDist < pondHardMargin) {
      const pushR = pondInfo.radius * (pondHardMargin + 0.025);
      const pushed = pondLocalToWorld(
        Math.cos(pondInfo.angle) * pushR,
        Math.sin(pondInfo.angle) * pushR,
      );
      cx = Math.max(bounds.minX, Math.min(bounds.maxX, pushed.x));
      cz = Math.max(bounds.minZ, Math.min(bounds.maxZ, pushed.z));
      pushedAny = true;
    }

    // 2. Accumulate separation pushes from all overlapping obstacles simultaneously
    let sepX = 0;
    let sepZ = 0;
    let overlapCount = 0;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const minR = Math.max(0.42, obs.radius + obstaclePadding);
      const dx = cx - obs.x;
      const dz = cz - obs.z;
      if (Math.abs(dx) >= minR || Math.abs(dz) >= minR) continue;
      const dSq = dx * dx + dz * dz;
      if (dSq < minR * minR) {
        const d = Math.sqrt(dSq);
        const nx = d > 1e-4 ? dx / d : Math.cos((i * 1.618) % (Math.PI * 2));
        const nz = d > 1e-4 ? dz / d : Math.sin((i * 1.618) % (Math.PI * 2));
        const pen = minR - d + 0.04;
        sepX += nx * pen;
        sepZ += nz * pen;
        overlapCount++;
      }
    }

    if (overlapCount > 0) {
      // Scale slightly if pushed by multiple overlapping bushes so we escape the cluster cleanly
      const scale = overlapCount > 1 ? 1.05 / Math.sqrt(overlapCount) : 1.0;
      cx = Math.max(bounds.minX, Math.min(bounds.maxX, cx + sepX * scale));
      cz = Math.max(bounds.minZ, Math.min(bounds.maxZ, cz + sepZ * scale));
      pushedAny = true;
    }

    if (!pushedAny) break;
  }

  return { x: cx, z: cz };
}

/**
 * Probes a single forward ray from (x, z) along `yaw` up to `probeDist`, checking:
 * - world roam boundaries,
 * - organic pond shoreline margin,
 * - all nearby tree/bush obstacles.
 */
export function measureRayClearance(
  x: number,
  z: number,
  yaw: number,
  probeDist: number,
  profile: NavProfile,
  obstacles: ReadonlyArray<AnimalObstacle>,
): RayClearance {
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const steps = 5;
  const edgeMargin = 1.25;
  let freeFraction = 1.0;
  let minClearance = 1.0;

  // Quick bounding box of the ray segment to skip distant obstacles cheaply
  const endX = x + sinY * probeDist;
  const endZ = z + cosY * probeDist;
  const maxCheckRadius = 2.6 + profile.steerClearance;
  const segMinX = Math.min(x, endX) - maxCheckRadius;
  const segMaxX = Math.max(x, endX) + maxCheckRadius;
  const segMinZ = Math.min(z, endZ) - maxCheckRadius;
  const segMaxZ = Math.max(z, endZ) + maxCheckRadius;

  // Check world boundary & pond at sample points along the ray
  for (let s = 1; s <= steps; s++) {
    const frac = s / steps;
    const px = x + sinY * (probeDist * frac);
    const pz = z + cosY * (probeDist * frac);

    if (
      px < profile.bounds.minX + edgeMargin ||
      px > profile.bounds.maxX - edgeMargin ||
      pz < profile.bounds.minZ + edgeMargin ||
      pz > profile.bounds.maxZ - edgeMargin
    ) {
      const boundFrac = Math.max(0, (s - 1) / steps);
      if (boundFrac < freeFraction) freeFraction = boundFrac;
      minClearance = Math.min(minClearance, 0.05);
      break;
    }

    const pond = pondDistanceInfo(px, pz);
    if (pond.normalizedDist < profile.pondHardMargin + 0.04) {
      const pondFrac = Math.max(0, (s - 1) / steps);
      if (pondFrac < freeFraction) freeFraction = pondFrac;
      minClearance = 0;
      break;
    } else if (pond.normalizedDist < profile.pondSteerMargin) {
      const clear =
        (pond.normalizedDist - (profile.pondHardMargin + 0.04)) /
        Math.max(0.08, profile.pondSteerMargin - (profile.pondHardMargin + 0.04));
      if (clear < minClearance) minClearance = Math.max(0, clear);
    }
  }

  // Exact analytical ray-circle intersection against obstacles inside segment AABB
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (
      obs.x < segMinX ||
      obs.x > segMaxX ||
      obs.z < segMinZ ||
      obs.z > segMaxZ
    ) {
      continue;
    }

    const hardR = Math.max(0.45, obs.radius + profile.obstaclePadding + 0.08);
    const softR = hardR + profile.steerClearance;

    // Project obstacle center onto ray starting at (x, z)
    const relX = obs.x - x;
    const relZ = obs.z - z;
    const along = relX * sinY + relZ * cosY;
    if (along < -hardR || along > probeDist + softR) continue;

    // Closest point on the ray segment [0, probeDist] to obstacle center
    const clampedAlong = Math.max(0, Math.min(probeDist, along));
    const closestX = x + sinY * clampedAlong;
    const closestZ = z + cosY * clampedAlong;
    const perpDist = Math.hypot(obs.x - closestX, obs.z - closestZ);

    if (perpDist < hardR) {
      // Exact hit distance along ray
      const perpSq = Math.max(0, relX * relX + relZ * relZ - along * along);
      const chordHalf = Math.sqrt(Math.max(0, hardR * hardR - perpSq));
      const hitDist = Math.max(0, along - chordHalf);
      const frac = Math.min(1, hitDist / Math.max(0.1, probeDist));
      if (frac < freeFraction) freeFraction = frac;
      minClearance = 0;
    } else if (perpDist < softR) {
      const clear = (perpDist - hardR) / Math.max(0.1, softR - hardR);
      if (clear < minClearance) minClearance = clear;
    }
  }

  return { freeFraction, minClearance };
}

/**
 * Context-based multi-ray steering with committed detour-side memory.
 *
 * Solves all classic potential-field failure modes:
 * 1. Sees tree clusters, narrow bush gaps, and the pond 3-5 meters ahead instead of waiting until collision.
 * 2. Evaluates a full angular fan of candidate directions and picks wide open corridors.
 * 3. Commits to curving around the SAME side (`detourSign`) until the path ahead clears, eliminating
 *    left/right heading oscillation at pond banks and tree clusters.
 * 4. When `stuckTime` rises (e.g., deep inside a U-shaped bush pocket), reduces goal attraction so the
 *    animal cleanly backs out / arcs around the pocket opening!
 */
export function computeSmartDetourSteering(
  x: number,
  z: number,
  currentYaw: number,
  targetX: number,
  targetZ: number,
  dt: number,
  nav: AnimalNavMemory,
  profile: NavProfile,
  obstacles: ReadonlyArray<AnimalObstacle>,
  peerPositions?: ReadonlyArray<Vec2>,
): DetourSteeringResult {
  const dx = targetX - x;
  const dz = targetZ - z;
  const dist = Math.hypot(dx, dz);
  const goalYaw = dist > 1e-4 ? Math.atan2(dx, dz) : currentYaw;
  const probeDist = Math.min(profile.lookaheadDist, Math.max(0.75, dist - 0.1));

  // Check if direct line toward goal is cleanly open
  const directClear = measureRayClearance(x, z, goalYaw, probeDist, profile, obstacles);

  let nextDetourSign = nav.detourSign;
  let nextDetourTimer = Math.max(0, nav.detourTimer - dt);

  // Fast path: direct line to goal is open and we are not in an active escape/detour
  const hasNearbyPeer =
    peerPositions &&
    peerPositions.some((p) => {
      const pd = Math.hypot(x - p.x, z - p.z);
      return pd > 0.001 && pd < 0.9;
    });

  if (
    directClear.freeFraction >= 0.99 &&
    directClear.minClearance >= 0.42 &&
    nextDetourTimer <= 0.15 &&
    nav.navProgressTimer < 0.4 &&
    !hasNearbyPeer
  ) {
    return {
      desiredYaw: goalYaw,
      detourSign: 0,
      detourTimer: 0,
      blockedRatio: 0,
      isDetouring: false,
    };
  }

  // If the direct line just opened up nicely while detouring, decay detour commitment faster
  if (directClear.freeFraction >= 0.99 && directClear.minClearance >= 0.52) {
    nextDetourTimer = Math.max(0, nextDetourTimer - dt * 2.4);
  }

  // When stuck or actively curving out of a pocket, relax goal pull so wide escape rays win decisively
  const escapeUrgency = Math.min(1, nav.navProgressTimer / 0.75 + nav.stuckRecoveries * 0.55);
  const goalWeight = 1.18 * (1 - 0.65 * escapeUrgency);
  const detourCommitWeight = nextDetourTimer > 0 && nextDetourSign !== 0 ? 0.62 : 0;

  let bestScore = -Infinity;
  let bestYaw = goalYaw;
  let bestOffset = 0;
  let bestFree = 0;

  for (let i = 0; i < CANDIDATE_OFFSETS_RAD.length; i++) {
    const offset = CANDIDATE_OFFSETS_RAD[i];
    const candYaw = wrapAngleRad(goalYaw + offset);
    const clearance = measureRayClearance(x, z, candYaw, probeDist, profile, obstacles);

    // 1. Goal alignment (cos(0)=1, cos(pi)=-1)
    const goalScore = Math.cos(offset) * goalWeight;

    // 2. Unobstructed ray length & corridor width (strongly reject rays blocked at short range!)
    const immediateBlockPenalty = clearance.freeFraction < 0.38 ? -1.45 : 0;
    const freeScore =
      clearance.freeFraction * 3.15 + clearance.minClearance * 0.88 + immediateBlockPenalty;

    // 3. Heading momentum (prevents frame-to-frame flip-flopping between equally good sides)
    const turnFromCurrent = wrapAngleRad(candYaw - currentYaw);
    const momentumScore = Math.cos(turnFromCurrent) * 0.46;

    // 4. Detour side commitment (stay on chosen left or right arc around a tree cluster or pond!)
    let commitScore = 0;
    if (detourCommitWeight > 0 && Math.abs(offset) > 0.15) {
      const offsetSign = Math.sign(offset);
      commitScore = offsetSign === nextDetourSign ? detourCommitWeight : -detourCommitWeight * 0.65;
    }

    // 5. Gentle separation from nearby sibling animals (e.g., rabbits)
    let peerPenalty = 0;
    if (peerPositions && peerPositions.length > 0) {
      const sinC = Math.sin(candYaw);
      const cosC = Math.cos(candYaw);
      for (let p = 0; p < peerPositions.length; p++) {
        const peer = peerPositions[p];
        const px = peer.x - x;
        const pz = peer.z - z;
        const pd = Math.hypot(px, pz);
        if (pd > 0.001 && pd < 1.05) {
          const towardPeer = (px * sinC + pz * cosC) / pd;
          if (towardPeer > 0) {
            peerPenalty += towardPeer * (1.05 - pd) * 1.4;
          }
        }
      }
    }

    const totalScore = goalScore + freeScore + momentumScore + commitScore - peerPenalty;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestYaw = candYaw;
      bestOffset = offset;
      bestFree = clearance.freeFraction;
    }
  }

  const isDetouring = Math.abs(bestOffset) > 0.28 || directClear.freeFraction < 0.92;
  if (Math.abs(bestOffset) > 0.30) {
    nextDetourSign = Math.sign(bestOffset);
    nextDetourTimer = Math.max(nextDetourTimer, 1.45);
  } else if (nextDetourTimer <= 0) {
    nextDetourSign = 0;
  }

  return {
    desiredYaw: bestYaw,
    detourSign: nextDetourSign,
    detourTimer: nextDetourTimer,
    blockedRatio: Math.max(0, 1 - bestFree),
    isDetouring,
  };
}

/**
 * Monitors real world-space displacement AND goal closure while locomoting:
 * 1. Spatial stall: if the animal fails to move >= 0.48m from its anchor for ~0.95s,
 *    first flips detour side to sweep out of a pocket; if still stalled, triggers 'reroute'.
 * 2. Orbit / unreachable-target guard: if the animal keeps circling an obstacle ring without
 *    reducing its best distance to the target for > 5.0s (e.g. target sealed inside thickets),
 *    triggers 'reroute' cleanly instead of orbiting forever.
 */
export function updateStuckTracker(
  x: number,
  z: number,
  dt: number,
  nav: AnimalNavMemory,
  blockedRatio: number,
  randVal: number,
  distToGoal?: number,
): StuckUpdateResult {
  // Track goal closure so animals cannot circle endlessly around an unreachable obstacle ring
  let bestGoalDist =
    typeof nav.bestGoalDist === 'number' && Number.isFinite(nav.bestGoalDist)
      ? nav.bestGoalDist
      : distToGoal ?? Infinity;
  let orbitTimer = nav.orbitTimer ?? 0;

  if (typeof distToGoal === 'number' && Number.isFinite(distToGoal)) {
    if (distToGoal < bestGoalDist - 0.35) {
      bestGoalDist = distToGoal;
      orbitTimer = 0;
    } else {
      orbitTimer += dt;
    }

    const orbitLimit = distToGoal < 8.5 ? 5.2 : 7.5;
    if (orbitTimer >= orbitLimit) {
      return {
        navAnchorX: x,
        navAnchorZ: z,
        navProgressTimer: 0,
        bestGoalDist: Infinity,
        orbitTimer: 0,
        detourSign: 0,
        detourTimer: 0,
        stuckRecoveries: 0,
        action: 'reroute',
      };
    }
  }

  const moved = Math.hypot(x - nav.navAnchorX, z - nav.navAnchorZ);
  if (moved >= 0.48) {
    return {
      navAnchorX: x,
      navAnchorZ: z,
      navProgressTimer: 0,
      bestGoalDist,
      orbitTimer,
      detourSign: nav.detourSign,
      detourTimer: nav.detourTimer,
      stuckRecoveries: 0,
      action: 'none',
    };
  }

  // Advance stall timer faster if immediately boxed in
  const rate = blockedRatio > 0.65 ? 1.5 : 1.0;
  const nextTimer = nav.navProgressTimer + dt * rate;

  if (nextTimer < 0.95) {
    return {
      navAnchorX: nav.navAnchorX,
      navAnchorZ: nav.navAnchorZ,
      navProgressTimer: nextTimer,
      bestGoalDist,
      orbitTimer,
      detourSign: nav.detourSign,
      detourTimer: nav.detourTimer,
      stuckRecoveries: nav.stuckRecoveries,
      action: 'none',
    };
  }

  // Stage 1: Commit strongly to opposite/fresh detour side to sweep out of U-shaped pocket
  if (nav.stuckRecoveries < 1) {
    const newSign = nav.detourSign !== 0 ? -nav.detourSign : randVal < 0.5 ? 1 : -1;
    return {
      navAnchorX: x,
      navAnchorZ: z,
      navProgressTimer: 0,
      bestGoalDist,
      orbitTimer,
      detourSign: newSign,
      detourTimer: 2.6,
      stuckRecoveries: nav.stuckRecoveries + 1,
      action: 'flip_detour',
    };
  }

  // Stage 2: Still stalled after trying detour -> abandon blocked target and re-route cleanly
  return {
    navAnchorX: x,
    navAnchorZ: z,
    navProgressTimer: 0,
    bestGoalDist: Infinity,
    orbitTimer: 0,
    detourSign: 0,
    detourTimer: 0,
    stuckRecoveries: 0,
    action: 'reroute',
  };
}

/**
 * Picks an escape waypoint guaranteed to start along an open direction from (x, z)
 * so an animal that re-routes out of a dense thicket never immediately picks another
 * target directly behind the same thicket wall.
 */
export function pickOpenEscapeWaypoint(
  x: number,
  z: number,
  profile: NavProfile,
  obstacles: ReadonlyArray<AnimalObstacle>,
  randFn: () => number,
  minDist = 4.5,
  maxDist = 18.0,
): Vec2 {
  // Scan 12 evenly spaced directions around the animal and rank by open ray distance
  const dirCount = 12;
  const baseAngle = randFn() * Math.PI * 2;
  let bestAngle = baseAngle;
  let bestScore = -Infinity;

  for (let i = 0; i < dirCount; i++) {
    const angle = wrapAngleRad(baseAngle + (i / dirCount) * Math.PI * 2);
    const clear = measureRayClearance(
      x,
      z,
      angle,
      Math.max(4.5, profile.lookaheadDist + 1.2),
      profile,
      obstacles,
    );
    const score = clear.freeFraction * 2.2 + clear.minClearance + randFn() * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestAngle = angle;
    }
  }

  // Sample distances along the clearest open corridor
  for (let attempt = 0; attempt < 10; attempt++) {
    const jitter = (randFn() - 0.5) * 0.65;
    const ang = bestAngle + jitter;
    const dist = minDist + randFn() * (maxDist - minDist);
    const cx = x + Math.sin(ang) * dist;
    const cz = z + Math.cos(ang) * dist;

    if (
      cx >= profile.bounds.minX + 1.5 &&
      cx <= profile.bounds.maxX - 1.5 &&
      cz >= profile.bounds.minZ + 1.5 &&
      cz <= profile.bounds.maxZ - 1.5 &&
      Number.isFinite(groundHeightAt(cx, cz))
    ) {
      const pond = pondDistanceInfo(cx, cz);
      if (pond.normalizedDist >= profile.pondHardMargin + 0.08) {
        let clearObs = true;
        for (let k = 0; k < obstacles.length; k++) {
          const obs = obstacles[k];
          const minR = obs.radius + profile.obstaclePadding + 0.35;
          const dx = cx - obs.x;
          const dz = cz - obs.z;
          if (Math.abs(dx) < minR && Math.abs(dz) < minR && dx * dx + dz * dz < minR * minR) {
            clearObs = false;
            break;
          }
        }
        if (clearObs) {
          return { x: cx, z: cz };
        }
      }
    }
  }

  return resolveSafeAnimalPosition(
    x + Math.sin(bestAngle) * 7.5,
    z + Math.cos(bestAngle) * 7.5,
    profile.obstaclePadding,
    profile.pondHardMargin,
    profile.bounds,
    obstacles,
  );
}
