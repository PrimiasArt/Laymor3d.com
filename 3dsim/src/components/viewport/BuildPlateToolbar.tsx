import React, { useState } from 'react';
import { IModelTransform, DEFAULT_TRANSFORM } from '@/types/simulator';
import {
  Crosshair,
  Sparkles,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Repeat,
  X,
} from '@/components/icons/MinimalIcons';

interface BuildPlateToolbarProps {
  transform?: IModelTransform;
  dimensions?: [number, number, number]; // [X, Y, Z] in mm
  onChangeTransform: (newTransform: IModelTransform) => void;
  onResetTransform: () => void;
  onAutoLayFlat: () => void;
  activeGizmoMode?: 'move' | 'rotate' | 'scale' | null;
  onToggleGizmoMode?: (mode: 'move' | 'rotate' | 'scale' | null) => void;
}

type TransformTab = 'move' | 'rotate' | 'scale' | null;

export const BuildPlateToolbar: React.FC<BuildPlateToolbarProps> = ({
  transform = DEFAULT_TRANSFORM,
  dimensions = [60, 48, 31],
  onChangeTransform,
  onResetTransform,
  onAutoLayFlat,
  activeGizmoMode,
  onToggleGizmoMode,
}) => {
  const currentTransform = transform || DEFAULT_TRANSFORM;
  const currentDim = dimensions || [60, 48, 31];
  const [internalTab, setInternalTab] = useState<TransformTab>(null);

  const activeTab = activeGizmoMode !== undefined ? activeGizmoMode : internalTab;
  const setActiveTab = (tab: TransformTab) => {
    if (onToggleGizmoMode) {
      onToggleGizmoMode(tab);
    } else {
      setInternalTab(tab);
    }
  };

  const handleCenter = () => {
    onChangeTransform({
      ...currentTransform,
      position: [0, 0, 0],
    });
  };

  const handleNudge = (dx: number, dz: number, dy: number = 0) => {
    const curX = currentTransform.position?.[0] ?? 0;
    const curY = currentTransform.position?.[1] ?? 0;
    const curZ = currentTransform.position?.[2] ?? 0;
    const newX = Number(Math.max(-120, Math.min(120, curX + dx)).toFixed(1));
    const newY = Number(Math.max(-60, Math.min(220, curY + dy)).toFixed(1));
    const newZ = Number(Math.max(-120, Math.min(120, curZ + dz)).toFixed(1));
    onChangeTransform({
      ...currentTransform,
      position: [newX, newY, newZ],
    });
  };

  const handleGroundToBed = () => {
    onChangeTransform({
      ...currentTransform,
      position: [currentTransform.position?.[0] ?? 0, 0, currentTransform.position?.[2] ?? 0],
    });
  };

  const handleRotateAxis = (axis: 'x' | 'y' | 'z', deltaDeg: number) => {
    const rad = (deltaDeg * Math.PI) / 180;
    const curRot = currentTransform.rotation || [0, 0, 0];
    const newRot: [number, number, number] = [curRot[0], curRot[1], curRot[2]];
    if (axis === 'x') newRot[0] += rad;
    if (axis === 'y') newRot[1] += rad;
    if (axis === 'z') newRot[2] += rad;
    onChangeTransform({
      ...currentTransform,
      rotation: newRot,
    });
  };

  const handleSetAxisAngle = (axis: 'x' | 'y' | 'z', targetDeg: number) => {
    const rad = (targetDeg * Math.PI) / 180;
    const curRot = currentTransform.rotation || [0, 0, 0];
    const newRot: [number, number, number] = [curRot[0], curRot[1], curRot[2]];
    if (axis === 'x') newRot[0] = rad;
    if (axis === 'y') newRot[1] = rad;
    if (axis === 'z') newRot[2] = rad;
    onChangeTransform({
      ...currentTransform,
      rotation: newRot,
    });
  };

  const handleMakeStandUp = () => {
    onChangeTransform({
      ...currentTransform,
      rotation: [0, 0, 0],
    });
  };

  const handleFlip180 = () => {
    handleRotateAxis('x', 180);
  };

  const handleSetScale = (scaleValue: number) => {
    const clamped = Math.max(0.2, Math.min(2.5, scaleValue));
    onChangeTransform({
      ...currentTransform,
      scale: Number(clamped.toFixed(2)),
    });
  };

  const handleFitMaxBed = () => {
    const maxDimension = Math.max(currentDim[0], currentDim[2]);
    if (maxDimension <= 0) return;
    const curScale = currentTransform.scale || 1.0;
    const targetScale = Math.min(2.2, 210 / (maxDimension / curScale));
    handleSetScale(targetScale);
  };

  const posX = Math.round(currentTransform.position?.[0] ?? 0);
  const posY = Math.round(currentTransform.position?.[1] ?? 0);
  const posZ = Math.round(currentTransform.position?.[2] ?? 0);
  const rotXDeg = Math.round((((currentTransform.rotation?.[0] ?? 0) * 180) / Math.PI) % 360);
  const rotYDeg = Math.round((((currentTransform.rotation?.[1] ?? 0) * 180) / Math.PI) % 360);
  const rotZDeg = Math.round((((currentTransform.rotation?.[2] ?? 0) * 180) / Math.PI) % 360);
  const scalePercent = Math.round((currentTransform.scale ?? 1.0) * 100);

  return (
    <div className="absolute top-13 sm:top-2.5 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex flex-col items-center select-none max-w-[calc(100%-16px)]">
      {/* 1. Single-Line Flat Gizmo Dock */}
      <div className="flex items-center justify-center gap-0.5 p-1 rounded-xl glass-panel overflow-x-auto no-scrollbar max-w-full">
        <div className="hidden 2xl:flex items-center gap-1.5 px-2 py-1 border-r studio-border shrink-0">
          <div className="text-[11px] font-mono studio-text-secondary whitespace-nowrap">
            {Math.round(currentDim[0])} × {Math.round(currentDim[2])} × {Math.round(currentDim[1])} mm
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'move' ? null : 'move')}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeTab === 'move' ? 'studio-pill-active' : 'studio-pill-inactive font-medium'
          }`}
          title="Di chuyển mô hình 3 trục X/Y/Z"
        >
          <span>Vị Trí</span>
          {posX !== 0 || posY !== 0 || posZ !== 0 ? (
            <span className="text-[9px] font-mono px-1 rounded studio-gold-badge">
              {posX},{posZ},{posY}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'rotate' ? null : 'rotate')}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeTab === 'rotate' ? 'studio-pill-active' : 'studio-pill-inactive font-medium'
          }`}
          title="Xoay đồng tâm mô hình theo các góc X/Y/Z"
        >
          <span>Xoay Góc</span>
          {rotXDeg !== 0 || rotYDeg !== 0 || rotZDeg !== 0 ? (
            <span className="text-[9px] font-mono px-1 rounded studio-gold-badge">
              {rotXDeg}°/{rotYDeg}°/{rotZDeg}°
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'scale' ? null : 'scale')}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-all cursor-pointer ${
            activeTab === 'scale' ? 'studio-pill-active' : 'studio-pill-inactive font-medium'
          }`}
          title="Phóng to / Thu nhỏ kích thước"
        >
          <span>Tỉ Lệ</span>
          {scalePercent !== 100 ? (
            <span className="text-[9px] font-mono px-1 rounded studio-gold-badge">
              {scalePercent}%
            </span>
          ) : null}
        </button>

        <div className="w-[1px] h-4 bg-[var(--border-hairline)] mx-0.5 hidden sm:block shrink-0" />

        <button
          type="button"
          onClick={handleMakeStandUp}
          className="px-2 py-1 rounded-lg text-[11px] font-medium studio-pill-inactive whitespace-nowrap shrink-0 transition-all cursor-pointer"
          title="Dựng đứng mô hình thẳng góc chuẩn (0°, 0°, 0°)"
        >
          <span>Dựng Đứng</span>
        </button>

        <button
          type="button"
          onClick={onAutoLayFlat}
          className="px-2 py-1 rounded-lg text-[11px] font-semibold studio-gold-badge whitespace-nowrap shrink-0 transition-all cursor-pointer"
          title="Tự động lật mặt phẳng tiếp xúc lớn nhất xuống đáy (Auto Lay Flat)"
        >
          <span>Đặt Phẳng</span>
        </button>

        <button
          type="button"
          onClick={handleFlip180}
          className="px-2 py-1 rounded-lg text-[11px] font-medium studio-pill-inactive whitespace-nowrap shrink-0 transition-all cursor-pointer"
          title="Lật ngược 180° quanh trục X"
        >
          <span>Lật 180°</span>
        </button>

        <button
          type="button"
          onClick={onResetTransform}
          className="px-2 py-1 rounded-lg text-[11px] studio-pill-inactive whitespace-nowrap shrink-0 transition-all cursor-pointer font-mono"
          title="Khôi phục vị trí, góc xoay và tỉ lệ 100% ban đầu"
        >
          Reset
        </button>
      </div>

      {/* 2. Theme-Aware Popover Tool Panel */}
      {activeTab && (
        <div className="mt-2 p-3 rounded-2xl glass-panel w-[min(288px,calc(100vw-24px))] max-h-[60dvh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between pb-2 mb-2 border-b studio-border">
            <span className="text-[11px] font-semibold uppercase studio-text-gold tracking-wider">
              {activeTab === 'move'
                ? 'Tọa Độ Bàn In'
                : activeTab === 'rotate'
                ? 'Định Hướng Góc Xoay'
                : 'Tỉ Lệ Kích Thước'}
            </span>
            <button
              type="button"
              onClick={() => setActiveTab(null)}
              aria-label="Đóng bảng chỉnh sửa"
              className="p-1 rounded-md studio-pill-inactive cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* TAB 1: MOVE */}
          {activeTab === 'move' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono px-1">
                <span className="studio-text-secondary">Tọa Độ 3D:</span>
                <span className="studio-text-gold font-bold">
                  X:{posX} | Y:{posZ} | Z:{posY} mm
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 max-w-[208px] mx-auto py-1">
                <div />
                <button
                  type="button"
                  onClick={() => handleNudge(0, -10, 0)}
                  className="p-2 rounded-xl studio-pill-inactive font-bold flex flex-col items-center justify-center transition-all cursor-pointer"
                  title="Dịch về sau (-10mm)"
                >
                  <ArrowUp className="w-4 h-4" />
                  <span className="text-[9px]">Sau (-Y)</span>
                </button>
                <div />

                <button
                  type="button"
                  onClick={() => handleNudge(-10, 0, 0)}
                  className="p-2 rounded-xl studio-pill-inactive font-bold flex flex-col items-center justify-center transition-all cursor-pointer"
                  title="Dịch sang trái (-10mm)"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="text-[9px]">Trái (-X)</span>
                </button>

                <button
                  type="button"
                  onClick={handleCenter}
                  className="p-2 rounded-xl studio-gold-badge hover:bg-[var(--accent-primary)] hover:text-white font-bold flex flex-col items-center justify-center transition-all cursor-pointer"
                  title="Căn giữa bàn in (0, 0, 0)"
                >
                  <Crosshair className="w-4 h-4" />
                  <span className="text-[9px]">Căn Giữa</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNudge(10, 0, 0)}
                  className="p-2 rounded-xl studio-pill-inactive font-bold flex flex-col items-center justify-center transition-all cursor-pointer"
                  title="Dịch sang phải (+10mm)"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span className="text-[9px]">Phải (+X)</span>
                </button>

                <div />
                <button
                  type="button"
                  onClick={() => handleNudge(0, 10, 0)}
                  className="p-2 rounded-xl studio-pill-inactive font-bold flex flex-col items-center justify-center transition-all cursor-pointer"
                  title="Dịch về trước (+10mm)"
                >
                  <ArrowDown className="w-4 h-4" />
                  <span className="text-[9px]">Trước (+Y)</span>
                </button>
                <div />
              </div>

              {/* Điều khiển độ cao trục Z (Lên / Xuống tự do) */}
              <div className="pt-1.5 border-t studio-border space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono px-1">
                  <span className="studio-text-secondary font-semibold">Độ Cao Lên / Xuống (Z)</span>
                  <span className="studio-text-gold font-bold">{posY > 0 ? `+${posY}` : posY} mm</span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => handleNudge(0, 0, -5)}
                    className="py-1.5 rounded-lg studio-pill-inactive text-[10px] font-bold cursor-pointer"
                    title="Hạ thấp 5mm"
                  >
                    ↓ -5mm
                  </button>
                  <button
                    type="button"
                    onClick={handleGroundToBed}
                    className="py-1.5 rounded-lg studio-gold-badge text-[10px] font-bold cursor-pointer"
                    title="Đặt đáy chạm bàn in (Z = 0mm)"
                  >
                    Hạ Sàn
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNudge(0, 0, 5)}
                    className="py-1.5 rounded-lg studio-pill-inactive text-[10px] font-bold cursor-pointer"
                    title="Nâng lên 5mm"
                  >
                    ↑ +5mm
                  </button>
                </div>
              </div>

              <p className="text-[10px] studio-text-muted text-center italic">
                * Kéo mũi tên 3 trục (X/Y/Z) hoặc giữ Shift + kéo mẫu để nâng/hạ tự do.
              </p>
            </div>
          )}

          {/* TAB 2: ROTATE */}
          {activeTab === 'rotate' && (
            <div className="space-y-2.5 pr-0.5">
              <div className="p-2 rounded-xl studio-gold-badge text-[10px] studio-text-primary leading-tight">
                <span className="font-bold studio-text-gold">Gizmo Xoay 3D:</span> Kéo các vòng{' '}
                <span className="text-rose-500 font-bold">Đỏ (X)</span>,{' '}
                <span className="text-emerald-500 font-bold">Xanh (Y)</span>,{' '}
                <span className="text-[#1A75FF] dark:text-[#3FA9F5] font-bold">Lam (Z)</span> để xoay tự do.
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleMakeStandUp}
                  className="py-1.5 px-2 rounded-xl studio-gold-badge hover:opacity-90 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Đứng Thẳng</span>
                </button>
                <button
                  type="button"
                  onClick={handleFlip180}
                  className="py-1.5 px-2 rounded-xl studio-card hover:bg-[var(--bg-hover)] studio-text-primary text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Lật 180° (X)</span>
                </button>
              </div>

              {/* Trục X */}
              <div className="p-2 rounded-xl studio-card space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-rose-500 font-bold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                    Trục X (Pitch):
                  </span>
                  <span className="studio-text-primary font-bold">{rotXDeg}°</span>
                </div>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="5"
                  value={rotXDeg}
                  onChange={(e) => handleSetAxisAngle('x', Number(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleRotateAxis('x', -90)}
                    className="py-1 rounded-lg studio-card hover:bg-rose-500 hover:text-white text-[10px] font-bold transition-all cursor-pointer"
                  >
                    -90°
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAxisAngle('x', 0)}
                    className="py-1 rounded-lg studio-card hover:bg-[var(--bg-hover)] text-[10px] font-bold transition-all cursor-pointer"
                  >
                    0°
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotateAxis('x', 90)}
                    className="py-1 rounded-lg studio-card hover:bg-rose-500 hover:text-white text-[10px] font-bold transition-all cursor-pointer"
                  >
                    +90°
                  </button>
                </div>
              </div>

              {/* Trục Y */}
              <div className="p-2 rounded-xl studio-card space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                    Trục Y (Yaw):
                  </span>
                  <span className="studio-text-primary font-bold">{rotYDeg}°</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="5"
                  value={rotYDeg < 0 ? rotYDeg + 360 : rotYDeg}
                  onChange={(e) => handleSetAxisAngle('y', Number(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleRotateAxis('y', -45)}
                    className="py-1 rounded-lg studio-card hover:bg-emerald-500 hover:text-white text-[10px] font-bold transition-all cursor-pointer"
                  >
                    -45°
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotateAxis('y', 45)}
                    className="py-1 rounded-lg studio-card hover:bg-emerald-500 hover:text-white text-[10px] font-bold transition-all cursor-pointer"
                  >
                    +45°
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotateAxis('y', 90)}
                    className="py-1 rounded-lg studio-card hover:bg-emerald-500 hover:text-white text-[10px] font-bold transition-all cursor-pointer"
                  >
                    +90°
                  </button>
                </div>
              </div>

              {/* Trục Z */}
              <div className="p-2 rounded-xl studio-card space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="studio-text-gold font-bold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#1A75FF] inline-block" />
                    Trục Z (Roll):
                  </span>
                  <span className="studio-text-primary font-bold">{rotZDeg}°</span>
                </div>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="5"
                  value={rotZDeg}
                  onChange={(e) => handleSetAxisAngle('z', Number(e.target.value))}
                  className="w-full cursor-pointer"
                />
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleRotateAxis('z', -90)}
                    className="py-1 rounded-lg studio-card hover:bg-[#1A75FF] hover:text-white text-[10px] font-bold transition-all cursor-pointer"
                  >
                    -90°
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAxisAngle('z', 0)}
                    className="py-1 rounded-lg studio-card hover:bg-[var(--bg-hover)] text-[10px] font-bold transition-all cursor-pointer"
                  >
                    0°
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRotateAxis('z', 90)}
                    className="py-1 rounded-lg studio-card hover:bg-[#1A75FF] hover:text-white text-[10px] font-bold transition-all cursor-pointer"
                  >
                    +90°
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SCALE */}
          {activeTab === 'scale' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono px-1">
                <span className="studio-text-secondary">Tỉ Lệ Hiện Tại:</span>
                <span className="studio-text-gold font-bold">{scalePercent}%</span>
              </div>

              <input
                type="range"
                min="0.3"
                max="2.5"
                step="0.05"
                value={currentTransform.scale ?? 1.0}
                onChange={(e) => handleSetScale(Number(e.target.value))}
                className="w-full cursor-pointer"
              />

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSetScale(0.8)}
                  className="py-1.5 rounded-xl studio-card hover:bg-[var(--accent-primary)] hover:text-white text-xs font-bold transition-all cursor-pointer"
                >
                  80%
                </button>
                <button
                  type="button"
                  onClick={() => handleSetScale(1.0)}
                  className="py-1.5 rounded-xl studio-card hover:bg-[var(--accent-primary)] hover:text-white text-xs font-bold transition-all cursor-pointer"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={handleFitMaxBed}
                  className="py-1.5 rounded-xl studio-gold-badge hover:bg-[var(--accent-primary)] hover:text-white text-xs font-bold transition-all cursor-pointer"
                  title="Tối đa hóa kích thước phủ đầy bàn in"
                >
                  Vừa Bàn
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
