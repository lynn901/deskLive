import type {
  DesktopAvoidanceLayout,
  DesktopObstacleKind,
} from '../scene/desktopAvoidanceLogic';

interface DesktopAvoidanceOverlayProps {
  visible: boolean;
  isNight: boolean;
  layout: DesktopAvoidanceLayout;
  isMacOSHost: boolean;
  hasAccessibilityPermission: boolean;
}

const KIND_META: Record<
  DesktopObstacleKind,
  { label: string; border: string; bg: string; badge: string }
> = {
  file: {
    label: '文件',
    border: 'border-amber-400/80',
    bg: 'bg-amber-400/18',
    badge: 'bg-amber-500/90 text-[#1B1608]',
  },
  folder: {
    label: '文件夹',
    border: 'border-sky-400/80',
    bg: 'bg-sky-400/18',
    badge: 'bg-sky-500/90 text-[#071826]',
  },
  widget: {
    label: '组件',
    border: 'border-rose-400/85',
    bg: 'bg-rose-400/18',
    badge: 'bg-rose-500/90 text-white',
  },
  dock: {
    label: 'Dock',
    border: 'border-violet-400/80',
    bg: 'bg-violet-400/16',
    badge: 'bg-violet-500/90 text-white',
  },
  menubar: {
    label: '菜单栏',
    border: 'border-slate-300/75',
    bg: 'bg-slate-400/15',
    badge: 'bg-slate-700/90 text-white',
  },
  window: {
    label: '窗口',
    border: 'border-orange-400/80',
    bg: 'bg-orange-400/16',
    badge: 'bg-orange-500/90 text-white',
  },
};

export function DesktopAvoidanceOverlay({
  visible,
  isNight,
  layout,
  isMacOSHost,
  hasAccessibilityPermission,
}: DesktopAvoidanceOverlayProps) {
  if (!visible) return null;

  const { obstacles, safeZone, cameraOffsetX, cameraOffsetY, enabled } = layout;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-15 overflow-hidden select-none"
      aria-hidden="true"
      data-testid="desktop-avoidance-overlay"
    >
      {/* Detected / simulated desktop obstacle regions */}
      {obstacles.map((obs) => {
        const meta = KIND_META[obs.kind];
        return (
          <div
            key={obs.id}
            className={`absolute rounded-md border border-dashed ${meta.border} ${meta.bg}`}
            style={{
              left: `${(obs.x * 100).toFixed(2)}%`,
              top: `${(obs.y * 100).toFixed(2)}%`,
              width: `${(obs.width * 100).toFixed(2)}%`,
              height: `${(obs.height * 100).toFixed(2)}%`,
            }}
          >
            <span
              className={`absolute top-0.5 left-0.5 max-w-[94%] truncate rounded px-1 py-0.5 text-[10px] leading-none font-semibold shadow-xs ${meta.badge}`}
            >
              {obs.label ? `${meta.label} · ${obs.label}` : meta.label}
            </span>
          </div>
        );
      })}

      {/* Computed Safe Composition Zone */}
      <div
        className="absolute rounded-xl border-2 border-dashed border-emerald-400/90 bg-emerald-400/8 transition-all duration-300"
        style={{
          left: `${(safeZone.x * 100).toFixed(2)}%`,
          top: `${(safeZone.y * 100).toFixed(2)}%`,
          width: `${(safeZone.width * 100).toFixed(2)}%`,
          height: `${(safeZone.height * 100).toFixed(2)}%`,
        }}
      >
        <div
          className={`absolute top-1.5 left-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium shadow-xs ${
            isNight
              ? 'bg-[#10261D]/90 text-[#A7F3D0]'
              : 'bg-[#173A27]/88 text-[#E6FFF2]'
          }`}
        >
          主构图安全区 · 覆盖 {Math.round(safeZone.coverageRatio * 100)}%
          {enabled
            ? ` · 相机偏移 (${(-cameraOffsetX * 100).toFixed(1)}%, ${(-cameraOffsetY * 100).toFixed(1)}%)`
            : ' · 避让已暂停'}
        </div>
      </div>

      {/* Safe visual focal crosshair */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-300"
        style={{
          left: `${(safeZone.centerX * 100).toFixed(2)}%`,
          top: `${(safeZone.centerY * 100).toFixed(2)}%`,
        }}
      >
        <div className="relative flex h-7 w-7 items-center justify-center rounded-full border-2 border-emerald-400 bg-emerald-500/20 shadow-sm">
          <div className="h-2 w-2 rounded-full bg-emerald-300" />
        </div>
      </div>

      {/* Compact mode badge in top-right */}
      <div
        className={`absolute right-3 bottom-3 rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-sm ${
          isNight
            ? 'border-[#C8DAE6]/25 bg-[#12202E]/90 text-[#DCEBF5]'
            : 'border-[#1E2B22]/20 bg-[#FAF8EC]/92 text-[#1E2B22]'
        }`}
      >
        {isMacOSHost
          ? hasAccessibilityPermission
            ? `macOS 精确检测 · ${obstacles.length} 个桌面区域`
            : `macOS 估算模式（未授辅助功能权限）· ${obstacles.length} 个区域`
          : `浏览器避让调试 · ${obstacles.length} 个模拟区域`}
      </div>
    </div>
  );
}
