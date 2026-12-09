import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IconChevronDown } from '@/components/icons/MinimalIcons';

const COLOR_NAME_MAP: Record<string, string> = {
  '#C2410C': 'Cam Đất',
  '#00E5FF': 'Xanh Cyan',
  '#10B981': 'Xanh Ngọc',
  '#F59E0B': 'Vàng Hổ Phách',
  '#EF4444': 'Đỏ Tươi',
  '#FFFFFF': 'Trắng Tinh',
  '#1F2937': 'Xám Than',
  '#8B5CF6': 'Tím Violet',
  '#3B82F6': 'Xanh Dương',
  '#000000': 'Đen Tuyền',
  '#F3F4F6': 'Trắng Sữa',
  '#F97316': 'Cam Bambu',
  '#9CA3AF': 'Xám Bạc',
  '#EC4899': 'Hồng Neon',
  '#06B6D4': 'Xanh Biển',
  '#FBBF24': 'Vàng Nắng',
  '#111827': 'Đen Nhám',
  '#374151': 'Carbon Đậm',
  '#1E293B': 'Xám Xanh CF',
  '#E11D48': 'Đỏ Hồng',
  '#2563EB': 'Xanh Cobalt',
  '#4B5563': 'Xám Kỹ Thuật',
  '#F8FAFC': 'Trắng Tuyết',
  '#18181B': 'Đen PA-CF',
  '#27272A': 'Than Chì',
  '#3F3F46': 'Xám Titan',
  '#6366F1': 'Tím Indigo',
  '#64748B': 'Xám Nhám',
  '#EAB308': 'Vàng Lụa',
};

export function getFilamentColorLabel(hex: string): string {
  return COLOR_NAME_MAP[hex.toUpperCase()] || hex.toUpperCase();
}

interface FilamentColorDropdownProps {
  colors: string[];
  value: string;
  onChange: (hex: string) => void;
  testId?: string;
}

/**
 * Compact single-cell filament color selector.
 * Clicking the swatch box opens a floating portal dropdown list of colors.
 */
export const FilamentColorDropdown: React.FC<FilamentColorDropdownProps> = ({
  colors,
  value,
  onChange,
  testId = 'filament-color-dropdown',
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 184,
  });

  const normalizedValue = (value || colors[0] || '#C2410C').toUpperCase();
  const activeLabel = getFilamentColorLabel(normalizedValue);

  const updateMenuPosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = Math.max(186, rect.width);
    const estHeight = Math.min(260, colors.length * 36 + 16);
    const openUp = rect.bottom + estHeight + 10 > window.innerHeight && rect.top > estHeight + 10;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    setMenuPos({
      top: openUp ? rect.top - estHeight - 6 : rect.bottom + 6,
      left,
      width: menuWidth,
    });
  };

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleScroll = () => updateMenuPosition();

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [open, colors.length]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        data-testid={`${testId}-trigger`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!open) updateMenuPosition();
          setOpen((v) => !v);
        }}
        className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl studio-pill-inactive hover:bg-[var(--btn-hover-bg)] text-[11px] font-semibold studio-text-primary transition-all cursor-pointer"
        title="Nhấn để chọn màu nhựa"
      >
        <span
          className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-black/20 dark:ring-white/25"
          style={{ backgroundColor: value }}
        />
        <span className="truncate max-w-[106px]">{activeLabel}</span>
        <IconChevronDown
          size={11}
          className={`studio-text-secondary transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            data-testid={`${testId}-menu`}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              zIndex: 9998,
            }}
            className="p-1.5 rounded-2xl glass-panel shadow-2xl max-h-64 overflow-y-auto space-y-0.5"
          >
            {colors.map((hex) => {
              const isSelected = hex.toUpperCase() === normalizedValue;
              return (
                <button
                  key={hex}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-testid={`${testId}-option-${hex.replace('#', '').toLowerCase()}`}
                  onClick={() => {
                    onChange(hex);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] transition-all cursor-pointer ${
                    isSelected
                      ? 'studio-pill-active font-bold'
                      : 'studio-pill-inactive font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-black/20 dark:ring-white/25"
                      style={{ backgroundColor: hex }}
                    />
                    <span className="truncate">{getFilamentColorLabel(hex)}</span>
                  </span>
                  <span className="text-[9px] font-mono opacity-65 shrink-0">{hex.toUpperCase()}</span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
