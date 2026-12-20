import { useState, type FormEvent } from 'react';
import {
  LocateFixed,
  RefreshCw,
  Search,
  X,
  MapPin,
  Clock,
  CloudSun,
  Wind,
  Calendar,
  Loader2,
  Terminal,
  Copy,
  Check,
  Mountain,
  ChevronDown,
  ChevronUp,
  Settings2,
} from 'lucide-react';
import {
  STANDARD_DESKLIVE_ENV_KEYS,
  formatShellEnvExports,
  type ForestEnvironmentConfig,
} from '../scene/realEnvLogic';
import { TERRAIN_PRESETS } from '../scene/terrainMath';
import {
  formatSyncTimestamp,
  type DesktopEnvSyncStatus,
} from '../desktop/macosBridge';
import {
  QUICK_CITY_PRESETS,
  searchRealCities,
  type GeoLocationChoice,
} from '../services/localEnvironmentService';

interface LocalEnvironmentPopoverProps {
  isNight: boolean;
  isOpen: boolean;
  isLive: boolean;
  loading: boolean;
  error: string | null;
  config: ForestEnvironmentConfig | null;
  isMacOSHost: boolean;
  autoTerrainPreset: boolean;
  onToggleAutoTerrainPreset: (next: boolean) => void;
  envSyncStatus: DesktopEnvSyncStatus | null;
  onUpdateEnvSync: (opts: {
    writeEnvFiles?: boolean;
    syncLaunchctl?: boolean;
    applyTerrainPreset?: boolean;
  }) => void;
  onOpenPermissionSettings?: (kind: 'accessibility' | 'location') => void;
  activeEnvVars: Record<string, string>;
  onClose: () => void;
  onSyncCurrentLocation: () => void;
  onSelectLocation: (loc: GeoLocationChoice) => void;
  onRefreshCurrent: () => void;
  onDisableLive: () => void;
}

const SOURCE_LABELS: Record<'gps' | 'ip' | 'manual', string> = {
  gps: '精确定位',
  ip: '网络定位',
  manual: '选定城市',
};

export function LocalEnvironmentPopover({
  isNight,
  isOpen,
  isLive,
  loading,
  error,
  config,
  isMacOSHost,
  autoTerrainPreset,
  onToggleAutoTerrainPreset,
  envSyncStatus,
  onUpdateEnvSync,
  onOpenPermissionSettings,
  activeEnvVars,
  onClose,
  onSyncCurrentLocation,
  onSelectLocation,
  onRefreshCurrent,
  onDisableLive,
}: LocalEnvironmentPopoverProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeoLocationChoice[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [envListExpanded, setEnvListExpanded] = useState(false);

  if (!isOpen) return null;

  const formattedLastSyncedAt = formatSyncTimestamp(envSyncStatus?.lastSyncedAt);

  const envEntries = STANDARD_DESKLIVE_ENV_KEYS.filter((k) =>
    Object.prototype.hasOwnProperty.call(activeEnvVars, k),
  ).map((k) => [k, activeEnvVars[k]] as const);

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

  const surface = isNight
    ? 'border-[#C8DAE6]/22 bg-[#152230]/96 text-[#F2F0E2] shadow-[0_14px_36px_rgba(6,12,20,0.55)]'
    : 'border-[#1E2B22]/22 bg-[#FAF8EC]/97 text-[#1E2B22] shadow-[0_14px_34px_rgba(30,43,34,0.16)]';
  const subCard = isNight
    ? 'border-[#C8DAE6]/14 bg-[#0F1A26]/90'
    : 'border-[#1E2B22]/12 bg-[#F1F0E1]/90';
  const muted = isNight ? 'text-[#A3B9C9]' : 'text-[#4A5E4E]';
  const subtleBtn = isNight
    ? 'border-[#C8DAE6]/18 bg-[#1E2E3F] text-[#DCE8EF] hover:bg-[#273B4F]'
    : 'border-[#1E2B22]/16 bg-[#F4F3E4] text-[#243529] hover:bg-[#EAEAD5]';
  const inputStyle = isNight
    ? 'border-[#C8DAE6]/20 bg-[#0F1A26] text-[#F2F0E2] placeholder:text-[#7E95A6] focus:border-[#7EB68E]'
    : 'border-[#1E2B22]/20 bg-[#FFFEF7] text-[#1E2B22] placeholder:text-[#78887A] focus:border-[#365E3B]';

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchRealCities(trimmed);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError('未找到匹配城市，可尝试输入城市中文或英文名');
      }
    } catch {
      setSearchError('城市搜索暂不可用，请稍后重试或选择下方常用城市');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="当地实境环境配置"
      className={`pointer-events-auto mb-2 max-h-[68vh] w-full max-w-[420px] overflow-y-auto rounded-xl border p-3.5 transition-colors ${surface}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MapPin className={`h-4 w-4 ${isNight ? 'text-[#89C29A]' : 'text-[#365E3B]'}`} aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-wide">当地实境环境</h2>
          {isLive && (
            <span
              className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                isNight
                  ? 'bg-[#284E3C] text-[#CBEFD6]'
                  : 'bg-[#E1EFE1] text-[#26502C]'
              }`}
            >
              实时跟随
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭当地实境面板"
          className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
            isNight ? 'text-[#A3B9C9] hover:bg-[#1E2E3F]' : 'text-[#4B5E4E] hover:bg-[#EAEAD5]'
          }`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Synced Environmental Details */}
      {config && (
        <div className={`mt-2.5 rounded-lg border p-2.5 ${subCard}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold">{config.locationName}</span>
                {config.regionLabel && (
                  <span className={`truncate text-xs ${muted}`}>{config.regionLabel}</span>
                )}
              </div>
              <p className={`text-[11px] ${muted}`}>
                {SOURCE_LABELS[config.source]}
                {typeof config.elevationM === 'number' ? ` · 海拔 ${config.elevationM}m` : ''}
                {config.isSouthernHemisphere ? ' · 南半球季节映射' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshCurrent}
              disabled={loading}
              aria-label="刷新当前地点实时环境"
              title="刷新实时天气与时间"
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${subtleBtn}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
            <div className="flex items-center gap-1.5">
              <Clock className={`h-3.5 w-3.5 shrink-0 ${muted}`} aria-hidden="true" />
              <span className="tabular-nums">
                {config.localTimeLabel} · {config.timeOfDay === 'night' ? config.moonPhaseLabel : '白昼'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className={`h-3.5 w-3.5 shrink-0 ${muted}`} aria-hidden="true" />
              <span>
                {config.localDateLabel} · {config.solarTerm}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <CloudSun className={`h-3.5 w-3.5 shrink-0 ${muted}`} aria-hidden="true" />
              <span className="tabular-nums">
                {config.temperatureC}°C · {config.weatherLabel}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Wind className={`h-3.5 w-3.5 shrink-0 ${muted}`} aria-hidden="true" />
              <span className="tabular-nums">
                {config.windSpeedKmh} km/h · {config.windDirectionLabel}风
              </span>
            </div>
          </div>

          {!isLive && (
            <p className={`mt-2 text-[11px] ${muted}`}>
              已手动微调森林参数；点击右上刷新或下方按钮可重新同步实境。
            </p>
          )}
        </div>
      )}

      {/* Error Notice */}
      {error && (
        <p
          role="alert"
          className={`mt-2 rounded-lg border px-2.5 py-1.5 text-xs ${
            isNight
              ? 'border-[#D99A6C]/35 bg-[#3A271E] text-[#F5D3B8]'
              : 'border-[#B8683C]/30 bg-[#FBF0E6] text-[#83421E]'
          }`}
        >
          {error}
        </p>
      )}

      {/* Primary Geolocation Action + Exit Live Sync */}
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={onSyncCurrentLocation}
          disabled={loading}
          className={`inline-flex flex-1 min-h-[32px] items-center justify-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
            isNight
              ? 'bg-[#36644B] text-[#FAF8EC] hover:bg-[#3F7457]'
              : 'bg-[#365E3B] text-[#FAF8EC] hover:bg-[#2C4E31]'
          }`}
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{loading ? '正在获取当地环境…' : '定位当前位置并同步'}</span>
        </button>

        {isLive && (
          <button
            type="button"
            onClick={onDisableLive}
            className={`inline-flex min-h-[32px] items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${subtleBtn}`}
          >
            退出跟随
          </button>
        )}
      </div>

      {/* City Search */}
      <form onSubmit={handleSearchSubmit} className="mt-2.5 flex items-center gap-1.5">
        <label htmlFor="real-env-city-search" className="sr-only">
          搜索城市
        </label>
        <input
          id="real-env-city-search"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索城市同步实境（如：成都、京都、悉尼）"
          className={`min-h-[30px] flex-1 rounded-lg border px-2.5 py-1 text-xs outline-none transition-colors ${inputStyle}`}
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          aria-label="搜索城市"
          className={`inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${subtleBtn}`}
        >
          {searching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </form>

      {searchError && <p className={`mt-1.5 text-[11px] ${muted}`}>{searchError}</p>}

      {searchResults.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-1" aria-label="城市搜索结果">
          {searchResults.map((city, idx) => (
            <li key={`${city.name}-${city.latitude}-${idx}`}>
              <button
                type="button"
                onClick={() => {
                  setSearchResults([]);
                  setQuery('');
                  onSelectLocation(city);
                }}
                className={`flex w-full items-center justify-between rounded-md border px-2.5 py-1 text-left text-xs transition-colors ${subtleBtn}`}
              >
                <span className="font-medium">{city.name}</span>
                {city.regionLabel && <span className={`text-[11px] ${muted}`}>{city.regionLabel}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Quick World Cities */}
      <div className="mt-2.5">
        <p className={`mb-1.5 text-[11px] ${muted}`}>快速体验各地实时环境</p>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_CITY_PRESETS.map((city) => {
            const active = config?.locationName === city.name && isLive;
            return (
              <button
                key={city.name}
                type="button"
                disabled={loading}
                onClick={() => onSelectLocation(city)}
                className={`rounded-md border px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                  active
                    ? isNight
                      ? 'border-[#7EB68E]/45 bg-[#2B5242] text-[#FAF8EC]'
                      : 'border-[#365E3B]/40 bg-[#365E3B] text-[#FAF8EC]'
                    : subtleBtn
                }`}
              >
                {city.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Environment Variable Configuration & Live DESKLIVE_* Readout */}
      <div className={`mt-3 rounded-lg border p-2.5 ${subCard}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Terminal className={`h-3.5 w-3.5 ${isNight ? 'text-[#89C29A]' : 'text-[#365E3B]'}`} aria-hidden="true" />
            <h3 className="text-xs font-semibold tracking-wide">环境变量配置</h3>
          </div>
          <div className="flex items-center gap-1">
            {envEntries.length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyExports()}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${subtleBtn}`}
              >
                {copiedEnv ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                    <span>已复制</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>复制 export</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setEnvListExpanded((v) => !v)}
              aria-expanded={envListExpanded}
              className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${subtleBtn}`}
            >
              <span>{envListExpanded ? '收起' : `变量 (${envEntries.length})`}</span>
              {envListExpanded ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Auto-switch terrain preset by geography */}
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5 select-none">
            <input
              type="checkbox"
              checked={autoTerrainPreset}
              onChange={(e) => onToggleAutoTerrainPreset(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#365E3B]"
            />
            <Mountain className={`h-3.5 w-3.5 ${muted}`} aria-hidden="true" />
            <span>按地理自动切换地形</span>
          </label>
          {config && (
            <span className={`text-[11px] ${muted}`}>
              推荐：{TERRAIN_PRESETS[config.recommendedTerrainPreset].label}
            </span>
          )}
        </div>

        {/* macOS Host Native Sync Controls */}
        {isMacOSHost && (
          <div
            className={`mt-2 space-y-1.5 border-t pt-2 text-xs ${
              isNight ? 'border-[#C8DAE6]/12' : 'border-[#1E2B22]/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 select-none">
                <input
                  type="checkbox"
                  checked={envSyncStatus?.writeEnvFiles ?? true}
                  onChange={(e) =>
                    onUpdateEnvSync({ writeEnvFiles: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-[#365E3B]"
                />
                <span>写入 env.sh / env.json</span>
              </label>

              <label className="flex cursor-pointer items-center gap-1.5 select-none">
                <input
                  type="checkbox"
                  checked={envSyncStatus?.syncLaunchctl ?? false}
                  onChange={(e) =>
                    onUpdateEnvSync({ syncLaunchctl: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-[#365E3B]"
                />
                <span>同步 launchctl</span>
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className={`truncate font-mono ${muted}`} title={envSyncStatus?.envFilePath}>
                {envSyncStatus?.envFilePath || '~/.config/desklive/env.sh'}
              </span>
              {onOpenPermissionSettings && (
                <button
                  type="button"
                  onClick={() => onOpenPermissionSettings('location')}
                  className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${subtleBtn}`}
                >
                  <Settings2 className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>定位权限</span>
                </button>
              )}
            </div>

            {formattedLastSyncedAt && (
              <p className={`text-[10px] tabular-nums ${muted}`}>
                上次同步：{formattedLastSyncedAt}
              </p>
            )}
            {envSyncStatus?.error && (
              <p className="text-[11px] text-amber-500">{envSyncStatus.error}</p>
            )}
          </div>
        )}

        {/* Live DESKLIVE_* Environment Variable Table */}
        {envListExpanded && (
          <div
            className={`mt-2 max-h-44 overflow-y-auto rounded-md border p-2 font-mono text-[11px] leading-relaxed ${
              isNight
                ? 'border-[#C8DAE6]/14 bg-[#0B141E] text-[#CBE2EE]'
                : 'border-[#1E2B22]/12 bg-[#FFFEF8] text-[#223326]'
            }`}
          >
            {envEntries.length > 0 ? (
              <div className="space-y-0.5">
                {envEntries.map(([key, value]) => (
                  <div key={key} className="flex items-baseline justify-between gap-2">
                    <span className={isNight ? 'text-[#89C29A]' : 'text-[#2D5A34]'}>{key}</span>
                    <span className="truncate text-right opacity-90">{value || '""'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={muted}>尚未定位，点击上方按钮同步后即可生成 DESKLIVE_* 变量。</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
