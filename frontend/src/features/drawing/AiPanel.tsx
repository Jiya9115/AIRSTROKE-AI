import { Loader2, Search, Shapes, Sparkles, Wand2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { correctShapes, insertImage, sketchInput, smoothStrokes } from './actions';
import { useDrawing } from './store';

interface Found { id: string; preview: string; url: string; credit: string }

export default function AiPanel() {
  const smartShapes = useDrawing((s) => s.smartShapes);
  const set = useDrawing((s) => s.set);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean }>({ text: '' });
  const [prompt, setPrompt] = useState('');
  const [image, setImage] = useState('');
  const [results, setResults] = useState<Found[]>([]);
  const [guesses, setGuesses] = useState<{ label: string; confidence: number }[]>([]);
  const job = useRef('');
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = async (name: string, task: () => Promise<string | void>) => {
    setBusy(name);
    setMessage({ text: '' });
    try {
      const text = await task();
      if (text) setMessage({ text });
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    }
    setBusy('');
  };

  const generate = () =>
    run('generate', async () => {
      setImage('');
      const { job_id } = await api<{ job_id: string }>('/ai/generate', { body: { prompt } });
      job.current = job_id;
      const started = Date.now();
      while (alive.current && job.current === job_id) {
        await new Promise((r) => setTimeout(r, 3000));
        const state = await api<{ done: boolean; image?: string; wait_time?: number; queue_position?: number }>(`/ai/generate/${job_id}`);
        if (state.done) {
          setImage(state.image!);
          return 'Image ready.';
        }
        setMessage({ text: `In the AI Horde queue: position ${state.queue_position}, about ${state.wait_time}s left.` });
        if (Date.now() - started > 15 * 60_000) throw new Error('Timed out after 15 minutes. Try the search instead.');
      }
      return 'Cancelled.';
    });

  const cancel = () => {
    void api(`/ai/generate/${job.current}`, { method: 'DELETE' }).catch(() => undefined);
    job.current = '';
  };

  const search = (source: 'icons' | 'images') =>
    run('search', async () => {
      const { results } = await api<{ results: Found[] }>(`/ai/search?source=${source}&q=${encodeURIComponent(prompt)}`);
      setResults(results);
      if (!results.length) return 'Nothing found. Try a simpler word.';
    });

  return (
    <div className="space-y-4 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={smartShapes} onChange={(e) => set({ smartShapes: e.target.checked })} />
        Smart shapes while drawing
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn" disabled={!!busy} onClick={() => run('shapes', correctShapes)}><Shapes size={15} /> Fix shapes</button>
        <button className="btn" disabled={!!busy} onClick={() => setMessage({ text: smoothStrokes() })}><Wand2 size={15} /> Smooth</button>
      </div>
      <button
        className="btn w-full"
        disabled={!!busy}
        onClick={() =>
          run('sketch', async () => {
            const strokes = sketchInput();
            if (!strokes.length) return 'Draw something on the active layer first.';
            const { predictions } = await api<{ predictions: typeof guesses }>('/ai/sketch', { body: { strokes } });
            setGuesses(predictions);
          })
        }
      >
        <Search size={15} /> What did I draw?
      </button>
      {guesses.length > 0 && (
        <ul className="space-y-1">
          {guesses.map((g) => (
            <li key={g.label} className="flex justify-between"><span className="capitalize">{g.label}</span><span className="tabular-nums text-soft">{Math.round(g.confidence * 100)}%</span></li>
          ))}
        </ul>
      )}

      <div className="space-y-2 border-t border-line pt-3">
        <p className="label">Create from a description</p>
        <textarea className="field" rows={2} value={prompt} maxLength={400} placeholder="e.g. a paper kite, flat illustration" onChange={(e) => setPrompt(e.target.value)} />
        <button className="btn btn-primary w-full" disabled={!!busy || prompt.trim().length < 2} onClick={generate}>
          {busy === 'generate' ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Generate image
        </button>
        {busy === 'generate' && <button className="btn w-full" onClick={cancel}>Cancel</button>}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" disabled={!!busy || prompt.trim().length < 2} onClick={() => search('icons')}>Find icons</button>
          <button className="btn" disabled={!!busy || prompt.trim().length < 2} onClick={() => search('images')}>Find images</button>
        </div>
        <p className="text-[11px] text-soft">Generation uses free volunteer computers (AI Horde), so waits vary. Do not enter private information.</p>
      </div>

      {message.text && <p role={message.error ? 'alert' : 'status'} className={`rounded-lg p-2 text-xs ${message.error ? 'bg-red-500/15 text-red-300' : 'bg-blue/15'}`}>{message.text}</p>}
      {image && (
        <div className="space-y-2">
          <img src={image} alt={prompt} className="w-full rounded-lg" />
          <button className="btn w-full" onClick={() => void insertImage(image)}>Add to canvas</button>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        {results.map((r) => (
          <button
            key={r.id}
            title={r.credit}
            className="rounded-lg bg-white p-1 transition hover:scale-105"
            onClick={() => run('import', async () => {
              const data = await api<{ image: string }>('/ai/import', { body: { url: r.url } });
              await insertImage(data.image);
              return `Added. Credit: ${r.credit}`;
            })}
          >
            <img src={r.preview} alt={r.credit} className="h-16 w-full object-contain" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}
