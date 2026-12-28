import { FolderOpen, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDrawing } from '../features/drawing/store';
import { api } from '../services/api';
import type { Doc } from '../types';

interface Summary { id: number; name: string; thumbnail: string; object_count: number; updated_at: string }
interface Session { id: number; mode: string; duration_s: number; frames: number; started_at: string }

/** SQLite drops the time zone; the stored values are UTC. */
const when = (iso: string) => new Date(/[zZ]|\+\d\d:/.test(iso) ? iso : `${iso}Z`).toLocaleString();

export default function Projects() {
  const [projects, setProjects] = useState<Summary[] | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = () =>
    Promise.all([api<Summary[]>('/projects'), api<Session[]>('/sessions')])
      .then(([p, s]) => { setProjects(p); setSessions(s); setError(''); })
      .catch((e: Error) => { setProjects([]); setError(e.message); });
  useEffect(() => void load(), []);

  const open = async (p: Summary) => {
    const d = useDrawing.getState();
    if (d.dirty && !window.confirm('Discard unsaved changes on the current canvas?')) return;
    try {
      const full = await api<Summary & { document: Doc }>(`/projects/${p.id}`);
      d.open(full.document, full.id, full.name);
      navigate('/studio');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (p: Summary) => {
    if (!window.confirm(`Delete "${p.name}" permanently?`)) return;
    try {
      await api(`/projects/${p.id}`, { method: 'DELETE' });
      if (useDrawing.getState().projectId === p.id) useDrawing.getState().set({ projectId: null, dirty: true });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-5">
      <section>
        <h1 className="mb-4 text-2xl font-semibold">Saved projects</h1>
        {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
        {projects === null ? <p className="text-soft">Loading…</p> : !projects.length ? <p className="panel p-6 text-soft">No saved projects yet. Press Save in the Studio.</p> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <article key={p.id} className="panel overflow-hidden">
                {p.thumbnail && <img src={p.thumbnail} alt="" className="aspect-video w-full bg-black/40 object-contain" />}
                <div className="space-y-2 p-3">
                  <h2 className="truncate font-medium">{p.name}</h2>
                  <p className="text-xs text-soft">{p.object_count} objects · {when(p.updated_at)}</p>
                  <div className="flex gap-2">
                    <button className="btn flex-1" onClick={() => void open(p)}><FolderOpen size={15} /> Open</button>
                    <button className="btn btn-icon" aria-label={`Delete ${p.name}`} onClick={() => void remove(p)}><Trash2 size={15} /></button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <section>
        <h2 className="mb-3 text-xl font-semibold">Session history</h2>
        {!sessions.length ? <p className="text-sm text-soft">Camera sessions appear here after you stop the camera.</p> : (
          <div className="panel overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="label"><tr><th className="p-3">Started</th><th>Mode</th><th>Duration</th><th>Frames</th></tr></thead>
              <tbody>{sessions.map((s) => <tr key={s.id} className="border-t border-line"><td className="p-3">{when(s.started_at)}</td><td className="capitalize">{s.mode}</td><td>{s.duration_s}s</td><td className="tabular-nums">{s.frames}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
