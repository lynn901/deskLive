import { useEffect, useMemo, useRef, useState } from 'react';
import { StorybookWorld, type WorldHudSnapshot } from './scene/StorybookWorld';
import { INITIAL_WORLD_DAY } from './scene/ecologyLogic';
import {
  DEFAULT_PRECIPITATION_INTENSITY,
  MOON_PHASE_PRESETS,
  PRECIPITATION_INTENSITY_PRESETS,
  clampPrecipitationIntensity,
  type CameraPresetId,
  type GravityMode,
  type TimeOfDay,
  type WeatherType,
} from './scene/physicsLogic';
import { ControlDock } from './components/ControlDock';
import { DesktopAvoidanceOverlay } from './components/DesktopAvoidanceOverlay';
import type { TerrainPresetId } from './scene/terrainMath';
import { clampWorldAreaMultiplier } from './scene/worldScaleLogic';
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
  computeUiSafeMargins,
  getDesktopSimulationPreset,
  type DesktopObstacleRect,
  type DesktopSimulationPresetId,
} from './scene/desktopAvoidanceLogic';
import {
  isMacOSDesktopHost,
  requestHostRefreshLocation,
  sendHostOpenPermissionSettings,
  sendHostSelectLocation,
  sendHostSetMode,
  sendHostUpdateAvoidance,
  sendHostUpdateEnvSync,
  subscribeMacOSHostMessages,
  type DesktopAppMode,
  type DesktopEnvSyncStatus,
} from './desktop/macosBridge';

const INITIAL_HUD: WorldHudSnapshot = {
  propCount: 6,
  activeGusts: 0,
  cameraPreset: 'storybook',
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
  cameraTargetX: 0,
  cameraTargetZ: -12,
  soundscapeLabel: '晴日林风',
};

const TIME_SPEED_PRESETS = [3, 28, 140] as const;

const SUN_PRESETS: ReadonlyArray<{ elevation: number; azimuth: number }> = [
  { elevation: 48, azimuth: 318 }, // 午后 (default storybook)
  { elevation: 76, azimuth: 25 },  // 正午
  { elevation: 18, azimuth: 215 }, // 斜阳 (warm golden hour visible in left sky)
];

const MOON_PRESETS: ReadonlyArray<{ elevation: number; azimuth: number }> = [
  { elevation: 13, azimuth: 158 }, // 低月 (moon perched cleanly above right cypress ridge)
  { elevation: 13, azimuth: 200 }, // 西月 (moon visible over left ridge)
  { elevation: 42, azimuth: 152 }, // 皓月 (high silvery moonlight)
];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<StorybookWorld | null>(null);

  const [collapsed, setCollapsed] = useState(false);
  const [windSweepEnabled, setWindSweepEnabled] = useState(false);
  const [explorePanMode, setExplorePanMode] = useState(false);
  const [windStrength, setWindStrength] = useState(0.7);
  const [windDirectionDeg, setWindDirectionDeg] = useState(75);
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [moonPhase, setMoonPhase] = useState(0.18);
  const [dayAngle, setDayAngle] = useState({ elevation: 48, azimuth: 318 });
  const [nightAngle, setNightAngle] = useState({ elevation: 13, azimuth: 158 });
  const [gravityMode, setGravityMode] = useState<GravityMode>('earth');
  const [weather, setWeather] = useState<WeatherType>('sunny');
  const [rainIntensity, setRainIntensity] = useState<number>(DEFAULT_PRECIPITATION_INTENSITY);
  const [snowIntensity, setSnowIntensity] = useState<number>(DEFAULT_PRECIPITATION_INTENSITY);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('storybook');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.72);
  const [timeSpeed, setTimeSpeed] = useState<number>(3);
  const [lastPlaySpeed, setLastPlaySpeed] = useState<number>(3);
  const [contextLost, setContextLost] = useState(false);
  const [hud, setHud] = useState<WorldHudSnapshot>(INITIAL_HUD);
  const [realEnvLive, setRealEnvLive] = useState(false);
  const [realEnvLoading, setRealEnvLoading] = useState(false);
  const [realEnvError, setRealEnvError] = useState<string | null>(null);
  const [realEnvConfig, setRealEnvConfig] = useState<ForestEnvironmentConfig | null>(null);
  const [realEnvOpen, setRealEnvOpen] = useState(false);
  const [terrainPreset, setTerrainPreset] = useState<TerrainPresetId>('valley');
  const [worldAreaScale, setWorldAreaScale] = useState<number>(1.0);
  const [worldAreaOpen, setWorldAreaOpen] = useState(false);
  const prevTerrainPresetRef = useRef<TerrainPresetId>('valley');

  // macOS Desktop Host, Wallpaper/Interactive Mode, Obstacle Avoidance & Env Sync
  const isMacOSHost = isMacOSDesktopHost();
  const [desktopMode, setDesktopMode] = useState<DesktopAppMode>(
    isMacOSHost ? 'wallpaper' : 'interactive',
  );
  const [desktopAvoidanceEnabled, setDesktopAvoidanceEnabled] = useState<boolean>(isMacOSHost);
  const [desktopDebugOverlay, setDesktopDebugOverlay] = useState<boolean>(false);
  const [desktopSimPreset, setDesktopSimPreset] = useState<DesktopSimulationPresetId>('none');
  const [hostObstacles, setHostObstacles] = useState<DesktopObstacleRect[]>([]);
  const [hasAccessibilityPermission, setHasAccessibilityPermission] = useState<boolean>(true);
  const [autoTerrainPreset, setAutoTerrainPreset] = useState<boolean>(false);
  const [envSyncStatus, setEnvSyncStatus] = useState<DesktopEnvSyncStatus | null>(null);
  const [hostEnvVars, setHostEnvVars] = useState<Record<string, string> | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  const realEnvLocationRef = useRef<GeoLocationChoice | null>(null);
  const realEnvAbortRef = useRef<AbortController | null>(null);
  const hostRefreshTimerRef = useRef<number | null>(null);
  const autoTerrainPresetRef = useRef(autoTerrainPreset);
  autoTerrainPresetRef.current = autoTerrainPreset;
  const hudWorldDayRef = useRef(INITIAL_WORLD_DAY);
  hudWorldDayRef.current = hud.worldDay;

  const activeObstacles = useMemo<DesktopObstacleRect[]>(() => {
    if (isMacOSHost) return hostObstacles;
    return getDesktopSimulationPreset(desktopSimPreset).obstacles;
  }, [isMacOSHost, hostObstacles, desktopSimPreset]);

  const avoidanceLayout = useMemo(
    () => computeDesktopAvoidanceLayout(activeObstacles, desktopAvoidanceEnabled),
    [activeObstacles, desktopAvoidanceEnabled],
  );

  const uiSafeMargins = useMemo(
    () =>
      computeUiSafeMargins(
        activeObstacles,
        viewportSize.width,
        viewportSize.height,
        desktopAvoidanceEnabled,
      ),
    [activeObstacles, viewportSize.width, viewportSize.height, desktopAvoidanceEnabled],
  );

  const activeEnvVars = useMemo<Record<string, string>>(() => {
    const base: Record<string, string> = {
      ...(realEnvConfig?.envVars ?? {}),
      ...(hostEnvVars ?? {}),
    };
    if (Object.keys(base).length > 0 && !hostEnvVars?.DESKLIVE_TERRAIN_PRESET) {
      base.DESKLIVE_TERRAIN_PRESET = terrainPreset;
    }
    return base;
  }, [realEnvConfig, hostEnvVars, terrainPreset]);

  const activeAngle = timeOfDay === 'night' ? nightAngle : dayAngle;

  // Snapshot of current environment state so switching terrains preserves weather, time, season, wind & audio
  const latestEnvRef = useRef({
    windSweepEnabled,
    explorePanMode,
    windStrength,
    windDirectionDeg,
    timeOfDay,
    moonPhase,
    activeAngle,
    gravityMode,
    weather,
    rainIntensity,
    snowIntensity,
    audioEnabled,
    audioVolume,
    timeSpeed,
    cameraPreset,
    worldDay: INITIAL_WORLD_DAY,
    desktopObstacles: [] as DesktopObstacleRect[],
    desktopAvoidanceEnabled: isMacOSHost,
  });
  latestEnvRef.current = {
    windSweepEnabled,
    explorePanMode,
    windStrength,
    windDirectionDeg,
    timeOfDay,
    moonPhase,
    activeAngle,
    gravityMode,
    weather,
    rainIntensity,
    snowIntensity,
    audioEnabled,
    audioVolume,
    timeSpeed,
    cameraPreset,
    worldDay: hud.worldDay,
    desktopObstacles: activeObstacles,
    desktopAvoidanceEnabled,
  };
  const hasMountedWorldOnceRef = useRef(false);

  const onHudRef = useRef((next: WorldHudSnapshot) => {
    setHud((prev) => {
      if (
        prev.propCount === next.propCount &&
        prev.activeGusts === next.activeGusts &&
        prev.cameraPreset === next.cameraPreset &&
        Math.floor(prev.worldDay) === Math.floor(next.worldDay) &&
        prev.livingTreeCount === next.livingTreeCount &&
        prev.saplingCount === next.saplingCount &&
        prev.deadSnagCount === next.deadSnagCount &&
        prev.foxActivity === next.foxActivity &&
        Math.round(prev.foxX * 5) === Math.round(next.foxX * 5) &&
        Math.round(prev.foxZ * 5) === Math.round(next.foxZ * 5) &&
        prev.deerActivity === next.deerActivity &&
        Math.round(prev.deerX * 5) === Math.round(next.deerX * 5) &&
        Math.round(prev.deerZ * 5) === Math.round(next.deerZ * 5) &&
        prev.rabbitActivity === next.rabbitActivity &&
        Math.round(prev.rabbitX * 5) === Math.round(next.rabbitX * 5) &&
        Math.round(prev.rabbitZ * 5) === Math.round(next.rabbitZ * 5) &&
        prev.sparrowActivity === next.sparrowActivity &&
        Math.round(prev.sparrowX * 5) === Math.round(next.sparrowX * 5) &&
        Math.round(prev.sparrowY * 5) === Math.round(next.sparrowY * 5) &&
        Math.round(prev.sparrowZ * 5) === Math.round(next.sparrowZ * 5) &&
        prev.owlActivity === next.owlActivity &&
        Math.round(prev.owlX * 5) === Math.round(next.owlX * 5) &&
        Math.round(prev.owlY * 5) === Math.round(next.owlY * 5) &&
        Math.round(prev.owlZ * 5) === Math.round(next.owlZ * 5) &&
        prev.hedgehogActivity === next.hedgehogActivity &&
        Math.round(prev.hedgehogX * 5) === Math.round(next.hedgehogX * 5) &&
        Math.round(prev.hedgehogZ * 5) === Math.round(next.hedgehogZ * 5) &&
        Math.round(prev.cameraTargetX * 2) === Math.round(next.cameraTargetX * 2) &&
        Math.round(prev.cameraTargetZ * 2) === Math.round(next.cameraTargetZ * 2) &&
        prev.soundscapeLabel === next.soundscapeLabel
      ) {
        return prev;
      }
      return next;
    });
  });

  // Mount Three.js + Cannon-es world for active terrainPreset & worldAreaScale; never tear down on normal HUD updates
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const terrainChanged = prevTerrainPresetRef.current !== terrainPreset;
    prevTerrainPresetRef.current = terrainPreset;

    const world = new StorybookWorld(
      mount,
      (snapshot) => onHudRef.current(snapshot),
      () => setContextLost(true),
      terrainPreset,
      worldAreaScale,
    );
    worldRef.current = world;

    // When switching terrains or area scale after initial mount, carry over active weather, season, celestial & audio settings
    if (hasMountedWorldOnceRef.current) {
      const env = latestEnvRef.current;
      world.setWindSweepEnabled(env.windSweepEnabled);
      world.setExplorePanMode(env.explorePanMode);
      world.setWindStrength(env.windStrength);
      world.setWindDirection(env.windDirectionDeg);
      world.setSunAngle(env.activeAngle.elevation, env.activeAngle.azimuth);
      world.setMoonPhase(env.moonPhase);
      world.setTimeOfDay(env.timeOfDay);
      world.setGravityMode(env.gravityMode);
      world.setRainIntensity(env.rainIntensity);
      world.setSnowIntensity(env.snowIntensity);
      world.setWeather(env.weather);
      world.setTimeSpeed(env.timeSpeed);
      world.setWorldDay(env.worldDay);
      world.setAudioVolume(env.audioVolume);
      if (env.audioEnabled) {
        world.setAudioEnabled(true);
      }
      if (terrainChanged) {
        setCameraPreset('storybook');
      } else if (env.cameraPreset !== 'storybook') {
        world.setCameraPreset(env.cameraPreset);
      }
      world.setDesktopAvoidance(env.desktopObstacles, env.desktopAvoidanceEnabled);
    } else {
      hasMountedWorldOnceRef.current = true;
      world.setDesktopAvoidance(
        latestEnvRef.current.desktopObstacles,
        latestEnvRef.current.desktopAvoidanceEnabled,
      );
    }

    return () => {
      world.dispose();
      worldRef.current = null;
    };
  }, [terrainPreset, worldAreaScale]);

  // Sync desktop avoidance layout into Three.js world whenever obstacles or enabled state change
  useEffect(() => {
    worldRef.current?.setDesktopAvoidance(activeObstacles, desktopAvoidanceEnabled);
  }, [activeObstacles, desktopAvoidanceEnabled]);

  // Track viewport size for responsive UI safe margin calculation
  useEffect(() => {
    const onResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Subscribe to macOS native host bridge messages (Bridge Contract v1)
  useEffect(() => {
    const unsubscribe = subscribeMacOSHostMessages((msg) => {
      if (msg.type === 'desktop-obstacles') {
        setHostObstacles(Array.isArray(msg.payload.obstacles) ? msg.payload.obstacles : []);
        setHasAccessibilityPermission(Boolean(msg.payload.hasAccessibilityPermission));
        return;
      }

      if (msg.type === 'desktop-mode') {
        setDesktopMode(msg.payload.mode);
        setDesktopAvoidanceEnabled(Boolean(msg.payload.avoidanceEnabled));
        setDesktopDebugOverlay(Boolean(msg.payload.debugOverlay));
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
          hudWorldDayRef.current,
          p.envVars,
        );
        applyRealEnvironmentConfig(cfg);
      }
    });

    return () => {
      unsubscribe();
      if (hostRefreshTimerRef.current !== null) {
        window.clearTimeout(hostRefreshTimerRef.current);
        hostRefreshTimerRef.current = null;
      }
    };
  }, []);

  // Keyboard shortcut: H to toggle Zen/Collapsed dock mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyH') {
        setCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resolveEnvTerrainPreset = (cfg: ForestEnvironmentConfig): TerrainPresetId => {
    const fromEnv = cfg.envVars.DESKLIVE_TERRAIN_PRESET;
    if (fromEnv === 'highland' || fromEnv === 'plains' || fromEnv === 'valley') {
      return fromEnv;
    }
    return cfg.recommendedTerrainPreset;
  };

  const applyRealEnvironmentConfig = (cfg: ForestEnvironmentConfig) => {
    setRealEnvConfig(cfg);
    setRealEnvLive(true);
    setRealEnvError(null);

    if (autoTerrainPresetRef.current) {
      const targetTerrain = resolveEnvTerrainPreset(cfg);
      setTerrainPreset((prev) => (prev === targetTerrain ? prev : targetTerrain));
    }

    // Pause accelerated ecological timeline so the forest stays locked to the real current season
    setTimeSpeed(0);
    worldRef.current?.setTimeSpeed(0);
    worldRef.current?.setWorldDay(cfg.worldDay);

    setTimeOfDay(cfg.timeOfDay);
    if (cfg.timeOfDay === 'night') {
      setNightAngle({ elevation: cfg.sunElevationDeg, azimuth: cfg.sunAzimuthDeg });
    } else {
      setDayAngle({ elevation: cfg.sunElevationDeg, azimuth: cfg.sunAzimuthDeg });
    }
    setMoonPhase(cfg.moonPhase);
    worldRef.current?.setSunAngle(cfg.sunElevationDeg, cfg.sunAzimuthDeg);
    worldRef.current?.setMoonPhase(cfg.moonPhase);
    worldRef.current?.setTimeOfDay(cfg.timeOfDay);

    setWeather(cfg.weather);
    setRainIntensity(cfg.rainIntensity);
    setSnowIntensity(cfg.snowIntensity);
    worldRef.current?.setRainIntensity(cfg.rainIntensity);
    worldRef.current?.setSnowIntensity(cfg.snowIntensity);
    worldRef.current?.setWeather(cfg.weather);

    setWindStrength(cfg.windStrength);
    setWindDirectionDeg(cfg.windDirectionDeg);
    worldRef.current?.setWindStrength(cfg.windStrength);
    worldRef.current?.setWindDirection(cfg.windDirectionDeg);
  };

  const syncLocationEnvironment = async (location: GeoLocationChoice) => {
    if (isMacOSHost) {
      setRealEnvLoading(true);
      setRealEnvError(null);
      sendHostSelectLocation({
        name: location.name,
        regionLabel: location.regionLabel,
        latitude: location.latitude,
        longitude: location.longitude,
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
      const cfg = buildLocalEnvironmentConfig(snapshot, hudWorldDayRef.current);
      setHostEnvVars(null);
      applyRealEnvironmentConfig(cfg);
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : '网络异常';
      setRealEnvError(`获取当地天气失败（${msg}），可重试或手动选择下方城市。`);
      setRealEnvOpen(true);
    } finally {
      if (!controller.signal.aborted) {
        setRealEnvLoading(false);
      }
    }
  };

  const handleSyncCurrentLocation = async () => {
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

    realEnvAbortRef.current?.abort();
    const controller = new AbortController();
    realEnvAbortRef.current = controller;

    setRealEnvLoading(true);
    setRealEnvError(null);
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
      const cfg = buildLocalEnvironmentConfig(snapshot, hudWorldDayRef.current);
      setHostEnvVars(null);
      applyRealEnvironmentConfig(cfg);
    } catch {
      if (controller.signal.aborted) return;
      setRealEnvError('未能自动获取当前位置，请允许定位权限或在下方直接搜索/选择城市。');
      setRealEnvOpen(true);
    } finally {
      if (!controller.signal.aborted) {
        setRealEnvLoading(false);
      }
    }
  };

  const handleRefreshRealEnv = () => {
    if (isMacOSHost) {
      void handleSyncCurrentLocation();
      return;
    }
    if (realEnvLocationRef.current) {
      void syncLocationEnvironment(realEnvLocationRef.current);
    } else {
      void handleSyncCurrentLocation();
    }
  };

  const handleToggleDesktopAvoidance = () => {
    setDesktopAvoidanceEnabled((prev) => {
      const next = !prev;
      if (next && !isMacOSHost && desktopSimPreset === 'none') {
        setDesktopSimPreset('right-icons-left-widget');
      }
      if (isMacOSHost) {
        sendHostUpdateAvoidance({ enabled: next });
      }
      return next;
    });
  };

  const handleToggleDesktopDebugOverlay = () => {
    setDesktopDebugOverlay((prev) => {
      const next = !prev;
      if (next && !isMacOSHost && desktopSimPreset === 'none') {
        setDesktopSimPreset('right-icons-left-widget');
      }
      if (isMacOSHost) {
        sendHostUpdateAvoidance({ debugOverlay: next });
      }
      return next;
    });
  };

  const handleSetDesktopMode = (mode: DesktopAppMode) => {
    setDesktopMode(mode);
    if (isMacOSHost) {
      sendHostSetMode(mode);
    }
  };

  const handleToggleAutoTerrainPreset = (next: boolean) => {
    setAutoTerrainPreset(next);
    if (next && realEnvConfig) {
      const targetTerrain = resolveEnvTerrainPreset(realEnvConfig);
      setTerrainPreset((prev) => (prev === targetTerrain ? prev : targetTerrain));
    }
    if (isMacOSHost) {
      sendHostUpdateEnvSync({ applyTerrainPreset: next });
    }
  };

  const handleUpdateEnvSync = (opts: {
    writeEnvFiles?: boolean;
    syncLaunchctl?: boolean;
    applyTerrainPreset?: boolean;
  }) => {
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
  };

  const handleOpenPermissionSettings = (kind: 'accessibility' | 'location') => {
    if (isMacOSHost) {
      sendHostOpenPermissionSettings(kind);
    }
  };

  // Gently refresh live weather & local celestial time every 5 minutes while live sync is enabled in browser
  useEffect(() => {
    if (isMacOSHost || !realEnvLive || !realEnvLocationRef.current) return;
    const id = window.setInterval(() => {
      if (realEnvLocationRef.current) {
        void syncLocationEnvironment(realEnvLocationRef.current);
      }
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [isMacOSHost, realEnvLive]);

  // Cancel any in-flight geolocation/weather request on unmount
  useEffect(() => {
    return () => {
      realEnvAbortRef.current?.abort();
    };
  }, []);

  const exitLiveEnvIfManual = () => {
    setRealEnvLive((prev) => (prev ? false : prev));
  };

  const handleWindSweepToggle = () => {
    setWindSweepEnabled((prev) => {
      const next = !prev;
      if (next) {
        setExplorePanMode(false);
        worldRef.current?.setExplorePanMode(false);
      }
      worldRef.current?.setWindSweepEnabled(next);
      return next;
    });
  };

  const handleExplorePanToggle = () => {
    setExplorePanMode((prev) => {
      const next = !prev;
      if (next) {
        setWindSweepEnabled(false);
        worldRef.current?.setWindSweepEnabled(false);
      }
      worldRef.current?.setExplorePanMode(next);
      return next;
    });
  };

  const handleWindChange = (val: number) => {
    exitLiveEnvIfManual();
    setWindStrength(val);
    worldRef.current?.setWindStrength(val);
  };

  const handleWindDirectionChange = (angleDeg: number) => {
    exitLiveEnvIfManual();
    const normalized = ((Math.round(angleDeg) % 360) + 360) % 360;
    setWindDirectionDeg(normalized);
    worldRef.current?.setWindDirection(normalized);
  };

  const handleTimeOfDayChange = (next: TimeOfDay) => {
    exitLiveEnvIfManual();
    setTimeOfDay(next);
    const targetAngle = next === 'night' ? nightAngle : dayAngle;
    worldRef.current?.setSunAngle(targetAngle.elevation, targetAngle.azimuth);
    worldRef.current?.setMoonPhase(moonPhase);
    worldRef.current?.setTimeOfDay(next);
  };

  const handleMoonPhaseChange = (nextPhase: number) => {
    exitLiveEnvIfManual();
    const normalized = ((nextPhase % 1) + 1) % 1;
    setMoonPhase(normalized);
    worldRef.current?.setMoonPhase(normalized);
  };

  const handleCycleMoonPhasePreset = () => {
    exitLiveEnvIfManual();
    setMoonPhase((prev) => {
      const idx = MOON_PHASE_PRESETS.findIndex((p) => {
        const diff = Math.abs(p.phase - prev);
        return Math.min(diff, 1 - diff) <= 0.045;
      });
      const next = MOON_PHASE_PRESETS[(idx + 1) % MOON_PHASE_PRESETS.length].phase;
      worldRef.current?.setMoonPhase(next);
      return next;
    });
  };

  const handleSunElevationChange = (elevationDeg: number) => {
    exitLiveEnvIfManual();
    const clamped = Math.max(10, Math.min(82, Math.round(elevationDeg)));
    const setter = timeOfDay === 'night' ? setNightAngle : setDayAngle;
    setter((prev) => {
      worldRef.current?.setSunAngle(clamped, prev.azimuth);
      return { elevation: clamped, azimuth: prev.azimuth };
    });
  };

  const handleSunAzimuthChange = (azimuthDeg: number) => {
    exitLiveEnvIfManual();
    const normalized = ((Math.round(azimuthDeg) % 360) + 360) % 360;
    const setter = timeOfDay === 'night' ? setNightAngle : setDayAngle;
    setter((prev) => {
      worldRef.current?.setSunAngle(prev.elevation, normalized);
      return { elevation: prev.elevation, azimuth: normalized };
    });
  };

  const handleCycleSunPreset = () => {
    exitLiveEnvIfManual();
    const presets = timeOfDay === 'night' ? MOON_PRESETS : SUN_PRESETS;
    const setter = timeOfDay === 'night' ? setNightAngle : setDayAngle;
    setter((prev) => {
      const currentIndex = presets.findIndex(
        (p) => Math.abs(p.elevation - prev.elevation) <= 6 && Math.abs(p.azimuth - prev.azimuth) <= 15,
      );
      const nextPreset = presets[(currentIndex + 1) % presets.length];
      worldRef.current?.setSunAngle(nextPreset.elevation, nextPreset.azimuth);
      return nextPreset;
    });
  };

  const handleGravityToggle = () => {
    const next: GravityMode = gravityMode === 'earth' ? 'breeze' : 'earth';
    setGravityMode(next);
    worldRef.current?.setGravityMode(next);
  };

  const handleWeatherChange = (next: WeatherType) => {
    exitLiveEnvIfManual();
    setWeather(next);
    worldRef.current?.setWeather(next);
  };

  const handleRainIntensityChange = (val: number) => {
    exitLiveEnvIfManual();
    const next = clampPrecipitationIntensity(val);
    setRainIntensity(next);
    worldRef.current?.setRainIntensity(next);
  };

  const handleSnowIntensityChange = (val: number) => {
    exitLiveEnvIfManual();
    const next = clampPrecipitationIntensity(val);
    setSnowIntensity(next);
    worldRef.current?.setSnowIntensity(next);
  };

  const handleCycleRainIntensityPreset = () => {
    exitLiveEnvIfManual();
    setRainIntensity((prev) => {
      const idx = PRECIPITATION_INTENSITY_PRESETS.findIndex((p) => prev <= p + 0.12);
      const next =
        PRECIPITATION_INTENSITY_PRESETS[
          (idx === -1 ? 0 : idx + 1) % PRECIPITATION_INTENSITY_PRESETS.length
        ];
      worldRef.current?.setRainIntensity(next);
      return next;
    });
  };

  const handleCycleSnowIntensityPreset = () => {
    exitLiveEnvIfManual();
    setSnowIntensity((prev) => {
      const idx = PRECIPITATION_INTENSITY_PRESETS.findIndex((p) => prev <= p + 0.12);
      const next =
        PRECIPITATION_INTENSITY_PRESETS[
          (idx === -1 ? 0 : idx + 1) % PRECIPITATION_INTENSITY_PRESETS.length
        ];
      worldRef.current?.setSnowIntensity(next);
      return next;
    });
  };

  const handleCameraChange = (preset: CameraPresetId) => {
    setCameraPreset(preset);
    worldRef.current?.setCameraPreset(preset);
  };

  const handleToggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    worldRef.current?.setAudioVolume(audioVolume);
    worldRef.current?.setAudioEnabled(next);
  };

  const handleAudioVolumeChange = (val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setAudioVolume(clamped);
    worldRef.current?.setAudioVolume(clamped);
  };

  const handleWorldDayChange = (day: number) => {
    exitLiveEnvIfManual();
    worldRef.current?.setWorldDay(day);
  };

  const handleToggleTimePlay = () => {
    if (timeSpeed > 0) {
      setLastPlaySpeed(timeSpeed);
      setTimeSpeed(0);
      worldRef.current?.setTimeSpeed(0);
    } else {
      exitLiveEnvIfManual();
      const resume = lastPlaySpeed > 0 ? lastPlaySpeed : 3;
      setTimeSpeed(resume);
      worldRef.current?.setTimeSpeed(resume);
    }
  };

  const handleCycleTimeSpeed = () => {
    exitLiveEnvIfManual();
    const currentIdx = TIME_SPEED_PRESETS.indexOf(timeSpeed as (typeof TIME_SPEED_PRESETS)[number]);
    const nextSpeed = TIME_SPEED_PRESETS[(currentIdx + 1) % TIME_SPEED_PRESETS.length];
    setTimeSpeed(nextSpeed);
    setLastPlaySpeed(nextSpeed);
    worldRef.current?.setTimeSpeed(nextSpeed);
  };

  const handleResetProps = () => {
    worldRef.current?.clearAndResetProps();
  };

  const handleTerrainPresetChange = (next: TerrainPresetId) => {
    if (next === terrainPreset) return;
    setTerrainPreset(next);
  };

  const handleWorldAreaScaleChange = (nextScale: number) => {
    const safe = clampWorldAreaMultiplier(nextScale);
    setWorldAreaScale((prev) => (Math.abs(prev - safe) < 0.05 ? prev : safe));
  };

  const handleToggleRealEnvOpen = () => {
    setRealEnvOpen((v) => {
      const next = !v;
      if (next) setWorldAreaOpen(false);
      return next;
    });
  };

  const handleToggleWorldAreaOpen = () => {
    setWorldAreaOpen((v) => {
      const next = !v;
      if (next) setRealEnvOpen(false);
      return next;
    });
  };

  const isNight = timeOfDay === 'night';
  const isWallpaperMode = desktopMode === 'wallpaper';

  return (
    <main
      className={`relative h-screen w-screen overflow-hidden ${isNight ? 'bg-[#121E32]' : 'bg-[#FAF8EC]'}`}
      data-state={contextLost ? 'context-lost' : 'ready'}
      data-time-of-day={timeOfDay}
      data-terrain={terrainPreset}
      data-world-area={worldAreaScale.toFixed(1)}
      data-desktop-mode={desktopMode}
      data-desktop-avoidance={desktopAvoidanceEnabled}
    >
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="手绘水彩风格 3D 互动山谷画布"
      />

      {/* Optional Desktop Obstacle & Safe Composition Zone Debug Visualization */}
      <DesktopAvoidanceOverlay
        visible={desktopDebugOverlay}
        isNight={isNight}
        layout={avoidanceLayout}
        isMacOSHost={isMacOSHost}
        hasAccessibilityPermission={hasAccessibilityPermission}
      />

      {/* Minimal unobtrusive top-left title & quiet hint (hidden in pure wallpaper mode) */}
      {!isWallpaperMode && (
        <header
          className="pointer-events-none fixed z-10 max-w-[90vw] transition-[top,left] duration-300"
          style={{
            top: `${uiSafeMargins.headerTopPx}px`,
            left: `${uiSafeMargins.headerLeftPx}px`,
          }}
        >
          <h1
            className={`font-storybook text-xl font-semibold tracking-wide transition-colors sm:text-2xl ${
              isNight ? 'text-[#F6F3E4]' : 'text-[#1E2B22]'
            }`}
          >
            绿野绘卷
          </h1>
          <p
            className={`mt-1 text-xs leading-relaxed transition-colors sm:text-[13px] ${
              isNight ? 'text-[#C9D8E2]' : 'text-[#2E4032]'
            }`}
          >
            {windSweepEnabled
              ? '在山谷中点击或拖拽扫过清风，吹动林木与落叶随风摇曳'
              : explorePanMode
                ? '左键拖拽平移漫游全图 · 右键拖拽旋转视角 · 双击远方快速前往'
                : '左键拖拽旋转 · 右键拖拽或双击远方漫游全图 · 滚轮缩放视角'}
          </p>
        </header>
      )}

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
              浏览器图形上下文暂时中断，刷新页面即可恢复 3D 山谷场景。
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

      {/* Unified Collapsible Bottom Control Dock (hidden in pure wallpaper mode) */}
      {!isWallpaperMode && (
        <ControlDock
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          windSweepEnabled={windSweepEnabled}
          onWindSweepToggle={handleWindSweepToggle}
          explorePanMode={explorePanMode}
          onExplorePanToggle={handleExplorePanToggle}
          windStrength={windStrength}
          onWindStrengthChange={handleWindChange}
          windDirectionDeg={windDirectionDeg}
          onWindDirectionChange={handleWindDirectionChange}
          timeOfDay={timeOfDay}
          onTimeOfDayChange={handleTimeOfDayChange}
          moonPhase={moonPhase}
          onMoonPhaseChange={handleMoonPhaseChange}
          onCycleMoonPhasePreset={handleCycleMoonPhasePreset}
          sunElevationDeg={activeAngle.elevation}
          onSunElevationChange={handleSunElevationChange}
          sunAzimuthDeg={activeAngle.azimuth}
          onSunAzimuthChange={handleSunAzimuthChange}
          onCycleSunPreset={handleCycleSunPreset}
          gravityMode={gravityMode}
          onGravityModeToggle={handleGravityToggle}
          weather={weather}
          onWeatherChange={handleWeatherChange}
          rainIntensity={rainIntensity}
          onRainIntensityChange={handleRainIntensityChange}
          onCycleRainIntensityPreset={handleCycleRainIntensityPreset}
          snowIntensity={snowIntensity}
          onSnowIntensityChange={handleSnowIntensityChange}
          onCycleSnowIntensityPreset={handleCycleSnowIntensityPreset}
          cameraPreset={cameraPreset}
          onCameraPresetChange={handleCameraChange}
          audioEnabled={audioEnabled}
          onToggleAudio={handleToggleAudio}
          audioVolume={audioVolume}
          onAudioVolumeChange={handleAudioVolumeChange}
          timeSpeed={timeSpeed}
          onToggleTimePlay={handleToggleTimePlay}
          onCycleTimeSpeed={handleCycleTimeSpeed}
          onWorldDayChange={handleWorldDayChange}
          onResetProps={handleResetProps}
          realEnvLive={realEnvLive}
          realEnvLoading={realEnvLoading}
          realEnvError={realEnvError}
          realEnvConfig={realEnvConfig}
          realEnvOpen={realEnvOpen}
          onToggleRealEnvOpen={handleToggleRealEnvOpen}
          onCloseRealEnv={() => setRealEnvOpen(false)}
          onSyncCurrentLocation={() => void handleSyncCurrentLocation()}
          onSelectRealEnvLocation={(loc) => void syncLocationEnvironment(loc)}
          onRefreshRealEnv={handleRefreshRealEnv}
          onDisableRealEnvLive={() => setRealEnvLive(false)}
          terrainPreset={terrainPreset}
          onTerrainPresetChange={handleTerrainPresetChange}
          worldAreaScale={worldAreaScale}
          worldAreaOpen={worldAreaOpen}
          onToggleWorldAreaOpen={handleToggleWorldAreaOpen}
          onCloseWorldArea={() => setWorldAreaOpen(false)}
          onWorldAreaScaleChange={handleWorldAreaScaleChange}
          isMacOSHost={isMacOSHost}
          desktopMode={desktopMode}
          onSetDesktopMode={handleSetDesktopMode}
          desktopAvoidanceEnabled={desktopAvoidanceEnabled}
          onToggleDesktopAvoidance={handleToggleDesktopAvoidance}
          desktopDebugOverlay={desktopDebugOverlay}
          onToggleDesktopDebugOverlay={handleToggleDesktopDebugOverlay}
          desktopSimPreset={desktopSimPreset}
          onDesktopSimPresetChange={setDesktopSimPreset}
          desktopObstacleCount={activeObstacles.length}
          hasAccessibilityPermission={hasAccessibilityPermission}
          onOpenPermissionSettings={handleOpenPermissionSettings}
          uiSafeMargins={uiSafeMargins}
          autoTerrainPreset={autoTerrainPreset}
          onToggleAutoTerrainPreset={handleToggleAutoTerrainPreset}
          envSyncStatus={envSyncStatus}
          onUpdateEnvSync={handleUpdateEnvSync}
          activeEnvVars={activeEnvVars}
          hud={hud}
        />
      )}
    </main>
  );
}
