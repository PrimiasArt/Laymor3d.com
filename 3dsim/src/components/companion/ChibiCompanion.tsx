import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Bot,
  FileText,
  Loader2,
  LogIn,
  Minus,
  Send,
  Sparkles,
  Wand2,
  X,
} from '@/components/icons/MinimalIcons';
import type { IConsultChatMessage, ISimulationProfile } from '@/types/simulator';
import { consultChatWithGeminiAI } from '@/services/geminiSupportService';
import {
  companion,
  deriveChibiMood,
  useCompanionState,
  type ChibiMood,
  type CompanionBubbleLevel,
  type ICompanionBubble,
} from '@/services/companionStore';

const MOODS: ChibiMood[] = ['idle', 'thinking', 'happy', 'worried', 'alert'];
const chibiSrc = (mood: ChibiMood) => `${import.meta.env.BASE_URL}chibi/chibi_${mood}.png`;

const QUICK_PROMPTS = [
  'Mẫu này có cần support không?',
  'In sao cho mịn, không lộ vân lớp?',
  'Giảm thời gian in mà vẫn chắc?',
  'Chống kéo tơ (stringing) thế nào?',
];

const LEVEL_STYLE: Record<CompanionBubbleLevel, { bar: string; title: string }> = {
  critical: { bar: 'bg-rose-500', title: 'text-rose-600 dark:text-rose-400' },
  warning: { bar: 'bg-amber-500', title: 'text-amber-600 dark:text-amber-400' },
  success: { bar: 'bg-emerald-500', title: 'text-emerald-600 dark:text-emerald-400' },
  info: { bar: 'bg-[var(--accent-primary)]', title: 'text-[var(--accent-primary)]' },
};

const POSITION_STORAGE_KEY = 'laymor_chibi_offset';

/** Render **đậm** và xuống dòng, không cần thư viện markdown */
function renderRichText(text: string): React.ReactNode {
  return text.split('\n').map((line, li) => (
    <React.Fragment key={li}>
      {li > 0 && <br />}
      {line.split(/(\*\*[^*]+\*\*)/g).map((part, pi) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={pi} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <React.Fragment key={pi}>{part}</React.Fragment>
        )
      )}
    </React.Fragment>
  ));
}

function nowTime() {
  return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

interface ChibiCompanionProps {
  modelName: string;
  geometry: THREE.BufferGeometry;
  profile: ISimulationProfile;
  isAuthenticated: boolean;
  userDisplayName?: string;
  onRequireLogin: () => void;
  onApplyPatch: (patch: Partial<ISimulationProfile>, summary?: string) => void;
  onOpenFullAdvisor: () => void;
  onOpenReport: () => void;
  /** Tăng giá trị để mở khung chat từ bên ngoài (VD: nút "Tư Vấn AI" trên header) */
  chatOpenSignal?: number;
}

export function ChibiCompanion({
  modelName,
  geometry,
  profile,
  isAuthenticated,
  userDisplayName,
  onRequireLogin,
  onApplyPatch,
  onOpenFullAdvisor,
  onOpenReport,
  chatOpenSignal = 0,
}: ChibiCompanionProps) {
  const cs = useCompanionState();
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [messages, setMessages] = useState<IConsultChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const mood = deriveChibiMood(cs, isChatLoading);

  // ---- Kéo thả vị trí nhân vật (lưu offset so với góc dưới phải) ----
  const [offset, setOffset] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = localStorage.getItem(POSITION_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.x === 'number' && typeof p.y === 'number') return p;
      }
    } catch {
      // ignore
    }
    return { x: 0, y: 0 };
  });
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(
    null
  );

  const clampOffset = useCallback((x: number, y: number) => {
    const maxX = Math.max(0, window.innerWidth - 120);
    const maxY = Math.max(0, window.innerHeight - 200);
    return { x: Math.min(maxX, Math.max(0, x)), y: Math.min(maxY, Math.max(-60, y)) };
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: offset.x, oy: offset.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    setOffset(clampOffset(d.ox - dx, d.oy - dy));
  };
  const handlePointerUp = (e: React.PointerEvent, onClick: () => void) => {
    const d = dragRef.current;
    dragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!d) return;
    if (d.moved) {
      try {
        localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(offset));
      } catch {
        // ignore
      }
    } else {
      onClick();
    }
  };

  useEffect(() => {
    const onResize = () => setOffset((o) => clampOffset(o.x, o.y));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [clampOffset]);

  // Preload toàn bộ biểu cảm để đổi mood không bị nháy
  useEffect(() => {
    MOODS.forEach((m) => {
      const img = new Image();
      img.src = chibiSrc(m);
    });
  }, []);

  // ---- Chat ----
  const openChat = useCallback(() => {
    companion.setMinimized(false);
    setIsChatOpen(true);
  }, []);

  useEffect(() => {
    if (chatOpenSignal > 0) openChat();
  }, [chatOpenSignal, openChat]);

  useEffect(() => {
    if (!isChatOpen || messages.length > 0) return;
    setMessages([
      {
        id: 'chibi-welcome',
        role: 'assistant',
        timestamp: nowTime(),
        source: 'LAYMOR Chibi',
        content: `Chào ${userDisplayName ? `**${userDisplayName}**` : 'bạn'}! Mình là **Chibi LAYMOR** 👋\nMình đang xem mẫu **"${modelName}"** cùng bạn. Cứ hỏi mình về support, chất lượng bề mặt, tốc độ hay lỗi in nhé!`,
      },
    ]);
  }, [isChatOpen, messages.length, modelName, userDisplayName]);

  useEffect(() => {
    if (isChatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isChatLoading, isChatOpen]);

  useEffect(() => {
    if (isChatOpen && isAuthenticated) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isChatOpen, isAuthenticated]);

  const handleSend = async (override?: string) => {
    const q = (override ?? input).trim();
    if (!q || isChatLoading) return;
    if (!isAuthenticated) {
      onRequireLogin();
      return;
    }
    const userMsg: IConsultChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: nowTime(),
    };
    const history = [...messages, userMsg];
    setMessages(history);
    if (!override) setInput('');
    setIsChatLoading(true);
    try {
      const reply = await consultChatWithGeminiAI(q, history, modelName, geometry, profile, 'balanced');
      setMessages((prev) => [...prev, { ...reply, timestamp: reply.timestamp || nowTime() }]);
    } catch (err) {
      console.error('[Chibi] chat error', err);
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          timestamp: nowTime(),
          content:
            'Ui, mình đang bị mất kết nối với máy chủ AI 😥 Bạn thử lại sau ít phút, hoặc mở **Bảng chuyên gia** để xem phân tích chi tiết nhé.',
        },
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  // ---- Render helpers ----
  const avatar = (size: number, extraClass = '') =>
    imageBroken ? (
      <div
        className={`flex items-center justify-center rounded-full bg-[var(--accent-primary)] text-white shadow-lg ${extraClass}`}
        style={{ width: size * 0.72, height: size * 0.72 }}
      >
        <Bot className="w-1/2 h-1/2" />
      </div>
    ) : (
      <img
        src={chibiSrc(mood)}
        alt="Chibi LAYMOR"
        draggable={false}
        onError={() => setImageBroken(true)}
        className={`select-none pointer-events-none drop-shadow-[0_6px_14px_rgba(15,23,42,0.28)] ${extraClass}`}
        style={{ width: size, height: size, objectFit: 'contain' }}
      />
    );

  const visibleBubbles = useMemo(() => cs.bubbles.slice(0, 3), [cs.bubbles]);
  const hiddenCount = cs.bubbles.length - visibleBubbles.length;

  const containerStyle: React.CSSProperties = {
    // Chừa chỗ cho thanh tua lớp dọc bên phải viewport (~56px)
    right: 64 + offset.x,
    bottom: 72 + offset.y,
  };

  // ---- Thu nhỏ ----
  if (cs.minimized && !isChatOpen) {
    return (
      <div className="fixed z-[45]" style={containerStyle}>
        <button
          type="button"
          title="Mở Chibi LAYMOR"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => handlePointerUp(e, () => companion.setMinimized(false))}
          className="relative w-14 h-14 rounded-full bg-[var(--bg-popover)] border border-[var(--border-hairline)] shadow-[var(--shadow-popover)] flex items-center justify-center overflow-hidden hover:scale-105 transition-transform touch-none"
        >
          {avatar(64, 'translate-y-2')}
          {cs.unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
              {cs.unread > 9 ? '9+' : cs.unread}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed z-[45] flex flex-col items-end gap-2 pointer-events-none"
      style={containerStyle}
    >
      {/* ===== Khung chat ===== */}
      {isChatOpen && (
        <div className="chibi-pop pointer-events-auto w-[min(360px,calc(100vw-32px))] h-[min(480px,calc(100dvh-260px))] flex flex-col rounded-2xl bg-[var(--bg-popover)] border border-[var(--border-hairline)] shadow-[var(--shadow-popover)] overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--border-hairline)]">
            <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-semibold leading-tight">Chibi LAYMOR</div>
              <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                Trợ lý AI tư vấn in 3D • {modelName}
              </div>
            </div>
            <button
              type="button"
              title="Mở bảng chuyên gia AI đầy đủ"
              onClick={onOpenFullAdvisor}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Wand2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="Đóng khung chat"
              onClick={() => setIsChatOpen(false)}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 select-text">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[var(--accent-primary)] text-white rounded-br-md'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] rounded-bl-md'
                  }`}
                >
                  {renderRichText(m.content)}
                  {m.role === 'assistant' && m.suggestedPatch && Object.keys(m.suggestedPatch).length > 0 && (
                    <button
                      type="button"
                      onClick={() => onApplyPatch(m.suggestedPatch!, m.patchSummary)}
                      className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-[11.5px] font-semibold py-1.5"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Áp dụng thông số gợi ý
                    </button>
                  )}
                  {m.role === 'assistant' && m.patchSummary && (
                    <div className="mt-1 text-[10.5px] text-[var(--text-muted)]">{m.patchSummary}</div>
                  )}
                </div>
              </div>
            ))}
            {isChatLoading && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md bg-[var(--bg-subtle)] px-3 py-2 flex items-center gap-1">
                  <span className="chibi-dot" />
                  <span className="chibi-dot" style={{ animationDelay: '0.15s' }} />
                  <span className="chibi-dot" style={{ animationDelay: '0.3s' }} />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {isAuthenticated ? (
            <div className="border-t border-[var(--border-hairline)] p-2 space-y-2">
              {messages.length <= 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSend(q)}
                      disabled={isChatLoading}
                      className="text-[11px] px-2 py-1 rounded-full border border-[var(--border-strong)] text-[var(--accent-primary)] hover:bg-[var(--accent-gold-bg)] disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-1.5">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="Hỏi Chibi về mẫu in này..."
                  className="flex-1 resize-none max-h-24 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 py-2 text-[12.5px] outline-none focus:border-[var(--accent-primary)]"
                />
                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={!input.trim() || isChatLoading}
                  title="Gửi"
                  className="h-9 w-9 shrink-0 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white flex items-center justify-center disabled:opacity-40"
                >
                  {isChatLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ) : (
            <div className="border-t border-[var(--border-hairline)] p-3">
              <button
                type="button"
                onClick={onRequireLogin}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-[12.5px] font-semibold py-2"
              >
                <LogIn className="w-4 h-4" />
                Đăng nhập để chat với Chibi
              </button>
              <p className="mt-1.5 text-center text-[10.5px] text-[var(--text-muted)]">
                Cảnh báo lỗi in vẫn hiện miễn phí kể cả khi chưa đăng nhập.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ===== Bong bóng thông báo (ẩn khi đang mở chat) ===== */}
      {!isChatOpen && (
        <div className="flex flex-col items-end gap-2 w-[min(320px,calc(100vw-32px))]">
          {visibleBubbles.map((b) => (
            <CompanionBubbleCard key={b.id} bubble={b} />
          ))}
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={onOpenReport}
              className="pointer-events-auto text-[11px] px-2.5 py-1 rounded-full bg-[var(--bg-popover)] border border-[var(--border-hairline)] shadow-[var(--shadow-panel)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)]"
            >
              +{hiddenCount} thông báo khác
            </button>
          )}
          {cs.busy && (
            <div className="chibi-pop pointer-events-auto rounded-2xl rounded-br-md bg-[var(--bg-popover)] border border-[var(--border-hairline)] shadow-[var(--shadow-panel)] px-3 py-2 text-[12px] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
              <span className="truncate max-w-[220px]">{cs.busy.label}</span>
              {cs.busy.percent !== null && (
                <span className="font-semibold text-[var(--accent-primary)]">{Math.round(cs.busy.percent)}%</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===== Nhân vật ===== */}
      <div className="group relative pointer-events-auto flex items-end gap-1">
        <div className="flex flex-col gap-1 mb-3 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity chibi-tools">
          <button
            type="button"
            title="Xem báo cáo chi tiết"
            onClick={onOpenReport}
            className="w-7 h-7 rounded-full bg-[var(--bg-popover)] border border-[var(--border-hairline)] shadow-[var(--shadow-panel)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
          >
            <FileText className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Thu nhỏ Chibi"
            onClick={() => {
              setIsChatOpen(false);
              companion.setMinimized(true);
            }}
            className="w-7 h-7 rounded-full bg-[var(--bg-popover)] border border-[var(--border-hairline)] shadow-[var(--shadow-panel)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>
        <button
          type="button"
          title={isChatOpen ? 'Đóng chat' : 'Chat với Chibi LAYMOR (kéo để di chuyển)'}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => handlePointerUp(e, () => (isChatOpen ? setIsChatOpen(false) : openChat()))}
          className={`chibi-avatar chibi-mood-${mood} relative touch-none cursor-grab active:cursor-grabbing`}
        >
          {avatar(104)}
        </button>
      </div>
    </div>
  );
}

function CompanionBubbleCard({ bubble }: { bubble: ICompanionBubble }) {
  const style = LEVEL_STYLE[bubble.level];
  return (
    <div className="chibi-pop pointer-events-auto relative w-full rounded-2xl rounded-br-md bg-[var(--bg-popover)] border border-[var(--border-hairline)] shadow-[var(--shadow-popover)] overflow-hidden">
      <span className={`absolute left-0 top-0 bottom-0 w-1 ${style.bar}`} />
      <div className="pl-3.5 pr-2 py-2.5">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            {bubble.title && (
              <div className={`text-[12.5px] font-semibold leading-snug ${style.title}`}>{bubble.title}</div>
            )}
            <div className="text-[12px] leading-relaxed text-[var(--text-secondary)] select-text">
              {renderRichText(bubble.text)}
            </div>
          </div>
          <button
            type="button"
            title="Ẩn"
            onClick={() => companion.dismiss(bubble.id)}
            className="p-1 -mt-0.5 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        {bubble.actions && bubble.actions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {bubble.actions.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  a.run();
                  if (a.dismissOnRun !== false) companion.dismiss(bubble.id);
                }}
                className={
                  a.variant === 'primary'
                    ? 'text-[11.5px] font-semibold px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white'
                    : 'text-[11.5px] px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
