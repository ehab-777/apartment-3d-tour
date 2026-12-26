import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ROOMS, WALLS, roomAt } from './rooms.js';
import { buildApartment } from './apartment.js';
import { NavGrid, slideMove } from './nav.js';

const CFG = window.APP_CONFIG || {};
const progress = (p, t) => window.__setProgress && window.__setProgress(p, t);
progress(18, 'تجهيز المشهد…');

const $ = (s) => document.querySelector(s);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const isSmall = () => innerWidth < 760;
const EYE = 1.6, RADIUS = 0.22;

/* ---------------- renderer / scene ---------------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let basePR = Math.min(devicePixelRatio || 1, isTouch ? 1.5 : 2);
renderer.setPixelRatio(basePR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;   // static scene: render shadows once

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe7ee);
scene.fog = new THREE.Fog(0xdfe4e3, 300, 2600);
const camera = new THREE.PerspectiveCamera(isSmall() ? 74 : 66, innerWidth / innerHeight, 0.05, 8000);
camera.rotation.order = 'YXZ';

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

/* sky + sun (Riyadh afternoon, sun from south-west) */
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(-28));
// theta measured from +z (south) toward +x (east); -28° → sun in the south-west, shining through the south windows
// gradient sky dome with sun glow (cheap + controllable on mobile)
const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  uniforms: { sunDir: { value: sunDir }, zenith: { value: new THREE.Color(0x3f7fc4) }, mid: { value: new THREE.Color(0x8fbbe3) },
    horizon: { value: new THREE.Color(0xe4ecef) }, below: { value: new THREE.Color(0xd9cdb8) } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
  fragmentShader: `varying vec3 vDir; uniform vec3 sunDir, zenith, mid, horizon, below;
    void main(){
      float h = vDir.y;
      vec3 c = h > 0.0 ? mix(horizon, mid, smoothstep(0.0, 0.18, h)) : mix(horizon, below, smoothstep(0.0, -0.04, h));
      c = h > 0.18 ? mix(mid, zenith, smoothstep(0.18, 0.75, h)) : c;
      float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
      c += vec3(1.0, 0.92, 0.78) * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.22);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
}));
sky.renderOrder = -1; sky.frustumCulled = false;
scene.add(sky);

const hemi = new THREE.HemisphereLight(0xfff3e2, 0xbfa98d, 0.75);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.position.copy(sunDir).multiplyScalar(30).add(new THREE.Vector3(6, 0, 5));
sun.target.position.set(6, 0, 5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(isTouch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 70 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
scene.add(sun, sun.target);

/* ---------------- textures ---------------- */
const manager = new THREE.LoadingManager();
const texLoaded = new Promise((res) => { manager.onLoad = res; manager.onError = (u) => console.warn('texture failed', u); });
manager.onProgress = (_u, l, t) => progress(18 + 52 * (l / t), 'تحميل الخامات والأسطح…');
const tl = new THREE.TextureLoader(manager);
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const tex = (f, srgb = true) => {
  const t = tl.load('assets/textures/' + f);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
};
const T = {
  floor: tex('laminate_floor_02_diff.jpg'), floorN: tex('laminate_floor_02_nor.jpg', false),
  stone: tex('marble_01_diff.jpg'), stoneN: tex('marble_01_nor.jpg', false),
  wood: tex('kitchen_wood_diff.jpg'), woodN: tex('kitchen_wood_nor.jpg', false),
};

/* ---------------- apartment ---------------- */
const apt = buildApartment(T, { mobile: isTouch });
scene.add(apt.root);

for (const L of apt.lights) {
  const pl = new THREE.PointLight(0xffd9ad, L.i, 9, 2);
  pl.position.set(L.x, 2.65, L.z); scene.add(pl);
}
const nav = new NavGrid(apt.colliders, { x0: 0, x1: 12, z0: 0, z1: 10 }, 0.05, 0.27);

/* ---------------- state ---------------- */
const S = {
  mode: 'doll', pos: { x: 0.75, z: 4.45 }, yaw: 0, pitch: -0.05,
  path: null, stuck: 0, tween: null, keys: new Set(), room: null, dollRoom: null, intro: true,
};
const orbit = new OrbitControls(camera, canvas);
Object.assign(orbit, { enableDamping: true, dampingFactor: 0.08, minDistance: 4, maxDistance: 34, maxPolarAngle: 1.22, screenSpacePanning: false, rotateSpeed: 0.7 });
orbit.target.set(6, 0, 5);
orbit.enabled = false;

const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const quatFromYawPitch = (yaw, pitch) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
const quatLook = (pos, target) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, target, new THREE.Vector3(0, 1, 0)));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function dollViewFor(room) {
  if (!room) return { pos: new THREE.Vector3(6, isSmall() ? 19 : 15.5, isSmall() ? 15 : 13.2), target: new THREE.Vector3(6, 0, 5.4) };
  const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
  const s = Math.max(room.x1 - room.x0, room.z1 - room.z0);
  const d = s * 1.25 + 5.5;
  return { pos: new THREE.Vector3(cx, d * 0.86, cz + d * 0.5), target: new THREE.Vector3(cx, 0, cz) };
}

function tweenCamera(toPos, toQuat, dur, onDone, arc = 0) {
  S.path = null; hideMarker(); orbit.enabled = false;
  S.tween = { t: 0, dur, p0: camera.position.clone(), q0: camera.quaternion.clone(), p1: toPos, q1: toQuat, onDone, arc };
}

function setCeiling(v) { apt.ceilingGroup.visible = v; }

function enterWalk(x, z, yaw, pitch = -0.06, dur = 1.6) {
  orbit.enabled = false;
  const p = { x, z };
  if (!nav.freeAt(x, z)) { const c = nav.center(nav.nearestFree(nav.idx(x, z))); p.x = c.x; p.z = c.z; }
  const wasDoll = S.mode === 'doll';
  S.mode = 'walk'; updateModeUI();
  tweenCamera(new THREE.Vector3(p.x, EYE, p.z), quatFromYawPitch(yaw, pitch), dur, () => {
    S.pos = p; S.yaw = yaw; S.pitch = pitch; setCeiling(true);
  }, wasDoll ? 0 : 0.25);
  if (wasDoll) setTimeout(() => setCeiling(true), dur * 800);
}

function enterDoll(room = null, dur = 1.6) {
  S.mode = 'doll'; S.dollRoom = room; updateModeUI();
  setCeiling(false);
  const v = dollViewFor(room);
  tweenCamera(v.pos, quatLook(v.pos, v.target), dur, () => { orbit.target.copy(v.target); orbit.enabled = true; orbit.update(); });
}

function flyToRoom(id) {
  const r = ROOMS.find((q) => q.id === id); if (!r) return;
  S.intro = false;
  if (S.mode === 'doll') { enterDoll(r, 1.3); return; }
  const v = r.view, yaw = yawTo(v.tx - v.x, v.tz - v.z);
  const d = Math.hypot(v.x - camera.position.x, v.z - camera.position.z);
  enterWalk(v.x, v.z, yaw, v.pitch ?? -0.06, THREE.MathUtils.clamp(0.9 + d * 0.09, 1, 2.2));
}

/* ---------------- input ---------------- */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pickFloor(cx, cy) {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(apt.pickables, false);
  if (!hits.length) return null;
  const h = hits[0];
  if (h.object.userData.isFloor || h.point.y < 0.05) return { x: h.point.x, z: h.point.z, floor: true };
  const back = raycaster.ray.direction.clone().multiplyScalar(-0.35);
  return { x: h.point.x + back.x, z: h.point.z + back.z, floor: false };
}

// floor marker
const marker = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false }));
marker.position.y = 0.015; marker.renderOrder = 5; scene.add(marker);
const hover = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.18, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
hover.position.y = 0.014; hover.visible = false; scene.add(hover);
function showMarker(x, z) { marker.position.x = x; marker.position.z = z; marker.material.opacity = 0.9; }
function hideMarker() { marker.material.opacity = 0; }

function walkTo(x, z) {
  const path = nav.findPath(S.pos.x, S.pos.z, x, z);
  if (!path || !path.length) { toast('لا يمكن الوصول إلى هذه النقطة'); return; }
  S.path = path; S.stuck = 0;
  const end = path[path.length - 1]; showMarker(end.x, end.z);
}

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button > 0) return;
  S.intro = false;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, multi: false };
  if (S.mode === 'walk') canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) {
    if (!isTouch && S.mode === 'walk' && !S.tween) {
      const p = pickFloor(e.clientX, e.clientY);
      if (p && p.floor && nav.freeAt(p.x, p.z)) { hover.visible = true; hover.position.x = p.x; hover.position.z = p.z; } else hover.visible = false;
    }
    return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (S.mode === 'walk' && !S.tween) {
    const k = isTouch ? 0.0055 : 0.0042;
    S.yaw += dx * k; S.pitch = THREE.MathUtils.clamp(S.pitch + dy * k, -1.15, 1.0);
    hover.visible = false;
  }
});
const endDrag = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const tap = drag.moved < 9 && performance.now() - drag.t < 450;
  drag = null;
  if (!tap || S.tween) return;
  const p = pickFloor(e.clientX, e.clientY);
  if (!p) return;
  if (S.mode === 'walk') walkTo(p.x, p.z);
  else {
    const r = roomAt(p.x, p.z);
    if (r) enterWalk(THREE.MathUtils.clamp(p.x, 0.3, 11.7), THREE.MathUtils.clamp(p.z, 0.3, 9.7),
      yawTo((r.x0 + r.x1) / 2 - p.x + 0.001, (r.z0 + r.z1) / 2 - p.z - 0.5) , -0.06, 1.5);
  }
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('pointerleave', () => { hover.visible = false; });
canvas.addEventListener('touchstart', (e) => { if (e.touches.length > 1 && drag) drag.moved = 999; }, { passive: true });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'ص', 'ش', 'س', 'ي'].includes(k)) {
    S.keys.add(k); S.intro = false;
    if (S.mode === 'walk') { S.path = null; hideMarker(); }
    if (k.startsWith('arrow')) e.preventDefault();
  }
});
addEventListener('keyup', (e) => S.keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => S.keys.clear());

/* ---------------- update ---------------- */
const tmpP = { x: 0, z: 0 };
function updateWalk(dt) {
  const K = S.keys;
  const fwd = (K.has('w') || K.has('arrowup') || K.has('ص') ? 1 : 0) - (K.has('s') || K.has('arrowdown') || K.has('س') ? 1 : 0);
  const str = (K.has('d') || K.has('ي') ? 1 : 0) - (K.has('a') || K.has('ش') ? 1 : 0);
  const turn = (K.has('arrowleft') || K.has('q') ? 1 : 0) - (K.has('arrowright') || K.has('e') ? 1 : 0);
  S.yaw += turn * 1.8 * dt;
  if (fwd || str) {
    const sp = (K.has('shift') ? 3.2 : 1.9) * dt, sy = Math.sin(S.yaw), cy = Math.cos(S.yaw);
    let dx = -sy * fwd + cy * str, dz = -cy * fwd - sy * str; const l = Math.hypot(dx, dz) || 1;
    slideMove(S.pos, (dx / l) * sp, (dz / l) * sp, RADIUS, apt.colliders);
  } else if (S.path) {
    const wp = S.path[0], dx = wp.x - S.pos.x, dz = wp.z - S.pos.z, d = Math.hypot(dx, dz);
    const sp = Math.min(d, 1.7 * dt);
    if (d < 0.04) { S.path.shift(); if (!S.path.length) { S.path = null; hideMarker(); } }
    else {
      const moved = slideMove(S.pos, (dx / d) * sp, (dz / d) * sp, RADIUS * 0.85, apt.colliders);
      S.stuck = moved < sp * 0.3 ? S.stuck + dt : 0;
      if (S.stuck > 0.5) { S.path = null; hideMarker(); }
      // gently turn toward walking direction when heading somewhere far
      const target = yawTo(dx, dz); let diff = target - S.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (d > 0.6) S.yaw += diff * Math.min(1, dt * 2.2);
    }
  }
  camera.position.set(S.pos.x, EYE, S.pos.z);
  camera.quaternion.copy(quatFromYawPitch(S.yaw, S.pitch));
}

let last = performance.now(), introT = 0;
const clock = { frames: 0, acc: 0, checked: false };
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  if (S.tween) {
    const tw = S.tween; tw.t += dt / tw.dur; const k = ease(Math.min(1, tw.t));
    camera.position.lerpVectors(tw.p0, tw.p1, k); camera.position.y += Math.sin(Math.PI * k) * tw.arc;
    camera.quaternion.slerpQuaternions(tw.q0, tw.q1, k);
    if (tw.t >= 1) { S.tween = null; tw.onDone && tw.onDone(); }
  } else if (S.mode === 'walk') updateWalk(dt);
  else {
    orbit.update();
    orbit.target.x = THREE.MathUtils.clamp(orbit.target.x, -2, 14);
    orbit.target.z = THREE.MathUtils.clamp(orbit.target.z, -2, 12);
    orbit.target.y = 0;
    if (S.intro) { if (!introT) introT = now; if (now - introT > 2200) { S.intro = false; flyToRoomWalkIntro(); } }
  }

  marker.material.opacity *= S.path ? 1 : 0.9;
  marker.scale.setScalar(1 + Math.sin(now / 180) * 0.06);

  updateRoomLabel();
  drawMinimap();
  updateDollLabels();
  renderer.render(scene, camera);

  // adaptive resolution on slow devices
  if (!clock.checked) {
    clock.frames++; clock.acc += dt;
    if (clock.acc > 3) {
      clock.checked = true;
      const fps = clock.frames / clock.acc;
      if (fps < 28 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); onResize(); }
    }
  }
}
function flyToRoomWalkIntro() {
  const r = ROOMS.find((q) => q.id === 'corridor'), v = r.view;
  enterWalk(v.x, v.z, yawTo(v.tx - v.x, v.tz - v.z), -0.06, 2.4);
}

/* ---------------- UI ---------------- */
const chips = $('#rooms');
for (const r of ROOMS) {
  const b = document.createElement('button');
  b.className = 'chip'; b.dataset.id = r.id;
  b.innerHTML = `<span>${r.short}</span><small>${fmt(r.area)} م²</small>`;
  b.addEventListener('click', () => flyToRoom(r.id));
  chips.appendChild(b);
}
function fmt(n) { return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''); }

$('#modeWalk').addEventListener('click', () => {
  if (S.mode === 'walk') return; S.intro = false;
  const r = S.dollRoom || ROOMS.find((q) => q.id === 'corridor'); const v = r.view;
  enterWalk(v.x, v.z, yawTo(v.tx - v.x, v.tz - v.z));
});
$('#modeDoll').addEventListener('click', () => { if (S.mode === 'doll') return; S.intro = false; enterDoll(null); });

let hintT;
function updateModeUI() {
  const hn = $('#hint'); hn.classList.remove('fade'); clearTimeout(hintT); hintT = setTimeout(() => hn.classList.add('fade'), 7000);
  $('#modeWalk').classList.toggle('on', S.mode === 'walk');
  $('#modeDoll').classList.toggle('on', S.mode === 'doll');
  document.body.dataset.mode = S.mode;
  $('#hint').textContent = S.mode === 'walk'
    ? (isTouch ? 'اسحب للنظر حولك • المس الأرض للانتقال' : 'اسحب بالماوس للنظر • انقر على الأرض للانتقال • أو استخدم W A S D')
    : (isTouch ? 'اسحب للدوران • إصبعان للتقريب • المس أي غرفة لدخولها' : 'اسحب للدوران • العجلة للتقريب • انقر على أي غرفة لدخولها');
}

let lastLabel = '';
function updateRoomLabel() {
  let r;
  if (S.mode === 'walk' || (S.tween && S.mode === 'walk')) r = roomAt(camera.position.x, camera.position.z);
  else r = S.dollRoom;
  const key = r ? r.id : 'all';
  if (key === lastLabel) return; lastLabel = key;
  $('#roomName').textContent = r ? r.name : 'الشقة كاملة';
  $('#roomArea').textContent = `${fmt(r ? r.area : (CFG.unit?.area ?? 120))} م²`;
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', r && c.dataset.id === r.id));
  const on = document.querySelector('.chip.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
}

/* doll mode floating room labels */
const labelLayer = $('#labels');
const dollLabels = ROOMS.map((r) => {
  const d = document.createElement('button'); d.className = 'rlabel';
  d.innerHTML = `${r.short}<small>${fmt(r.area)} م²</small>`;
  d.addEventListener('click', () => flyToRoom(r.id));
  labelLayer.appendChild(d); return { r, d, v: new THREE.Vector3((r.x0 + r.x1) / 2, 0.4, (r.z0 + r.z1) / 2) };
});
const pv = new THREE.Vector3();
function updateDollLabels() {
  const show = S.mode === 'doll' && !S.tween;
  labelLayer.style.opacity = show ? 1 : 0;
  if (!show) return;
  for (const L of dollLabels) {
    pv.copy(L.v).project(camera);
    const vis = pv.z < 1 && Math.abs(pv.x) < 1.1 && Math.abs(pv.y) < 1.1;
    L.d.style.display = vis ? '' : 'none';
    if (vis) L.d.style.transform = `translate(-50%,-50%) translate(${(pv.x * 0.5 + 0.5) * innerWidth}px, ${(-pv.y * 0.5 + 0.5) * innerHeight}px)`;
  }
}

/* minimap */
const mm = $('#minimap'), mctx = mm.getContext('2d');
let mmScale = 1, mmPad = 8;
function sizeMinimap() {
  const w = mm.clientWidth, h = mm.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
  mm.width = w * pr; mm.height = h * pr; mctx.setTransform(pr, 0, 0, pr, 0, 0);
  mmScale = Math.min((w - mmPad * 2) / 12, (h - mmPad * 2) / 10);
}
const roomFill = { living: '#efe4d3', kitchen: '#e6e1d8', master: '#efe4d3', bed2: '#efe4d3', corridor: '#f3ebdf', ensuite: '#dde3e4', guest: '#dde3e4' };
function drawMinimap() {
  const w = mm.clientWidth, h = mm.clientHeight, s = mmScale;
  const ox = (w - 12 * s) / 2, oz = (h - 10 * s) / 2;
  const X = (x) => ox + x * s, Z = (z) => oz + z * s;
  mctx.clearRect(0, 0, w, h);
  const cur = lastLabel;
  for (const r of ROOMS) {
    mctx.fillStyle = r.id === cur ? '#f6d7a7' : roomFill[r.id];
    mctx.fillRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
  }
  for (const wl of WALLS) {
    const segs = []; let a = wl.from;
    const ops = [...wl.open].sort((p, q) => p.a - q.a);
    for (const o of ops) { segs.push([a, o.a, 'w']); segs.push([o.a, o.b, o.kind]); a = o.b; }
    segs.push([a, wl.to, 'w']);
    for (const [p, q, k] of segs) {
      if (k === 'door') continue;
      mctx.strokeStyle = k === 'window' ? '#7fb6d6' : '#4a4038';
      mctx.lineWidth = k === 'window' ? 2 : Math.max(2, wl.t * s);
      mctx.beginPath();
      if (wl.axis === 'x') { mctx.moveTo(X(p), Z(wl.at)); mctx.lineTo(X(q), Z(wl.at)); }
      else { mctx.moveTo(X(wl.at), Z(p)); mctx.lineTo(X(wl.at), Z(q)); }
      mctx.stroke();
    }
  }
  // player
  let px, pz, yaw;
  if (S.mode === 'walk' || S.tween) { px = camera.position.x; pz = camera.position.z; }
  else { px = orbit.target.x; pz = orbit.target.z; }
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); yaw = Math.atan2(dir.x, dir.z);
  if (px > -1 && px < 13 && pz > -1 && pz < 11) {
    const cx = X(px), cz = Z(pz);
    const g = mctx.createRadialGradient(cx, cz, 0, cx, cz, 26);
    g.addColorStop(0, 'rgba(184,134,74,0.55)'); g.addColorStop(1, 'rgba(184,134,74,0)');
    mctx.fillStyle = g; mctx.beginPath(); mctx.moveTo(cx, cz);
    mctx.arc(cx, cz, 26, Math.PI / 2 - yaw - 0.55, Math.PI / 2 - yaw + 0.55); mctx.closePath(); mctx.fill();
    mctx.fillStyle = '#b8864a'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(cx, cz, 5, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
  }
}
mm.addEventListener('click', (e) => {
  const rect = mm.getBoundingClientRect(), s = mmScale;
  const ox = (rect.width - 12 * s) / 2, oz = (rect.height - 10 * s) / 2;
  const x = (e.clientX - rect.left - ox) / s, z = (e.clientY - rect.top - oz) / s;
  const r = roomAt(x, z); if (!r) return; S.intro = false;
  if (S.mode === 'walk' && !S.tween) walkTo(x, z);
  else enterWalk(x, z, yawTo((r.x0 + r.x1) / 2 - x + 0.001, (r.z0 + r.z1) / 2 - z));
});

/* unit panel + CTA */
const U = CFG.unit || {};
$('#brand').textContent = CFG.companyName || '';
$('#uArea').textContent = `${U.area ?? 120} م²`;
$('#uBeds').textContent = U.bedrooms ?? 2;
$('#uBaths').textContent = U.bathrooms ?? 2;
$('#uStatus').textContent = U.status || 'متاح';
$('#uPrice').textContent = U.price || 'عند الطلب';
$('#uTitle').textContent = `${CFG.projectName || 'شقة نموذجية'} – ${U.area ?? 120} م²`;

function waLink(text) {
  const num = String(CFG.whatsappNumber || '').replace(/\D/g, '');
  const ok = /^\d{8,15}$/.test(num) && !/X/i.test(CFG.whatsappNumber || '');
  if (!ok) console.warn('config.js: whatsappNumber is a placeholder – opening WhatsApp contact picker.');
  return `https://wa.me/${ok ? num : ''}?text=${encodeURIComponent(text)}`;
}
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
function openWA(text) { window.open(waLink(text), '_blank', 'noopener'); }
document.querySelectorAll('[data-wa]').forEach((b) => b.addEventListener('click', () => openWA(fill(CFG.messages?.inquiry || 'مرحباً {company}', { company: CFG.companyName || '' }))));
const modal = $('#bookModal');
document.querySelectorAll('[data-book]').forEach((b) => b.addEventListener('click', () => { modal.hidden = false; $('#bName').focus(); }));
modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) modal.hidden = true; });
const dIn = $('#bDate'); const tmr = new Date(Date.now() + 86400000); dIn.min = new Date().toISOString().slice(0, 10); dIn.value = tmr.toISOString().slice(0, 10);
$('#bookForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#bName').value.trim() || '—';
  const date = dIn.value ? new Date(dIn.value + 'T12:00').toLocaleDateString('ar-SA-u-ca-gregory', { weekday: 'long', day: 'numeric', month: 'long' }) : '—';
  const time = $('#bTime').value;
  openWA(fill(CFG.messages?.booking || 'حجز موعد {name} {date} {time}', { company: CFG.companyName || '', name, date, time }));
  modal.hidden = true;
});
$('#infoToggle').addEventListener('click', () => document.body.classList.toggle('info-open'));
$('#infoClose').addEventListener('click', () => document.body.classList.remove('info-open'));

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800); }

function onResize() {
  camera.aspect = innerWidth / innerHeight; camera.fov = isSmall() ? 74 : 66; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); sizeMinimap();
}
addEventListener('resize', onResize);

/* ---------------- start ---------------- */
await texLoaded;
progress(82, 'بناء الإضاءة والظلال…');
await new Promise((r) => setTimeout(r, 30));
const v0 = dollViewFor(null);
camera.position.copy(v0.pos); camera.lookAt(v0.target);
setCeiling(false);
renderer.shadowMap.needsUpdate = true;
{ // one-time reflection capture from inside the apartment for mirrors
  const rt = new THREE.WebGLCubeRenderTarget(isTouch ? 128 : 256, { type: THREE.HalfFloatType });
  const cc = new THREE.CubeCamera(0.05, 100, rt); cc.position.set(5.9, 1.6, 2.9);
  setCeiling(true); cc.update(renderer, scene); setCeiling(false);
  apt.materials.mirror.envMap = rt.texture; apt.materials.mirror.envMapIntensity = 1.0; apt.materials.mirror.needsUpdate = true;
}
try { await renderer.compileAsync(scene, camera); } catch { renderer.compile(scene, camera); }
progress(96, 'جاهز تقريباً…');
sizeMinimap(); updateModeUI();
orbit.target.copy(v0.target);
renderer.render(scene, camera);
progress(100, 'جاهز');
document.body.classList.add('ready');
requestAnimationFrame((t) => { last = t; loop(t); });

// testing / debugging hook
window.__app = { S, nav, flyToRoom, enterDoll, enterWalk, walkTo, camera, apt, roomAt };
