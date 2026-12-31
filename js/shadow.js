// Two sun shadow maps: a sharp one that rides with the boat and a wide one for the valley.
import * as THREE from 'three';
import { STEP, Q, LOW } from './config.js';
import { U, SUN } from './glsl.js';
import { depthMat, leafDepthMat } from './materials.js';

class Map1 {
  constructor(size, radius, back, front) {
    const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: d, format: THREE.RedFormat, generateMipmaps: false }); this.size = size; this.R = radius; this.back = back;
    this.cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 1, back + front); this.m = new THREE.Matrix4();
    const z = SUN.clone(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x); this.x = x; this.y = y; this.z = z;
  }
  aim(c) { // snap to whole texels so edges do not crawl
    const t = 2 * this.R / this.size, a = Math.round(c.dot(this.x) / t) * t, b = Math.round(c.dot(this.y) / t) * t, d = c.dot(this.z);
    this.cam.position.set(0, 0, 0).addScaledVector(this.x, a).addScaledVector(this.y, b).addScaledVector(this.z, d + this.back);
    this.cam.up.copy(this.y); this.cam.lookAt(this.cam.position.clone().sub(this.z)); this.cam.updateMatrixWorld(); this.cam.updateProjectionMatrix();
    this.m.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse);
  }
}
export class Shadows {
  constructor(r) {
    this.r = r; this.near = new Map1(Q.shadow, LOW ? 40 : 46, 170, 90); this.wide = new Map1(Q.shadow, 270, 700, 420); this.v = -1; this.solid = depthMat(); this.leaf = null;
    U.uSh0 = { value: this.near.rt.depthTexture }; U.uSh1 = { value: this.wide.rt.depthTexture }; U.uShM0 = { value: this.near.m }; U.uShM1 = { value: this.wide.m }; U.uShT = { value: new THREE.Vector4(1 / Q.shadow, 2 * this.near.R / Q.shadow, 2 * this.wide.R / Q.shadow, 0) };
  }
  draw(scene, map, wide) {
    const hid = [], put = [];
    scene.traverse(o => { if (!o.isMesh) return; const u = o.userData; if (!u.cast || (wide ? u.boat : u.far)) { if (o.visible) { hid.push(o); o.visible = false; } } else { put.push([o, o.material]); o.material = u.leaf ? this.leaf : this.solid; } });
    this.r.setRenderTarget(map.rt); this.r.setClearColor(0xffffff, 1); this.r.clear(); this.r.render(scene, map.cam);
    for (const o of hid) o.visible = true; for (const [o, m] of put) o.material = m;
  }
  update(scene, cam, dir, version) {
    this.leaf ||= leafDepthMat(); const c = new THREE.Vector3();
    this.near.aim(c.copy(cam).addScaledVector(dir, this.near.R * .72).setY(3)); this.draw(scene, this.near, false);
    if (version !== this.v) { this.v = version; this.wide.aim(c.copy(cam).addScaledVector(dir, 190).setY(10)); this.draw(scene, this.wide, true); }
  }
}
