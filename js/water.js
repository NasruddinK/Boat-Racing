// The river surface: a strip that follows the camera and the river's own curve.
import * as THREE from 'three';
import { STEP, Q } from './config.js';
import { TEX } from './materials.js';
import { mat, RIVER, SHADE, U } from './glsl.js';

export function waterMesh() {
  const rows = [], n = Q.waterCols; let d = -45, s = Q.waterStep; while (d < 1250) { rows.push(d); if (d > 75) s *= 1.035; d += s; }
  const P = new Float32Array(rows.length * (n + 1) * 3), ix = []; let k = 0;
  for (const r of rows) for (let i = 0; i <= n; i++) { P[k++] = (i / n * 2 - 1) * 1.16; P[k++] = 0; P[k++] = -r; }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; ix.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(ix);
  const m = mat(/* glsl */`
uniform vec3 uFocus; out vec3 vP; out float vK; out float vW; out vec2 vTan;
${RIVER}
#if STEP >= 2
uniform sampler2D tWake; uniform vec4 uWake;
#endif
void main(){
  float z = floor(uFocus.z/${(Q.waterStep * 4).toFixed(3)})*${(Q.waterStep * 4).toFixed(3)} + position.z, c = dcx(z);
  vK = position.x; vP = vec3(cx(z) + position.x*hw(z)*sqrt(1.+c*c), 0., z); vW = hw(z); vTan = normalize(vec2(-c,-1.));
  #if STEP >= 2
  vec2 u = (vP.xz-uWake.xy)/uWake.z+.5; if(all(lessThan(abs(u-.5),vec2(.49)))) vP.y += textureLod(tWake,u,0.).r;
  vP.y += .035*sin(dot(vP.xz,vec2(.55,.8))+uTime*1.7)+.025*sin(dot(vP.xz,vec2(-.9,.62))+uTime*2.1);
  #endif
  gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.);
}`, /* glsl */`
in vec3 vP; in float vK; in float vW; in vec2 vTan;
uniform vec4 uBoats[4]; uniform vec4 uBoatV;
#if STEP >= 7
uniform sampler2D tMir; uniform mat4 uMirM;
#endif
#if STEP >= 2
uniform sampler2D tWake; uniform vec4 uWake;
#endif
${SHADE}
${TEX}
void main(){
  vec3 V = normalize(cameraPosition-vP), N = vec3(0.,1.,0.); float dist = length(cameraPosition-vP), k = abs(vK), hullAO = 1., foam = 0., crest = 0.;
  for(int i=0;i<4;i++){ vec2 q=vP.xz-uBoats[i].xy; float a=dot(q,-uBoats[i].zw), s=dot(q,vec2(uBoats[i].w,-uBoats[i].z)); float hb=.86*(1.-pow(clamp((a+.3)/3.1,0.,1.),2.4)); if(abs(a)<2.95&&abs(s)<hb) discard; }
  float depth = 3.4*(1.-pow(min(k,1.),4.));
  #if STEP >= 2
  vec2 u = (vP.xz-uWake.xy)/uWake.z+.5; float inW = ss(.5,.44,max(abs(u.x-.5),abs(u.y-.5))); vec2 wk = vec2(0.);
  if(inW>0.){ float e=uWake.w; vec4 c=texture(tWake,u); wk=vec2(texture(tWake,u-vec2(e,0.)).r-texture(tWake,u+vec2(e,0.)).r, texture(tWake,u-vec2(0.,e)).r-texture(tWake,u+vec2(0.,e)).r)/(2.*uWake.z*e)*inW; foam=c.b*inW; crest=c.r*inW; }
  // Three scales of ripples drifting downstream at different speeds.
  vec2 w1 = vP.xz/11.+vTan*uTime*.05, w2 = vP.xz/4.1+vec2(.31,.7)*uTime*.055+vTan*uTime*.06, w3 = vP.zx/1.35+vec2(-.6,.4)*uTime*.16;
  float calm = mix(.55,1.1,vnoise(vP.xz*.035+uTime*.03));
  #define RP(q) (texture(tN,vec3(q,15.)).xy*2.-1.)
  vec2 rip = (RP(w1)*.20+RP(w2)*.17+RP(w3)*.13*ss(70.,10.,dist))*calm;
  N = normalize(vec3(rip.x+wk.x*1.5, 1., rip.y+wk.y*1.5));
  #endif
  Surf s = Surf(mix(vec3(.10,.13,.07), vec3(.016,.05,.055), ss(0.,2.2,depth)), .1, 0., 1., N, 0., vec3(0.,1.,0.));
  float alpha = 1.;
  #if STEP >= 1
  float shore = ss(.93,.995,k+.018*(vnoise(vP.xz*.5)-.5))*(.5+.35*sin(uTime*1.3+vP.z*.35+vnoise(vP.xz*.3)*6.)); foam = max(foam, shore*.55);
  vec4 ft = T(vP.xz/2.,10.), f2 = T(vP.xz/.7+.3,10.); float ff = ft.a*.62+f2.a*.38; foam = ss(.98-foam*.8, 1.3-foam*.72, ff)*ss(.02,.16,foam);
  alpha = mix(1.-exp(-depth*1.5), 1., foam*.9);
  s.alb = mix(s.alb, ft.rgb, foam); s.rough = mix(s.rough,.7,foam);
  #endif
  #if STEP >= 4
  for(int i=0;i<4;i++){ vec2 q=vP.xz-uBoats[i].xy; float a=dot(q,-uBoats[i].zw), b=dot(q,vec2(uBoats[i].w,-uBoats[i].z)); float d=length(vec2(max(abs(a)-2.4,0.),max(abs(b)-.55,0.))); hullAO *= 1.-.82*exp(-d*d*1.9); }
  hullAO *= mix(.55,1.,ss(1.02,.9,k));
  #endif
  #if STEP < 3
  vec3 c = shade(s,vP,V);
  #else
  // Water: dark body colour, Fresnel-weighted reflection, sharp sun glitter that widens with distance.
  float nv = max(dot(N,V),.03), F = .02+.98*pow(1.-nv,5.), rgh = mix(.13,.3,ss(20.,400.,dist)), a = rgh*rgh; vec3 R = reflect(-V,N); R.y = abs(R.y); R = normalize(R+vec3(0.,.02,0.));
  vec3 H = normalize(uSun+V), refl = skyRad(R, 1.5), sun = uSunCol;
  #if STEP >= 6
  sun *= sunVis(vP, vec3(0.,1.,0.));
  #endif
  #if STEP >= 7
  // Follow the bent ray to where it would meet the banks and look that point up in the mirrored view.
  // Three taps with different tilt smear it vertically, as real ripples do.
  { float D = clamp(dist*.8,14.,90.); vec3 sum = vec3(0.); float w = 0.;
    for(int i=0;i<3;i++){ float t = float(i)-1.; vec3 r = reflect(-V, normalize(N+vec3(V.x,0.,V.z)*t*.045)); r.y = max(abs(r.y),.012); vec4 q = uMirM*vec4(vec3(vP.x,0.,vP.z)+normalize(r)*D,1.); vec2 m = q.xy/q.w; float k1 = q.w>0. ? ss(0.,.03,m.x)*ss(1.,.97,m.x)*ss(0.,.02,m.y)*ss(1.,.97,m.y) : 0.; k1 *= 1.-.35*abs(t); sum += min(textureLod(tMir,clamp(m,.002,.998),0.).rgb,vec3(6.))*k1; w += k1; }
    refl = mix(refl, sum/max(w,1e-3), min(w,1.)); }
  #endif
  float nl = max(dot(N,uSun),0.); vec3 body = s.alb*(ambient(N)*1.7+sun*(nl*.35+.2));
  #if STEP >= 8
  // Light through thin crests: only where the wave stands up between the lens and the sun.
  { float back = pow(sat(dot(-V,normalize(uSun+N*.35))),3.), lean = length(N.xz), thin = ss(.05,.3,crest+lean*.05); body += sun*vec3(.05,.17,.10)*back*thin*thin*(.45+ss(.1,.55,lean))*1.05; }
  #endif
  vec3 spec = sun*nl*min(ggx(max(dot(N,H),0.),a)*smithV(nl,nv,a),30.)*(.02+.98*pow(1.-max(dot(V,H),0.),5.));
  vec3 fo = ft.rgb*(sun*max(dot(normalize(N+vec3(0.,1.,0.)),uSun)+.12,0.)/PI + ambient(N));
  vec3 c = mix(body*(1.-F)*hullAO + refl*F*mix(.35,1.,hullAO) + spec, fo*mix(.5,1.,hullAO), foam*.92);
  alpha = max(alpha, F);
  #endif
  gl_FragColor = vec4(fog(c,vP),alpha);
}`, { transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}
