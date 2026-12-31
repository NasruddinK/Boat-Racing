// Droplets and mist. Each particle is written once at birth; the vertex shader integrates drag and gravity.
import * as THREE from 'three';
import { Q } from './config.js';
import { mat, SHADE } from './glsl.js';

const VS = /* glsl */`
in vec4 iA, iB; in vec2 iC; uniform float uMist, uTall; out vec2 vQ; out vec4 vCol; out float vSd;
${SHADE.replace(/float ign[^\n]*\n/, '').replace(/float pcf[^\n]*\n/, '').replace(/float sunVis[\s\S]*?\n}\n/, 'float sunVis(vec3 P, vec3 N){ return 1.; }\n')}
void main(){
  float t = uTime-iA.w, life = iB.w; gl_Position = vec4(2.,2.,2.,1.); vQ = position.xy; vCol = vec4(0.); vSd = iC.y; if(t<0.||t>life) return;
  float kd = mix(.9,2.6,uMist), e = exp(-kd*t); vec3 g = vec3(0.,mix(-9.81,-.5,uMist),0.);
  vec3 p = iA.xyz + iB.xyz*(1.-e)/kd + .5*g*t*t, v = iB.xyz*e + g*t; if(p.y<-.12) return;
  vec4 c = viewMatrix*vec4(p,1.); vec3 vv = mat3(viewMatrix)*v; float r0 = iC.x*mix(1.,1.+t*3.2,uMist), r = max(r0, -c.z/(projectionMatrix[1][1]*uTall*.9)); // never thinner than about a pixel
  vec2 d = vv.xy; float l = length(d); d = l>1e-3 ? d/l : vec2(0.,1.); float len = mix(r + l*.02, r, uMist); // streak along the motion
  c.xy += mat2(vec2(d.y,-d.x),d)*(position.xy*vec2(r,len)); gl_Position = projectionMatrix*c;
  float vis = 1.;
  #if STEP >= 6
  vec3 a=(uShM0*vec4(p,1.)).xyz; if(max(abs(a.x-.5),abs(a.y-.5))<.49) vis = texture(uSh0,vec3(a.xy,a.z-.0005)); 
  #endif
  vec3 V = normalize(cameraPosition-p); float f = pow(sat(dot(-V,uSun)),6.);
  vec3 col = uSunCol*vis*(.16+f*.8) + ambient(vec3(0.,1.,0.))*1.6; float k = t/life;
  float a0 = mix(.95*min(1.,r/len*2.5+.3)*mix(.5,1.,min(1.,r0/r)), .13, uMist)*ss(0.,.06,k)*ss(1.,mix(.6,.15,uMist),k)*ss(.8,3.,-c.z); vCol = vec4(col,a0);
}`;
const FS = /* glsl */`
in vec2 vQ; in vec4 vCol; in float vSd; uniform float uMist;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2))+vSd*50.)*43758.5); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
void main(){ float r=dot(vQ,vQ); if(r>1.) discard; float a=1.-r; if(uMist>.5) a*=a*(.35+.9*n(vQ*2.2)*n(vQ*5.+3.)*1.6); gl_FragColor=vec4(vCol.rgb,vCol.a*a); }`;

export const TALL = { value: 700 };

class Pool {
  constructor(n, mist) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.n = n; this.i = 0; this.from = 0; this.count = 0; this.at = ['iA', 'iB', 'iC'].map((k, j) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * (j < 2 ? 4 : 2)).fill(j ? 0 : -99), j < 2 ? 4 : 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, mat(VS, FS, { uniforms: { uMist: { value: mist }, uTall: TALL }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: mist ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor /* drops are already streaks: mask them out of the motion blur */ }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5 + mist;
  }
  add(x, y, z, t, vx, vy, vz, life, size, seed) { const i = this.i, [a, b, c] = this.at.map(q => q.array); a.set([x, y, z, t], i * 4); b.set([vx, vy, vz, life], i * 4); c.set([size, seed], i * 2); this.i = (i + 1) % this.n; this.count++; }
  flush() { // upload only the slots written since last frame
    if (!this.count) return; const c = Math.min(this.count, this.n), s = this.from, e = s + c; for (const a of this.at) { const k = a.itemSize; a.clearUpdateRanges(); a.addUpdateRange(s * k, Math.min(c, this.n - s) * k); if (e > this.n) a.addUpdateRange(0, (e - this.n) * k); a.needsUpdate = true; } this.from = this.i; this.count = 0;
  }
}

export class Spray {
  constructor(scene) { this.d = new Pool(Q.spray, 0); this.m = new Pool(Q.mist, 1); scene.add(this.d.mesh, this.m.mesh); this.meshes = [this.d.mesh, this.m.mesh]; this.acc = 0; }
  update(dt, time, boats, eye) {
    const R = Math.random, near = boats.filter(b => b.v > 5 && Math.hypot(b.x - eye.x, b.z - eye.z) < 170); this.acc = Math.min(this.acc + dt, .05);
    const total = this.acc * this.d.n / .5; this.acc = 0; if (!near.length) return;
    const wt = b => 1 / (18 + Math.hypot(b.x - eye.x, b.z - eye.z)), sum = near.reduce((s, b) => s + wt(b), 0); // most drops go to the boats you can see closely
    for (const b of near) {
      const p = b.v / 25, n = total * wt(b) / sum * p * p, fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), rx = -fz, rz = fx, turn = b.steer;
      for (let i = 0; i < n; i++) {
        if (R() > n - i) break; const back = R() * dt * b.v, t = time - R() * dt; let a, s, side, up, fw;
        if (R() < .6) { const sd = R() < .5 + turn * -.22 ? 1 : -1, k = R(); a = 2.1 - k * k * 4.9; const w = a > 0 ? .98 * (1 - (a / 3.3) ** 2.4) : .98; s = sd * (w + .06); const pw = .55 + R() * R() * 1.5; side = sd * (1.3 + R() * 2.9) * pw * p; up = (1.5 + R() * 2.7) * pw * p; fw = b.v * (.16 + R() * .3); }
        else { a = -3.25 - R() * .7; s = (R() - .5) * 1.5; side = s * 1.5 + (R() - .5) * 2.4; up = (1.8 + R() * 3.9) * p; fw = b.v * (.1 + R() * .28); }
        this.d.add(b.x + fx * (a - back) + rx * s, .08 + R() * .16, b.z + fz * (a - back) + rz * s, t, fx * fw + rx * side, up, fz * fw + rz * side, .34 + R() * .5, .004 + R() ** 3 * .012, R());
      }
      if (R() < dt * this.m.n / 1.7 / near.length * p) { const a = R() < .5 ? -3.4 : 1 - R() * 3, sd = R() < .5 ? 1 : -1, s = a < -3 ? (R() - .5) * 1.4 : sd * 1.1; this.m.add(b.x + fx * a + rx * s, .25, b.z + fz * a + rz * s, time, fx * b.v * .3 + rx * sd * 1.6, .9 + R() * 1.1, fz * b.v * .3 + rz * sd * 1.6, .9 + R() * .9, .3 + R() * .35, R()); }
    }
  }
  flush() { this.d.flush(); this.m.flush(); }
}
