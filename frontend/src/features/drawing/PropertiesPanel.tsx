import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, Minus, Plus, Trash2, Unlock } from 'lucide-react';
import { useState } from 'react';
import { hexToRgb, rgbToHex, suggestions, type Rgb } from './color';
import { scaleObject } from './geometry';
import { findObject, useDrawing } from './store';

const PALETTE = ['#111827', '#ffffff', '#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#2563eb', '#8b5cf6', '#ec4899'];

export default function PropertiesPanel() {
  const s = useDrawing();
  const [hexDraft, setHex] = useState<string | null>(null);
  const rgb = hexToRgb(s.color) ?? [0, 0, 0];
  const selected = findObject(s.doc, s.selectedId);

  const setColor = (color: string) => {
    s.set({ color });
    if (selected) s.replace(selected.id, { ...selected, color });
  };

  return (
    <div className="space-y-5 text-sm">
      <div className="space-y-2">
        <p className="label">Colour</p>
        <div className="flex gap-2">
          <input type="color" aria-label="Colour picker" value={s.color} onChange={(e) => s.set({ color: e.target.value })} className="h-9 w-11 cursor-pointer rounded bg-transparent" />
          <input
            aria-label="HEX colour" className="field font-mono" value={hexDraft ?? s.color}
            onChange={(e) => {
              setHex(e.target.value);
              const parsed = hexToRgb(e.target.value);
              if (parsed) setColor(rgbToHex(parsed));
            }}
            onBlur={() => setHex(null)}
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {['R', 'G', 'B'].map((c, i) => (
            <label key={c} className="flex items-center gap-1 text-xs text-soft">{c}
              <input type="number" min={0} max={255} className="field px-2" value={rgb[i]}
                onChange={(e) => setColor(rgbToHex(rgb.map((v, j) => (j === i ? Number(e.target.value) : v)) as Rgb))} />
            </label>
          ))}
        </div>
        <Swatches colors={PALETTE} onPick={setColor} />
        <details>
          <summary className="cursor-pointer text-xs text-soft">Suggested colours</summary>
          <div className="mt-2 space-y-2">
            {Object.entries(suggestions(s.color)).map(([name, colors]) => (
              <div key={name}><p className="mb-1 text-[11px] text-soft">{name}</p><Swatches colors={colors} onPick={setColor} /></div>
            ))}
          </div>
        </details>
      </div>

      <label className="block"><span className="label">Brush size · {s.size}px</span>
        <input type="range" min={1} max={60} value={s.size} onChange={(e) => s.set({ size: Number(e.target.value) })} />
      </label>
      <label className="block"><span className="label">Opacity · {Math.round(s.opacity * 100)}%</span>
        <input type="range" min={0.05} max={1} step={0.05} value={s.opacity} onChange={(e) => s.set({ opacity: Number(e.target.value) })} />
      </label>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
        {([['fill', 'Fill shapes'], ['smoothing', 'Smooth strokes'], ['snap', 'Snap to grid']] as const).map(([key, label]) => (
          <label key={key} className="flex items-center gap-1.5"><input type="checkbox" checked={s[key]} onChange={(e) => s.set({ [key]: e.target.checked })} />{label}</label>
        ))}
      </div>

      {selected && (
        <div className="space-y-2 rounded-xl border border-blue/40 p-2">
          <p className="label">Selected {selected.type}</p>
          <div className="flex gap-2">
            <button className="btn btn-icon" aria-label="Shrink selection" onClick={() => s.replace(selected.id, scaleObject(selected, 0.9))}><Minus size={15} /></button>
            <button className="btn btn-icon" aria-label="Enlarge selection" onClick={() => s.replace(selected.id, scaleObject(selected, 1.1))}><Plus size={15} /></button>
            <button className="btn flex-1" onClick={() => s.replace(selected.id, null)}><Trash2 size={15} /> Delete</button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="label">Layers</p>
          <button className="btn btn-icon" aria-label="Add layer" onClick={s.addLayer}><Plus size={15} /></button>
        </div>
        {[...s.doc.layers].reverse().map((layer) => (
          <div key={layer.id} className={`rounded-xl border p-2 ${layer.id === s.activeLayerId ? 'border-blue bg-blue/10' : 'border-line'}`}>
            <div className="flex items-center gap-1">
              <button aria-label={layer.visible ? 'Hide layer' : 'Show layer'} className="p-1 text-soft" onClick={() => s.patchLayer(layer.id, { visible: !layer.visible })}>
                {layer.visible ? <Eye size={15} /> : <EyeOff size={15} />}
              </button>
              <button aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'} className="p-1 text-soft" onClick={() => s.patchLayer(layer.id, { locked: !layer.locked })}>
                {layer.locked ? <Lock size={15} /> : <Unlock size={15} />}
              </button>
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => s.set({ activeLayerId: layer.id })}>
                {layer.name} <span className="text-xs text-soft">({layer.objects.length})</span>
              </button>
              <button aria-label="Move layer up" className="p-1 text-soft" onClick={() => s.moveLayer(layer.id, 1)}><ArrowUp size={14} /></button>
              <button aria-label="Move layer down" className="p-1 text-soft" onClick={() => s.moveLayer(layer.id, -1)}><ArrowDown size={14} /></button>
              <button aria-label="Delete layer" className="p-1 text-soft disabled:opacity-30" disabled={s.doc.layers.length < 2} onClick={() => s.removeLayer(layer.id)}><Trash2 size={14} /></button>
            </div>
            {layer.id === s.activeLayerId && (
              <input type="range" aria-label="Layer opacity" min={0} max={1} step={0.1} value={layer.opacity} onChange={(e) => s.patchLayer(layer.id, { opacity: Number(e.target.value) })} />
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <p className="label">Canvas</p>
        <div className="flex items-center gap-2">
          {(['width', 'height'] as const).map((key) => (
            <input key={`${key}${s.doc[key]}`} type="number" aria-label={`Canvas ${key}`} className="field" min={100} max={8000} defaultValue={s.doc[key]}
              onBlur={(e) => {
                const value = Math.min(8000, Math.max(100, Number(e.target.value) || s.doc[key]));
                e.target.value = String(value);
                if (value !== s.doc[key]) {
                  s.commit({ ...s.doc, [key]: value });
                  s.set({ fitRequest: s.fitRequest + 1 });
                }
              }} />
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs">Background
          <input type="color" value={s.doc.background} onChange={(e) => s.commit({ ...s.doc, background: e.target.value })} className="h-8 w-12 bg-transparent" />
        </label>
      </div>
    </div>
  );
}

function Swatches({ colors, onPick }: { colors: string[]; onPick: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c, i) => (
        <button key={`${c}${i}`} aria-label={`Use colour ${c}`} title={c} onClick={() => onPick(c)} className="h-6 w-6 rounded-md border border-white/20 transition hover:scale-110" style={{ background: c }} />
      ))}
    </div>
  );
}
