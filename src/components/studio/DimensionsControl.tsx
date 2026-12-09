'use client';

import React from 'react';
import { Maximize2, Link2, Unlink, AlertTriangle, Zap } from '@/components/icons/MinimalIcons';
import { IPrintEstimation, IPrinterProfile } from '@/backend/domain/slicing';
import { ParamTooltip } from '@/components/common/ParamTooltip';

interface DimensionsControlProps {
  dimensionsMm: { x: number; y: number; z: number };
  onUpdateDimension: (axis: 'x' | 'y' | 'z', valueMm: number) => void;
  scalePercent: number;
  onUpdateScale: (percent: number) => void;
  isUniformScale: boolean;
  onToggleUniformScale: () => void;
  selectedPrinter: IPrinterProfile;
  estimation: IPrintEstimation;
  disabled?: boolean;
}

export function DimensionsControl({
  dimensionsMm,
  onUpdateDimension,
  scalePercent,
  onUpdateScale,
  isUniformScale,
  onToggleUniformScale,
  selectedPrinter,
  estimation,
  disabled,
}: DimensionsControlProps) {
  // Tự động tính toán scale tối đa vừa khít bàn in (chừa lề 25mm an toàn)
  const handleAutoFitToBed = () => {
    const usableX = selectedPrinter.bedDimensions.x - 25;
    const usableY = selectedPrinter.bedDimensions.y - 25;
    const usableZ = selectedPrinter.bedDimensions.z - 25;

    const currentScale = Math.max(0.1, scalePercent / 100);
    const baseX = dimensionsMm.x / currentScale;
    const baseY = dimensionsMm.y / currentScale;
    const baseZ = dimensionsMm.z / currentScale;

    const maxScaleX = usableX / baseX;
    const maxScaleY = usableY / baseY;
    const maxScaleZ = usableZ / baseZ;

    const maxFit = Math.min(maxScaleX, maxScaleY, maxScaleZ);
    const targetPercent = Math.min(500, Math.max(10, Math.floor(maxFit * 100)));
    onUpdateScale(targetPercent);
  };

  return (
    <div className="space-y-3.5 p-4 rounded-[24px] vision-glass border border-slate-200/90 bg-white/85 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
          <Maximize2 className="w-3.5 h-3.5 text-cyan-600" />
          <ParamTooltip hint="Điều chỉnh kích thước X/Y/Z (mm) hoặc tỷ lệ % (10%–500%) đồng bộ theo thời gian thực không trôi sai số.">
            <span>Kích Thước &amp; Tỷ Lệ (Scale)</span>
          </ParamTooltip>
        </label>

        {/* Uniform scale lock button */}
        <button
          type="button"
          onClick={onToggleUniformScale}
          disabled={disabled}
          className={`flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer shrink-0 ${
            isUniformScale
              ? 'bg-cyan-50 text-cyan-800 border-cyan-300 shadow-xs'
              : 'bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900'
          }`}
          title={isUniformScale ? 'Khóa tỷ lệ 3 chiều đồng nhất' : 'Tự do chỉnh từng trục'}
        >
          {isUniformScale ? <Link2 className="w-3 h-3 text-cyan-600" /> : <Unlink className="w-3 h-3 text-slate-400" />}
          <span>{isUniformScale ? 'Khóa 1:1' : 'Tự Do'}</span>
        </button>
      </div>

      {/* Direct % input + Scale Slider */}
      <div className="space-y-1.5 bg-slate-50/90 p-3 rounded-2xl border border-slate-200/80">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-700 px-0.5">
          <ParamTooltip
            hint="Kéo thanh trượt hoặc nhập trực tiếp tỷ lệ % (10%–500%). Nhấn 100% để khôi phục kích thước gốc."
            className="font-semibold text-slate-800"
          >
            Tỷ lệ (Scale)
          </ParamTooltip>
          <div className="flex items-center gap-1">
            <input
              type="number"
              data-testid="studio-scale-percent-input"
              min={10}
              max={500}
              step={5}
              value={scalePercent}
              onChange={(e) => onUpdateScale(Number(e.target.value))}
              disabled={disabled}
              className="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono font-bold text-right text-cyan-900 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
            />
            <span className="text-xs font-mono font-bold text-slate-500">%</span>
          </div>
        </div>
        <input
          type="range"
          data-testid="studio-scale-range-slider"
          min="10"
          max="500"
          step="1"
          value={scalePercent}
          onChange={(e) => onUpdateScale(Number(e.target.value))}
          disabled={disabled}
          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-cyan-600"
        />
        <div className="flex justify-between text-[10px] text-slate-500 font-mono px-0.5">
          <span>10%</span>
          <span>100%</span>
          <span>500%</span>
        </div>
      </div>

      {/* Quick Action Presets */}
      <div className="grid grid-cols-5 gap-1.5">
        {[50, 75, 100, 150].map((pct) => (
          <button
            key={pct}
            type="button"
            data-testid={`studio-scale-preset-${pct}`}
            onClick={() => onUpdateScale(pct)}
            disabled={disabled}
            className={`py-1.5 px-1 rounded-xl border text-[11px] font-mono font-bold transition-all cursor-pointer ${
              scalePercent === pct
                ? 'bg-cyan-50 border-cyan-400 text-cyan-900 shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700 hover:text-slate-900'
            }`}
          >
            {pct}%
          </button>
        ))}

        <button
          type="button"
          data-testid="studio-scale-autofit-btn"
          onClick={handleAutoFitToBed}
          disabled={disabled}
          className="flex items-center justify-center gap-0.5 py-1.5 px-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[10.5px] font-bold transition-all shadow-xs active:scale-95 cursor-pointer"
          title={`Tự động thu phóng vừa khít bàn in ${selectedPrinter.name}`}
        >
          <Zap className="w-3 h-3 text-amber-600 shrink-0" />
          <span>Vừa Bàn</span>
        </button>
      </div>

      {/* Inputs for X, Y, Z */}
      <div className="grid grid-cols-3 gap-2">
        {(['x', 'y', 'z'] as const).map((axis) => {
          const maxDimension = selectedPrinter.bedDimensions[axis];
          const isAxisOver = dimensionsMm[axis] > maxDimension;
          const axisLabels = { x: 'X (Rộng)', y: 'Y (Sâu)', z: 'Z (Cao)' };

          return (
            <div key={axis} className="space-y-1">
              <div className="flex items-center justify-between text-[10.5px] px-0.5">
                <span className="font-bold text-slate-700">{axisLabels[axis]}</span>
                <span className="text-[9.5px] text-slate-400 font-mono">≤{maxDimension}</span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  data-testid={`studio-dim-${axis}-input`}
                  min="5"
                  max="1000"
                  value={dimensionsMm[axis]}
                  onChange={(e) => onUpdateDimension(axis, Number(e.target.value))}
                  disabled={disabled}
                  className={`w-full pl-2 pr-7 py-1.5 rounded-xl text-xs font-mono font-bold border text-center focus:outline-none transition-all ${
                    isAxisOver
                      ? 'border-rose-400 bg-rose-50 text-rose-800'
                      : 'border-slate-300 bg-white text-slate-900 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500'
                  }`}
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none">
                  mm
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Out of bounds Warning Alert */}
      {estimation.isOutOfBounds && (
        <div className="p-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 backdrop-blur-md">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>
            <strong>Vượt khổ in [{estimation.outOfBoundsAxes.join(', ')}]</strong> của {selectedPrinter.name}. Nhấn <strong>Vừa Bàn</strong> để thu gọn.
          </span>
        </div>
      )}
    </div>
  );
}
