import { ChevronLeft, ChevronRight, Eraser, Highlighter, PenLine, Play, Square, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import CameraPanel from '../components/CameraPanel';
import { useAir } from '../features/gestures/useAir';
import { loadDeck, sampleDeck } from '../features/presentation/slides';
import { api } from '../services/api';
import type { Point } from '../types';

interface Mark { points: Point[]; highlight: boolean }

export default function Present() {
  const [slides, setSlides] = useState<string[]>(sampleDeck);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [mouseTool, setMouseTool] = useState<'pen' | 'highlight'>('pen');
  const [pointer, setPointer] = useState<Point | null>(null);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [external, setExternal] = useState(false);
  const [externalState, setExternalState] = useState({ enabled: false, reason: '' });
  const stage = useRef<HTMLDivElement>(null);
  const slideBox = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const marks = useRef<Mark[][]>([]);
  const current = useRef<Mark | null>(null);
  const [, setVersion] = useState(0);
  const redraw = () => setVersion((v) => v + 1);

  useEffect(() => {
    api<{ external_control: typeof externalState }>('/health').then((h) => setExternalState(h.external_control)).catch(() => undefined);
  }, []);

  const sendExternal = useCallback((command: string) => {
    if (external) api('/presentation/external', { body: { command } }).catch((e: Error) => setToast(e.message));
  }, [external]);

  const go = useCallback((delta: number) => {
    current.current = null;
    setIndex((i) => Math.max(0, Math.min(slides.length - 1, i + delta)));
    sendExternal(delta > 0 ? 'next' : 'previous');
  }, [slides.length, sendExternal]);

  const toggle = useCallback(async () => {
    const next = !playing;
    setPlaying(next);
    sendExternal(next ? 'start' : 'stop');
    // The slide fills the window either way; browsers only grant true full screen to a real click.
    if (next) await stage.current?.requestFullscreen().catch(() => undefined);
    else if (document.fullscreenElement) await document.exitFullscreen();
  }, [playing, sendExternal]);

  useEffect(() => {
    const full = () => !document.fullscreenElement && setPlaying(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
      if (e.key === 'Escape' && playing) void toggle();
      if (e.key === 'F5') {
        e.preventDefault();
        void toggle();
      }
    };
    document.addEventListener('fullscreenchange', full);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('fullscreenchange', full);
      window.removeEventListener('keydown', key);
    };
  }, [go, toggle, playing]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 1800);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Position inside the slide as 0..1. */
  const onSlide = ([x, y]: Point): Point => {
    const r = slideBox.current!.getBoundingClientRect();
    return [(x - r.left) / r.width, (y - r.top) / r.height];
  };
  const extend = (p: Point, highlight: boolean) => {
    if (!current.current) {
      current.current = { points: [p], highlight };
      (marks.current[index] ??= []).push(current.current);
    } else current.current.points.push(p);
    redraw();
  };
  const clearMarks = () => {
    marks.current[index] = [];
    current.current = null;
    redraw();
  };

  useAir(({ result, hand, screen }) => {
    for (const event of result.events) {
      // Swiping the hand leftwards pulls in the next slide, like a touch screen.
      if (event === 'swipe_left' || event === 'next_slide') { go(1); setToast('Next slide'); }
      else if (event === 'swipe_right' || event === 'prev_slide') { go(-1); setToast('Previous slide'); }
      else if (event === 'redo' || event === 'clear') { clearMarks(); setToast('Annotations cleared'); }
      else if (event === 'undo') { marks.current[index]?.pop(); current.current = null; redraw(); setToast('Removed last annotation'); }
    }
    if (!hand) {
      current.current = null;
      setPointer(null);
      return;
    }
    const p = onSlide(screen);
    const inside = p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1;
    setPointer(inside && (hand.action === 'navigate' || hand.action === 'draw') ? p : null);
    if (inside && (hand.action === 'draw' || hand.pinching)) extend(p, hand.pinching);
    else if (hand.action !== 'none') current.current = null;
  });

  const open = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const deck = await loadDeck([...files]);
      marks.current = [];
      current.current = null;
      setSlides(deck);
      setIndex(0);
    } catch (e) {
      setToast((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className="flex h-full max-lg:flex-col">
      <div ref={stage} data-air-surface className={`grid min-h-0 flex-1 place-items-center overflow-hidden bg-black p-4 ${playing ? 'fixed inset-0 z-40' : 'relative'}`} style={{ containerType: 'size' }}>
        <div ref={slideBox} className="relative aspect-video" style={{ width: 'min(100cqw, 177.78cqh)' }}>
          <img src={slides[index]} alt={`Slide ${index + 1}`} className="h-full w-full object-contain" draggable={false} />
          <svg
            ref={svg}
            viewBox="0 0 1600 900"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full touch-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              current.current = null;
              extend(onSlide([e.clientX, e.clientY]), mouseTool === 'highlight');
            }}
            onPointerMove={(e) => e.buttons && current.current && extend(onSlide([e.clientX, e.clientY]), current.current.highlight)}
            onPointerUp={() => (current.current = null)}
          >
            {(marks.current[index] ?? []).map((m, i) => (
              <polyline key={i} fill="none" strokeLinecap="round" strokeLinejoin="round"
                stroke={m.highlight ? '#fde047' : '#f43f5e'} strokeOpacity={m.highlight ? 0.4 : 1} strokeWidth={m.highlight ? 34 : 6}
                points={m.points.map(([x, y]) => `${x * 1600},${y * 900}`).join(' ')} />
            ))}
          </svg>
          {pointer && <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_14px_6px_#ef444488]" style={{ left: `${pointer[0] * 100}%`, top: `${pointer[1] * 100}%` }} />}
        </div>
        <span className="absolute bottom-2 right-3 text-xs tabular-nums text-soft" data-testid="slide-number">{index + 1} / {slides.length}</span>
        {playing && <button className="btn absolute right-3 top-3" onClick={() => void toggle()}><Square size={15} /> Stop slideshow</button>}
        {toast && <p role="status" className="glass absolute top-4 px-4 py-2 text-sm">{toast}</p>}
      </div>
      <aside className="w-full shrink-0 space-y-3 overflow-y-auto border-line bg-ink p-3 lg:w-76 lg:border-l">
        <CameraPanel />
        <div className="panel space-y-3 p-3 text-sm">
          <div className="grid grid-cols-3 gap-2">
            <button className="btn" aria-label="Previous slide" disabled={index === 0} onClick={() => go(-1)}><ChevronLeft size={17} /></button>
            <button className="btn btn-primary" onClick={() => void toggle()}>{playing ? <><Square size={15} /> Stop</> : <><Play size={15} /> Start</>}</button>
            <button className="btn" aria-label="Next slide" disabled={index >= slides.length - 1} onClick={() => go(1)}><ChevronRight size={17} /></button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button className={`btn ${mouseTool === 'pen' ? 'btn-on' : ''}`} onClick={() => setMouseTool('pen')}><PenLine size={15} /> Pen</button>
            <button className={`btn ${mouseTool === 'highlight' ? 'btn-on' : ''}`} onClick={() => setMouseTool('highlight')}><Highlighter size={15} /> Mark</button>
            <button className="btn" onClick={clearMarks}><Eraser size={15} /> Clear</button>
          </div>
          <label className="btn w-full"><Upload size={15} /> {busy ? 'Loading…' : 'Open slides'}
            <input type="file" hidden multiple accept=".pdf,.ppt,.pptx,.odp,image/*" onChange={(e) => { void open(e.target.files); e.target.value = ''; }} />
          </label>
          <p className="text-xs text-soft">PDF and images open directly. PowerPoint files need LibreOffice on this computer.</p>
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={external} disabled={!externalState.enabled} onChange={(e) => setExternal(e.target.checked)} />
            <span>Also press keys in other software (PowerPoint, Keynote). {!externalState.enabled && <em className="text-soft">{externalState.reason}</em>}</span>
          </label>
        </div>
      </aside>
    </div>
  );
}
