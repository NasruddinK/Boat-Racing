// Geometry builder: everything solid is merged into few meshes with a material layer per vertex.
import * as THREE from 'three';
import { rng, lerp, ss, clamp } from './world.js';

export const L = { rock: 0, soil: 1, moss: 2, grass: 3, bark: 4, planks: 5, varnish: 6, plaster: 7, tile: 8, stone: 9, foam: 10, paint: 11, metal: 12, leather: 13, cobble: 14, ripple: 15, glow: 16 };
export const SIZE = [4, 3, 2, 3, 1.6, 1.7, 1.3, 4, 2.4, 3.4, 3, 2, 1, 1, 3, 1, 1];   // metres covered by one tile
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const col = c => c instanceof THREE.Color ? c : new THREE.Color(c ?? 0xffffff);

export class Geo {
  p = []; n = []; uv = []; c = []; aux = []; ix = [];
  m = new THREE.Matrix4(); base = -1e4; top = 1e4;
  at(x = 0, y = 0, z = 0, ry = 0) { this.m.makeRotationY(ry).setPosition(x, y, z); return this; }
  vert(p, n, u, v, l, c, ao) {
    const a = p.clone().applyMatrix4(this.m), b = n.clone().transformDirection(this.m);
    this.p.push(a.x, a.y, a.z); this.n.push(b.x, b.y, b.z); this.uv.push(u / SIZE[l], v / SIZE[l]); this.c.push(c.r, c.g, c.b);
    this.aux.push(l, this.base, this.top, ao); return this.p.length / 3 - 1;
  }
  // Counter-clockwise seen from outside. u runs a->b, v runs a->d.
  quad(a, b, c, d, l, color, ao = 1, ou = 0, ov = 0) {
    color = col(color); const A = Array.isArray(ao) ? ao : [ao, ao, ao, ao];
    const e = b.clone().sub(a), f = d.clone().sub(a), n = e.clone().cross(c.clone().sub(a)); if (n.lengthSq() < 1e-10) n.copy(e).cross(f); n.normalize();
    const eu = e.clone().normalize(), ev = n.clone().cross(eu);
    const i = [a, b, c, d].map((p, k) => { const r = p.clone().sub(a); return this.vert(p, n, ou + r.dot(eu), ov + r.dot(ev), l, color, A[k]); });
    this.ix.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  tri(a, b, c, l, color, ao = 1) { this.quad(a, b, c, c, l, color, ao); }
  box(x, y, z, sx, sy, sz, l, color, o = {}) {
    const { ry = 0, rx = 0, rz = 0, ao = 1, swap = false } = o, R = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    const P = (i, j, k) => V(i * sx / 2, j * sy / 2, k * sz / 2).applyMatrix4(R), ou = Math.abs(x * 7.3 + z * 3.1) % 5, ov = Math.abs(y * 5.1) % 5;
    const q = (a, b, c, d, s) => (s ? this.quad(b, c, d, a, l, color, ao, ou, ov) : this.quad(a, b, c, d, l, color, ao, ou, ov));
    const tall = sy > Math.max(sx, sz);  // grain (v) follows the longest side
    q(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), sx > sy || swap); q(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), sx > sy || swap);
    q(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), sz > sy || swap); q(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), sz > sy || swap);
    q(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), sx > sz && !tall); q(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), sx > sz && !tall);
  }
  // Tapered tube from a to b.
  tube(a, b, r0, r1, seg, l, color, ao = 1, cap = false) {
    color = col(color); const d = b.clone().sub(a), len = d.length(); d.divideScalar(len);
    const s = Math.abs(d.y) < .95 ? V(0, 1, 0) : V(1, 0, 0), x = d.clone().cross(s).normalize(), y = d.clone().cross(x), A = Array.isArray(ao) ? ao : [ao, ao], i0 = this.p.length / 3;
    const per = Math.max(1, Math.round(6.28 * r0 / SIZE[l])) * SIZE[l];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t));
      this.vert(a.clone().addScaledVector(n, r0), n, i / seg * per, 0, l, color, A[0]); this.vert(b.clone().addScaledVector(n, r1), n, i / seg * per, len, l, color, A[1]);
    }
    for (let i = 0; i < seg; i++) { const k = i0 + i * 2; this.ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    if (cap) { const c0 = this.vert(b, d, 0, 0, l, color, A[1]); for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2; this.vert(b.clone().addScaledVector(x, Math.cos(t) * r1).addScaledVector(y, Math.sin(t) * r1), d, Math.cos(t) * r1, Math.sin(t) * r1, l, color, A[1]); } for (let i = 1; i <= seg; i++) this.ix.push(c0, c0 + i + 1, c0 + i); }
  }
  // Any three.js geometry; uv by dominant axis.
  add(g, l, color, M = new THREE.Matrix4(), ao = 1) {
    color = col(color); g = g.clone().applyMatrix4(M); const P = g.attributes.position, N = g.attributes.normal, i0 = this.p.length / 3;
    for (let i = 0; i < P.count; i++) {
      const p = V().fromBufferAttribute(P, i), n = V().fromBufferAttribute(N, i), a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
      const [u, v] = a[0] > a[1] && a[0] > a[2] ? [p.z, p.y] : a[1] > a[2] ? [p.x, p.z] : [p.x, p.y];
      this.vert(p, n, u, v, l, color, typeof ao === 'function' ? ao(p) : ao);
    }
    if (g.index) for (const k of g.index.array) this.ix.push(i0 + k); else for (let i = 0; i < P.count; i++) this.ix.push(i0 + i);
  }
  // Smooth surface from a grid of points [row][col].
  grid(rows, l, color, { ao, flip = false, uv } = {}) {
    const i0 = this.p.length / 3, H = rows.length, W = rows[0].length;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const e = rows[j][Math.min(W - 1, i + 1)].clone().sub(rows[j][Math.max(0, i - 1)]), f = rows[Math.min(H - 1, j + 1)][i].clone().sub(rows[Math.max(0, j - 1)][i]);
      const n = e.cross(f).normalize(); if (flip) n.negate(); const p = rows[j][i];
      const c = typeof color === 'function' ? color(j, i, p) : col(color), t = uv ? uv(p, j, i) : [p.x, p.z];
      this.vert(p, n, t[0], t[1], l, c, ao ? ao(p, j, i) : 1);
    }
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = i0 + j * W + i, b = a + 1, c = a + W, d = c + 1; flip ? this.ix.push(a, c, b, b, c, d) : this.ix.push(a, b, c, b, d, c); }
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.uv, 2); f('color', this.c, 3); f('aux', this.aux, 4); g.setIndex(this.ix); g.computeBoundingSphere(); return g;
  }
}

// ---------- Boats: a varnished runabout, bow towards -z, 6.4 m long ----------
export function boatGeometry(team, dark, helmet) {
  const g = new Geo(), white = 0xf3ead8, len = 6.4, N = 26;
  const Z = t => -len / 2 + t * len;
  const half = t => 1.06 * (1 - (1 - Math.min(t / .55, 1)) ** 2.3) * (1 - .13 * ss(.6, 1, t)) + .02;
  const sheer = t => 1.02 - .38 * ss(0, .8, t), keel = t => -.42 + 1.15 * (1 - t) ** 5.5, chine = t => -.12 + .62 * (1 - t) ** 3;
  const teamC = new THREE.Color(team), whiteC = new THREE.Color(white);
  for (const s of [-1, 1]) {
    const bottom = [], side = [], stripe = [];
    for (let j = 0; j <= N; j++) {
      const t = j / N, b = half(t), z = Z(t) - .28 * (1 - t) ** 4, row = [], r2 = [], r3 = [];
      for (let i = 0; i <= 3; i++) { const k = i / 3; row.push(V(s * b * .84 * k, lerp(keel(t), chine(t), k ** 1.3), z + .2 * (1 - k) * (1 - t) ** 3)); }
      const edge = k => V(s * lerp(b * .84, b, 1 - (1 - k) ** 1.7), lerp(chine(t), sheer(t), k), z - .16 * k * (1 - t) ** 3);
      for (let i = 0; i <= 3; i++) r2.push(edge(i / 3 * .62)); for (let i = 0; i <= 2; i++) r3.push(edge(.62 + i / 2 * .38));
      bottom.push(row); side.push(r2); stripe.push(r3);
    }
    g.grid(bottom, 11, dark, { flip: s < 0, ao: () => .55 }); g.grid(side, 11, teamC, { flip: s < 0, uv: p => [p.y, p.z] }); g.grid(stripe, 6, 0xffffff, { flip: s < 0, uv: p => [p.y, p.z] });
  }
  // Transom.
  { const t = 1, b = half(t), z = Z(1); g.quad(V(-b * .84, chine(t), z), V(b * .84, chine(t), z), V(b, sheer(t), z), V(-b, sheer(t), z), 6); g.tri(V(-b * .84, chine(t), z), V(0, keel(t), z), V(b * .84, chine(t), z), 11, dark, .6); }
  // Deck with the cockpit cut out.
  const c0 = .44, c1 = .86, cw = .7, deckY = (t, k) => sheer(t) + .11 * (1 - k * k) * ss(0, .3, t);
  const ts = [...Array(N + 1).keys()].map(j => j / N).concat([c0, c1]).sort((a, b) => a - b);
  const pt = (t, k) => V(k * half(t), deckY(t, k), Z(t) - .28 * (1 - t) ** 4 - .16 * (1 - t) ** 3);
  for (let j = 0; j < ts.length - 1; j++) {
    const a = ts[j], b = ts[j + 1]; if (b - a < 1e-6) continue; const open = a >= c0 - 1e-6 && b <= c1 + 1e-6;
    for (const [k0, k1] of open ? [[-1, -cw], [cw, 1]] : [[-1, -cw], [-cw, -.25], [-.25, .25], [.25, cw], [cw, 1]]) {
      const P = [pt(b, k0), pt(b, k1), pt(a, k1), pt(a, k0)], c = Math.abs(k0 + k1) > 1.6 ? 0x8a5a48 : 0xffffff, n = [V(k0 * .14, 1, 0).normalize(), V(k1 * .14, 1, 0).normalize()], i0 = g.p.length / 3;
      P.forEach((p, q) => g.vert(p, n[q === 0 || q === 3 ? 0 : 1], p.x, p.z, 6, new THREE.Color(c), 1)); g.ix.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
    if (open) for (const s of [-1, 1]) { const u = pt(a, s * cw), v = pt(b, s * cw), fu = V(u.x * .96, .08, u.z), fv = V(v.x * .96, .08, v.z); s < 0 ? g.quad(fv, fu, u, v, 13, 0xb99c7c, [.2, .2, .85, .85]) : g.quad(fu, fv, v, u, 13, 0xb99c7c, [.2, .2, .85, .85]); }
  }
  const wa = pt(c0, cw), wb = pt(c1, cw);
  g.quad(V(-wa.x, .08, wa.z), V(wa.x, .08, wa.z), wa, V(-wa.x, wa.y, wa.z), 6, 0x9a7a66, [.16, .16, .7, .7]);
  g.quad(V(wb.x, .08, wb.z), V(-wb.x, .08, wb.z), V(-wb.x, wb.y, wb.z), wb, 6, 0x9a7a66, [.16, .16, .7, .7]);
  g.quad(V(-.8, .09, wb.z), V(.8, .09, wb.z), V(.8, .09, wa.z), V(-.8, .09, wa.z), 5, 0xb09080, .28);
  // Seats, coaming, windscreen frame, wheel, fittings.
  const leather = 0xe8d6b4;
  for (const z of [.75, 1.85]) { g.box(0, .3, z, 1.28, .3, .5, 13, leather, { ao: .42 }); g.box(0, .62, z + .3, 1.3, .52, .14, 13, leather, { rx: -.16, ao: .7 }); }
  for (const s of [-1, 1]) for (let j = 0; j < 6; j++) { const a = pt(lerp(c0, c1, j / 6), s * cw), b = pt(lerp(c0, c1, (j + 1) / 6), s * cw); a.y += .02; b.y += .02; g.tube(a, b, .032, .032, 6, 12, 0xffffff); }
  const wz = wa.z - .12, wy = wa.y - .02;
  for (const s of [-1, 1]) { g.tube(V(s * .74, wy, wz + .28), V(s * .66, wy + .42, wz + .5), .022, .022, 6, 12); g.tube(V(0, wy + .06, wz - .1), V(0, wy + .47, wz + .16), .02, .02, 6, 12); g.tube(V(0, wy + .47, wz + .16), V(s * .66, wy + .42, wz + .5), .022, .022, 6, 12); g.tube(V(0, wy + .06, wz - .1), V(s * .74, wy, wz + .28), .025, .025, 6, 12); }
  g.add(new THREE.TorusGeometry(.19, .022, 6, 18), 12, 0x40362e, new THREE.Matrix4().makeRotationX(-.5).setPosition(-.32, .82, wa.z + .42), .8);
  g.tube(V(-.32, .7, wa.z), V(-.32, .82, wa.z + .42), .025, .025, 6, 12, 0x888888, .5);
  for (let j = 0; j < 9; j++) { const a = pt(j / 9 * .4, 0), b = pt((j + 1) / 9 * .4, 0); a.y += .015; b.y += .015; g.tube(a, b, .016, .016, 5, 12); }
  g.add(new THREE.SphereGeometry(.07, 10, 8), 12, 0xffffff, new THREE.Matrix4().makeScale(1, .8, 1.5).setPosition(0, pt(.07, 0).y + .05, pt(.07, 0).z));
  for (const s of [-1, 1]) { g.tube(V(s * .42, .12, 3.1), V(s * .42, .08, 3.42), .06, .06, 10, 12, 0xffffff, .8, true); g.box(s * .55, pt(.93, 0).y + .02, Z(.93), .05, .05, .24, 12); }
  // Pennant.
  g.tube(V(0, .7, 3.05), V(0, 1.75, 3.3), .018, .012, 6, 12); 
  { const F = []; for (let i = 0; i <= 5; i++) { const k = i / 5, w = .22 * (1 - k * .75), x = Math.sin(k * 5) * .07 * k; F.push([V(x, 1.5 - w / 2 + .05, 3.27 + k * .75), V(x, 1.5 + w / 2 + .05, 3.29 + k * .75)]); } g.grid(F, 11, team, { uv: p => [p.y, p.z] }); g.grid(F, 11, team, { flip: true, uv: p => [p.y, p.z] }); }
  // Driver.
  const sph = new THREE.SphereGeometry(1, 16, 12), M = (x, y, z, a, b, c, rx = 0) => new THREE.Matrix4().makeRotationX(rx).scale(V(a, b, c)).setPosition(x, y, z), z0 = wa.z + .92, x0 = -.32;
  g.add(sph, 13, dark, M(x0, .78, z0, .25, .38, .17), p => lerp(.45, 1, ss(.4, .95, p.y))); g.add(sph, 11, helmet, M(x0, 1.3, z0 - .02, .15, .165, .17)); g.add(sph, 12, 0x33302c, M(x0, 1.285, z0 - .085, .125, .055, .105)); g.add(sph, 13, 0xd9a07c, M(x0, 1.2, z0 - .05, .1, .1, .1), .7);
  for (const s of [-1, 1]) { const sh = V(x0 + s * .22, .98, z0 - .02), eb = V(x0 + s * .3, .76, z0 - .22), hd = V(x0 + s * .16, .86, wa.z + .45); g.tube(sh, eb, .07, .06, 7, 13, dark); g.tube(eb, hd, .06, .045, 7, 13, dark); g.add(sph, 13, 0xd9a07c, M(hd.x, hd.y, hd.z, .05, .05, .06)); }
  return g.build();
}

// ---------- Rocks ----------
export function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 3), P = g.attributes.position, v = V(), r = rng(seed), pl = [...Array(11)].map(() => [V(r() - .5, r() * .8 - .3, r() - .5).normalize(), .62 + r() * .3]);
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); let d = 1; for (const [n, k] of pl) { const q = v.dot(n); if (q > .01) d = Math.min(d, k / q); } v.multiplyScalar(Math.min(1, d) * (1 + .05 * Math.sin(v.x * 9 + v.y * 7 + seed))); P.setXYZ(i, v.x, v.y * .72, v.z); }
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = new Map(), key = i => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`; g.computeVertexNormals(); const N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) { const k = key(i), a = m.get(k) || V(); a.add(V().fromBufferAttribute(N, i)); m.set(k, a); }
  for (let i = 0; i < P.count; i++) { const a = m.get(key(i)).clone().normalize(); N.setXYZ(i, a.x, a.y, a.z); }
  return g;
}

// ---------- Village ----------
export function house(g, x, y, z, ry, w, d, h, r, o = {}) {
  g.at(x, y, z, ry); g.base = y; g.top = y + h; const walls = o.wall ?? 0xffffff, wood = o.wood ?? 0x7a5a44, H = o.roof ?? w * .46, W = w / 2, D = d / 2;
  g.box(0, .1, 0, w + .16, 1.3, d + .16, 9);
  g.quad(V(-W, .7, D), V(W, .7, D), V(W, h, D), V(-W, h, D), 7, walls); g.quad(V(W, .7, -D), V(-W, .7, -D), V(-W, h, -D), V(W, h, -D), 7, walls);
  g.quad(V(W, .7, D), V(W, .7, -D), V(W, h, -D), V(W, h, D), 7, walls); g.quad(V(-W, .7, -D), V(-W, .7, D), V(-W, h, D), V(-W, h, -D), 7, walls);
  g.top = 1e4; for (const s of [-1, 1]) { const a = V(-W * s, h, D * s), b = V(W * s, h, D * s); g.tri(a, b, V(0, h + H, D * s), 7, walls, .85); }
  // Roof slabs along z.
  const ov = .55, k = H / W, e = V(W + ov, h - ov * k, 0), th = .16;
  for (const s of [-1, 1]) {
    const a = V(s * e.x, e.y, s * (D + ov)), b = V(s * e.x, e.y, -s * (D + ov)), c = V(0, h + H, -s * (D + ov)), f = V(0, h + H, s * (D + ov)), up = V(s * k, 1, 0).normalize().multiplyScalar(th), q = [a, b, c, f].map(p => p.clone().add(up));
    g.quad(q[0], q[1], q[2], q[3], 8, o.tile ?? 0xffffff); g.quad(b, a, f, c, 5, wood, .4); g.quad(a, b, q[1], q[0], 5, wood); g.quad(f, a, q[0], q[3], 5, wood); g.quad(b, c, q[2], q[1], 5, wood);
  }
  g.box(0, h + H + th, 0, .28, .2, d + ov * 2, 8, 0xd0b0a0);
  if (o.timber) { for (const s of [-1, 1]) { const t = .17; for (const yy of [h * .52, h - .1]) g.box(0, yy, s * (D + .03), w, t, .1, 5, wood); for (let i = -2; i <= 2; i++) g.box(i * W / 2 * .97, h * .76, s * (D + .03), t, h * .46, .1, 5, wood); g.box(0, h + H * .4, s * (D + .03), t, H * .85, .1, 5, wood); for (const q of [-1, 1]) g.box(q * W * .72, h * .76, s * (D + .03), t * .8, h * .5, .09, 5, wood, { rz: q * .6 }); } }
  // Windows and a door.
  const R = o.rng, win = (px, py, pz, a) => {
    const lit = R() < .4, m0 = g.m.clone(); g.m.multiply(new THREE.Matrix4().makeRotationY(a).setPosition(px, py, pz)); 
    g.box(0, 0, .02, 1.0, 1.3, .1, 5, 0xe8dcc8); g.box(0, 0, .06, .8, 1.08, .06, lit ? 16 : 12, lit ? new THREE.Color(2.4, 1.15, .36) : 0x2c343c); g.box(0, 0, .1, .06, 1.08, .04, 5, 0xe8dcc8); g.box(0, .1, .1, .8, .06, .04, 5, 0xe8dcc8); g.box(0, -.7, .1, 1.15, .1, .24, 9);
    if (o.shutter) for (const s of [-1, 1]) g.box(s * .76, 0, .06, .48, 1.25, .07, 5, o.shutter); g.m.copy(m0);
  };
  const floors = Math.max(1, Math.floor((h - .9) / 2.5));
  for (let f = 0; f < floors; f++) {
    const yy = 2 + f * 2.5; for (const s of [-1, 1]) for (const px of w > 6.5 ? [-W * .6, 0, W * .6] : [-W * .5, W * .5]) if (!(f === 0 && s > 0 && px === (w > 6.5 ? 0 : W * .5))) win(px, yy, s * D, s > 0 ? 0 : Math.PI);
    for (const s of [-1, 1]) for (const pz of d > 7 ? [-D * .6, 0, D * .6] : [-D * .5, D * .5]) win(s * W, yy, pz, s * Math.PI / 2);
  }
  g.box(w > 6.5 ? 0 : W * .5, 1.55, D + .04, 1.15, 2.2, .1, 5, o.shutter ?? 0x6a4030);
  if (!o.noChimney) { g.box(W * .45, h + H * .85, -D * .5, .8, 2.2, .8, 9, 0xc89a84); g.box(W * .45, h + H * .85 + 1.12, -D * .5, .98, .16, .98, 9); }
  g.base = -1e4; g.top = 1e4;
}

export function bridgeGeometry(g, z) {
  const span = 12.6, rise = 7.4, sp = .9, deck = x => 10.7 - 6.4 * (Math.abs(x) / 46) ** 1.6, depth = 7;
  const s = new THREE.Shape(); s.moveTo(-46, -2); s.lineTo(46, -2); for (let i = 0; i <= 40; i++) { const x = 46 - i * 2.3; s.lineTo(x, deck(x)); } s.closePath();
  const arch = (c, a, b, y0) => { const h = new THREE.Path(); h.moveTo(c - a, -1.9); h.lineTo(c - a, y0); for (let i = 1; i <= 32; i++) { const t = Math.PI * (1 - i / 32); h.lineTo(c + a * Math.cos(t), y0 + b * Math.sin(t)); } h.lineTo(c + a, -1.9); h.closePath(); s.holes.push(h); };
  const side = [[-20.6, 4.6, 3.6, 2.1], [20.6, 4.6, 3.6, 2.1]]; arch(0, span, rise, sp); side.forEach(a => arch(...a));
  g.at(0, 0, z); g.base = -.5;
  g.add(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 1 }), 9, 0xffffff, new THREE.Matrix4().makeTranslation(0, 0, -depth / 2), p => Math.abs(p.z) < depth / 2 - .01 ? .5 : 1);
  g.base = -1e4;
  // Arch stones, parapets, piers.
  for (const f of [-1, 1]) {
    for (const [c, a, b, y0, n] of [[0, span, rise, sp, 27], ...side.map(q => [...q, 13])]) for (let i = 0; i < n; i++) { const t = Math.PI * (i + .5) / n, w = Math.PI * (a + b) / 2 / n * .93, px = c + (a + .38) * Math.cos(t), py = y0 + (b + .38) * Math.sin(t); g.box(px, py, f * (depth / 2 + .02), .8, w, .24, 9, i % 2 ? 0xf6e6d2 : 0xd8c8b8, { rz: Math.atan2(a * Math.sin(t), b * Math.cos(t)) }); }
    for (let i = 0; i < 40; i++) { const x0 = -46 + i * 2.3, x1 = x0 + 2.3, y0 = deck(x0), y1 = deck(x1), a = Math.atan2(y1 - y0, 2.3); g.box((x0 + x1) / 2, (y0 + y1) / 2 + .5, f * (depth / 2 - .2), 2.34, 1.1, .42, 9, 0xffffff, { rz: a }); g.box((x0 + x1) / 2, (y0 + y1) / 2 + 1.1, f * (depth / 2 - .2), 2.34, .18, .62, 9, 0xf0e4d6, { rz: a }); }
    for (const c of [-14.3, 14.3]) { const zf = f * depth / 2, A = V(c - 1.6, -2, zf), B = V(c + 1.6, -2, zf), C = V(c, -2, zf + f * 2.1), up = p => V(p.x, 4.2, p.z), T = V(c, 5.6, zf); const F = f > 0 ? [[A, C], [C, B]] : [[C, A], [B, C]]; for (const [p, q] of F) { g.quad(p, q, up(q), up(p), 9); g.tri(up(p), up(q), T, 9); } }
  }
  // Finish banner: chequered cloth hung on the upstream parapet.
  for (let i = 0; i < 22; i++) for (let j = 0; j < 2; j++) { const x = -8.8 + i * .8, y = deck(x) + .2 - j * .8; const k = (i + j) % 2; g.quad(V(x, y - .8, 3.78), V(x + .8, y - .8, 3.78), V(x + .8, y, 3.78), V(x, y, 3.78), 13, k ? 0xf6f0e4 : 0x15130f); }
  return deck;
}
