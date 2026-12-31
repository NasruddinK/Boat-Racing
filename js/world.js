// The river and the land, as plain functions. The race runs from z = 0 to z = FIN, towards -z.
export const FIN = -1420;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export function rng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
export function fbm(x, y, o = 4) { let s = 0, a = .5; while (o--) { s += a * noise(x, y); a *= .5; const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6 + 7.3; x = t + 3.1; } return s; }
export function ridged(x, y, o = 5) { let s = 0, a = .55, w = 1; while (o--) { let n = 1 - Math.abs(2 * noise(x, y) - 1); n *= n * w; w = clamp(n * 1.8); s += a * n; a *= .5; const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6 + 5.1; x = t + 1.7; } return s; }

// River centre line, half width, slope. Mirrored in glsl.js for the water mesh.
export const cx = z => ss(30, -160, z) * ss(-1340, -1120, z) * (36 * Math.sin(.0078 * z + .4) + 24 * Math.sin(.0153 * z + 1.9) + 8 * Math.sin(.031 * z)) + 90 * ss(-1540, -1900, z);
export const hw = z => lerp(20 + 3.5 * Math.sin(.011 * z + 1) + 2 * Math.sin(.027 * z), 15, ss(-1290, -1370, z) * ss(-1620, -1500, z));
export const dcx = z => (cx(z + .5) - cx(z - .5));
export const stretch = z => Math.sqrt(1 + dcx(z) ** 2);
export const offset = (x, z) => (x - cx(z)) / stretch(z);
export const village = z => ss(-1270, -1310, z) * ss(-1580, -1540, z);

export function height(x, z, simple = false) {
  const d = offset(x, z), a = Math.abs(d), w = hw(z), v = village(z);
  const e = a - w + (noise(x * .11, z * .11) - .5) * 2.4 * (1 - v);
  let h;
  if (e < 0) { const k = clamp(1 + e / w); h = -3.4 * (1 - k ** 4); }
  else {
    const n = simple ? noise(x * .006, z * .006) : fbm(x * .0062, z * .0062, 5) * 1.05;
    h = lerp(1.5 * ss(-.5, 5, e) + .5 * fbm(x * .07, z * .07, 3) * ss(1, 8, e), 2.2 * ss(0, 1, e) + e * .045, v);
    const far = 1 - v * (1 - ss(60, 130, e));
    h += far * (ss(5, 60, e) * 8 * n + ss(35, 240, e) * 46 * n * n * 1.5);
    const m = simple ? noise(x * .003, z * .003) * .7 : ridged(x * .0026 + 4, z * .0026, 6);
    h += far * ss(170, 640, e) * (d < 0 ? 95 : 175) * m;
  }
  const end = Math.max(ss(-1960, -2110, z), ss(110, 230, z));
  if (end > 0) h = lerp(h, 18 + 150 * (simple ? .4 : ridged(x * .004, z * .004, 5)), end);
  return h;
}
