// A small wave tank that follows the camera. Boats press on it; the V-shaped wakes come out of the wave equation.
// r: height, g: previous height, b: foam.
import * as THREE from 'three';
import { STEP, Q } from './config.js';
import { pass, draw, U } from './glsl.js';

export class Wake {
  constructor(renderer) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter };
    this.r = renderer; this.a = new THREE.WebGLRenderTarget(Q.sim, Q.sim, o); this.b = this.a.clone(); this.x = this.z = 0;
    U.tWake = { value: this.a.texture }; U.uWake = { value: new THREE.Vector4(0, 0, Q.simSize, 1 / Q.sim) };
    this.m = pass(/* glsl */`
uniform sampler2D tW; uniform vec2 uShift; uniform vec4 uWake; uniform vec4 uBoats[4]; uniform vec4 uBoatV;
vec4 S(vec2 u){ return any(greaterThan(abs(u-.5),vec2(.5)))?vec4(0.):texture(tW,u); }
void main(){
  float e = uWake.w, dx = uWake.z*e; vec2 u = vUv+uShift, p = uWake.xy+(vUv-.5)*uWake.z;
  vec4 c = S(u), l=S(u-vec2(e,0.)), r=S(u+vec2(e,0.)), d=S(u-vec2(0.,e)), t=S(u+vec2(0.,e));
  float avg = (l.r+r.r+d.r+t.r)*.25, k = 7.2/60./dx; k *= k;
  float h = (2.*c.r-c.g + k*4.*(avg-c.r)*.96)*.9955; h = mix(h, avg, .012);
  float foam = mix(c.b,(l.b+r.b+d.b+t.b)*.25,.09)*.984 - .0006;
  for(int i=0;i<4;i++){ vec4 b=uBoats[i]; vec2 q=p-b.xy; float v=uBoatV[i]/25., a=dot(q,-b.zw), s=dot(q,vec2(b.w,-b.z)); if(abs(a)>8.||abs(s)>5.) continue;
    float v2=v*v; h += v2*(.042*exp(-pow(a-1.3,2.)*1.1)*exp(-pow(abs(s)-.95,2.)*3.2) - .05*exp(-pow(a+2.4,2.)*.7)*exp(-s*s*1.3));
    float edge=exp(-pow(abs(s)-1.02,2.)*16.)*ss(2.2,.6,a)*ss(-3.8,-2.6,a), jet=exp(-s*s*1.9)*ss(-5.,-3.8,a)*ss(-2.8,-3.2,a);
    foam += v2*(edge*.12+jet*.34)*(.6+.8*fract(sin(dot(floor(p*4.),vec2(12.9,78.2))+uTime)*4375.5)); }
  foam += ss(.13,.3,abs(c.r-avg)/dx*1.2)*.05;
  gl_FragColor = vec4(clamp(h,-1.2,1.2), c.r, clamp(foam,0.,1.4), 1.);
}`, { tW: { value: null }, uShift: { value: new THREE.Vector2() } });
  }
  step(n, focus, dir) {
    const dx = Q.simSize / Q.sim;
    for (let i = 0; i < Math.min(n, 4); i++) {
      const x = Math.round((focus.x + dir.x * Q.simSize * .33) / dx) * dx, z = Math.round((focus.z + dir.z * Q.simSize * .33) / dx) * dx;
      this.m.uniforms.uShift.value.set((x - this.x) / Q.simSize, (z - this.z) / Q.simSize); this.x = x; this.z = z; U.uWake.value.x = x; U.uWake.value.y = z;
      this.m.uniforms.tW.value = this.a.texture; draw(this.r, this.m, this.b); [this.a, this.b] = [this.b, this.a]; U.tWake.value = this.a.texture;
    }
  }
}
