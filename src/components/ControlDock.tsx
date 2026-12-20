import {
  ChevronDown,
  ChevronUp,
  Wind,
  RotateCcw,
  Volume2,
  VolumeX,
  Feather,
  Orbit,
  Navigation2,
  Sun,
  Moon,
  Play,
  Pause,
  FastForward,
  CloudRain,
  Snowflake,
  LocateFixed,
  Loader2,
  Mountain,
  Trees,
  Maximize2,
  Move,
  LayoutGrid,
  ScanEye,
  Monitor,
  ShieldAlert,
} from 'lucide-react';
import type { ForestEnvironmentConfig } from '../scene/realEnvLogic';
import type { GeoLocationChoice } from '../services/localEnvironmentService';
import { LocalEnvironmentPopover } from './LocalEnvironmentPopover';
import { WorldAreaPopover } from './WorldAreaPopover';
import { TERRAIN_PRESETS, type TerrainPresetId } from '../scene/terrainMath';
import { formatWorldAreaLabel } from '../scene/worldScaleLogic';
import {
  DESKTOP_SIMULATION_PRESETS,
  type DesktopSimulationPresetId,
  type UiSafeMargins,
} from '../scene/desktopAvoidanceLogic';
import type { DesktopAppMode, DesktopEnvSyncStatus } from '../desktop/macosBridge';
import {
  CAMERA_PRESETS,
  PRECIPITATION_INTENSITY_MAX,
  PRECIPITATION_INTENSITY_MIN,
  computeMoonPhaseAppearance,
  computeSunLighting,
  formatLunarPhaseLabel,
  formatRainIntensityLabel,
  formatSnowIntensityLabel,
  formatWindDirectionLabel,
  type CameraPresetId,
  type GravityMode,
  type TimeOfDay,
  type WeatherType,
} from '../scene/physicsLogic';
import { formatWorldDate, MAX_TIMELINE_DAYS } from '../scene/ecologyLogic';
import type { WorldHudSnapshot } from '../scene/StorybookWorld';

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  windSweepEnabled: boolean;
  onWindSweepToggle: () => void;
  explorePanMode: boolean;
  onExplorePanToggle: () => void;
  windStrength: number;
  onWindStrengthChange: (value: number) => void;
  windDirectionDeg: number;
  onWindDirectionChange: (angleDeg: number) => void;
  timeOfDay: TimeOfDay;
  onTimeOfDayChange: (next: TimeOfDay) => void;
  moonPhase: number;
  onMoonPhaseChange: (phase: number) => void;
  onCycleMoonPhasePreset: () => void;
  sunElevationDeg: number;
  onSunElevationChange: (elevationDeg: number) => void;
  sunAzimuthDeg: number;
  onSunAzimuthChange: (azimuthDeg: number) => void;
  onCycleSunPreset: () => void;
  gravityMode: GravityMode;
  onGravityModeToggle: () => void;
  weather: WeatherType;
  onWeatherChange: (weather: WeatherType) => void;
  rainIntensity: number;
  onRainIntensityChange: (value: number) => void;
  onCycleRainIntensityPreset: () => void;
  snowIntensity: number;
  onSnowIntensityChange: (value: number) => void;
  onCycleSnowIntensityPreset: () => void;
  cameraPreset: CameraPresetId;
  onCameraPresetChange: (preset: CameraPresetId) => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  audioVolume: number;
  onAudioVolumeChange: (value: number) => void;
  timeSpeed: number;
  onToggleTimePlay: () => void;
  onCycleTimeSpeed: () => void;
  onWorldDayChange: (day: number) => void;
  onResetProps: () => void;
  realEnvLive: boolean;
  realEnvLoading: boolean;
  realEnvError: string | null;
  realEnvConfig: ForestEnvironmentConfig | null;
  realEnvOpen: boolean;
  onToggleRealEnvOpen: () => void;
  onCloseRealEnv: () => void;
  onSyncCurrentLocation: () => void;
  onSelectRealEnvLocation: (loc: GeoLocationChoice) => void;
  onRefreshRealEnv: () => void;
  onDisableRealEnvLive: () => void;
  terrainPreset: TerrainPresetId;
  onTerrainPresetChange: (preset: TerrainPresetId) => void;
  worldAreaScale: number;
  worldAreaOpen: boolean;
  onToggleWorldAreaOpen: () => void;
  onCloseWorldArea: () => void;
  onWorldAreaScaleChange: (nextScale: number) => void;
  isMacOSHost: boolean;
  desktopMode: DesktopAppMode;
  onSetDesktopMode: (mode: DesktopAppMode) => void;
  desktopAvoidanceEnabled: boolean;
  onToggleDesktopAvoidance: () => void;
  desktopDebugOverlay: boolean;
  onToggleDesktopDebugOverlay: () => void;
  desktopSimPreset: DesktopSimulationPresetId;
  onDesktopSimPresetChange: (preset: DesktopSimulationPresetId) => void;
  desktopObstacleCount: number;
  hasAccessibilityPermission: boolean;
  onOpenPermissionSettings: (kind: 'accessibility' | 'location') => void;
  uiSafeMargins: UiSafeMargins;
  autoTerrainPreset: boolean;
  onToggleAutoTerrainPreset: (next: boolean) => void;
  envSyncStatus: DesktopEnvSyncStatus | null;
  onUpdateEnvSync: (opts: {
    writeEnvFiles?: boolean;
    syncLaunchctl?: boolean;
    applyTerrainPreset?: boolean;
  }) => void;
  activeEnvVars: Record<string, string>;
  hud: WorldHudSnapshot;
}

const TERRAIN_ORDER: TerrainPresetId[] = ['valley', 'highland', 'plains'];

const WEATHER_OPTIONS: Array<{ id: WeatherType; dayLabel: string; nightLabel: string }> = [
  { id: 'sunny', dayLabel: '晴阳', nightLabel: '晴夜' },
  { id: 'cloudy', dayLabel: '阴天', nightLabel: '阴夜' },
  { id: 'rain', dayLabel: '细雨', nightLabel: '夜雨' },
  { id: 'snow', dayLabel: '飘雪', nightLabel: '夜雪' },
  { id: 'fog', dayLabel: '晨雾', nightLabel: '夜雾' },
];

const CAMERA_ORDER: CameraPresetId[] = [
  'storybook',
  'meadow',
  'fox',
  'deer',
  'rabbit',
  'sparrow',
  'owl',
  'hedgehog',
  'overlook',
];

function formatSpeedLabel(daysPerSec: number): string {
  if (daysPerSec <= 0) return '暂停';
  if (daysPerSec <= 6) return '徐行';
  if (daysPerSec <= 45) return '流转';
  return '纪年';
}

function LunarPhaseIcon({ phase }: { phase: number }) {
  const p = ((phase % 1) + 1) % 1;
  const r = 5.5;
  const cx = 8;
  const cy = 8;
  const rx = Math.abs(Math.cos(p * Math.PI * 2)) * r;

  let litPath = '';
  if (p >= 0.015 && p <= 0.985) {
    if (p <= 0.5) {
      // Waxing: right limb illuminated
      const innerSweep = p < 0.25 ? 0 : 1;
      litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;
    } else {
      // Waning: left limb illuminated
      const innerSweep = p < 0.75 ? 0 : 1;
      litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;
    }
  }

  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5 shrink-0"
      aria-hidden="true"
    >
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="#0F1A26"
        stroke="#EEDB8B"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      {litPath && <path d={litPath} fill="#F4EAC4" />}
    </svg>
  );
}

export function ControlDock({
  collapsed,
  onToggleCollapse,
  windSweepEnabled,
  onWindSweepToggle,
  explorePanMode,
  onExplorePanToggle,
  windStrength,
  onWindStrengthChange,
  windDirectionDeg,
  onWindDirectionChange,
  timeOfDay,
  onTimeOfDayChange,
  moonPhase,
  onMoonPhaseChange,
  onCycleMoonPhasePreset,
  sunElevationDeg,
  onSunElevationChange,
  sunAzimuthDeg,
  onSunAzimuthChange,
  onCycleSunPreset,
  gravityMode,
  onGravityModeToggle,
  weather,
  onWeatherChange,
  rainIntensity,
  onRainIntensityChange,
  onCycleRainIntensityPreset,
  snowIntensity,
  onSnowIntensityChange,
  onCycleSnowIntensityPreset,
  cameraPreset,
  onCameraPresetChange,
  audioEnabled,
  onToggleAudio,
  audioVolume,
  onAudioVolumeChange,
  timeSpeed,
  onToggleTimePlay,
  onCycleTimeSpeed,
  onWorldDayChange,
  onResetProps,
  realEnvLive,
  realEnvLoading,
  realEnvError,
  realEnvConfig,
  realEnvOpen,
  onToggleRealEnvOpen,
  onCloseRealEnv,
  onSyncCurrentLocation,
  onSelectRealEnvLocation,
  onRefreshRealEnv,
  onDisableRealEnvLive,
  terrainPreset,
  onTerrainPresetChange,
  worldAreaScale,
  worldAreaOpen,
  onToggleWorldAreaOpen,
  onCloseWorldArea,
  onWorldAreaScaleChange,
  isMacOSHost,
  desktopMode,
  onSetDesktopMode,
  desktopAvoidanceEnabled,
  onToggleDesktopAvoidance,
  desktopDebugOverlay,
  onToggleDesktopDebugOverlay,
  desktopSimPreset,
  onDesktopSimPresetChange,
  desktopObstacleCount,
  hasAccessibilityPermission,
  onOpenPermissionSettings,
  uiSafeMargins,
  autoTerrainPreset,
  onToggleAutoTerrainPreset,
  envSyncStatus,
  onUpdateEnvSync,
  activeEnvVars,
  hud,
}: ControlDockProps) {
  const isNight = timeOfDay === 'night';
  const celestialPhaseLabel = isNight
    ? formatLunarPhaseLabel(sunElevationDeg)
    : computeSunLighting(sunElevationDeg, sunAzimuthDeg).phaseLabel;
  const lunarAppearance = computeMoonPhaseAppearance(moonPhase);
  const worldDate = formatWorldDate(hud.worldDay);
  const isTimePlaying = timeSpeed > 0;

  const surfaceCard = isNight
    ? 'border-[#C8DAE6]/18 bg-[#152230]/94 text-[#F2F0E2] shadow-[0_12px_32px_rgba(6,12,20,0.45)]'
    : 'border-[#1E2B22]/20 bg-[#FAF8EC]/95 text-[#1E2B22] shadow-[0_10px_30px_rgba(30,43,34,0.12)]';
  const groupShell = isNight
    ? 'border-[#C8DAE6]/14 bg-[#0F1A26]'
    : 'border-[#1E2B22]/15 bg-[#EFEFE0]';
  const subtleBtn = isNight
    ? 'border-[#C8DAE6]/18 bg-[#1E2E3F] text-[#DCE8EF] hover:bg-[#273B4F]'
    : 'border-[#1E2B22]/18 bg-[#F4F3E4] text-[#243529] hover:bg-[#EAEAD5]';
  const labelMuted = isNight ? 'text-[#B8CBD8]' : 'text-[#354938]';
  const valueMuted = isNight ? 'text-[#9CB3C4]' : 'text-[#4B5E4E]';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-20 flex flex-col items-center"
      style={{
        bottom: `${uiSafeMargins.dockBottomPx}px`,
        paddingLeft: `${uiSafeMargins.dockLeftPx}px`,
        paddingRight: `${uiSafeMargins.dockRightPx}px`,
      }}
      data-testid="control-dock"
      data-prop-count={hud.propCount}
      data-camera-preset={cameraPreset}
      data-wind-direction={windDirectionDeg}
      data-sun-elevation={sunElevationDeg}
      data-sun-azimuth={sunAzimuthDeg}
      data-weather={weather}
      data-rain-intensity={rainIntensity.toFixed(1)}
      data-snow-intensity={snowIntensity.toFixed(1)}
      data-time-of-day={timeOfDay}
      data-moon-phase={lunarAppearance.phase.toFixed(2)}
      data-moon-phase-label={lunarAppearance.phaseLabel}
      data-world-day={Math.round(hud.worldDay)}
      data-world-year={worldDate.year}
      data-solar-term={worldDate.solarTerm}
      data-season={worldDate.seasonName}
      data-living-tree-count={hud.livingTreeCount}
      data-sapling-count={hud.saplingCount}
      data-dead-snag-count={hud.deadSnagCount}
      data-fox-activity={hud.foxActivity}
      data-fox-pos={`${hud.foxX.toFixed(1)},${hud.foxZ.toFixed(1)}`}
      data-deer-activity={hud.deerActivity}
      data-deer-pos={`${hud.deerX.toFixed(1)},${hud.deerZ.toFixed(1)}`}
      data-rabbit-activity={hud.rabbitActivity}
      data-rabbit-pos={`${hud.rabbitX.toFixed(1)},${hud.rabbitZ.toFixed(1)}`}
      data-sparrow-activity={hud.sparrowActivity}
      data-sparrow-pos={`${hud.sparrowX.toFixed(1)},${hud.sparrowY.toFixed(1)},${hud.sparrowZ.toFixed(1)}`}
      data-owl-activity={hud.owlActivity}
      data-owl-pos={`${hud.owlX.toFixed(1)},${hud.owlY.toFixed(1)},${hud.owlZ.toFixed(1)}`}
      data-hedgehog-activity={hud.hedgehogActivity}
      data-hedgehog-pos={`${hud.hedgehogX.toFixed(1)},${hud.hedgehogZ.toFixed(1)}`}
      data-audio-enabled={audioEnabled}
      data-soundscape={hud.soundscapeLabel}
      data-real-env-active={realEnvLive}
      data-real-env-location={realEnvConfig?.locationName ?? ''}
      data-real-env-weather={realEnvConfig?.weatherLabel ?? ''}
      data-terrain={terrainPreset}
      data-world-area={worldAreaScale.toFixed(1)}
      data-explore-pan={explorePanMode}
      data-camera-target={`${hud.cameraTargetX.toFixed(1)},${hud.cameraTargetZ.toFixed(1)}`}
      data-desktop-mode={desktopMode}
      data-desktop-avoidance={desktopAvoidanceEnabled}
      data-desktop-debug={desktopDebugOverlay}
      data-desktop-obstacles={desktopObstacleCount}
    >
      {/* Floating Local Real-World Environment Popover */}
      <LocalEnvironmentPopover
        isNight={isNight}
        isOpen={realEnvOpen && !collapsed}
        isLive={realEnvLive}
        loading={realEnvLoading}
        error={realEnvError}
        config={realEnvConfig}
        isMacOSHost={isMacOSHost}
        autoTerrainPreset={autoTerrainPreset}
        onToggleAutoTerrainPreset={onToggleAutoTerrainPreset}
        envSyncStatus={envSyncStatus}
        onUpdateEnvSync={onUpdateEnvSync}
        onOpenPermissionSettings={isMacOSHost ? onOpenPermissionSettings : undefined}
        activeEnvVars={activeEnvVars}
        onClose={onCloseRealEnv}
        onSyncCurrentLocation={onSyncCurrentLocation}
        onSelectLocation={onSelectRealEnvLocation}
        onRefreshCurrent={onRefreshRealEnv}
        onDisableLive={onDisableRealEnvLive}
      />

      {/* Floating World Area Configuration Popover */}
      <WorldAreaPopover
        isNight={isNight}
        isOpen={worldAreaOpen && !collapsed}
        worldAreaScale={worldAreaScale}
        isHighland={terrainPreset === 'highland'}
        onClose={onCloseWorldArea}
        onApplyWorldAreaScale={onWorldAreaScaleChange}
      />

      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? '展开控制栏' : '收起控制栏'}
        className={`pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded-t-lg rounded-b-md border px-3 py-1 text-xs font-medium shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3D6940] whitespace-nowrap ${
          isNight
            ? 'border-[#C8DAE6]/20 bg-[#152230]/94 text-[#F2F0E2] hover:bg-[#1E2F42]'
            : 'border-[#1E2B22]/22 bg-[#FAF8EC]/95 text-[#1E2B22] hover:bg-[#F0F1DF]'
        }`}
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {realEnvLive && realEnvConfig
                ? `展开控制 · ${realEnvConfig.locationName} ${realEnvConfig.temperatureC}°C ${realEnvConfig.weatherLabel}`
                : `展开控制 · 第${worldDate.year}年 ${worldDate.solarTerm}`}
            </span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>收起控制</span>
          </>
        )}
      </button>

      {/* Main Unified Bottom Dock */}
      {!collapsed && (
        <section
          aria-label="场景互动与物理控制栏"
          className={`pointer-events-auto w-full max-w-[1380px] rounded-xl border px-3 py-1.5 transition-colors sm:px-3.5 sm:py-2 ${surfaceCard}`}
        >
          <div className="flex flex-col gap-1.5">
            {/* Row 1: Interaction Tools + Physics Triggers + Day/Night + Weather + Camera Presets + Reset/Audio */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Interactive wind-sweep drag toggle */}
                <button
                  type="button"
                  onClick={onWindSweepToggle}
                  aria-pressed={windSweepEnabled}
                  className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    windSweepEnabled
                      ? isNight
                        ? 'border-[#7EB68E]/40 bg-[#38664E] text-[#FAF8EC] shadow-xs'
                        : 'border-[#365E3B]/40 bg-[#365E3B] text-[#FAF8EC] shadow-xs'
                      : subtleBtn
                  }`}
                >
                  <Wind className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>唤起清风</span>
                </button>

                <button
                  type="button"
                  onClick={onExplorePanToggle}
                  aria-pressed={explorePanMode}
                  title="开启后左键拖拽即可平移漫游全图（默认亦可右键拖拽或双击远方前往）"
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    explorePanMode
                      ? isNight
                        ? 'border-[#7EB68E]/40 bg-[#38664E] text-[#FAF8EC] shadow-xs'
                        : 'border-[#365E3B]/40 bg-[#365E3B] text-[#FAF8EC] shadow-xs'
                      : subtleBtn
                  }`}
                >
                  <Move className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>漫游</span>
                </button>

                <button
                  type="button"
                  onClick={onGravityModeToggle}
                  aria-pressed={gravityMode === 'breeze'}
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    gravityMode === 'breeze'
                      ? 'border-[#38664E] bg-[#365E3B] text-[#FAF8EC]'
                      : subtleBtn
                  }`}
                >
                  <Feather className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{gravityMode === 'breeze' ? '轻盈微风' : '标准重力'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!realEnvConfig && !realEnvLoading && !realEnvOpen) {
                      onSyncCurrentLocation();
                    } else {
                      onToggleRealEnvOpen();
                    }
                  }}
                  aria-expanded={realEnvOpen}
                  aria-pressed={realEnvLive}
                  aria-label={
                    realEnvLive && realEnvConfig
                      ? `当地实境已同步：${realEnvConfig.locationName} ${realEnvConfig.temperatureC}度 ${realEnvConfig.weatherLabel}，点击查看或切换城市`
                      : '同步当前位置的时间、季节与天气'
                  }
                  title={
                    realEnvLive && realEnvConfig
                      ? `当前同步：${realEnvConfig.locationName} · ${realEnvConfig.localTimeLabel} · ${realEnvConfig.solarTerm} · ${realEnvConfig.temperatureC}°C ${realEnvConfig.weatherLabel}`
                      : '根据当前位置的时间、季节与天气实时配置森林环境'
                  }
                  className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    realEnvLive
                      ? isNight
                        ? 'border-[#7EB68E]/45 bg-[#2B5242] text-[#FAF8EC] shadow-xs'
                        : 'border-[#365E3B]/40 bg-[#365E3B] text-[#FAF8EC] shadow-xs'
                      : subtleBtn
                  }`}
                >
                  {realEnvLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {realEnvLoading
                      ? '同步中…'
                      : realEnvLive && realEnvConfig
                        ? `${realEnvConfig.locationName} · ${realEnvConfig.temperatureC}°C ${realEnvConfig.weatherLabel}`
                        : '当地实境'}
                  </span>
                </button>

                {/* Desktop Obstacle Avoidance toggle */}
                <button
                  type="button"
                  onClick={onToggleDesktopAvoidance}
                  aria-pressed={desktopAvoidanceEnabled}
                  title="自动避开桌面文件、文件夹、小组件与 Dock，将绘本主景观与小动物移至清晰可视区域"
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    desktopAvoidanceEnabled
                      ? isNight
                        ? 'border-[#7EB68E]/45 bg-[#2B5242] text-[#FAF8EC] shadow-xs'
                        : 'border-[#365E3B]/40 bg-[#365E3B] text-[#FAF8EC] shadow-xs'
                      : subtleBtn
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    桌面避让{desktopAvoidanceEnabled && desktopObstacleCount > 0 ? ` · ${desktopObstacleCount}` : ''}
                  </span>
                </button>

                {/* Avoidance Debug Visualization Overlay toggle */}
                <button
                  type="button"
                  onClick={onToggleDesktopDebugOverlay}
                  aria-pressed={desktopDebugOverlay}
                  title="显示/隐藏桌面文件、小组件与主构图安全区的调试标注框"
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    desktopDebugOverlay
                      ? isNight
                        ? 'border-emerald-400/45 bg-[#1E4738] text-[#D7FBE8] shadow-xs'
                        : 'border-emerald-700/40 bg-[#2C5E44] text-[#FAF8EC] shadow-xs'
                      : subtleBtn
                  }`}
                >
                  <ScanEye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>避让视图</span>
                </button>

                {/* Browser-side Desktop Obstacle Simulation Preset selector */}
                {!isMacOSHost && (desktopAvoidanceEnabled || desktopDebugOverlay) && (
                  <label className="inline-flex items-center gap-1">
                    <span className="sr-only">模拟桌面布局预设</span>
                    <select
                      aria-label="模拟桌面布局预设"
                      value={desktopSimPreset}
                      onChange={(e) =>
                        onDesktopSimPresetChange(e.target.value as DesktopSimulationPresetId)
                      }
                      className={`min-h-[30px] rounded-lg border px-2 py-0.5 text-xs font-medium outline-none transition-colors ${subtleBtn}`}
                    >
                      {DESKTOP_SIMULATION_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          模拟：{preset.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {/* macOS Host quick actions: Accessibility permission hint & return to wallpaper mode */}
                {isMacOSHost && !hasAccessibilityPermission && desktopAvoidanceEnabled && (
                  <button
                    type="button"
                    onClick={() => onOpenPermissionSettings('accessibility')}
                    title="授予辅助功能权限以精确检测每个桌面文件与文件夹位置"
                    className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isNight
                        ? 'border-amber-400/35 bg-[#3B2B1C] text-amber-200 hover:bg-[#4A3623]'
                        : 'border-amber-700/30 bg-[#FBF2E1] text-[#7D4B16] hover:bg-[#F5E6CB]'
                    }`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>开启精确检测</span>
                  </button>
                )}

                {isMacOSHost && desktopMode === 'interactive' && (
                  <button
                    type="button"
                    onClick={() => onSetDesktopMode('wallpaper')}
                    title="返回纯净桌面壁纸模式"
                    className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${subtleBtn}`}
                  >
                    <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>壁纸模式</span>
                  </button>
                )}
              </div>

              {/* Right group: Day/Night + Weather scenes + Camera presets + Reset + Audio */}
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Day / Night toggle */}
                <div
                  role="group"
                  aria-label="昼夜切换"
                  className={`inline-flex items-center rounded-lg border p-0.5 ${groupShell}`}
                >
                  <button
                    type="button"
                    onClick={() => onTimeOfDayChange('day')}
                    aria-pressed={!isNight}
                    className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                      !isNight
                        ? 'bg-[#FAF8EC] text-[#1E2B22] shadow-xs'
                        : 'text-[#A9BDCC] hover:text-[#F2F0E2]'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5 text-[#C1892A]" aria-hidden="true" />
                    <span>白昼</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onTimeOfDayChange('night')}
                    aria-pressed={isNight}
                    className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                      isNight
                        ? 'bg-[#29425B] text-[#FAF4DA] shadow-xs'
                        : 'text-[#4B5E4E] hover:text-[#1E2B22]'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5 text-[#D8C57B]" aria-hidden="true" />
                    <span>夜晚</span>
                  </button>
                </div>

                {/* Weather scene selector */}
                <div className="flex items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="天气场景切换"
                    className={`inline-flex items-center rounded-lg border p-0.5 ${groupShell}`}
                  >
                    {WEATHER_OPTIONS.map((w) => {
                      const active = weather === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => onWeatherChange(w.id)}
                          aria-pressed={active}
                          className={`min-h-[28px] rounded-md px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                            active
                              ? isNight
                                ? 'bg-[#283E54] text-[#FAF8EC] shadow-xs'
                                : 'bg-[#FAF8EC] text-[#1E2B22] shadow-xs'
                              : isNight
                                ? 'text-[#A2B7C7] hover:text-[#F2F0E2]'
                                : 'text-[#4B5E4E] hover:text-[#1E2B22]'
                          }`}
                        >
                          {isNight ? w.nightLabel : w.dayLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Camera preset selector */}
                <div className="flex max-w-full items-center gap-1.5">
                  <Orbit className={`hidden h-3.5 w-3.5 xl:inline ${valueMuted}`} aria-hidden="true" />
                  <div
                    role="group"
                    aria-label="视角预设切换"
                    className={`inline-flex max-w-full items-center overflow-x-auto rounded-lg border p-0.5 ${groupShell}`}
                  >
                    {CAMERA_ORDER.map((id) => {
                      const active = cameraPreset === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onCameraPresetChange(id)}
                          aria-pressed={active}
                          className={`min-h-[28px] rounded-md px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                            active
                              ? isNight
                                ? 'bg-[#283E54] text-[#FAF8EC] shadow-xs'
                                : 'bg-[#FAF8EC] text-[#1E2B22] shadow-xs'
                              : isNight
                                ? 'text-[#A2B7C7] hover:text-[#F2F0E2]'
                                : 'text-[#4B5E4E] hover:text-[#1E2B22]'
                          }`}
                        >
                          {CAMERA_PRESETS[id].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onResetProps}
                  aria-label="重置物理林叶"
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${subtleBtn}`}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>重置</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleAudio}
                  aria-pressed={audioEnabled}
                  aria-label={
                    audioEnabled
                      ? `关闭场景白噪声，当前声景${hud.soundscapeLabel}`
                      : '开启场景白噪声'
                  }
                  title={
                    audioEnabled
                      ? `当前声景：${hud.soundscapeLabel}（随天气与昼夜实时变化）`
                      : '开启随天气与山谷场景实时变化的背景白噪声'
                  }
                  className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    audioEnabled
                      ? 'border-[#38664E] bg-[#365E3B] text-[#FAF8EC]'
                      : subtleBtn
                  }`}
                >
                  {audioEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{audioEnabled ? hud.soundscapeLabel : '白噪声'}</span>
                </button>
              </div>
            </div>

            {/* Subtle hairline divider */}
            <div className={`h-px w-full ${isNight ? 'bg-[#C8DAE6]/12' : 'bg-[#1E2B22]/10'}`} />

            {/* Row 2: Terrain Selector + Wind (Strength & Direction) + Sunlight/Moonlight */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              {/* Terrain + Wind Controls */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  role="group"
                  aria-label="地形场景切换"
                  className={`inline-flex items-center rounded-lg border p-0.5 ${groupShell}`}
                >
                  {TERRAIN_ORDER.map((id) => {
                    const active = terrainPreset === id;
                    const preset = TERRAIN_PRESETS[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onTerrainPresetChange(id)}
                        aria-pressed={active}
                        title={preset.subtitle}
                        className={`inline-flex min-h-[24px] items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                          active
                            ? isNight
                              ? 'bg-[#2B5242] text-[#FAF8EC] shadow-xs'
                              : 'bg-[#365E3B] text-[#FAF8EC] shadow-xs'
                            : isNight
                              ? 'text-[#C6D5DF] hover:text-[#FAF8EC]'
                              : 'text-[#314136] hover:text-[#1A261E]'
                        }`}
                      >
                        {id === 'plains' ? (
                          <Trees className="h-3 w-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <Mountain className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onToggleWorldAreaOpen}
                  aria-expanded={worldAreaOpen}
                  aria-pressed={worldAreaScale > 1.05}
                  aria-label={`设置画面面积，当前${formatWorldAreaLabel(worldAreaScale)}`}
                  title="扩展或设置整个场景画面面积（1× – 4×）"
                  className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    worldAreaOpen || worldAreaScale > 1.05
                      ? isNight
                        ? 'border-[#7EB68E]/45 bg-[#2B5242] text-[#FAF8EC] shadow-xs'
                        : 'border-[#365E3B]/40 bg-[#365E3B] text-[#FAF8EC] shadow-xs'
                      : subtleBtn
                  }`}
                >
                  <Maximize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">画幅 {formatWorldAreaLabel(worldAreaScale)}</span>
                </button>

                <div
                  className={`hidden h-4 w-px sm:block ${isNight ? 'bg-[#C8DAE6]/16' : 'bg-[#1E2B22]/14'}`}
                  aria-hidden="true"
                />

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="valley-wind-slider"
                    className={`text-xs font-medium whitespace-nowrap ${labelMuted}`}
                  >
                    风力
                  </label>
                  <input
                    id="valley-wind-slider"
                    type="range"
                    min={0}
                    max={2.4}
                    step={0.1}
                    value={windStrength}
                    onChange={(e) => onWindStrengthChange(parseFloat(e.target.value))}
                    className="ink-slider w-16 sm:w-20"
                  />
                  <span className={`w-6 text-right text-xs tabular-nums ${valueMuted}`}>
                    {windStrength.toFixed(1)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="valley-wind-direction-slider"
                    className={`text-xs font-medium whitespace-nowrap ${labelMuted}`}
                  >
                    风向
                  </label>
                  <button
                    type="button"
                    onClick={() => onWindDirectionChange((windDirectionDeg + 45) % 360)}
                    aria-label={`切换风向，当前${formatWindDirectionLabel(windDirectionDeg)} ${windDirectionDeg}度`}
                    title="点击旋转 45° 风向"
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                      isNight
                        ? 'border-[#C8DAE6]/22 bg-[#1E2E3F] text-[#B7E1C1] hover:bg-[#273B4F]'
                        : 'border-[#1E2B22]/22 bg-[#F4F3E4] text-[#2F5735] hover:bg-[#E7E9D3]'
                    }`}
                  >
                    <Navigation2
                      className="h-3 w-3 transition-transform duration-150"
                      style={{ transform: `rotate(${windDirectionDeg}deg)` }}
                      aria-hidden="true"
                    />
                  </button>
                  <input
                    id="valley-wind-direction-slider"
                    type="range"
                    min={0}
                    max={355}
                    step={5}
                    value={windDirectionDeg}
                    onChange={(e) => onWindDirectionChange(parseInt(e.target.value, 10))}
                    className="ink-slider w-16 sm:w-20"
                  />
                  <span className={`w-12 text-right text-xs tabular-nums whitespace-nowrap ${valueMuted}`}>
                    {formatWindDirectionLabel(windDirectionDeg)} {windDirectionDeg}°
                  </span>
                </div>

                {weather === 'rain' && (
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="valley-rain-intensity-slider"
                      className={`text-xs font-medium whitespace-nowrap ${labelMuted}`}
                    >
                      雨量
                    </label>
                    <button
                      type="button"
                      onClick={onCycleRainIntensityPreset}
                      aria-label={`切换雨量，当前${formatRainIntensityLabel(rainIntensity)}`}
                      title="点击切换雨量（小雨 / 中雨 / 大雨 / 暴雨）"
                      className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                        isNight
                          ? 'border-[#8FC2DC]/26 bg-[#1C3346] text-[#CFE9F7] hover:bg-[#244058]'
                          : 'border-[#315D63]/24 bg-[#E4F0EE] text-[#22464B] hover:bg-[#D7E7E5]'
                      }`}
                    >
                      <CloudRain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{formatRainIntensityLabel(rainIntensity)}</span>
                    </button>
                    <input
                      id="valley-rain-intensity-slider"
                      aria-label="雨量"
                      type="range"
                      min={PRECIPITATION_INTENSITY_MIN}
                      max={PRECIPITATION_INTENSITY_MAX}
                      step={0.1}
                      value={rainIntensity}
                      onChange={(e) => onRainIntensityChange(parseFloat(e.target.value))}
                      className="ink-slider w-16 sm:w-20"
                    />
                  </div>
                )}

                {weather === 'snow' && (
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="valley-snow-intensity-slider"
                      className={`text-xs font-medium whitespace-nowrap ${labelMuted}`}
                    >
                      雪量
                    </label>
                    <button
                      type="button"
                      onClick={onCycleSnowIntensityPreset}
                      aria-label={`切换雪量，当前${formatSnowIntensityLabel(snowIntensity)}`}
                      title="点击切换雪量（小雪 / 中雪 / 大雪 / 暴雪）"
                      className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                        isNight
                          ? 'border-[#B8D7EE]/26 bg-[#21384D] text-[#E8F3FC] hover:bg-[#2A4660]'
                          : 'border-[#3C5C72]/24 bg-[#EAF1F6] text-[#2A4558] hover:bg-[#DCE8F0]'
                      }`}
                    >
                      <Snowflake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{formatSnowIntensityLabel(snowIntensity)}</span>
                    </button>
                    <input
                      id="valley-snow-intensity-slider"
                      aria-label="雪量"
                      type="range"
                      min={PRECIPITATION_INTENSITY_MIN}
                      max={PRECIPITATION_INTENSITY_MAX}
                      step={0.1}
                      value={snowIntensity}
                      onChange={(e) => onSnowIntensityChange(parseFloat(e.target.value))}
                      className="ink-slider w-16 sm:w-20"
                    />
                  </div>
                )}
              </div>

              <div
                className={`hidden h-4 w-px lg:block ${isNight ? 'bg-[#C8DAE6]/16' : 'bg-[#1E2B22]/14'}`}
                aria-hidden="true"
              />

              {/* Sunlight / Moonlight Angle Controls */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onCycleSunPreset}
                  aria-label={
                    isNight
                      ? `切换月光角度，当前${celestialPhaseLabel} 仰角${sunElevationDeg}度`
                      : `切换阳光时段，当前${celestialPhaseLabel} 仰角${sunElevationDeg}度`
                  }
                  title={isNight ? '点击切换低月 / 西月 / 皓月位置' : '点击切换斜阳 / 午后 / 正午光照'}
                  className={`inline-flex min-h-[26px] items-center gap-1.5 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    isNight
                      ? 'border-[#C8DAE6]/20 bg-[#23364B] text-[#F4EAC4] hover:bg-[#2C445E]'
                      : 'border-[#1E2B22]/20 bg-[#F4F1DA] text-[#3C4A2B] hover:bg-[#EBE6C2]'
                  }`}
                >
                  {isNight ? (
                    <Moon className="h-3.5 w-3.5 text-[#EEDB8B]" aria-hidden="true" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-[#A6782A]" aria-hidden="true" />
                  )}
                  <span>{celestialPhaseLabel}</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="valley-sun-elevation-slider"
                    className={`text-xs font-medium whitespace-nowrap ${labelMuted}`}
                  >
                    仰角
                  </label>
                  <input
                    id="valley-sun-elevation-slider"
                    type="range"
                    min={10}
                    max={82}
                    step={1}
                    value={sunElevationDeg}
                    onChange={(e) => onSunElevationChange(parseInt(e.target.value, 10))}
                    className="ink-slider w-16 sm:w-20"
                  />
                  <span className={`w-7 text-right text-xs tabular-nums whitespace-nowrap ${valueMuted}`}>
                    {sunElevationDeg}°
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="valley-sun-azimuth-slider"
                    className={`text-xs font-medium whitespace-nowrap ${labelMuted}`}
                  >
                    方位
                  </label>
                  <input
                    id="valley-sun-azimuth-slider"
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={sunAzimuthDeg}
                    onChange={(e) => onSunAzimuthChange(parseInt(e.target.value, 10))}
                    className="ink-slider w-16 sm:w-20"
                  />
                  <span className={`w-8 text-right text-xs tabular-nums whitespace-nowrap ${valueMuted}`}>
                    {sunAzimuthDeg}°
                  </span>
                </div>

                {isNight && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onCycleMoonPhasePreset}
                      aria-label={`切换月相，当前${lunarAppearance.phaseLabel}`}
                      title="点击切换月相预设（蛾眉月 / 上弦月 / 盈凸月 / 满月 / 下弦月 / 残月 / 新月）"
                      className="inline-flex min-h-[26px] items-center gap-1.5 rounded-lg border border-[#C8DAE6]/20 bg-[#23364B] px-2 py-0.5 text-xs font-medium text-[#F4EAC4] transition-colors hover:bg-[#2C445E] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940]"
                    >
                      <LunarPhaseIcon phase={lunarAppearance.phase} />
                      <span>{lunarAppearance.phaseLabel}</span>
                    </button>
                    <input
                      id="valley-moon-phase-slider"
                      aria-label="月相"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(lunarAppearance.phase * 100)}
                      onChange={(e) => onMoonPhaseChange(parseInt(e.target.value, 10) / 100)}
                      className="ink-slider w-16 sm:w-20"
                    />
                  </div>
                )}
              </div>

              {/* Ambient white-noise volume slider (shown when soundscape is active) + quiet prop readout */}
              <div className="flex items-center gap-2.5">
                {audioEnabled && (
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="valley-audio-volume-slider"
                      className={`text-xs font-medium whitespace-nowrap ${labelMuted}`}
                    >
                      音量
                    </label>
                    <input
                      id="valley-audio-volume-slider"
                      aria-label="背景白噪声音量"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={audioVolume}
                      onChange={(e) => onAudioVolumeChange(parseFloat(e.target.value))}
                      className="ink-slider w-14 sm:w-16"
                    />
                    <span className={`w-7 text-right text-xs tabular-nums whitespace-nowrap ${valueMuted}`}>
                      {Math.round(audioVolume * 100)}%
                    </span>
                  </div>
                )}
                <span className={`hidden text-xs tabular-nums xl:inline whitespace-nowrap ${valueMuted}`}>
                  落叶 {hud.propCount}
                </span>
              </div>
            </div>

            {/* Subtle hairline divider */}
            <div className={`h-px w-full ${isNight ? 'bg-[#C8DAE6]/12' : 'bg-[#1E2B22]/10'}`} />

            {/* Row 3: Continuous Multi-Year Ecological Time Dimension */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              {/* Play / Pause & Speed Controls */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleTimePlay}
                  aria-label={isTimePlaying ? '暂停岁月流转' : '开始岁月流转'}
                  aria-pressed={isTimePlaying}
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                    isTimePlaying
                      ? isNight
                        ? 'border-[#7EB68E]/40 bg-[#2B5242] text-[#F2F6E4] hover:bg-[#356350]'
                        : 'border-[#365E3B]/35 bg-[#365E3B] text-[#FAF8EC] hover:bg-[#2C4E31]'
                      : subtleBtn
                  }`}
                >
                  {isTimePlaying ? (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onCycleTimeSpeed}
                  aria-label={`切换时间流速，当前${formatSpeedLabel(timeSpeed)}`}
                  title="切换时间流速（徐行 / 流转 / 纪年）"
                  className={`inline-flex min-h-[26px] items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#3D6940] ${subtleBtn}`}
                >
                  <FastForward className="h-3 w-3" aria-hidden="true" />
                  <span>{formatSpeedLabel(timeSpeed)}</span>
                </button>
              </div>

              {/* Live Solar Term & Year Readout */}
              <div
                className={`inline-flex min-w-[116px] items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums whitespace-nowrap ${groupShell}`}
              >
                <span className={isNight ? 'text-[#EEDB8B]' : 'text-[#2D5533]'}>
                  第 {worldDate.year} 年
                </span>
                <span className={valueMuted}>·</span>
                <span>{worldDate.solarTerm}</span>
                <span className={`text-[11px] ${valueMuted}`}>({worldDate.month}月)</span>
              </div>

              {/* Continuous 12-Year Timeline Scrubber */}
              <div className="flex min-w-[180px] flex-1 items-center gap-2">
                <label htmlFor="valley-timeline-slider" className="sr-only">
                  生态时间轴
                </label>
                <input
                  id="valley-timeline-slider"
                  aria-label="生态时间轴"
                  type="range"
                  min={0}
                  max={MAX_TIMELINE_DAYS}
                  step={1}
                  value={Math.round(hud.worldDay)}
                  onChange={(e) => onWorldDayChange(parseInt(e.target.value, 10))}
                  className="ink-slider w-full"
                />
              </div>

              {/* Quiet Ecological Lifecycle Readout */}
              <span className={`text-xs tabular-nums whitespace-nowrap ${valueMuted}`}>
                林木 {hud.livingTreeCount} · 新苗 {hud.saplingCount} · 枯木 {hud.deadSnagCount}
              </span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
