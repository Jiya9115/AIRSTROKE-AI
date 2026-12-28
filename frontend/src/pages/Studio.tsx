import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight, Brush, Circle, Download, Eraser, FilePlus2, Grid3x3, Hand, Highlighter, ImagePlus, Maximize, Minus,
  MousePointer2, PanelRight, PenLine, Pencil, Redo2, RotateCcw, Save, SprayCan, Square, Trash2, Triangle, Type, Undo2, X, Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import CameraPanel from '../components/CameraPanel';
import { insertImage, saveProject } from '../features/drawing/actions';
import AiPanel from '../features/drawing/AiPanel';
import CanvasStage from '../features/drawing/CanvasStage';
import { exportDocument, type ExportFormat } from '../features/drawing/export';
import PropertiesPanel from '../features/drawing/PropertiesPanel';
import { newDoc, useDrawing } from '../features/drawing/store';
import type { Point, ToolId } from '../types';

export const TOOLS: [ToolId, typeof Brush, string][] = [
  ['select', MousePointer2, 'Select'], ['pan', Hand, 'Pan'], ['pencil', Pencil, 'Pencil'], ['pen', PenLine, 'Pen'],
  ['marker', Brush, 'Marker'], ['highlighter', Highlighter, 'Highlighter'], ['spray', SprayCan, 'Spray'], ['neon', Zap, 'Neon'],
  ['eraser', Eraser, 'Eraser'], ['line', Minus, 'Line'], ['arrow', ArrowUpRight, 'Arrow'], ['rect', Square, 'Rectangle'],
  ['ellipse', Circle, 'Ellipse'], ['triangle', Triangle, 'Triangle'], ['text', Type, 'Text'],
];

export default function Studio() {
  const s = useDrawing();
  const [tab, setTab] = useState<'properties' | 'ai'>('properties');
  const [panel, setPanel] = useState(() => window.innerWidth >= 1024);
  const [menu, setMenu] = useState<Point | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!s.notice) return;
    const timer = setTimeout(() => useDrawing.getState().set({ notice: '' }), 3500);
    return () => clearTimeout(timer);
  }, [s.notice]);

  const exportAs = (format: ExportFormat) =>
    exportDocument(s.doc, format, s.name).catch((e: Error) => s.set({ notice: `Export failed: ${e.message}` }));

  const newCanvas = () => {
    if (s.dirty && !window.confirm('Discard unsaved changes and start a new canvas?')) return;
    s.open(newDoc(), null, 'Untitled artwork');
  };

  const importFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 8_000_000) return s.set({ notice: 'Choose an image smaller than 8 MB.' });
    const reader = new FileReader();
    reader.onload = () => insertImage(reader.result as string).catch((e: Error) => s.set({ notice: e.message }));
    reader.readAsDataURL(f);
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <input aria-label="Project name" className="field w-44 font-medium" value={s.name} maxLength={120} onChange={(e) => s.set({ name: e.target.value, dirty: true })} />
        <span className="text-xs text-soft">{s.dirty ? 'Unsaved' : 'Saved'}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button className="btn btn-icon" aria-label="Undo" title="Undo" disabled={!s.past.length} onClick={s.undo}><Undo2 size={17} /></button>
          <button className="btn btn-icon" aria-label="Redo" title="Redo" disabled={!s.future.length} onClick={s.redo}><Redo2 size={17} /></button>
          <button className={`btn btn-icon ${s.grid ? 'btn-on' : ''}`} aria-label="Toggle grid" title="Grid" onClick={() => s.set({ grid: !s.grid })}><Grid3x3 size={17} /></button>
          <button className="btn btn-icon" aria-label="Fit to screen" title="Fit to screen" onClick={() => s.set({ fitRequest: s.fitRequest + 1 })}><Maximize size={17} /></button>
          {s.view.rotation !== 0 && <button className="btn btn-icon" aria-label="Reset rotation" title="Reset rotation" onClick={() => s.set({ fitRequest: s.fitRequest + 1 })}><RotateCcw size={17} /></button>}
          <span className="w-12 text-center text-xs tabular-nums text-soft">{Math.round(s.view.scale * 100)}%</span>
          <button className="btn btn-icon" aria-label="New canvas" title="New canvas" onClick={newCanvas}><FilePlus2 size={17} /></button>
          <button className="btn btn-icon" aria-label="Import image" title="Import image" onClick={() => file.current?.click()}><ImagePlus size={17} /></button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn btn-icon" aria-label="Clear canvas" title="Clear unlocked layers (undoable)" onClick={s.clear}><Trash2 size={17} /></button>
          <button className="btn" onClick={() => void saveProject()}><Save size={16} /> Save</button>
          <details className="relative">
            <summary className="btn btn-primary list-none"><Download size={16} /> Export</summary>
            <div className="glass absolute right-0 z-20 mt-2 grid w-32 gap-1 p-2">
              {(['png', 'jpg', 'svg', 'pdf'] as ExportFormat[]).map((f) => (
                <button key={f} className="btn uppercase" onClick={(e) => { void exportAs(f); e.currentTarget.closest('details')!.open = false; }}>{f}</button>
              ))}
            </div>
          </details>
          <button className="btn btn-icon" aria-label="Toggle side panel" onClick={() => setPanel(!panel)}><PanelRight size={17} /></button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <aside aria-label="Drawing tools" className="flex w-13 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-line bg-surface py-2">
          {TOOLS.map(([id, Icon, label]) => (
            <button key={id} aria-label={label} aria-pressed={s.tool === id} title={label} className={`btn btn-icon shrink-0 ${s.tool === id ? 'btn-on' : 'border-transparent bg-transparent'}`} onClick={() => s.set({ tool: id })}>
              <Icon size={18} />
            </button>
          ))}
        </aside>

        <div className="relative min-w-0 flex-1">
          <CanvasStage onMenu={setMenu} />
          <AnimatePresence>
            {s.notice && (
              <motion.p role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 text-sm">
                {s.notice}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {panel && (
          <aside className="flex w-76 shrink-0 flex-col gap-3 overflow-y-auto *:shrink-0 border-l border-line bg-ink p-3 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-10">
            <CameraPanel />
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
              {(['properties', 'ai'] as const).map((t) => (
                <button key={t} className={`rounded-lg py-1.5 text-sm ${tab === t ? 'bg-raised font-semibold' : 'text-soft'}`} onClick={() => setTab(t)}>
                  {t === 'ai' ? 'AI assist' : 'Properties'}
                </button>
              ))}
            </div>
            <div className="panel p-3">
              <div hidden={tab !== 'properties'}><PropertiesPanel /></div>
              <div hidden={tab !== 'ai'}><AiPanel /></div>
            </div>
          </aside>
        )}
      </div>

      {menu && (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
          className="glass fixed z-30 w-72 p-3"
          style={{ left: Math.max(8, Math.min(window.innerWidth - 296, menu[0] - 144)), top: Math.max(8, Math.min(window.innerHeight - 330, menu[1] - 60)) }}
        >
          <div className="mb-2 flex items-center justify-between"><p className="label">Pinch to choose</p><button className="btn btn-icon" aria-label="Close menu" onClick={() => setMenu(null)}><X size={15} /></button></div>
          <div className="grid grid-cols-5 gap-2">
            {TOOLS.filter(([id]) => !['select', 'pan', 'text'].includes(id)).map(([id, Icon, label]) => (
              <button key={id} aria-label={label} title={label} className={`btn h-11 p-0 ${s.tool === id ? 'btn-on' : ''}`} onClick={() => { s.set({ tool: id }); setMenu(null); }}><Icon size={20} /></button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2">
            {['#111827', '#ef4444', '#eab308', '#22c55e', '#2563eb', '#8b5cf6'].map((c) => (
              <button key={c} aria-label={`Use colour ${c}`} className="h-9 rounded-lg border border-white/20" style={{ background: c }} onClick={() => { s.set({ color: c }); setMenu(null); }} />
            ))}
          </div>
        </motion.div>
      )}
    </div>
  );
}
