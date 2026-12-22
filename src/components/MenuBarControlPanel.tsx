import { useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CloudSun,
  Compass,
  Copy,
  Eye,
  FolderOpen,
  LayoutGrid,
  Leaf,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Moon,
  Mountain,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Sun,
  Terminal,
  Trees,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  DESKTOP_SETTINGS_LIMITS,
  formatSyncTimestamp,
  type DesktopEnvSyncStatus,
  type DesktopSettingsPayload,
  type DesktopViewportSlicePayload,
} from '../desktop/macosBridge';
import {
  DESKTOP_SIMULATION_PRESETS,
  type DesktopSimulationPresetId,
} from '../scene/desktopAvoidanceLogic';
import {
  STANDARD_DESKLIVE_ENV_KEYS,
  formatShellEnvExports,
  type ForestEnvironmentConfig,
} from '../scene/realEnvLogic';
import { TERRAIN_PRESETS, type TerrainPresetId } from '../scene/terrainMath';
import {
  POWER_PROFILE_PRESETS,
  WORLD_AREA_PRESETS,
  formatWorldAreaLabel,
} from '../scene/worldScaleLogic';
import {
  QUICK_CITY_PRESETS,
  searchRealCities,
  type GeoLocationChoice,
} from '../services/localEnvironmentService';
import {
  TOP_DOWN_PITCH_DEFAULT,
  TOP_DOWN_YAW_DEFAULT,
  TOP_DOWN_ZOOM_DEFAULT,
  VIEWPOINT_OFFSET_MIN,
  VIEWPOINT_OFFSET_MAX,
  VIEWPOINT_PRESETS,
} from '../scene/physicsLogic';

export interface MenuBarControlPanelProps {
  /** 'menubar' fills the native macOS NSPopover; 'browser' renders inside a floating preview card. */
  variant: 'menubar' | 'browser';
  isMacOSHost: boolean;
  isNight: boolean;
  settings: DesktopSettingsPayload;
  onUpdateSettings: (patch: Partial<DesktopSettingsPayload>) => void;
  realEnvLoading: boolean;
  realEnvError: string | null;
  realEnvConfig: ForestEnvironmentConfig | null;
  activeEnvVars: Record<string, string>;
  envSyncStatus: DesktopEnvSyncStatus | null;
  onRefreshLocation: () => void;
  onSelectLocation: (loc: GeoLocationChoice) => void;
  onResetAutoLocation: () => void;
  onUpdateEnvSync: (opts: { writeEnvFiles?: boolean; syncLaunchctl?: boolean }) => void;
  onOpenPermissionSettings: (kind: 'accessibility' | 'location') => void;
  onOpenEnvFolder: () => void;
  onQuitApp: () => void;
  obstacleCount: number;
  avoidedTreeCount: number;
  hasAccessibilityPermission: boolean;
  /** Number of connected displays sharing the unified ecosystem. */
  screenCount?: number;
  /** Multi-display viewport layout for visualizing parallel viewpoint positions. */
  viewportSlice?: DesktopViewportSlicePayload | null;
  /** Browser-only desktop icon simulation preset. */
  simPreset?: DesktopSimulationPresetId;
  onSimPresetChange?: (preset: DesktopSimulationPresetId) => void;
  /** Browser-only close/collapse preview panel callback. */
  onClosePreview?: () => void;
}

const SOURCE_LABELS: Record<'gps' | 'ip' | 'manual', string> = {
  gps: '精确定位',
  ip: '网络定位',
  manual: '手动城市',
};

const TERRAIN_LIST: ReadonlyArray<TerrainPresetId> = ['valley', 'highland', 'plains'];

function formatYawCompass(yawDeg: number): string {
  const norm = ((Math.round(yawDeg) % 360) + 360) % 360;
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return dirs[Math.round(norm / 45) % 8];
}

export function MenuBarControlPanel({
  variant,
  isMacOSHost,
  isNight,
  settings,
  onUpdateSettings,
  realEnvLoading,
  realEnvError,
  realEnvConfig,
  activeEnvVars,
  envSyncStatus,
  onRefreshLocation,
  onSelectLocation,
  onResetAutoLocation,
  onUpdateEnvSync,
  onOpenPermissionSettings,
  onOpenEnvFolder,
  onQuitApp,
  obstacleCount,
  avoidedTreeCount,
  hasAccessibilityPermission,
  screenCount,
  viewportSlice,
  simPreset = 'none',
  onSimPresetChange,
  onClosePreview,
}: MenuBarControlPanelProps) {
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeoLocationChoice[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [envExpanded, setEnvExpanded] = useState(false);
  const [iconLoadFailed, setIconLoadFailed] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);

  const envEntries = STANDARD_DESKLIVE_ENV_KEYS.filter((key) =>
    Object.prototype.hasOwnProperty.call(activeEnvVars, key),
  ).map((key) => [key, activeEnvVars[key]] as const);

  const formattedLastSyncedAt = formatSyncTimestamp(envSyncStatus?.lastSyncedAt);

  const isTopDownModified =
    Math.abs(settings.cameraPitchDeg - TOP_DOWN_PITCH_DEFAULT) > 0.5 ||
    Math.abs(settings.cameraYawDeg - TOP_DOWN_YAW_DEFAULT) > 0.5 ||
    Math.abs(settings.cameraZoom - TOP_DOWN_ZOOM_DEFAULT) > 0.02 ||
    settings.cameraViewMode !== 'parallel' ||
    Math.abs(settings.viewpointX) > 0.5 ||
    Math.abs(settings.viewpointZ) > 0.5;

  const handleCopyExports = async () => {
    const script = formatShellEnvExports(activeEnvVars);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(script);
      } else {
        const ta = document.createElement('textarea');
        ta.value = script;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedEnv(true);
      window.setTimeout(() => setCopiedEnv(false), 1800);
    } catch {
      setCopiedEnv(false);
    }
  };

  const handleCitySearch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchRealCities(trimmed);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError('未找到匹配城市，可尝试中文或英文城市名');
      }
    } catch {
      setSearchError('城市搜索暂不可用，请稍后重试或点选快捷城市');
    } finally {
      setSearching(false);
    }
  };

  const handleResetTopDown = () => {
    onUpdateSettings({
      cameraPitchDeg: TOP_DOWN_PITCH_DEFAULT,
      cameraYawDeg: TOP_DOWN_YAW_DEFAULT,
      cameraZoom: TOP_DOWN_ZOOM_DEFAULT,
      cameraViewMode: 'parallel',
      viewpointX: 0,
      viewpointZ: 0,
    });
  };

  const updateViewpointFromPad = (clientX: number, clientY: number, el: HTMLDivElement) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const nz = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const span = VIEWPOINT_OFFSET_MAX - VIEWPOINT_OFFSET_MIN;
    const vx = Math.round(VIEWPOINT_OFFSET_MIN + nx * span);
    const vz = Math.round(VIEWPOINT_OFFSET_MIN + nz * span);
    onUpdateSettings({ viewpointX: vx, viewpointZ: vz });
  };

  // Storybook watercolor cream-paper (day) & midnight-ink (night) palette
  const shellClass = isNight
    ? 'bg-[#13202E] text-[#F1EFE1] border-[#C8DAE6]/20'
    : 'bg-[#FAF8EC] text-[#1E2B22] border-[#1E2B22]/18';
  const cardClass = isNight
    ? 'bg-[#19293A]/92 border-[#C8DAE6]/14'
    : 'bg-[#F3F1E2]/92 border-[#1E2B22]/12';
  const mutedClass = isNight ? 'text-[#9CB3C4]' : 'text-[#4C6050]';
  const accentTextClass = isNight ? 'text-[#8BC69D]' : 'text-[#2E5B35]';
  const subtleBtnClass = isNight
    ? 'border-[#C8DAE6]/18 bg-[#203347] text-[#DCE9F1] hover:bg-[#294058]'
    : 'border-[#1E2B22]/16 bg-[#FAF8EC] text-[#223428] hover:bg-[#ECEAD7]';
  const activeChipClass = isNight
    ? 'border-[#8BC69D]/55 bg-[#2B5842] text-[#FAF8EC]'
    : 'border-[#365E3B]/50 bg-[#365E3B] text-[#FAF8EC]';
  const inputClass = isNight
    ? 'border-[#C8DAE6]/22 bg-[#0F1B27] text-[#F1EFE1] placeholder:text-[#7A92A4] focus:border-[#8BC69D]'
    : 'border-[#1E2B22]/20 bg-[#FFFEF8] text-[#1E2B22] placeholder:text-[#788A7C] focus:border-[#365E3B]';

  const containerSizeClass =
    variant === 'menubar'
      ? 'h-screen w-full overflow-y-auto no-scrollbar px-3.5 py-3'
      : 'max-h-[calc(100vh-5rem)] w-[356px] max-w-[calc(100vw-1.5rem)] overflow-y-auto no-scrollbar rounded-2xl border p-3.5 shadow-[0_18px_42px_rgba(18,30,22,0.22)] backdrop-blur-md';

  return (
    <section
      aria-label="DeskLive 菜单栏控制面板"
      data-testid="menubar-control-panel"
      data-surface={variant}
      data-time-of-day={isNight ? 'night' : 'day'}
      className={`${shellClass} ${containerSizeClass} select-none transition-colors`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {!iconLoadFailed ? (
            <img
              src="./app-icon-64.png"
              alt=""
              onError={() => setIconLoadFailed(true)}
              className={`h-7 w-7 shrink-0 rounded-lg object-cover shadow-xs ring-1 ${
                isNight ? 'ring-[#C8DAE6]/25' : 'ring-[#1E2B22]/18'
              }`}
            />
          ) : (
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                isNight
                  ? 'border-[#8BC69D]/30 bg-[#1F3A32] text-[#9ED6AF]'
                  : 'border-[#365E3B]/25 bg-[#E5F0E2] text-[#2F5B35]'
              }`}
            >
              <Trees className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-storybook truncate text-[15px] font-semibold tracking-wide">
                绿野绘卷
              </h1>
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                  isNight
                    ? 'bg-[#21364A] text-[#C8DFEE]'
                    : 'bg-[#E9EEDB] text-[#355439]'
                }`}
              >
                {isNight ? (
                  <Moon className="h-2.5 w-2.5" aria-hidden="true" />
                ) : (
                  <Sun className="h-2.5 w-2.5" aria-hidden="true" />
                )}
                {isNight ? '静夜' : '白昼'}
              </span>
              {typeof screenCount === 'number' && screenCount > 1 && (
                <span
                  className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                    isNight
                      ? 'bg-[#1D3E36] text-[#9ED6AF]'
                      : 'bg-[#DFEFE0] text-[#285330]'
                  }`}
                >
                  {screenCount} 屏共享生态
                </span>
              )}
            </div>
            <p className={`truncate text-[10px] ${mutedClass}`}>
              俯视实境森林 · 自动避让桌面图标
            </p>
          </div>
        </div>

        {variant === 'browser' && onClosePreview && (
          <button
            type="button"
            onClick={onClosePreview}
            aria-label="收起菜单栏小控件预览"
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${subtleBtnClass}`}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {/* Section A: Live Geolocation & Environment Card */}
        <div className={`rounded-xl border p-3 ${cardClass}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <MapPin className={`h-3.5 w-3.5 shrink-0 ${accentTextClass}`} aria-hidden="true" />
                <span className="truncate text-[13px] font-semibold">
                  {realEnvConfig ? realEnvConfig.locationName : realEnvLoading ? '正在定位…' : '等待实境定位'}
                </span>
                {realEnvConfig?.regionLabel && (
                  <span className={`truncate text-[11px] ${mutedClass}`}>
                    {realEnvConfig.regionLabel}
                  </span>
                )}
              </div>
              <p className={`mt-0.5 text-[10px] ${mutedClass}`}>
                {realEnvConfig
                  ? `${SOURCE_LABELS[realEnvConfig.source]} · ${realEnvConfig.localDateLabel} ${realEnvConfig.localTimeLabel}`
                  : '天气、季节与昼夜将自动基于当前定位同步'}
              </p>
            </div>

            <button
              type="button"
              onClick={onRefreshLocation}
              disabled={realEnvLoading}
              aria-label="刷新定位与实时天气"
              title="刷新定位"
              className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors disabled:opacity-50 ${subtleBtnClass}`}
            >
              <RefreshCw
                className={`h-3 w-3 ${realEnvLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>刷新</span>
            </button>
          </div>

          {realEnvConfig && (
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                <CloudSun className={`h-3.5 w-3.5 shrink-0 ${mutedClass}`} aria-hidden="true" />
                <span className="tabular-nums truncate">
                  {realEnvConfig.temperatureC}°C · {realEnvConfig.weatherLabel}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Wind className={`h-3.5 w-3.5 shrink-0 ${mutedClass}`} aria-hidden="true" />
                <span className="tabular-nums truncate">
                  {realEnvConfig.windSpeedKmh} km/h {realEnvConfig.windDirectionLabel}风
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Sun className={`h-3.5 w-3.5 shrink-0 ${mutedClass}`} aria-hidden="true" />
                <span className="truncate">
                  {realEnvConfig.seasonLabel} · {realEnvConfig.solarTerm}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Moon className={`h-3.5 w-3.5 shrink-0 ${mutedClass}`} aria-hidden="true" />
                <span className="truncate">
                  {realEnvConfig.timeOfDay === 'night'
                    ? `夜色 · ${realEnvConfig.moonPhaseLabel}`
                    : '自然日照跟随'}
                </span>
              </div>
            </div>
          )}

          {realEnvError && (
            <p
              role="alert"
              className={`mt-2 rounded-lg border px-2 py-1 text-[11px] ${
                isNight
                  ? 'border-[#D99A6C]/35 bg-[#38251C] text-[#F5D3B8]'
                  : 'border-[#B8683C]/30 bg-[#FBF0E6] text-[#83421E]'
              }`}
            >
              {realEnvError}
            </p>
          )}

          {/* Compact Location Actions */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCityPickerOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${subtleBtnClass}`}
            >
              <Search className="h-3 w-3" aria-hidden="true" />
              <span>{cityPickerOpen ? '收起城市' : '切换城市'}</span>
            </button>

            {realEnvConfig?.source === 'manual' && (
              <button
                type="button"
                onClick={onResetAutoLocation}
                disabled={realEnvLoading}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${subtleBtnClass}`}
              >
                <LocateFixed className="h-3 w-3" aria-hidden="true" />
                <span>恢复自动定位</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setEnvExpanded((v) => !v)}
              aria-expanded={envExpanded}
              className={`ml-auto inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${subtleBtnClass}`}
            >
              <Terminal className="h-3 w-3" aria-hidden="true" />
              <span>环境变量 ({envEntries.length})</span>
              {envExpanded ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Expandable Minimal City Switcher */}
          {cityPickerOpen && (
            <div
              className={`mt-2 space-y-2 border-t pt-2 ${
                isNight ? 'border-[#C8DAE6]/12' : 'border-[#1E2B22]/10'
              }`}
            >
              <form onSubmit={handleCitySearch} className="flex items-center gap-1.5">
                <label htmlFor="menubar-city-search" className="sr-only">
                  搜索城市
                </label>
                <input
                  id="menubar-city-search"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索城市（如：杭州、京都、伦敦）"
                  className={`min-h-[28px] flex-1 rounded-lg border px-2 py-1 text-[11px] outline-none ${inputClass}`}
                />
                <button
                  type="submit"
                  disabled={searching || !query.trim()}
                  aria-label="搜索城市"
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${subtleBtnClass}`}
                >
                  {searching ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </form>

              {searchError && <p className={`text-[10px] ${mutedClass}`}>{searchError}</p>}

              {searchResults.length > 0 && (
                <ul className="space-y-1">
                  {searchResults.map((city, idx) => (
                    <li key={`${city.name}-${city.latitude}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchResults([]);
                          setQuery('');
                          setCityPickerOpen(false);
                          onSelectLocation(city);
                        }}
                        className={`flex w-full items-center justify-between rounded-md border px-2 py-1 text-left text-[11px] transition-colors ${subtleBtnClass}`}
                      >
                        <span className="font-medium">{city.name}</span>
                        {city.regionLabel && (
                          <span className={`text-[10px] ${mutedClass}`}>{city.regionLabel}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-1">
                {QUICK_CITY_PRESETS.map((city) => {
                  const active = realEnvConfig?.locationName === city.name;
                  return (
                    <button
                      key={city.name}
                      type="button"
                      disabled={realEnvLoading}
                      onClick={() => {
                        setCityPickerOpen(false);
                        onSelectLocation(city);
                      }}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                        active ? activeChipClass : subtleBtnClass
                      }`}
                    >
                      {city.name}
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={realEnvLoading}
                  onClick={() => {
                    setCityPickerOpen(false);
                    onResetAutoLocation();
                  }}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${subtleBtnClass}`}
                >
                  自动定位
                </button>
              </div>
            </div>
          )}

          {/* Expandable 17 DESKLIVE_* Env Variables + macOS Env Sync */}
          {envExpanded && (
            <div
              className={`mt-2 space-y-2 border-t pt-2 ${
                isNight ? 'border-[#C8DAE6]/12' : 'border-[#1E2B22]/10'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`text-[10px] font-medium ${mutedClass}`}>
                  DESKLIVE_* 实境环境变量（{envEntries.length}/17）
                </span>
                <div className="flex items-center gap-1">
                  {envEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleCopyExports()}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${subtleBtnClass}`}
                    >
                      {copiedEnv ? (
                        <>
                          <Check className="h-2.5 w-2.5 text-emerald-500" aria-hidden="true" />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>复制 export</span>
                        </>
                      )}
                    </button>
                  )}
                  {isMacOSHost && (
                    <button
                      type="button"
                      onClick={onOpenEnvFolder}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${subtleBtnClass}`}
                    >
                      <FolderOpen className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>打开目录</span>
                    </button>
                  )}
                </div>
              </div>

              {isMacOSHost && (
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={envSyncStatus?.writeEnvFiles ?? true}
                        onChange={(e) => onUpdateEnvSync({ writeEnvFiles: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#365E3B]"
                      />
                      <span>写入 env.sh / env.json</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={envSyncStatus?.syncLaunchctl ?? false}
                        onChange={(e) => onUpdateEnvSync({ syncLaunchctl: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#365E3B]"
                      />
                      <span>同步 launchctl</span>
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span
                      className={`truncate font-mono ${mutedClass}`}
                      title={envSyncStatus?.envFilePath}
                    >
                      {envSyncStatus?.envFilePath || '~/.config/desklive/env.sh'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenPermissionSettings('location')}
                      className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${subtleBtnClass}`}
                    >
                      <Settings2 className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>定位权限</span>
                    </button>
                  </div>
                  {formattedLastSyncedAt && (
                    <p className={`text-[10px] tabular-nums ${mutedClass}`}>
                      上次同步：{formattedLastSyncedAt}
                    </p>
                  )}
                  {envSyncStatus?.error && (
                    <p className="text-[10px] text-amber-500">{envSyncStatus.error}</p>
                  )}
                </div>
              )}

              <div
                className={`max-h-36 overflow-y-auto no-scrollbar rounded-lg border p-2 font-mono text-[10px] leading-relaxed ${
                  isNight
                    ? 'border-[#C8DAE6]/14 bg-[#0C1621] text-[#C8DFEC]'
                    : 'border-[#1E2B22]/12 bg-[#FFFEF8] text-[#223428]'
                }`}
              >
                {envEntries.length > 0 ? (
                  <div className="space-y-0.5">
                    {envEntries.map(([key, value]) => (
                      <div key={key} className="flex items-baseline justify-between gap-2">
                        <span className={accentTextClass}>{key}</span>
                        <span className="truncate text-right opacity-90">{value || '""'}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={mutedClass}>尚未同步定位，刷新定位后即生成全部 17 个环境变量。</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Section B: Parallel Multi-Viewpoint & Controllable Top-Down Camera */}
        <div className={`rounded-xl border p-3 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Compass className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
              <h2 className="text-xs font-semibold tracking-wide">俯视视角与视点</h2>
            </div>
            <button
              type="button"
              onClick={handleResetTopDown}
              disabled={!isTopDownModified}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-45 ${subtleBtnClass}`}
            >
              <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
              <span>重置</span>
            </button>
          </div>

          {/* Viewpoint Mode Toggle: Parallel Multi-Viewpoint vs Single Panoramic Frustum */}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
            <button
              type="button"
              aria-pressed={settings.cameraViewMode === 'parallel'}
              onClick={() => onUpdateSettings({ cameraViewMode: 'parallel' })}
              className={`rounded-lg border px-2 py-1 font-medium transition-colors ${
                settings.cameraViewMode === 'parallel' ? activeChipClass : subtleBtnClass
              }`}
            >
              平行多视点
            </button>
            <button
              type="button"
              aria-pressed={settings.cameraViewMode === 'single'}
              onClick={() => onUpdateSettings({ cameraViewMode: 'single' })}
              className={`rounded-lg border px-2 py-1 font-medium transition-colors ${
                settings.cameraViewMode === 'single' ? activeChipClass : subtleBtnClass
              }`}
            >
              单一全景视点
            </button>
          </div>
          <p className={`mt-1 text-[10px] leading-snug ${mutedClass}`}>
            {settings.cameraViewMode === 'parallel'
              ? '每块屏幕拥有平行视线与独立机位，消除多屏边缘拉伸。'
              : '所有屏幕共享同一透视中心，拼接为单一超宽画幅。'}
          </p>

          {/* Interactive 2D Viewpoint Position Pad */}
          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className={mutedClass}>视点位置（点击或拖动定位）</span>
              <span className="font-medium tabular-nums">
                X {settings.viewpointX >= 0 ? '+' : ''}
                {Math.round(settings.viewpointX)}m · Z {settings.viewpointZ >= 0 ? '+' : ''}
                {Math.round(settings.viewpointZ)}m
              </span>
            </div>
            <div
              role="application"
              aria-label="视点位置定位板"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateViewpointFromPad(e.clientX, e.clientY, e.currentTarget);
              }}
              onPointerMove={(e) => {
                if ((e.buttons & 1) === 0) return;
                updateViewpointFromPad(e.clientX, e.clientY, e.currentTarget);
              }}
              className={`relative h-24 w-full cursor-crosshair overflow-hidden rounded-lg border ${
                isNight
                  ? 'border-[#C8DAE6]/20 bg-[#10202F]'
                  : 'border-[#1E2B22]/18 bg-[#E9F1E2]'
              }`}
              style={{
                backgroundImage: isNight
                  ? 'linear-gradient(to right, rgba(200,218,230,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(200,218,230,0.08) 1px, transparent 1px)'
                  : 'linear-gradient(to right, rgba(30,43,34,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(30,43,34,0.08) 1px, transparent 1px)',
                backgroundSize: '20% 25%',
              }}
            >
              {/* Pond reference indicator */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute h-3.5 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
                  isNight
                    ? 'border-[#7AC4D6]/40 bg-[#2E6B7E]/45'
                    : 'border-[#3E8599]/40 bg-[#7AC4D6]/50'
                }`}
                style={{ left: '53%', top: '61%' }}
              />

              {/* Multi-screen parallel viewpoint markers */}
              {settings.cameraViewMode === 'parallel' &&
                viewportSlice &&
                viewportSlice.screenCount > 1 &&
                viewportSlice.allScreens &&
                viewportSlice.allScreens.map((s) => {
                  const dxNorm =
                    ((s.offsetX + s.width * 0.5) / Math.max(1, viewportSlice.fullWidth) - 0.5) * 28;
                  const dyNorm =
                    ((s.offsetY + s.height * 0.5) / Math.max(1, viewportSlice.fullHeight) - 0.5) * 18;
                  const centerU =
                    ((settings.viewpointX - VIEWPOINT_OFFSET_MIN) /
                      (VIEWPOINT_OFFSET_MAX - VIEWPOINT_OFFSET_MIN)) *
                    100;
                  const centerV =
                    ((settings.viewpointZ - VIEWPOINT_OFFSET_MIN) /
                      (VIEWPOINT_OFFSET_MAX - VIEWPOINT_OFFSET_MIN)) *
                    100;
                  const leftPct = Math.max(6, Math.min(94, centerU + dxNorm));
                  const topPct = Math.max(8, Math.min(92, centerV + dyNorm));
                  return (
                    <span
                      key={s.screenKey}
                      aria-hidden="true"
                      className={`pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
                        s.isPrimary
                          ? 'border-[#FAF8EC] bg-[#365E3B] shadow-sm'
                          : 'border-[#FAF8EC]/90 bg-[#E08A43]/90 shadow-sm'
                      }`}
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    />
                  );
                })}

              {/* Primary anchor dot */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#FAF8EC] bg-[#365E3B] shadow"
                style={{
                  left: `${
                    ((settings.viewpointX - VIEWPOINT_OFFSET_MIN) /
                      (VIEWPOINT_OFFSET_MAX - VIEWPOINT_OFFSET_MIN)) *
                    100
                  }%`,
                  top: `${
                    ((settings.viewpointZ - VIEWPOINT_OFFSET_MIN) /
                      (VIEWPOINT_OFFSET_MAX - VIEWPOINT_OFFSET_MIN)) *
                    100
                  }%`,
                }}
              />
              <span className={`pointer-events-none absolute bottom-1 left-1.5 text-[9px] ${mutedClass}`}>
                西(-X)
              </span>
              <span className={`pointer-events-none absolute right-1.5 bottom-1 text-[9px] ${mutedClass}`}>
                东(+X)
              </span>
              <span className={`pointer-events-none absolute top-1 left-1.5 text-[9px] ${mutedClass}`}>
                北(-Z)
              </span>
            </div>

            {/* Quick landmark viewpoint presets */}
            <div className="mt-1.5 grid grid-cols-4 gap-1 text-[10px]">
              {VIEWPOINT_PRESETS.map((vp) => {
                const active =
                  Math.abs(settings.viewpointX - vp.x) <= 1 &&
                  Math.abs(settings.viewpointZ - vp.z) <= 1;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => onUpdateSettings({ viewpointX: vp.x, viewpointZ: vp.z })}
                    className={`rounded-md border px-1 py-1 font-medium transition-colors ${
                      active ? activeChipClass : subtleBtnClass
                    }`}
                  >
                    {vp.label}
                  </button>
                );
              })}
            </div>

            {/* Fine X / Z sliders */}
            <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]">
              <div>
                <div className="mb-0.5 flex justify-between">
                  <label htmlFor="viewpoint-x-slider" className={mutedClass}>
                    东西 (X)
                  </label>
                  <span className="tabular-nums">{Math.round(settings.viewpointX)}m</span>
                </div>
                <input
                  id="viewpoint-x-slider"
                  type="range"
                  min={DESKTOP_SETTINGS_LIMITS.viewpointMin}
                  max={DESKTOP_SETTINGS_LIMITS.viewpointMax}
                  step={1}
                  value={settings.viewpointX}
                  onChange={(e) => onUpdateSettings({ viewpointX: Number(e.target.value) })}
                  className="ink-slider w-full"
                />
              </div>
              <div>
                <div className="mb-0.5 flex justify-between">
                  <label htmlFor="viewpoint-z-slider" className={mutedClass}>
                    南北 (Z)
                  </label>
                  <span className="tabular-nums">{Math.round(settings.viewpointZ)}m</span>
                </div>
                <input
                  id="viewpoint-z-slider"
                  type="range"
                  min={DESKTOP_SETTINGS_LIMITS.viewpointMin}
                  max={DESKTOP_SETTINGS_LIMITS.viewpointMax}
                  step={1}
                  value={settings.viewpointZ}
                  onChange={(e) => onUpdateSettings({ viewpointZ: Number(e.target.value) })}
                  className="ink-slider w-full"
                />
              </div>
            </div>
          </div>

          <div className="mt-2.5 space-y-2.5 text-[11px]">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="topdown-pitch-slider" className={mutedClass}>
                  俯视倾角
                </label>
                <span className="font-medium tabular-nums">
                  {Math.round(settings.cameraPitchDeg)}°
                </span>
              </div>
              <input
                id="topdown-pitch-slider"
                type="range"
                min={DESKTOP_SETTINGS_LIMITS.cameraPitchMin}
                max={DESKTOP_SETTINGS_LIMITS.cameraPitchMax}
                step={1}
                value={settings.cameraPitchDeg}
                onChange={(e) =>
                  onUpdateSettings({ cameraPitchDeg: Number(e.target.value) })
                }
                className="ink-slider w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="topdown-yaw-slider" className={mutedClass}>
                  水平旋转角
                </label>
                <span className="font-medium tabular-nums">
                  {Math.round(settings.cameraYawDeg)}° · {formatYawCompass(settings.cameraYawDeg)}
                </span>
              </div>
              <input
                id="topdown-yaw-slider"
                type="range"
                min={DESKTOP_SETTINGS_LIMITS.cameraYawMin}
                max={DESKTOP_SETTINGS_LIMITS.cameraYawMax}
                step={1}
                value={settings.cameraYawDeg}
                onChange={(e) =>
                  onUpdateSettings({ cameraYawDeg: Number(e.target.value) })
                }
                className="ink-slider w-full"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="topdown-zoom-slider" className={mutedClass}>
                  视距缩放
                </label>
                <span className="font-medium tabular-nums">
                  {settings.cameraZoom.toFixed(2)}×
                </span>
              </div>
              <input
                id="topdown-zoom-slider"
                type="range"
                min={DESKTOP_SETTINGS_LIMITS.cameraZoomMin}
                max={DESKTOP_SETTINGS_LIMITS.cameraZoomMax}
                step={0.05}
                value={settings.cameraZoom}
                onChange={(e) =>
                  onUpdateSettings({ cameraZoom: Number(e.target.value) })
                }
                className="ink-slider w-full"
              />
            </div>
          </div>
        </div>

        {/* Section C: Terrain, World Area & Desktop Icon Avoidance */}
        <div className={`rounded-xl border p-3 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Mountain className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
              <h2 className="text-xs font-semibold tracking-wide">林谷与避让</h2>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
              <input
                type="checkbox"
                checked={settings.autoTerrainPreset}
                onChange={(e) =>
                  onUpdateSettings({ autoTerrainPreset: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#365E3B]"
              />
              <span className={mutedClass}>跟随地理</span>
            </label>
          </div>

          {/* Terrain Preset Buttons */}
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {TERRAIN_LIST.map((presetId) => {
              const preset = TERRAIN_PRESETS[presetId];
              const active = settings.terrainPreset === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      terrainPreset: presetId,
                      autoTerrainPreset: false,
                    })
                  }
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    active ? activeChipClass : subtleBtnClass
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* World Area Multiplier */}
          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className={`inline-flex items-center gap-1 ${mutedClass}`}>
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
                世界面积倍率
              </span>
              <span className="font-medium tabular-nums">
                {formatWorldAreaLabel(settings.worldAreaScale)}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {WORLD_AREA_PRESETS.map((preset) => {
                const active = Math.abs(settings.worldAreaScale - preset.areaMultiplier) < 0.08;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ worldAreaScale: preset.areaMultiplier })
                    }
                    className={`rounded-md border py-1 text-[11px] font-medium tabular-nums transition-colors ${
                      active ? activeChipClass : subtleBtnClass
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Power / Eco Performance Profile */}
          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className={`inline-flex items-center gap-1 ${mutedClass}`}>
                <Leaf className="h-3 w-3" aria-hidden="true" />
                能耗与省电档位
              </span>
              <span className="font-medium">
                {POWER_PROFILE_PRESETS.find((p) => p.id === settings.powerProfile)?.label ?? '均衡'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {POWER_PROFILE_PRESETS.map((preset) => {
                const active = settings.powerProfile === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ powerProfile: preset.id })}
                    className={`rounded-md border py-1 text-[11px] font-medium transition-colors ${
                      active ? activeChipClass : subtleBtnClass
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className={`mt-1 text-[10px] leading-relaxed ${mutedClass}`}>
              {POWER_PROFILE_PRESETS.find((p) => p.id === settings.powerProfile)?.description}
            </p>
          </div>

          {/* Desktop Icon Avoidance Toggles */}
          <div
            className={`mt-2.5 space-y-2 border-t pt-2.5 text-[11px] ${
              isNight ? 'border-[#C8DAE6]/12' : 'border-[#1E2B22]/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={settings.avoidanceEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ avoidanceEnabled: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-[#365E3B]"
                />
                <LayoutGrid className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
                <span>桌面图标避让（树木与动物）</span>
              </label>
            </div>

            <div className={`flex items-center justify-between text-[10px] ${mutedClass}`}>
              <span>
                {settings.avoidanceEnabled
                  ? obstacleCount > 0
                    ? avoidedTreeCount > 0
                      ? `已检测 ${obstacleCount} 个区域 · 已避让 ${avoidedTreeCount} 棵树木`
                      : `已检测 ${obstacleCount} 个区域 · 树木与动物绕行生效`
                    : '当前桌面清爽，无图标遮挡'
                  : '已暂停图标避让'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={settings.debugOverlay}
                  onChange={(e) =>
                    onUpdateSettings({ debugOverlay: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-[#365E3B]"
                />
                <Eye className={`h-3.5 w-3.5 ${mutedClass}`} aria-hidden="true" />
                <span>显示避让区域调试框</span>
              </label>

              {isMacOSHost && (
                <button
                  type="button"
                  onClick={() => onOpenPermissionSettings('accessibility')}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    hasAccessibilityPermission
                      ? subtleBtnClass
                      : isNight
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                        : 'border-amber-600/40 bg-amber-100 text-amber-900 hover:bg-amber-200'
                  }`}
                >
                  <Settings2 className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>{hasAccessibilityPermission ? '辅助功能权限' : '需授辅助权限'}</span>
                </button>
              )}
            </div>

            {/* Browser-only Desktop Icon Simulation Presets */}
            {!isMacOSHost && onSimPresetChange && (
              <div className="pt-1">
                <p className={`mb-1 text-[10px] ${mutedClass}`}>
                  桌面图标/小组件模拟（浏览器预览验证）
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {DESKTOP_SIMULATION_PRESETS.map((preset) => {
                    const active = simPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSimPresetChange(preset.id)}
                        className={`truncate rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                          active ? activeChipClass : subtleBtnClass
                        }`}
                        title={preset.description}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Section D: Ambient Woodland Soundscape */}
        <div className={`rounded-xl border p-3 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
              <input
                type="checkbox"
                checked={settings.audioEnabled}
                onChange={(e) =>
                  onUpdateSettings({ audioEnabled: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#365E3B]"
              />
              {settings.audioEnabled ? (
                <Volume2 className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
              ) : (
                <VolumeX className={`h-3.5 w-3.5 ${mutedClass}`} aria-hidden="true" />
              )}
              <span>环境音效</span>
            </label>
            <span className={`text-[11px] tabular-nums ${mutedClass}`}>
              {Math.round(settings.audioVolume * 100)}%
            </span>
          </div>

          <div className="mt-2">
            <label htmlFor="menubar-audio-volume" className="sr-only">
              环境音效音量
            </label>
            <input
              id="menubar-audio-volume"
              type="range"
              min={DESKTOP_SETTINGS_LIMITS.audioVolumeMin}
              max={DESKTOP_SETTINGS_LIMITS.audioVolumeMax}
              step={0.02}
              value={settings.audioVolume}
              onChange={(e) =>
                onUpdateSettings({ audioVolume: Number(e.target.value) })
              }
              className="ink-slider w-full"
            />
          </div>
        </div>

        {/* macOS Footer: Quit DeskLive */}
        {isMacOSHost && (
          <button
            type="button"
            onClick={onQuitApp}
            className={`flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium transition-colors ${
              isNight
                ? 'border-rose-400/28 bg-rose-500/12 text-rose-200 hover:bg-rose-500/22'
                : 'border-rose-600/25 bg-rose-50 text-rose-800 hover:bg-rose-100'
            }`}
          >
            <Power className="h-3.5 w-3.5" aria-hidden="true" />
            <span>退出 DeskLive</span>
          </button>
        )}
      </div>
    </section>
  );
}
