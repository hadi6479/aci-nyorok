'use strict';
// ---------------- Penjana maze, barang sorok, perlanggaran & garis pandang ----------------

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

class Maze {
  constructor(seed, n) {
    this.seed = seed;
    this.n = n;
    this.G = 2 * n + 1;
    this.rng = mulberry32(seed);
    this.blocks = new Uint8Array(this.G * this.G).fill(1);
    this.props = [];
    this.propGrid = new Map();
    this.hideSpots = [];
    this.carve();
    this.addLoops();
    this.spawnCells = this.makeSpawns();
    this.placeProps();
  }

  // ---- bentuk maze ----
  bi(bx, bz) { return bz * this.G + bx; }
  isWallBlock(bx, bz) {
    if (bx < 0 || bz < 0 || bx >= this.G || bz >= this.G) return true;
    return this.blocks[this.bi(bx, bz)] === 1;
  }
  carve() {
    const n = this.n, rng = this.rng;
    const seen = new Uint8Array(n * n);
    const stack = [[Math.floor(rng() * n), Math.floor(rng() * n)]];
    seen[stack[0][1] * n + stack[0][0]] = 1;
    this.blocks[this.bi(2 * stack[0][0] + 1, 2 * stack[0][1] + 1)] = 0;
    while (stack.length) {
      const [cx, cz] = stack[stack.length - 1];
      const opts = [];
      for (const [dx, dz] of DIRS) {
        const nx = cx + dx, nz = cz + dz;
        if (nx >= 0 && nz >= 0 && nx < n && nz < n && !seen[nz * n + nx]) opts.push([dx, dz]);
      }
      if (!opts.length) { stack.pop(); continue; }
      const [dx, dz] = opts[Math.floor(rng() * opts.length)];
      const nx = cx + dx, nz = cz + dz;
      seen[nz * n + nx] = 1;
      this.blocks[this.bi(2 * cx + 1 + dx, 2 * cz + 1 + dz)] = 0;
      this.blocks[this.bi(2 * nx + 1, 2 * nz + 1)] = 0;
      stack.push([nx, nz]);
    }
  }
  // Buang sebahagian dinding supaya ada banyak cabang & jalan pintas
  addLoops() {
    const n = this.n, rng = this.rng;
    let left = Math.floor(n * n * 0.09);
    for (let i = 0; i < 20000 && left > 0; i++) {
      const cx = Math.floor(rng() * n), cz = Math.floor(rng() * n);
      const [dx, dz] = DIRS[Math.floor(rng() * 4)];
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      const b = this.bi(2 * cx + 1 + dx, 2 * cz + 1 + dz);
      if (this.blocks[b] === 1) { this.blocks[b] = 0; left--; }
    }
  }

  // ---- sel ----
  cellCenter(cx, cz) { return [(2 * cx + 1.5) * BLOCK, (2 * cz + 1.5) * BLOCK]; }
  cellOf(x, z) {
    return [clamp(Math.floor((x / BLOCK - 1) / 2 + 0.25), 0, this.n - 1), clamp(Math.floor((z / BLOCK - 1) / 2 + 0.25), 0, this.n - 1)];
  }
  openDirs(cx, cz) {
    const out = [];
    for (const [dx, dz] of DIRS) if (!this.isWallBlock(2 * cx + 1 + dx, 2 * cz + 1 + dz)) out.push([dx, dz]);
    return out;
  }
  makeSpawns() {
    const n = this.n, m = Math.floor(n / 2);
    return {
      seeker: [m, m],
      hiders: [[0, 0], [n - 1, n - 1], [n - 1, 0], [0, n - 1]],
    };
  }
  isSpawnCell(cx, cz) {
    const s = this.spawnCells;
    const r = this.n < 8 ? 0 : 1;
    if (Math.abs(cx - s.seeker[0]) <= r && Math.abs(cz - s.seeker[1]) <= r) return true;
    return s.hiders.some(h => h[0] === cx && h[1] === cz);
  }

  // ---- barang ----
  addProp(p) {
    const i = this.props.length;
    this.props.push(p);
    const b0x = Math.floor((p.x - p.hx) / BLOCK), b1x = Math.floor((p.x + p.hx) / BLOCK);
    const b0z = Math.floor((p.z - p.hz) / BLOCK), b1z = Math.floor((p.z + p.hz) / BLOCK);
    for (let bx = b0x; bx <= b1x; bx++) for (let bz = b0z; bz <= b1z; bz++) {
      const k = this.bi(bx, bz);
      if (!this.propGrid.has(k)) this.propGrid.set(k, []);
      this.propGrid.get(k).push(i);
    }
    return p;
  }
  placeProps() {
    const n = this.n, rng = this.rng;
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      if (this.isSpawnCell(cx, cz)) continue;
      const open = this.openDirs(cx, cz);
      const [x, z] = this.cellCenter(cx, cz);
      if (open.length === 1) {
        if (rng() > (this.n < 8 ? 1 : 0.85)) continue;
        const [dx, dz] = open[0];
        const r = rng();
        let p;
        if (r < 0.5) p = { type: 'crate', x: x - dx * 0.1, z: z - dz * 0.1, hx: 0.6, hz: 0.6, h: 1.2 };
        else if (r < 0.75) p = { type: 'stack', x: x - dx * 0.1, z: z - dz * 0.1, hx: 0.55, hz: 0.55, h: 2.2 };
        else p = { type: 'cupboard', x: x - dx * 0.1, z: z - dz * 0.1, hx: dx ? 0.35 : 0.75, hz: dx ? 0.75 : 0.35, h: 2.2 };
        this.addProp(p);
        this.hideSpots.push({ x: x - dx * 1.1, z: z - dz * 1.1, face: Math.atan2(-dx, -dz), cell: [cx, cz], kind: p.type, good: 3 });
        continue;
      }
      if (rng() > (this.n < 8 ? 0.45 : 0.2)) continue;
      const closed = DIRS.filter(([dx, dz]) => !open.some(o => o[0] === dx && o[1] === dz));
      if (!closed.length) continue;
      const [wx, wz] = closed[Math.floor(rng() * closed.length)];
      const side = (rng() - 0.5) * 1.2;
      const tx = -wz, tz = wx; // arah sepanjang dinding
      const r = rng();
      if (r < 0.45) {
        const p = this.addProp({ type: 'crate', x: x + wx * 0.85 + tx * side, z: z + wz * 0.85 + tz * side, hx: 0.6, hz: 0.6, h: 1.2 });
        const s = side >= 0 ? -1 : 1;
        this.hideSpots.push({ x: p.x + tx * s * 1.0, z: p.z + tz * s * 1.0, face: Math.atan2(wx, wz), cell: [cx, cz], kind: 'crate', good: 1 });
      } else if (r < 0.8) {
        const b = this.addProp({ type: 'barrel', x: x + wx * 1.0 + tx * side, z: z + wz * 1.0 + tz * side, hx: 0.45, hz: 0.45, h: 1.1 });
        const s2 = side >= 0 ? 1 : -1;
        this.hideSpots.push({ x: b.x + tx * s2 * 0.85, z: b.z + tz * s2 * 0.85, face: Math.atan2(wx, wz), cell: [cx, cz], kind: 'barrel', good: 1 });
        if (rng() < 0.6) this.addProp({ type: 'barrel', x: x + wx * 1.0 + tx * (side - Math.sign(side || 1) * 0.95), z: z + wz * 1.0 + tz * (side - Math.sign(side || 1) * 0.95), hx: 0.45, hz: 0.45, h: 1.1 });
      } else {
        const c = this.addProp({ type: 'cupboard', x: x + wx * 1.1, z: z + wz * 1.1, hx: wx ? 0.35 : 0.8, hz: wx ? 0.8 : 0.35, h: 2.2 });
        const s3 = rng() < 0.5 ? 1 : -1;
        this.hideSpots.push({ x: c.x + tx * s3 * 1.2, z: c.z + tz * s3 * 1.2, face: Math.atan2(wx, wz), cell: [cx, cz], kind: 'cupboard', good: 1 });
      }
    }
  }
  placeName(x, z) {
    let best = null, bd = 2.4;
    for (const p of this.propsNear(x, z)) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return 'Di lorong';
    return { crate: 'Belakang kotak', stack: 'Celah kotak', cupboard: 'Tepi almari', barrel: 'Belakang tong' }[best.type];
  }
  propsNear(x, z) {
    const out = new Set();
    const bx = Math.floor(x / BLOCK), bz = Math.floor(z / BLOCK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.propGrid.get(this.bi(bx + i, bz + j));
      if (l) for (const k of l) out.add(this.props[k]);
    }
    return out;
  }

  // ---- perlanggaran ----
  collides(x, z, r) {
    const b0x = Math.floor((x - r) / BLOCK), b1x = Math.floor((x + r) / BLOCK);
    const b0z = Math.floor((z - r) / BLOCK), b1z = Math.floor((z + r) / BLOCK);
    for (let bx = b0x; bx <= b1x; bx++) for (let bz = b0z; bz <= b1z; bz++) {
      if (this.isWallBlock(bx, bz)) {
        if (circleBox(x, z, r, bx * BLOCK + BLOCK / 2, bz * BLOCK + BLOCK / 2, BLOCK / 2, BLOCK / 2)) return true;
      } else {
        const l = this.propGrid.get(this.bi(bx, bz));
        if (l) for (const k of l) { const p = this.props[k]; if (circleBox(x, z, r, p.x, p.z, p.hx, p.hz)) return true; }
      }
    }
    return false;
  }
  move(e, dx, dz, r) {
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.2) || 1;
    const sx = dx / steps, sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      if (!this.collides(e.x + sx, e.z, r)) e.x += sx;
      if (!this.collides(e.x, e.z + sz, r)) e.z += sz;
    }
  }

  // ---- garis pandang (dinding + barang) ----
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / 0.25));
    const cand = new Set();
    let lastB = -1;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = ax + dx * t, z = az + dz * t;
      const gx = Math.floor(x / BLOCK), gz = Math.floor(z / BLOCK);
      const b = this.bi(gx, gz);
      if (b === lastB) continue;
      lastB = b;
      if (this.isWallBlock(gx, gz)) return false;
      const l = this.propGrid.get(b);
      if (l) for (const k of l) cand.add(k);
    }
    for (const k of cand) {
      const p = this.props[k];
      if (segBox(ax, ay, az, bx, by, bz, p.x - p.hx, 0, p.z - p.hz, p.x + p.hx, p.h, p.z + p.hz)) return false;
    }
    return true;
  }
  // jarak kamera boleh undur tanpa masuk dinding
  rayFree(ax, az, dirx, dirz, maxD) {
    for (let d = 0.2; d <= maxD; d += 0.15) {
      const x = ax + dirx * d, z = az + dirz * d;
      if (this.isWallBlock(Math.floor(x / BLOCK), Math.floor(z / BLOCK))) return Math.max(0.3, d - 0.35);
    }
    return maxD;
  }

  // ---- laluan (BFS antara sel) ----
  bfsFrom(cx, cz) {
    const n = this.n, dist = new Int32Array(n * n).fill(-1), prev = new Int32Array(n * n).fill(-1);
    const q = [cz * n + cx]; dist[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % n, z = (c / n) | 0;
      for (const [dx, dz] of DIRS) {
        if (this.isWallBlock(2 * x + 1 + dx, 2 * z + 1 + dz)) continue;
        const nx = x + dx, nz = z + dz, k = nz * n + nx;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n || dist[k] >= 0) continue;
        dist[k] = dist[c] + 1; prev[k] = c; q.push(k);
      }
    }
    return { dist, prev };
  }
  path(from, to) {
    const n = this.n;
    const { prev, dist } = this.bfsFrom(from[0], from[1]);
    let k = to[1] * n + to[0];
    if (dist[k] < 0) return [];
    const out = [];
    while (k >= 0 && k !== from[1] * n + from[0]) { out.push([k % n, (k / n) | 0]); k = prev[k]; }
    return out.reverse();
  }
}

function circleBox(cx, cz, r, bx, bz, hx, hz) {
  const dx = Math.max(Math.abs(cx - bx) - hx, 0), dz = Math.max(Math.abs(cz - bz) - hz, 0);
  return dx * dx + dz * dz < r * r;
}
function segBox(ax, ay, az, bx, by, bz, x0, y0, z0, x1, y1, z1) {
  let tmin = 0, tmax = 1;
  const d = [bx - ax, by - ay, bz - az], o = [ax, ay, az], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return false; continue; }
    let t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return tmax > 0.001 && tmin < 0.999;
}
