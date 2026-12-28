/** Document state with snapshot undo/redo. Unchanged layers are shared between snapshots. */
import { create } from 'zustand';
import type { Doc, DrawObject, Layer, ToolId } from '../../types';
import type { View } from './geometry';

export const uid = () => Math.random().toString(36).slice(2, 10);
const HISTORY = 200;

export const newLayer = (name: string): Layer => ({
  id: uid(), name, visible: true, locked: false, opacity: 1, objects: [],
});

export const newDoc = (width = 1600, height = 1000, background = '#ffffff'): Doc => ({
  width, height, background, layers: [newLayer('Layer 1')],
});

interface DrawingState {
  doc: Doc;
  past: Doc[];
  future: Doc[];
  activeLayerId: string;
  selectedId: string | null;
  view: View;
  fitRequest: number;
  tool: ToolId;
  color: string;
  size: number;
  opacity: number;
  fill: boolean;
  grid: boolean;
  snap: boolean;
  smartShapes: boolean;
  smoothing: boolean;
  projectId: number | null;
  name: string;
  dirty: boolean;
  notice: string;
  set: (patch: Partial<DrawingState>) => void;
  commit: (doc: Doc) => void;
  undo: () => void;
  redo: () => void;
  add: (object: DrawObject) => boolean;
  replace: (id: string, object: DrawObject | null) => void;
  addLayer: () => void;
  removeLayer: (id: string) => void;
  moveLayer: (id: string, delta: number) => void;
  patchLayer: (id: string, patch: Partial<Layer>) => void;
  clear: () => void;
  open: (doc: Doc, projectId: number | null, name: string) => void;
}

const first = newDoc();

export const useDrawing = create<DrawingState>((set, get) => ({
  doc: first,
  past: [],
  future: [],
  activeLayerId: first.layers[0].id,
  selectedId: null,
  view: { scale: 0.6, x: 0, y: 0, rotation: 0 },
  fitRequest: 0,
  tool: 'pen',
  color: '#2563eb',
  size: 6,
  opacity: 1,
  fill: false,
  grid: false,
  snap: false,
  smartShapes: false,
  smoothing: true,
  projectId: null,
  name: 'Untitled artwork',
  dirty: false,
  notice: '',

  set: (patch) => set(patch),
  commit: (doc) => {
    const { doc: previous, past } = get();
    set({ doc, past: [...past.slice(1 - HISTORY), previous], future: [], dirty: true });
  },
  undo: () => {
    const { past, future, doc } = get();
    const previous = past[past.length - 1];
    if (previous) set({ doc: previous, past: past.slice(0, -1), future: [doc, ...future], selectedId: null, dirty: true });
    fixActive(get, set);
  },
  redo: () => {
    const { past, future, doc } = get();
    const next = future[0];
    if (next) set({ doc: next, past: [...past, doc], future: future.slice(1), selectedId: null, dirty: true });
    fixActive(get, set);
  },
  add: (object) => {
    const { doc, activeLayerId } = get();
    const layer = doc.layers.find((l) => l.id === activeLayerId);
    if (!layer || layer.locked || !layer.visible) {
      set({ notice: 'The active layer is locked or hidden.' });
      return false;
    }
    get().commit({
      ...doc,
      layers: doc.layers.map((l) => (l === layer ? { ...l, objects: [...l.objects, object] } : l)),
    });
    return true;
  },
  replace: (id, object) => {
    const { doc } = get();
    get().commit({
      ...doc,
      layers: doc.layers.map((l) =>
        l.locked || !l.objects.some((o) => o.id === id)
          ? l
          : { ...l, objects: l.objects.flatMap((o) => (o.id !== id ? [o] : object ? [object] : [])) },
      ),
    });
    if (!object) set({ selectedId: null });
  },
  addLayer: () => {
    const { doc } = get();
    const layer = newLayer(`Layer ${doc.layers.length + 1}`);
    get().commit({ ...doc, layers: [...doc.layers, layer] });
    set({ activeLayerId: layer.id });
  },
  removeLayer: (id) => {
    const { doc } = get();
    if (doc.layers.length < 2) return;
    get().commit({ ...doc, layers: doc.layers.filter((l) => l.id !== id) });
    fixActive(get, set);
  },
  moveLayer: (id, delta) => {
    const { doc } = get();
    const from = doc.layers.findIndex((l) => l.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= doc.layers.length) return;
    const layers = [...doc.layers];
    [layers[from], layers[to]] = [layers[to], layers[from]];
    get().commit({ ...doc, layers });
  },
  patchLayer: (id, patch) => {
    const { doc } = get();
    get().commit({ ...doc, layers: doc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  },
  clear: () => {
    const { doc } = get();
    get().commit({ ...doc, layers: doc.layers.map((l) => (l.locked ? l : { ...l, objects: [] })) });
    set({ selectedId: null });
  },
  open: (doc, projectId, name) =>
    set({
      doc, projectId, name, past: [], future: [], selectedId: null, dirty: false,
      activeLayerId: doc.layers[doc.layers.length - 1].id, fitRequest: get().fitRequest + 1,
    }),
}));

function fixActive(get: () => DrawingState, set: (p: Partial<DrawingState>) => void) {
  const { doc, activeLayerId } = get();
  if (!doc.layers.some((l) => l.id === activeLayerId)) set({ activeLayerId: doc.layers[doc.layers.length - 1].id });
}

export const findObject = (doc: Doc, id: string | null) =>
  id ? doc.layers.flatMap((l) => l.objects).find((o) => o.id === id) : undefined;
