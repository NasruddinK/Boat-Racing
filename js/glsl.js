// Shared uniforms and shader code. Every material is built through mat() so one STEP define drives all of them.
import * as THREE from 'three';
import { STEP, LOW, Q } from './config.js';

const el = 14.5 * Math.PI / 180, az = 42 * Math.PI / 180;
export const SUN = new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
export const U = {
  uSun: { value: SUN }, uSunCol: { value: new THREE.Color(7.3, 4.25, 1.95) }, uTime: { value: 0 }, uFocus: { value: new THREE.Vector3() },
  uBoats: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 1)) }, uBoatV: { value: new THREE.Vector4() },
};

export const COMMON = /* glsl */`
#define PI 3.14159265
uniform vec3 uSun, uSunCol; uniform float uTime;
float ss(float a, float b, float x){ x = clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }
float sat(float x){ return clamp(x,0.,1.); }
`;

export const RIVER = /* glsl */`
float cx(float z){ return ss(30.,-160.,z)*ss(-1340.,-1120.,z)*(36.*sin(.0078*z+.4)+24.*sin(.0153*z+1.9)+8.*sin(.031*z)) + 90.*ss(-1540.,-1900.,z); }
float hw(float z){ return mix(20.+3.5*sin(.011*z+1.)+2.*sin(.027*z), 15., ss(-1290.,-1370.,z)*ss(-1620.,-1500.,z)); }
float dcx(float z){ return cx(z+.5)-cx(z-.5); }
`;

export const SHADE = /* glsl */`
#if STEP >= 5
uniform samplerCube uSky; uniform vec3 uSH[9];
vec3 skyRad(vec3 d, float lod){ return textureLod(uSky, d, lod).rgb; }
vec3 ambient(vec3 n){ return max(uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)+uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y),vec3(.01)); }
#else
vec3 skyRad(vec3 d, float lod){
  float h = max(d.y,0.), s = max(dot(d,uSun),0.);
  vec3 c = mix(vec3(.95,.62,.42), vec3(.16,.3,.56), pow(h,.45));
  return c + vec3(1.,.5,.18)*(pow(s,8.)*.35 + pow(s,90.)*.8);
}
vec3 ambient(vec3 n){ return mix(vec3(.13,.12,.09), vec3(.42,.5,.66), n.y*.5+.5); }
#endif
vec3 fog(vec3 c, vec3 P){
  vec3 d = P-cameraPosition; float l = length(d); d /= l;
  float f = 1.-exp(-l*.00085);
  return mix(c, skyRad(normalize(vec3(d.x,max(d.y,.04),d.z)),5.), f);
}
struct Surf { vec3 alb; float rough, metal, ao; vec3 n; float trans; vec3 g; };
#if STEP >= 6
uniform highp sampler2DShadow uSh0, uSh1; uniform mat4 uShM0, uShM1; uniform vec4 uShT;
const vec2 PD[12] = vec2[12](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893),vec2(.507,.064),vec2(.896,.412),vec2(-.322,-.933),vec2(-.792,-.598));
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float pcf(highp sampler2DShadow m, vec3 q, float r, int n){ float a=ign(gl_FragCoord.xy)*6.2832, c=cos(a), s=sin(a), v=0.; mat2 R=mat2(c,s,-s,c)*(r*uShT.x); for(int i=0;i<n;i++) v+=texture(m,vec3(q.xy+R*PD[i],q.z)); return v/float(n); }
float sunVis(vec3 P, vec3 N){
  vec3 a=(uShM0*vec4(P+N*uShT.y*2.2,1.)).xyz, b=(uShM1*vec4(P+N*uShT.z*1.3,1.)).xyz; vec2 ea=abs(a.xy-.5), eb=abs(b.xy-.5);
  float k=ss(.5,.44,max(ea.x,ea.y)), w=ss(.5,.42,max(eb.x,eb.y)), v=1.;
  if(k<1.&&w>0.) v=mix(1.,pcf(uSh1,vec3(b.xy,b.z-.0006),1.9,min(TAPS,6)),w);
  if(k>0.) v=mix(v,pcf(uSh0,vec3(a.xy,a.z-.0004),2.6,TAPS),k);
  return v;
}
#endif
float ggx(float nh, float a){ a*=a; float d=nh*nh*(a-1.)+1.; return a/(PI*d*d); }
float smithV(float nl, float nv, float a){ float k=a*.5; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
vec2 envAB(float nv, float r){ vec4 c=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(c.x*c.x,exp2(-9.28*nv))*c.x+c.y; return vec2(-1.04,1.04)*a+c.zw; }
#ifndef SPEC
#define SPEC 1.
#endif
vec3 shade(Surf s, vec3 P, vec3 V){
  float nl = max(dot(s.n,uSun),0.); vec3 sun = uSunCol;
  #if STEP >= 6
  if(nl > 0. || s.trans > 0.) sun *= sunVis(P, s.g);
  #endif
  #if STEP < 3
  return s.alb*(sun*nl/PI + ambient(s.n));
  #else
  // Cook-Torrance: GGX lobe, Smith visibility, Schlick Fresnel.
  float a = max(s.rough*s.rough,.004), nv = max(dot(s.n,V),.02); vec3 H = normalize(uSun+V), F0 = mix(vec3(.04),s.alb,s.metal);
  vec3 F = F0+(1.-F0)*pow(1.-max(dot(V,H),0.),5.); vec3 dif = s.alb*(1.-s.metal);
  vec3 c = sun*nl*((1.-F*SPEC)*dif/PI + SPEC*F*min(ggx(max(dot(s.n,H),0.),a)*smithV(nl,nv,a),60.));
  #if STEP >= 8
  // Leaves glow when the sun is behind them: a broad wrap plus a forward lobe.
  if(s.trans>0.){ float th = max(dot(-s.n,uSun),0.)*.5+.5; c += sun*s.trans*pow(s.alb,vec3(.72))*vec3(1.05,1.,.38)*(.075*th + .38*pow(sat(dot(-V,uSun)),5.)); }
  #endif
  float ao = 1.;
  #if STEP >= 4
  ao = s.ao;
  #endif
  c += dif*ambient(s.n)*ao;
  vec3 R = reflect(-V,s.n), env = mix(vec3(.05,.045,.03), skyRad(vec3(R.x,max(R.y,.0),R.z), s.rough*7.), ss(-.25,.12,R.y)); vec2 ab = envAB(nv,s.rough);
  float so = clamp(pow(nv+ao,exp2(-16.*s.rough-1.))-1.+ao,0.,1.);
  c += SPEC*env*(F0*ab.x+ab.y)*so*mix(1.,.35,ss(.5,.95,s.rough));
  return c;
  #endif
}
`;

export function mat(vertexShader, fragmentShader, o = {}) {
  const { uniforms = {}, defines = {}, ...rest } = o;
  return new THREE.ShaderMaterial({ vertexShader: COMMON + vertexShader, fragmentShader: COMMON + fragmentShader, uniforms: { ...U, ...uniforms }, defines: { STEP, ...(LOW ? { LOW: 1 } : {}), TAPS: Q.shadowTaps, VOL: Q.vol, BLUR: Q.blur, ...defines }, ...rest });
}

// Full-screen pass helper.
const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
quad.frustumCulled = false;
const cam = new THREE.Camera();
export const FSV = 'out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }';
export const pass = (fs, uniforms = {}, o = {}) => mat(FSV, 'in vec2 vUv;\n' + fs, { uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...o });
export function draw(renderer, material, target, layer = 0, mip = 0) { quad.material = material; renderer.setRenderTarget(target, layer, mip); renderer.render(quad, cam); }
