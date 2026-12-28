import type { Doc, DrawObject, Point, ShapeObject } from '../../types';

export interface View {
  scale: number;
  x: number;
  y: number;
  rotation: number;
}

export function docToScreen([px, py]: Point, v: View): Point {
  const c = Math.cos(v.rotation) * v.scale;
  const s = Math.sin(v.rotation) * v.scale;
  return [px * c - py * s + v.x, px * s + py * c + v.y];
}

export function screenToDoc([sx, sy]: Point, v: View): Point {
  const c = Math.cos(v.rotation) / v.scale;
  const s = Math.sin(v.rotation) / v.scale;
  const dx = sx - v.x;
  const dy = sy - v.y;
  return [dx * c + dy * s, -dx * s + dy * c];
}

/** Zoom and rotate about a fixed screen point, so what is under it stays put. */
export function transformAbout(v: View, center: Point, factor: number, turn = 0): View {
  const anchor = screenToDoc(center, v);
  const scale = Math.min(12, Math.max(0.05, v.scale * factor));
  const rotation = v.rotation + turn;
  const moved = docToScreen(anchor, { scale, rotation, x: 0, y: 0 });
  return { scale, rotation, x: center[0] - moved[0], y: center[1] - moved[1] };
}

export function fitView(doc: Doc, width: number, height: number): View {
  const scale = Math.min((width - 48) / doc.width, (height - 48) / doc.height);
  return { scale, rotation: 0, x: (width - doc.width * scale) / 2, y: (height - doc.height * scale) / 2 };
}

export function segmentDistance([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

export function outline(shape: ShapeObject): Point[] {
  switch (shape.shape) {
    case 'line':
    case 'arrow':
      return shape.points;
    case 'triangle':
      return [...shape.points, shape.points[0]];
    default: {
      const { cx, cy, w, h, angle } = shape;
      const local: Point[] =
        shape.shape === 'rect'
          ? [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]]
          : Array.from({ length: 49 }, (_, i) => {
              const a = (i / 48) * Math.PI * 2;
              return [(Math.cos(a) * w) / 2, (Math.sin(a) * h) / 2] as Point;
            });
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      return local.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
    }
  }
}

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

function boundsOf(points: Point[], pad = 0): Bounds {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

export function bounds(o: DrawObject): Bounds {
  if (o.type === 'stroke') return boundsOf(o.points, o.size / 2);
  if (o.type === 'shape') return boundsOf(outline(o), o.size / 2);
  if (o.type === 'image') return { x: o.x, y: o.y, w: o.w, h: o.h };
  const lines = o.text.split('\n');
  return { x: o.x, y: o.y, w: Math.max(...lines.map((l) => l.length)) * o.size * 0.56, h: lines.length * o.size * 1.25 };
}

export function hit(o: DrawObject, p: Point, tolerance: number): boolean {
  const b = bounds(o);
  const inside = (pad: number) =>
    p[0] >= b.x - pad && p[0] <= b.x + b.w + pad && p[1] >= b.y - pad && p[1] <= b.y + b.h + pad;
  if (!inside(tolerance)) return false;
  if (o.type === 'text' || o.type === 'image' || (o.type === 'shape' && o.fill)) return true;
  const points = o.type === 'stroke' ? o.points : outline(o);
  const reach = o.size / 2 + tolerance;
  if (points.length === 1) return Math.hypot(p[0] - points[0][0], p[1] - points[0][1]) <= reach;
  return points.some((q, i) => i > 0 && segmentDistance(p, points[i - 1], q) <= reach);
}

/** Apply a point mapping (translate or uniform scale) to any object. */
export function mapObject(o: DrawObject, f: (p: Point) => Point, factor = 1): DrawObject {
  switch (o.type) {
    case 'stroke':
      return { ...o, points: o.points.map(f), size: o.size * factor };
    case 'text': {
      const [x, y] = f([o.x, o.y]);
      return { ...o, x, y, size: o.size * factor };
    }
    case 'image': {
      const [x, y] = f([o.x, o.y]);
      return { ...o, x, y, w: o.w * factor, h: o.h * factor };
    }
    case 'shape': {
      if (o.shape === 'rect' || o.shape === 'ellipse') {
        const [cx, cy] = f([o.cx, o.cy]);
        return { ...o, cx, cy, w: o.w * factor, h: o.h * factor, size: o.size * factor };
      }
      const points = (o as { points: Point[] }).points.map(f);
      return { ...o, points, size: o.size * factor } as ShapeObject;
    }
  }
}

export const translate = (o: DrawObject, dx: number, dy: number) => mapObject(o, ([x, y]) => [x + dx, y + dy]);

export function scaleObject(o: DrawObject, factor: number): DrawObject {
  const b = bounds(o);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return mapObject(o, ([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor], factor);
}

/** Ramer-Douglas-Peucker: drop points that do not change the line's shape. */
export function simplify(points: Point[], epsilon: number): Point[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = 0;
    let index = 0;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(points[i], points[a], points[b]);
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (worst > epsilon) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Chaikin corner cutting; end points are preserved. */
export function chaikin(points: Point[], rounds: number): Point[] {
  let p = points;
  for (let r = 0; r < rounds && p.length > 2; r++) {
    const next: Point[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i];
      const [bx, by] = p[i + 1];
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    next.push(p[p.length - 1]);
    p = next;
  }
  return p;
}

export const enhance = (points: Point[], tolerance = 2.5): Point[] => chaikin(simplify(points, tolerance), 3);

export function snapToGrid([x, y]: Point, grid: number): Point {
  return [Math.round(x / grid) * grid, Math.round(y / grid) * grid];
}

export function shapeFromDrag(kind: ShapeObject['shape'], a: Point, b: Point) {
  if (kind === 'line' || kind === 'arrow') return { shape: kind, points: [a, b] as [Point, Point] };
  if (kind === 'triangle') {
    const points: [Point, Point, Point] = [[(a[0] + b[0]) / 2, a[1]], [b[0], b[1]], [a[0], b[1]]];
    return { shape: kind, points };
  }
  return {
    shape: kind, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2,
    w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]), angle: 0,
  };
}
