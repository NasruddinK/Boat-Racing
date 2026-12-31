// Bakes every surface from layered, tileable noise on the GPU at load time. No image files.
// Array A: albedo (square-root encoded) + height. Array B: normal.xy derived from that height, roughness, height.
import * as THREE from 'three';
import { STEP, Q } from './config.js';
import { pass, draw, U } from './glsl.js';

const NOISE = /* glsl */`
uint hu(uvec2 v){ v = v*1664525u+1013904223u; v.x += v.y*1664525u; v.y += v.x*1664525u; v ^= v>>16u; v.x += v.y*1664525u; return v.x^(v.x>>16u); }
float h1(vec2 p){ return float(hu(uvec2(ivec2(p)+32768))>>8u)/16777216.; }
vec2 h2(vec2 p){ return vec2(h1(p), h1(p+vec2(37.,113.))); }
float vn(vec2 p, vec2 per){ vec2 i=floor(p), f=p-i; f=f*f*f*(f*(f*6.-15.)+10.);
  vec2 a=mod(i,per), b=mod(i+1.,per); return mix(mix(h1(a),h1(vec2(b.x,a.y)),f.x),mix(h1(vec2(a.x,b.y)),h1(b),f.x),f.y); }
float fb(vec2 uv, vec2 per, int o){ float s=0.,a=.5,n=0.; for(int i=0;i<o;i++){ s+=a*vn(uv*per,per); n+=a; a*=.5; per*=2.; uv+=.137; } return s/n; }
float rg(vec2 uv, vec2 per, int o){ float s=0.,a=.5,n=0.; for(int i=0;i<o;i++){ float v=1.-abs(2.*vn(uv*per,per)-1.); s+=a*v*v; n+=a; a*=.5; per*=2.; uv+=.219; } return s/n; }
vec3 wo(vec2 uv, vec2 per){ vec2 p=uv*per,i=floor(p),f=p-i; float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per),q=g+h2(c)*.86+.07-f; float d=dot(q,q); if(d<a){b=a;a=d;id=h1(c+7.);}else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),id); }
float ss(float a,float b,float x,int k){ return ss(a,b,x); }
vec3 C(float r,float g,float b){ return pow(vec3(r,g,b)/255.,vec3(2.2)); }
`;

const MATERIALS = /* glsl */`
uniform int uL; uniform sampler2D tH;
void main(){
  vec2 u = vUv; vec3 c = vec3(.5); float h = .5, r = .8, m = 0.;
  float n = fb(u,vec2(4.),6), n2 = fb(u+.37,vec2(9.),5), fine = fb(u+.11,vec2(48.),4);
  if(uL==0){ // rock: ridged strata, cracks, lichen
    vec2 w=u+.05*vec2(n-.5,n2-.5); float s=rg(w,vec2(3.),6); vec3 k=wo(w,vec2(4.)), k2=wo(w+.3,vec2(11.)); float cr=ss(0.,.09,k.y-k.x), cr2=ss(0.,.12,k2.y-k2.x);
    h=.42*s+.22*k.z*cr+.2*cr+.08*cr2+.12*fine; c=mix(C(72.,68.,64.),C(150.,143.,133.),ss(.25,.85,h+.25*(n-.5))); c=mix(c,C(132.,112.,88.),.5*ss(.5,.75,n2)); c=mix(c,C(168.,166.,120.),.6*ss(.62,.72,fb(u+.7,vec2(12.),5))); c*=.72+.4*fine; r=.78-.14*h;
  } else if(uL==1){ // soil: clods, pebbles, dry crust
    vec3 k=wo(u+.02*n,vec2(18.)), p=wo(u+.51,vec2(9.)); float peb=ss(.34,.1,p.x)*step(.62,p.z); h=.35*n+.25*(1.-k.x)+.2*fine+.35*peb; c=mix(C(70.,49.,33.),C(128.,98.,68.),ss(.3,.8,n*.6+fine*.4)); c=mix(c,C(142.,132.,118.)*(.6+.6*p.z),peb); r=.94-.2*peb;
  } else if(uL==2){ // moss: cushions of tiny fronds
    vec3 k=wo(u+.03*n,vec2(12.)), t=wo(u,vec2(56.)); h=.55*(1.-k.x)+.2*n+.25*(1.-t.x); c=mix(C(42.,58.,20.),C(122.,134.,48.),ss(.35,.85,h)); c=mix(c,C(120.,104.,54.),.45*ss(.55,.8,n2)); r=.97;
  } else if(uL==3){ // grass seen from above: overlapping blades
    float a=0.,b=0.; for(int i=0;i<4;i++){ float fi=float(i); vec2 q=u+.013*vec2(fb(u+fi*.17,vec2(9.),2),fb(u+fi*.31,vec2(9.),2)); vec2 e=i%2==0?vec2(70.,14.):vec2(16.,64.); float v=rg(q+fi*.23,e,2)*(.7+.1*fi); if(v>a){b=a;a=v;} } h=a*.75+.25*n; c=mix(C(44.,58.,22.),C(118.,132.,52.),ss(.25,.95,h)); c=mix(c,C(158.,146.,82.),.55*ss(.5,.78,n2)); c*=.8+.4*n; r=.92;
  } else if(uL==4){ // bark: long plates split by furrows
    vec2 w=vec2(u.x+.035*(fb(u,vec2(5.,3.),4)-.5),u.y); float a=rg(w,vec2(9.,2.),5), k=rg(w+.4,vec2(16.,5.),4); h=ss(.12,.8,1.-a*.9)*.7+.2*k+.12*fine; c=mix(C(44.,33.,26.),C(134.,112.,92.),h); c=mix(c,C(112.,120.,84.),.4*ss(.55,.75,n2)); r=.95;
  } else if(uL==5){ // planks: grain along v, knots, gaps
    float x=u.x*5., id=floor(x), f=fract(x), o=h1(vec2(id,3.)); vec2 g=vec2(u.x,u.y+o); float kn=0.; vec2 kp=vec2((id+.35+.3*o)/5.,fract(o*7.3)); vec2 kd=(u-kp)*vec2(5.,1.6); kd.y=abs(kd.y)>.8?1.6-abs(kd.y):kd.y; kn=exp(-dot(kd,kd)*90.); float gr=rg(g+vec2(.02*fb(g,vec2(5.,2.),3)+kn*.05,0.),vec2(35.,1.),4); float gap=ss(0.,.035,f)*ss(1.,.965,f); h=gap*(.7+.2*gr+.07*o)-.1*kn; c=mix(C(92.,72.,54.),C(170.,142.,112.),gr*.6+o*.35)*(1.-.55*kn); c*=mix(.28,1.,gap)*(.85+.25*n2); r=.8;
  } else if(uL==6){ // varnished mahogany with pale caulking
    float x=u.x*8., f=fract(x), o=h1(vec2(floor(x),9.)); float gr=rg(vec2(u.x+.012*fb(u+o,vec2(4.,2.),3),u.y+o),vec2(44.,2.),4), wv=fb(u+vec2(0.,o),vec2(7.,3.),4); float seam=ss(.0,.05,f)*ss(1.,.95,f); c=mix(C(84.,30.,12.),C(176.,82.,36.),.55*gr+.45*wv)*(.8+.35*o); c=mix(C(222.,196.,150.),c,seam); h=.5+.06*gr*seam+.1*seam; r=.17+.06*wv;
  } else if(uL==7){ // lime plaster: trowel marks, stains, hairline cracks
    float t=rg(u+.04*n,vec2(6.,9.),4); vec3 k=wo(u+.03*vec2(n,n2),vec2(3.)); float cr=ss(0.,.018,k.y-k.x); h=.55+.22*t+.18*fine-.25*(1.-cr)*step(.5,n); c=mix(C(196.,184.,166.),C(240.,232.,216.),.5*t+.5*n)*(.94+.1*fine); c=mix(c,C(168.,150.,126.),.45*ss(.58,.8,n2)); c*=mix(.82,1.,cr); r=.93;
  } else if(uL==8){ // roof tiles: rounded, overlapping, each fired differently
    vec2 p=u*vec2(10.,8.); float row=floor(p.y); p.x+=.5*mod(row,2.); vec2 id=vec2(mod(floor(p.x),10.),row), f=fract(p); float o=h1(id+3.), sx=abs(f.x-.5)*2., lip=.16+.22*sx*sx; float up=f.y>lip?0.:1.; vec2 id2=up>.5?vec2(mod(floor(p.x-.5+step(.5,f.x)*0.),10.),row-1.):id; float y=up>.5?f.y+1.:f.y; o=h1(mod(id2+3.,20.)); float curve=1.-sx*sx*.55; h=(up>.5?curve*.42:curve*.55)+.42*(1.-(y-.2)/1.2)+.08*fine; float edge=ss(0.,.05,abs(f.y-lip))*ss(1.,.9,sx); c=mix(C(122.,56.,38.),C(206.,112.,72.),.65*o+.35*n); c=mix(c,C(92.,82.,70.),.4*ss(.5,.75,n2)); c=mix(c,C(120.,124.,74.),.35*ss(.62,.76,fb(u+.8,vec2(10.),4))); c*=mix(.35,1.,edge)*(.82+.3*fine); r=.82;
  } else if(uL==9){ // coursed masonry with worn corners
    vec2 w=u+.006*vec2(fb(u,vec2(14.),3)-.5,fb(u+.5,vec2(14.),3)-.5); vec2 p=w*vec2(4.,7.); float row=floor(p.y); p.x+=h1(vec2(row,5.))*.8+.5*mod(row,2.); float id0=mod(floor(p.x),4.); vec2 id=vec2(id0,row), f=fract(p); float o=h1(id+11.); vec2 d=min(f,1.-f)*vec2(.25/.143*1.,1.); float e=ss(.02,.17,min(d.x*.9,d.y)); float s=fb(u+o,vec2(12.),5); h=e*(.55+.22*s+.16*o)+.1*fine; c=mix(C(134.,120.,102.),C(204.,188.,162.),.55*o+.45*s); c=mix(c,C(150.,140.,140.),step(.75,h1(id+31.))*.5); c=mix(C(112.,102.,88.)*(.8+.3*fine),c,ss(.1,.5,e)); c*=.8+.3*n; r=mix(.95,.8,e);
  } else if(uL==10){ // foam: bubbles in lacy strands
    vec2 w=u+.05*vec2(fb(u,vec2(5.),4),fb(u+.5,vec2(5.),4)); vec3 a=wo(w,vec2(7.)), b=wo(w+.4,vec2(19.)), d=wo(u,vec2(46.)); float l=1.-ss(0.,.3,a.y-a.x), l2=1.-ss(0.,.3,b.y-b.x); h=clamp(.62*l+.42*l2*(.4+n)+.18*(1.-d.x),0.,1.); c=vec3(.86,.89,.9); r=.6;
  } else if(uL==11){ h=.5+.03*n; c=vec3(.86+.08*n); r=.14+.05*n2; }
  else if(uL==12){ h=.5+.02*fine; c=C(212.,206.,196.); r=.16+.1*n2; m=1.; }
  else if(uL==13){ vec3 k=wo(u,vec2(34.)); h=.6*ss(0.,.3,k.y-k.x)+.3*n; c=vec3(.62+.3*n)*(.8+.2*h); r=.62; }
  else if(uL==14){ vec3 k=wo(u,vec2(12.)); float e=ss(.02,.3,k.y-k.x); h=e*(.6+.3*k.z)+.1*fine; c=mix(C(84.,76.,66.),C(162.,152.,138.),k.z*.7+.3*n)*mix(.5,1.,e); r=.86; }
  else { // water ripples: short crossing crests
    vec2 w=u+.07*vec2(fb(u,vec2(3.),3)-.5,fb(u+.6,vec2(3.),3)-.5); h=.55*rg(w,vec2(5.,4.),3)+.3*(1.-abs(2.*fb(w.yx+.3,vec2(7.,8.),3)-1.))+.15*fb(u,vec2(22.),3); r=0.; }
  gl_FragColor = vec4(sqrt(clamp(c,0.,1.)),h); oR = vec4(r,m,0.,1.);
}`;

const NORMAL = /* glsl */`
uniform sampler2D tH, tR; uniform vec2 uStr;
void main(){ float e=1./float(textureSize(tH,0).x);
  #define S(x,y) texture(tH,fract(vUv+vec2(x,y)*e)).a
  float l=S(-1,1)+2.*S(-1,0)+S(-1,-1), r=S(1,1)+2.*S(1,0)+S(1,-1), d=S(-1,-1)+2.*S(0,-1)+S(1,-1), u=S(-1,1)+2.*S(0,1)+S(1,1);
  vec3 n=normalize(vec3((l-r)*uStr.x,(d-u)*uStr.x,1.));
  gl_FragColor=vec4(n.xy*.5+.5, texture(tR,vUv).r, texture(tH,vUv).a); }`;

const SPRITES = /* glsl */`
uniform int uL;
float leaf(vec2 p, float l, float w){ float t=p.y/l; if(t<0.||t>1.) return -1.; float b=w*sin(3.14159*pow(t,.75))*(1.-.25*t); return 1.-abs(p.x)/max(b,1e-4); }
void main(){
  vec2 u=vUv; vec3 c=C(74.,92.,34.); float h=0., a=0.; vec2 p=u*2.-1.;
  if(uL==0||uL==2){ // a spray of leaves on twigs; layer 2 is finer (birch, willow)
    int N=uL==0?64:110; for(int i=0;i<N;i++){ float fi=float(i); vec2 r=h2(vec2(fi,3.)), q=h2(vec2(fi,17.)); float ang=r.x*6.283, rad=sqrt(r.y)*.74; vec2 o=vec2(cos(ang),sin(ang))*rad; float t=ang+(q.x-.5)*2.2, s=(uL==0?.3:.2)*(.7+.6*q.y); vec2 d=p-o; float k=t-1.5708; d=vec2(d.x*cos(k)+d.y*sin(k),-d.x*sin(k)+d.y*cos(k)); float v=leaf(d,s,s*(uL==0?.34:.27)); if(v>0.){ float z=fi/float(N); float rib=ss(0.,.12,1.-v<.88?abs(d.x)/(s*.05):1.); a=1.; h=.35+.55*z+.12*sqrt(v); float g=h1(vec2(fi,29.)); c=mix(C(54.,74.,24.),C(128.,142.,52.),.55*z+.45*g); c=mix(c,C(168.,140.,52.),step(.88,g)*.6); c*=mix(.78,1.,ss(0.,.05,abs(d.x)/s))*(.8+.2*v); } }
    if(a<.5) for(int i=0;i<9;i++){ float t=float(i)*.698+.3; vec2 d=vec2(cos(t),sin(t)); float x=dot(p,d), y=abs(p.x*d.y-p.y*d.x)+.02*sin(x*9.); if(x>0.&&x<.72&&y<.014){ a=1.; h=.2; c=C(82.,62.,44.); } }
  } else if(uL==1){ // conifer bough: needles off a stem and side twigs
    for(int i=-1;i<11;i++){ float s=i%2==0?1.:-1.; vec2 o=i<0?vec2(0.,-.96):vec2(0.,-.84+float(i)*.145), e=i<0?vec2(0.,.92):o+vec2(s*(.86-.055*float(i)),.42-.01*float(i)); vec2 d=e-o; float L=length(d); d/=L; vec2 q=p-o; float x=dot(q,d), y=q.x*d.y-q.y*d.x; float w=.15*ss(L*1.04,L*.6,x)*ss(-.05,.08,x)+.02; if(x>-.02&&x<L+.05&&abs(y)<w){ float nd=fract((x-abs(y)*.9)*26.), id=floor((x-abs(y)*.9)*26.); if(abs(nd-.5)<.36*(1.-abs(y)/w)+.1||abs(y)<.012){ a=1.; float g=h1(vec2(id,float(i)*2.+step(0.,y)+40.)); h=.5+.4*g; c=mix(C(30.,50.,30.),C(86.,110.,58.),.5*g+.5*abs(y)/w); if(abs(y)<.012) c=C(76.,56.,40.); } } }
  } else { // grass and reeds
    for(int i=0;i<34;i++){ float fi=float(i); vec2 r=h2(vec2(fi,51.)), q=h2(vec2(fi,67.)); float x0=(r.x*2.-1.)*.62, H=(.55+.45*r.y)*1.9, t=(p.y+1.)/H; if(t<1.){ float x=x0+(q.x-.5)*1.1*t*t+(x0*.35)*t; float w=.034*(1.-t*.92); if(abs(p.x-x)<w){ a=1.; h=.3+.6*fi/34.; c=mix(C(48.,60.,24.),C(150.,146.,74.),t*.75+.25*q.y); c=mix(c,C(178.,154.,96.),step(.72,q.y)*.7*t); c*=.75+.35*fi/34.; } } }
  }
  gl_FragColor=vec4(sqrt(c),h); oR=vec4(a,0.,0.,1.);
}`;

const arr = (n, size, wrap, aniso) => { const t = new THREE.WebGLArrayRenderTarget(size, size, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: wrap, wrapT: wrap }); t.texture.anisotropy = aniso; return t; };

export async function bake(renderer, tick) {
  if (STEP < 1) return;
  const S = Q.tex, an = Math.min(8, renderer.capabilities.getMaxAnisotropy()), N = 16;
  const A = arr(N, S, THREE.RepeatWrapping, an), B = arr(N, S, THREE.RepeatWrapping, an), sp = arr(4, Q.sprite, THREE.ClampToEdgeWrapping, 4);
  const tmp = new THREE.WebGLRenderTarget(S, S, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const m = pass(NOISE + MATERIALS, { uL: { value: 0 } }, { glslVersion: THREE.GLSL3 });
  const mrt = m => m.fragmentShader = 'layout(location=0) out vec4 o0; layout(location=1) out vec4 oR;\n#define gl_FragColor o0\n' + m.fragmentShader; mrt(m);
  const copy = pass('uniform sampler2D tH; void main(){ gl_FragColor=texture(tH,vUv); }', { tH: { value: tmp.textures[0] } });
  const nrm = pass(NORMAL, { tH: { value: tmp.textures[0] }, tR: { value: tmp.textures[1] }, uStr: { value: new THREE.Vector2() } });
  const strength = [2.2, 1.5, 1.6, 1.3, 2.2, 1, .35, .7, 1.5, 1.6, .8, .06, .08, .5, 1.6, 2.6];
  // Mipmaps are only needed once, after the last layer.
  A.texture.generateMipmaps = B.texture.generateMipmaps = false;
  for (let i = 0; i < N; i++) {
    if (i === N - 1) A.texture.generateMipmaps = B.texture.generateMipmaps = true;
    m.uniforms.uL.value = i; draw(renderer, m, tmp); draw(renderer, copy, A, i); nrm.uniforms.uStr.value.x = strength[i] * S / 512; draw(renderer, nrm, B, i);
    if (i % 4 === 3) await tick('Mixing paint and stone', .02 + i / N * .15);
  }
  // Leaf and grass sprites: colour + coverage, and a normal map from the same height.
  const l = pass(NOISE + SPRITES, { uL: { value: 0 } }, { glslVersion: THREE.GLSL3 }), sn = arr(4, Q.sprite, THREE.ClampToEdgeWrapping, 2); mrt(l); sp.texture.generateMipmaps = sn.texture.generateMipmaps = false; nrm.uniforms.uStr.value.x = .8;
  const cut = pass('uniform sampler2D tH,tR; void main(){ gl_FragColor=vec4(texture(tH,vUv).rgb,texture(tR,vUv).r); }', { tH: { value: tmp.textures[0] }, tR: { value: tmp.textures[1] } });
  for (let i = 0; i < 4; i++) { if (i === 3) sp.texture.generateMipmaps = sn.texture.generateMipmaps = true; l.uniforms.uL.value = i; draw(renderer, l, tmp); draw(renderer, cut, sp, i); draw(renderer, nrm, sn, i); }
  U.tLeafN = { value: sn.texture };
  tmp.dispose(); [m, copy, nrm, l, cut].forEach(x => x.dispose());
  U.tA = { value: A.texture }; U.tN = { value: B.texture }; U.tLeaf = { value: sp.texture }; renderer.setRenderTarget(null);
}
