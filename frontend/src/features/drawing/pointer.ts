/**
 * One drawing interaction, fed by either the mouse or a tracked hand.
 * down(screenPoint) -> move -> up, converting into document coordinates.
 */
import { api } from '../../services/api';
import type { DrawObject, Point, ShapeObject, StrokeObject, ToolId } from '../../types';
import { bounds, enhance, hit, screenToDoc, shapeFromDrag, simplify, snapToGrid, translate } from './geometry';
import { findObject, uid, useDrawing } from './store';

export const GRID = 50;
const BRUSHES: ToolId[] = ['pencil', 'pen', 'marker', 'highlighter', 'spray', 'neon', 'eraser'];
const SHAPES: ToolId[] = ['line', 'arrow', 'rect', 'ellipse', 'triangle'];

export interface Live {
  object: DrawObject | null;
  layerId: string;
  guides: { x?: number; y?: number };
}
export const live: Live = { object: null, layerId: '', guides: {} };

let painter: () => void = () => {};
export const onRepaint = (fn: () => void) => {
  painter = fn;
};
export const repaint = () => painter();

type Mode =
  | { kind: 'stroke' }
  | { kind: 'shape'; start: Point; shape: ShapeObject['shape'] }
  | { kind: 'move'; original: DrawObject; start: Point }
  | { kind: 'pan'; last: Point };
let mode: Mode | null = null;

export const isDrawing = () => mode !== null;

function docPoint(screen: Point): Point {
  const { view, snap } = useDrawing.getState();
  const p = screenToDoc(screen, view);
  return snap ? snapToGrid(p, GRID / 2) : p;
}

export function pick(screen: Point): DrawObject | undefined {
  const { doc, view } = useDrawing.getState();
  const p = screenToDoc(screen, view);
  for (const layer of [...doc.layers].reverse()) {
    if (!layer.visible || layer.locked) continue;
    for (let i = layer.objects.length - 1; i >= 0; i--) {
      const o = layer.objects[i];
      const erasing = o.type === 'stroke' && o.brush === 'eraser';
      if (!erasing && hit(o, p, 10 / view.scale)) return o;
    }
  }
  return undefined;
}

export function down(screen: Point, tool: ToolId = useDrawing.getState().tool) {
  if (mode) up();
  const s = useDrawing.getState();
  if (tool === 'pan') {
    mode = { kind: 'pan', last: screen };
    return;
  }
  if (tool === 'select') {
    const object = pick(screen);
    s.set({ selectedId: object?.id ?? null });
    if (object) {
      mode = { kind: 'move', original: object, start: screenToDoc(screen, s.view) };
      live.object = null;
    }
    return;
  }
  const layer = s.doc.layers.find((l) => l.id === s.activeLayerId);
  if (!layer || layer.locked || !layer.visible) {
    s.set({ notice: 'The active layer is locked or hidden.' });
    return;
  }
  const p = docPoint(screen);
  const base = { id: uid(), color: s.color, opacity: s.opacity };
  live.layerId = layer.id;
  if (BRUSHES.includes(tool)) {
    mode = { kind: 'stroke' };
    live.object = { ...base, type: 'stroke', brush: tool as StrokeObject['brush'], size: s.size, points: [p] };
  } else if (SHAPES.includes(tool)) {
    mode = { kind: 'shape', start: p, shape: tool as ShapeObject['shape'] };
    live.object = null;
  }
  repaint();
}

export function move(screen: Point) {
  if (!mode) return;
  const s = useDrawing.getState();
  if (mode.kind === 'pan') {
    s.set({ view: { ...s.view, x: s.view.x + screen[0] - mode.last[0], y: s.view.y + screen[1] - mode.last[1] } });
    mode.last = screen;
    return;
  }
  if (mode.kind === 'stroke' && live.object?.type === 'stroke') {
    const p = docPoint(screen);
    const last = live.object.points[live.object.points.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.2 / s.view.scale) return;
    live.object.points.push(p);
  } else if (mode.kind === 'shape') {
    live.object = {
      id: live.object?.id ?? uid(), color: s.color, opacity: s.opacity, type: 'shape', size: s.size, fill: s.fill,
      ...shapeFromDrag(mode.shape, mode.start, docPoint(screen)),
    } as ShapeObject;
  } else if (mode.kind === 'move') {
    const p = screenToDoc(screen, s.view);
    let dx = p[0] - mode.start[0];
    let dy = p[1] - mode.start[1];
    const b = bounds(mode.original);
    // Alignment guides: snap the object's centre to the canvas centre lines.
    const near = 8 / s.view.scale;
    live.guides = {};
    if (Math.abs(b.x + b.w / 2 + dx - s.doc.width / 2) < near) {
      dx = s.doc.width / 2 - b.x - b.w / 2;
      live.guides.x = s.doc.width / 2;
    }
    if (Math.abs(b.y + b.h / 2 + dy - s.doc.height / 2) < near) {
      dy = s.doc.height / 2 - b.y - b.h / 2;
      live.guides.y = s.doc.height / 2;
    }
    live.object = translate(mode.original, dx, dy);
  }
  repaint();
}

export function up() {
  const finished = mode;
  const object = live.object;
  mode = null;
  live.object = null;
  live.guides = {};
  const s = useDrawing.getState();
  if (finished && object) {
    if (finished.kind === 'move') s.replace(object.id, object);
    else if (finished.kind === 'shape') s.add(object);
    else if (object.type === 'stroke') {
      const points = s.smoothing && object.points.length > 3 ? enhance(object.points, 0.8 / s.view.scale) : simplify(object.points, 0.3);
      const stroke = { ...object, points };
      if (s.add(stroke) && s.smartShapes && object.brush !== 'eraser') void autoShape(stroke, object.points);
    }
  }
  repaint();
}

/** Abandon the gesture without changing the document. */
export function cancel() {
  mode = null;
  live.object = null;
  live.guides = {};
  repaint();
}

export async function toShape(stroke: StrokeObject, points = stroke.points): Promise<boolean> {
  const { shape } = await api<{ shape: (Record<string, unknown> & { kind: string }) | null }>('/ai/shape', {
    body: { points },
  });
  if (!shape) return false;
  // Skip if the stroke was undone or changed while the request was in flight.
  if (findObject(useDrawing.getState().doc, stroke.id) !== stroke) return false;
  const { kind, ...g } = shape;
  const geometry =
    kind === 'line' || kind === 'arrow' ? { points: [g.start, g.end] }
    : kind === 'triangle' ? { points: g.points }
    : { cx: g.cx, cy: g.cy, w: g.w, h: g.h, angle: g.angle };
  const object = {
    id: stroke.id, color: stroke.color, opacity: stroke.opacity, type: 'shape', size: stroke.size,
    fill: false, shape: kind, ...geometry,
  } as ShapeObject;
  useDrawing.getState().replace(stroke.id, object);
  return true;
}

async function autoShape(stroke: StrokeObject, raw: Point[]) {
  try {
    await toShape(stroke, raw);
  } catch (e) {
    useDrawing.getState().set({ notice: `Shape recognition: ${(e as Error).message}` });
  }
}
