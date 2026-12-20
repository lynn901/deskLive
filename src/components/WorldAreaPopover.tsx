import { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import {
  WORLD_AREA_MAX,
  WORLD_AREA_MIN,
  WORLD_AREA_PRESETS,
  clampWorldAreaMultiplier,
  computeWorldAreaBudget,
  formatWorldAreaLabel,
} from '../scene/worldScaleLogic';

interface WorldAreaPopoverProps {
  isNight: boolean;
  isOpen: boolean;
  worldAreaScale: number;
  isHighland: boolean;
  onClose: () => void;
  onApplyWorldAreaScale: (nextScale: number) => void;
}

export function WorldAreaPopover({
  isNight,
  isOpen,
  worldAreaScale,
  isHighland,
  onClose,
  onApplyWorldAreaScale,
}: WorldAreaPopoverProps) {
  const [draftScale, setDraftScale] = useState(worldAreaScale);

  useEffect(() => {
    setDraftScale(worldAreaScale);
  }, [worldAreaScale]);

  if (!isOpen) return null;

  const previewBudget = computeWorldAreaBudget(draftScale, { isHighland });
  const hasPendingChange = Math.abs(draftScale - worldAreaScale) >= 0.05;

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

  const commitDraftScale = (nextValue: number) => {
    const safe = clampWorldAreaMultiplier(nextValue);
    setDraftScale(safe);
    if (Math.abs(safe - worldAreaScale) >= 0.05) {
      onApplyWorldAreaScale(safe);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="画面面积设置"
      className={`pointer-events-auto mb-2 w-full max-w-[380px] rounded-xl border p-3.5 transition-colors ${surface}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Maximize2
            className={`h-4 w-4 ${isNight ? 'text-[#89C29A]' : 'text-[#365E3B]'}`}
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold tracking-wide">画面面积设置</h2>
          <span
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
              isNight ? 'bg-[#284E3C] text-[#CBEFD6]' : 'bg-[#E1EFE1] text-[#26502C]'
            }`}
          >
            {formatWorldAreaLabel(draftScale)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭画面面积面板"
          className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
            isNight ? 'text-[#A3B9C9] hover:bg-[#1E2E3F]' : 'text-[#4B5E4E] hover:bg-[#EAEAD5]'
          }`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Dimensions summary */}
      <div className={`mt-2.5 rounded-lg border px-2.5 py-2 ${subCard}`}>
        <div className="flex items-baseline justify-between gap-2">
          <span className={`text-xs ${muted}`}>地貌疆域尺度</span>
          <span className="text-xs font-semibold tabular-nums">
            {previewBudget.terrainWidth} × {previewBudget.terrainDepth} m · 约{' '}
            {previewBudget.areaHectares.toFixed(1)} 公顷
          </span>
        </div>
        <p className={`mt-1 text-[11px] leading-relaxed ${muted}`}>
          扩展外圈山野与远林时自动启用分环精简、几何复用与视距剔除，避免大画幅下内存溢出。
        </p>
      </div>

      {/* Quick Presets */}
      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        {WORLD_AREA_PRESETS.map((preset) => {
          const active = Math.abs(worldAreaScale - preset.areaMultiplier) < 0.05;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => commitDraftScale(preset.areaMultiplier)}
              aria-pressed={active}
              className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#3D6940] ${
                active
                  ? isNight
                    ? 'border-[#7EB68E]/50 bg-[#2B5242] text-[#FAF8EC]'
                    : 'border-[#365E3B]/45 bg-[#365E3B] text-[#FAF8EC]'
                  : subtleBtn
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1 text-xs font-semibold">
                <span>{preset.label}</span>
                <span className="tabular-nums opacity-85">{preset.shortLabel}</span>
              </div>
              <span
                className={`mt-0.5 text-[11px] leading-snug ${
                  active ? 'text-[#E7F3E9]' : muted
                }`}
              >
                {preset.description}
              </span>
            </button>
          );
        })}
      </div>

      {/* Continuous Area Slider (commits cleanly on release/confirm to avoid rapid WebGL rebuilds) */}
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <label htmlFor="valley-world-area-slider" className={`font-medium ${muted}`}>
            自定义面积倍率
          </label>
          <span className="font-semibold tabular-nums">
            {formatWorldAreaLabel(draftScale)}
            {hasPendingChange ? '（松手生效）' : ''}
          </span>
        </div>
        <input
          id="valley-world-area-slider"
          aria-label="画面面积倍率"
          type="range"
          min={WORLD_AREA_MIN}
          max={WORLD_AREA_MAX}
          step={0.5}
          value={draftScale}
          onChange={(e) => setDraftScale(clampWorldAreaMultiplier(parseFloat(e.target.value)))}
          onPointerUp={() => commitDraftScale(draftScale)}
          onKeyUp={() => commitDraftScale(draftScale)}
          onBlur={() => commitDraftScale(draftScale)}
          className="ink-slider mt-1.5 w-full"
        />
        <div className={`mt-1 flex justify-between text-[11px] tabular-nums ${muted}`}>
          <span>1× 标准</span>
          <span>2× 广袤</span>
          <span>3× 辽阔</span>
          <span>4× 无垠</span>
        </div>
      </div>
    </div>
  );
}
