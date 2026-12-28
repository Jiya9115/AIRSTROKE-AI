/** Maps camera coordinates to the screen, and lets a pinch click ordinary buttons. */
import { useSettings } from '../../stores/settings';
import type { HandResult, Point } from '../../types';

/** The central part of the camera frame covers the whole target, so edges are reachable. */
export function toUnit([x, y]: Point): Point {
  const m = useSettings.getState().prefs.reach;
  const f = (v: number) => Math.min(1, Math.max(0, (v - m) / (1 - 2 * m)));
  return [f(x), f(y)];
}

export const toScreen = (p: Point): Point => {
  const [x, y] = toUnit(p);
  return [x * window.innerWidth, y * window.innerHeight];
};

/** The hand that controls the cursor: prefer one that is acting. */
export function primaryHand(hands: HandResult[]): HandResult | undefined {
  return hands.find((h) => h.pinching) ?? hands.find((h) => h.action === 'draw') ?? hands[0];
}

export function clickableAt([x, y]: Point): HTMLElement | null {
  const el = document.elementFromPoint(x, y);
  return (el?.closest('button, a, summary, [data-air-click]') as HTMLElement | null) ?? null;
}

export const PRETTY: Record<string, string> = {
  point: 'Index finger', peace: 'Two fingers', three: 'Three fingers', four: 'Four fingers',
  open_palm: 'Open palm', fist: 'Closed fist', pinch: 'Pinch', none: 'No gesture',
  draw: 'Draw', navigate: 'Move cursor', select: 'Select / grab', undo: 'Undo', redo: 'Redo',
  menu: 'Tool menu', pause: 'Pause', erase: 'Erase', clear: 'Clear', next_slide: 'Next slide',
  prev_slide: 'Previous slide',
};

export const pretty = (name: string) =>
  name.startsWith('custom:') ? name.slice(7) : (PRETTY[name] ?? name);
