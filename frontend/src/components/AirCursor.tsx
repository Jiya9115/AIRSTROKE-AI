/** Virtual cursor shown on every screen. A pinch over any button clicks it. */
import { useRef, useState } from 'react';
import { clickableAt, pretty } from '../features/gestures/cursor';
import { useAir } from '../features/gestures/useAir';
import { useTracking } from '../services/tracking';
import type { Point } from '../types';

export default function AirCursor() {
  const [cursor, setCursor] = useState<{ at: Point; pinching: boolean; action: string; progress: number } | null>(null);
  const wasPinching = useRef(false);
  const hovered = useRef<HTMLElement | null>(null);
  const status = useTracking((s) => s.status);

  useAir(({ hand, screen, onSurface }) => {
    const target = hand && !onSurface ? clickableAt(screen) : null;
    if (target !== hovered.current) {
      hovered.current?.style.removeProperty('outline');
      target?.style.setProperty('outline', '2px solid #60a5fa');
      hovered.current = target;
    }
    if (hand?.pinching && !wasPinching.current && target) target.click();
    wasPinching.current = !!hand?.pinching;
    setCursor(hand ? { at: screen, pinching: hand.pinching, action: hand.action, progress: hand.hold_progress } : null);
  });

  if (!cursor || status === 'off') return null;
  const size = cursor.pinching ? 16 : 28;
  return (
    <div className="pointer-events-none fixed z-50" style={{ left: cursor.at[0], top: cursor.at[1] }}>
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_#3b82f6] transition-[width,height]"
        style={{
          width: size, height: size,
          background: cursor.progress
            ? `conic-gradient(#8b5cf6 ${cursor.progress * 360}deg, transparent 0)`
            : cursor.pinching ? '#3b82f6' : 'transparent',
        }}
      />
      {cursor.action !== 'none' && (
        <span className="absolute left-5 top-3 whitespace-nowrap rounded-md bg-black/75 px-2 py-0.5 text-xs">
          {pretty(cursor.action)}
        </span>
      )}
    </div>
  );
}
