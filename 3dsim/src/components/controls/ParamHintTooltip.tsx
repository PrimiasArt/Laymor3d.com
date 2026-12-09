import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

interface ParamHintTooltipProps {
  hint: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  showIcon?: boolean;
  maxWidth?: number;
}

/**
 * Reusable portal-based hover tooltip that never clips inside overflow-y-auto sidebars.
 * Hovering or focusing the parameter label reveals its explanation smoothly.
 */
export const ParamHintTooltip: React.FC<ParamHintTooltipProps> = ({
  hint,
  children,
  className = '',
  showIcon = true,
  maxWidth = 250,
}) => {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'top' | 'bottom' }>({
    top: 0,
    left: 0,
    placement: 'top',
  });

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estHeight = 76;

    const placeBottom = rect.top < estHeight + 16 && rect.bottom + estHeight + 16 < vh;
    const rawLeft = rect.left + rect.width / 2;
    const half = maxWidth / 2;
    const clampedLeft = Math.max(half + 10, Math.min(vw - half - 10, rawLeft));

    setCoords({
      top: placeBottom ? rect.bottom + 8 : rect.top - 8,
      left: clampedLeft,
      placement: placeBottom ? 'bottom' : 'top',
    });
  }, [maxWidth]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const handleScroll = () => updatePosition();
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [open, updatePosition]);

  return (
    <>
      <span
        ref={triggerRef}
        tabIndex={0}
        onMouseEnter={() => {
          updatePosition();
          setOpen(true);
        }}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => {
          updatePosition();
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        className={`inline-flex items-center gap-1 cursor-help group/param-tip outline-none ${className}`}
        data-param-tooltip="true"
      >
        <span className="border-b border-dotted border-current/40 group-hover/param-tip:border-[var(--accent-primary,#1A75FF)] transition-colors">
          {children}
        </span>
        {showIcon && (
          <span
            aria-hidden="true"
            className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] font-bold leading-none bg-black/5 dark:bg-white/10 studio-text-secondary group-hover/param-tip:bg-[var(--accent-primary,#1A75FF)] group-hover/param-tip:text-white transition-colors shrink-0"
          >
            ?
          </span>
        )}
      </span>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            data-testid="param-hint-popover"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              maxWidth,
              transform:
                coords.placement === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
              zIndex: 9999,
            }}
            className="pointer-events-none px-2.5 py-2 rounded-xl bg-slate-900/95 dark:bg-slate-950/95 text-slate-100 text-[11px] leading-relaxed shadow-xl backdrop-blur-md border border-white/10"
          >
            {hint}
          </div>,
          document.body
        )}
    </>
  );
};
