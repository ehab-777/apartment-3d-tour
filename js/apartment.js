import * as THREE from 'three';
import { Builder } from './builder.js';
import { ROOMS, WALLS, H } from './rooms.js';

/* ---------- procedural CC0 textures (drawn on canvas) ---------- */
function canvasTex(size, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noise(ctx, s, amt, alpha = 0.06) {
  const img = ctx.getImageData(0, 0, s, s), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
}
const bathTileTex = () => canvasTex(512, (g, s) => {
  // 4 cols x 2 rows over 1.2 m -> 30 x 60 cm porcelain tiles
  g.fillStyle = '#d8d2c8'; g.fillRect(0, 0, s, s);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
    const x = c * s / 4, y = r * s / 2, gr = 3;
    const grd = g.createLinearGradient(x, y, x + s / 4, y + s / 2);
    grd.addColorStop(0, '#efe8de'); grd.addColorStop(1, '#e4dbcf');
    g.fillStyle = grd; g.fillRect(x + gr, y + gr, s / 4 - gr * 2, s / 2 - gr * 2);
  }
  noise(g, s, 6);
});
const fabricTex = () => canvasTex(256, (g, s) => {
  g.fillStyle = '#bdbdbd'; g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 2) { g.fillStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.05})`; g.fillRect(0, y, s, 1); }
  for (let x = 0; x < s; x += 2) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.04})`; g.fillRect(x, 0, 1, s); }
  noise(g, s, 22);
});
const facadeTex = () => canvasTex(512, (g, s) => {
  g.fillStyle = '#d9cbb6'; g.fillRect(0, 0, s, s);
  const fl = s / 4;            // 4 floors per tile
  for (let f = 0; f < 4; f++) {
    g.fillStyle = '#c9b89f'; g.fillRect(0, f * fl + fl * 0.86, s, fl * 0.14);
    for (let w = 0; w < 4; w++) {
      g.fillStyle = '#4c5a66'; g.fillRect(w * s / 4 + 14, f * fl + 16, s / 4 - 28, fl * 0.6);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(w * s / 4 + 14, f * fl + 16, (s / 4 - 28) / 2, fl * 0.6);
    }
  }
  noise(g, s, 10);
});
const artTex = (colors) => canvasTex(256, (g, s) => {
  g.fillStyle = colors[0]; g.fillRect(0, 0, s, s);
  g.fillStyle = colors[1]; g.beginPath(); g.arc(s * 0.38, s * 0.55, s * 0.28, 0, Math.PI * 2); g.fill();
  g.fillStyle = colors[2]; g.fillRect(s * 0.52, s * 0.18, s * 0.3, s * 0.64);
  g.strokeStyle = colors[3]; g.lineWidth = 6; g.beginPath(); g.moveTo(s * 0.1, s * 0.85); g.bezierCurveTo(s * 0.4, s * 0.6, s * 0.6, s * 0.95, s * 0.9, s * 0.7); g.stroke();
  noise(g, s, 14);
});

/* ---------- materials ---------- */
function makeMaterials(T) {
  const M = (o, uv = 1, extra = {}) => { const m = new THREE.MeshStandardMaterial(o); m.userData.uv = uv; Object.assign(m.userData, extra); return m; };
  const fab = fabricTex();
  return {
    paint:    M({ color: 0xf2ede6, roughness: 0.95 }),
    paintWarm:M({ color: 0xe3d6c4, roughness: 0.95 }),
    trim:     M({ color: 0xf7f4ef, roughness: 0.55 }),
    woodFloor:M({ map: T.floor, normalMap: T.floorN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.55 }, 1.7),
    stoneFloor:M({ map: T.stone, normalMap: T.stoneN, roughness: 0.42, color: 0xfbf6ee }, 1.5),
    bathFloor:M({ map: T.stone, normalMap: T.stoneN, roughness: 0.35, color: 0xe9e2d8 }, 1.1),
    bathTile: M({ map: bathTileTex(), roughness: 0.16 }, 1.2),
    stoneWall: M({ map: T.stone, normalMap: T.stoneN, roughness: 0.3, color: 0xb9a389 }, 1.3),
    quartz:   M({ color: 0xf1eee8, roughness: 0.18 }),
    stoneTop: M({ map: T.stone, color: 0xfffaf2, roughness: 0.2 }, 0.9),
    oak:      M({ map: T.wood, normalMap: T.woodN, roughness: 0.55, color: 0xe6d2bc }, 1.0),
    walnut:   M({ map: T.wood, normalMap: T.woodN, roughness: 0.5, color: 0x9b7658 }, 0.8),
    lacquer:  M({ color: 0xf3efe8, roughness: 0.35 }),
    greige:   M({ color: 0xbfb2a0, roughness: 0.45 }),
    sofa:     M({ map: fab, color: 0xd6cab8, roughness: 1 }, 0.35),
    fabricDark:M({ map: fab, color: 0x8c7660, roughness: 1 }, 0.35),
    fabricSage:M({ map: fab, color: 0x9aa58c, roughness: 1 }, 0.35),
    headboard:M({ map: fab, color: 0xc2ae95, roughness: 1 }, 0.35),
    linen:    M({ map: fab, color: 0xf6f3ee, roughness: 1 }, 0.5),
    duvet:    M({ map: fab, color: 0xeee7dc, roughness: 1 }, 0.5),
    rug:      M({ map: fab, color: 0xe2d8c9, roughness: 1 }, 0.6),
    rugDark:  M({ map: fab, color: 0xa99580, roughness: 1 }, 0.6),
    curtain:  M({ map: fab, color: 0xefe9de, roughness: 1, side: THREE.DoubleSide }, 0.6),
    metalDark:M({ color: 0x2b2b2b, metalness: 0.6, roughness: 0.4 }),
    brass:    M({ color: 0xc9a46a, metalness: 1, roughness: 0.3 }),
    steel:    M({ color: 0xcfd0d0, metalness: 1, roughness: 0.3 }),
    chrome:   M({ color: 0xffffff, metalness: 1, roughness: 0.1 }),
    ceramic:  M({ color: 0xfbfbfa, roughness: 0.12 }),
    blackGlass:M({ color: 0x0b0b0b, roughness: 0.12, metalness: 0.3 }),
    screen:   M({ color: 0x0c0f14, roughness: 0.06, metalness: 0.4, emissive: 0x0a1018 }),
    mirror:   M({ color: 0xe6ecef, metalness: 1, roughness: 0.03 }),
    glass:    M({ color: 0xcfe3ee, transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false }),
    showerGlass: M({ color: 0xe6f0f2, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }),
    frame:    M({ color: 0x3b3835, metalness: 0.5, roughness: 0.45 }),
    leaf:     M({ color: 0x5d7a43, roughness: 0.85, flatShading: true }),
    leafDark: M({ color: 0x46613a, roughness: 0.85, flatShading: true }),
    pot:      M({ color: 0xd9ccba, roughness: 0.85 }),
    potDark:  M({ color: 0x4a4440, roughness: 0.7 }),
    door:     M({ map: T.wood, normalMap: T.woodN, roughness: 0.5, color: 0xeadbc8 }, 1.2),
    doorEntry:M({ map: T.wood, normalMap: T.woodN, roughness: 0.45, color: 0x7a5a42 }, 1.2),
    emit:     M({ color: 0xffffff, emissive: 0xffe2b8, emissiveIntensity: 2.2 }, 1, { noShadow: true }),
    shade:    M({ color: 0xf3e7d3, emissive: 0xffd49a, emissiveIntensity: 0.55, roughness: 1 }, 1, { noShadow: true }),
    art1:     M({ map: artTex(['#e9dfd0', '#c58b62', '#7d8b74', '#3e3a36']), roughness: 0.9 }, 1, {}),
    art2:     M({ map: artTex(['#d9d4cb', '#3f5a6b', '#c9a46a', '#efe8dc']), roughness: 0.9 }, 1, {}),
    facade:   M({ map: facadeTex(), roughness: 0.9 }, 12),
    book1:    M({ color: 0x8a5a44, roughness: 0.8 }), book2: M({ color: 0x3f5560, roughness: 0.8 }), book3: M({ color: 0xd9c9a8, roughness: 0.8 }),
  };
}

/* ---------- helpers ---------- */
// box spanning run-coordinates a..b along wall axis, centered at `at` with thickness t
function along(B, mat, axis, at, t, a, b, y0, y1) {
  if (axis === 'x') return B.box(mat, a, b, y0, y1, at - t / 2, at + t / 2);
  return B.box(mat, at - t / 2, at + t / 2, y0, y1, a, b);
}
function run(B, mat, axis, at, from, to, thick, openings = [], h = H, y0 = 0) {
  const ops = openings.filter(o => o.b > from && o.a < to).sort((p, q) => p.a - q.a);
  const piece = (a, b, ya, yb) => { if (b - a > 1e-3 && yb - ya > 1e-3) along(B, mat, axis, at, thick, a, b, ya, yb); };
  let cur = from;
  for (const o of ops) {
    const a = Math.max(o.a, from), b = Math.min(o.b, to);
    piece(cur, a, y0, h);
    piece(a, b, y0, Math.min(h, o.bottom));
    piece(a, b, Math.max(y0, o.top), h);
    cur = b;
  }
  piece(cur, to, y0, h);
}
const grow = (ops, g, kind = 'door') => ops.filter(o => o.kind === kind).map(o => ({ ...o, a: o.a - g, b: o.b + g, top: o.top + g }));

function diningChair(B, m, x, z, rot, seatMat) {
  B.push(x, z, rot);
  for (const sx of [-0.19, 0.19]) for (const sz of [-0.19, 0.19]) B.box(m.metalDark, sx - 0.013, sx + 0.013, 0, 0.45, sz - 0.013, sz + 0.013);
  B.rbox(seatMat || m.fabricDark, -0.22, 0.22, 0.43, 0.5, -0.22, 0.22, 0.03);
  B.rbox(m.oak, -0.21, 0.21, 0.56, 0.86, 0.19, 0.23, 0.015);
  for (const sx of [-0.19, 0.19]) B.box(m.metalDark, sx - 0.012, sx + 0.012, 0.45, 0.6, 0.2, 0.225);
  B.pop();
}
function stool(B, m, x, z) {
  B.cyl(m.oak, x, z, 0.64, 0.69, 0.19, 0.19, 24);
  B.cyl(m.metalDark, x, z, 0.0, 0.64, 0.025);
  B.cyl(m.metalDark, x, z, 0.0, 0.02, 0.2, 0.2, 24);
  B.add(m.metalDark, new THREE.TorusGeometry(0.15, 0.01, 6, 24).rotateX(Math.PI / 2).translate(x, 0.28, z));
  B.collider(x - 0.2, x + 0.2, z - 0.2, z + 0.2);
}
function plant(B, m, x, z, s = 1, dark = false) {
  B.cyl(dark ? m.potDark : m.pot, x, z, 0, 0.42 * s, 0.17 * s, 0.13 * s, 20);
  B.cyl(m.potDark, x, z, 0.4 * s, 0.42 * s, 0.155 * s, 0.155 * s, 20);
  B.cyl(m.walnut, x, z, 0.4 * s, 0.9 * s, 0.015, 0.02, 6);
  const L = [[0, 1.15, 0, 0.32], [0.16, 0.95, 0.08, 0.24], [-0.14, 1.0, -0.06, 0.25], [0.05, 1.38, -0.08, 0.22], [-0.08, 0.8, 0.14, 0.2]];
  L.forEach(([dx, y, dz, r], i) => B.sphere(i % 2 ? m.leafDark : m.leaf, x + dx * s, y * s, z + dz * s, r * s, 1, 0.85, 1, 0));
  B.collider(x - 0.2 * s, x + 0.2 * s, z - 0.2 * s, z + 0.2 * s);
}
function bed(B, m, W, L, withPanel = false) {
  if (withPanel) B.rbox(m.headboard, 0, 0.04, 0, 1.35, -W / 2 - 0.75, W / 2 + 0.75, 0.01);
  B.rbox(m.headboard, 0.03, 0.12, 0, 1.15, -W / 2 - 0.05, W / 2 + 0.05, 0.035);
  B.box(m.metalDark, 0.25, L - 0.15, 0, 0.1, -W / 2 + 0.15, W / 2 - 0.15);
  B.rbox(m.walnut, 0.12, L, 0.1, 0.32, -W / 2, W / 2, 0.02);
  B.rbox(m.linen, 0.14, L - 0.02, 0.32, 0.55, -W / 2 + 0.03, W / 2 - 0.03, 0.06);
  B.rbox(m.duvet, 0.7, L + 0.02, 0.5, 0.6, -W / 2 - 0.01, W / 2 + 0.01, 0.05);
  B.rbox(m.fabricDark, L - 0.55, L + 0.03, 0.56, 0.625, -W / 2 - 0.02, W / 2 + 0.02, 0.03);
  const pw = (W - 0.16) / 2;
  for (const s of [-1, 1]) {
    const z0 = s < 0 ? -W / 2 + 0.06 : 0.02, z1 = z0 + pw;
    B.rbox(m.linen, 0.15, 0.48, 0.55, 0.76, z0, z1, 0.08);
    B.rbox(m.fabricSage, 0.42, 0.6, 0.55, 0.72, z0 + 0.08, z1 - 0.08, 0.06);
  }
  for (const s of [-1, 1]) {
    const z0 = s * (W / 2 + 0.09), z1 = s * (W / 2 + 0.53);
    B.rbox(m.walnut, 0.02, 0.45, 0.12, 0.52, Math.min(z0, z1), Math.max(z0, z1), 0.015);
    B.box(m.metalDark, 0.06, 0.41, 0, 0.12, Math.min(z0, z1) + 0.04, Math.max(z0, z1) - 0.04);
    const zc = (z0 + z1) / 2;
    B.cyl(m.ceramic, 0.22, zc, 0.52, 0.72, 0.05, 0.08, 16);
    B.cyl(m.shade, 0.22, zc, 0.72, 0.9, 0.11, 0.14, 20);
    B.collider(0, 0.46, Math.min(z0, z1), Math.max(z0, z1));
  }
  B.collider(0, L + 0.03, -W / 2 - 0.05, W / 2 + 0.05);
}
// local: front at z=0 facing -z, back against wall at z=+depth
function wardrobe(B, m, x, z, rot, width, depth = 0.6, height = 2.4) {
  B.push(x, z, rot);
  B.box(m.lacquer, -width / 2, width / 2, 0, height, 0, depth);
  const n = Math.max(2, Math.round(width / 0.55));
  for (let i = 0; i < n; i++) {
    const a = -width / 2 + i * width / n, b = a + width / n;
    B.box(m.lacquer, a + 0.003, b - 0.003, 0.06, height - 0.01, -0.02, 0);
    const hx = i % 2 ? a + 0.05 : b - 0.05;
    B.box(m.brass, hx - 0.008, hx + 0.008, 0.85, 1.45, -0.045, -0.02);
  }
  B.box(m.metalDark, -width / 2 + 0.02, width / 2 - 0.02, 0, 0.06, -0.005, 0.02);
  B.collider(-width / 2, width / 2, -0.05, depth);
  B.pop();
}
// local: wall at z=0, fixture protrudes toward -z
function toilet(B, m, x, z, rot) {
  B.push(x, z, rot);
  B.box(m.bathTile, -0.3, 0.3, 0, 1.1, -0.16, 0);
  B.box(m.chrome, -0.09, 0.09, 0.95, 1.05, -0.165, -0.155);
  B.rbox(m.ceramic, -0.18, 0.18, 0.3, 0.42, -0.6, -0.16, 0.07, 3);
  B.rbox(m.ceramic, -0.19, 0.19, 0.42, 0.45, -0.61, -0.17, 0.05, 2);
  B.collider(-0.3, 0.3, -0.62, 0);
  B.pop();
}
function vanity(B, m, x, z, rot, w = 1.2) {
  B.push(x, z, rot);
  B.box(m.walnut, -w / 2, w / 2, 0.45, 0.8, -0.48, 0);
  B.box(m.metalDark, -w / 2 + 0.03, w / 2 - 0.03, 0.62, 0.625, -0.485, -0.47);
  B.box(m.quartz, -w / 2 - 0.02, w / 2 + 0.02, 0.8, 0.84, -0.5, 0);
  B.add(m.ceramic, new THREE.CylinderGeometry(0.22, 0.16, 0.13, 32).scale(1, 1, 0.72).translate(0, 0.905, -0.27));
  B.add(m.metalDark, new THREE.CylinderGeometry(0.19, 0.19, 0.005, 32).scale(1, 1, 0.72).translate(0, 0.972, -0.27));
  B.cyl(m.chrome, 0, -0.05, 0.84, 1.12, 0.014);
  B.rod(m.chrome, 'z', -0.2, -0.05, 1.11, 0, 0.012);
  B.box(m.mirror, -w / 2 + 0.06, w / 2 - 0.06, 1.0, 1.9, -0.012, -0.002);
  B.box(m.emit, -w / 2 + 0.06, w / 2 - 0.06, 1.9, 1.915, -0.014, -0.002);
  B.collider(-w / 2 - 0.02, w / 2 + 0.02, -0.5, 0);
  B.pop();
}
function curtains(B, m, axis, at, a, b, h = 2.88) {
  const n = Math.max(3, Math.round((b - a) / 0.055));
  for (let i = 0; i < n; i++) {
    const c = a + (i + 0.5) * (b - a) / n, off = (i % 2 ? 0.02 : -0.02);
    if (axis === 'x') B.cyl(m.curtain, c, at + off, 0.02, h, 0.032, 0.032, 6);
    else B.cyl(m.curtain, at + off, c, 0.02, h, 0.032, 0.032, 6);
  }
}

/* ---------- main build ---------- */
export function buildApartment(T, { mobile = false } = {}) {
  const m = makeMaterials(T);
  const root = new THREE.Group(), ceilingGroup = new THREE.Group(), exterior = new THREE.Group();
  root.add(ceilingGroup); root.add(exterior);
  const A = new Builder();  // architecture
  const F = new Builder();  // furniture
  const C = new Builder();  // ceiling + fixtures (hidden in dollhouse)
  const colliders = [];

  /* floors */
  const floorMats = { living: m.woodFloor, master: m.woodFloor, bed2: m.woodFloor, corridor: m.woodFloor, kitchen: m.stoneFloor, ensuite: m.bathFloor, guest: m.bathFloor };
  const floorMeshes = [];
  const FB = new Builder();
  for (const r of ROOMS) FB.box(floorMats[r.id], r.x0, r.x1, -0.05, 0, r.z0, r.z1);
  // thresholds under bathroom doors
  FB.box(m.quartz, 6.45, 7.25, -0.05, 0.004, 3.74, 3.86);
  FB.box(m.quartz, 7.44, 7.56, -0.05, 0.004, 0.6, 1.4);

  /* walls */
  for (const w of WALLS) {
    run(A, m.paint, w.axis, w.at, w.from, w.to, w.t, w.open);
    // colliders: wall minus open doorways (keeping 5 cm jamb)
    let segs = [[w.from, w.to]];
    for (const o of w.open.filter(o => o.kind === 'door' && !o.closed)) {
      segs = segs.flatMap(([a, b]) => (o.b - 0.05 <= a || o.a + 0.05 >= b) ? [[a, b]] : [[a, o.a + 0.05], [o.b - 0.05, b]].filter(([p, q]) => q - p > 1e-3));
    }
    for (const [a, b] of segs) colliders.push(w.axis === 'x'
      ? { x0: a, x1: b, z0: w.at - w.t / 2, z1: w.at + w.t / 2 }
      : { x0: w.at - w.t / 2, x1: w.at + w.t / 2, z0: a, z1: b });
    // skirting
    const sides = w.side ? [w.side] : [1, -1];
    for (const s of sides) run(A, m.trim, w.axis, w.at + s * (w.t / 2 + 0.008), w.from, w.to, 0.016, grow(w.open, 0.05), 0.09);

    for (const o of w.open) {
      if (o.kind === 'door') {
        const t = w.t + 0.024;
        along(A, m.trim, w.axis, w.at, t, o.a - 0.05, o.a + 0.04, 0, o.top + 0.06);
        along(A, m.trim, w.axis, w.at, t, o.b - 0.04, o.b + 0.05, 0, o.top + 0.06);
        along(A, m.trim, w.axis, w.at, t, o.a - 0.05, o.b + 0.05, o.top - 0.04, o.top + 0.06);
        if (o.closed) {
          along(A, m.doorEntry, w.axis, w.at, 0.055, o.a + 0.04, o.b - 0.04, 0.005, o.top - 0.04);
          const hx = o.b - 0.12, hy = 1.05, face = w.at + w.side * 0.05;
          if (w.axis === 'z') { A.box(m.brass, face - 0.01, face + 0.01, hy - 0.2, hy + 0.2, hx - 0.012, hx + 0.012); }
          else { A.box(m.brass, hx - 0.012, hx + 0.012, hy - 0.2, hy + 0.2, face - 0.01, face + 0.01); }
        } else {
          const Lw = (o.b - o.a) - 0.09, face = w.at + o.swing * (w.t / 2 + 0.014), far = face + o.swing * Lw;
          let ra, rb; if (o.hinge === 'a') { ra = o.a + 0.045; rb = ra + 0.04; } else { rb = o.b - 0.045; ra = rb - 0.04; }
          const p0 = Math.min(face, far), p1 = Math.max(face, far);
          const hp = far - o.swing * 0.07;
          if (w.axis === 'x') {
            A.box(m.door, ra, rb, 0.01, o.top - 0.045, p0, p1);
            A.rod(m.brass, 'x', ra - 0.06, rb + 0.06, 1.02, hp, 0.01);
            colliders.push({ x0: ra, x1: rb, z0: p0, z1: p1 });
          } else {
            A.box(m.door, p0, p1, 0.01, o.top - 0.045, ra, rb);
            A.rod(m.brass, 'z', ra - 0.06, rb + 0.06, 1.02, hp, 0.01);
            colliders.push({ x0: p0, x1: p1, z0: ra, z1: rb });
          }
        }
      } else {
        // window: frame, mullions, glass, interior sill
        const fd = 0.07, fw = 0.05, a = o.a, b = o.b;
        along(A, m.frame, w.axis, w.at, fd, a, b, o.bottom, o.bottom + fw);
        along(A, m.frame, w.axis, w.at, fd, a, b, o.top - fw, o.top);
        along(A, m.frame, w.axis, w.at, fd, a, a + fw, o.bottom, o.top);
        along(A, m.frame, w.axis, w.at, fd, b - fw, b, o.bottom, o.top);
        const n = Math.ceil((b - a) / 1.6);
        for (let k = 1; k < n; k++) { const c = a + k * (b - a) / n; along(A, m.frame, w.axis, w.at, fd, c - 0.025, c + 0.025, o.bottom, o.top); }
        if (o.top - o.bottom > 1.6) along(A, m.frame, w.axis, w.at, fd * 0.8, a, b, o.top - 0.45, o.top - 0.42);
        along(A, m.glass, w.axis, w.at, 0.012, a + fw, b - fw, o.bottom + fw, o.top - fw);
        const inner = w.at + w.side * (w.t / 2);
        along(A, m.quartz, w.axis, (w.at + inner + w.side * 0.04) / 2 + w.side * 0.0, Math.abs(inner + w.side * 0.04 - w.at), a - 0.03, b + 0.03, o.bottom - 0.03, o.bottom);
      }
    }
  }
  // structural column between living & kitchen
  A.box(m.paint, 7.35, 7.65, 0, H, 4.85, 5.15);
  colliders.push({ x0: 7.35, x1: 7.65, z0: 4.85, z1: 5.15 });
  A.box(m.trim, 7.34, 7.66, 0, 0.09, 4.84, 5.16);
  // stub end cap trim
  A.box(m.trim, 0, 0.92, 0, 0.09, 4.93, 5.07);

  /* bathroom tile linings (2.4 m) */
  const tileRun = (axis, at, from, to, ops = []) => run(A, m.bathTile, axis, at, from, to, 0.02, ops, 2.4);
  const dEns = [{ a: 0.6 - 0.06, b: 1.4 + 0.06, bottom: 0, top: 2.26, kind: 'door' }];
  tileRun('x', 0.01, 4.06, 7.44, [{ a: 6.0, b: 7.0, bottom: 1.67, top: 2.3, kind: 'window' }]);
  tileRun('x', 1.83, 4.06, 7.44); run(A, m.stoneWall, 'z', 4.075, 0, 1.84, 0.025, [], 2.4); tileRun('z', 7.43, 0, 1.84, dEns);
  const dGst = [{ a: 6.45 - 0.06, b: 7.25 + 0.06, bottom: 0, top: 2.26, kind: 'door' }];
  run(A, m.stoneWall, 'x', 1.975, 4.06, 7.44, 0.025, [], 2.4); tileRun('x', 3.73, 4.06, 7.44, dGst); tileRun('z', 4.07, 1.96, 3.74); tileRun('z', 7.43, 1.96, 3.74);
  // painted accent walls
  A.box(m.paintWarm, 0.0, 0.012, 0.09, H, 0.0, 3.74);     // bedroom 2 headboard wall
  A.box(m.paintWarm, 7.56, 7.572, 0.09, H, 1.45, 3.74);   // master side wall

  /* ===== furniture ===== */
  // ---- living ----
  // TV feature wall with walnut slats
  for (let zz = 5.6; zz < 9.6; zz += 0.08) F.box(m.walnut, 0.0, 0.03, 0.0, H, zz, zz + 0.045);
  F.box(m.metalDark, 0.0, 0.012, 0.0, H, 5.6, 9.6);
  F.rbox(m.walnut, 0.03, 0.48, 0.18, 0.56, 6.4, 8.8, 0.01);
  for (const zz of [7.0, 7.6, 8.2]) F.box(m.metalDark, 0.48, 0.483, 0.2, 0.54, zz - 0.002, zz + 0.002);
  F.box(m.screen, 0.045, 0.085, 1.02, 1.86, 6.86, 8.34);
  F.box(m.metalDark, 0.03, 0.05, 1.04, 1.84, 6.9, 8.3);
  F.box(m.book1, 0.1, 0.32, 0.56, 0.6, 6.6, 6.9); F.box(m.book3, 0.12, 0.3, 0.6, 0.63, 6.62, 6.86);
  F.add(m.ceramic, new THREE.CylinderGeometry(0.06, 0.08, 0.3, 16).translate(0.25, 0.71, 8.5));
  F.collider(0, 0.5, 6.4, 8.8);
  // rug
  F.box(m.rug, 0.85, 3.65, 0.0, 0.008, 6.15, 9.05);
  F.box(m.rugDark, 0.85, 3.65, 0.0, 0.009, 6.15, 6.25); F.box(m.rugDark, 0.85, 3.65, 0.0, 0.009, 8.95, 9.05);
  // sofa (faces west)
  F.push(3.0, 7.6, Math.PI / 2);
  F.rbox(m.sofa, -1.12, 1.12, 0.1, 0.42, 0, 0.95, 0.04);
  for (const sx of [-1.0, 1.0]) for (const sz of [0.08, 0.85]) F.box(m.metalDark, sx - 0.02, sx + 0.02, 0, 0.1, sz - 0.02, sz + 0.02);
  for (const [a, b] of [[-0.94, -0.32], [-0.31, 0.31], [0.32, 0.94]]) {
    F.rbox(m.sofa, a + 0.005, b - 0.005, 0.42, 0.56, 0.02, 0.72, 0.06, 3);
    F.rbox(m.sofa, a + 0.005, b - 0.005, 0.45, 0.88, 0.68, 0.92, 0.07, 3);
  }
  for (const s of [-1, 1]) F.rbox(m.sofa, s > 0 ? 0.94 : -1.12, s > 0 ? 1.12 : -0.94, 0.1, 0.66, 0.0, 0.95, 0.05, 3);
  F.push(-0.7, 0.6, 0.25); F.rbox(m.fabricSage, -0.2, 0.2, 0.54, 0.9, -0.07, 0.07, 0.06, 3); F.pop();
  F.push(0.72, 0.6, -0.2); F.rbox(m.fabricDark, -0.2, 0.2, 0.54, 0.9, -0.07, 0.07, 0.06, 3); F.pop();
  F.collider(-1.12, 1.12, 0, 0.95);
  F.pop();
  // coffee table
  F.cyl(m.walnut, 1.85, 7.6, 0.36, 0.4, 0.48, 0.48, 40);
  F.cyl(m.metalDark, 1.85, 7.6, 0.0, 0.36, 0.22, 0.26, 24);
  F.box(m.book2, 1.7, 1.95, 0.4, 0.43, 7.35, 7.55); F.box(m.book3, 1.72, 1.92, 0.43, 0.45, 7.38, 7.52);
  F.cyl(m.ceramic, 2.05, 7.85, 0.4, 0.5, 0.09, 0.06, 20);
  F.collider(1.37, 2.33, 7.12, 8.08);
  // armchair (faces south)
  F.push(1.85, 6.15, Math.PI);
  F.rbox(m.fabricSage, -0.42, 0.42, 0.12, 0.42, 0, 0.8, 0.05, 3);
  F.rbox(m.fabricSage, -0.36, 0.36, 0.42, 0.52, 0.02, 0.62, 0.05, 3);
  F.rbox(m.fabricSage, -0.42, 0.42, 0.42, 0.85, 0.6, 0.8, 0.05, 3);
  for (const s of [-1, 1]) F.rbox(m.fabricSage, s < 0 ? -0.46 : 0.34, s < 0 ? -0.34 : 0.46, 0.12, 0.64, 0, 0.8, 0.04, 2);
  for (const sx of [-0.35, 0.35]) for (const sz of [0.06, 0.74]) F.cyl(m.walnut, sx, sz, 0, 0.12, 0.02, 0.015, 8);
  F.collider(-0.46, 0.46, 0, 0.8);
  F.pop();
  // floor lamp
  F.cyl(m.metalDark, 3.78, 9.35, 0, 0.02, 0.16, 0.16, 20); F.cyl(m.metalDark, 3.78, 9.35, 0, 1.45, 0.012);
  F.cyl(m.shade, 3.78, 9.35, 1.4, 1.72, 0.17, 0.22, 24);
  F.collider(3.6, 3.96, 9.17, 9.53);
  // dining table + 6 chairs
  F.rbox(m.oak, 4.9, 6.7, 0.72, 0.76, 7.25, 8.15, 0.01);
  for (const xx of [5.05, 6.55]) F.box(m.metalDark, xx - 0.04, xx + 0.04, 0, 0.72, 7.35, 8.05);
  for (const xx of [5.05, 6.55]) F.box(m.metalDark, xx - 0.04, xx + 0.04, 0, 0.03, 7.3, 8.1);
  for (const xx of [5.25, 5.8, 6.35]) { diningChair(F, m, xx, 6.92, Math.PI); diningChair(F, m, xx, 8.48, 0); }
  F.cyl(m.ceramic, 5.8, 7.7, 0.76, 0.86, 0.12, 0.07, 24);
  F.sphere(m.leaf, 5.8, 0.9, 7.7, 0.07, 1, 0.7, 1, 0);
  F.collider(4.85, 6.75, 6.62, 8.78);
  // plants
  plant(F, m, 0.4, 9.55, 1.15); plant(F, m, 7.05, 9.55, 0.9, true); plant(F, m, 11.6, 4.35, 1.0);
  // ---- corridor ----
  F.rbox(m.walnut, 1.3, 2.5, 0.74, 0.79, 3.87, 4.22, 0.01);
  for (const xx of [1.35, 2.45]) F.box(m.metalDark, xx - 0.015, xx + 0.015, 0, 0.74, 3.9, 4.19);
  F.discZ(m.brass, 1.9, 1.55, 3.872, 0.36, 0.01); F.discZ(m.mirror, 1.9, 1.55, 3.877, 0.34, 0.012);
  F.cyl(m.ceramic, 1.6, 4.05, 0.79, 1.05, 0.07, 0.05, 16); F.box(m.book1, 2.05, 2.35, 0.79, 0.83, 3.95, 4.15);
  F.collider(1.3, 2.5, 3.86, 4.22);
  // wall art
  F.box(m.metalDark, 4.55, 5.95, 1.25, 2.05, 3.862, 3.885); F.box(m.art1, 4.58, 5.92, 1.28, 2.02, 3.885, 3.888);
  F.box(m.metalDark, 10.55, 11.55, 1.2, 2.1, 3.862, 3.885); F.box(m.art2, 10.58, 11.52, 1.23, 2.07, 3.885, 3.888);
  // ---- kitchen ----
  // tall oven column
  F.box(m.greige, 11.4, 12, 0, 2.3, 5.06, 5.7);
  F.box(m.blackGlass, 11.385, 11.4, 0.72, 1.32, 5.12, 5.64); F.box(m.steel, 11.37, 11.385, 1.25, 1.27, 5.16, 5.6);
  F.box(m.blackGlass, 11.385, 11.4, 1.4, 1.75, 5.12, 5.64);
  F.collider(11.38, 12, 5.06, 5.7);
  // base run
  F.box(m.metalDark, 11.46, 12, 0, 0.1, 5.7, 9.25);
  F.box(m.greige, 11.42, 12, 0.1, 0.86, 5.7, 9.25);
  for (let zz = 5.7; zz < 9.24; zz += 0.5917) {
    F.box(m.greige, 11.4, 11.42, 0.11, 0.85, zz + 0.003, zz + 0.588);
    F.box(m.brass, 11.375, 11.39, 0.78, 0.795, zz + 0.12, zz + 0.47);
  }
  F.box(m.stoneTop, 11.36, 12, 0.86, 0.9, 5.7, 9.25);
  F.box(m.stoneTop, 11.985, 12, 0.9, 1.5, 5.7, 9.25);          // backsplash
  F.box(m.blackGlass, 11.5, 11.92, 0.9, 0.906, 6.95, 7.65);   // cooktop
  for (const [cx, cz] of [[11.62, 7.12], [11.62, 7.48], [11.8, 7.3]]) F.add(m.metalDark, new THREE.TorusGeometry(0.07, 0.004, 4, 24).rotateX(Math.PI / 2).translate(cx, 0.908, cz));
  F.box(m.steel, 11.55, 12, 1.75, 1.95, 6.9, 7.7);            // hood
  F.box(m.steel, 11.72, 12, 1.95, H, 7.15, 7.45);
  F.box(m.steel, 11.5, 11.92, 0.885, 0.902, 8.32, 8.92);      // sink
  F.box(m.metalDark, 11.53, 11.89, 0.88, 0.903, 8.35, 8.89);
  F.cyl(m.chrome, 11.92, 8.62, 0.9, 1.25, 0.015); F.rod(m.chrome, 'x', 11.72, 11.92, 1.24, 8.62, 0.013);
  // upper cabinets
  for (const [a, b] of [[5.7, 6.9], [7.7, 9.25]]) {
    F.box(m.oak, 11.64, 12, 1.5, 2.3, a, b);
    F.box(m.emit, 11.66, 11.98, 1.495, 1.5, a + 0.02, b - 0.02);
  }
  F.collider(11.36, 12, 5.7, 9.25);
  // fridge
  F.rbox(m.steel, 11.28, 12, 0, 2.05, 9.27, 9.97, 0.01);
  F.box(m.metalDark, 11.27, 11.28, 1.12, 1.125, 9.29, 9.95);
  F.box(m.chrome, 11.24, 11.26, 0.6, 1.9, 9.35, 9.37);
  F.collider(11.24, 12, 9.27, 10);
  // island with waterfall marble ends
  F.box(m.oak, 9.3, 10.2, 0.08, 0.88, 6.42, 8.78);
  for (let zz = 6.42; zz < 8.77; zz += 0.5875) F.box(m.oak, 10.2, 10.215, 0.1, 0.86, zz + 0.003, zz + 0.584);
  F.box(m.metalDark, 9.35, 10.15, 0, 0.08, 6.45, 8.75);
  F.box(m.stoneTop, 8.95, 10.25, 0.88, 0.93, 6.35, 8.85);
  F.box(m.stoneTop, 8.95, 10.25, 0, 0.88, 6.35, 6.41);
  F.box(m.stoneTop, 8.95, 10.25, 0, 0.88, 8.79, 8.85);
  F.cyl(m.ceramic, 9.75, 7.0, 0.93, 1.0, 0.16, 0.12, 24);
  for (const [cx, cz] of [[9.7, 6.96], [9.8, 7.04], [9.76, 6.92]]) F.sphere(m.leaf, cx, 1.02, cz, 0.04, 1, 1, 1, 0);
  F.collider(8.95, 10.25, 6.35, 8.85);
  for (const zz of [6.9, 7.6, 8.3]) stool(F, m, 8.62, zz);

  // ---- master bedroom ----
  F.push(12, 1.8, Math.PI); bed(F, m, 1.8, 2.1, true); F.pop();
  F.box(m.rug, 9.1, 11.2, 0, 0.008, 0.55, 3.05);
  F.rbox(m.fabricDark, 9.36, 9.76, 0.08, 0.45, 1.15, 2.45, 0.04, 2); F.box(m.metalDark, 9.4, 9.72, 0, 0.08, 1.2, 2.4);
  F.collider(9.34, 9.78, 1.13, 2.47);
  wardrobe(F, m, 8.16, 2.625, -Math.PI / 2, 2.05);
  curtains(F, m, 'x', 0.09, 8.2, 8.55); curtains(F, m, 'x', 0.09, 11.05, 11.45);
  F.box(m.metalDark, 8.15, 11.5, 2.9, 2.92, 0.07, 0.11);
  // ---- bedroom 2 ----
  F.push(0, 1.9, 0); bed(F, m, 1.4, 2.05); F.pop();
  wardrobe(F, m, 3.34, 1.35, Math.PI / 2, 2.3);
  F.rbox(m.oak, 2.3, 3.2, 0.72, 0.75, 0.02, 0.52, 0.01);
  for (const xx of [2.33, 3.17]) F.box(m.metalDark, xx - 0.015, xx + 0.015, 0, 0.72, 0.05, 0.49);
  F.box(m.book2, 2.4, 2.7, 0.75, 0.79, 0.1, 0.3); F.cyl(m.metalDark, 3.05, 0.25, 0.75, 1.15, 0.01); F.cyl(m.shade, 3.05, 0.25, 1.1, 1.22, 0.06, 0.08, 16);
  F.collider(2.3, 3.2, 0, 0.52);
  diningChair(F, m, 2.75, 0.78, 0, m.fabricSage);
  F.collider(2.5, 3.0, 0.53, 1.02);
  F.box(m.rug, 2.15, 3.15, 0, 0.008, 1.2, 2.6);
  curtains(F, m, 'x', 0.09, 0.55, 0.95); curtains(F, m, 'x', 0.09, 3.05, 3.3);
  F.box(m.metalDark, 0.5, 3.3, 2.9, 2.92, 0.07, 0.11);
  // ---- living curtains ----
  curtains(F, m, 'x', 9.9, 0.15, 0.55); curtains(F, m, 'x', 9.9, 7.05, 7.82); curtains(F, m, 'x', 9.9, 10.68, 11.1);
  F.box(m.metalDark, 0.1, 11.2, 2.9, 2.92, 9.88, 9.92);

  // ---- ensuite ----
  F.box(m.ceramic, 4.06, 5.2, 0, 0.04, 0.0, 1.84);
  F.box(m.showerGlass, 5.19, 5.2, 0.04, 2.05, 0.55, 1.84);
  F.box(m.chrome, 5.185, 5.205, 2.03, 2.05, 0.55, 1.84);
  F.box(m.chrome, 5.185, 5.205, 0.04, 2.05, 0.55, 0.57);
  F.rod(m.chrome, 'x', 4.08, 4.6, 2.2, 0.92, 0.012); F.cyl(m.chrome, 4.6, 0.92, 2.17, 2.19, 0.13, 0.13, 28);
  F.box(m.chrome, 4.08, 4.1, 1.0, 1.25, 0.86, 0.98);
  F.box(m.bathTile, 4.07, 4.2, 1.2, 1.5, 1.3, 1.82);   // niche ledge
  F.collider(4.07, 5.24, 0, 1.84);
  toilet(F, m, 6.5, 0.0, Math.PI);
  vanity(F, m, 6.2, 1.82, 0, 1.2);
  F.rod(m.chrome, 'z', 0.15, 0.5, 1.15, 7.4, 0.012);   // towel rail
  F.box(m.linen, 7.38, 7.42, 0.75, 1.15, 0.17, 0.48);
  // ---- guest bath ----
  F.box(m.ceramic, 4.07, 4.85, 0, 0.55, 1.97, 3.67);
  F.box(m.ceramic, 4.13, 4.79, 0.12, 0.551, 2.03, 3.61);
  F.box(m.blackGlass, 4.15, 4.77, 0.12, 0.13, 2.05, 3.59);
  F.box(m.bathTile, 4.07, 4.85, 0, 0.5, 3.66, 3.73);
  F.cyl(m.chrome, 4.12, 2.1, 0.55, 0.85, 0.012); F.rod(m.chrome, 'x', 4.12, 4.3, 0.84, 2.1, 0.011);
  F.collider(4.07, 4.87, 1.96, 3.74);
  toilet(F, m, 5.5, 1.96, Math.PI);
  vanity(F, m, 6.75, 1.98, Math.PI, 1.0);
  F.rod(m.chrome, 'z', 2.75, 3.15, 1.15, 7.4, 0.012);

  /* ===== ceiling + fixtures ===== */
  C.box(m.paint, -0.2, 12.2, H, H + 0.06, -0.2, 10.2);
  C.box(m.paint, 0, 12, H - 0.28, H, 4.86, 5.14);           // drop beam
  C.box(m.paint, 7.35, 7.65, H - 0.28, H, 5, 10);            // living/kitchen beam
  const down = [[1.3, 1.2], [2.7, 1.2], [1.3, 2.6], [2.7, 2.6], [8.7, 1.1], [10.8, 1.1], [8.7, 2.7], [10.8, 2.7],
    [5.0, 0.95], [6.6, 0.95], [5.4, 2.85], [6.6, 2.85], [1.5, 4.4], [4.5, 4.4], [7.5, 4.4], [10.5, 4.4],
    [1.2, 6.3], [1.2, 8.9], [3.3, 6.3], [3.3, 8.9], [8.2, 6.0], [8.2, 9.2], [11.0, 6.0], [11.0, 9.2], [10.6, 7.6]];
  for (const [x, z] of down) { C.cyl(m.emit, x, z, H - 0.012, H, 0.055, 0.055, 16); C.cyl(m.trim, x, z, H - 0.008, H, 0.075, 0.075, 16); }
  // dining linear pendant
  C.box(m.metalDark, 5.05, 6.55, 2.05, 2.1, 7.65, 7.75); C.box(m.emit, 5.08, 6.52, 2.045, 2.05, 7.67, 7.73);
  for (const x of [5.2, 6.4]) C.cyl(m.metalDark, x, 7.7, 2.1, H, 0.004);
  // island pendants
  for (const z of [6.9, 7.6, 8.3]) {
    C.cyl(m.metalDark, 9.6, z, 2.2, H, 0.004);
    C.add(m.brass, new THREE.SphereGeometry(0.14, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(9.6, 2.06, z));
    C.sphere(m.emit, 9.6, 2.05, z, 0.05, 1, 1, 1, 1);
  }
  // bedroom flush lights
  for (const [x, z] of [[2.0, 1.9], [10.2, 1.9]]) { C.cyl(m.shade, x, z, H - 0.09, H, 0.25, 0.25, 32); }

  /* ===== exterior: tower body, ground, skyline ===== */
  const E = new Builder();
  E.box(m.facade, -0.3, 12.3, -42, -0.05, -0.3, 10.3);
  E.box(m.paint, -0.25, 12.25, -0.35, -0.05, -0.25, 10.25);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2500, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xd8c6a5, roughness: 1 }));
  ground.position.y = -42; ground.receiveShadow = false; exterior.add(ground);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bMats = [0xe3d6c1, 0xd4c4aa, 0xece4d6, 0xc9b99d, 0xb8c2c8].map(c => { const mm = new THREE.MeshStandardMaterial({ map: m.facade.map, color: c, roughness: 0.9 }); mm.userData.uv = 14; return mm; });
  for (let i = 0; i < 140; i++) {
    const ang = rnd() * Math.PI * 2, dist = 70 + rnd() * 600;
    const cx = 6 + Math.cos(ang) * dist, cz = 5 + Math.sin(ang) * dist;
    const sx = 14 + rnd() * 30, sz = 14 + rnd() * 30;
    const tall = (rnd() < 0.1 && dist > 220) ? 60 + rnd() * 90 : 6 + rnd() * 28;
    E.box(bMats[i % bMats.length], cx - sx / 2, cx + sx / 2, -42, -42 + tall, cz - sz / 2, cz + sz / 2);
  }
  E.build(exterior, { cast: false, receive: false });

  /* build meshes */
  const floorMs = FB.build(root, { cast: false });
  floorMeshes.push(...floorMs);
  const archMs = A.build(root);
  const furnMs = F.build(root);
  C.build(ceilingGroup);
  const wallCount = colliders.length;
  colliders.push(...F.colliders, ...A.colliders);

  const pickables = [...floorMs, ...archMs, ...furnMs].filter(o => !o.material.transparent);
  for (const f of floorMs) f.userData.isFloor = true;

  // interior lights (warm)
  const lights = [
    { x: 2.0, z: 1.9, i: 5 }, { x: 10.0, z: 1.9, i: 6 }, { x: 5.75, z: 0.95, i: 2.5 }, { x: 5.9, z: 2.85, i: 2.5 },
    { x: 3.0, z: 4.4, i: 3 }, { x: 9.5, z: 4.4, i: 3 }, { x: 2.2, z: 7.6, i: 6 }, { x: 5.8, z: 7.7, i: 5 }, { x: 9.8, z: 7.6, i: 6 },
  ];
  return { root, ceilingGroup, floorMeshes, pickables, colliders, wallCount, lights, materials: m };
}
