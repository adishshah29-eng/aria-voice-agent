import { useEffect, useRef } from 'react';
import type { PageStatus } from './useCall.ts';

interface Props {
  status: PageStatus;
  voiceLevel: () => number;
}

// How bright the sunlight is in each state. While Aria speaks, her voice adds to it.
const BRIGHTNESS: Record<PageStatus, number> = {
  idle: 0.3,
  permission: 0.3,
  connecting: 0.62,
  listening: 0.82,
  thinking: 0.62,
  speaking: 0.7,
};
const VOICE = 0.6;
const FULL = 1.3; // The sunlit photographs were taken this much brighter than normal.

// Aria is shown as sunlight on a wall. Three photographs of the same shelf lie on top of each
// other: in shade, in sunlight, and with the sunlight moved along. Fading them moves the light.
export function AriaLight({ status, voiceLevel }: Props) {
  const sun = useRef<HTMLImageElement>(null);
  const drift = useRef<HTMLImageElement>(null);
  const light = useRef({ brightness: BRIGHTNESS.idle, moved: 0 });

  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let last = start;
    let frame = 0;
    const update = (time: number) => {
      const passed = Math.min(0.1, Math.max(0, time - last) / 1000);
      last = time;
      const now = light.current;
      const speaking = status === 'speaking';
      const thinking = status === 'thinking' && !calm;
      const brightness = BRIGHTNESS[status] + (speaking ? voiceLevel() * VOICE : 0);
      const moved = thinking ? 0.5 - 0.5 * Math.cos(((time - start) / 1000) * 1.1) : 0;
      now.brightness += (brightness - now.brightness) * (1 - Math.exp(-passed * 9));
      now.moved += (moved - now.moved) * (1 - Math.exp(-passed * 4));
      const opacity = Math.min(1, now.brightness / FULL);
      if (sun.current) sun.current.style.opacity = String(opacity);
      if (drift.current) drift.current.style.opacity = String(opacity * now.moved);
      // Stops when the light has settled, so an idle page does no work.
      const settled = Math.abs(brightness - now.brightness) + Math.abs(moved - now.moved) < 0.002;
      if (speaking || thinking || !settled) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [status]);

  return (
    <div className="light" aria-hidden="true">
      <img src="/pictures/talk/shade.webp" alt="" />
      <img ref={sun} src="/pictures/talk/sun.webp" alt="" style={{ opacity: 0 }} />
      <img ref={drift} src="/pictures/talk/drift.webp" alt="" style={{ opacity: 0 }} />
    </div>
  );
}
