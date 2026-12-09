'use client';

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { RotateCw, Grid, Eye, Palette, Layers, Compass, Ruler, Check } from '@/components/icons/MinimalIcons';
import { ViewerOptions, OrientationDeg } from '@/hooks/useModelViewer';

interface ViewerToolbarProps {
  options: ViewerOptions;
  onToggleWireframe: () => void;
  onToggleAutoRotate: () => void;
  onToggleGrid: () => void;
  onToggleDimensions?: () => void;
  onToggleViewMode?: () => void;
  onSetOrientation?: (deg: OrientationDeg) => void;
  onRotateStep?: () => void;
  onColorChange: (color: string) => void;
  onLightingChange: (val: number) => void;
  onExportSTL?: () => void;
  supportEnabled?: boolean;
  onQuickGenerateTreeSupport?: () => void;
  onPreviewLiveCppTree?: () => void;
}

const COLOR_PRESETS = [
  { name: 'PLA Indigo', color: '#6366f1' },
  { name: 'Bambu Orange', color: '#f97316' },
  { name: 'Prusa Cyan', color: '#06b6d4' },
  { name: 'Matte Grey', color: '#64748b' },
  { name: 'Silk Gold', color: '#eab308' },
  { name: 'Emerald Green', color: '#10b981' },
  { name: 'Terracotta', color: '#c2410c' },
  { name: 'Pure White', color: '#f8fafc' },
  { name: 'Matte Black', color: '#1f2937' },
];

export function ViewerToolbar({
  options,
  onToggleWireframe,
  onToggleAutoRotate,
  onToggleGrid,
  onToggleDimensions,
  onToggleViewMode,
  onSetOrientation,
  onRotateStep,
  onColorChange,
  supportEnabled,
  onQuickGenerateTreeSupport,
  onPreviewLiveCppTree,
}: ViewerToolbarProps) {
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const colorTriggerRef = useRef<HTMLButtonElement | null>(null);
  const colorMenuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 192,
  });

  const activeColorPreset =
    COLOR_PRESETS.find((p) => p.color.toLowerCase() === (options.materialColor || '').toLowerCase()) || {
      name: options.materialColor?.toUpperCase() || 'Màu nhựa',
      color: options.materialColor || '#6366f1',
    };

  const updateColorMenuPos = () => {
    const el = colorTriggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 196;
    const estHeight = Math.min(280, COLOR_PRESETS.length * 36 + 16);
    const openUp = rect.bottom + estHeight + 10 > window.innerHeight && rect.top > estHeight + 10;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
    setMenuPos({
      top: openUp ? rect.top - estHeight - 6 : rect.bottom + 6,
      left,
      width,
    });
  };

  useEffect(() => {
    if (!colorMenuOpen) return;
    updateColorMenuPos();

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (colorTriggerRef.current?.contains(target) || colorMenuRef.current?.contains(target)) return;
      setColorMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setColorMenuOpen(false);
    };
    const onScroll = () => updateColorMenuPos();

    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [colorMenuOpen]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 vision-glass rounded-2xl text-white">
      {/* Toggles & View Mode */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* External 1-Click Tree Support Action right under 3D Canvas */}
        {onQuickGenerateTreeSupport && (
          <button
            type="button"
            onClick={onQuickGenerateTreeSupport}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all border cursor-pointer ${
              supportEnabled
                ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm'
                : 'bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border-emerald-400/50 shadow-xs'
            }`}
            title="Bật / Sinh ngay cấu trúc Tree Support trực tiếp ngoài màn hình 3D"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{supportEnabled ? 'Tree Support: BẬT' : '+ Sinh Tree Support'}</span>
          </button>
        )}

        {onPreviewLiveCppTree && (
          <button
            type="button"
            onClick={onPreviewLiveCppTree}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all border bg-amber-400/20 hover:bg-amber-400 text-amber-200 hover:text-slate-950 border-amber-300/40 cursor-pointer"
            title="Xem trước trực tiếp cành Tree Support C++ hữu cơ ngay tại khung 3D"
          >
            <span>Preview Tree C++</span>
          </button>
        )}

        {/* Slicer Toolpath Mode Toggle */}
        {onToggleViewMode && (
          <button
            type="button"
            onClick={onToggleViewMode}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all border ${
              options.viewMode === 'toolpath'
                ? 'bg-white/30 text-white border-white/40 shadow-sm'
                : 'bg-white/10 hover:bg-white/20 text-white/80 border-white/15'
            }`}
            title="Chuyển đổi: Màu Vật Liệu ⟷ Màu Đường In Slicer (Outer, Inner, Support)"
          >
            <Layers className="w-3.5 h-3.5 text-white/90" />
            <span>{options.viewMode === 'toolpath' ? 'Đường In Slicer: BẬT' : 'Màu Đường In Slicer'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleWireframe}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
            options.wireframe
              ? 'bg-white/30 text-white border-white/40 shadow-sm'
              : 'bg-white/10 hover:bg-white/20 text-white/80 border-white/15'
          }`}
          title="Bật/Tắt chế độ khung lưới Wireframe"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Wireframe</span>
        </button>

        <button
          type="button"
          onClick={onToggleAutoRotate}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
            options.autoRotate
              ? 'bg-white/30 text-white border-white/40 shadow-sm'
              : 'bg-white/10 hover:bg-white/20 text-white/80 border-white/15'
          }`}
          title="Bật/Tắt tự động xoay mô hình"
        >
          <RotateCw className={`w-3.5 h-3.5 ${options.autoRotate ? 'animate-spin' : ''}`} />
          <span>Tự xoay</span>
        </button>

        <button
          type="button"
          onClick={onToggleGrid}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
            options.showGrid
              ? 'bg-white/30 text-white border-white/40 shadow-sm'
              : 'bg-white/10 hover:bg-white/20 text-white/80 border-white/15'
          }`}
          title="Bật/Tắt lưới bàn in 3D"
        >
          <Grid className="w-3.5 h-3.5" />
          <span>Bàn in</span>
        </button>

        {onToggleDimensions && (
          <button
            type="button"
            onClick={onToggleDimensions}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
              options.showDimensions
                ? 'bg-white/30 text-white border-white/40 shadow-sm'
                : 'bg-white/10 hover:bg-white/20 text-white/80 border-white/15'
            }`}
            title="Bật/Tắt thước đo kích thước 3D (X, Y, Z mm)"
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>Thước đo mm</span>
          </button>
        )}
      </div>

      {/* Auto-Orientation Options */}
      {onSetOrientation && (
        <div className="flex items-center gap-1 bg-black/25 p-1 rounded-full border border-white/10 text-[11px]">
          <span className="text-white/60 px-2 font-medium flex items-center gap-1">
            <Compass className="w-3 h-3 text-white/80" /> Góc đặt:
          </span>
          <button
            type="button"
            onClick={() => onSetOrientation(0)}
            className={`px-2.5 py-0.5 rounded-full transition-all font-medium ${
              options.orientationDeg === 0
                ? 'bg-white/30 text-white font-bold shadow-xs'
                : 'text-white/60 hover:text-white'
            }`}
            title="Đặt nằm phẳng trên bàn in (0°)"
          >
            0° (Phẳng)
          </button>
          <button
            type="button"
            onClick={() => onSetOrientation(45)}
            className={`px-2.5 py-0.5 rounded-full transition-all font-medium ${
              options.orientationDeg === 45
                ? 'bg-white/30 text-white font-bold shadow-xs'
                : 'text-white/60 hover:text-white'
            }`}
            title="Nghiêng 45° tối ưu giảm diện tích bám support"
          >
            45° (Tối ưu)
          </button>
          <button
            type="button"
            onClick={() => onSetOrientation(90)}
            className={`px-2.5 py-0.5 rounded-full transition-all font-medium ${
              options.orientationDeg === 90
                ? 'bg-white/30 text-white font-bold shadow-xs'
                : 'text-white/60 hover:text-white'
            }`}
            title="Dựng đứng thẳng (90°)"
          >
            90° (Đứng)
          </button>
          {onRotateStep && (
            <button
              type="button"
              onClick={onRotateStep}
              className="px-2 py-0.5 rounded-full text-white/80 hover:text-white bg-white/10 hover:bg-white/20 transition-colors font-medium flex items-center gap-1 ml-0.5"
              title="Xoay thêm +90° quanh trục X"
            >
              <RotateCw className="w-2.5 h-2.5 text-white/80" />
              <span>+90°</span>
            </button>
          )}
        </div>
      )}

      {/* Compact Single-Cell Color Dropdown */}
      <div className="relative flex items-center">
        <button
          ref={colorTriggerRef}
          type="button"
          data-testid="studio-color-dropdown-trigger"
          aria-haspopup="listbox"
          aria-expanded={colorMenuOpen}
          onClick={() => {
            if (!colorMenuOpen) updateColorMenuPos();
            setColorMenuOpen((prev) => !prev);
          }}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-800 text-white text-xs font-semibold transition-all cursor-pointer border border-slate-700/70 shadow-xs"
          title="Nhấn để chọn màu nhựa"
        >
          <Palette className="w-3.5 h-3.5 text-white/75" />
          <span
            className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-white/50"
            style={{ backgroundColor: activeColorPreset.color }}
          />
          <span className="max-w-[96px] truncate">{activeColorPreset.name}</span>
          <svg
            className={`w-3 h-3 text-white/70 transition-transform duration-150 ${colorMenuOpen ? 'rotate-180' : ''}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        {colorMenuOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={colorMenuRef}
              role="listbox"
              data-testid="studio-color-dropdown-menu"
              style={{
                position: 'fixed',
                top: menuPos.top,
                left: menuPos.left,
                width: menuPos.width,
                zIndex: 9998,
              }}
              className="p-1.5 rounded-2xl bg-slate-900/95 border border-white/15 shadow-2xl backdrop-blur-xl space-y-0.5 max-h-72 overflow-y-auto"
            >
              {COLOR_PRESETS.map((p) => {
                const isSelected = p.color.toLowerCase() === (options.materialColor || '').toLowerCase();
                return (
                  <button
                    key={p.color}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-testid={`studio-color-option-${p.color.replace('#', '').toLowerCase()}`}
                    onClick={() => {
                      onColorChange(p.color);
                      setColorMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-white/20 text-white font-bold'
                        : 'text-white/80 hover:bg-white/10 hover:text-white font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-white/40"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="truncate">{p.name}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                  </button>
                );
              })}
            </div>,
            document.body
          )}
      </div>
    </div>
  );
}
