export type Point = [number, number];

export type BrushKind = 'pencil' | 'pen' | 'marker' | 'highlighter' | 'spray' | 'neon' | 'eraser';
export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle';
export type ToolId = BrushKind | ShapeKind | 'select' | 'text' | 'pan';

interface Base {
  id: string;
  color: string;
  opacity: number;
}

export interface StrokeObject extends Base {
  type: 'stroke';
  brush: BrushKind;
  size: number;
  points: Point[];
}

/** Lines and arrows use two points; every other shape uses its box or vertices. */
export type ShapeObject = Base & { type: 'shape'; size: number; fill: boolean } & (
    | { shape: 'line' | 'arrow'; points: [Point, Point] }
    | { shape: 'triangle'; points: [Point, Point, Point] }
    | { shape: 'rect' | 'ellipse'; cx: number; cy: number; w: number; h: number; angle: number }
  );

export interface TextObject extends Base {
  type: 'text';
  x: number;
  y: number;
  text: string;
  size: number;
}

export interface ImageObject extends Base {
  type: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  src: string;
}

export type DrawObject = StrokeObject | ShapeObject | TextObject | ImageObject;

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  objects: DrawObject[];
}

export interface Doc {
  width: number;
  height: number;
  background: string;
  layers: Layer[];
}

export interface HandResult {
  id: string;
  handedness: string;
  gesture: string;
  action: string;
  confidence: number;
  fingers: boolean[];
  orientation: number;
  velocity: Point;
  hold_progress: number;
  cursor: Point;
  pinching: boolean;
  landmarks: Point[];
}

export interface TrackingResult {
  type: 'result';
  hands: HandResult[];
  events: string[];
  two_hand: { scale: number; rotate: number; center: Point } | null;
  processing_ms: number;
}

export interface GestureConfig {
  mapping: Record<string, string>;
  custom: { name: string; fingers: boolean[] }[];
  min_detection: number;
  min_tracking: number;
  min_confidence: number;
  debounce_ms: number;
  hold_ms: number;
  cooldown_ms: number;
  pinch_threshold: number;
  smoothing: number;
  swipe_speed: number;
}
