/** Webcam preview with hand skeleton, gesture readout and performance figures. */
import { Camera, CameraOff, Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { pretty } from '../features/gestures/cursor';
import { onFrame, startTracking, stopTracking, useTracking, video } from '../services/tracking';
import { useSettings } from '../stores/settings';

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

export default function CameraPanel({ compact = false }: { compact?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { status, error, fps, latency, processing, result } = useTracking();

  useEffect(() => {
    let raf = 0;
    let hands = useTracking.getState().result?.hands ?? [];
    const off = onFrame((r) => (hands = r.hands));
    const paint = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (video?.videoWidth && video.srcObject) {
          canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth);
          ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          if (useSettings.getState().prefs.showSkeleton) {
            for (const hand of hands) {
              const p = hand.landmarks.map(([x, y]) => [x * canvas.width, y * canvas.height]);
              ctx.strokeStyle = '#8b5cf6';
              ctx.lineWidth = 2;
              ctx.beginPath();
              for (const [a, b] of BONES) {
                ctx.moveTo(p[a][0], p[a][1]);
                ctx.lineTo(p[b][0], p[b][1]);
              }
              ctx.stroke();
              ctx.fillStyle = '#e0f2fe';
              for (const [x, y] of p) ctx.fillRect(x - 2, y - 2, 4, 4);
            }
          }
        }
      }
      raf = requestAnimationFrame(paint);
    };
    paint();
    return () => {
      cancelAnimationFrame(raf);
      off();
    };
  }, []);

  const on = status !== 'off';
  return (
    <section className="panel overflow-hidden" aria-label="Camera and gesture status">
      <div className="relative aspect-video bg-black/60">
        <canvas ref={canvasRef} width={320} height={180} className="h-full w-full object-contain" />
        {!on && <p className="absolute inset-0 grid place-items-center px-4 text-center text-xs text-soft">Camera is off. Nothing is recorded until you start it.</p>}
        {on && (
          <span data-testid="stats" className="absolute left-2 top-2 rounded-md bg-black/65 px-2 py-0.5 text-[11px] tabular-nums">
            {status === 'live' ? `${fps} FPS · ${latency} ms (detect ${Math.round(processing)})` : `${status}…`}
          </span>
        )}
      </div>
      <div className="space-y-2 p-3">
        {!compact && (
          <div data-testid="gesture-readout" className="min-h-9 text-xs">
            {result?.hands.length ? (
              result.hands.map((h) => (
                <div key={h.id} className="mb-1 flex items-center gap-2">
                  <span className="w-10 text-soft">{h.handedness}</span>
                  <b className="flex-1 font-semibold">{pretty(h.gesture)}</b>
                  <span className="h-1.5 w-14 overflow-hidden rounded bg-line">
                    <span className="block h-full bg-blue" style={{ width: `${h.confidence * 100}%` }} />
                  </span>
                  <span className="w-8 text-right tabular-nums">{Math.round(h.confidence * 100)}%</span>
                </div>
              ))
            ) : (
              <p className="text-soft">{on ? 'Show your hand to the camera.' : 'Point to draw · two fingers to move · pinch to grab.'}</p>
            )}
          </div>
        )}
        {error && <p role="alert" className="rounded-lg bg-red-500/15 p-2 text-xs text-red-300">{error}</p>}
        <button className={`btn w-full ${on ? '' : 'btn-primary'}`} onClick={() => (on ? stopTracking() : void startTracking())}>
          {status === 'starting' ? <Loader2 size={16} className="animate-spin" /> : on ? <CameraOff size={16} /> : <Camera size={16} />}
          {on ? 'Stop camera' : 'Start camera'}
        </button>
      </div>
    </section>
  );
}
