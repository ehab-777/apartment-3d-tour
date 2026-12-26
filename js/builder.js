import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// World-space box-projected UVs so tiled textures stay at real-world scale.
export function worldUV(geo, scale = 1) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  let uv = geo.attributes.uv;
  if (!uv) { uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2); geo.setAttribute('uv', uv); }
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u / scale, v / scale);
  }
  uv.needsUpdate = true;
  return geo;
}

// Collects geometry per material in a transform stack, then merges into few draw calls.
export class Builder {
  constructor() { this.buckets = new Map(); this.colliders = []; this.stack = [new THREE.Matrix4()]; }
  get frame() { return this.stack[this.stack.length - 1]; }
  push(x = 0, z = 0, rotY = 0, y = 0) {
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);
    this.stack.push(this.frame.clone().multiply(m)); return this;
  }
  pop() { if (this.stack.length > 1) this.stack.pop(); return this; }
  add(mat, geo, keepUV = false) {
    if (geo.index) geo = geo.toNonIndexed();
    geo.applyMatrix4(this.frame);
    if (!keepUV) worldUV(geo, mat.userData.uv || 1);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(geo);
    return geo;
  }
  box(mat, x0, x1, y0, y1, z0, z1) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(mat, g);
  }
  rbox(mat, x0, x1, y0, y1, z0, z1, r = 0.03, seg = 2) {
    const sx = Math.abs(x1 - x0), sy = Math.abs(y1 - y0), sz = Math.abs(z1 - z0);
    const rr = Math.min(r, Math.min(sx, sy, sz) / 2 - 0.001);
    const g = new RoundedBoxGeometry(sx, sy, sz, seg, Math.max(0.001, rr));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(mat, g);
  }
  cyl(mat, x, z, y0, y1, rTop, rBot = rTop, seg = 20) {
    const g = new THREE.CylinderGeometry(rTop, rBot, y1 - y0, seg);
    g.translate(x, (y0 + y1) / 2, z);
    return this.add(mat, g);
  }
  // cylinder lying along X or Z axis
  rod(mat, axis, a, b, y, c, r, seg = 12) {
    const g = new THREE.CylinderGeometry(r, r, Math.abs(b - a), seg);
    if (axis === 'x') { g.rotateZ(Math.PI / 2); g.translate((a + b) / 2, y, c); }
    else { g.rotateX(Math.PI / 2); g.translate(c, y, (a + b) / 2); }
    return this.add(mat, g);
  }
  // flat disc facing +/-Z (wall mounted)
  discZ(mat, x, y, z, r, depth = 0.02, seg = 40) {
    const g = new THREE.CylinderGeometry(r, r, depth, seg); g.rotateX(Math.PI / 2); g.translate(x, y, z);
    return this.add(mat, g);
  }
  sphere(mat, x, y, z, r, sx = 1, sy = 1, sz = 1, detail = 1) {
    const g = new THREE.IcosahedronGeometry(r, detail); g.scale(sx, sy, sz); g.translate(x, y, z);
    return this.add(mat, g);
  }
  collider(x0, x1, z0, z1) {
    const pts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(this.frame));
    this.colliders.push({
      x0: Math.min(...pts.map(p => p.x)), x1: Math.max(...pts.map(p => p.x)),
      z0: Math.min(...pts.map(p => p.z)), z1: Math.max(...pts.map(p => p.z)),
    });
  }
  build(parent, { cast = true, receive = true } = {}) {
    const meshes = [];
    for (const [mat, list] of this.buckets) {
      const geo = mergeGeometries(list, false);
      list.forEach(g => g.dispose());
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast && !mat.transparent && !mat.userData.noShadow;
      mesh.receiveShadow = receive && !mat.transparent;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh); meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}
