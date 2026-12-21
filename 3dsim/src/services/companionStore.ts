/**
 * LAYMOR Chibi Companion Store
 * --------------------------------------------------------------------------
 * Event bus nhẹ (không thư viện ngoài) để mọi nơi trong 3DSim đẩy thông điệp
 * lên nhân vật AI Chibi nổi dưới dạng bong bóng chat.
 *
 *   companion.say({ level: 'warning', title: '...', text: '...', actions: [...] })
 *   companion.dismissByKeyPrefix('preflight:')
 *   companion.setBusy({ label: 'Đang cắt lớp', percent: 42 })
 *
 * UI đọc state qua hook `useCompanionState()` (useSyncExternalStore).
 */
import { useSyncExternalStore } from 'react';

export type ChibiMood = 'idle' | 'thinking' | 'happy' | 'worried' | 'alert';
export type CompanionBubbleLevel = 'info' | 'success' | 'warning' | 'critical';

export interface ICompanionAction {
  id: string;
  label: string;
  variant?: 'primary' | 'ghost';
  run: () => void;
  /** Mặc định true: bấm xong tự ẩn bong bóng */
  dismissOnRun?: boolean;
}

export interface ICompanionBubbleInput {
  /** Khóa chống trùng: bong bóng mới cùng key sẽ thay thế bong bóng cũ */
  key?: string;
  level?: CompanionBubbleLevel;
  title?: string;
  text: string;
  mood?: ChibiMood;
  actions?: ICompanionAction[];
  /** Tự ẩn sau ttlMs (mặc định: info/success 7s, warning/critical giữ lại tới khi người dùng đóng) */
  ttlMs?: number | null;
}

export interface ICompanionBubble extends ICompanionBubbleInput {
  id: string;
  level: CompanionBubbleLevel;
  createdAt: number;
}

export interface ICompanionBusy {
  label: string;
  percent: number | null;
}

export interface ICompanionState {
  bubbles: ICompanionBubble[];
  busy: ICompanionBusy | null;
  /** Số tín hiệu mới khi đang thu nhỏ nhân vật */
  unread: number;
  minimized: boolean;
}

const MAX_BUBBLES = 4;
const LEVEL_RANK: Record<CompanionBubbleLevel, number> = {
  critical: 3,
  warning: 2,
  success: 1,
  info: 0,
};

const MINIMIZED_STORAGE_KEY = 'laymor_chibi_minimized';

function readMinimized(): boolean {
  try {
    return localStorage.getItem(MINIMIZED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let state: ICompanionState = {
  bubbles: [],
  busy: null,
  unread: 0,
  minimized: typeof window !== 'undefined' ? readMinimized() : false,
};

const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let seq = 0;

function emit(next: ICompanionState) {
  state = next;
  listeners.forEach((l) => l());
}

function clearTimer(id: string) {
  const t = timers.get(id);
  if (t) {
    clearTimeout(t);
    timers.delete(id);
  }
}

function sortBubbles(list: ICompanionBubble[]): ICompanionBubble[] {
  // Mức độ nghiêm trọng cao hơn lên trên, cùng mức thì mới hơn lên trên
  return [...list].sort(
    (a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || b.createdAt - a.createdAt
  );
}

export const companion = {
  say(input: ICompanionBubbleInput): string {
    const level = input.level || 'info';
    const id = `cb-${Date.now()}-${++seq}`;
    const bubble: ICompanionBubble = { ...input, id, level, createdAt: Date.now() };

    let list = state.bubbles;
    if (input.key) {
      list.filter((b) => b.key === input.key).forEach((b) => clearTimer(b.id));
      list = list.filter((b) => b.key !== input.key);
    }
    list = sortBubbles([bubble, ...list]);
    // Cắt bớt bong bóng cũ, ít quan trọng nhất
    if (list.length > MAX_BUBBLES) {
      list.slice(MAX_BUBBLES).forEach((b) => clearTimer(b.id));
      list = list.slice(0, MAX_BUBBLES);
    }

    const ttl =
      input.ttlMs !== undefined
        ? input.ttlMs
        : level === 'info' || level === 'success'
          ? 7000
          : null;
    if (ttl && ttl > 0) {
      timers.set(
        id,
        setTimeout(() => companion.dismiss(id), ttl)
      );
    }

    emit({
      ...state,
      bubbles: list,
      unread: state.minimized ? state.unread + 1 : 0,
    });
    return id;
  },

  dismiss(id: string) {
    clearTimer(id);
    if (!state.bubbles.some((b) => b.id === id)) return;
    emit({ ...state, bubbles: state.bubbles.filter((b) => b.id !== id) });
  },

  dismissByKeyPrefix(prefix: string) {
    const toRemove = state.bubbles.filter((b) => b.key?.startsWith(prefix));
    if (toRemove.length === 0) return;
    toRemove.forEach((b) => clearTimer(b.id));
    emit({ ...state, bubbles: state.bubbles.filter((b) => !b.key?.startsWith(prefix)) });
  },

  clear() {
    state.bubbles.forEach((b) => clearTimer(b.id));
    emit({ ...state, bubbles: [] });
  },

  setBusy(busy: ICompanionBusy | null) {
    const prev = state.busy;
    if (
      prev === busy ||
      (prev && busy && prev.label === busy.label && prev.percent === busy.percent)
    ) {
      return;
    }
    emit({ ...state, busy });
  },

  setMinimized(minimized: boolean) {
    try {
      localStorage.setItem(MINIMIZED_STORAGE_KEY, minimized ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    emit({ ...state, minimized, unread: minimized ? state.unread : 0 });
  },

  getState(): ICompanionState {
    return state;
  },

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Biểu cảm tự suy ra từ trạng thái hiện tại */
export function deriveChibiMood(s: ICompanionState, extraThinking = false): ChibiMood {
  if (s.busy || extraThinking) return 'thinking';
  const top = s.bubbles[0];
  if (!top) return 'idle';
  if (top.mood) return top.mood;
  switch (top.level) {
    case 'critical':
      return 'alert';
    case 'warning':
      return 'worried';
    case 'success':
      return 'happy';
    default:
      return 'idle';
  }
}

export function useCompanionState(): ICompanionState {
  return useSyncExternalStore(companion.subscribe, companion.getState, companion.getState);
}
