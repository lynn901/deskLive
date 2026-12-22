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
  avoidedTreeCount?: number;
  hiddenTreeCount?: number;
  worldFootprintCount?: number;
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
    border: 'border-violet-400/75',
    bg: 'bg-violet-400/14',
    badge: 'bg-violet-500/85 text-white',
  },
  menubar: {
    label: '菜单栏',
    border: 'border-slate-300/70',
    bg: 'bg-slate-400/12',
    badge: 'bg-slate-700/85 text-white',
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
  avoidedTreeCount = 0,
  hiddenTreeCount = 0,
  worldFootprintCount = 0,
}: DesktopAvoidanceOverlayProps) {
  if (!visible) return null;

  const { obstacles, enabled } = layout;

  const detectionSourceLabel = (() => {
    if (!isMacOSHost) {
      return `浏览器模拟调试 · ${obstacles.length} 个模拟区域（${worldFootprintCount} 个地面禁区）`;
    }
    const hasAX = obstacles.some((obs) => obs.id.startsWith('desktop-ax-'));
    const hasFinder = obstacles.some((obs) => obs.id.startsWith('desktop-finder-'));
    const hasDSStore = obstacles.some((obs) => obs.id.startsWith('dsstore-desktop-'));

    if (hasAX) {
      return `macOS AX 精确检测 · ${obstacles.length} 个桌面区域（${worldFootprintCount} 个地面禁区）`;
    }
    if (hasFinder) {
      return `macOS Finder 实时坐标 · ${obstacles.length} 个桌面区域（${worldFootprintCount} 个地面禁区）`;
    }
    if (hasDSStore) {
      return `macOS .DS_Store 坐标（建议允许 Finder/辅助功能权限）· ${obstacles.length} 个区域`;
    }
    return `macOS 网格估算（建议允许 Finder/辅助功能权限）· ${obstacles.length} 个区域`;
  })();

  return (
    <div
      className="pointer-events-none fixed inset-0 z-15 overflow-hidden select-none"
      aria-hidden="true"
      data-testid="desktop-avoidance-overlay"
    >
      {/* Detected / simulated desktop obstacle regions */}
      {obstacles.map((obs) => {
        const meta = KIND_META[obs.kind];
        const isGroundProjected =
          obs.kind === 'file' ||
          obs.kind === 'folder' ||
          obs.kind === 'widget' ||
          obs.kind === 'window';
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
              {isGroundProjected && enabled ? ' · 林地避让区' : ''}
            </span>
          </div>
        );
      })}

      {/* Live forest avoidance status badge */}
      <div
        className={`absolute right-3 bottom-3 flex flex-col items-end gap-1 rounded-xl border px-3 py-2 text-[11px] font-medium shadow-md backdrop-blur-xs ${
          isNight
            ? 'border-[#C8DAE6]/25 bg-[#12202E]/92 text-[#DCEBF5]'
            : 'border-[#1E2B22]/20 bg-[#FAF8EC]/94 text-[#1E2B22]'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              enabled ? 'bg-emerald-500' : 'bg-amber-400'
            }`}
          />
          <span>
            {enabled
              ? `已避让 ${avoidedTreeCount} 棵树木${hiddenTreeCount > 0 ? `（收隐 ${hiddenTreeCount} 棵）` : ''} · 动物绕行生效中`
              : '桌面图标避让已暂停'}
          </span>
        </div>
        <div className="text-[10px] opacity-80">{detectionSourceLabel}</div>
      </div>
    </div>
  );
}
