// Lays out the valley: terrain, trees, rocks, village and bridge.
import * as THREE from 'three';
import { STEP, Q, LOW } from './config.js';
import { FIN, cx, hw, stretch, height, village, offset, noise, rng, lerp, ss, clamp } from './world.js';
import { Geo, house, bridgeGeometry, rockGeometry } from './geo.js';
import { solid, terrainMat } from './materials.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const rocks = [];

function placeTrees() {
  const r = rng(11), T = []; let guard = 0;
  while (T.length < Q.trees && guard++ < 40000) {
    const z = 60 - r() * 2020, side = r() < .5 ? -1 : 1, near = r() < .72, e = near ? 3.5 + r() * r() * 34 : 25 + r() * 190, d = side * (hw(z) + e), x = cx(z) + d * stretch(z);
    const v = village(z); if (v > .1 && e < 85) continue;
    // Clearings let the low sun reach the water.
    if (noise(x * .016 + 9, z * .016) < (near ? .36 : .34)) continue;
    const y = height(x, z); if (y < .5 || y > 75) continue;
    const gap = near ? 3.6 : 5; if (T.some(t => Math.abs(t.z - z) < gap && (t.x - x) ** 2 + (t.z - z) ** 2 < gap * gap)) continue;
    const k = r(), pine = noise(x * .01, z * .01 + 40) + ss(20, 60, y) * .5; let type = pine > .62 ? 2 : k < .5 ? 0 : k < .74 ? 1 : 3; if (e < 7 && r() < .5) type = 3;
    T.push({ x, y: y - .15, z, type, s: (.75 + r() * .55), r: r() * 6.28, e });
  }
  return T.sort((a, b) => b.z - a.z);
}

function terrain(trees, scene) {
  const cols = [], push = f => cols.push(f), W = [0, .3, .55, .74, .86, .94, 1], E = [.7, 1.5, 2.4, 3.6, 5.2, 7, 9.2, 12, 15, 19, 24, 30, 37, 45, 55, 67, 82, 100, 124, 152, 186, 226, 274, 330, 395, 470, 560, 665, 790, 930];
  for (const e of [...E].reverse()) push(z => -(hw(z) + e)); for (const k of [...W].reverse()) push(z => -k * hw(z)); for (const k of W.slice(1)) push(z => k * hw(z)); for (const e of E) push(z => hw(z) + e);
  const n = cols.length, step = LOW ? 5 : 3.5, m = terrainMat(), bucket = new Map(), group = new THREE.Group();
  for (const t of trees) { const k = Math.floor(t.z / 10); (bucket.get(k) || bucket.set(k, []).get(k)).push(t); }
  const ao = (x, z) => { let o = 1; const k = Math.floor(z / 10); for (let i = -1; i <= 1; i++) for (const t of bucket.get(k + i) || []) { const R = [4.6, 2.9, 3.4, 2][t.type] * t.s, q = Math.hypot(t.x - x, t.z - z) / R; if (q < 1.25) o *= 1 - .68 * ss(1.25, .1, q); } return Math.max(.16, o); };
  for (let z0 = 240; z0 > -2130; z0 -= 28 * step) {
    const P = [], N = [], I = [], ix = [], R = 28;
    for (let j = 0; j <= R; j++) { const z = z0 - j * step, s = stretch(z), w = hw(z), v = village(z), c = cx(z);
      for (let i = 0; i < n; i++) {
        const d = cols[i](z), x = c + d * s, e = Math.abs(d) - w, y = height(x, z, STEP < 1), q = e > 150 ? 4 : .9;
        const nx = height(x - q, z, STEP < 1) - height(x + q, z, STEP < 1), nz = height(x, z - q, STEP < 1) - height(x, z + q, STEP < 1), l = Math.hypot(nx, 2 * q, nz);
        P.push(x, y, z); N.push(nx / l, 2 * q / l, nz / l); I.push(e, v, e > -3 && e < 220 ? ao(x, z) : 1, noise(x * .03, z * .03 + 77));
      } }
    for (let j = 0; j < R; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(I, 4)); g.setIndex(ix); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m); mesh.userData.cast = true; group.add(mesh);
  }
  scene.add(group);
}

function placeRocks(scene) {
  const r = rng(5), M = solid(), parts = [new Geo(), new Geo(), new Geo(), new Geo(), new Geo(), new Geo()], G = [1, 2, 3, 4].map(rockGeometry);
  const put = (x, y, z, s) => { const b = parts[clamp(Math.floor(-z / 300), 0, 5)], m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r() * .5, r() * 6.3, r() * .5)).scale(V(s * (.8 + r() * .5), s * (.7 + r() * .5), s * (.8 + r() * .5))).setPosition(x, y, z); b.add(G[Math.floor(r() * 4)], 0, new THREE.Color().setScalar(.8 + r() * .35), m, p => ss(-1.2 * s, .4 * s, p.y - y) * .6 + .4); };
  for (let i = 0; i < 190; i++) { const z = 30 - r() * 1290, s = r() < .5 ? -1 : 1, e = -1.4 + r() * 3.2, x = cx(z) + s * (hw(z) + e) * stretch(z); put(x, Math.max(-.4, height(x, z)) - .1, z, .4 + r() * 1.1); }
  for (let i = 0; i < 17; i++) { const z = -170 - i * 62 - r() * 25, s = i % 2 ? -1 : 1, d = s * hw(z) * (.7 + r() * .1), x = cx(z) + d * stretch(z), R = 1.3 + r() * .7; put(x, .05, z, R); put(x + r() * 2 - 1, -.35, z + 1.8, R * .6); rocks.push({ x, z, r: R * .95 }); }
  for (const b of parts) if (b.p.length) { const m = new THREE.Mesh(b.build(), M); m.userData.cast = true; scene.add(m); }
}

function buildVillage(scene) {
  const r = rng(21), g = new Geo(), wall = [0xfff2dc, 0xf6d9b0, 0xf2c39c, 0xe9e4da, 0xf5dfc4, 0xe8b594], sh = [0x3f6b63, 0x7a3b2c, 0x3d5878, 0x6d6a3a], tile = [0xffffff, 0xf0d8c8, 0xe0c4b8];
  const taken = [];
  for (const row of [0, 1, 2]) for (const s of [-1, 1]) for (let z = -1300; z > -1560;) {
    const w = 6 + r() * 2.6, d = 6.5 + r() * 3.5, h = [3.4, 5.9, 8.2][Math.min(2, Math.floor(r() * 2.7))], e = [10.5, 27, 46][row] + r() * 3;
    if (Math.abs(z - FIN) < 11 || r() < [.06, .16, .3][row] || (s > 0 && row === 1 && z < -1366 && z > -1400)) { z -= 10; continue; }
    const x = cx(z) + s * (hw(z) + e) * stretch(z), y = height(x, z);
    house(g, x, y - .25, z, (r() < .55 ? -s * Math.PI / 2 : 0) + (r() - .5) * .16, w, d, h, 0, { rng: r, wall: wall[Math.floor(r() * 6)], shutter: r() < .75 ? sh[Math.floor(r() * 4)] : 0, tile: tile[Math.floor(r() * 3)], timber: r() < .4, wood: 0x6a4c3a });
    z -= Math.max(w, d) + 1.6 + r() * 3;
  }
  // Church.
  { const z = -1383, x = cx(z) + (hw(z) + 31), y = height(x, z) - .3; house(g, x, y, z, 0, 9, 17, 7.5, 0, { rng: r, wall: 0xf4ead8, roof: 6, noChimney: 1 }); g.at(x, y, z + 11); g.base = y; g.box(0, 8.5, 0, 5, 17.5, 5, 7, 0xf4ead8); g.box(0, .8, 0, 5.3, 1.8, 5.3, 9); g.box(0, 17.3, 0, 5.6, .4, 5.6, 9); g.base = -1e4; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.box(Math.sin(a) * 2.5, 14.4, Math.cos(a) * 2.5, 1.3, 2.6, .12, 12, 0x201c1a, { ry: a }); } const q = [V(-2.9, 17.5, 2.9), V(2.9, 17.5, 2.9), V(2.9, 17.5, -2.9), V(-2.9, 17.5, -2.9)], T = V(0, 28.5, 0); for (let i = 0; i < 4; i++) g.tri(q[i], q[(i + 1) % 4], T, 8, 0xd8c0b8); g.tube(V(0, 28, 0), V(0, 30.4, 0), .06, .06, 6, 12); g.box(0, 29.8, 0, .9, .1, .1, 12); }
  // Quay walls with a stone lip, mooring posts, steps of planks.
  g.at(); g.base = -.6;
  for (const s of [-1, 1]) for (let z = -1298; z > -1556; z -= 4) {
    const a = z, b = z - 4, X = (q, o) => cx(q) + s * (hw(q) + o) * stretch(q), A = V(X(a, .1), -2.2, a), B = V(X(b, .1), -2.2, b), up = (p, y) => V(p.x, y, p.z), y = 2.32;
    s < 0 ? g.quad(A, B, up(B, y), up(A, y), 9) : g.quad(B, A, up(A, y), up(B, y), 9);
    const A2 = V(X(a, 1.3), y + .1, a), B2 = V(X(b, 1.3), y + .1, b), A1 = V(X(a, -.1), y + .1, a), B1 = V(X(b, -.1), y + .1, b); s < 0 ? g.quad(A1, B1, B2, A2, 9, 0xf4e8da) : g.quad(B1, A1, A2, B2, 9, 0xf4e8da);
    const dn = p => V(p.x, p.y - .28, p.z); s < 0 ? g.quad(dn(A1), dn(B1), B1, A1, 9, 0xf4e8da) : g.quad(dn(B1), dn(A1), A1, B1, 9, 0xf4e8da);
    if (r() < .3) g.tube(V(X(a, .7), 2.2, a), V(X(a, .7), 3, a), .13, .11, 8, 5, 0x806a58, 1, true);
  }
  g.base = -1e4;
  const jetty = (z, s, len) => { const x = cx(z) + s * (hw(z) + 1) * stretch(z); for (let i = 0; i < len; i++) { g.box(x - s * (i + .5) * 1, .92, z, .92, .09, 2.2, 5, new THREE.Color().setScalar(.75 + r() * .4)); if (i % 3 === 1) for (const q of [-1, 1]) g.tube(V(x - s * i, -2.5, z + q * 1.15), V(x - s * i, 1.5, z + q * 1.15), .12, .11, 8, 5, 0x9a8676, [.4, 1], true); } for (const q of [-1, 1]) g.box(x - s * len / 2, .78, z + q * .9, len, .16, .12, 5, 0x907a68, { ao: .6 }); };
  jetty(-1336, -1, 6); jetty(-1350, 1, 5); jetty(-1476, 1, 6); jetty(4, -1, 7); jetty(-560, 1, 6); jetty(-905, -1, 6);
  // Start gate: two striped posts and a string of flags.
  for (const s of [-1, 1]) { const x = cx(-8) + s * 17.5; for (let i = 0; i < 6; i++) g.tube(V(x, -2 + i * 1.5, -8), V(x, -.5 + i * 1.5, -8), .16, .16, 10, 11, i % 2 ? 0xf4ead8 : 0xc23a26, 1, true); }
  const sag = x => 6.6 - 2 * (1 - (x / 17.5) ** 2) * .8; for (let i = 0; i < 30; i++) { const x0 = -17.5 + i * 35 / 30, x1 = x0 + 35 / 30, c = [0xc23a26, 0xf4ead8, 0x2f6f73, 0xe2a83a][i % 4], o = cx(-8); g.tube(V(o + x0, sag(x0), -8), V(o + x1, sag(x1), -8), .018, .018, 4, 11, 0xf4ead8); const xm = (x0 + x1) / 2; for (const f of [1, -1]) g.tri(V(o + xm - .4 * f, sag(xm), -8), V(o + xm, sag(xm) - .85, -8), V(o + xm + .4 * f, sag(xm), -8), 13, c); }
  const deck = bridgeGeometry(g, FIN); g.at();
  // Onlookers on the bridge and the quay.
  const sph = new THREE.SphereGeometry(1, 10, 8), man = (x, y, z) => { const c = new THREE.Color().setHSL(r(), .35, .25 + r() * .3), h = .92 + r() * .16; g.tube(V(x, y, z), V(x, y + 1.05 * h, z), .2, .23, 8, 13, c, [.5, 1]); g.tube(V(x, y + 1.05 * h, z), V(x, y + 1.42 * h, z), .23, .1, 8, 13, c); g.add(sph, 13, 0xd9a07c, new THREE.Matrix4().makeScale(.12, .15, .13).setPosition(x, y + 1.6 * h, z)); };
  for (let i = 0; i < 20; i++) { const x = -13 + r() * 26; man(x, deck(x) + .1, FIN + 2.5 - r() * .7); }
  for (let i = 0; i < 26; i++) { const z = -1310 - r() * 150, s = r() < .5 ? -1 : 1; if (Math.abs(z - FIN) < 6) continue; const x = cx(z) + s * (hw(z) + 1.8 + r() * 3); man(x, height(x, z), z); }
  const m = new THREE.Mesh(g.build(), solid({ side: THREE.DoubleSide })); m.userData.cast = true; scene.add(m);
}

function simpleTrees(trees, scene) {
  const g = new Geo(); g.tube(V(0, 0, 0), V(0, 4, 0), .35, .25, 7, 4, 0xffffff); g.add(new THREE.IcosahedronGeometry(3.4, 1), 2, 0xffffff, new THREE.Matrix4().makeTranslation(0, 7, 0));
  const c = new Geo(); c.tube(V(0, 0, 0), V(0, 3, 0), .3, .25, 7, 4, 0xffffff); c.add(new THREE.ConeGeometry(2.8, 11, 8), 2, 0xb0d0b0, new THREE.Matrix4().makeTranslation(0, 8, 0));
  for (const [geo, f] of [[g, t => t.type !== 2], [c, t => t.type === 2]]) { const L = trees.filter(f), m = new THREE.InstancedMesh(geo.build(), solid(), L.length); L.forEach((t, i) => m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(t.r).scale(V(1, 1, 1).multiplyScalar(t.s * (t.type === 3 ? .4 : 1))).setPosition(t.x, t.y, t.z))); m.frustumCulled = false; scene.add(m); }
}

export async function buildScene(scene, tick) {
  const trees = placeTrees(); await tick('Raising the hills', .2);
  terrain(trees, scene); await tick('Building the village', .45);
  placeRocks(scene); buildVillage(scene); await tick('Planting the banks', .6);
  let foliage = { update() { } };
  if (STEP < 1) simpleTrees(trees, scene); else foliage = (await import('./trees.js')).foliage(trees, scene);
  return { trees, foliage };
}
