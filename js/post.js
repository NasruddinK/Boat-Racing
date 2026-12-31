// Everything between the lit scene and the screen: beams, motion blur, bloom, grade.
import * as THREE from 'three';
import { STEP, Q } from './config.js';
import { pass, draw, U, SHADE, RIVER } from './glsl.js';

const DEPTH = /* glsl */`
uniform highp sampler2D tD; uniform mat4 uInv;
vec3 wpos(vec2 u, float d){ vec4 p = uInv*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; }
float ign2(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
const MARCH = DEPTH + SHADE + RIVER + /* glsl */`
uniform vec3 uEye; uniform float uFrame;
float hh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vv(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+1.),f.x),f.y); }
float lit(vec3 p){
  vec3 a=(uShM0*vec4(p,1.)).xyz; if(max(abs(a.x-.5),abs(a.y-.5))<.48) return texture(uSh0,vec3(a.xy,a.z-.0005));
  vec3 b=(uShM1*vec4(p,1.)).xyz; if(max(abs(b.x-.5),abs(b.y-.5))<.49) return texture(uSh1,vec3(b.xy,b.z-.0006)); return .75; }
void main(){
  vec3 P = wpos(vUv, texture(tD,vUv).r), d = P-uEye; float L = length(d); d /= L; L = min(L,300.);
  float j = fract(ign2(gl_FragCoord.xy)+uFrame*.618), c = dot(d,uSun), T = 1., last = 0.; vec3 S = vec3(0.);
  float ph = .30*.64/pow(1.36-1.2*c,1.5)*.0796 + .75*.51/pow(1.49-1.4*c,1.5)*.0796*.35 + .022; vec3 amb = ambient(vec3(0.,1.,0.));
  for(int i=0;i<VOL;i++){
    float f = (float(i)+j)/float(VOL), s = L*f*f, ds = s-last; last = s; vec3 p = uEye+d*s; // steps grow with distance
    float bank = abs(p.x-cx(p.z))-hw(p.z), n = vv(p.xz*.035+uTime*vec2(.05,.03))*.65+vv(p.xz*.11-uTime*vec2(.03,.06)+p.y*.2)*.35;
    float den = .0165*exp(-max(p.y,0.)*.34)*ss(.22,.8,n)*ss(45.,-4.,bank) + .0011*exp(-max(p.y,0.)*.028);
    float tr = exp(-den*ds); S += T*(1.-tr)*(uSunCol*lit(p)*ph + amb*.5); T *= tr;
  }
  gl_FragColor = vec4(S,T);
}`;
const COMP = DEPTH + /* glsl */`
uniform sampler2D tC, tV; uniform vec2 uPx;
void main(){ // depth-aware upsample of the beams
  vec4 c = texture(tC,vUv); float d0 = texture(tD,vUv).r, z0 = 1./(1.0001-d0); vec4 s = vec4(0.); float w = 0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 u=vUv+vec2(x,y)*uPx*1.3; float z=1./(1.0001-texture(tD,u).r), k=exp(-abs(z-z0)/z0*9.)*(x==0&&y==0?1.:.75)+1e-4; s+=texture(tV,u)*k; w+=k; }
  s/=w; gl_FragColor = vec4(c.rgb*s.a+s.rgb, c.a); }`;
const BLURF = DEPTH + /* glsl */`
uniform sampler2D tC; uniform mat4 uPrev; uniform float uShut;
void main(){ // true screen motion: where was this point one frame ago? Boats carry mask 0 and stay sharp.
  vec4 c = texture(tC,vUv); vec3 P = wpos(vUv, texture(tD,vUv).r); vec4 q = uPrev*vec4(P,1.); vec2 v = (vUv-(q.xy/q.w*.5+.5))*uShut; if(q.w<.05) v = vec2(0.);
  float l = length(v); v *= min(1.,.03/max(l,1e-5)); if(l<.0006){ gl_FragColor=c; return; }
  float j = ign2(gl_FragCoord.xy)-.5; vec3 s = c.rgb; float w = 1.;
  for(int i=0;i<BLUR;i++){ vec4 t = texture(tC, vUv+v*((float(i)+.5+j)/float(BLUR)-.5)); float k = step(.6,t.a); s += min(t.rgb,vec3(24.))*k; w += k; }
  gl_FragColor = vec4(mix(c.rgb, s/w, ss(.4,1.,c.a)), c.a); }`;
const DOWN = /* glsl */`
uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst;
vec3 S(float x,float y){ vec3 c=min(texture(tC,vUv+vec2(x,y)*uPx).rgb,vec3(40.)); return uFirst>.5 ? c/(1.+.12*max(c.r,max(c.g,c.b))) : c; }
void main(){ vec3 c=S(0.,0.)*.125+(S(-1.,-1.)+S(1.,-1.)+S(-1.,1.)+S(1.,1.))*.125+(S(-2.,-2.)+S(2.,-2.)+S(-2.,2.)+S(2.,2.))*.03125+(S(0.,-2.)+S(0.,2.)+S(-2.,0.)+S(2.,0.))*.0625;
  if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=ss(.7,2.4,l); } gl_FragColor=vec4(c,1.); }`;
const UP = /* glsl */`
uniform sampler2D tC; uniform vec2 uPx;
void main(){ vec3 s=texture(tC,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 a=i<2?vec2(float(i)*2.-1.,0.):vec2(0.,float(i)*2.-5.); s+=texture(tC,vUv+a*uPx).rgb*2.; vec2 b=vec2(i%2==0?-1.:1.,i<2?-1.:1.); s+=texture(tC,vUv+b*uPx).rgb; } gl_FragColor=vec4(s/16.*.85,1.); }`;
const FINAL = /* glsl */`
uniform sampler2D tC, tB; uniform vec2 uPx; uniform float uFrame, uAA;
vec3 tone(vec3 c){ // filmic curve (ACES-style fit, per channel so the sunset keeps its colour)
c *= .60; float m = max(c.r,max(c.g,c.b)); c = mix(c, vec3(m), .10*ss(1.5,9.,m)); return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.); }
vec3 px(vec2 u){ return pow(tone(texture(tC,u).rgb),vec3(1./2.2)); }
float hq(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  #if STEP < 12
  gl_FragColor = vec4(pow(clamp(texture(tC,vUv).rgb,0.,1.), vec3(1./2.2)),1.);
  #else
  vec3 hdr = texture(tC,vUv).rgb;
  if(uAA>.5){ // cheap edge smoothing where there is no multisampling
    vec3 l=vec3(.299,.587,.114); float a=dot(px(vUv+uPx*vec2(-1.,-1.)),l),b=dot(px(vUv+uPx*vec2(1.,-1.)),l),c=dot(px(vUv+uPx*vec2(-1.,1.)),l),d=dot(px(vUv+uPx),l),m=dot(px(vUv),l), lo=min(m,min(min(a,b),min(c,d))), hi=max(m,max(max(a,b),max(c,d)));
    if(hi-lo>max(.04,hi*.1)){ vec2 q=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); q=clamp(q/(min(abs(q.x),abs(q.y))+max((a+b+c+d)*.03125,.0078)),-6.,6.)*uPx; hdr=min(texture(tC,vUv+q*(-1./6.)).rgb,8.)*.5+min(texture(tC,vUv+q*(1./6.)).rgb,8.)*.5; } }
  vec3 c = hdr + texture(tB,vUv).rgb*.16;
  c = tone(c); float y = dot(c,vec3(.2126,.7152,.0722));
  // Cool shadows, warm highlights, a touch more colour in the middle.
  c = mix(c, c*vec3(.86,.98,1.16)+vec3(0.,.002,.006), ss(.42,0.,y)*.75); c = mix(c, c*vec3(1.08,.96,.77), ss(.3,.95,y)*.9); c = mix(vec3(dot(c,vec3(.2126,.7152,.0722))), c, 1.06);
  vec2 q = vUv-.5; c *= 1.-.36*pow(dot(q,q)*1.55,1.35);
  c = pow(max(c,0.),vec3(1./2.2)); c += (hq(gl_FragCoord.xy+fract(uFrame*.381)*431.)-.5)*.026*(1.-.55*y); gl_FragColor = vec4(c,1.);
  #endif
}`;

const rt = (w, h) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false });
const v = (x = null) => ({ value: x });

export class Post {
  constructor(r) {
    this.r = r; this.f = 0; this.inv = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.prev = new THREE.Matrix4(); this.first = true;
    const D = { tD: this.tD = v(), uInv: v(this.inv) };
    if (STEP >= 10) { this.march = pass(MARCH, { ...D, uEye: v(new THREE.Vector3()), uFrame: v(0) }); this.comp = pass(COMP, { ...D, tC: v(), tV: v(), uPx: v(new THREE.Vector2()) }); }
    if (STEP >= 11) this.blur = pass(BLURF, { ...D, tC: v(), uPrev: v(this.prev), uShut: v(1) });
    if (STEP >= 12) { this.down = pass(DOWN, { tC: v(), uPx: v(new THREE.Vector2()), uFirst: v(0) }); this.up = pass(UP, { tC: v(), uPx: v(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }); }
    this.final = pass(FINAL, { tC: v(), tB: v(), uPx: v(new THREE.Vector2()), uFrame: v(0), uAA: v(Q.msaa ? 0 : 1) });
  }
  resize(w, h) {
    for (const t of [this.scene, this.mid, this.out, this.vol, ...(this.mips || [])]) { t?.depthTexture?.dispose(); t?.dispose(); }
    this.w = w; this.h = h;
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: Q.msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    if (STEP >= 10) { this.mid = rt(w, h); this.vol = rt(w * Q.volScale, h * Q.volScale); } if (STEP >= 11) this.out = rt(w, h);
    this.mips = []; if (STEP >= 12) for (let i = 1; i < 7; i++) this.mips.push(rt(w >> i, h >> i));
  }
  render(cam, dt) {
    const { r } = this; let src = this.scene; this.tD.value = this.scene.depthTexture; this.f = (this.f + 1) % 256;
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.inv.copy(this.vp).invert(); if (this.first) { this.prev.copy(this.vp); this.first = false; }
    if (this.march) {
      this.march.uniforms.uEye.value.copy(cam.position); this.march.uniforms.uFrame.value = this.f % 8; draw(r, this.march, this.vol);
      const u = this.comp.uniforms; u.tC.value = src.texture; u.tV.value = this.vol.texture; u.uPx.value.set(1 / this.vol.width, 1 / this.vol.height); draw(r, this.comp, this.mid); src = this.mid;
    }
    if (this.blur) { const u = this.blur.uniforms; u.tC.value = src.texture; u.uShut.value = Math.min(1.6, .008 / Math.max(dt, .004)); draw(r, this.blur, this.out); src = this.out; }
    this.prev.copy(this.vp);
    if (this.down) {
      let t = src; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.tC.value = t.texture; u.uPx.value.set(1 / t.width, 1 / t.height); u.uFirst.value = i ? 0 : 1; draw(r, this.down, m); t = m; });
      for (let i = this.mips.length - 1; i > 0; i--) { const m = this.mips[i], u = this.up.uniforms; u.tC.value = m.texture; u.uPx.value.set(1 / m.width, 1 / m.height); draw(r, this.up, this.mips[i - 1]); }
      this.final.uniforms.tB.value = this.mips[0].texture;
    }
    const u = this.final.uniforms; u.tC.value = src.texture; u.uPx.value.set(1 / this.w, 1 / this.h); u.uFrame.value = this.f; draw(r, this.final, null);
  }
}
