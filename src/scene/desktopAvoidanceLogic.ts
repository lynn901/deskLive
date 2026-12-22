/**
 * Pure desktop obstacle avoidance logic (DOM-free, deterministic, unit-testable).
 *
 * Coordinate convention (Bridge Contract v1):
 * - Normalized viewport coordinates [0..1] x [0..1]
 * - Origin (0, 0) is the top-left corner of the screen; x grows right, y grows down.
 */

export type DesktopObstacleKind =
  | 'file'
  | 'folder'
  | 'widget'
  | 'dock'
  | 'menubar'
  | 'window';

export interface DesktopObstacleRect {
  id: string;
  kind: DesktopObstacleKind;
  label?: string;
  /** Left edge in [0..1] normalized screen width. */
  x: number;
  /** Top edge in [0..1] normalized screen height. */
  y: number;
  /** Width in [0..1] normalized screen width. */
  width: number;
  /** Height in [0..1] normalized screen height. */
  height: number;
}

export interface DesktopObstaclesPayload {
  screenWidth: number;
  screenHeight: number;
  updatedAt: number;
  hasAccessibilityPermission: boolean;
  obstacles: DesktopObstacleRect[];
  /** Obstacles across all connected displays normalized to the unified desktop span `[0..1]`. */
  globalObstacles?: DesktopObstacleRect[];
  /** Per-display normalized obstacles keyed by `screenKey` for parallel multi-viewpoint avoidance. */
  obstaclesByScreen?: Record<string, DesktopObstacleRect[]>;
}

export interface SafeCompositionZone {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  area: number;
  /** Fraction [0..1] of viewport cells covered by obstacles. */
  coverageRatio: number;
}

export interface DesktopAvoidanceLayout {
  enabled: boolean;
  obstacles: DesktopObstacleRect[];
  safeZone: SafeCompositionZone;
  /**
   * Normalized horizontal offset for Three.js `PerspectiveCamera.setViewOffset`:
   *   `viewOffsetX = cameraOffsetX * viewportWidth`
   * Positive values shift the rendered scene LEFT (toward a left-side clear zone).
   */
  cameraOffsetX: number;
  /**
   * Normalized vertical offset for Three.js `PerspectiveCamera.setViewOffset`:
   *   `viewOffsetY = cameraOffsetY * viewportHeight`
   * Positive values shift the rendered scene UP (toward an upper clear zone).
   */
  cameraOffsetY: number;
  /** Logical screen-space shift of focal point (`safeZone.centerX - 0.5`). */
  focalShiftX: number;
  /** Logical screen-space shift of focal point (`safeZone.centerY - 0.5`). */
  focalShiftY: number;
}

export interface UiSafeMargins {
  /** Top margin in px for the top-left header/title block. */
  headerTopPx: number;
  /** Left margin in px for the top-left header/title block. */
  headerLeftPx: number;
  /** Bottom margin in px for the bottom control dock. */
  dockBottomPx: number;
  /** Horizontal left inset in px (clears left-side Dock if present). */
  dockLeftPx: number;
  /** Horizontal right inset in px (clears right-side Dock if present). */
  dockRightPx: number;
}

export interface ScreenVisibilityEvaluation {
  visible: boolean;
  occluded: boolean;
  /** Visibility preference score in [0..1]; 1 = wide-open center, 0 = directly behind obstacle. */
  visibilityScore: number;
  screenU: number;
  screenV: number;
  blockingObstacleId: string | null;
}

export interface ProjectedNdcPoint {
  ndcX: number;
  ndcY: number;
  /** False when behind camera or beyond clip planes. */
  inFront: boolean;
}

export type DesktopSimulationPresetId =
  | 'none'
  | 'right-icons-left-widget'
  | 'scattered-widgets'
  | 'left-dock-heavy';

export interface DesktopSimulationPreset {
  id: DesktopSimulationPresetId;
  label: string;
  description: string;
  obstacles: DesktopObstacleRect[];
}

const GRID_COLS = 24;
const GRID_ROWS = 16;

const MAX_CAMERA_OFFSET_X = 0.25;
const MAX_CAMERA_OFFSET_Y = 0.17;
const CAMERA_SHIFT_GAIN_X = 0.82;
const CAMERA_SHIFT_GAIN_Y = 0.72;
const CENTER_DEADZONE = 0.025;

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

/**
 * Clamps and validates incoming desktop obstacle rectangles into clean [0..1] screen space.
 * Invalid, non-finite, or degenerate (zero/negative area) rectangles are dropped safely.
 */
export function sanitizeDesktopObstacles(
  obstacles: ReadonlyArray<DesktopObstacleRect>,
): DesktopObstacleRect[] {
  const out: DesktopObstacleRect[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const raw = obstacles[i];
    if (!raw) continue;
    if (
      !Number.isFinite(raw.x) ||
      !Number.isFinite(raw.y) ||
      !Number.isFinite(raw.width) ||
      !Number.isFinite(raw.height)
    ) {
      continue;
    }
    const x0 = clamp(raw.x, 0, 1);
    const y0 = clamp(raw.y, 0, 1);
    const x1 = clamp(raw.x + raw.width, 0, 1);
    const y1 = clamp(raw.y + raw.height, 0, 1);
    const width = x1 - x0;
    const height = y1 - y0;
    if (width <= 0.002 || height <= 0.002) continue;

    out.push({
      id: raw.id || `obs-${i}`,
      kind: raw.kind,
      label: raw.label,
      x: x0,
      y: y0,
      width,
      height,
    });
  }
  return out;
}

function getObstaclePadding(kind: DesktopObstacleKind): { padX: number; padY: number } {
  if (kind === 'menubar' || kind === 'dock') {
    return { padX: 0.004, padY: 0.006 };
  }
  if (kind === 'widget' || kind === 'window') {
    return { padX: 0.016, padY: 0.02 };
  }
  // Desktop files & folders
  return { padX: 0.014, padY: 0.018 };
}

function rectsOverlap(
  ax0: number,
  ay0: number,
  ax1: number,
  ay1: number,
  bx0: number,
  by0: number,
  bx1: number,
  by1: number,
): boolean {
  return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0;
}

/**
 * Computes the optimal unobstructed "Safe Composition Zone" on the desktop viewport.
 *
 * Algorithm:
 * 1. Rasterizes sanitized obstacles (with small breathing padding) onto a 24x16 occupancy grid.
 * 2. Evaluates all maximal empty rectangles via histogram expansion per row, scoring each by:
 *    - clear area (primary),
 *    - landscape framing balance (gentle bonus so the 3D valley isn't squeezed into a sliver),
 *    - proximity to natural focal anchor (0.5, 0.52) so centered zones win ties cleanly.
 * 3. If obstacles cover 100% of the grid, falls back to the least-occluded window so the output
 *    is always finite and strictly inside [0..1].
 */
export function computeSafeCompositionZone(
  rawObstacles: ReadonlyArray<DesktopObstacleRect>,
): SafeCompositionZone {
  const obstacles = sanitizeDesktopObstacles(rawObstacles);
  if (obstacles.length === 0) {
    return {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      centerX: 0.5,
      centerY: 0.5,
      area: 1,
      coverageRatio: 0,
    };
  }

  // Pre-expand obstacles with breathing margin
  const expanded = obstacles.map((obs) => {
    const { padX, padY } = getObstaclePadding(obs.kind);
    return {
      x0: clamp(obs.x - padX, 0, 1),
      y0: clamp(obs.y - padY, 0, 1),
      x1: clamp(obs.x + obs.width + padX, 0, 1),
      y1: clamp(obs.y + obs.height + padY, 0, 1),
      weight: obs.kind === 'widget' || obs.kind === 'window' ? 1.35 : 1.0,
    };
  });

  const cellW = 1 / GRID_COLS;
  const cellH = 1 / GRID_ROWS;
  const blocked = new Uint8Array(GRID_COLS * GRID_ROWS);
  const cellPenalty = new Float32Array(GRID_COLS * GRID_ROWS);
  let blockedCount = 0;

  for (let r = 0; r < GRID_ROWS; r++) {
    const cy0 = r * cellH;
    const cy1 = (r + 1) * cellH;
    for (let c = 0; c < GRID_COLS; c++) {
      const cx0 = c * cellW;
      const cx1 = (c + 1) * cellW;
      let hit = false;
      let penalty = 0;
      for (let i = 0; i < expanded.length; i++) {
        const e = expanded[i];
        if (rectsOverlap(cx0, cy0, cx1, cy1, e.x0, e.y0, e.x1, e.y1)) {
          hit = true;
          penalty += e.weight;
        }
      }
      const idx = r * GRID_COLS + c;
      if (hit) {
        blocked[idx] = 1;
        blockedCount++;
      }
      cellPenalty[idx] = penalty;
    }
  }

  const coverageRatio = blockedCount / (GRID_COLS * GRID_ROWS);

  // Histogram maximal empty rectangle search across all rows
  const heights = new Int32Array(GRID_COLS);
  let bestScore = -Infinity;
  let bestX0 = 0;
  let bestY0 = 0;
  let bestX1 = 1;
  let bestY1 = 1;
  let foundEmptyRect = false;

  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      heights[c] = blocked[r * GRID_COLS + c] === 0 ? heights[c] + 1 : 0;
    }

    // Evaluate candidate spans [left..right] anchored at row r using monotonic stack
    const stack: number[] = [];
    for (let c = 0; c <= GRID_COLS; c++) {
      const curH = c === GRID_COLS ? 0 : heights[c];
      while (stack.length > 0 && curH < heights[stack[stack.length - 1]]) {
        const topIdx = stack.pop()!;
        const rectRows = heights[topIdx];
        if (rectRows <= 0) continue;
        const leftCol = stack.length === 0 ? 0 : stack[stack.length - 1] + 1;
        const rightCol = c;
        const rectCols = rightCol - leftCol;
        if (rectCols <= 0) continue;

        const rx0 = leftCol * cellW;
        const rx1 = rightCol * cellW;
        const ry0 = (r - rectRows + 1) * cellH;
        const ry1 = (r + 1) * cellH;
        const rw = rx1 - rx0;
        const rh = ry1 - ry0;
        const area = rw * rh;

        const cx = (rx0 + rx1) * 0.5;
        const cy = (ry0 + ry1) * 0.5;

        // Prefer wide usable framing over ultra-thin ribbons
        const aspect = rw / Math.max(0.05, rh);
        const aspectPenalty = aspect < 0.45 ? 0.72 : aspect > 3.6 ? 0.78 : 1.0;

        // Gentle centrality tie-breaker so symmetric clear spaces stay centered
        const distFromNatural = Math.hypot((cx - 0.5) * 0.85, (cy - 0.52) * 0.65);
        const centerFactor = 1.0 - Math.min(0.24, distFromNatural * 0.34);

        const score = area * aspectPenalty * centerFactor;
        if (score > bestScore) {
          bestScore = score;
          bestX0 = rx0;
          bestY0 = ry0;
          bestX1 = rx1;
          bestY1 = ry1;
          foundEmptyRect = true;
        }
      }
      stack.push(c);
    }
  }

  if (!foundEmptyRect) {
    // Degenerate case: entire screen covered by obstacles. Pick least-occluded 4x3 cell window.
    const winW = 4;
    const winH = 3;
    let lowestCost = Infinity;
    let fallbackCol = Math.floor((GRID_COLS - winW) / 2);
    let fallbackRow = Math.floor((GRID_ROWS - winH) / 2);
    for (let r = 0; r <= GRID_ROWS - winH; r++) {
      for (let c = 0; c <= GRID_COLS - winW; c++) {
        let sum = 0;
        for (let dr = 0; dr < winH; dr++) {
          for (let dc = 0; dc < winW; dc++) {
            sum += cellPenalty[(r + dr) * GRID_COLS + (c + dc)];
          }
        }
        const cx = (c + winW * 0.5) * cellW;
        const cy = (r + winH * 0.5) * cellH;
        const cost = sum + Math.hypot(cx - 0.5, cy - 0.5) * 0.3;
        if (cost < lowestCost) {
          lowestCost = cost;
          fallbackCol = c;
          fallbackRow = r;
        }
      }
    }
    bestX0 = fallbackCol * cellW;
    bestY0 = fallbackRow * cellH;
    bestX1 = (fallbackCol + winW) * cellW;
    bestY1 = (fallbackRow + winH) * cellH;
  }

  const width = clamp(bestX1 - bestX0, 0.05, 1);
  const height = clamp(bestY1 - bestY0, 0.05, 1);
  const x = clamp(bestX0, 0, 1 - width);
  const y = clamp(bestY0, 0, 1 - height);

  return {
    x,
    y,
    width,
    height,
    centerX: x + width * 0.5,
    centerY: y + height * 0.5,
    area: width * height,
    coverageRatio,
  };
}

/**
 * Computes the complete desktop avoidance layout:
 * safe composition rectangle + normalized Three.js `PerspectiveCamera.setViewOffset` shifts.
 */
export function computeDesktopAvoidanceLayout(
  rawObstacles: ReadonlyArray<DesktopObstacleRect>,
  enabled: boolean,
): DesktopAvoidanceLayout {
  const obstacles = sanitizeDesktopObstacles(rawObstacles);
  const safeZone = computeSafeCompositionZone(obstacles);

  if (!enabled || obstacles.length === 0) {
    return {
      enabled,
      obstacles,
      safeZone,
      cameraOffsetX: 0,
      cameraOffsetY: 0,
      focalShiftX: 0,
      focalShiftY: 0,
    };
  }

  // Only shift composition significantly if there are actual desktop content items or asymmetric system bars
  const rawShiftX = safeZone.centerX - 0.5;
  const rawShiftY = safeZone.centerY - 0.5;

  const focalShiftX = Math.abs(rawShiftX) < CENTER_DEADZONE ? 0 : rawShiftX;
  const focalShiftY = Math.abs(rawShiftY) < CENTER_DEADZONE ? 0 : rawShiftY;

  // In Three.js PerspectiveCamera.setViewOffset(w, h, viewX, viewY, w, h):
  //   renderedCenterU = 0.5 - viewX / w
  //   renderedCenterV = 0.5 - viewY / h
  // Therefore shifting focal center by (+dx, +dy) requires cameraOffset = (-dx, -dy).
  const cameraOffsetX = clamp(
    -focalShiftX * CAMERA_SHIFT_GAIN_X,
    -MAX_CAMERA_OFFSET_X,
    MAX_CAMERA_OFFSET_X,
  );
  const cameraOffsetY = clamp(
    -focalShiftY * CAMERA_SHIFT_GAIN_Y,
    -MAX_CAMERA_OFFSET_Y,
    MAX_CAMERA_OFFSET_Y,
  );

  return {
    enabled: true,
    obstacles,
    safeZone,
    cameraOffsetX: Math.abs(cameraOffsetX) < 1e-4 ? 0 : cameraOffsetX,
    cameraOffsetY: Math.abs(cameraOffsetY) < 1e-4 ? 0 : cameraOffsetY,
    focalShiftX,
    focalShiftY,
  };
}

/**
 * Computes CSS pixel safe margins for the top-left title overlay and bottom control dock
 * so UI elements avoid macOS MenuBar, Dock, and top-left desktop widgets/icons.
 */
export function computeUiSafeMargins(
  rawObstacles: ReadonlyArray<DesktopObstacleRect>,
  viewportWidth: number,
  viewportHeight: number,
  enabled: boolean,
): UiSafeMargins {
  const safeW = Math.max(320, Number.isFinite(viewportWidth) ? viewportWidth : 1280);
  const safeH = Math.max(320, Number.isFinite(viewportHeight) ? viewportHeight : 800);

  const defaultTop = safeW >= 640 ? 24 : 16;
  const defaultLeft = safeW >= 640 ? 28 : 16;
  const defaultBottom = safeW >= 640 ? 14 : 10;

  if (!enabled || rawObstacles.length === 0) {
    return {
      headerTopPx: defaultTop,
      headerLeftPx: defaultLeft,
      dockBottomPx: defaultBottom,
      dockLeftPx: 12,
      dockRightPx: 12,
    };
  }

  const obstacles = sanitizeDesktopObstacles(rawObstacles);
  let menubarBottom = 0;
  let dockBottomEdge = 0;
  let dockLeftEdge = 0;
  let dockRightEdge = 0;
  let topLeftHeaderRightShift = 0;
  let topLeftHeaderDownShift = 0;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const x1 = obs.x + obs.width;
    const y1 = obs.y + obs.height;

    if (obs.kind === 'menubar') {
      menubarBottom = Math.max(menubarBottom, y1);
      continue;
    }

    if (obs.kind === 'dock') {
      // Infer Dock side from rect geometry
      if (obs.height < obs.width && obs.y > 0.55) {
        dockBottomEdge = Math.max(dockBottomEdge, 1 - obs.y);
      } else if (obs.x < 0.2 && obs.height >= obs.width) {
        dockLeftEdge = Math.max(dockLeftEdge, x1);
      } else if (x1 > 0.8 && obs.height >= obs.width) {
        dockRightEdge = Math.max(dockRightEdge, 1 - obs.x);
      }
      continue;
    }

    // Content obstacles overlapping the top-left header zone (x in [0..0.34], y in [0..0.24])
    if (rectsOverlap(obs.x, obs.y, x1, y1, 0, 0, 0.34, 0.24)) {
      if (x1 <= 0.38) {
        topLeftHeaderRightShift = Math.max(topLeftHeaderRightShift, x1);
      }
      topLeftHeaderDownShift = Math.max(topLeftHeaderDownShift, y1);
    }

    // Content obstacles sitting near bottom-center where the dock lives
    if (rectsOverlap(obs.x, obs.y, x1, y1, 0.24, 0.82, 0.76, 1.0)) {
      dockBottomEdge = Math.max(dockBottomEdge, 1 - obs.y);
    }
  }

  let headerTopPx = Math.max(defaultTop, Math.round(menubarBottom * safeH + 14));
  let headerLeftPx = Math.max(defaultLeft, Math.round(dockLeftEdge * safeW + 18));

  // If a top-left widget/icon overlaps the header, choose the gentler displacement (shift right vs shift down)
  if (topLeftHeaderDownShift > 0) {
    const candidateRightPx =
      topLeftHeaderRightShift > 0 ? Math.round(topLeftHeaderRightShift * safeW + 18) : Infinity;
    const candidateDownPx = Math.round(topLeftHeaderDownShift * safeH + 14);
    if (candidateRightPx < safeW * 0.42 && candidateRightPx - headerLeftPx <= candidateDownPx - headerTopPx + 120) {
      headerLeftPx = Math.max(headerLeftPx, candidateRightPx);
    } else {
      headerTopPx = Math.max(headerTopPx, candidateDownPx);
    }
  }

  // Clamp UI safe insets so overlays never get pushed off-screen
  headerTopPx = Math.round(clamp(headerTopPx, defaultTop, safeH * 0.36));
  headerLeftPx = Math.round(clamp(headerLeftPx, defaultLeft, safeW * 0.44));

  const dockBottomPx = Math.round(
    clamp(
      Math.max(defaultBottom, dockBottomEdge * safeH + 12),
      defaultBottom,
      safeH * 0.26,
    ),
  );
  const dockLeftPx = Math.round(
    clamp(Math.max(12, dockLeftEdge * safeW + 14), 12, safeW * 0.24),
  );
  const dockRightPx = Math.round(
    clamp(Math.max(12, dockRightEdge * safeW + 14), 12, safeW * 0.24),
  );

  return {
    headerTopPx,
    headerLeftPx,
    dockBottomPx,
    dockLeftPx,
    dockRightPx,
  };
}

/**
 * Converts Three.js normalized device coordinates (x in [-1..1] right, y in [-1..1] up)
 * to desktop viewport UV coordinates (u in [0..1] right, v in [0..1] down).
 */
export function ndcToScreenUv(ndcX: number, ndcY: number): { u: number; v: number } {
  return {
    u: (ndcX + 1) * 0.5,
    v: (1 - ndcY) * 0.5,
  };
}

/**
 * Evaluates whether a projected 3D point (in NDC) is cleanly visible on the desktop or occluded
 * by any desktop file, folder, widget, Dock, or MenuBar rectangle.
 */
export function evaluateScreenVisibilityAtNdc(
  ndcX: number,
  ndcY: number,
  rawObstacles: ReadonlyArray<DesktopObstacleRect>,
  enabled = true,
): ScreenVisibilityEvaluation {
  if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) {
    return {
      visible: false,
      occluded: true,
      visibilityScore: 0,
      screenU: 0.5,
      screenV: 0.5,
      blockingObstacleId: null,
    };
  }

  const { u, v } = ndcToScreenUv(ndcX, ndcY);

  // Outside camera viewport frustum
  if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) {
    return {
      visible: false,
      occluded: false,
      visibilityScore: 0.12,
      screenU: u,
      screenV: v,
      blockingObstacleId: null,
    };
  }

  // Gentle preference for keeping animals inside the comfortable inner viewing frame
  const edgeClearance = Math.min(u, 1 - u, v, 1 - v);
  const frameScore = clamp(0.7 + edgeClearance * 0.9, 0.7, 1.0);

  if (!enabled || rawObstacles.length === 0) {
    return {
      visible: true,
      occluded: false,
      visibilityScore: frameScore,
      screenU: u,
      screenV: v,
      blockingObstacleId: null,
    };
  }

  const obstacles = sanitizeDesktopObstacles(rawObstacles);
  const haloMargin = 0.028;
  let minBorderDist = Infinity;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const x0 = obs.x;
    const y0 = obs.y;
    const x1 = obs.x + obs.width;
    const y1 = obs.y + obs.height;

    if (u >= x0 && u <= x1 && v >= y0 && v <= y1) {
      return {
        visible: false,
        occluded: true,
        visibilityScore: 0,
        screenU: u,
        screenV: v,
        blockingObstacleId: obs.id,
      };
    }

    const dx = u < x0 ? x0 - u : u > x1 ? u - x1 : 0;
    const dy = v < y0 ? y0 - v : v > y1 ? v - y1 : 0;
    const dist = Math.hypot(dx, dy);
    if (dist < minBorderDist) {
      minBorderDist = dist;
    }
  }

  // Soft penalty when skimming right along the border of an icon or widget
  if (minBorderDist < haloMargin) {
    const ratio = minBorderDist / haloMargin;
    return {
      visible: true,
      occluded: false,
      visibilityScore: clamp(0.22 + ratio * 0.45, 0.22, 0.67),
      screenU: u,
      screenV: v,
      blockingObstacleId: null,
    };
  }

  const clearanceBonus = clamp((minBorderDist - haloMargin) * 1.4, 0, 0.18);
  return {
    visible: true,
    occluded: false,
    visibilityScore: clamp(frameScore * 0.85 + clearanceBonus, 0.62, 1.0),
    screenU: u,
    screenV: v,
    blockingObstacleId: null,
  };
}

/**
 * Scores candidate world targets (e.g. meadow destinations or tree branches) using screen-space
 * visibility against desktop obstacles and picks the clearest visible option.
 */
export function pickBestVisibleWorldTarget<T>(
  candidates: ReadonlyArray<T>,
  projectToNdc: (candidate: T) => ProjectedNdcPoint,
  obstacles: ReadonlyArray<DesktopObstacleRect>,
  enabled = true,
): { target: T; evaluation: ScreenVisibilityEvaluation } | null {
  if (candidates.length === 0) return null;

  let bestTarget = candidates[0];
  let bestEval: ScreenVisibilityEvaluation | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const proj = projectToNdc(cand);
    const evalRes = proj.inFront
      ? evaluateScreenVisibilityAtNdc(proj.ndcX, proj.ndcY, obstacles, enabled)
      : {
          visible: false,
          occluded: true,
          visibilityScore: 0,
          screenU: 0.5,
          screenV: 0.5,
          blockingObstacleId: null,
        };

    if (evalRes.visibilityScore > bestScore) {
      bestScore = evalRes.visibilityScore;
      bestTarget = cand;
      bestEval = evalRes;
    }
  }

  return bestEval ? { target: bestTarget, evaluation: bestEval } : null;
}

/**
 * Browser-side simulated macOS desktop obstacle layouts so users and developers can preview,
 * debug, and demo automatic composition & animal avoidance outside the native macOS host.
 */
export const DESKTOP_SIMULATION_PRESETS: ReadonlyArray<DesktopSimulationPreset> = [
  {
    id: 'none',
    label: '纯净桌面',
    description: '无桌面图标与小组件遮挡',
    obstacles: [],
  },
  {
    id: 'right-icons-left-widget',
    label: '右侧文件 + 左上组件',
    description: '经典 macOS 右侧双列桌面图标与左上天气/日历组件',
    obstacles: [
      { id: 'sim-menubar', kind: 'menubar', label: '菜单栏', x: 0, y: 0, width: 1, height: 0.032 },
      { id: 'sim-dock', kind: 'dock', label: 'Dock', x: 0.24, y: 0.925, width: 0.52, height: 0.075 },
      { id: 'sim-widget-cal', kind: 'widget', label: '日历小组件', x: 0.025, y: 0.06, width: 0.19, height: 0.22 },
      { id: 'sim-folder-1', kind: 'folder', label: '设计稿', x: 0.905, y: 0.065, width: 0.075, height: 0.105 },
      { id: 'sim-folder-2', kind: 'folder', label: '项目文档', x: 0.905, y: 0.19, width: 0.075, height: 0.105 },
      { id: 'sim-file-1', kind: 'file', label: '需求清单.md', x: 0.905, y: 0.315, width: 0.075, height: 0.105 },
      { id: 'sim-file-2', kind: 'file', label: '截图.png', x: 0.905, y: 0.44, width: 0.075, height: 0.105 },
      { id: 'sim-file-3', kind: 'file', label: '备份.zip', x: 0.815, y: 0.065, width: 0.075, height: 0.105 },
      { id: 'sim-folder-3', kind: 'folder', label: '素材库', x: 0.815, y: 0.19, width: 0.075, height: 0.105 },
      { id: 'sim-widget-clock', kind: 'widget', label: '天气组件', x: 0.78, y: 0.58, width: 0.195, height: 0.24 },
    ],
  },
  {
    id: 'scattered-widgets',
    label: '密集散落组件',
    description: '左侧大组件、右侧文件夹集群与下方备忘录',
    obstacles: [
      { id: 'sim2-menubar', kind: 'menubar', label: '菜单栏', x: 0, y: 0, width: 1, height: 0.032 },
      { id: 'sim2-dock', kind: 'dock', label: 'Dock', x: 0.26, y: 0.93, width: 0.48, height: 0.07 },
      { id: 'sim2-widget-big', kind: 'widget', label: '照片大组件', x: 0.02, y: 0.06, width: 0.28, height: 0.44 },
      { id: 'sim2-widget-note', kind: 'widget', label: '待办清单', x: 0.02, y: 0.54, width: 0.24, height: 0.31 },
      { id: 'sim2-folder-1', kind: 'folder', label: '工作区', x: 0.89, y: 0.065, width: 0.085, height: 0.11 },
      { id: 'sim2-folder-2', kind: 'folder', label: '归档', x: 0.89, y: 0.20, width: 0.085, height: 0.11 },
      { id: 'sim2-file-1', kind: 'file', label: '报告.pdf', x: 0.79, y: 0.065, width: 0.085, height: 0.11 },
    ],
  },
  {
    id: 'left-dock-heavy',
    label: '左侧 Dock + 顶部文件',
    description: '左侧竖向 Dock 与顶部横向图标、右侧双组件',
    obstacles: [
      { id: 'sim3-menubar', kind: 'menubar', label: '菜单栏', x: 0, y: 0, width: 1, height: 0.032 },
      { id: 'sim3-dock-left', kind: 'dock', label: '左侧 Dock', x: 0, y: 0.18, width: 0.06, height: 0.64 },
      { id: 'sim3-file-top1', kind: 'file', label: '笔记.md', x: 0.12, y: 0.055, width: 0.08, height: 0.11 },
      { id: 'sim3-folder-top2', kind: 'folder', label: '灵感图集', x: 0.22, y: 0.055, width: 0.08, height: 0.11 },
      { id: 'sim3-widget-r1', kind: 'widget', label: '世界时钟', x: 0.77, y: 0.06, width: 0.205, height: 0.24 },
      { id: 'sim3-widget-r2', kind: 'widget', label: '快捷指令', x: 0.77, y: 0.33, width: 0.205, height: 0.24 },
    ],
  },
];

export function getDesktopSimulationPreset(
  id: DesktopSimulationPresetId,
): DesktopSimulationPreset {
  return (
    DESKTOP_SIMULATION_PRESETS.find((preset) => preset.id === id) ??
    DESKTOP_SIMULATION_PRESETS[0]
  );
}

// ============================================================================
// World-Space Top-Down Footprint Projection & Forest/Animal Icon Avoidance
// ============================================================================

export interface WorldObstacleFootprint {
  id: string;
  kind: DesktopObstacleKind;
  label?: string;
  /** World-space ground center X. */
  x: number;
  /** World-space ground center Z. */
  z: number;
  /** Half-extent along world X (meters). */
  radiusX: number;
  /** Half-extent along world Z (meters). */
  radiusZ: number;
  /** Safety breathing margin around the projected footprint (meters). */
  margin: number;
  /** Conservative enclosing circle radius = max(radiusX, radiusZ) + margin. */
  boundingRadius: number;
  /** Optional clockwise ground-projected quadrilateral [TL, TR, BR, BL] for rotated cameras. */
  quad?: Array<{ x: number; z: number }>;
}

export type ScreenUvToGroundRayProjector = (
  screenU: number,
  screenV: number,
) => { x: number; z: number } | null;

export interface TreeAvoidanceTransform {
  /** World-space X displacement away from desktop icon footprint. */
  offsetX: number;
  /** World-space Z displacement away from desktop icon footprint. */
  offsetZ: number;
  /** Smooth scale multiplier in [0..1]; approaches 0 when deeply buried inside large icon/widget zone. */
  scaleFactor: number;
  /** True when the tree is shifted or shrunk to avoid a desktop icon/widget. */
  affected: boolean;
  /** True when deeply covered and tucked cleanly into an open meadow clearing. */
  hidden: boolean;
}

export interface WorldPointIconClearance {
  clear: boolean;
  insideFootprint: boolean;
  minNormalizedDist: number;
  blockingFootprintId: string | null;
}

export interface FootprintProjectionOptions {
  /** Include bottom/side Dock rectangles in ground projection (default false to avoid clearing full screen edge). */
  includeDock?: boolean;
  /** Clamp maximum half-extent in meters to prevent extreme grazing-angle horizon stretch (default 16). */
  maxHalfExtent?: number;
  /** Minimum half-extent in meters for small desktop file icons (default 1.05). */
  minHalfExtent?: number;
}

function getWorldFootprintMargin(kind: DesktopObstacleKind): number {
  if (kind === 'widget' || kind === 'window') return 0.85;
  if (kind === 'dock') return 0.55;
  return 0.62;
}

/**
 * Unprojects normalized desktop obstacle rectangles (files, folders, widgets, windows;
 * skipping ultra-thin top `menubar`) onto the 3D ground plane using the active top-down
 * camera's screen-UV-to-ground ray projector.
 */
export function projectDesktopObstaclesToWorldFootprints(
  rawObstacles: ReadonlyArray<DesktopObstacleRect>,
  projectUvToGround: ScreenUvToGroundRayProjector,
  options: FootprintProjectionOptions = {},
): WorldObstacleFootprint[] {
  const obstacles = sanitizeDesktopObstacles(rawObstacles);
  if (obstacles.length === 0) return [];

  const includeDock = options.includeDock ?? false;
  const maxHalfExtent =
    typeof options.maxHalfExtent === 'number' && Number.isFinite(options.maxHalfExtent)
      ? Math.max(2, options.maxHalfExtent)
      : 16;
  const minHalfExtent =
    typeof options.minHalfExtent === 'number' && Number.isFinite(options.minHalfExtent)
      ? Math.max(0.35, options.minHalfExtent)
      : 1.05;

  const footprints: WorldObstacleFootprint[] = [];

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    // Always skip top menubar so distant upper-edge forest stays intact
    if (obs.kind === 'menubar') continue;
    if (obs.kind === 'dock' && !includeDock) continue;

    const u0 = obs.x;
    const v0 = obs.y;
    const u1 = obs.x + obs.width;
    const v1 = obs.y + obs.height;
    const uc = (u0 + u1) * 0.5;
    const vc = (v0 + v1) * 0.5;

    const centerHit = projectUvToGround(uc, vc);
    if (!centerHit || !Number.isFinite(centerHit.x) || !Number.isFinite(centerHit.z)) {
      continue;
    }

    const cornerCoords: Array<[number, number]> = [
      [u0, v0],
      [u1, v0],
      [u0, v1],
      [u1, v1],
    ];

    let minX = centerHit.x;
    let maxX = centerHit.x;
    let minZ = centerHit.z;
    let maxZ = centerHit.z;
    let validCorners = 0;
    const quadHits: Array<{ x: number; z: number }> = [];

    for (let c = 0; c < cornerCoords.length; c++) {
      const hit = projectUvToGround(cornerCoords[c][0], cornerCoords[c][1]);
      if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.z)) continue;
      // Reject wildly stretched grazing corner rays far from center hit
      if (
        Math.abs(hit.x - centerHit.x) > maxHalfExtent * 2.2 ||
        Math.abs(hit.z - centerHit.z) > maxHalfExtent * 2.2
      ) {
        continue;
      }
      if (hit.x < minX) minX = hit.x;
      if (hit.x > maxX) maxX = hit.x;
      if (hit.z < minZ) minZ = hit.z;
      if (hit.z > maxZ) maxZ = hit.z;
      quadHits.push({ x: hit.x, z: hit.z });
      validCorners++;
    }

    const worldCenterX = validCorners >= 2 ? (minX + maxX) * 0.5 : centerHit.x;
    const worldCenterZ = validCorners >= 2 ? (minZ + maxZ) * 0.5 : centerHit.z;
    const rawRx = validCorners >= 2 ? (maxX - minX) * 0.5 : minHalfExtent * 1.25;
    const rawRz = validCorners >= 2 ? (maxZ - minZ) * 0.5 : minHalfExtent * 1.25;

    const radiusX = clamp(rawRx, minHalfExtent, maxHalfExtent);
    const radiusZ = clamp(rawRz, minHalfExtent, maxHalfExtent);
    const margin = getWorldFootprintMargin(obs.kind);
    const boundingRadius = Math.max(radiusX, radiusZ) + margin;

    // Reorder corner hits from [TL, TR, BL, BR] into clockwise [TL, TR, BR, BL]
    const quad =
      quadHits.length === 4
        ? [quadHits[0], quadHits[1], quadHits[3], quadHits[2]]
        : undefined;

    footprints.push({
      id: obs.id,
      kind: obs.kind,
      label: obs.label,
      x: worldCenterX,
      z: worldCenterZ,
      radiusX,
      radiusZ,
      margin,
      boundingRadius,
      quad,
    });
  }

  return footprints;
}

function footprintEllipticalNormDist(
  x: number,
  z: number,
  fp: WorldObstacleFootprint,
  extraRadius: number,
): number {
  const rx = Math.max(0.25, fp.radiusX + fp.margin + extraRadius);
  const rz = Math.max(0.25, fp.radiusZ + fp.margin + extraRadius);
  return Math.hypot((x - fp.x) / rx, (z - fp.z) / rz);
}

function deterministicTreeFallbackAngle(x: number, z: number): number {
  const hash = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return (hash - Math.floor(hash)) * Math.PI * 2;
}

export interface TreeAvoidanceOptions {
  /** Returns true for invalid ground targets (e.g. inside or too close to the pond). */
  isBlockedGround?: (x: number, z: number) => boolean;
  /** Maximum lateral displacement in meters before falling back to smooth tucking/shrinking. */
  maxPushDistance?: number;
}

const TREE_PUSH_ANGLE_OFFSETS = [0, 0.48, -0.48, 0.98, -0.98, 1.52, -1.52, 2.15, -2.15];

/**
 * Computes how a single woodland tree or bush at `(baseX, baseZ)` yields to desktop icon/widget
 * ground footprints:
 * - Outside all footprints: unchanged (`offset = 0`, `scaleFactor = 1`).
 * - Shallow intrusion near footprint perimeter: softly pushes radially to the nearest clear
 *   non-pond meadow spot that does not collide with any other footprint.
 * - Deeply covered beneath a large icon cluster or widget (or boxed in by pond/other icons):
 *   smoothly shrinks (`scaleFactor -> 0`) so desktop icons rest over a clean, calm grass clearing
 *   and regrows smoothly once the icon moves away.
 */
export function computeTreeAvoidanceTransform(
  baseX: number,
  baseZ: number,
  treeRadius: number,
  footprints: ReadonlyArray<WorldObstacleFootprint>,
  options: TreeAvoidanceOptions = {},
): TreeAvoidanceTransform {
  if (
    !Number.isFinite(baseX) ||
    !Number.isFinite(baseZ) ||
    footprints.length === 0
  ) {
    return {
      offsetX: 0,
      offsetZ: 0,
      scaleFactor: 1,
      affected: false,
      hidden: false,
    };
  }

  const safeTreeRadius = Number.isFinite(treeRadius) ? Math.max(0.2, treeRadius) : 0.9;
  const maxPushDistance =
    typeof options.maxPushDistance === 'number' && Number.isFinite(options.maxPushDistance)
      ? Math.max(1.2, options.maxPushDistance)
      : Math.max(4.8, safeTreeRadius * 3.8);

  let worstFp: WorldObstacleFootprint | null = null;
  let minNormDist = Infinity;

  for (let i = 0; i < footprints.length; i++) {
    const fp = footprints[i];
    const norm = footprintEllipticalNormDist(baseX, baseZ, fp, safeTreeRadius);
    if (norm < minNormDist) {
      minNormDist = norm;
      worstFp = fp;
    }
  }

  if (!worstFp || minNormDist >= 1.0) {
    return {
      offsetX: 0,
      offsetZ: 0,
      scaleFactor: 1,
      affected: false,
      hidden: false,
    };
  }

  // Deep inside a large footprint -> smoothly tuck away into an open lawn clearing
  const fpMaxSemi = Math.max(worstFp.radiusX, worstFp.radiusZ);
  const deepInLargeZone = minNormDist < 0.44 && fpMaxSemi >= 2.4;

  if (!deepInLargeZone) {
    const rx = Math.max(0.25, worstFp.radiusX + worstFp.margin + safeTreeRadius);
    const rz = Math.max(0.25, worstFp.radiusZ + worstFp.margin + safeTreeRadius);
    const dx = baseX - worstFp.x;
    const dz = baseZ - worstFp.z;
    const baseAngle =
      Math.hypot(dx, dz) > 0.08
        ? Math.atan2(dz / rz, dx / rx)
        : deterministicTreeFallbackAngle(baseX, baseZ);

    const targetNorm = 1.08;
    let bestCandX = 0;
    let bestCandZ = 0;
    let bestPushDist = Infinity;
    let foundPush = false;

    for (let aIdx = 0; aIdx < TREE_PUSH_ANGLE_OFFSETS.length; aIdx++) {
      const ang = baseAngle + TREE_PUSH_ANGLE_OFFSETS[aIdx];
      const candX = worstFp.x + Math.cos(ang) * rx * targetNorm;
      const candZ = worstFp.z + Math.sin(ang) * rz * targetNorm;
      const pushDist = Math.hypot(candX - baseX, candZ - baseZ);
      if (pushDist > maxPushDistance || pushDist >= bestPushDist) continue;
      if (options.isBlockedGround && options.isBlockedGround(candX, candZ)) continue;

      let overlapsAny = false;
      for (let j = 0; j < footprints.length; j++) {
        if (footprintEllipticalNormDist(candX, candZ, footprints[j], safeTreeRadius * 0.85) < 0.97) {
          overlapsAny = true;
          break;
        }
      }
      if (!overlapsAny) {
        bestCandX = candX;
        bestCandZ = candZ;
        bestPushDist = pushDist;
        foundPush = true;
      }
    }

    if (foundPush) {
      return {
        offsetX: bestCandX - baseX,
        offsetZ: bestCandZ - baseZ,
        scaleFactor: 1,
        affected: true,
        hidden: false,
      };
    }
  }

  // Fallback: smooth tucking scaleFactor -> 0 in core, gentle smoothstep near edge
  const deepCore = 0.64;
  let scaleFactor = 0;
  if (minNormDist > deepCore) {
    const t = clamp((minNormDist - deepCore) / (1.0 - deepCore), 0, 1);
    const smooth = t * t * (3 - 2 * t);
    scaleFactor = Math.round(smooth * 0.52 * 1000) / 1000;
  }

  return {
    offsetX: 0,
    offsetZ: 0,
    scaleFactor,
    affected: true,
    hidden: scaleFactor < 0.08,
  };
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

function pointInConvexQuad(
  px: number,
  pz: number,
  quad: ReadonlyArray<{ x: number; z: number }>,
): boolean {
  let pos = 0;
  let neg = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const cross = (b.x - a.x) * (pz - a.z) - (b.z - a.z) * (px - a.x);
    if (cross > 1e-6) pos++;
    else if (cross < -1e-6) neg++;
    if (pos > 0 && neg > 0) return false;
  }
  return true;
}

function footprintNormalizedDist(
  x: number,
  z: number,
  fp: WorldObstacleFootprint,
  extraMargin: number,
): number {
  if (fp.quad && fp.quad.length === 4) {
    const margin = Math.max(0.25, fp.margin + extraMargin);
    let minEdgeDistSq = Infinity;
    for (let i = 0; i < 4; i++) {
      const a = fp.quad[i];
      const b = fp.quad[(i + 1) % 4];
      const dSq = pointToSegmentDistSq(x, z, a.x, a.z, b.x, b.z);
      if (dSq < minEdgeDistSq) minEdgeDistSq = dSq;
    }
    const edgeDist = Math.sqrt(minEdgeDistSq);
    if (pointInConvexQuad(x, z, fp.quad)) {
      return Math.max(0.05, 0.85 - Math.min(0.8, edgeDist / (margin * 2.5)));
    }
    return 1.0 + (edgeDist - margin) / margin;
  }
  return footprintEllipticalNormDist(x, z, fp, extraMargin);
}

/**
 * Evaluates whether a world-space point `(x, z)` is clear of all projected desktop icon
 * and widget footprints.
 */
export function evaluateWorldPointIconClearance(
  x: number,
  z: number,
  footprints: ReadonlyArray<WorldObstacleFootprint>,
  extraMargin = 0.45,
): WorldPointIconClearance {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return {
      clear: false,
      insideFootprint: true,
      minNormalizedDist: 0,
      blockingFootprintId: null,
    };
  }
  if (footprints.length === 0) {
    return {
      clear: true,
      insideFootprint: false,
      minNormalizedDist: Infinity,
      blockingFootprintId: null,
    };
  }

  const safeMargin = Number.isFinite(extraMargin) ? Math.max(0, extraMargin) : 0.45;
  let minNorm = Infinity;
  let blockingId: string | null = null;

  for (let i = 0; i < footprints.length; i++) {
    const fp = footprints[i];
    const norm = footprintNormalizedDist(x, z, fp, safeMargin);
    if (norm < minNorm) {
      minNorm = norm;
      if (norm < 1.0) {
        blockingId = fp.id;
      }
    }
  }

  const inside = minNorm < 1.0;
  return {
    clear: !inside,
    insideFootprint: inside,
    minNormalizedDist: minNorm,
    blockingFootprintId: inside ? blockingId : null,
  };
}

// ============================================================================
// Exact Screen-Space 3D Tree Canopy Avoidance (eliminates oblique pitch parallax)
// ============================================================================

export interface ScreenSpaceTreeAvoidanceInput {
  baseX: number;
  baseY: number;
  baseZ: number;
  treeHeight: number;
  canopyRadius: number;
  obstacles: ReadonlyArray<DesktopObstacleRect>;
  projectWorldToUv: (
    x: number,
    y: number,
    z: number,
  ) => { u: number; v: number; inFront: boolean };
  unprojectUvToGround: ScreenUvToGroundRayProjector;
  groundHeightAt: (x: number, z: number) => number;
  isBlockedGround?: (x: number, z: number) => boolean;
  maxPushDistance?: number;
}

interface ScreenBox {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

function screenBoxOverlapArea(a: ScreenBox, b: ScreenBox): number {
  const ox = Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0);
  const oy = Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0);
  if (ox <= 0 || oy <= 0) return 0;
  return ox * oy;
}

function screenBoxOverlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.u0 < b.u1 && a.u1 > b.u0 && a.v0 < b.v1 && a.v1 > b.v0;
}

/**
 * Projects a tree's key 3D silhouette points (root, trunk midpoint, canopy center/rims, crown apex)
 * into screen UV space and resolves avoidance directly against desktop icon/widget rectangles.
 * This eliminates height parallax on oblique top-down cameras where a tall tree's canopy covers
 * a desktop icon even when its trunk root sits outside the icon's ground footprint.
 */
export function computeScreenSpaceTreeAvoidance(
  input: ScreenSpaceTreeAvoidanceInput,
): TreeAvoidanceTransform {
  const {
    baseX,
    baseY,
    baseZ,
    treeHeight,
    canopyRadius,
    obstacles,
    projectWorldToUv,
    unprojectUvToGround,
    groundHeightAt,
    isBlockedGround,
  } = input;

  if (
    !Number.isFinite(baseX) ||
    !Number.isFinite(baseY) ||
    !Number.isFinite(baseZ) ||
    obstacles.length === 0
  ) {
    return { offsetX: 0, offsetZ: 0, scaleFactor: 1, affected: false, hidden: false };
  }

  const safeH = Number.isFinite(treeHeight) ? Math.max(0.5, treeHeight) : 3.2;
  const safeR = Number.isFinite(canopyRadius) ? Math.max(0.3, canopyRadius) : 0.9;
  const maxPushDistance =
    typeof input.maxPushDistance === 'number' && Number.isFinite(input.maxPushDistance)
      ? Math.max(1.5, input.maxPushDistance)
      : Math.max(5.5, safeR * 4.2);

  // Keep only desktop content obstacles (file, folder, widget, window) with subtle breathing margins
  const boxes: ScreenBox[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.kind === 'menubar' || obs.kind === 'dock') continue;
    if (
      !Number.isFinite(obs.x) ||
      !Number.isFinite(obs.y) ||
      !Number.isFinite(obs.width) ||
      !Number.isFinite(obs.height) ||
      obs.width <= 0.002 ||
      obs.height <= 0.002
    ) {
      continue;
    }
    const padU = obs.kind === 'widget' || obs.kind === 'window' ? 0.008 : 0.005;
    const padV = obs.kind === 'widget' || obs.kind === 'window' ? 0.010 : 0.007;
    boxes.push({
      u0: clamp(obs.x - padU, 0, 1),
      v0: clamp(obs.y - padV, 0, 1),
      u1: clamp(obs.x + obs.width + padU, 0, 1),
      v1: clamp(obs.y + obs.height + padV, 0, 1),
    });
  }

  if (boxes.length === 0) {
    return { offsetX: 0, offsetZ: 0, scaleFactor: 1, affected: false, hidden: false };
  }

  const computeTreeScreenBox = (
    x: number,
    y: number,
    z: number,
  ): { box: ScreenBox; rootU: number; rootV: number } | null => {
    const rootProj = projectWorldToUv(x, y, z);
    const samplePoints: Array<[number, number, number]> = [
      [x, y, z],
      [x, y + safeH * 0.48, z],
      [x, y + safeH * 0.72, z],
      [x + safeR, y + safeH * 0.65, z],
      [x - safeR, y + safeH * 0.65, z],
      [x, y + safeH * 0.65, z + safeR],
      [x, y + safeH * 0.65, z - safeR],
      [x, y + safeH * 0.96, z],
    ];

    let u0 = Infinity;
    let v0 = Infinity;
    let u1 = -Infinity;
    let v1 = -Infinity;
    let count = 0;

    for (let i = 0; i < samplePoints.length; i++) {
      const [px, py, pz] = samplePoints[i];
      const p = i === 0 ? rootProj : projectWorldToUv(px, py, pz);
      if (!p.inFront || !Number.isFinite(p.u) || !Number.isFinite(p.v)) continue;
      if (p.u < u0) u0 = p.u;
      if (p.v < v0) v0 = p.v;
      if (p.u > u1) u1 = p.u;
      if (p.v > v1) v1 = p.v;
      count++;
    }

    if (count === 0 || !rootProj.inFront) return null;
    return {
      box: { u0, v0, u1, v1 },
      rootU: rootProj.u,
      rootV: rootProj.v,
    };
  };

  const baseInfo = computeTreeScreenBox(baseX, baseY, baseZ);
  if (!baseInfo) {
    return { offsetX: 0, offsetZ: 0, scaleFactor: 1, affected: false, hidden: false };
  }

  let primaryBox: ScreenBox | null = null;
  let maxOverlap = 0;
  for (let i = 0; i < boxes.length; i++) {
    const area = screenBoxOverlapArea(baseInfo.box, boxes[i]);
    if (area > maxOverlap) {
      maxOverlap = area;
      primaryBox = boxes[i];
    }
  }

  if (!primaryBox || maxOverlap <= 0) {
    return { offsetX: 0, offsetZ: 0, scaleFactor: 1, affected: false, hidden: false };
  }

  const treeArea = Math.max(
    1e-6,
    (baseInfo.box.u1 - baseInfo.box.u0) * (baseInfo.box.v1 - baseInfo.box.v0),
  );
  const overlapRatio = maxOverlap / treeArea;

  // Escape shifts needed for the entire tree screen bounding box to clear `primaryBox`
  const padStep = 0.004;
  const shiftLeft = primaryBox.u0 - baseInfo.box.u1 - padStep;
  const shiftRight = primaryBox.u1 - baseInfo.box.u0 + padStep;
  const shiftUp = primaryBox.v0 - baseInfo.box.v1 - padStep;
  const shiftDown = primaryBox.v1 - baseInfo.box.v0 + padStep;

  const candidateShifts: Array<[number, number]> = [
    [shiftLeft, 0],
    [shiftRight, 0],
    [0, shiftUp],
    [0, shiftDown],
    [shiftLeft, shiftUp],
    [shiftRight, shiftUp],
    [shiftLeft, shiftDown],
    [shiftRight, shiftDown],
  ];

  let bestCandX = 0;
  let bestCandZ = 0;
  let bestPushDist = Infinity;
  let foundPush = false;

  for (let i = 0; i < candidateShifts.length; i++) {
    const [du, dv] = candidateShifts[i];
    const targetU = baseInfo.rootU + du;
    const targetV = baseInfo.rootV + dv;
    if (targetU < -0.08 || targetU > 1.08 || targetV < -0.08 || targetV > 1.08) continue;

    const hit = unprojectUvToGround(targetU, targetV);
    if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.z)) continue;

    const pushDist = Math.hypot(hit.x - baseX, hit.z - baseZ);
    if (pushDist > maxPushDistance || pushDist >= bestPushDist) continue;
    if (isBlockedGround && isBlockedGround(hit.x, hit.z)) continue;

    const candY = groundHeightAt(hit.x, hit.z);
    const candInfo = computeTreeScreenBox(hit.x, candY, hit.z);
    if (!candInfo) continue;

    let overlapsAny = false;
    for (let j = 0; j < boxes.length; j++) {
      if (screenBoxOverlaps(candInfo.box, boxes[j])) {
        overlapsAny = true;
        break;
      }
    }
    if (!overlapsAny) {
      bestCandX = hit.x;
      bestCandZ = hit.z;
      bestPushDist = pushDist;
      foundPush = true;
    }
  }

  if (foundPush) {
    return {
      offsetX: bestCandX - baseX,
      offsetZ: bestCandZ - baseZ,
      scaleFactor: 1,
      affected: true,
      hidden: false,
    };
  }

  if (overlapRatio < 0.18) {
    return {
      offsetX: 0,
      offsetZ: 0,
      scaleFactor: 0.35,
      affected: true,
      hidden: false,
    };
  }

  return {
    offsetX: 0,
    offsetZ: 0,
    scaleFactor: 0,
    affected: true,
    hidden: true,
  };
}

export interface AnimalEscapeTargetOptions {
  /** Extra clearance buffer around icon footprints for animal navigation (default 0.65). */
  extraMargin?: number;
  /** Optional curated scenic candidates to evaluate alongside radial escape samples. */
  extraCandidates?: ReadonlyArray<{ x: number; z: number }>;
  /** Deterministic angle jitter offset in radians. */
  phaseOffset?: number;
}

/**
 * Computes a clean, valid world-space escape target `(x, z)` for an animal currently located
 * beneath (or walking toward) a projected desktop icon/widget footprint.
 */
export function computeAnimalIconEscapeTarget(
  originX: number,
  originZ: number,
  footprints: ReadonlyArray<WorldObstacleFootprint>,
  validator: (x: number, z: number) => boolean,
  options: AnimalEscapeTargetOptions = {},
): { x: number; z: number } | null {
  if (!Number.isFinite(originX) || !Number.isFinite(originZ)) return null;
  const extraMargin =
    typeof options.extraMargin === 'number' && Number.isFinite(options.extraMargin)
      ? Math.max(0, options.extraMargin)
      : 0.65;
  const phaseOffset =
    typeof options.phaseOffset === 'number' && Number.isFinite(options.phaseOffset)
      ? options.phaseOffset
      : 0;

  // Determine preferred escape direction away from the nearest blocking footprint center
  let escapeYaw = phaseOffset;
  if (footprints.length > 0) {
    let nearestFp = footprints[0];
    let bestNorm = Infinity;
    for (let i = 0; i < footprints.length; i++) {
      const norm = footprintEllipticalNormDist(originX, originZ, footprints[i], extraMargin);
      if (norm < bestNorm) {
        bestNorm = norm;
        nearestFp = footprints[i];
      }
    }
    const dx = originX - nearestFp.x;
    const dz = originZ - nearestFp.z;
    if (Math.hypot(dx, dz) > 0.15) {
      escapeYaw = Math.atan2(dz, dx);
    }
  }

  const candidates: Array<{ x: number; z: number }> = [];
  const distances = [3.4, 5.8, 8.6, 12.2, 16.0];
  const angleSteps = 12;

  for (let dIdx = 0; dIdx < distances.length; dIdx++) {
    const dist = distances[dIdx];
    for (let aIdx = 0; aIdx < angleSteps; aIdx++) {
      // Interleave left/right angles starting from direct outward escapeYaw
      const ringOffset =
        aIdx === 0
          ? 0
          : (aIdx % 2 === 1 ? 1 : -1) * Math.ceil(aIdx / 2) * ((Math.PI * 2) / angleSteps);
      const ang = escapeYaw + ringOffset;
      candidates.push({
        x: originX + Math.cos(ang) * dist,
        z: originZ + Math.sin(ang) * dist,
      });
    }
  }

  if (options.extraCandidates) {
    for (let i = 0; i < options.extraCandidates.length; i++) {
      candidates.push(options.extraCandidates[i]);
    }
  }

  let bestSpot: { x: number; z: number } | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (!Number.isFinite(cand.x) || !Number.isFinite(cand.z)) continue;
    if (!validator(cand.x, cand.z)) continue;

    const clearance = evaluateWorldPointIconClearance(
      cand.x,
      cand.z,
      footprints,
      extraMargin,
    );
    if (!clearance.clear) continue;

    const distFromOrigin = Math.hypot(cand.x - originX, cand.z - originZ);
    // Prefer comfortable nearby escape spots (4..10m away) with strong clearance margin
    const clearanceBonus = Math.min(1.6, clearance.minNormalizedDist - 1.0) * 3.0;
    const distPenalty = Math.abs(distFromOrigin - 6.2) * 0.22;
    const score = clearanceBonus - distPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestSpot = cand;
    }
  }

  return bestSpot;
}

/**
 * Converts projected desktop icon footprints into compact circular navigation obstacles
 * so ground animals naturally curve around desktop icon zones during normal roaming.
 */
export function footprintsToAnimalObstacles(
  footprints: ReadonlyArray<WorldObstacleFootprint>,
  maxRadius = 6.2,
): Array<{ x: number; z: number; radius: number }> {
  const out: Array<{ x: number; z: number; radius: number }> = [];
  for (let i = 0; i < footprints.length; i++) {
    const fp = footprints[i];
    // Cap radius so an oversized widget circle doesn't trap animals; fine checks use exact ellipses
    const radius = clamp(
      Math.min(fp.radiusX, fp.radiusZ) + fp.margin * 0.65,
      0.85,
      maxRadius,
    );
    out.push({ x: fp.x, z: fp.z, radius });
  }
  return out;
}
