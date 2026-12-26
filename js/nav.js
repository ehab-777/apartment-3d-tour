// Collision + grid pathfinding on the XZ plane. Colliders are AABBs {x0,x1,z0,z1}.

export function circleHits(x, z, r, c) {
  const cx = x < c.x0 ? c.x0 : x > c.x1 ? c.x1 : x;
  const cz = z < c.z0 ? c.z0 : z > c.z1 ? c.z1 : z;
  const dx = x - cx, dz = z - cz;
  return dx * dx + dz * dz < r * r;
}

export function isBlocked(x, z, r, cols) {
  for (let i = 0; i < cols.length; i++) if (circleHits(x, z, r, cols[i])) return true;
  return false;
}

// Moves p {x,z} by (dx,dz) with axis-separated sliding. Returns distance actually moved.
export function slideMove(p, dx, dz, r, cols) {
  const ox = p.x, oz = p.z;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.04));
  const sx = dx / steps, sz = dz / steps;
  for (let s = 0; s < steps; s++) {
    if (!isBlocked(p.x + sx, p.z, r, cols)) p.x += sx;
    if (!isBlocked(p.x, p.z + sz, r, cols)) p.z += sz;
  }
  return Math.hypot(p.x - ox, p.z - oz);
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0; const n = k.length;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

export class NavGrid {
  constructor(cols, b, cell = 0.05, r = 0.27) {
    this.b = b; this.cell = cell; this.r = r;
    this.w = Math.ceil((b.x1 - b.x0) / cell);
    this.h = Math.ceil((b.z1 - b.z0) / cell);
    this.grid = new Uint8Array(this.w * this.h);
    // border
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = b.x0 + (i + 0.5) * cell, z = b.z0 + (j + 0.5) * cell;
      if (x < b.x0 + r || x > b.x1 - r || z < b.z0 + r || z > b.z1 - r) this.grid[j * this.w + i] = 1;
    }
    for (const c of cols) {
      const i0 = Math.max(0, Math.floor((c.x0 - r - b.x0) / cell)), i1 = Math.min(this.w - 1, Math.ceil((c.x1 + r - b.x0) / cell));
      const j0 = Math.max(0, Math.floor((c.z0 - r - b.z0) / cell)), j1 = Math.min(this.h - 1, Math.ceil((c.z1 + r - b.z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = b.x0 + (i + 0.5) * cell, z = b.z0 + (j + 0.5) * cell;
        if (circleHits(x, z, r, c)) this.grid[j * this.w + i] = 1;
      }
    }
  }
  idx(x, z) {
    const i = Math.floor((x - this.b.x0) / this.cell), j = Math.floor((z - this.b.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return -1;
    return j * this.w + i;
  }
  center(id) { const i = id % this.w, j = (id / this.w) | 0; return { x: this.b.x0 + (i + 0.5) * this.cell, z: this.b.z0 + (j + 0.5) * this.cell }; }
  freeAt(x, z) { const id = this.idx(x, z); return id >= 0 && !this.grid[id]; }
  nearestFree(id, maxR = 60) {
    if (id < 0) return -1;
    if (!this.grid[id]) return id;
    const ci = id % this.w, cj = (id / this.w) | 0;
    for (let rr = 1; rr <= maxR; rr++) {
      let best = -1, bd = 1e9;
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== rr) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
        const k = j * this.w + i;
        if (!this.grid[k]) { const d = di * di + dj * dj; if (d < bd) { bd = d; best = k; } }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  los(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    for (let s = 0; s <= n; s++) {
      const t = s / n; if (!this.freeAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }
  findPath(sx, sz, tx, tz) {
    const s = this.nearestFree(this.idx(sx, sz)), t = this.nearestFree(this.idx(tx, tz));
    if (s < 0 || t < 0) return null;
    const W = this.w, N = this.grid.length, g = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N), heap = new Heap();
    const ti = t % W, tj = (t / W) | 0;
    const hfn = (k) => { const dx = Math.abs(k % W - ti), dy = Math.abs(((k / W) | 0) - tj); return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    g[s] = 0; heap.push(hfn(s), s);
    const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    let found = false;
    while (heap.size) {
      const cur = heap.pop(); if (closed[cur]) continue; closed[cur] = 1;
      if (cur === t) { found = true; break; }
      const ci = cur % W, cj = (cur / W) | 0;
      for (const [di, dj, c] of nb) {
        const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= W || j >= this.h) continue;
        const k = j * W + i; if (this.grid[k] || closed[k]) continue;
        if (di && dj && (this.grid[cj * W + i] || this.grid[j * W + ci])) continue;
        const ng = g[cur] + c; if (ng < g[k]) { g[k] = ng; came[k] = cur; heap.push(ng + hfn(k), k); }
      }
    }
    if (!found) return null;
    const raw = []; for (let k = t; k !== -1; k = came[k]) raw.push(this.center(k)); raw.reverse();
    const end = this.freeAt(tx, tz) ? { x: tx, z: tz } : raw[raw.length - 1];
    raw[raw.length - 1] = end;
    // string pulling
    const out = [{ x: sx, z: sz }]; let a = out[0], i = 1;
    while (i < raw.length) {
      let j = raw.length - 1;
      while (j > i && !this.los(a, raw[j])) j--;
      out.push(raw[j]); a = raw[j]; i = j + 1;
    }
    out.shift();
    return out;
  }
}
