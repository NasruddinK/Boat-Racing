// Race rules and boat handling. No rendering in here; everything runs at a fixed 60 Hz.
import { FIN, cx, dcx, hw, stretch, offset, clamp, lerp, ss } from './world.js';
import { rocks } from './scene.js';

const DT = 1 / 60;
export const CREW = [
  { name: 'You', team: 0xc2331f, dark: 0x3a1410, helmet: 0xf3ead8 },
  { name: 'Teal', team: 0x1f7f86, dark: 0x10292c, helmet: 0xe2a83a, vmax: 23.7, lane: .34, wob: .16, ph: .5 },
  { name: 'Ochre', team: 0xe0a02a, dark: 0x3c2a10, helmet: 0xc2331f, vmax: 23.2, lane: -.36, wob: .2, ph: 2.2 },
  { name: 'Ivory', team: 0xefe4cf, dark: 0x24303c, helmet: 0x24303c, vmax: 24.0, lane: .02, wob: .34, ph: 4 },
];

export class Race {
  constructor() { this.reset(); }
  reset() {
    this.t = -3.4; this.state = 'grid'; this.acc = 0; this.order = []; this.bump = 0;
    const X = [-4, 4.5, -11.5, 12]; this.boats = CREW.map((c, i) => ({ i, x: cx(0) + X[i], z: [2, -1, -3, 1][i], yaw: 0, dir: 0, v: 0, steer: 0, roll: 0, pitch: 0, time: 0, done: false, draft: 0, thr: 0 }));
  }
  get player() { return this.boats[0]; }
  start() { this.reset(); this.state = 'race'; }
  place(b) { return b.done ? this.order.indexOf(b) + 1 : 1 + this.boats.filter(o => o !== b && (o.done || o.z < b.z)).length; }
  update(dt, input) { this.acc = Math.min(this.acc + dt, .1); let n = 0; while (this.acc >= DT) { this.acc -= DT; this.tick(input); n++; } return n; }
  tick(input) {
    if (this.state === 'grid') return;
    this.t += DT; const go = this.t >= 0, P = this.player; this.bump *= .9;
    for (const b of this.boats) {
      let steer = 0, vmax = 26, thr = go ? 1 : 0, c = CREW[b.i];
      if (b.i === 0 && !input.auto && !b.done) { steer = input.steer; if (input.brake) { thr = .25; } }
      else {
        // Look ahead along the river and aim for a lane; duck around slower traffic and rocks.
        const la = 15 + b.v * .55, z = b.z - la; let k = b.i ? c.lane + c.wob * Math.sin(b.z * .012 + c.ph) : 0; if (z < -1260) k *= .55; let off = k * hw(z);
        for (const o of this.boats) { const f = b.z - o.z; if (o !== b && f > 0 && f < 15 && o.v < b.v + 1.5) { const s = offset(o.x, o.z) - offset(b.x, b.z); if (Math.abs(s) < 3.2) off -= Math.sign(s || 1) * 4.5; } }
        for (const r of rocks) { const f = b.z - r.z; if (f > 0 && f < 40) { const ro = offset(r.x, r.z); if (Math.abs(ro - off) < r.r + 2.6) off = ro - Math.sign(ro) * (r.r + 3.2); } }
        const lim = hw(z) - 4; off = clamp(off, -lim, lim);
        const tx = cx(z) + off * stretch(z), want = Math.atan2(-(tx - b.x), b.z - z); steer = clamp((want - b.yaw) * 3.2, -1, 1);
        if (b.i) { const gap = P.z - b.z; vmax = c.vmax * (1 - clamp(gap / 400, -.05, .06)); } if (b.done) { thr = b.z < FIN - 95 ? 0 : .35; }
      }
      // Slipstream: sit behind another boat for a little extra speed.
      let d = 0; for (const o of this.boats) if (o !== b) { const f = b.z - o.z; if (f > 4 && f < 26 && Math.abs(offset(o.x, o.z) - offset(b.x, b.z)) < 2.4) d = 1; }
      b.draft += (d - b.draft) * .04; if (!b.i) vmax += b.draft * 2.4;
      b.steer += (steer - b.steer) * .13; b.thr = thr;
      b.v += ((thr * vmax - b.v) * (thr * vmax > b.v ? .62 : .5) - Math.abs(b.steer) * b.v * .045) * DT;
      b.yaw += b.steer * 1.05 * (b.v / (b.v + 7)) * DT; b.dir += (b.yaw - b.dir) * 3.4 * DT;
      b.x -= Math.sin(b.dir) * b.v * DT; b.z -= Math.cos(b.dir) * b.v * DT;
      b.roll += (b.steer * .3 * ss(3, 20, b.v) - b.roll) * .08; b.pitch += (.03 + .075 * ss(2, 14, b.v) - b.v * .0012 - b.pitch) * .05;
      // Banks: glance off, lose speed. The bridge's piers narrow the river.
      const under = Math.abs(b.z - FIN) < 7, w = under ? 11.4 : hw(b.z) - 1.9, o = offset(b.x, b.z);
      if (Math.abs(o) > w) {
        const s = Math.sign(o), slope = Math.atan(dcx(b.z)), into = (b.dir - slope) * -s; b.x = cx(b.z) + s * w * stretch(b.z);
        if (into > .02) { b.v *= 1 - Math.min(.35, into * .55); b.dir = slope + s * into * .25; b.yaw = lerp(b.yaw, slope + s * .12, .35); if (!b.i) this.bump = Math.max(this.bump, into * 1.5); }
        if (b.v > 13) b.v *= .994;
      }
      for (const r of rocks) { const dx = b.x - r.x, dz = b.z - r.z, q = Math.hypot(dx, dz), R = r.r + 1.3; if (q < R) { b.x += dx / q * (R - q); b.z += dz / q * (R - q); b.v = Math.max(b.v * .9, 5); const s = Math.sign(offset(r.x, r.z)); b.x -= s * .07; b.yaw += s * .035; if (!b.i) this.bump = Math.max(this.bump, .7); } }
      if (go && !b.done) { b.time = this.t; if (b.z <= FIN) { b.done = true; this.order.push(b); if (!b.i) this.state = 'finish'; } }
    }
    // Boats shoulder each other aside: two discs per hull.
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const a = this.boats[i], b = this.boats[j]; if (Math.hypot(a.x - b.x, a.z - b.z) > 7) continue;
      for (const p of [-1.6, 1.6]) for (const q of [-1.6, 1.6]) { const dx = (b.x - Math.sin(b.yaw) * q) - (a.x - Math.sin(a.yaw) * p), dz = (b.z - Math.cos(b.yaw) * q) - (a.z - Math.cos(a.yaw) * p), l = Math.hypot(dx, dz) || .01, o = 2.15 - l; if (o > 0) { const k = o * .5 / l; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; const m = (a.v + b.v) / 2; a.v = lerp(a.v, m, .06); b.v = lerp(b.v, m, .06); if (!i) this.bump = Math.max(this.bump, .35); } } }
  }
}
