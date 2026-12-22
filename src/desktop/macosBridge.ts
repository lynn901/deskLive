import type { DesktopObstaclesPayload } from '../scene/desktopAvoidanceLogic';
import type { RealWeatherObservation } from '../scene/realEnvLogic';
import type { TerrainPresetId } from '../scene/terrainMath';
import {
  clampWorldAreaMultiplier,
  sanitizePowerProfile,
  type PowerProfile,
} from '../scene/worldScaleLogic';

/**
 * macOS native host <-> Web bridge (Bridge Contract v2).
 *
 * Host -> Web:
 *   - `window.__DESKLIVE_MACOS__ = { platform: 'macos', version: '2.0.0', surface: 'wallpaper' | 'menubar' }`
 *   - `window.__DESKLIVE_RECEIVE__(msg)`
 *     1. `{ type: 'desktop-obstacles', payload: DesktopObstaclesPayload }`
 *     2. `{ type: 'desktop-env', payload: DesktopEnvPayload }`
 *     3. `{ type: 'desktop-settings', payload: DesktopSettingsPayload }`
 *
 * Web -> Host:
 *   - `window.webkit?.messageHandlers?.deskLive?.postMessage(msg)`
 *     1. `{ type: 'ready', payload?: { surface?: 'wallpaper' | 'menubar' } }`
 *     2. `{ type: 'update-settings', payload: Partial<DesktopSettingsPayload> }`
 *     3. `{ type: 'request-refresh-location' }`
 *     4. `{ type: 'select-location', payload: { name, regionLabel?, latitude, longitude } }`
 *     5. `{ type: 'reset-auto-location' }`
 *     6. `{ type: 'update-env-sync', payload: { writeEnvFiles?, syncLaunchctl? } }`
 *     7. `{ type: 'open-permission-settings', payload: { kind: 'accessibility' | 'location' } }`
 *     8. `{ type: 'open-env-folder' }`
 *     9. `{ type: 'quit-app' }`
 */

export type DesktopSurface = 'wallpaper' | 'menubar';
export type AppSurfaceMode = DesktopSurface | 'browser';
export type CameraViewMode = 'parallel' | 'single';

export interface MacOSHostMetadata {
  platform: 'macos';
  version: string;
  surface?: DesktopSurface;
}

export interface DesktopEnvSyncStatus {
  writeEnvFiles: boolean;
  syncLaunchctl: boolean;
  envFilePath: string;
  lastSyncedAt?: number | string;
  error?: string;
}

export interface DesktopEnvPayload {
  locationName: string;
  regionLabel?: string;
  latitude: number;
  longitude: number;
  elevationM?: number;
  utcOffsetSeconds: number;
  timezone?: string;
  source: 'gps' | 'ip' | 'manual';
  weather: RealWeatherObservation;
  envVars: Record<string, string>;
  syncStatus: DesktopEnvSyncStatus;
}

export interface DesktopSettingsPayload {
  /** Top-down pitch angle in degrees (15..85, default 62). */
  cameraPitchDeg: number;
  /** Horizontal orbit yaw angle in degrees (0..360, default 0). */
  cameraYawDeg: number;
  /** Top-down view distance scale multiplier (0.65..4.0, default 1.0). */
  cameraZoom: number;
  /** Multi-display camera mode: 'parallel' (parallel viewpoints per display) or 'single' (single panoramic frustum). */
  cameraViewMode: CameraViewMode;
  /** World-space horizontal viewpoint offset X (-60..60, default 0). */
  viewpointX: number;
  /** World-space horizontal viewpoint offset Z (-60..60, default 0). */
  viewpointZ: number;
  /** Active terrain preset ('valley' | 'highland' | 'plains'). */
  terrainPreset: TerrainPresetId;
  /** Automatically select terrain preset from live geography/elevation. */
  autoTerrainPreset: boolean;
  /** World area scale multiplier (1.0..4.0, default 1.0). */
  worldAreaScale: number;
  /** Render power/performance tier ('balanced' | 'eco' | 'ultraEco', default 'balanced'). */
  powerProfile: PowerProfile;
  /** Enable real-time forest tree & animal avoidance of desktop icons/widgets. */
  avoidanceEnabled: boolean;
  /** Render desktop obstacle debug wireframe overlay. */
  debugOverlay: boolean;
  /** Ambient woodland audio enabled. */
  audioEnabled: boolean;
  /** Ambient woodland audio volume (0..1, default 0.72). */
  audioVolume: number;
}

export const DESKTOP_SETTINGS_LIMITS = {
  cameraPitchMin: 15,
  cameraPitchMax: 85,
  cameraYawMin: 0,
  cameraYawMax: 360,
  cameraZoomMin: 0.65,
  cameraZoomMax: 4.0,
  viewpointMin: -140,
  viewpointMax: 140,
  worldAreaMin: 1.0,
  worldAreaMax: 4.0,
  audioVolumeMin: 0,
  audioVolumeMax: 1,
} as const;

export const DEFAULT_DESKTOP_SETTINGS: DesktopSettingsPayload = {
  cameraPitchDeg: 62,
  cameraYawDeg: 0,
  cameraZoom: 1.0,
  cameraViewMode: 'parallel',
  viewpointX: 0,
  viewpointZ: 0,
  terrainPreset: 'valley',
  autoTerrainPreset: true,
  worldAreaScale: 1.0,
  powerProfile: 'balanced',
  avoidanceEnabled: true,
  debugOverlay: false,
  audioEnabled: false,
  audioVolume: 0.72,
};

export interface DesktopScreenSliceInfo {
  screenKey: string;
  isPrimary: boolean;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface DesktopViewportSlicePayload {
  screenKey: string;
  isPrimary: boolean;
  screenCount: number;
  fullWidth: number;
  fullHeight: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  allScreens?: DesktopScreenSliceInfo[];
}

export interface SyncedAnimalPose {
  x: number;
  y?: number;
  z: number;
  yaw: number;
  activity: string;
  gaitPhase: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  perchId?: string | null;
}

export interface EcosystemSyncSnapshot {
  elapsed: number;
  worldDay: number;
  windPhase: number;
  snowDepth: number;
  pondWaterDelta: number;
  pondOverflow: number;
  fox: SyncedAnimalPose;
  deer: SyncedAnimalPose;
  rabbits: SyncedAnimalPose[];
  sparrows: SyncedAnimalPose[];
  owls: SyncedAnimalPose[];
  hedgehogs: SyncedAnimalPose[];
}

export type HostToWebMessage =
  | { type: 'desktop-obstacles'; payload: DesktopObstaclesPayload }
  | { type: 'desktop-env'; payload: DesktopEnvPayload }
  | { type: 'desktop-settings'; payload: DesktopSettingsPayload }
  | { type: 'desktop-viewport'; payload: DesktopViewportSlicePayload }
  | { type: 'ecosystem-sync'; payload: EcosystemSyncSnapshot };

export type WebToHostMessage =
  | { type: 'ready'; payload?: { surface?: DesktopSurface } }
  | { type: 'update-settings'; payload: Partial<DesktopSettingsPayload> }
  | { type: 'request-refresh-location' }
  | {
      type: 'select-location';
      payload: {
        name: string;
        regionLabel?: string;
        latitude: number;
        longitude: number;
      };
    }
  | { type: 'reset-auto-location' }
  | {
      type: 'update-env-sync';
      payload: {
        writeEnvFiles?: boolean;
        syncLaunchctl?: boolean;
      };
    }
  | {
      type: 'open-permission-settings';
      payload: {
        kind: 'accessibility' | 'location';
      };
    }
  | { type: 'open-env-folder' }
  | { type: 'quit-app' }
  | { type: 'ecosystem-sync'; payload: EcosystemSyncSnapshot };

export type HostMessageListener = (message: HostToWebMessage) => void;

interface WebKitMessageHandler {
  postMessage: (message: unknown) => void;
}

declare global {
  interface Window {
    __DESKLIVE_MACOS__?: MacOSHostMetadata;
    __DESKLIVE_RECEIVE__?: (message: unknown) => void;
    webkit?: {
      messageHandlers?: {
        deskLive?: WebKitMessageHandler;
      };
    };
  }
}

const listeners = new Set<HostMessageListener>();
const pendingMessages: HostToWebMessage[] = [];
const MAX_PENDING_MESSAGES = 16;
let receiverInstalled = false;

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function normalizeYawDeg(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  if (val === 360) return 360;
  const wrapped = ((val % 360) + 360) % 360;
  return Math.round(wrapped * 10) / 10;
}

function isTerrainPresetId(val: unknown): val is TerrainPresetId {
  return val === 'valley' || val === 'highland' || val === 'plains';
}

/**
 * Validates and clamps any partial or incoming `DesktopSettingsPayload` against
 * Bridge Contract v2 ranges.
 */
export function sanitizeDesktopSettings(
  raw: Partial<Record<keyof DesktopSettingsPayload, unknown>> | null | undefined,
  base: DesktopSettingsPayload = DEFAULT_DESKTOP_SETTINGS,
): DesktopSettingsPayload {
  const input = raw ?? {};
  const cameraPitchDeg = Math.round(
    clampFinite(
      input.cameraPitchDeg,
      DESKTOP_SETTINGS_LIMITS.cameraPitchMin,
      DESKTOP_SETTINGS_LIMITS.cameraPitchMax,
      base.cameraPitchDeg,
    ) * 10,
  ) / 10;

  const cameraYawDeg = normalizeYawDeg(input.cameraYawDeg, base.cameraYawDeg);

  const cameraZoom =
    Math.round(
      clampFinite(
        input.cameraZoom,
        DESKTOP_SETTINGS_LIMITS.cameraZoomMin,
        DESKTOP_SETTINGS_LIMITS.cameraZoomMax,
        base.cameraZoom,
      ) * 100,
    ) / 100;

  const terrainPreset: TerrainPresetId = isTerrainPresetId(input.terrainPreset)
    ? input.terrainPreset
    : base.terrainPreset;

  const autoTerrainPreset =
    typeof input.autoTerrainPreset === 'boolean'
      ? input.autoTerrainPreset
      : base.autoTerrainPreset;

  const worldAreaScale =
    typeof input.worldAreaScale === 'number' && Number.isFinite(input.worldAreaScale)
      ? clampWorldAreaMultiplier(input.worldAreaScale)
      : base.worldAreaScale;

  const avoidanceEnabled =
    typeof input.avoidanceEnabled === 'boolean'
      ? input.avoidanceEnabled
      : base.avoidanceEnabled;

  const debugOverlay =
    typeof input.debugOverlay === 'boolean' ? input.debugOverlay : base.debugOverlay;

  const audioEnabled =
    typeof input.audioEnabled === 'boolean' ? input.audioEnabled : base.audioEnabled;

  const audioVolume =
    Math.round(
      clampFinite(
        input.audioVolume,
        DESKTOP_SETTINGS_LIMITS.audioVolumeMin,
        DESKTOP_SETTINGS_LIMITS.audioVolumeMax,
        base.audioVolume,
      ) * 100,
    ) / 100;

  const cameraViewMode: CameraViewMode =
    input.cameraViewMode === 'single'
      ? 'single'
      : input.cameraViewMode === 'parallel'
        ? 'parallel'
        : base.cameraViewMode;

  const viewpointX =
    Math.round(
      clampFinite(
        input.viewpointX,
        DESKTOP_SETTINGS_LIMITS.viewpointMin,
        DESKTOP_SETTINGS_LIMITS.viewpointMax,
        base.viewpointX,
      ) * 10,
    ) / 10;

  const viewpointZ =
    Math.round(
      clampFinite(
        input.viewpointZ,
        DESKTOP_SETTINGS_LIMITS.viewpointMin,
        DESKTOP_SETTINGS_LIMITS.viewpointMax,
        base.viewpointZ,
      ) * 10,
    ) / 10;

  const powerProfile = sanitizePowerProfile(input.powerProfile, base.powerProfile);

  return {
    cameraPitchDeg,
    cameraYawDeg,
    cameraZoom,
    cameraViewMode,
    viewpointX,
    viewpointZ,
    terrainPreset,
    autoTerrainPreset,
    worldAreaScale,
    powerProfile,
    avoidanceEnabled,
    debugOverlay,
    audioEnabled,
    audioVolume,
  };
}

export function isMacOSDesktopHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.__DESKLIVE_MACOS__?.platform === 'macos';
}

export function getMacOSHostMetadata(): MacOSHostMetadata | null {
  if (!isMacOSDesktopHost()) return null;
  return window.__DESKLIVE_MACOS__ ?? null;
}

/**
 * Pure surface resolver:
 * - `?surface=menubar` or `window.__DESKLIVE_MACOS__?.surface === 'menubar'` -> `'menubar'`
 * - `?surface=wallpaper` or `window.__DESKLIVE_MACOS__?.surface === 'wallpaper'` -> `'wallpaper'`
 * - Otherwise: `'wallpaper'` if running inside macOS host, or `'browser'` in standalone browsers.
 */
export function detectDesktopSurface(
  search?: string,
  hostMeta?: MacOSHostMetadata | null,
): AppSurfaceMode {
  const effectiveSearch =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  const effectiveHost =
    hostMeta !== undefined ? hostMeta : getMacOSHostMetadata();

  if (effectiveSearch) {
    const params = new URLSearchParams(effectiveSearch);
    const paramSurface = params.get('surface');
    if (paramSurface === 'menubar') return 'menubar';
    if (paramSurface === 'wallpaper') return 'wallpaper';
  }

  if (effectiveHost?.platform === 'macos') {
    if (effectiveHost.surface === 'menubar') return 'menubar';
    return 'wallpaper';
  }

  return 'browser';
}

export function isMenuBarSurface(
  search?: string,
  hostMeta?: MacOSHostMetadata | null,
): boolean {
  return detectDesktopSurface(search, hostMeta) === 'menubar';
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function formatLocalDateTime(date: Date): string {
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ` +
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  );
}

/**
 * Formats a `syncStatus.lastSyncedAt` timestamp (Unix ms integer from macOS host,
 * numeric string, or ISO-8601 string) into a readable local `YYYY-MM-DD HH:mm:ss` label.
 */
export function formatSyncTimestamp(value?: number | string): string | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    const ms = value < 1e11 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : formatLocalDateTime(date);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return formatSyncTimestamp(Number(trimmed));
    }
    const parsedMs = Date.parse(trimmed);
    if (Number.isFinite(parsedMs)) {
      return formatLocalDateTime(new Date(parsedMs));
    }
    return trimmed;
  }
  return null;
}

export function parseHostToWebMessage(raw: unknown): HostToWebMessage | null {
  let candidate: unknown = raw;
  if (typeof raw === 'string') {
    try {
      candidate = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!candidate || typeof candidate !== 'object') return null;
  const obj = candidate as { type?: unknown; payload?: unknown };
  if (!obj.payload || typeof obj.payload !== 'object') return null;

  if (obj.type === 'desktop-obstacles' || obj.type === 'desktop-env') {
    return obj as HostToWebMessage;
  }

  if (obj.type === 'desktop-settings') {
    return {
      type: 'desktop-settings',
      payload: sanitizeDesktopSettings(
        obj.payload as Partial<Record<keyof DesktopSettingsPayload, unknown>>,
      ),
    };
  }

  if (obj.type === 'desktop-viewport') {
    const vp = obj.payload as Partial<DesktopViewportSlicePayload>;
    if (
      typeof vp.screenKey !== 'string' ||
      typeof vp.isPrimary !== 'boolean' ||
      typeof vp.screenCount !== 'number' ||
      typeof vp.fullWidth !== 'number' ||
      typeof vp.fullHeight !== 'number' ||
      typeof vp.offsetX !== 'number' ||
      typeof vp.offsetY !== 'number' ||
      typeof vp.width !== 'number' ||
      typeof vp.height !== 'number' ||
      !Number.isFinite(vp.fullWidth) ||
      !Number.isFinite(vp.fullHeight) ||
      vp.fullWidth <= 0 ||
      vp.fullHeight <= 0 ||
      vp.width <= 0 ||
      vp.height <= 0
    ) {
      return null;
    }
    return {
      type: 'desktop-viewport',
      payload: {
        screenKey: vp.screenKey,
        isPrimary: vp.isPrimary,
        screenCount: Math.max(1, Math.round(vp.screenCount)),
        fullWidth: vp.fullWidth,
        fullHeight: vp.fullHeight,
        offsetX: vp.offsetX,
        offsetY: vp.offsetY,
        width: vp.width,
        height: vp.height,
        allScreens: Array.isArray(vp.allScreens) ? vp.allScreens : undefined,
      },
    };
  }

  if (obj.type === 'ecosystem-sync') {
    const snap = obj.payload as Partial<EcosystemSyncSnapshot>;
    if (
      typeof snap.elapsed !== 'number' ||
      !Number.isFinite(snap.elapsed) ||
      typeof snap.worldDay !== 'number' ||
      !Number.isFinite(snap.worldDay) ||
      !snap.fox ||
      !snap.deer ||
      !Array.isArray(snap.rabbits) ||
      !Array.isArray(snap.sparrows) ||
      !Array.isArray(snap.owls) ||
      !Array.isArray(snap.hedgehogs)
    ) {
      return null;
    }
    return {
      type: 'ecosystem-sync',
      payload: snap as EcosystemSyncSnapshot,
    };
  }

  return null;
}

function handleIncomingHostMessage(raw: unknown): void {
  const parsed = parseHostToWebMessage(raw);
  if (!parsed) return;
  if (listeners.size === 0) {
    pendingMessages.push(parsed);
    if (pendingMessages.length > MAX_PENDING_MESSAGES) {
      pendingMessages.shift();
    }
    return;
  }
  for (const listener of listeners) {
    try {
      listener(parsed);
    } catch {
      // Never let a single subscriber throw break host bridge dispatch
    }
  }
}

function ensureHostReceiverInstalled(): void {
  if (typeof window === 'undefined' || receiverInstalled) return;
  receiverInstalled = true;
  window.__DESKLIVE_RECEIVE__ = handleIncomingHostMessage;
}

// Install receiver eagerly so messages pushed right after document load are buffered safely.
ensureHostReceiverInstalled();

/**
 * Safely posts a Contract v2 message to the native macOS WKScriptMessageHandler (`deskLive`).
 * Returns true if the native handler was present and invoked without throwing.
 */
export function postMessageToMacOSHost(message: WebToHostMessage): boolean {
  if (typeof window === 'undefined') return false;
  const handler = window.webkit?.messageHandlers?.deskLive;
  if (!handler || typeof handler.postMessage !== 'function') {
    return false;
  }
  try {
    handler.postMessage(message);
    return true;
  } catch {
    return false;
  }
}

export function notifyHostReady(surface?: DesktopSurface): boolean {
  const resolvedSurface =
    surface ??
    (detectDesktopSurface() === 'menubar' ? 'menubar' : 'wallpaper');
  return postMessageToMacOSHost({
    type: 'ready',
    payload: { surface: resolvedSurface },
  });
}

export function sendHostUpdateSettings(
  payload: Partial<DesktopSettingsPayload>,
): boolean {
  return postMessageToMacOSHost({
    type: 'update-settings',
    payload,
  });
}

export function requestHostRefreshLocation(): boolean {
  return postMessageToMacOSHost({ type: 'request-refresh-location' });
}

export function sendHostSelectLocation(payload: {
  name: string;
  regionLabel?: string;
  latitude: number;
  longitude: number;
}): boolean {
  return postMessageToMacOSHost({
    type: 'select-location',
    payload,
  });
}

export function sendHostResetAutoLocation(): boolean {
  return postMessageToMacOSHost({ type: 'reset-auto-location' });
}

export function sendHostUpdateEnvSync(payload: {
  writeEnvFiles?: boolean;
  syncLaunchctl?: boolean;
}): boolean {
  return postMessageToMacOSHost({
    type: 'update-env-sync',
    payload,
  });
}

export function sendHostOpenPermissionSettings(
  kind: 'accessibility' | 'location',
): boolean {
  return postMessageToMacOSHost({
    type: 'open-permission-settings',
    payload: { kind },
  });
}

export function sendHostOpenEnvFolder(): boolean {
  return postMessageToMacOSHost({ type: 'open-env-folder' });
}

export function sendHostQuitApp(): boolean {
  return postMessageToMacOSHost({ type: 'quit-app' });
}

export function sendHostEcosystemSync(snapshot: EcosystemSyncSnapshot): boolean {
  return postMessageToMacOSHost({
    type: 'ecosystem-sync',
    payload: snapshot,
  });
}

/**
 * Subscribes to messages pushed from the macOS host via `window.__DESKLIVE_RECEIVE__`.
 * Automatically replays any buffered early messages and sends `{ type: 'ready', payload: { surface } }`.
 */
export function subscribeMacOSHostMessages(
  listener: HostMessageListener,
  options: { autoNotifyReady?: boolean; surface?: DesktopSurface } = {},
): () => void {
  ensureHostReceiverInstalled();
  listeners.add(listener);

  if (pendingMessages.length > 0) {
    const queued = pendingMessages.splice(0, pendingMessages.length);
    for (const msg of queued) {
      try {
        listener(msg);
      } catch {
        // Ignore subscriber failure while draining early queue
      }
    }
  }

  if (options.autoNotifyReady !== false && isMacOSDesktopHost()) {
    notifyHostReady(options.surface);
  }

  return () => {
    listeners.delete(listener);
  };
}
