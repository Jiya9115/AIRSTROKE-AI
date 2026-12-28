import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import CameraPanel from '../components/CameraPanel';
import { PRETTY, pretty } from '../features/gestures/cursor';
import { useTracking } from '../services/tracking';
import { DEFAULT_PREFERENCES, useSettings } from '../stores/settings';
import type { GestureConfig } from '../types';

const ACTIONS = ['draw', 'navigate', 'undo', 'redo', 'menu', 'pause', 'erase', 'clear', 'next_slide', 'prev_slide', 'none'];
const HELP: Record<string, string> = {
  point: 'Index up', peace: 'Index and middle up', three: 'Index, middle and ring up', four: 'Four fingers, thumb tucked in',
  open_palm: 'All five spread (a fast sideways move is a swipe)', fist: 'All fingers curled',
};
const SLIDERS: [keyof GestureConfig, string, number, number, number, string][] = [
  ['smoothing', 'Smoothing', 0, 1, 0.05, 'Higher is steadier; lower is quicker.'],
  ['pinch_threshold', 'Pinch distance', 0.15, 0.7, 0.01, 'How close thumb and index must be.'],
  ['min_confidence', 'Gesture confidence', 0, 0.95, 0.05, 'Gestures below this are ignored.'],
  ['min_detection', 'Hand detection confidence', 0.3, 0.95, 0.05, 'Raise it if the background is mistaken for a hand.'],
  ['min_tracking', 'Tracking confidence', 0.3, 0.95, 0.05, 'Lower it if the hand is lost often.'],
  ['debounce_ms', 'Debounce (ms)', 0, 600, 10, 'How long a pose must last before it counts.'],
  ['hold_ms', 'Hold to trigger (ms)', 100, 2000, 50, 'For undo, redo, menu and clear.'],
  ['cooldown_ms', 'Cooldown (ms)', 100, 3000, 50, 'Pause after a one-time action.'],
  ['swipe_speed', 'Swipe speed', 0.4, 4, 0.1, 'Screen widths per second.'],
];
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];

export default function Gestures() {
  const { gestures, prefs, setGestures, setPrefs, error } = useSettings();
  const hand = useTracking((s) => s.result?.hands[0]);
  const [name, setName] = useState('');
  const [capture, setCapture] = useState<boolean[]>([false, true, false, false, true]);
  const cleanName = name.trim();
  const taken = gestures.custom.some((c) => c.name === cleanName);
  const all = [...Object.keys(HELP), ...gestures.custom.map((c) => `custom:${c.name}`)];
  const clashes = gestures.custom.filter((c, i) => gestures.custom.findIndex((d) => d.fingers.join() === c.fingers.join()) !== i);

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-5">
      <header><h1 className="text-2xl font-semibold">Gestures</h1><p className="text-sm text-soft">Changes apply immediately, including to a running camera.</p></header>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-5">
          <section className="panel divide-y divide-line">
            {all.map((g) => (
              <div key={g} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{pretty(g)}</p>
                  <p className="text-xs text-soft">{HELP[g] ?? FINGERS.filter((_, i) => gestures.custom.find((c) => `custom:${c.name}` === g)?.fingers[i]).join(', ')}</p>
                </div>
                <select aria-label={`Action for ${pretty(g)}`} className="field w-44" value={gestures.mapping[g] ?? 'none'} onChange={(e) => setGestures({ mapping: { ...gestures.mapping, [g]: e.target.value } })}>
                  {ACTIONS.map((a) => <option key={a} value={a}>{a === 'none' ? 'Do nothing' : PRETTY[a]}</option>)}
                </select>
                {g.startsWith('custom:') && <button className="btn btn-icon" aria-label={`Delete ${pretty(g)}`} onClick={() => { const mapping = { ...gestures.mapping }; delete mapping[g]; setGestures({ mapping, custom: gestures.custom.filter((c) => `custom:${c.name}` !== g) }); }}><Trash2 size={15} /></button>}
              </div>
            ))}
            <div className="p-3 text-xs text-soft">Fixed: <b>pinch</b> selects and grabs; pinching with both hands zooms and rotates.</div>
          </section>

          <section className="panel space-y-3 p-4">
            <h2 className="font-semibold">Custom gesture</h2>
            <p className="text-xs text-soft">Tick the raised fingers, or copy them from your hand. A custom pose takes priority over a built-in one.</p>
            <div className="flex flex-wrap gap-3 text-sm">
              {FINGERS.map((f, i) => <label key={f} className="flex items-center gap-1.5"><input type="checkbox" checked={capture[i]} onChange={(e) => setCapture(capture.map((v, j) => (j === i ? e.target.checked : v)))} />{f}</label>)}
            </div>
            <div className="flex flex-wrap gap-2">
              <input className="field w-44" placeholder="Name, e.g. Rock" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn" disabled={!hand} onClick={() => hand && setCapture(hand.fingers)}>Copy from my hand</button>
              <button className="btn btn-primary" disabled={!cleanName || taken || gestures.custom.length >= 12} onClick={() => { setGestures({ custom: [...gestures.custom, { name: cleanName, fingers: capture }] }); setName(''); }}><Plus size={15} /> Add</button>
            </div>
            {taken && <p className="text-xs text-amber-300">That name is already used.</p>}
            {clashes.length > 0 && <p className="text-xs text-amber-300">Two custom gestures share a finger pattern; only the first will be detected.</p>}
          </section>

          <section className="panel grid gap-4 p-4 sm:grid-cols-2">
            {SLIDERS.map(([key, label, min, max, step, help]) => (
              <label key={key} className="block text-sm"><span className="flex justify-between"><span>{label}</span><span className="tabular-nums text-soft">{gestures[key] as number}</span></span>
                <input type="range" min={min} max={max} step={step} value={gestures[key] as number} onChange={(e) => setGestures({ [key]: Number(e.target.value) })} />
                <span className="text-xs text-soft">{help}</span>
              </label>
            ))}
          </section>

          <section className="panel space-y-2 p-4">
            <h2 className="font-semibold">Keyboard shortcuts</h2>
            <p className="text-xs text-soft">Click a box and press the new key combination.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(prefs.shortcuts).map(([action, keys]) => (
                <label key={action} className="flex items-center justify-between gap-2 text-sm capitalize">{action}
                  <input readOnly className="field w-32 font-mono" value={keys} aria-label={`Shortcut for ${action}`}
                    onKeyDown={(e) => {
                      if (['Tab', 'Shift', 'Control', 'Meta', 'Alt'].includes(e.key)) return;
                      e.preventDefault();
                      const combo = `${e.ctrlKey || e.metaKey ? 'ctrl+' : ''}${e.shiftKey ? 'shift+' : ''}${e.key.toLowerCase()}`;
                      const clash = Object.entries(prefs.shortcuts).find(([a, k]) => a !== action && k === combo);
                      setPrefs({ shortcuts: { ...prefs.shortcuts, ...(clash ? { [clash[0]]: keys } : {}), [action]: combo } });
                    }} />
                </label>
              ))}
            </div>
            <button className="btn" onClick={() => setPrefs({ shortcuts: DEFAULT_PREFERENCES.shortcuts })}>Restore default shortcuts</button>
          </section>
        </div>
        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <CameraPanel />
          <p className="panel p-3 text-xs text-soft">Try each pose here and watch the detected name and confidence.</p>
        </div>
      </div>
    </div>
  );
}
