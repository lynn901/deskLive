import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { StorybookWorld, type WorldHudSnapshot } from './scene/StorybookWorld';
import { INITIAL_WORLD_DAY } from './scene/ecologyLogic';
import {
  DEFAULT_PRECIPITATION_INTENSITY,
  type TimeOfDay,
  type WeatherType,
} from './scene/physicsLogic';
import { DesktopAvoidanceOverlay } from './components/DesktopAvoidanceOverlay';
import { MenuBarControlPanel } from './components/MenuBarControlPanel';
import type { TerrainPresetId } from './scene/terrainMath';
import {
  buildLocalEnvironmentConfig,
  type ForestEnvironmentConfig,
} from './scene/realEnvLogic';
import {
  detectCurrentLocation,
  fetchRealEnvironmentForLocation,
  type GeoLocationChoice,
} from './services/localEnvironmentService';
import {
  computeDesktopAvoidanceLayout,
  getDesktopSimulationPreset,
  type DesktopObstacleRect,
  type DesktopSimulationPresetId,
} from './scene/desktopAvoidanceLogic';
import {
  DEFAULT_DESKTOP_SETTINGS,
  detectDesktopSurface,
  isMacOSDesktopHost,
  requestHostRefreshLocation,
  sanitizeDesktopSettings,
  sendHostEcosystemSync,
  sendHostOpenEnvFolder,
  sendHostOpenPermissionSettings,
  sendHostQuitApp,
  sendHostResetAutoLocation,
  sendHostSelectLocation,
  sendHostUpdateEnvSync,
  sendHostUpdateSettings,
  subscribeMacOSHostMessages,
  type DesktopEnvSyncStatus,
  type DesktopSettingsPayload,
  type DesktopViewportSlicePayload,
} from './desktop/macosBridge';

const INITIAL_HUD: WorldHudSnapshot = {
  propCount: 6,
  activeGusts: 0,
  cameraPreset: 'overlook',
  worldDay: INITIAL_WORLD_DAY,
  livingTreeCount: 0,
  saplingCount: 0,
  deadSnagCount: 0,
  foxActivity: 'survey',
  foxX: -1.4,
  foxZ: 9.8,
  deerActivity: 'alert',
  deerX: 10.6,
  deerZ: 7.2,
  rabbitActivity: 'periscope',
  rabbitX: 1.8,
  rabbitZ: 12.0,
  sparrowActivity: 'look',
  sparrowX: 2.3,
  sparrowY: 5.0,
  sparrowZ: 11.4,
  owlActivity: 'sleep',
  owlX: 3.2,
  owlY: 8.1,
  owlZ: 10.7,
  hedgehogActivity: 'sleep',
  hedgehogX: -5.2,
  hedgehogZ: 8.6,
  cameraTargetX: 1.2,
  cameraTargetZ: -1.5,
  soundscapeLabel: '晴日林风',
  avoidedTreeCount: 0,
  hiddenTreeCount: 0,
  worldFootprintCount: 0,
};

interface ActiveAtmosphereState {
  timeOfDay: TimeOfDay;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  moonPhase: number;
  weather: WeatherType;
  cloudCoverPct: number | null;
  rainIntensity: number;
  snowIntensity: number;
  windStrength: number;
  windDirectionDeg: number;
  worldDay: number;
}

const DEFAULT_ATMOSPHERE: ActiveAtmosphereState = {
  timeOfDay: 'day',
  sunElevationDeg: 48,
  sunAzimuthDeg: 318,
  moonPhase: 0.18,
  weather: 'sunny',
  cloudCoverPct: null,
  rainIntensity: DEFAULT_PRECIPITATION_INTENSITY,
  snowIntensity: DEFAULT_PRECIPITATION_INTENSITY,
  windStrength: 0.65,
  windDirectionDeg: 75,
  worldDay: INITIAL_WORLD_DAY,
};

export default function App() {
  const surface = useMemo(() => detectDesktopSurface(), []);
  const isMacOSHost = useMemo(() => isMacOSDesktopHost(), []);
  const isMenuBarOnly = surface === 'menubar';
  const isWallpaperOnly = surface === 'wallpaper';

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<StorybookWorld | null>(null);

  // Unified Contract v2 Settings (synced across macOS wallpaper + menubar popover)
  const [settings, setSettings] = useState<DesktopSettingsPayload>(() => ({
    ...DEFAULT_DESKTOP_SETTINGS,
  }));

  // Geolocation-driven weather, season, daylight, wind & DESKLIVE_* env vars
  const [atmosphere, setAtmosphere] = useState<ActiveAtmosphereState>(DEFAULT_ATMOSPHERE);
  const [realEnvLoading, setRealEnvLoading] = useState(false);
  const [realEnvError, setRealEnvError] = useState<string | null>(null);
  const [realEnvConfig, setRealEnvConfig] = useState<ForestEnvironmentConfig | null>(null);
  const [envSyncStatus, setEnvSyncStatus] = useState<DesktopEnvSyncStatus | null>(null);
  const [hostEnvVars, setHostEnvVars] = useState<Record<string, string> | null>(null);

  // Desktop obstacles (native macOS host or browser preview simulator)
  const [hostObstacles, setHostObstacles] = useState<DesktopObstacleRect[]>([]);
  const [hostGlobalObstacles, setHostGlobalObstacles] = useState<DesktopObstacleRect[]>([]);
  const [hostObstaclesByScreen, setHostObstaclesByScreen] = useState<
    Record<string, DesktopObstacleRect[]>
  >({});
  const [viewportSlice, setViewportSlice] = useState<DesktopViewportSlicePayload | null>(null);
  const [hasAccessibilityPermission, setHasAccessibilityPermission] = useState<boolean>(true);
  const [simPreset, setSimPreset] = useState<DesktopSimulationPresetId>('none');

  // Browser-only floating preview toggle & WebGL context loss guard
  const [browserMenuOpen, setBrowserMenuOpen] = useState<boolean>(true);
  const [contextLost, setContextLost] = useState(false);
  const [hud, setHud] = useState<WorldHudSnapshot>(INITIAL_HUD);

  const realEnvLocationRef = useRef<GeoLocationChoice | null>(null);
  const realEnvAbortRef = useRef<AbortController | null>(null);
  const hostRefreshTimerRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const atmosphereRef = useRef(atmosphere);
  atmosphereRef.current = atmosphere;
  const hasMountedWorldOnceRef = useRef(false);

  const activeObstacles = useMemo<DesktopObstacleRect[]>(() => {
    if (isMacOSHost) return hostObstacles;
    return getDesktopSimulationPreset(simPreset).obstacles;
  }, [isMacOSHost, hostObstacles, simPreset]);

  const avoidanceLayout = useMemo(
    () => computeDesktopAvoidanceLayout(activeObstacles, settings.avoidanceEnabled),
    [activeObstacles, settings.avoidanceEnabled],
  );

  const activeEnvVars = useMemo<Record<string, string>>(() => {
    const base: Record<string, string> = {
      ...(realEnvConfig?.envVars ?? {}),
      ...(hostEnvVars ?? {}),
    };
    if (Object.keys(base).length > 0 && !hostEnvVars?.DESKLIVE_TERRAIN_PRESET) {
      base.DESKLIVE_TERRAIN_PRESET = settings.terrainPreset;
    }
    return base;
  }, [realEnvConfig, hostEnvVars, settings.terrainPreset]);

  const latestWorldSyncRef = useRef({
    settings,
    atmosphere,
    activeObstacles,
    hostGlobalObstacles,
    hostObstaclesByScreen,
    viewportSlice,
  });
  latestWorldSyncRef.current = {
    settings,
    atmosphere,
    activeObstacles,
    hostGlobalObstacles,
    hostObstaclesByScreen,
    viewportSlice,
  };

  const resolveEnvTerrainPreset = useCallback((cfg: ForestEnvironmentConfig): TerrainPresetId => {
    const fromEnv = cfg.envVars.DESKLIVE_TERRAIN_PRESET;
    if (fromEnv === 'highland' || fromEnv === 'plains' || fromEnv === 'valley') {
      return fromEnv;
    }
    return cfg.recommendedTerrainPreset;
  }, []);

  const applyAtmosphereToWorld = useCallback(
    (world: StorybookWorld, atmo: ActiveAtmosphereState) => {
      // Lock forest to live real-world season & date
      world.setTimeSpeed(0);
      world.setWorldDay(atmo.worldDay);
      world.setSunAngle(atmo.sunElevationDeg, atmo.sunAzimuthDeg);
      world.setMoonPhase(atmo.moonPhase);
      world.setTimeOfDay(atmo.timeOfDay);
      world.setRainIntensity(atmo.rainIntensity);
      world.setSnowIntensity(atmo.snowIntensity);
      world.setCloudCover(atmo.cloudCoverPct);
      world.setWeather(atmo.weather);
      world.setWindStrength(atmo.windStrength);
      world.setWindDirection(atmo.windDirectionDeg);
    },
    [],
  );

  const applyRealEnvironmentConfig = useCallback(
    (cfg: ForestEnvironmentConfig) => {
      setRealEnvConfig(cfg);
      setRealEnvError(null);

      const nextAtmo: ActiveAtmosphereState = {
        timeOfDay: cfg.timeOfDay,
        sunElevationDeg: cfg.sunElevationDeg,
        sunAzimuthDeg: cfg.sunAzimuthDeg,
        moonPhase: cfg.moonPhase,
        weather: cfg.weather,
        cloudCoverPct: typeof cfg.cloudCoverPct === 'number' ? cfg.cloudCoverPct : null,
        rainIntensity: cfg.rainIntensity,
        snowIntensity: cfg.snowIntensity,
        windStrength: cfg.windStrength,
        windDirectionDeg: cfg.windDirectionDeg,
        worldDay: cfg.worldDay,
      };
      setAtmosphere(nextAtmo);

      if (worldRef.current) {
        applyAtmosphereToWorld(worldRef.current, nextAtmo);
      }

      if (settingsRef.current.autoTerrainPreset) {
        const targetTerrain = resolveEnvTerrainPreset(cfg);
        if (settingsRef.current.terrainPreset !== targetTerrain) {
          setSettings((prev) =>
            prev.terrainPreset === targetTerrain
              ? prev
              : { ...prev, terrainPreset: targetTerrain },
          );
        }
      }
    },
    [applyAtmosphereToWorld, resolveEnvTerrainPreset],
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<DesktopSettingsPayload>) => {
      setSettings((prev) => {
        const next = sanitizeDesktopSettings(patch, prev);
        // When re-enabling autoTerrainPreset while we already have live geography, snap terrain immediately
        if (
          patch.autoTerrainPreset === true &&
          realEnvConfig &&
          patch.terrainPreset === undefined
        ) {
          next.terrainPreset = resolveEnvTerrainPreset(realEnvConfig);
        }
        return next;
      });
      if (isMacOSHost) {
        sendHostUpdateSettings(patch);
      }
    },
    [isMacOSHost, realEnvConfig, resolveEnvTerrainPreset],
  );

  const onHudRef = useRef((next: WorldHudSnapshot) => {
    setHud((prev) => {
      if (
        prev.avoidedTreeCount === next.avoidedTreeCount &&
        prev.hiddenTreeCount === next.hiddenTreeCount &&
        prev.worldFootprintCount === next.worldFootprintCount &&
        prev.livingTreeCount === next.livingTreeCount &&
        prev.soundscapeLabel === next.soundscapeLabel &&
        Math.floor(prev.worldDay) === Math.floor(next.worldDay)
      ) {
        return prev;
      }
      return next;
    });
  });

  // 1. Mount Three.js top-down 3D forest ONLY when NOT in menubar popover mode (saves GPU & RAM!)
  useEffect(() => {
    if (isMenuBarOnly) return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const world = new StorybookWorld(
      mount,
      (snapshot) => onHudRef.current(snapshot),
      () => setContextLost(true),
      settings.terrainPreset,
      settings.worldAreaScale,
    );
    worldRef.current = world;

    const latest = latestWorldSyncRef.current;
    world.setEcosystemSyncEmitter((snap) => {
      sendHostEcosystemSync(snap);
    });
    if (latest.viewportSlice) {
      world.setViewportSlice(latest.viewportSlice);
    }
    world.setTopDownCameraAngle(
      latest.settings.cameraPitchDeg,
      latest.settings.cameraYawDeg,
      latest.settings.cameraZoom,
      true,
      latest.settings.cameraViewMode,
      latest.settings.viewpointX,
      latest.settings.viewpointZ,
    );
    applyAtmosphereToWorld(world, latest.atmosphere);
    world.setPowerProfile(latest.settings.powerProfile);
    world.setAudioVolume(latest.settings.audioVolume);
    if (latest.settings.audioEnabled) {
      world.setAudioEnabled(true);
    }
    world.setDesktopAvoidance(
      latest.activeObstacles,
      latest.settings.avoidanceEnabled,
      isMacOSHost ? latest.hostGlobalObstacles : undefined,
      isMacOSHost ? latest.hostObstaclesByScreen : undefined,
    );
    hasMountedWorldOnceRef.current = true;
    const win = window as unknown as {
      __DESKLIVE_SET_PAUSED__?: (paused: boolean) => void;
    };
    win.__DESKLIVE_SET_PAUSED__ = (paused: boolean) => {
      const w = worldRef.current;
      if (!w) return;
      w.setRenderPaused(paused);
      if (!paused && latestWorldSyncRef.current.settings.audioEnabled) {
        w.setAudioEnabled(true);
      }
    };

    return () => {
      delete win.__DESKLIVE_SET_PAUSED__;
      world.setEcosystemSyncEmitter(undefined);
      world.dispose();
      worldRef.current = null;
    };
  }, [isMenuBarOnly, isMacOSHost, settings.terrainPreset, settings.worldAreaScale, applyAtmosphereToWorld]);

  // 1b. Sync multi-display viewport slice into 3D panoramic camera
  useEffect(() => {
    if (isMenuBarOnly || !hasMountedWorldOnceRef.current) return;
    worldRef.current?.setViewportSlice(viewportSlice);
  }, [isMenuBarOnly, viewportSlice]);

  // 2. Sync top-down camera pitch / yaw / zoom / parallel mode / viewpoint offset smoothly into 3D forest
  useEffect(() => {
    if (isMenuBarOnly || !hasMountedWorldOnceRef.current) return;
    worldRef.current?.setTopDownCameraAngle(
      settings.cameraPitchDeg,
      settings.cameraYawDeg,
      settings.cameraZoom,
      false,
      settings.cameraViewMode,
      settings.viewpointX,
      settings.viewpointZ,
    );
  }, [
    isMenuBarOnly,
    settings.cameraPitchDeg,
    settings.cameraYawDeg,
    settings.cameraZoom,
    settings.cameraViewMode,
    settings.viewpointX,
    settings.viewpointZ,
  ]);

  // 3. Sync desktop obstacle list & avoidance toggle into 3D forest
  useEffect(() => {
    if (isMenuBarOnly) return;
    worldRef.current?.setDesktopAvoidance(
      activeObstacles,
      settings.avoidanceEnabled,
      isMacOSHost ? hostGlobalObstacles : undefined,
      isMacOSHost ? hostObstaclesByScreen : undefined,
    );
  }, [
    isMenuBarOnly,
    isMacOSHost,
    activeObstacles,
    hostGlobalObstacles,
    hostObstaclesByScreen,
    settings.avoidanceEnabled,
  ]);

  // 4. Sync ambient audio settings into 3D forest
  useEffect(() => {
    if (isMenuBarOnly) return;
    worldRef.current?.setAudioVolume(settings.audioVolume);
    worldRef.current?.setAudioEnabled(settings.audioEnabled);
  }, [isMenuBarOnly, settings.audioEnabled, settings.audioVolume]);

  // 4b. Hot-swap power / eco profile without rebuilding the 3D forest
  useEffect(() => {
    if (isMenuBarOnly || !hasMountedWorldOnceRef.current) return;
    worldRef.current?.setPowerProfile(settings.powerProfile);
  }, [isMenuBarOnly, settings.powerProfile]);

  // 5. Subscribe to macOS native host Bridge Contract v2 messages
  useEffect(() => {
    const targetSurface = isMenuBarOnly ? 'menubar' : 'wallpaper';
    const unsubscribe = subscribeMacOSHostMessages(
      (msg) => {
        if (msg.type === 'desktop-obstacles') {
          setHostObstacles(Array.isArray(msg.payload.obstacles) ? msg.payload.obstacles : []);
          setHostGlobalObstacles(
            Array.isArray(msg.payload.globalObstacles) ? msg.payload.globalObstacles : [],
          );
          setHostObstaclesByScreen(
            msg.payload.obstaclesByScreen && typeof msg.payload.obstaclesByScreen === 'object'
              ? msg.payload.obstaclesByScreen
              : {},
          );
          setHasAccessibilityPermission(Boolean(msg.payload.hasAccessibilityPermission));
          return;
        }

        if (msg.type === 'desktop-viewport') {
          setViewportSlice(msg.payload);
          return;
        }

        if (msg.type === 'ecosystem-sync') {
          worldRef.current?.applyEcosystemSyncSnapshot(msg.payload);
          return;
        }

        if (msg.type === 'desktop-settings') {
          setSettings((prev) => sanitizeDesktopSettings(msg.payload, prev));
          return;
        }

        if (msg.type === 'desktop-env') {
          if (hostRefreshTimerRef.current !== null) {
            window.clearTimeout(hostRefreshTimerRef.current);
            hostRefreshTimerRef.current = null;
          }
          setRealEnvLoading(false);
          const p = msg.payload;
          setEnvSyncStatus(p.syncStatus);
          setHostEnvVars(p.envVars ?? null);
          realEnvLocationRef.current = {
            name: p.locationName,
            regionLabel: p.regionLabel,
            latitude: p.latitude,
            longitude: p.longitude,
            source: p.source,
          };
          const cfg = buildLocalEnvironmentConfig(
            {
              locationName: p.locationName,
              regionLabel: p.regionLabel,
              latitude: p.latitude,
              longitude: p.longitude,
              elevationM: p.elevationM,
              utcOffsetSeconds: p.utcOffsetSeconds,
              timezone: p.timezone,
              observedAt: new Date(),
              source: p.source,
              weather: p.weather,
            },
            atmosphereRef.current.worldDay,
            p.envVars,
          );
          applyRealEnvironmentConfig(cfg);
        }
      },
      { surface: targetSurface },
    );

    return () => {
      unsubscribe();
      if (hostRefreshTimerRef.current !== null) {
        window.clearTimeout(hostRefreshTimerRef.current);
        hostRefreshTimerRef.current = null;
      }
    };
  }, [isMenuBarOnly, applyRealEnvironmentConfig]);

  // 6. Browser-side live geolocation & Open-Meteo sync handlers
  const syncBrowserLocation = useCallback(
    async (location: GeoLocationChoice) => {
      realEnvAbortRef.current?.abort();
      const controller = new AbortController();
      realEnvAbortRef.current = controller;

      setRealEnvLoading(true);
      setRealEnvError(null);
      try {
        const snapshot = await fetchRealEnvironmentForLocation(location, controller.signal);
        if (controller.signal.aborted) return;
        realEnvLocationRef.current = {
          ...location,
          name: snapshot.locationName,
          regionLabel: snapshot.regionLabel,
        };
        const cfg = buildLocalEnvironmentConfig(snapshot, atmosphereRef.current.worldDay);
        setHostEnvVars(null);
        applyRealEnvironmentConfig(cfg);
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : '网络异常';
        setRealEnvError(`获取实时天气失败（${msg}），可点击刷新或切换城市。`);
      } finally {
        if (!controller.signal.aborted) {
          setRealEnvLoading(false);
        }
      }
    },
    [applyRealEnvironmentConfig],
  );

  const detectAndSyncBrowserLocation = useCallback(
    async (silent = false) => {
      realEnvAbortRef.current?.abort();
      const controller = new AbortController();
      realEnvAbortRef.current = controller;

      setRealEnvLoading(true);
      if (!silent) {
        setRealEnvError(null);
      }
      try {
        const location = await detectCurrentLocation(controller.signal);
        if (controller.signal.aborted) return;
        const snapshot = await fetchRealEnvironmentForLocation(location, controller.signal);
        if (controller.signal.aborted) return;
        realEnvLocationRef.current = {
          ...location,
          name: snapshot.locationName,
          regionLabel: snapshot.regionLabel,
        };
        const cfg = buildLocalEnvironmentConfig(snapshot, atmosphereRef.current.worldDay);
        setHostEnvVars(null);
        applyRealEnvironmentConfig(cfg);
      } catch {
        if (controller.signal.aborted) return;
        if (!silent) {
          setRealEnvError('自动定位未成功，请点击「切换城市」手动选择所在城市。');
        }
      } finally {
        if (!controller.signal.aborted) {
          setRealEnvLoading(false);
        }
      }
    },
    [applyRealEnvironmentConfig],
  );

  // Automatically sync current location silently on startup in non-macOS browsers, and refresh every 10 minutes
  useEffect(() => {
    if (isMacOSHost) return;
    void detectAndSyncBrowserLocation(true);

    const timer = window.setInterval(() => {
      if (realEnvLocationRef.current) {
        void syncBrowserLocation(realEnvLocationRef.current);
      } else {
        void detectAndSyncBrowserLocation(true);
      }
    }, 10 * 60 * 1000);

    return () => {
      window.clearInterval(timer);
      realEnvAbortRef.current?.abort();
    };
  }, [isMacOSHost, detectAndSyncBrowserLocation, syncBrowserLocation]);

  const handleRefreshLocation = useCallback(() => {
    if (isMacOSHost) {
      setRealEnvLoading(true);
      setRealEnvError(null);
      requestHostRefreshLocation();
      if (hostRefreshTimerRef.current !== null) {
        window.clearTimeout(hostRefreshTimerRef.current);
      }
      hostRefreshTimerRef.current = window.setTimeout(() => {
        hostRefreshTimerRef.current = null;
        setRealEnvLoading(false);
      }, 10000);
      return;
    }

    if (realEnvLocationRef.current) {
      void syncBrowserLocation(realEnvLocationRef.current);
    } else {
      void detectAndSyncBrowserLocation(false);
    }
  }, [isMacOSHost, syncBrowserLocation, detectAndSyncBrowserLocation]);

  const handleSelectLocation = useCallback(
    (loc: GeoLocationChoice) => {
      if (isMacOSHost) {
        setRealEnvLoading(true);
        setRealEnvError(null);
        sendHostSelectLocation({
          name: loc.name,
          regionLabel: loc.regionLabel,
          latitude: loc.latitude,
          longitude: loc.longitude,
        });
        if (hostRefreshTimerRef.current !== null) {
          window.clearTimeout(hostRefreshTimerRef.current);
        }
        hostRefreshTimerRef.current = window.setTimeout(() => {
          hostRefreshTimerRef.current = null;
          setRealEnvLoading(false);
        }, 10000);
        return;
      }
      void syncBrowserLocation(loc);
    },
    [isMacOSHost, syncBrowserLocation],
  );

  const handleResetAutoLocation = useCallback(() => {
    if (isMacOSHost) {
      setRealEnvLoading(true);
      setRealEnvError(null);
      sendHostResetAutoLocation();
      if (hostRefreshTimerRef.current !== null) {
        window.clearTimeout(hostRefreshTimerRef.current);
      }
      hostRefreshTimerRef.current = window.setTimeout(() => {
        hostRefreshTimerRef.current = null;
        setRealEnvLoading(false);
      }, 10000);
      return;
    }
    realEnvLocationRef.current = null;
    void detectAndSyncBrowserLocation(false);
  }, [isMacOSHost, detectAndSyncBrowserLocation]);

  const handleUpdateEnvSync = useCallback(
    (opts: { writeEnvFiles?: boolean; syncLaunchctl?: boolean }) => {
      setEnvSyncStatus((prev) =>
        prev
          ? {
              ...prev,
              writeEnvFiles: opts.writeEnvFiles ?? prev.writeEnvFiles,
              syncLaunchctl: opts.syncLaunchctl ?? prev.syncLaunchctl,
            }
          : {
              writeEnvFiles: opts.writeEnvFiles ?? true,
              syncLaunchctl: opts.syncLaunchctl ?? false,
              envFilePath: '~/.config/desklive/env.sh',
            },
      );
      if (isMacOSHost) {
        sendHostUpdateEnvSync(opts);
      }
    },
    [isMacOSHost],
  );

  const handleOpenPermissionSettings = useCallback(
    (kind: 'accessibility' | 'location') => {
      if (isMacOSHost) {
        sendHostOpenPermissionSettings(kind);
      }
    },
    [isMacOSHost],
  );

  const handleOpenEnvFolder = useCallback(() => {
    if (isMacOSHost) {
      sendHostOpenEnvFolder();
    }
  }, [isMacOSHost]);

  const handleQuitApp = useCallback(() => {
    if (isMacOSHost) {
      sendHostQuitApp();
    }
  }, [isMacOSHost]);

  const handleSimPresetChange = useCallback((nextPreset: DesktopSimulationPresetId) => {
    setSimPreset(nextPreset);
    if (nextPreset !== 'none') {
      setSettings((prev) => ({
        ...prev,
        avoidanceEnabled: true,
        debugOverlay: true,
      }));
    }
  }, []);

  const isNight = atmosphere.timeOfDay === 'night';

  // Dedicated macOS MenuBar NSPopover surface: NO WebGL canvas mounted!
  if (isMenuBarOnly) {
    return (
      <main
        className={`h-screen w-screen overflow-hidden ${isNight ? 'bg-[#13202E]' : 'bg-[#FAF8EC]'}`}
        data-surface="menubar"
        data-time-of-day={atmosphere.timeOfDay}
        data-terrain={settings.terrainPreset}
      >
        <MenuBarControlPanel
          variant="menubar"
          isMacOSHost={isMacOSHost}
          isNight={isNight}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          realEnvLoading={realEnvLoading}
          realEnvError={realEnvError}
          realEnvConfig={realEnvConfig}
          activeEnvVars={activeEnvVars}
          envSyncStatus={envSyncStatus}
          onRefreshLocation={handleRefreshLocation}
          onSelectLocation={handleSelectLocation}
          onResetAutoLocation={handleResetAutoLocation}
          onUpdateEnvSync={handleUpdateEnvSync}
          onOpenPermissionSettings={handleOpenPermissionSettings}
          onOpenEnvFolder={handleOpenEnvFolder}
          onQuitApp={handleQuitApp}
          obstacleCount={activeObstacles.length}
          avoidedTreeCount={hud.avoidedTreeCount}
          hasAccessibilityPermission={hasAccessibilityPermission}
          screenCount={viewportSlice?.screenCount}
          viewportSlice={viewportSlice}
        />
      </main>
    );
  }

  // Wallpaper surface (pure 3D top-down forest) or Browser preview surface (3D forest + toggleable MenuBar widget)
  return (
    <main
      className={`relative h-screen w-screen overflow-hidden ${isNight ? 'bg-[#121E32]' : 'bg-[#FAF8EC]'}`}
      data-state={contextLost ? 'context-lost' : 'ready'}
      data-surface={surface}
      data-time-of-day={atmosphere.timeOfDay}
      data-terrain={settings.terrainPreset}
      data-world-area={settings.worldAreaScale.toFixed(1)}
      data-desktop-avoidance={settings.avoidanceEnabled}
    >
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="手绘水彩风格 3D 俯视实境森林画布"
      />

      {/* Desktop obstacle & live forest avoidance debug visualization (only when debugOverlay is enabled) */}
      <DesktopAvoidanceOverlay
        visible={settings.debugOverlay}
        isNight={isNight}
        layout={avoidanceLayout}
        isMacOSHost={isMacOSHost}
        hasAccessibilityPermission={hasAccessibilityPermission}
        avoidedTreeCount={hud.avoidedTreeCount}
        hiddenTreeCount={hud.hiddenTreeCount}
        worldFootprintCount={hud.worldFootprintCount}
      />

      {/* Graceful fallback if WebGL context is ever lost */}
      {contextLost && (
        <div
          role="alert"
          className="fixed inset-0 z-30 flex items-center justify-center bg-[#FAF8EC]/95 p-6 text-center"
        >
          <div className="max-w-sm rounded-xl border border-[#1E2B22]/20 bg-[#FAF8EC] p-6 shadow-md">
            <h2 className="font-storybook text-lg font-semibold text-[#1E2B22]">
              画面渲染已暂停
            </h2>
            <p className="mt-2 text-sm text-[#435646]">
              图形上下文暂时中断，刷新页面即可恢复 3D 俯视森林场景。
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-[#365E3B] px-4 py-2 text-sm font-medium text-[#FAF8EC] hover:bg-[#2C4E31]"
            >
              重新加载场景
            </button>
          </div>
        </div>
      )}

      {/* Browser-only top-right floating MenuBar widget preview (never shown in wallpaper surface) */}
      {!isWallpaperOnly && (
        <div className="pointer-events-none fixed top-3 right-3 z-20 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setBrowserMenuOpen((v) => !v)}
            aria-expanded={browserMenuOpen}
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-md backdrop-blur-md transition-colors ${
              isNight
                ? 'border-[#C8DAE6]/25 bg-[#13202E]/92 text-[#F1EFE1] hover:bg-[#1D3044]'
                : 'border-[#1E2B22]/20 bg-[#FAF8EC]/94 text-[#1E2B22] hover:bg-[#F0EEDB]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{browserMenuOpen ? '收起菜单栏小控件' : '菜单栏小控件预览'}</span>
          </button>

          {browserMenuOpen && (
            <div className="pointer-events-auto">
              <MenuBarControlPanel
                variant="browser"
                isMacOSHost={false}
                isNight={isNight}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                realEnvLoading={realEnvLoading}
                realEnvError={realEnvError}
                realEnvConfig={realEnvConfig}
                activeEnvVars={activeEnvVars}
                envSyncStatus={envSyncStatus}
                onRefreshLocation={handleRefreshLocation}
                onSelectLocation={handleSelectLocation}
                onResetAutoLocation={handleResetAutoLocation}
                onUpdateEnvSync={handleUpdateEnvSync}
                onOpenPermissionSettings={handleOpenPermissionSettings}
                onOpenEnvFolder={handleOpenEnvFolder}
                onQuitApp={handleQuitApp}
                obstacleCount={activeObstacles.length}
                avoidedTreeCount={hud.avoidedTreeCount}
                hasAccessibilityPermission={true}
                simPreset={simPreset}
                onSimPresetChange={handleSimPresetChange}
                onClosePreview={() => setBrowserMenuOpen(false)}
              />
            </div>
          )}
        </div>
      )}
    </main>
  );
}
