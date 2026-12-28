import { create } from 'zustand';

export type Primitive = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus';

export interface SceneObject {
  id: string;
  kind: Primitive;
  color: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
}

const make = (kind: Primitive, x: number, color: string): SceneObject => ({
  id: Math.random().toString(36).slice(2, 9), kind, color, position: [x, 0, 0], rotation: [0.3, 0.5, 0], scale: 1,
});

const initial = () => [make('box', -2.4, '#3b82f6'), make('sphere', 0, '#8b5cf6'), make('torus', 2.4, '#22d3ee')];

interface SceneState {
  objects: SceneObject[];
  selected: string | null;
  orthographic: boolean;
  add: (kind: Primitive) => void;
  update: (id: string, patch: Partial<SceneObject>) => void;
  remove: (id: string) => void;
  resetSelected: () => void;
  resetScene: () => void;
  select: (id: string | null) => void;
  toggleProjection: () => void;
}

export const useScene = create<SceneState>((set, get) => ({
  objects: initial(),
  selected: null,
  orthographic: false,
  add: (kind) => {
    const object = make(kind, ((get().objects.length % 5) - 2) * 1.3, '#f59e0b');
    object.position[1] = 1.6;
    set({ objects: [...get().objects, object], selected: object.id });
  },
  update: (id, patch) => set({ objects: get().objects.map((o) => (o.id === id ? { ...o, ...patch } : o)) }),
  remove: (id) => set({ objects: get().objects.filter((o) => o.id !== id), selected: null }),
  resetSelected: () => {
    const id = get().selected;
    if (id) get().update(id, { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 });
  },
  resetScene: () => set({ objects: initial(), selected: null }),
  select: (selected) => set({ selected }),
  toggleProjection: () => set({ orthographic: !get().orthographic }),
}));
