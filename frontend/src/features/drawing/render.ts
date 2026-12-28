import type { Doc, DrawObject, Layer, Point, ShapeObject, StrokeObject } from '../../types';
import { outline, type View } from './geometry';

const images = new Map<string, HTMLImageElement>();
let onImage: () => void = () => {};
export const onImageLoad = (fn: () => void) => {
  onImage = fn;
};

export function loadImage(src: string): Promise<HTMLImageElement> {
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    images.set(src, img);
    img.addEventListener('load', () => onImage());
  }
  if (img.complete && img.naturalWidth) return Promise.resolve(img);
  return new Promise((resolve, reject) => {
    img!.addEventListener('load', () => resolve(img!), { once: true });
    img!.addEventListener('error', () => reject(new Error('Image could not be loaded')), { once: true });
  });
}

/** Small deterministic generator, so spray dots do not move on each repaint. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export function sprayDots(o: StrokeObject): Point[] {
  const random = seeded(o.id);
  const dots: Point[] = [];
  const radius = o.size * 1.6;
  // Spray along the whole path, not only at the sampled points, so fast movement leaves no gaps.
  const step = Math.max(2, o.size / 2);
  const path: Point[] = o.points.slice(0, 1);
  for (let i = 1; i < o.points.length; i++) {
    const [ax, ay] = o.points[i - 1];
    const [bx, by] = o.points[i];
    const parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= parts; k++) path.push([ax + ((bx - ax) * k) / parts, ay + ((by - ay) * k) / parts]);
  }
  for (const [x, y] of path) {
    for (let i = 0; i < 12; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * radius;
      dots.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
  }
  return dots;
}

/** Outline of a pressure-like pen stroke: thinner where the hand moved fast. */
export function penOutline(points: Point[], size: number): Point[] {
  const left: Point[] = [];
  const right: Point[] = [];
  let width = size;
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const speed = Math.hypot(b[0] - a[0], b[1] - a[1]);
    width += (size * Math.max(0.35, 1.15 - speed / (size * 8)) - width) * 0.3;
    const length = speed || 1;
    const nx = (-(b[1] - a[1]) / length) * (width / 2);
    const ny = ((b[0] - a[0]) / length) * (width / 2);
    left.push([p[0] + nx, p[1] + ny]);
    right.push([p[0] - nx, p[1] - ny]);
  });
  return [...left, ...right.reverse()];
}

function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  if (points.length === 1) ctx.lineTo(points[0][0] + 0.01, points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
}

function drawStroke(ctx: CanvasRenderingContext2D, o: StrokeObject) {
  if (!o.points.length) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = o.size;
  switch (o.brush) {
    case 'eraser':
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      ctx.lineWidth = o.size * 3;
      break;
    case 'pen': {
      const shape = penOutline(o.points, o.size);
      trace(ctx, shape);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(o.points[0][0], o.points[0][1], o.size / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'pencil': {
      const random = seeded(o.id);
      ctx.lineWidth = Math.max(1, o.size * 0.45);
      ctx.globalAlpha = o.opacity * 0.6;
      for (let pass = 0; pass < 2; pass++) {
        const j = o.size * 0.18;
        trace(ctx, o.points.map(([x, y]) => [x + (random() - 0.5) * j, y + (random() - 0.5) * j]));
        ctx.stroke();
      }
      return;
    }
    case 'marker':
      ctx.lineCap = 'square';
      ctx.lineJoin = 'bevel';
      ctx.lineWidth = o.size * 1.7;
      break;
    case 'highlighter':
      ctx.lineCap = 'butt';
      ctx.lineWidth = o.size * 3;
      ctx.globalAlpha = o.opacity * 0.38;
      break;
    case 'spray': {
      const r = Math.max(0.9, o.size / 7);
      ctx.beginPath();
      for (const [x, y] of sprayDots(o)) ctx.rect(x - r, y - r, r * 2, r * 2);
      ctx.fill();
      return;
    }
    case 'neon': {
      const m = ctx.getTransform();
      ctx.shadowColor = o.color;
      ctx.shadowBlur = o.size * 1.8 * Math.hypot(m.a, m.b); // blur is in device pixels
      trace(ctx, o.points);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, o.size * 0.35);
      break;
    }
  }
  trace(ctx, o.points);
  ctx.stroke();
}

function drawShape(ctx: CanvasRenderingContext2D, o: ShapeObject) {
  ctx.lineWidth = o.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const points = outline(o);
  trace(ctx, points);
  if (o.fill && o.shape !== 'line' && o.shape !== 'arrow') ctx.fill();
  ctx.stroke();
  if (o.shape === 'arrow') {
    trace(ctx, arrowHead(o.points[0], o.points[1], o.size));
    ctx.stroke();
  }
}

export function arrowHead([ax, ay]: Point, [bx, by]: Point, size: number): Point[] {
  const angle = Math.atan2(by - ay, bx - ax);
  const length = Math.min(Math.hypot(bx - ax, by - ay) * 0.4, 14 + size * 2.5);
  const at = (d: number): Point => [bx - length * Math.cos(angle + d), by - length * Math.sin(angle + d)];
  return [at(0.5), [bx, by], at(-0.5)];
}

export function drawObject(ctx: CanvasRenderingContext2D, o: DrawObject) {
  ctx.save();
  ctx.globalAlpha = o.opacity;
  ctx.strokeStyle = o.color;
  ctx.fillStyle = o.color;
  if (o.type === 'stroke') drawStroke(ctx, o);
  else if (o.type === 'shape') drawShape(ctx, o);
  else if (o.type === 'text') {
    ctx.font = `${o.size}px Inter, system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    o.text.split('\n').forEach((line, i) => ctx.fillText(line, o.x, o.y + i * o.size * 1.25));
  } else {
    const img = images.get(o.src);
    if (img?.complete && img.naturalWidth) ctx.drawImage(img, o.x, o.y, o.w, o.h);
    else void loadImage(o.src).catch(() => undefined);
  }
  ctx.restore();
}

let scratch: HTMLCanvasElement | null = null;

/**
 * Paint visible layers. A layer is composited through an off-screen buffer only when it
 * needs isolation (eraser strokes or layer opacity).
 */
export function drawLayers(ctx: CanvasRenderingContext2D, layers: Layer[], extra?: { layerId: string; object: DrawObject }) {
  for (const layer of layers) {
    if (!layer.visible) continue;
    const objects = extra?.layerId === layer.id ? [...layer.objects, extra.object] : layer.objects;
    const isolate = layer.opacity < 1 || objects.some((o) => o.type === 'stroke' && o.brush === 'eraser');
    if (!isolate) {
      objects.forEach((o) => drawObject(ctx, o));
      continue;
    }
    scratch ??= document.createElement('canvas');
    scratch.width = ctx.canvas.width;
    scratch.height = ctx.canvas.height;
    const off = scratch.getContext('2d')!;
    off.setTransform(ctx.getTransform());
    objects.forEach((o) => drawObject(off, o));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = layer.opacity;
    ctx.drawImage(scratch, 0, 0);
    ctx.restore();
  }
}

export function applyView(ctx: CanvasRenderingContext2D, v: View, dpr: number) {
  const c = Math.cos(v.rotation) * v.scale * dpr;
  const s = Math.sin(v.rotation) * v.scale * dpr;
  ctx.setTransform(c, s, -s, c, v.x * dpr, v.y * dpr);
}

/** Render the whole document at its own size, for export and thumbnails. */
export async function renderDocument(doc: Doc, scale = 1, background = true): Promise<HTMLCanvasElement> {
  const sources = doc.layers.flatMap((l) => l.objects.flatMap((o) => (o.type === 'image' ? [o.src] : [])));
  await Promise.all(sources.map(loadImage));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(doc.width * scale);
  canvas.height = Math.round(doc.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawLayers(ctx, doc.layers);
  if (background) {
    // Painted underneath afterwards so eraser strokes reveal the background, not holes.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = doc.background;
    ctx.fillRect(0, 0, doc.width, doc.height);
  }
  return canvas;
}
