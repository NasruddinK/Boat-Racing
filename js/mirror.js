// Renders the scene again from a camera mirrored under the water.
import * as THREE from 'three';
import { Q } from './config.js';
import { U } from './glsl.js';

export class Mirror {
  constructor(r) { this.r = r; this.cam = new THREE.PerspectiveCamera(); this.m = new THREE.Matrix4(); U.uMirM = { value: this.m }; U.tMir = { value: null }; }
  resize(w, h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(Math.max(2, Math.round(w * Q.refl)), Math.max(2, Math.round(h * Q.refl)), { type: THREE.HalfFloatType }); U.tMir.value = this.rt.texture; }
  render(scene, cam, hide) {
    const c = this.cam, f = new THREE.Vector3(), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); cam.getWorldDirection(f);
    c.position.copy(cam.position).setY(-cam.position.y); c.up.set(u.x, -u.y, u.z).negate(); c.lookAt(c.position.clone().add(f.setY(-f.y))); c.updateMatrixWorld();
    c.projectionMatrix.copy(cam.projectionMatrix);
    // Oblique near plane: drop everything below the surface.
    const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), .05).applyMatrix4(c.matrixWorldInverse), k = new THREE.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant), P = c.projectionMatrix, e = P.elements, q = new THREE.Vector4();
    q.set((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w;
    c.projectionMatrixInverse.copy(P).invert();
    this.m.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(c.matrixWorldInverse);
    const was = hide.map(o => o.visible); hide.forEach(o => o.visible = false);
    this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 1); this.r.clear(); this.r.render(scene, c); hide.forEach((o, i) => o.visible = was[i]);
  }
}
