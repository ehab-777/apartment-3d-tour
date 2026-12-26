import * as THREE from 'three';
import { ROOMS, WALLS, roomAt } from './rooms.js';

/* ---------------- data ---------------- */
// 360° panoramas rendered in Blender (Cycles). Image centre faces north (−z).
const PANOS = {
  entry:   { x: 1.1,  z: 4.45, yaw: -2.26 },
  hallW:   { x: 3.3,  z: 4.45, yaw: 3.14 },
  hall:    { x: 6.85, z: 4.4,  yaw: 3.14 },
  hall2:   { x: 9.65, z: 4.4,  yaw: -2.78 },
  living:  { x: 4.3,  z: 8.9,  yaw: 1.17 },
  dining:  { x: 6.4,  z: 6.1,  yaw: 2.3 },
  kitchen: { x: 10.8, z: 6.0,  yaw: 2.67 },
  master:  { x: 8.9,  z: 1.3,  yaw: -1.8 },
  ensuite: { x: 6.5,  z: 0.95, yaw: 1.57 },
  bed2:    { x: 3.3,  z: 2.8,  yaw: 1.2 },
  guest:   { x: 6.85, z: 2.95, yaw: 1.42 },
};
const ROOM_PANO = { living: 'living', kitchen: 'kitchen', master: 'master', ensuite: 'ensuite', bed2: 'bed2', guest: 'guest', corridor: 'entry' };
const EYE = 1.5;
const CFG = window.APP_CONFIG || {};
const $ = (s) => document.querySelector(s);
const progress = (p, t) => window.__setProgress && window.__setProgress(p, t);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));

/* ---------------- line of sight on the plan ---------------- */
const blockers = [];
for (const w of WALLS) {
  let segs = [[w.from, w.to]];
  for (const o of w.open.filter((o) => o.kind === 'door' && !o.closed)) {
    segs = segs.flatMap(([a, b]) => (o.b <= a || o.a >= b) ? [[a, b]] : [[a, o.a + 0.08], [o.b - 0.08, b]].filter(([p, q]) => q - p > 1e-3));
  }
  for (const [a, b] of segs) blockers.push(w.axis === 'x' ? { x0: a, x1: b, z0: w.at - w.t / 2, z1: w.at + w.t / 2 } : { x0: w.at - w.t / 2, x1: w.at + w.t / 2, z0: a, z1: b });
}
blockers.push({ x0: 7.35, x1: 7.65, z0: 4.85, z1: 5.15 });
function segHitsBox(ax, az, bx, bz, c) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - c.x0], [dx, c.x1 - ax], [-dz, az - c.z0], [dz, c.z1 - az]]) {
    if (p === 0) { if (q < 0) return false; } else { const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } }
  }
  return true;
}
const visible = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 9 && !blockers.some((c) => segHitsBox(a.x, a.z, b.x, b.z, c));

/* ---------------- renderer ---------------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(innerWidth < 760 ? 80 : 72, innerWidth / innerHeight, 0.05, 200);
camera.rotation.order = 'YXZ';

const sphereMat = new THREE.ShaderMaterial({
  uniforms: { tA: { value: null }, tB: { value: null }, mixv: { value: 0 } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `varying vec3 vDir; uniform sampler2D tA, tB; uniform float mixv;
    const float PI = 3.141592653589793;
    void main(){
      vec3 d = normalize(vDir);
      vec2 uv = vec2(0.5 + atan(d.x, -d.z) / (2.0*PI), 0.5 + asin(clamp(d.y,-1.0,1.0)) / PI);
      vec4 a = texture2D(tA, uv); vec4 b = texture2D(tB, uv);
      gl_FragColor = mix(a, b, mixv);
      #include <colorspace_fragment>
    }`,
  side: THREE.BackSide, depthWrite: false,
});
const sphere = new THREE.Mesh(new THREE.SphereGeometry(60, 96, 48), sphereMat);
sphere.renderOrder = -1; scene.add(sphere);

/* hotspots (floor circles) */
const spotGeo = new THREE.CircleGeometry(0.26, 48).rotateX(-Math.PI / 2);
const ringGeo = new THREE.RingGeometry(0.22, 0.27, 48).rotateX(-Math.PI / 2);
const spots = {};
for (const id of Object.keys(PANOS)) {
  const g = new THREE.Group();
  const fill = new THREE.Mesh(spotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthTest: false }));
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false }));
  fill.renderOrder = ring.renderOrder = 2;
  fill.userData.id = id; g.add(fill, ring); g.userData = { id, fill, ring };
  scene.add(g); spots[id] = g;
}

/* ---------------- textures ---------------- */
const loader = new THREE.TextureLoader();
const cache = {};
function loadPano(id, onProg) {
  if (cache[id]) return cache[id];
  cache[id] = new Promise((res, rej) => {
    const xhr = new XMLHttpRequest(); xhr.open('GET', `panos/${id}.jpg`); xhr.responseType = 'blob';
    xhr.onprogress = (e) => onProg && e.lengthComputable && onProg(e.loaded / e.total);
    xhr.onload = () => {
      const url = URL.createObjectURL(xhr.response);
      loader.load(url, (t) => {
        t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        renderer.initTexture(t); res(t);
      }, undefined, rej);
    };
    xhr.onerror = rej; xhr.send();
  });
  return cache[id];
}

/* ---------------- state ---------------- */
const S = { cur: null, yaw: 0, pitch: -0.08, fov: camera.fov, trans: null, mode: 'pano', idle: 0, autoRot: true };

function placeSpots() {
  const c = PANOS[S.cur];
  for (const [id, g] of Object.entries(spots)) {
    const p = PANOS[id];
    const show = id !== S.cur && visible(c, p);
    g.visible = show;
    if (show) g.position.set(p.x - c.x, -EYE + 0.01, p.z - c.z);
  }
}

async function goTo(id, opts = {}) {
  if (S.trans || id === S.cur) return;
  const first = !S.cur;
  const tex = await loadPano(id);
  if (first) {
    sphereMat.uniforms.tA.value = tex; sphereMat.uniforms.tB.value = tex; S.cur = id;
    if (opts.yaw !== undefined) S.yaw = opts.yaw;
    placeSpots(); updateLabel(); preloadNeighbours(); return;
  }
  const from = PANOS[S.cur], to = PANOS[id];
  sphereMat.uniforms.tB.value = tex;
  // face the destination while moving
  const dirYaw = Math.atan2(-(to.x - from.x), -(to.z - from.z));
  S.trans = { t: 0, dur: opts.dur || 0.9, id, startYaw: S.yaw, endYaw: opts.yaw ?? (opts.keepYaw ? S.yaw : nearestAngle(S.yaw, dirYaw)), fov0: S.fov,
    move: new THREE.Vector3(to.x - from.x, 0, to.z - from.z) };
  for (const g of Object.values(spots)) g.visible = false;
}
function nearestAngle(from, to) { let d = to - from; d = Math.atan2(Math.sin(d), Math.cos(d)); return from + d; }
function preloadNeighbours() {
  const c = PANOS[S.cur];
  Object.keys(PANOS).filter((id) => id !== S.cur && visible(c, PANOS[id])).forEach((id) => loadPano(id));
}

/* ---------------- input ---------------- */
let drag = null; const pts = new Map(); let pinch0 = 0, fov0 = 0;
canvas.addEventListener('pointerdown', (e) => {
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  S.autoRot = false; S.idle = 0;
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); fov0 = S.fov; drag = null; return; }
  drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); S.fov = THREE.MathUtils.clamp(fov0 * pinch0 / d, 35, 95); return; }
  if (!drag) { hoverAt(e.clientX, e.clientY); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  const k = (S.fov / 70) * (isTouch ? 0.0055 : 0.0042);
  S.yaw += dx * k; S.pitch = THREE.MathUtils.clamp(S.pitch + dy * k, -1.35, 1.35);
});
const up = (e) => {
  pts.delete(e.pointerId);
  if (!drag) return;
  const tap = drag.moved < 9 && performance.now() - drag.t < 450; drag = null;
  if (tap) tapAt(e.clientX, e.clientY);
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); drag = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); S.fov = THREE.MathUtils.clamp(S.fov + e.deltaY * 0.04, 35, 95); S.autoRot = false; }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('input,select,textarea')) return;
  const k = e.key; S.autoRot = false;
  if (k === 'ArrowLeft') S.yaw += 0.12; else if (k === 'ArrowRight') S.yaw -= 0.12;
  else if (k === 'ArrowUp' || k === 'w' || k === 'W') stepForward();
});

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), EYE);
function rayAt(x, y) { ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); return ray; }
function spotAt(x, y) {
  rayAt(x, y);
  const hits = ray.intersectObjects(Object.values(spots).filter((g) => g.visible).map((g) => g.userData.fill), false);
  return hits.length ? hits[0].object.userData.id : null;
}
function floorTarget(x, y) {
  rayAt(x, y); const p = new THREE.Vector3();
  if (!ray.ray.intersectPlane(floorPlane, p)) return null;
  const c = PANOS[S.cur], tapAng = Math.atan2(p.x, p.z), tapDist = Math.min(Math.hypot(p.x, p.z), 9);
  let best = null, bs = Infinity;
  for (const [id, q] of Object.entries(PANOS)) {
    if (id === S.cur || !visible(c, q)) continue;
    const dx = q.x - c.x, dz = q.z - c.z;
    let da = Math.atan2(dx, dz) - tapAng; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
    if (da > 0.55) continue;
    const score = da * 3 + Math.abs(Math.hypot(dx, dz) - tapDist) * 0.25;
    if (score < bs) { bs = score; best = id; }
  }
  return best;
}
let hovered = null;
function hoverAt(x, y) {
  if (isTouch || S.trans || S.mode !== 'pano') return;
  const id = spotAt(x, y) || floorTarget(x, y);
  if (hovered && hovered !== id) { spots[hovered].userData.fill.material.opacity = 0.22; spots[hovered].scale.setScalar(1); }
  hovered = id;
  if (id) { spots[id].userData.fill.material.opacity = 0.55; spots[id].scale.setScalar(1.15); }
  canvas.style.cursor = id ? 'pointer' : 'grab';
}
function tapAt(x, y) {
  if (S.mode !== 'pano') return;
  const id = spotAt(x, y) || floorTarget(x, y);
  if (id) goTo(id);
}
function stepForward() {
  const c = PANOS[S.cur]; let best = null, bs = -1;
  const fx = -Math.sin(S.yaw), fz = -Math.cos(S.yaw);
  for (const [id, q] of Object.entries(PANOS)) {
    if (id === S.cur || !visible(c, q)) continue;
    const dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz), dot = (dx * fx + dz * fz) / d;
    if (dot > 0.6 && dot / d > bs) { bs = dot / d; best = id; }
  }
  if (best) goTo(best);
}

/* ---------------- loop ---------------- */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (S.trans) {
    const T = S.trans; T.t += dt / T.dur; const k = ease(Math.min(1, T.t));
    sphereMat.uniforms.mixv.value = THREE.MathUtils.smoothstep(k, 0.15, 0.85);
    S.yaw = T.startYaw + (T.endYaw - T.startYaw) * k;
    // forward "push" feel: narrow FOV mid-way, camera slides toward destination
    camera.fov = T.fov0 * (1 - 0.22 * Math.sin(Math.PI * k));
    for (const g of Object.values(spots)) g.visible = false;
    if (T.t >= 1) {
      sphereMat.uniforms.tA.value = sphereMat.uniforms.tB.value; sphereMat.uniforms.mixv.value = 0;
      S.cur = T.id; S.trans = null; camera.fov = S.fov; placeSpots(); updateLabel(); preloadNeighbours();
    }
  } else {
    camera.fov += (S.fov - camera.fov) * Math.min(1, dt * 10);
    if (S.autoRot && S.mode === 'pano') S.yaw += dt * 0.06;
  }
  camera.updateProjectionMatrix();
  camera.rotation.set(S.pitch, S.yaw, 0);
  const pulse = 1 + Math.sin(now / 400) * 0.04;
  for (const g of Object.values(spots)) if (g.visible && g.userData.id !== hovered) g.userData.ring.scale.setScalar(pulse);
  drawMinimap();
  renderer.render(scene, camera);
}

/* ---------------- UI ---------------- */
let lastRoom = null;
function updateLabel() {
  const p = PANOS[S.cur], r = roomAt(p.x, p.z);
  $('#roomName').textContent = r ? r.name : '';
  $('#roomArea').textContent = r ? `${fmt(r.area)} م²` : '';
  lastRoom = r && r.id;
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.id === lastRoom));
  const on = document.querySelector('.chip.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
}
const chips = $('#rooms');
for (const r of ROOMS) {
  const b = document.createElement('button'); b.className = 'chip'; b.dataset.id = r.id;
  b.innerHTML = `<span>${r.short}</span><small>${fmt(r.area)} م²</small>`;
  b.addEventListener('click', () => { setMode('pano'); goTo(ROOM_PANO[r.id], { yaw: PANOS[ROOM_PANO[r.id]].yaw, dur: 1.1 }); });
  chips.appendChild(b);
}

/* dollhouse (rendered cutaway) */
const doll = $('#doll'), dollImg = $('#dollImg'), dollPts = $('#dollPts');
let dollData = null;
fetch('panos/dollhouse.json').then((r) => r.json()).then((d) => { dollData = d; buildDollPoints(); }).catch(() => {});
function buildDollPoints() {
  dollPts.innerHTML = '';
  for (const r of ROOMS) {
    const p = dollData['room_' + r.id]; if (!p) continue;
    const b = document.createElement('button'); b.className = 'rlabel'; b.style.left = p[0] * 100 + '%'; b.style.top = p[1] * 100 + '%';
    b.innerHTML = `${r.short}<small>${fmt(r.area)} م²</small>`;
    b.addEventListener('click', () => { setMode('pano'); goTo(ROOM_PANO[r.id], { yaw: PANOS[ROOM_PANO[r.id]].yaw, dur: 0.6 }); });
    dollPts.appendChild(b);
  }
}
function setMode(m) {
  S.mode = m; document.body.dataset.mode = m === 'pano' ? 'walk' : 'doll';
  $('#modeWalk').classList.toggle('on', m === 'pano'); $('#modeDoll').classList.toggle('on', m === 'doll');
  doll.hidden = m !== 'doll';
  if (m === 'doll') {
    $('#roomName').textContent = 'الشقة كاملة'; $('#roomArea').textContent = `${CFG.unit?.area ?? 120} م²`;
    document.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
    requestAnimationFrame(() => { doll.scrollLeft = (doll.scrollWidth - doll.clientWidth) / -2; });
  } else if (S.cur) updateLabel();
  const hn = $('#hint'); hn.classList.remove('fade');
  hn.textContent = m === 'pano'
    ? (isTouch ? 'اسحب للنظر حولك • المس الدوائر للانتقال • إصبعان للتقريب' : 'اسحب للنظر حولك • انقر على الدوائر للانتقال • العجلة للتقريب')
    : 'اختر غرفة للدخول إليها';
  clearTimeout(hintT); hintT = setTimeout(() => hn.classList.add('fade'), 7000);
}
let hintT;
$('#modeWalk').addEventListener('click', () => setMode('pano'));
$('#modeDoll').addEventListener('click', () => setMode('doll'));

/* minimap (rendered top-down plan) */
const mm = $('#minimap'), mctx = mm.getContext('2d');
const planImg = new Image(); planImg.src = 'panos/plan.jpg';
// plan.jpg: orthographic, 12.4 m across 1200 px, centred on (6, 5)
const PLAN = { w: 1200, h: 1000, mpp: 12.4 / 1200, cx: 6, cz: 5 };
let mmScale = 1, mmOx = 0, mmOy = 0;
function sizeMinimap() {
  const w = mm.clientWidth, h = mm.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
  mm.width = w * pr; mm.height = h * pr; mctx.setTransform(pr, 0, 0, pr, 0, 0);
  const viewW = PLAN.w * PLAN.mpp, viewH = PLAN.h * PLAN.mpp;
  mmScale = Math.min((w - 8) / viewW, (h - 8) / viewH);
  mmOx = w / 2 - PLAN.cx * mmScale; mmOy = h / 2 - PLAN.cz * mmScale;
}
function drawMinimap() {
  const w = mm.clientWidth, h = mm.clientHeight; mctx.clearRect(0, 0, w, h);
  if (planImg.complete && planImg.naturalWidth) {
    const vw = PLAN.w * PLAN.mpp * mmScale, vh = PLAN.h * PLAN.mpp * mmScale;
    mctx.drawImage(planImg, w / 2 - vw / 2, h / 2 - vh / 2, vw, vh);
  }
  if (!S.cur) return;
  for (const [id, p] of Object.entries(PANOS)) {
    mctx.beginPath(); mctx.arc(mmOx + p.x * mmScale, mmOy + p.z * mmScale, id === S.cur ? 0 : 3, 0, Math.PI * 2);
    mctx.fillStyle = 'rgba(255,255,255,.95)'; mctx.strokeStyle = 'rgba(0,0,0,.35)'; mctx.lineWidth = 1; mctx.fill(); mctx.stroke();
  }
  const c = PANOS[S.cur], cx = mmOx + c.x * mmScale, cy = mmOy + c.z * mmScale;
  const yaw = S.yaw, half = THREE.MathUtils.degToRad(camera.fov * camera.aspect / 2);
  const g = mctx.createRadialGradient(cx, cy, 0, cx, cy, 30); g.addColorStop(0, 'rgba(184,134,74,.7)'); g.addColorStop(1, 'rgba(184,134,74,0)');
  mctx.fillStyle = g; mctx.beginPath(); mctx.moveTo(cx, cy);
  const base = -Math.PI / 2 - yaw; mctx.arc(cx, cy, 30, base - Math.min(half, 1.2), base + Math.min(half, 1.2)); mctx.closePath(); mctx.fill();
  mctx.fillStyle = '#b8864a'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(cx, cy, 5, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
}
mm.addEventListener('click', (e) => {
  const r = mm.getBoundingClientRect(); const x = (e.clientX - r.left - mmOx) / mmScale, z = (e.clientY - r.top - mmOy) / mmScale;
  let best = null, bd = 3;
  for (const [id, p] of Object.entries(PANOS)) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = id; } }
  if (best) { setMode('pano'); goTo(best, { keepYaw: true, dur: 0.7 }); }
});

/* unit panel + WhatsApp */
const U = CFG.unit || {};
$('#brand').textContent = CFG.companyName || '';
$('#uArea').textContent = `${U.area ?? 120} م²`; $('#uBeds').textContent = U.bedrooms ?? 2; $('#uBaths').textContent = U.bathrooms ?? 2;
$('#uStatus').textContent = U.status || 'متاح'; $('#uPrice').textContent = U.price || 'عند الطلب';
$('#uTitle').textContent = `${CFG.projectName || 'شقة نموذجية'} – ${U.area ?? 120} م²`;
function waLink(text) {
  const raw = String(CFG.whatsappNumber || ''), num = raw.replace(/\D/g, ''), ok = /^\d{8,15}$/.test(num) && !/x/i.test(raw);
  if (!ok) console.warn('config.js: whatsappNumber is a placeholder – opening WhatsApp contact picker.');
  return `https://wa.me/${ok ? num : ''}?text=${encodeURIComponent(text)}`;
}
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
const openWA = (t) => window.open(waLink(t), '_blank', 'noopener');
document.querySelectorAll('[data-wa]').forEach((b) => b.addEventListener('click', () => openWA(fill(CFG.messages?.inquiry || 'مرحباً {company}', { company: CFG.companyName || '' }))));
const modal = $('#bookModal');
document.querySelectorAll('[data-book]').forEach((b) => b.addEventListener('click', () => { modal.hidden = false; $('#bName').focus(); }));
modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-close]')) modal.hidden = true; });
const dIn = $('#bDate'); dIn.min = new Date().toISOString().slice(0, 10); dIn.value = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
$('#bookForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#bName').value.trim() || '—';
  const date = dIn.value ? new Date(dIn.value + 'T12:00').toLocaleDateString('ar-SA-u-ca-gregory', { weekday: 'long', day: 'numeric', month: 'long' }) : '—';
  openWA(fill(CFG.messages?.booking || '', { company: CFG.companyName || '', name, date, time: $('#bTime').value })); modal.hidden = true;
});
$('#infoToggle').addEventListener('click', () => document.body.classList.toggle('info-open'));
$('#infoClose').addEventListener('click', () => document.body.classList.remove('info-open'));

function onResize() {
  camera.aspect = innerWidth / innerHeight; S.fov = innerWidth < 760 ? 80 : 72; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); sizeMinimap();
}
addEventListener('resize', onResize);

/* ---------------- start ---------------- */
progress(15, 'تحميل الصورة البانورامية…');
await loadPano('entry', (f) => progress(15 + f * 80));
await goTo('entry', { yaw: PANOS.entry.yaw });
progress(100, 'جاهز');
sizeMinimap(); setMode('pano');
document.body.classList.add('ready');
requestAnimationFrame((t) => { last = t; loop(t); });
window.__tour = { S, goTo, setMode, PANOS, visible, spots };
