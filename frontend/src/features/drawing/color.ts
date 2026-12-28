export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb | null {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

export const rgbToHex = (rgb: Rgb) =>
  `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

export function rgbToHsl([r, g, b]: Rgb): Rgb {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, s, l];
}

export function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (k: number) => {
    const q = (k + h / 30 + 12) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)));
  };
  return rgbToHex([f(0), f(8), f(4)]);
}

export function suggestions(hex: string) {
  const rgb = hexToRgb(hex) ?? [0, 0, 0];
  const [h, s, l] = rgbToHsl(rgb);
  const turn = (d: number, dl = 0) => hslToHex((h + d + 360) % 360, s, Math.max(0.08, Math.min(0.92, l + dl)));
  return {
    Complementary: [turn(180), turn(180, 0.18), turn(180, -0.18)],
    Analogous: [turn(-30), turn(30), turn(60)],
    Triadic: [turn(120), turn(240)],
    Shades: [turn(0, -0.25), turn(0, 0.2), turn(0, 0.35)],
  };
}
