/** The canvas viewport: painting, mouse/touch input, and hand-gesture input. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '../../types';
import { useAir } from '../gestures/useAir';
import { bounds, docToScreen, fitView, screenToDoc, transformAbout } from './geometry';
import { cancel, down, GRID, isDrawing, live, move, onRepaint, pick, up } from './pointer';
import { applyView, drawLayers, drawObject, onImageLoad } from './render';
import { findObject, uid, useDrawing } from './store';

export default function CanvasStage({ onMenu }: { onMenu: (at: Point) => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState<{ at: Point; screen: Point; value: string } | null>(null);
  const tool = useDrawing((s) => s.tool);
  const fitRequest = useDrawing((s) => s.fitRequest);
  const frame = useRef(0);
  const mouse = useRef(false);
  const air = useRef({ active: false, gesture: '', lastSeen: 0 });
  const buffers = useRef<{ base: HTMLCanvasElement; mix: HTMLCanvasElement; key: unknown[] } | null>(null);

  const paint = useCallback(() => {
    frame.current = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    const { doc, view, grid, selectedId } = useDrawing.getState();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Layers go to their own buffer first so the eraser never cuts through the paper.
    const cache = (buffers.current ??= { base: document.createElement('canvas'), mix: document.createElement('canvas'), key: [] });
    const moving = live.object && live.object.id === selectedId ? live.object : null;
    const top = [...doc.layers].reverse().find((l) => l.visible);
    const incoming = live.object && !moving ? live.object : null;
    // A new mark on the top layer can be painted over a cached image, so a full canvas stays fast.
    const overlay = incoming && live.layerId === top?.id && top.opacity === 1 && !(incoming.type === 'stroke' && incoming.brush === 'eraser');
    const key = [doc, view, canvas.width, canvas.height];
    if (overlay && key.some((v, i) => v !== cache.key[i])) {
      cache.base.width = canvas.width;
      cache.base.height = canvas.height;
      const base = cache.base.getContext('2d')!;
      applyView(base, view, dpr);
      drawLayers(base, doc.layers);
      cache.key = key;
    }
    const buffer = cache.mix;
    buffer.width = canvas.width;
    buffer.height = canvas.height;
    const b = buffer.getContext('2d')!;
    if (overlay) {
      b.drawImage(cache.base, 0, 0);
      applyView(b, view, dpr);
      drawObject(b, incoming);
    } else {
      applyView(b, view, dpr);
      const layers = moving
        ? doc.layers.map((l) => ({ ...l, objects: l.objects.map((o) => (o.id === moving.id ? moving : o)) }))
        : doc.layers;
      drawLayers(b, layers, incoming ? { layerId: live.layerId, object: incoming } : undefined);
    }

    applyView(ctx, view, dpr);
    ctx.shadowColor = '#0008';
    ctx.shadowBlur = 30;
    ctx.fillStyle = doc.background;
    ctx.fillRect(0, 0, doc.width, doc.height);
    ctx.shadowBlur = 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, doc.width, doc.height);
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(buffer, 0, 0);
    ctx.restore();

    applyView(ctx, view, dpr);
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    };
    if (grid) {
      ctx.beginPath();
      for (let x = GRID; x < doc.width; x += GRID) line(x, 0, x, doc.height);
      for (let y = GRID; y < doc.height; y += GRID) line(0, y, doc.width, y);
      ctx.strokeStyle = '#64748b40';
      ctx.lineWidth = 1 / view.scale;
      ctx.stroke();
    }
    ctx.beginPath();
    if (live.guides.x !== undefined) line(live.guides.x, 0, live.guides.x, doc.height);
    if (live.guides.y !== undefined) line(0, live.guides.y, doc.width, live.guides.y);
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 1.5 / view.scale;
    ctx.stroke();
    const selected = moving ?? findObject(doc, selectedId);
    if (selected) {
      const r = bounds(selected);
      ctx.setLineDash([6 / view.scale, 4 / view.scale]);
      ctx.strokeStyle = '#3b82f6';
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.setLineDash([]);
    }
  }, []);

  const schedule = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  }, [paint]);

  const fit = useCallback(() => {
    const box = boxRef.current;
    if (box) useDrawing.getState().set({ view: fitView(useDrawing.getState().doc, box.clientWidth, box.clientHeight) });
  }, []);

  useEffect(() => {
    onRepaint(schedule);
    onImageLoad(() => {
      if (buffers.current) buffers.current.key = [];
      schedule();
    });
    const unsubscribe = useDrawing.subscribe(schedule);
    let width = 0;
    const observer = new ResizeObserver(() => {
      const box = boxRef.current;
      const canvas = canvasRef.current;
      if (!box || !canvas) return; // a resize can be delivered after the page has closed
      const dpr = window.devicePixelRatio || 1;
      canvas.width = box.clientWidth * dpr;
      canvas.height = box.clientHeight * dpr;
      if (Math.abs(box.clientWidth - width) > 40) fit();
      width = box.clientWidth;
      schedule();
    });
    observer.observe(boxRef.current!);
    return () => {
      observer.disconnect();
      unsubscribe();
      cancel();
      onRepaint(() => {});
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [fit, schedule]);

  useEffect(() => fit(), [fitRequest, fit]);

  // Wheel needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const box = boxRef.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const { view, set } = useDrawing.getState();
      if (e.ctrlKey || e.metaKey || !e.shiftKey) {
        set({ view: transformAbout(view, [e.clientX - r.left, e.clientY - r.top], Math.exp(-e.deltaY * 0.0015)) });
      } else set({ view: { ...view, x: view.x - e.deltaY, y: view.y - e.deltaX } });
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, []);

  const local = ([x, y]: Point): Point => {
    const r = boxRef.current!.getBoundingClientRect();
    return [x - r.left, y - r.top];
  };

  const finishAir = () => {
    if (air.current.active) up();
    air.current.active = false;
  };

  useAir(({ result, hand, screen, onSurface }) => {
    const s = useDrawing.getState();
    for (const event of result.events) {
      if (event === 'undo') s.undo();
      else if (event === 'redo') s.redo();
      else if (event === 'clear') s.clear();
      else if (event === 'menu' && hand) onMenu(screen);
    }
    if (mouse.current) return;
    if (result.two_hand) {
      if (air.current.active) cancel(); // a second hand means zoom, not draw
      air.current.active = false;
      const { center, scale, rotate } = result.two_hand;
      const box = boxRef.current!;
      const at: Point = [center[0] * box.clientWidth, center[1] * box.clientHeight];
      if (scale !== 1 || rotate !== 0) s.set({ view: transformAbout(s.view, at, scale, rotate) });
      return;
    }
    if (result.hands.length === 2 && result.hands.every((h) => h.pinching)) return;
    const now = performance.now();
    if (!hand) {
      // Survive a few dropped detections before lifting the pen.
      if (air.current.active && now - air.current.lastSeen > 250) finishAir();
      return;
    }
    air.current.lastSeen = now;
    const wantsInk = hand.action === 'draw' || hand.action === 'erase' || hand.pinching;
    if (air.current.active) {
      if (hand.gesture !== air.current.gesture) finishAir();
      else if (wantsInk) move(local(screen));
      if (air.current.active) return; // mid-transition frames add nothing
    }
    if (!wantsInk || !onSurface) return;
    const at = local(screen);
    const brushTool = ['select', 'pan', 'text'].includes(s.tool) ? 'pen' : s.tool;
    down(at, hand.pinching ? (pick(at) ? 'select' : 'pan') : hand.action === 'erase' ? 'eraser' : brushTool);
    air.current = { active: isDrawing(), gesture: hand.gesture, lastSeen: now };
  });

  const commitText = () => {
    if (text?.value.trim()) {
      const s = useDrawing.getState();
      s.add({ id: uid(), type: 'text', x: text.at[0], y: text.at[1], text: text.value, size: Math.max(16, s.size * 6), color: s.color, opacity: s.opacity });
    }
    setText(null);
  };

  return (
    <div ref={boxRef} data-air-surface className="grid-bg relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-label="Drawing canvas"
        className="absolute inset-0 h-full w-full touch-none"
        style={{ cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair' }}
        onPointerDown={(e) => {
          const at = local([e.clientX, e.clientY]);
          if (tool === 'text' && e.button === 0) {
            e.preventDefault();
            if (text) return commitText();
            return setText({ at: screenToDoc(at, useDrawing.getState().view), screen: at, value: '' });
          }
          finishAir();
          mouse.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          down(at, e.button === 1 ? 'pan' : tool);
        }}
        onPointerMove={(e) => mouse.current && move(local([e.clientX, e.clientY]))}
        onPointerUp={() => {
          mouse.current = false;
          up();
        }}
        onPointerCancel={() => {
          mouse.current = false;
          cancel();
        }}
      />
      {text && (
        <textarea
          autoFocus
          aria-label="Text to insert"
          className="field absolute w-64"
          style={{ left: docToScreen(text.at, useDrawing.getState().view)[0], top: text.screen[1] }}
          placeholder="Type, then press Enter"
          value={text.value}
          onChange={(e) => setText({ ...text, value: e.target.value })}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setText(null);
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              commitText();
            }
          }}
        />
      )}
    </div>
  );
}
