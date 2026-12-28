import { api } from '../../services/api';
import type { StrokeObject } from '../../types';
import { bounds, enhance } from './geometry';
import { toShape } from './pointer';
import { loadImage, renderDocument } from './render';
import { findObject, uid, useDrawing } from './store';

export async function saveProject(): Promise<void> {
  const s = useDrawing.getState();
  try {
    const thumbnail = (await renderDocument(s.doc, Math.min(1, 320 / s.doc.width))).toDataURL('image/jpeg', 0.7);
    const body = { name: s.name.trim() || 'Untitled artwork', document: s.doc, thumbnail };
    const saved = await api<{ id: number }>(s.projectId ? `/projects/${s.projectId}` : '/projects', {
      method: s.projectId ? 'PUT' : 'POST', body,
    });
    useDrawing.getState().set({ projectId: saved.id, dirty: useDrawing.getState().doc !== s.doc, notice: 'Project saved.' });
  } catch (e) {
    useDrawing.getState().set({ notice: `Save failed: ${(e as Error).message}` });
  }
}

export async function insertImage(src: string): Promise<void> {
  const img = await loadImage(src);
  const { doc, add, set } = useDrawing.getState();
  const k = Math.min(1, (doc.width * 0.6) / img.naturalWidth, (doc.height * 0.6) / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  const object = { id: uid(), type: 'image' as const, src, w, h, x: (doc.width - w) / 2, y: (doc.height - h) / 2, color: '#000000', opacity: 1 };
  if (add(object)) set({ selectedId: object.id, tool: 'select' });
}

const activeStrokes = () => {
  const { doc, activeLayerId, selectedId } = useDrawing.getState();
  const selected = findObject(doc, selectedId);
  if (selected) return selected.type === 'stroke' && selected.brush !== 'eraser' ? [selected] : [];
  const layer = doc.layers.find((l) => l.id === activeLayerId);
  if (!layer || layer.locked) return [];
  return layer.objects.filter((o): o is StrokeObject => o.type === 'stroke' && o.brush !== 'eraser');
};

export function smoothStrokes(): string {
  const strokes = activeStrokes();
  if (!strokes.length) return 'No strokes to smooth.';
  const ids = new Set(strokes.map((s) => s.id));
  const { doc, commit } = useDrawing.getState();
  commit({
    ...doc,
    layers: doc.layers.map((l) => ({
      ...l,
      objects: l.objects.map((o) => (o.type === 'stroke' && ids.has(o.id) ? { ...o, points: enhance(o.points, Math.max(3, o.size * 0.7)) } : o)),
    })),
  });
  return `Smoothed ${strokes.length} stroke(s). Undo to revert.`;
}

export async function correctShapes(): Promise<string> {
  const strokes = activeStrokes();
  let changed = 0;
  for (const stroke of strokes) if (await toShape(stroke)) changed += 1;
  return strokes.length ? `Converted ${changed} of ${strokes.length} stroke(s) to clean shapes.` : 'No strokes to correct.';
}

/** Strokes of the selection (or active layer) for the sketch classifier. */
export function sketchInput() {
  return activeStrokes().slice(-500).map((s) => s.points);
}

export const selectionBounds = () => {
  const { doc, selectedId } = useDrawing.getState();
  const o = findObject(doc, selectedId);
  return o ? bounds(o) : null;
};
