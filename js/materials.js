// Surface shaders: solid (buildings, boats, rocks, trunks) and terrain.
import * as THREE from 'three';
import { mat, SHADE, U } from './glsl.js';

const FLAT = ['8d8a84', '6b4f35', '55702f', '5f8a3a', '5c4430', 'a07c55', '8a3f1c', 'efe2c8', 'b4553a', 'a89c8c', 'ffffff', 'ffffff', 'd8dce0', 'ffffff', '8a8278', 'ffffff', 'ffffff'].map(c => new THREE.Color('#' + c));

// Texture-array sampling. T() reads albedo + height, B() reads normal, roughness, height.
export const TEX = /* glsl */`
#if STEP >= 1
uniform sampler2DArray tA, tN;
vec4 T(vec2 u, float l){ vec4 t = texture(tA, vec3(u,l)); t.rgb *= t.rgb; return t; }
#endif
#if STEP >= 2
vec4 B(vec2 u, float l){ vec4 t = texture(tN, vec3(u,l)); t.xy = t.xy*2.-1.; return t; }
// Tangent frame from screen derivatives, so no mesh needs tangents.
vec3 bump(vec3 N, vec3 P, vec2 uv, vec2 n){
  vec3 p1=dFdx(P), p2=dFdy(P); vec2 u1=dFdx(uv), u2=dFdy(uv); vec3 a=cross(p2,N), b=cross(N,p1);
  vec3 t=a*u1.x+b*u2.x, q=a*u1.y+b*u2.y; float m=max(dot(t,t),dot(q,q)); if(m<1e-20) return N;
  return normalize(N + (t*n.x+q*n.y)*inversesqrt(m));
}
#endif
float hsh(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vnoise(vec2 p){ vec2 i=floor(p), f=p-i; f=f*f*(3.-2.*f); return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+1.),f.x),f.y); }
`;

const SOLID_V = /* glsl */`
in vec4 aux; in vec3 color; out vec3 vP, vN, vC; out vec2 vT; flat out float vL; out vec3 vA;
void main(){
  mat4 M = modelMatrix;
  #ifdef USE_INSTANCING
  M = M*instanceMatrix;
  #endif
  vec4 w = M*vec4(position,1.); vP = w.xyz; vN = mat3(M)*normal; vC = color; vT = uv; vL = aux.x; vA = aux.yzw;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
const SOLID_F = /* glsl */`
in vec3 vP, vN, vC; in vec2 vT; flat in float vL; in vec3 vA;
uniform vec3 uFlat[17];
${SHADE}
${TEX}
void main(){
  vec3 V = normalize(cameraPosition-vP), N = normalize(vN); int L = int(vL+.5);
  if(!gl_FrontFacing) N = -N;
  Surf s = Surf(vC, .8, 0., 1., N, 0., N);
  #if STEP < 1
  s.alb *= uFlat[L];
  #else
  float l = min(vL,15.); vec4 t = T(vT,l); s.alb *= t.rgb;
  if(L==0||L==9||L==4||L==8){ // weathering: moss settles on level, sheltered stone
    float w = vnoise(vP.xz*.7+vP.y*.5)*.6+vnoise(vP.xz*3.1+vP.yy)*.4, g = ss(.5,.72, w + N.y*(L==0?.22:.1) - t.a*.22 - (L==8?.12:.04));
    vec4 ms = T(vP.xz*.5+vP.y*.3,2.); s.alb = mix(s.alb, ms.rgb, g*.8); t.a = g;
  } else t.a = 0.;
  #if STEP >= 2
  vec4 b = B(vT,l); s.n = bump(N, vP, vT, b.xy); if(t.a>0.) s.n = normalize(mix(s.n, bump(N,vP,vP.xz*.5,B(vP.xz*.5+vP.y*.3,2.).xy*.8), t.a*.7));
  #endif
  #if STEP >= 3
  s.rough = mix(b.z, .97, t.a); s.metal = L==12 ? 1. : 0.;
  #ifndef BOAT
  float wet = ss(.75,.12,vP.y+.35*(vnoise(vP.xz*2.)-.5)); s.alb *= mix(1.,.42,wet); s.rough = mix(s.rough,.16,wet*.9); s.n = normalize(mix(s.n,N,wet*.35));
  #endif
  #endif
  #if STEP >= 4
  // Baked cavity, the foot of each wall, the shade under the eaves.
  s.ao = vA.z*mix(.38,1.,ss(0.,2.2,vP.y-vA.x))*mix(.5,1.,ss(0.,1.3,vA.y-vP.y)); s.alb *= mix(.75,1.,s.ao);
  #endif
  #endif
  vec3 c = L==16 ? vC : shade(s, vP, V);
  gl_FragColor = vec4(fog(c, vP), MASK);
}`;
export const solid = (o = {}) => mat(SOLID_V, SOLID_F, { ...o, uniforms: { uFlat: { value: FLAT }, ...o.uniforms }, defines: { MASK: '1.', ...o.defines } });

export const terrainMat = () => mat(/* glsl */`
in vec4 info; out vec3 vP, vN; out vec4 vI;
void main(){ vP = position; vN = normal; vI = info; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`, /* glsl */`
in vec3 vP, vN; in vec4 vI; // info: distance past the shore, village, ambient occlusion, moisture
${SHADE}
${TEX}
void main(){
  vec3 V = normalize(cameraPosition-vP), N = normalize(vN); float slope = 1.-N.y, e = vI.x, dist = length(cameraPosition-vP);
  Surf s = Surf(vec3(.13,.24,.055), .9, 0., 1., N, 0., N);
  #if STEP < 1
  s.alb = mix(vec3(.17,.105,.055), s.alb, ss(.3,1.1,vP.y)); s.alb = mix(s.alb, vec3(.27,.26,.24), ss(.28,.42,slope));
  #else
  // Blend by height so blades poke through soil and rock breaks the turf.
  float lo = vnoise(vP.xz*.045), mid = vnoise(vP.xz*.31), farK = ss(60.,320.,dist);
  vec2 g2 = vP.xz*.057; vec4 gr = mix(T(vP.xz/3.,3.), T(g2,3.), .35+.45*farK), so = T(vP.xz/3.1,1.), ms = T(vP.xz/2.2,2.);
  vec3 an = abs(N); an = pow(an,vec3(5.)); an /= an.x+an.y+an.z; float rs = mix(.2,.022,ss(90.,420.,dist));
  vec4 ro = T(vP.zy*rs,0.)*an.x + T(vP.xz*rs,0.)*an.y + T(vP.xy*rs,0.)*an.z;
  float wSo = ss(1.25,.35,vP.y+.5*(mid-.5)) + .75*ss(.62,.8,mid*.6+lo*.4) + .35*ss(.62,.25,vI.z), wMs = ss(.45,.72,vI.w*.6+mid*.4)*.8*ss(60.,12.,e)*(1.-.6*vI.y), wRo = ss(.2,.36,slope+.13*(mid-.5)+.08*ss(60.,140.,vP.y));
  vec4 c = gr; c = mix(c, ms, ss(.35,.65, wMs+.45*(ms.a-c.a))); c = mix(c, so, ss(.35,.65, wSo+.45*(so.a-c.a))); c = mix(c, ro, ss(.35,.65, wRo+.35*(ro.a-c.a)));
  if(vI.y>.01){ vec4 co = T(vP.xz/3.,14.); c = mix(c, co, vI.y*ss(.4,.6, ss(9.5,7.5,e+mid)+.3*(co.a-.5))); }
  s.alb = c.rgb*mix(.78,1.18,lo);
  #if STEP >= 2
  { vec4 a = mix(B(vP.xz/3.,3.), B(g2,3.), .35+.45*farK); a = mix(a, B(vP.xz/2.2,2.), ss(.35,.65, wMs+.45*(ms.a-gr.a))); a = mix(a, B(vP.xz/3.1,1.), ss(.35,.65, wSo+.45*(so.a-.5)));
    float w = ss(.35,.65, wRo+.35*(ro.a-.5)); vec4 r1=B(vP.zy*rs,0.), r2=B(vP.xz*rs,0.), r3=B(vP.xy*rs,0.);
    if(vI.y>.01) a = mix(a, B(vP.xz/3.,14.), vI.y*ss(9.5,7.5,e+mid));
    vec3 t = mix(vec3(a.x,0.,a.y), vec3(0.,r1.y,r1.x)*an.x+vec3(r2.x,0.,r2.y)*an.y+vec3(r3.xy,0.)*an.z, w);
    s.n = normalize(N + t*mix(1.,.8,farK)); s.rough = mix(a.z, dot(an,vec3(r1.z,r2.z,r3.z)), w); }
  #endif
  // Woodland colour on distant slopes, bare rock and scree higher up.
  float wood = ss(.42,.6,vnoise(vP.xz*.02)*.6+vnoise(vP.xz*.09)*.4)*ss(70.,170.,e)*ss(110.,60.,vP.y+30.*mid)*(1.-wRo*.7); s.alb = mix(s.alb, vec3(.034,.05,.02)*(.6+.9*vnoise(vP.xz*.35)), wood*.85);
  #if STEP >= 3
  float wet = ss(.55,.05,vP.y+.3*(mid-.5)); s.alb *= mix(1.,.45,wet); s.rough = mix(s.rough,.2,wet*.85); s.n = normalize(mix(s.n,N,wet*.5));
  #endif
  #if STEP >= 4
  s.ao = vI.z*mix(.45,1.,ss(-.2,1.2,max(vP.y,wRo*2.))); s.alb *= mix(.7,1.,vI.z);
  #endif
  #endif
  gl_FragColor = vec4(fog(shade(s,vP,V),vP),1.);
}`);

export const leafMat = () => mat(/* glsl */`
in vec4 aux; out vec3 vP, vN; out vec2 vT; flat out float vL; out vec4 vA;
void main(){
  mat4 M = modelMatrix*instanceMatrix; vec3 o = M[3].xyz; vec4 w = M*vec4(position,1.);
  float ph = dot(o.xz,vec2(.13,.17)), g = sin(uTime*1.1+ph)*.6+sin(uTime*2.3+ph*2.1+position.y)*.3; w.xz += vec2(.6,.8)*g*aux.y*(aux.x>2.5?.13:.16)*(aux.x>2.5?1.:1.+position.y*.03);
  w.xyz += sin(uTime*vec3(3.1,3.7,2.9)+position.zxy*2.7+aux.z*20.)*.025*aux.y;
  vP = w.xyz; vN = normalize(mat3(M)*normal); vT = uv; vL = aux.x; vA = vec4(fract(sin(dot(o.xz,vec2(12.9,78.2)))*43758.5), aux.yzw);
  gl_Position = projectionMatrix*viewMatrix*w;
}`, /* glsl */`
in vec3 vP, vN; in vec2 vT; flat in float vL; in vec4 vA; // per-tree random, sway, per-card random, occlusion
uniform sampler2DArray tLeaf, tLeafN;
${SHADE}
${TEX}
void main(){
  vec4 t = texture(tLeaf, vec3(vT,vL)); vec2 q = vT*float(textureSize(tLeaf,0).x); float lod = max(0.,.5*log2(max(dot(dFdx(q),dFdx(q)),dot(dFdy(q),dFdy(q)))));
  if(t.a*(1.+lod*.28) < .5) discard; // keep coverage as the sprite shrinks
  vec3 V = normalize(cameraPosition-vP), N = normalize(vN);
  Surf s = Surf(t.rgb*t.rgb, .75, 0., 1., N, 0., N); s.alb *= mix(vec3(.82,.92,.8), vec3(1.22,1.08,.86), vA.x)*mix(.72,1.2,vA.z);
  #if STEP >= 2
  s.n = bump(N, vP, vT, (texture(tLeafN, vec3(vT,vL)).xy*2.-1.)*(vL>2.5?.3:.9));
  #endif
  #if STEP >= 3
  s.rough = vL>2.5 ? .9 : .62;
  #endif
  #if STEP >= 4
  s.ao = vA.w; s.alb *= mix(.5,1.,vA.w);
  #endif
  #if STEP >= 8
  s.trans = mix(.35,1.,vA.w)*(vL==1.?.5:vL>2.5?.42:.85);
  #endif
  gl_FragColor = vec4(fog(shade(s,vP,V),vP),1.);
}`, { side: THREE.DoubleSide, defines: { SPEC: '.22' }, uniforms: { tLeaf: U.tLeaf, tLeafN: U.tLeafN } });

// Depth-only versions for the shadow maps.
export const depthMat = () => mat(`void main(){ mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
  M=M*instanceMatrix;
  #endif
  gl_Position=projectionMatrix*viewMatrix*M*vec4(position,1.); }`, 'void main(){ gl_FragColor=vec4(1.); }', { side: THREE.DoubleSide });
export const leafDepthMat = () => { const m = leafMat(); m.fragmentShader = `#define ss(a,b,x) smoothstep(a,b,x)
in vec2 vT; flat in float vL; uniform sampler2DArray tLeaf; void main(){ if(texture(tLeaf,vec3(vT,vL),-1.).a<.42) discard; gl_FragColor=vec4(1.); }`; return m; };
