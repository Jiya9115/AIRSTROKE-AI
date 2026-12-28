import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { stopTracking, useTracking } from '../services/tracking';
import { useSettings } from '../stores/settings';

export default function SettingsPage() {
  const { prefs, setPrefs, reset, error } = useSettings();
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [health, setHealth] = useState<{ sketch_labels: string[]; pptx_conversion: boolean; external_control: { enabled: boolean } } | null>(null);
  const [backendError, setBackendError] = useState('');
  const status = useTracking((s) => s.status);

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices().then((d) => setCameras(d.filter((x) => x.kind === 'videoinput'))).catch(() => undefined);
    api<NonNullable<typeof health>>('/health').then(setHealth).catch((e: Error) => setBackendError(e.message));
  }, [status]);

  const camera = (patch: Parameters<typeof setPrefs>[0]) => {
    setPrefs(patch);
    if (status !== 'off') stopTracking('Camera settings changed. Press Start camera again.');
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-5">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <section className="panel space-y-4 p-4 text-sm">
        <h2 className="font-semibold">Camera</h2>
        <label className="block">Device
          <select className="field mt-1" value={prefs.deviceId} onChange={(e) => camera({ deviceId: e.target.value })}>
            <option value="">Default camera</option>
            {cameras.filter((c) => c.deviceId).map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
          </select>
        </label>
        <label className="block">Resolution sent for tracking
          <select className="field mt-1" value={`${prefs.width}x${prefs.height}`} onChange={(e) => { const [width, height] = e.target.value.split('x').map(Number); camera({ width, height }); }}>
            <option value="424x240">424 × 240 (fastest)</option><option value="640x360">640 × 360 (recommended)</option><option value="960x540">960 × 540 (more detail)</option>
          </select>
        </label>
        <label className="block">Frame rate
          <select className="field mt-1" value={prefs.fps} onChange={(e) => camera({ fps: Number(e.target.value) })}>
            {[15, 24, 30, 60].map((f) => <option key={f} value={f}>{f} FPS</option>)}
          </select>
        </label>
        <label className="block">Reach · {Math.round(prefs.reach * 100)}% margin
          <input type="range" min={0} max={0.3} step={0.01} value={prefs.reach} onChange={(e) => setPrefs({ reach: Number(e.target.value) })} />
          <span className="text-xs text-soft">Larger margins mean less arm movement to reach screen edges.</span>
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={prefs.showSkeleton} onChange={(e) => setPrefs({ showSkeleton: e.target.checked })} />Show hand skeleton on preview</label>
      </section>
      <section className="panel space-y-1 p-4 text-sm">
        <h2 className="mb-2 font-semibold">Backend</h2>
        {backendError && <p className="text-red-300">{backendError}</p>}
        {health && <>
          <p>Connected.</p>
          <p className="text-soft">Sketch recognition: {health.sketch_labels.length ? `${health.sketch_labels.length} objects (${health.sketch_labels.join(', ')})` : 'model not installed'}</p>
          <p className="text-soft">PowerPoint import: {health.pptx_conversion ? 'available' : 'needs LibreOffice'}</p>
          <p className="text-soft">External software control: {health.external_control.enabled ? 'enabled' : 'off'}</p>
        </>}
      </section>
      <button className="btn" onClick={() => window.confirm('Reset all gesture and app settings?') && reset()}>Reset all settings</button>
    </div>
  );
}
