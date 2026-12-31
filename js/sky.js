// The evening sky, computed once into a floating-point cube map: background, ambient light and reflections all read it.
import * as THREE from 'three';
import { STEP, Q } from './config.js';
import { pass, draw, mat, U, SHADE, SUN } from './glsl.js';

const FACE = /* glsl */`
uniform int uF;
vec3 dirOf(vec2 u){ vec2 p=u*2.-1.; float s=p.x,t=p.y; return normalize(uF==0?vec3(1.,-t,-s):uF==1?vec3(-1.,-t,s):uF==2?vec3(s,1.,t):uF==3?vec3(s,-1.,-t):uF==4?vec3(s,-t,1.):vec3(-s,-t,-1.)); }
`;
const SKY = FACE + /* glsl */`
float hs(vec2 p){ uvec2 v=uvec2(ivec2(p)+65536); v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; return float((v.x^(v.x>>16u))>>8u)/16777216.; }
float vn(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y); }
float fb(vec2 p,int o){ float s=0.,a=.5; for(int i=0;i<o;i++){ s+=a*vn(p); a*=.5; p=mat2(1.6,1.2,-1.2,1.6)*p+3.7; } return s; }
float low(vec2 p,int o){ vec2 w=vec2(fb(p*.7+4.,3),fb(p*.7+19.,3))-.5; float b=fb(p*.42+7.,2); return ss(.46,.84,fb(p+w*.9,o)+.34*(b-.5)); }
float high(vec2 p){ p=mat2(.8,.6,-.6,.8)*p; vec2 w=vec2(fb(p*.5,3),fb(p*.5+9.,3)); float a=fb(vec2(p.x*.5,p.y*2.3)+w*1.6,6); return ss(.46,.92,a)*ss(.3,.62,fb(p*.33+31.,3)); }
float hg(float c,float g){ return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.25; }
void main(){
  vec3 d=dirOf(vUv); float y=max(d.y,0.), c=dot(d,uSun), az=dot(normalize(d.xz+1e-5),normalize(uSun.xz))*.5+.5;
  // Clear air: blue overhead, gold towards the sun, a mauve band opposite.
  vec3 zen=vec3(.095,.19,.42), hor=mix(vec3(.50,.40,.50),vec3(1.5,.68,.26),az*az*az); float t=pow(y,.52);
  vec3 col=mix(hor,mix(vec3(.24,.32,.50),vec3(.52,.46,.44),az*az),ss(0.,.42,t)); col=mix(col,zen,ss(.3,.95,t));
  col+=vec3(1.,.47,.15)*(hg(c,.76)*.11+hg(c,.93)*.045);
  if(d.y>.004){
    float haze=exp(-.055/(d.y+.012)); vec2 sd=uSun.xz/uSun.y;
    { vec2 p=d.xz/(d.y+.05)*1.15+vec2(3.,8.); float a=high(p); vec3 lit=vec3(1.75,.88,.5)*(.45+hg(c,.6)*1.5); col=mix(col,mix(vec3(.42,.36,.46),lit,ss(.05,.65,a)*.5+.4),a*.62*haze); }
    { vec2 p=d.xz/(d.y+.09)*.92+vec2(11.,-4.); float a=low(p,7);
      if(a>.001){ float od=0.; vec2 s=normalize(sd); for(int i=1;i<=6;i++) od+=low(p+s*(float(i)*.085+.02*float(i*i)),5)*(1.+.25*float(i)); float tr=exp(-od*.62), self=exp(-a*1.5);
        vec3 lit=vec3(2.5,1.12,.48)*(tr*(.32+hg(c,.55)*2.1)+self*hg(c,.86)*.55), shade=mix(vec3(.25,.25,.35),vec3(.40,.29,.29),az)*(1.12-.45*a);
        col=mix(col,shade+lit,ss(0.,.75,a)*.96*haze); } }
  }
  if(d.y<0.) col=mix(hor*.55,vec3(.085,.075,.05),ss(0.,-.12,d.y));
  gl_FragColor=vec4(col,1.);
}`;

export function bakeSky(renderer) {
  if (STEP < 5) return;
  const rt = new THREE.WebGLCubeRenderTarget(Q.sky, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const m = pass(SKY, { uF: { value: 0 } }); rt.texture.generateMipmaps = false;
  for (let i = 0; i < 6; i++) { m.uniforms.uF.value = i; rt.texture.generateMipmaps = i === 5; draw(renderer, m, rt, i); }
  U.uSky = { value: rt.texture };
  // Project the sky onto nine spherical harmonics for the ambient light.
  const n = 16, small = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false }), enc = pass(FACE + 'uniform samplerCube uSky; void main(){ gl_FragColor=vec4(sqrt(min(textureLod(uSky,dirOf(vUv),' + Math.log2(Q.sky / n).toFixed(1) + ').rgb,vec3(6.))/6.),1.); }', { uF: { value: 0 }, uSky: U.uSky });
  const sh = [...Array(9)].map(() => new THREE.Vector3()), px = new Uint8Array(n * n * 4), d = new THREE.Vector3(), c = new THREE.Vector3(); let W = 0;
  for (let f = 0; f < 6; f++) {
    enc.uniforms.uF.value = f; draw(renderer, enc, small); renderer.readRenderTargetPixels(small, 0, 0, n, n, px);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const s = (i + .5) / n * 2 - 1, t = (j + .5) / n * 2 - 1, k = (j * n + i) * 4, w = (1 + s * s + t * t) ** -1.5; d.set(...[[1, -t, -s], [-1, -t, s], [s, 1, t], [s, -1, -t], [s, -t, 1], [-s, -t, -1]][f]).normalize(); W += w;
      c.set((px[k] / 255) ** 2, (px[k + 1] / 255) ** 2, (px[k + 2] / 255) ** 2).multiplyScalar(6 * w); const { x, y, z } = d;
      [.282095, .488603 * y, .488603 * z, .488603 * x, 1.092548 * x * y, 1.092548 * y * z, .315392 * (3 * z * z - 1), 1.092548 * x * z, .546274 * (x * x - y * y)].forEach((b, q) => sh[q].addScaledVector(c, b));
    }
  }
  // Convolve with the cosine lobe and fold in the basis constants, divided by pi.
  const A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25], B = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274];
  sh.forEach((v, q) => v.multiplyScalar(4 * Math.PI / W * A[q] * B[q])); U.uSH = { value: sh };
  small.dispose(); m.dispose(); enc.dispose(); renderer.setRenderTarget(null);
}

export function skyMesh() {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.Mesh(g, mat('out vec3 vD; void main(){ gl_Position=vec4(position.xy,1.,1.); vD=vec3(position.xy/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-1.)*mat3(viewMatrix); }', `in vec3 vD;\n${SHADE}
void main(){ vec3 d=normalize(vD), c=skyRad(d,0.); float s=dot(d,uSun);
  #if STEP >= 5
  c = textureLod(uSky,d,0.).rgb + vec3(90.,52.,22.)*ss(.99985,.99993,s)*ss(-.002,.01,d.y)*step(0.,cameraPosition.y) + vec3(2.2,1.1,.4)*pow(max(s,0.),1800.);
  #endif
  gl_FragColor=vec4(c,1.); }`, { depthTest: false, depthWrite: false }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
