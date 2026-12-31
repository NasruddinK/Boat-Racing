// Trees: a branching skeleton with sprite leaves on the twigs, in two levels of detail, plus bank grass.
import * as THREE from 'three';
import { STEP, Q } from './config.js';
import { cx, hw, stretch, height, village, noise, rng, lerp, ss, clamp } from './world.js';
import { Geo } from './geo.js';
import { solid, leafMat } from './materials.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const KIND = [ // broad crown, slim birch, pine, bush
  { c: [0, 7.6, 0], r: [4.3, 3.7, 4.3], sprite: 0, cards: 330, size: 1.75 }, { c: [0, 8.6, 0], r: [2.5, 5.2, 2.5], sprite: 2, cards: 260, size: 1.6 },
  { c: [0, 8.2, 0], r: [3.3, 7.6, 3.3], sprite: 1, cards: 250, size: 2.1 }, { c: [0, 1.2, 0], r: [1.9, 1.5, 1.9], sprite: 2, cards: 80, size: 1.25 }];

function leaves(cards, k) {
  const P = [], N = [], T = [], A = [], ix = [];
  for (const { p, x, y, s, h, ao } of cards) {
    const i = P.length / 3; const n = p.clone().sub(V(...k.c)).divide(V(...k.r)); const d = n.length(); n.divide(V(...k.r)).normalize().lerp(V(0, 1, 0), .22).normalize();
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const q = p.clone().addScaledVector(x, a * s / 2).addScaledVector(y, b * s / 2); P.push(q.x, q.y, q.z); N.push(n.x, n.y, n.z); T.push((a + 1) / 2, (b + 1) / 2); A.push(k.sprite, clamp(d * .5 + b * .12, 0, 1), h, ao ?? clamp(.12 + .95 * ss(.25, 1.02, d) * lerp(.62, 1, ss(-1, .6, (p.y - k.c[1]) / k.r[1])), 0, 1)); });
    ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(ix); return g;
}

function grow(type) {
  const k = KIND[type], r = rng(100 + type * 7), wood = new Geo(), far = new Geo(), tips = [], cards = [], tint = [0xffffff, 0xf0ece4, 0xc8a890, 0xe0d0c0][type];
  const inside = p => p.clone().sub(V(...k.c)).divide(V(...k.r)).length();
  const limb = (a, d, len, rad, lv) => { // bend, taper, split
    const n = lv ? 3 : 4; let p = a.clone(), dir = d.clone();
    for (let i = 0; i < n; i++) {
      const q = p.clone().addScaledVector(dir, len / n), r0 = lerp(rad, rad * .45, i / n), r1 = lerp(rad, rad * .45, (i + 1) / n);
      wood.tube(p, q, r0, r1, lv > 1 ? 4 : lv ? 5 : 8, 4, tint, lv ? .5 : [i ? .8 : .45, .7]);
      if (lv >= 1) tips.push(q.clone()); dir.add(V(r() - .5, r() * .3 - .02, r() - .5).multiplyScalar(.42)).normalize(); p = q;
      if (lv < 2 && i) for (let j = 0; j < 2; j++) { const s = V(r() - .5, .15 + r() * .5, r() - .5).normalize().lerp(dir, .3).normalize(); if (inside(p.clone().addScaledVector(s, len * .5)) < 1.05) limb(p, s, len * (.5 + r() * .2), r1 * .6, lv + 1); }
    }
  };
  if (type < 2) {
    const H = type ? 12.4 : 5; let p = V(0, 0, 0); const R = type ? .2 : .36, n = type ? 7 : 4;
    wood.tube(V(0, -.3, 0), V(0, .5, 0), R * 1.7, R * 1.08, 9, 4, tint, [.35, .6]);
    for (let i = 0; i < n; i++) { const q = V((r() - .5) * .3 * (i + 1) / 2, H * (i + 1) / n, (r() - .5) * .3 * (i + 1) / 2), a = lerp(R, R * (type ? .2 : .62), i / n), b = lerp(R, R * (type ? .2 : .62), (i + 1) / n); if (i === 0) p = V(0, .4, 0); wood.tube(p, q, a, b, 9, 4, tint, [.7, .7]); p = q;
      if (q.y > (type ? 3.6 : 2.7)) for (let j = 0; j < (type ? 4 : 3); j++) { const t = j * 2.1 + i * 1.3 + r(), s = V(Math.cos(t), type ? .75 : .45 + r() * .7, Math.sin(t)).normalize(); limb(q, s, type ? 2.3 * (1.15 - q.y / 15) + .5 : 3.6, b * .55, 1); } }
    if (!type) limb(p, V(.05, 1, 0).normalize(), 4.4, .2, 1);
    far.tube(V(0, -.3, 0), V(0, H, 0), R * 1.2, R * .5, 5, 4, tint, [.45, .7]);
  } else if (type === 2) {
    wood.tube(V(0, -.3, 0), V(0, 15.4, 0), .3, .03, 8, 4, tint, [.4, .7]); far.tube(V(0, -.3, 0), V(0, 14, 0), .3, .05, 5, 4, tint, [.4, .7]);
    const W = 17; for (let i = 0; i < W; i++) { const y = 2 + i * .8, R = 3.5 * (1 - i / W) ** .85 + .25, m = Math.max(4, Math.round(8 * (1 - i / W) + 3));
      for (let j = 0; j < m; j++) { const t = j / m * 6.283 + i * 2.4 + r() * .4, o = V(Math.cos(t), 0, Math.sin(t)), dr = -.24 - r() * .16, L = R * (.85 + r() * .3), dir = o.clone().setY(dr).normalize(), side = V(-o.z, 0, o.x).addScaledVector(V(0, 1, 0), (r() - .5) * .5).normalize(); if (i < 9) wood.tube(V(0, y, 0), V(0, y, 0).addScaledVector(dir, L * .8), .05, .015, 3, 4, tint, .4);
        const c = Math.max(1, Math.round(L / 1.5)); for (let q = 0; q < c; q++) { const d = L * (q + .75) / c; cards.push({ p: V(0, y, 0).addScaledVector(dir, d - .2), x: side, y: dir, s: Math.min(2.3, L * .7 + .7), h: r(), ao: clamp(.22 + .8 * d / (R + .1), .2, 1) }); } } }
  } else { for (let i = 0; i < 9; i++) { const t = i * .7; wood.tube(V(0, -.1, 0), V(Math.cos(t) * 1.1, 1.5 + r() * .7, Math.sin(t) * 1.1), .05, .015, 3, 4, tint, .4); } far.tube(V(0, 0, 0), V(0, .8, 0), .05, .02, 3, 4, tint, .4); }
  if (type !== 2) { // hang sprays on the twigs, then fill the crown's skin
    const n = Math.round(k.cards * Q.cards); for (let i = 0; i < n; i++) {
      let p; if (tips.length && i < n * .62) { p = tips[Math.floor(r() * tips.length)].clone().add(V(r() - .5, r() - .4, r() - .5).multiplyScalar(1.1)); if (inside(p) > 1.12) p.sub(V(...k.c)).multiplyScalar(.85).add(V(...k.c)); }
      else { const d = V(r() * 2 - 1, r() * 1.8 - .8, r() * 2 - 1).normalize(), b = .8 + .22 * noise(d.x * 2.2 + 9, d.y * 2.2 + d.z * 3 + type * 5); p = d.multiplyScalar(b * (.8 + r() * .22)).multiply(V(...k.r)).add(V(...k.c)); if (p.y < .25) p.y = .25 + r() * .3; }
      const x = V(r() - .5, (r() - .5) * .7, r() - .5).normalize(), y = V(r() - .5, r() - .1, r() - .5).cross(x).normalize(); cards.push({ p, x, y, s: k.size * (.75 + r() * .5), h: r() });
    }
  }
  const few = []; const keep = type === 2 ? .3 : .24; cards.forEach((c, i) => { if ((i * .6180339) % 1 < keep) few.push({ ...c, s: c.s * (type === 2 ? 1.55 : 1.75) }); });
  return [{ wood: wood.build(), leaf: leaves(cards, k) }, { wood: far.build(), leaf: leaves(few, k) }];
}

export function foliage(trees, scene) {
  const wm = solid({ defines: { WET: 0 } }), lm = leafMat(), sets = [], M = new THREE.Matrix4();
  for (let t = 0; t < 4; t++) { const count = trees.filter(q => q.type === t).length; grow(t).forEach((g, lod) => {
    const cap = Math.max(1, count), a = new THREE.InstancedMesh(g.wood, wm, cap), b = new THREE.InstancedMesh(g.leaf, lm, cap); b.instanceMatrix = a.instanceMatrix; a.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const m of [a, b]) { m.frustumCulled = false; m.userData.cast = true; m.userData.far = lod === 1; m.count = 0; scene.add(m); } b.userData.leaf = true; sets.push({ t, lod, a, b });
  }); }
  for (const q of trees) q.m = new THREE.Matrix4().makeRotationY(q.r).scale(V(q.s, q.s * (.92 + (q.r % 1) * .2), q.s)).setPosition(q.x, q.y, q.z);

  // Grass tufts and reeds, only near the camera.
  const r = rng(77), G = []; for (let i = 0; i < Q.grass * 9 && G.length < Q.grass; i++) { const z = 60 - r() * 1700, s = r() < .5 ? -1 : 1, reed = r() < .3, e = reed ? -.9 + r() * 1.5 : .4 + r() * r() * 15, x = cx(z) + s * (hw(z) + e) * stretch(z), v = village(z); if (v > .02 && e < 9) continue; if (reed && noise(x * .06, z * .06 + 50) < .5) continue; const y = height(x, z); if (y < -.7) continue; const k = reed ? 1.5 + r() * .8 : .5 + r() * .55; G.push({ z, m: new THREE.Matrix4().makeRotationY(r() * 6.28).scale(V(k * (reed ? .7 : 1.25), k, k * (reed ? .7 : 1.25))).setPosition(x, y - .06, z) }); }
  G.sort((a, b) => b.z - a.z);
  const gc = [0, 1, 2].map(i => { const a = i * 1.05; return { p: V(0, .5, 0), x: V(Math.cos(a), 0, Math.sin(a)), y: V(0, 1, 0), s: 1, h: i / 3, ao: 1 }; });
  const gg = leaves(gc, { c: [0, -2, 0], r: [1, 1, 1], sprite: 3 }); { const n = gg.attributes.normal, a = gg.attributes.aux, p = gg.attributes.position; for (let i = 0; i < n.count; i++) { n.setXYZ(i, 0, 1, 0); a.setY(i, p.getY(i)); a.setW(i, lerp(.3, 1, p.getY(i))); } }
  const grass = new THREE.InstancedMesh(gg, lm, G.length || 1); grass.frustumCulled = false; grass.count = 0; grass.userData.grass = true; scene.add(grass);

  let lx = 1e9, lz = 1e9;
  return { sets, version: 0, update(c) {
    if (Math.hypot(c.x - lx, c.z - lz) < 9) return; lx = c.x; lz = c.z; this.version++;
    const n = new Array(8).fill(0);
    for (const q of trees) { const d = Math.hypot(q.x - c.x, q.z - c.z); if (d > Q.farTree || q.z > c.z + 130) continue; const i = q.type * 2 + (d < Q.nearTree && q.z < c.z + 45 ? 0 : 1); q.m.toArray(sets[i].a.instanceMatrix.array, n[i]++ * 16); }
    sets.forEach((s, i) => { s.a.count = s.b.count = n[i]; s.a.instanceMatrix.needsUpdate = true; });
    let k = 0; for (const q of G) { if (q.z > c.z + 6) continue; if (q.z < c.z - Q.grassDist) break; q.m.toArray(grass.instanceMatrix.array, k++ * 16); } grass.count = k; grass.instanceMatrix.needsUpdate = true;
  } };
}
