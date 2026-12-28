import { beforeEach, describe, expect, it } from 'vitest';
import type { DrawObject, Point } from '../../types';
import { hexToRgb, rgbToHex, suggestions } from './color';
import { toSvg } from './export';
import { bounds, docToScreen, hit, scaleObject, screenToDoc, simplify, transformAbout, translate } from './geometry';
import { newDoc, useDrawing } from './store';

const stroke = (points: Point[], brush = 'pen'): DrawObject => ({
  id: 's1', type: 'stroke', brush: brush as 'pen', color: '#ff0000', opacity: 1, size: 4, points,
});

describe('geometry', () => {
  const view = { scale: 2, x: 30, y: -10, rotation: 0.7 };

  it('round-trips screen and document coordinates', () => {
    const [x, y] = screenToDoc(docToScreen([12, 34], view), view);
    expect(x).toBeCloseTo(12);
    expect(y).toBeCloseTo(34);
  });

  it('keeps the anchor fixed while zooming and rotating', () => {
    const anchor = screenToDoc([200, 150], view);
    const next = transformAbout(view, [200, 150], 1.7, 0.3);
    const [x, y] = docToScreen(anchor, next);
    expect(x).toBeCloseTo(200);
    expect(y).toBeCloseTo(150);
  });

  it('hits, moves and scales objects', () => {
    const line = stroke([[0, 0], [100, 0]]);
    expect(hit(line, [50, 3], 2)).toBe(true);
    expect(hit(line, [50, 30], 2)).toBe(false);
    expect(bounds(translate(line, 10, 5)).x).toBe(8);
    expect(bounds(scaleObject(line, 2)).w).toBeCloseTo(208);
  });

  it('simplifies a long straight stroke to its end points', () => {
    const long = Array.from({ length: 5000 }, (_, i) => [i, 0] as Point);
    expect(simplify(long, 0.5)).toHaveLength(2);
  });
});

describe('document store', () => {
  beforeEach(() => useDrawing.getState().open(newDoc(), null, 'test'));
  const count = () => useDrawing.getState().doc.layers.flatMap((l) => l.objects).length;

  it('supports undo and redo', () => {
    useDrawing.getState().add(stroke([[0, 0]]));
    useDrawing.getState().undo();
    expect(count()).toBe(0);
    useDrawing.getState().redo();
    expect(count()).toBe(1);
  });

  it('refuses to draw on or erase a locked layer', () => {
    const s = useDrawing.getState();
    s.add(stroke([[0, 0]]));
    s.patchLayer(s.activeLayerId, { locked: true });
    expect(useDrawing.getState().add(stroke([[1, 1]]))).toBe(false);
    useDrawing.getState().clear();
    useDrawing.getState().replace('s1', null);
    expect(count()).toBe(1);
  });

  it('never removes the last layer', () => {
    useDrawing.getState().removeLayer(useDrawing.getState().activeLayerId);
    expect(useDrawing.getState().doc.layers).toHaveLength(1);
  });
});

describe('export and colour', () => {
  it('writes SVG with escaped text and an eraser mask', () => {
    const doc = newDoc(200, 100);
    doc.layers[0].objects = [
      stroke([[0, 0], [50, 50]]),
      { id: 't', type: 'text', x: 5, y: 5, text: '<a&b>', size: 20, color: '#000000', opacity: 1 },
      stroke([[10, 10], [20, 20]], 'eraser'),
    ];
    const svg = toSvg(doc);
    expect(svg).toContain('<mask id="erase-0-2"');
    expect(svg).not.toContain('<a&b>');
  });

  it('converts colours and suggests a complement', () => {
    expect(rgbToHex(hexToRgb('#3b82f6')!)).toBe('#3b82f6');
    expect(suggestions('#ff0000').Complementary[0]).toBe('#00ffff');
  });
});
