import { bell, smoothStep } from './drawUtils';

export interface LifePose {
  bodyY: number;
  bodyScaleY: number;
  headY: number;
  headRot: number;
  gazeX: number;
  gazeY: number;
  eyeOpen: number;
}

// Small motions remain in the seated rig: hands and shoulders share its transform.
// Absolute time avoids drift when the window is hidden or the render rate changes.
export function lifePoseAt(timeMs: number, quietMs: number): LifePose {
  const amount = smoothStep((quietMs - 600) / 900);
  const t = Math.max(0, timeMs) % 36_000;
  const breath = Math.sin(Math.max(0, timeMs) * Math.PI * 2 / 4200);
  const blink = Math.max(...[3200, 7800, 8150, 14500, 21800, 28600, 33700]
    .map(start => bell(t, start, start + 90, start + 220)));
  const left = bell(t, 9200, 10300, 11700);
  const right = bell(t, 11600, 12900, 14300);
  const tilt = bell(t, 16500, 17700, 19800);
  const nod = bell(t, 24600, 25100, 25800) + bell(t, 25800, 26300, 27000);
  return {
    bodyY: -0.65 * breath * amount,
    bodyScaleY: 1 + 0.007 * breath * amount,
    headY: (-0.5 * breath + nod * 2) * amount,
    headRot: (-0.045 * tilt + (right - left) * 0.014) * amount,
    gazeX: (-3.5 * left + 4 * right + 1.2 * tilt) * amount,
    gazeY: (-1.8 * tilt + 1.2 * nod) * amount,
    eyeOpen: 1 - blink * amount,
  };
}
