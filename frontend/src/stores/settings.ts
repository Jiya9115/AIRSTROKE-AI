import { create } from 'zustand';
import { api } from '../services/api';
import type { GestureConfig } from '../types';

export const DEFAULT_GESTURES: GestureConfig = {
  mapping: { point: 'draw', peace: 'navigate', three: 'undo', four: 'redo', open_palm: 'menu', fist: 'pause' },
  custom: [],
  min_detection: 0.6,
  min_tracking: 0.5,
  min_confidence: 0.55,
  debounce_ms: 90,
  hold_ms: 500,
  cooldown_ms: 800,
  pinch_threshold: 0.32,
  smoothing: 0.5,
  swipe_speed: 1.1,
};

export interface Preferences {
  width: number;
  height: number;
  fps: number;
  deviceId: string;
  reach: number; // margin of the camera frame that maps to the screen edge
  showSkeleton: boolean;
  shortcuts: Record<string, string>;
}

export const DEFAULT_PREFERENCES: Preferences = {
  width: 640,
  height: 360,
  fps: 30,
  deviceId: '',
  reach: 0.14,
  showSkeleton: true,
  shortcuts: {
    undo: 'ctrl+z', redo: 'ctrl+y', delete: 'delete', pen: 'p', eraser: 'e', select: 'v',
    text: 't', grid: 'g', save: 'ctrl+s', fit: '0', camera: 'c',
  },
};

interface SettingsState {
  gestures: GestureConfig;
  prefs: Preferences;
  error: string;
  load: () => Promise<void>;
  setGestures: (patch: Partial<GestureConfig>) => void;
  setPrefs: (patch: Partial<Preferences>) => void;
  reset: () => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

function persist(get: () => SettingsState, set: (p: Partial<SettingsState>) => void) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const { gestures, prefs } = get();
    try {
      await api('/preferences/app', { method: 'PUT', body: { value: { gestures, prefs } } });
      set({ error: '' });
    } catch (e) {
      set({ error: `Settings not saved: ${(e as Error).message}` });
    }
  }, 400);
}

export const useSettings = create<SettingsState>((set, get) => ({
  gestures: DEFAULT_GESTURES,
  prefs: DEFAULT_PREFERENCES,
  error: '',
  load: async () => {
    try {
      const { value } = await api<{ value: { gestures?: Partial<GestureConfig>; prefs?: Partial<Preferences> } | null }>(
        '/preferences/app',
      );
      if (value) {
        set({
          gestures: { ...DEFAULT_GESTURES, ...value.gestures },
          prefs: {
            ...DEFAULT_PREFERENCES,
            ...value.prefs,
            shortcuts: { ...DEFAULT_PREFERENCES.shortcuts, ...value.prefs?.shortcuts },
          },
        });
      }
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
  setGestures: (patch) => {
    set({ gestures: { ...get().gestures, ...patch } });
    persist(get, set);
  },
  setPrefs: (patch) => {
    set({ prefs: { ...get().prefs, ...patch } });
    persist(get, set);
  },
  reset: () => {
    set({ gestures: DEFAULT_GESTURES, prefs: DEFAULT_PREFERENCES });
    persist(get, set);
  },
}));
