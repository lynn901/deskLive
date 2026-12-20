import type { DesktopObstaclesPayload } from '../scene/desktopAvoidanceLogic';
import type { RealWeatherObservation } from '../scene/realEnvLogic';

/**
 * macOS native host <-> Web bridge (Bridge Contract v1).
 *
 * Host -> Web:
 *   - `window.__DESKLIVE_MACOS__ = { platform: 'macos', version: '1.0.0' }`
 *   - `window.__DESKLIVE_RECEIVE__(msg)`
 *
 * Web -> Host:
 *   - `window.webkit?.messageHandlers?.deskLive?.postMessage(msg)`
 */

export interface MacOSHostMetadata {
  platform: 'macos';
  version: string;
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

export type DesktopAppMode = 'wallpaper' | 'interactive';

export interface DesktopModePayload {
  mode: DesktopAppMode;
  avoidanceEnabled: boolean;
  debugOverlay: boolean;
}

export type HostToWebMessage =
  | { type: 'desktop-obstacles'; payload: DesktopObstaclesPayload }
  | { type: 'desktop-env'; payload: DesktopEnvPayload }
  | { type: 'desktop-mode'; payload: DesktopModePayload };

export type WebToHostMessage =
  | { type: 'ready' }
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
  | {
      type: 'update-env-sync';
      payload: {
        writeEnvFiles?: boolean;
        syncLaunchctl?: boolean;
        applyTerrainPreset?: boolean;
      };
    }
  | {
      type: 'update-avoidance';
      payload: {
        enabled?: boolean;
        debugOverlay?: boolean;
      };
    }
  | {
      type: 'set-mode';
      payload: {
        mode: DesktopAppMode;
      };
    }
  | {
      type: 'open-permission-settings';
      payload: {
        kind: 'accessibility' | 'location';
      };
    };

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

export function isMacOSDesktopHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.__DESKLIVE_MACOS__?.platform === 'macos';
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

export function getMacOSHostMetadata(): MacOSHostMetadata | null {
  if (!isMacOSDesktopHost()) return null;
  return window.__DESKLIVE_MACOS__ ?? null;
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
  if (
    (obj.type === 'desktop-obstacles' ||
      obj.type === 'desktop-env' ||
      obj.type === 'desktop-mode') &&
    obj.payload &&
    typeof obj.payload === 'object'
  ) {
    return obj as HostToWebMessage;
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
 * Safely posts a contract v1 message to the native macOS WKScriptMessageHandler (`deskLive`).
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

export function notifyHostReady(): boolean {
  return postMessageToMacOSHost({ type: 'ready' });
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

export function sendHostUpdateEnvSync(payload: {
  writeEnvFiles?: boolean;
  syncLaunchctl?: boolean;
  applyTerrainPreset?: boolean;
}): boolean {
  return postMessageToMacOSHost({
    type: 'update-env-sync',
    payload,
  });
}

export function sendHostUpdateAvoidance(payload: {
  enabled?: boolean;
  debugOverlay?: boolean;
}): boolean {
  return postMessageToMacOSHost({
    type: 'update-avoidance',
    payload,
  });
}

export function sendHostSetMode(mode: DesktopAppMode): boolean {
  return postMessageToMacOSHost({
    type: 'set-mode',
    payload: { mode },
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

/**
 * Subscribes to messages pushed from the macOS host via `window.__DESKLIVE_RECEIVE__`.
 * Automatically replays any buffered early messages and sends `{ type: 'ready' }` to the host.
 */
export function subscribeMacOSHostMessages(
  listener: HostMessageListener,
  options: { autoNotifyReady?: boolean } = {},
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
    notifyHostReady();
  }

  return () => {
    listeners.delete(listener);
  };
}
