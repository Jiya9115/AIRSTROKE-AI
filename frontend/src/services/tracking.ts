/**
 * Camera + WebSocket pipeline. Sends one small mirrored JPEG at a time and waits for the
 * answer before sending the next, so a slow machine drops frames instead of building lag.
 */
import { create } from 'zustand';
import { useSettings } from '../stores/settings';
import type { TrackingResult } from '../types';
import { api } from './api';

type Status = 'off' | 'starting' | 'live' | 'reconnecting';

interface TrackingState {
  status: Status;
  error: string;
  fps: number;
  latency: number;
  processing: number;
  result: TrackingResult | null;
}

export const useTracking = create<TrackingState>(() => ({
  status: 'off', error: '', fps: 0, latency: 0, processing: 0, result: null,
}));

type Listener = (result: TrackingResult) => void;
const listeners = new Set<Listener>();
export const onFrame = (fn: Listener): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const video: HTMLVideoElement | null = typeof document !== 'undefined' ? document.createElement('video') : null;
let stream: MediaStream | null = null;
let socket: WebSocket | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let generation = 0; // invalidates callbacks from a previous start/stop
let sentAt = 0;
let startedAt = 0;
let frames = 0;
let retries = 0;
const stamps: number[] = [];
const sheet = typeof document !== 'undefined' ? document.createElement('canvas') : null;

function cameraError(error: unknown): string {
  const name = (error as DOMException).name;
  if (name === 'NotAllowedError') return 'Camera permission was denied. Allow it from the address bar, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No matching camera found. Check Settings.';
  if (name === 'NotReadableError') return 'The camera is in use by another application.';
  return `Could not start the camera: ${(error as Error).message}`;
}

export async function startTracking(): Promise<void> {
  if (useTracking.getState().status !== 'off') return;
  const mine = ++generation;
  useTracking.setState({ status: 'starting', error: '' });
  const { prefs } = useSettings.getState();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Open the app on http://localhost to use the camera.');
    const next = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: prefs.width },
        height: { ideal: prefs.height },
        frameRate: { ideal: prefs.fps },
        ...(prefs.deviceId ? { deviceId: { exact: prefs.deviceId } } : { facingMode: 'user' }),
      },
      audio: false,
    });
    if (mine !== generation) return next.getTracks().forEach((t) => t.stop());
    stream = next;
    stream.getVideoTracks()[0].addEventListener('ended', () => stopTracking('The camera was disconnected.'));
    video!.muted = true;
    video!.playsInline = true;
    video!.srcObject = stream;
    await video!.play();
  } catch (error) {
    if (mine === generation) stopTracking(cameraError(error));
    return;
  }
  startedAt = Date.now();
  frames = 0;
  retries = 0;
  connect(mine);
}

function connect(mine: number): void {
  if (mine !== generation) return;
  const wsUrl =
    import.meta.env.VITE_WS_URL?.trim() ||
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/tracking`;
  const ws = new WebSocket(wsUrl);
  socket = ws;
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'config', config: useSettings.getState().gestures }));
    sendFrame(mine);
  };
  ws.onmessage = (event) => {
    if (mine !== generation) return;
    const message = JSON.parse(event.data as string);
    if (message.type === 'error') {
      if (message.fatal) return stopTracking(message.message);
      useTracking.setState({ error: message.message });
    } else {
      retries = 0;
      frames += 1;
      const now = performance.now();
      stamps.push(now);
      while (stamps.length && now - stamps[0] > 1000) stamps.shift();
      useTracking.setState({
        status: 'live', error: '', result: message, fps: stamps.length,
        latency: Math.round(now - sentAt), processing: message.processing_ms,
      });
      listeners.forEach((fn) => fn(message));
    }
    const wait = 1000 / useSettings.getState().prefs.fps - (performance.now() - sentAt);
    timer = setTimeout(() => sendFrame(mine), Math.max(0, wait));
  };
  ws.onclose = () => {
    if (mine !== generation) return;
    clearTimeout(timer);
    if (++retries > 8) return stopTracking('Lost the connection to the backend. Is it running?');
    useTracking.setState({ status: 'reconnecting', result: null });
    listeners.forEach((fn) => fn({ type: 'result', hands: [], events: [], two_hand: null, processing_ms: 0 }));
    timer = setTimeout(() => connect(mine), Math.min(4000, 400 * retries));
  };
}

function sendFrame(mine: number): void {
  const ws = socket;
  if (mine !== generation || !ws || ws.readyState !== WebSocket.OPEN) return;
  if (!video!.videoWidth) {
    timer = setTimeout(() => sendFrame(mine), 50);
    return;
  }
  const { prefs } = useSettings.getState();
  const width = Math.min(prefs.width, video!.videoWidth);
  const height = Math.round((width * video!.videoHeight) / video!.videoWidth);
  sheet!.width = width;
  sheet!.height = height;
  const ctx = sheet!.getContext('2d')!;
  ctx.setTransform(-1, 0, 0, 1, width, 0); // mirror, so moving right moves right
  ctx.drawImage(video!, 0, 0, width, height);
  sheet!.toBlob(
    (blob) => {
      if (blob && mine === generation && ws.readyState === WebSocket.OPEN) {
        sentAt = performance.now();
        ws.send(blob);
      }
    },
    'image/jpeg',
    0.7,
  );
}

export function stopTracking(error = '', mode = location.pathname.slice(1) || 'home'): void {
  generation += 1;
  clearTimeout(timer);
  socket?.close();
  socket = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (video) video.srcObject = null;
  if (startedAt && frames) {
    const duration_s = Math.round((Date.now() - startedAt) / 1000);
    api('/sessions', { body: { mode, duration_s, frames } }).catch(() => undefined);
  }
  startedAt = 0;
  useTracking.setState({ status: 'off', error, result: null, fps: 0, latency: 0, processing: 0 });
  listeners.forEach((fn) => fn({ type: 'result', hands: [], events: [], two_hand: null, processing_ms: 0 }));
}

// Push configuration changes to a running session.
useSettings.subscribe((state, previous) => {
  if (state.gestures !== previous.gestures && socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'config', config: state.gestures }));
  }
});
