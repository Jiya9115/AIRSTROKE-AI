/** Per-frame hand events for a page, resolved against one "surface" element. */
import { useEffect, useRef } from 'react';
import { onFrame } from '../../services/tracking';
import type { HandResult, Point, TrackingResult } from '../../types';
import { primaryHand, toScreen } from './cursor';

export interface AirFrame {
  result: TrackingResult;
  hand: HandResult | undefined;
  screen: Point;
  onSurface: boolean;
}

export function useAir(handler: (frame: AirFrame) => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(
    () =>
      onFrame((result) => {
        const hand = primaryHand(result.hands);
        const screen: Point = hand ? toScreen(hand.cursor) : [0, 0];
        const under = hand ? document.elementFromPoint(screen[0], screen[1]) : null;
        const onSurface = !!under?.closest('[data-air-surface]') && !under.closest('button');
        latest.current({ result, hand, screen, onSurface });
      }),
    [],
  );
}
