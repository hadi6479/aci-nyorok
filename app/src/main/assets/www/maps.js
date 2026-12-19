'use strict';
// ---------------- Map: Maze, Rumah, Sekolah, Pasar Raya, Kampung, Taman Permainan ----------------
// Semua map guna grid blok: 0 = lantai, 1 = dinding, 2 = pagar (rendah).
// Barang (prop) ada kotak perlanggaran; sesetengahnya "kontena" (boleh masuk menyorok).

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const MAPS = [
  { id: 'maze',    name: 'Maze',          desc: 'Lorong gelap, lampu suluh',        color: '#7B8CFF' },
  { id: 'rumah',   name: 'Rumah',         desc: 'Bilik bersambung, almari, katil',  color: '#FFB86B' },
  { id: 'sekolah', name: 'Sekolah',       desc: 'Kelas, loker, tandas, kantin',     color: '#7BE0B5' },
  { id: 'pasar',   name: 'Pasar',    desc: 'Rak tinggi, kaunter, stor kotak',  color: '#6EC8FF' },
  { id: 'kampung', name: 'Kampung',       desc: 'Rumah kayu, semak, reban, kereta', color: '#C6F432' },
  { id: 'taman',   name: 'Taman',         desc: 'Gelongsor, terowong, semak',       color: '#FFD15C' },
];
const MAP_BY_ID = Object.fromEntries(MAPS.map(m => [m.id, m]));

// Katalog barang. w = lebar (paksi x tempatan), d = dalam (paksi z tempatan), depan = +z tempatan.
// cont: 'plain' (masuk/keluar terus) | 'door' (ada pintu buka/tutup)
const PROPDEF = {
  crate:       { w: 1.2, d: 1.2, h: 1.2, name: 'kotak' },
  stack:       { w: 1.1, d: 1.1, h: 2.2, name: 'timbunan kotak' },
  barrel:      { w: 0.9, d: 0.9, h: 1.1, name: 'tong' },
  cupboard:    { w: 1.5, d: 0.7, h: 2.2, name: 'almari', cont: 'door', inside: 'Dalam almari' },
  katil:       { w: 1.5, d: 2.1, h: 0.62, name: 'katil', cont: 'plain', inside: 'Bawah katil' },
  almari:      { w: 1.3, d: 0.65, h: 2.1, name: 'almari', cont: 'door', inside: 'Dalam almari' },
  meja:        { w: 1.4, d: 0.9, h: 0.78, name: 'meja', cont: 'plain', inside: 'Bawah meja' },
  sofa:        { w: 2.0, d: 0.9, h: 0.9, name: 'sofa', cover: 1 },
  tv:          { w: 1.6, d: 0.5, h: 1.3, name: 'TV' },
  peti:        { w: 0.8, d: 0.7, h: 1.8, name: 'peti ais', cover: 1 },
  kabinet:     { w: 2.2, d: 0.6, h: 0.9, name: 'kabinet dapur', cont: 'door', inside: 'Dalam kabinet' },
  tab:         { w: 1.7, d: 0.8, h: 0.6, name: 'tab mandi', cont: 'plain', inside: 'Dalam tab mandi' },
  rak:         { w: 1.2, d: 0.4, h: 1.9, name: 'rak buku', cover: 1 },
  pasu:        { w: 0.5, d: 0.5, h: 1.0, name: 'pasu bunga' },
  kotakbesar:  { w: 1.0, d: 1.0, h: 1.0, name: 'kotak', cont: 'plain', inside: 'Dalam kotak' },
  solek:       { w: 1.0, d: 0.5, h: 1.4, name: 'meja solek' },
  mejamurid:   { w: 0.7, d: 0.5, h: 0.75, name: 'meja murid' },
  mejaguru:    { w: 1.6, d: 0.8, h: 0.8, name: 'meja guru', cont: 'plain', inside: 'Bawah meja guru' },
  loker:       { w: 0.6, d: 0.55, h: 1.9, name: 'loker', cont: 'door', inside: 'Dalam loker' },
  papan:       { w: 3.0, d: 0.12, h: 2.2, name: 'papan hitam' },
  tandas:      { w: 1.1, d: 1.3, h: 2.1, name: 'tandas', cont: 'door', inside: 'Dalam tandas' },
  mejapanjang: { w: 2.4, d: 0.8, h: 0.75, name: 'meja kantin', cont: 'plain', inside: 'Bawah meja kantin' },
  kaunter:     { w: 2.4, d: 0.7, h: 1.05, name: 'kaunter', cover: 1 },
  rakbarang:   { w: 4.0, d: 0.9, h: 1.9, name: 'rak barang', cover: 1 },
  troli:       { w: 0.6, d: 1.0, h: 1.0, name: 'troli' },
  juruwang:    { w: 1.8, d: 0.8, h: 1.05, name: 'kaunter juruwang', cont: 'plain', inside: 'Bawah kaunter' },
  freezer:     { w: 2.0, d: 0.9, h: 0.9, name: 'peti sejuk beku', cover: 1 },
  palet:       { w: 1.2, d: 1.2, h: 1.6, name: 'timbunan kotak', cover: 1 },
  pokok:       { w: 0.5, d: 0.5, h: 4.5, name: 'pokok' },
  semak:       { w: 1.5, d: 1.5, h: 1.2, name: 'semak', cont: 'plain', inside: 'Dalam semak' },
  tongair:     { w: 0.9, d: 0.9, h: 1.05, name: 'tong air', cont: 'plain', inside: 'Dalam tong air' },
  reban:       { w: 1.8, d: 1.3, h: 1.3, name: 'reban ayam', cont: 'door', inside: 'Dalam reban ayam' },
  kereta:      { w: 1.8, d: 3.9, h: 1.45, name: 'kereta lama', cover: 1 },
  kayu:        { w: 2.2, d: 1.0, h: 0.9, name: 'timbunan kayu', cover: 1 },
  gelongsor:   { w: 1.2, d: 3.4, h: 2.0, name: 'gelongsor', cover: 1 },
  terowong:    { w: 1.2, d: 2.6, h: 1.2, name: 'terowong', cont: 'plain', inside: 'Dalam terowong' },
  rumahmainan: { w: 1.8, d: 1.8, h: 2.1, name: 'rumah mainan', cont: 'door', inside: 'Dalam rumah mainan' },
  bangku:      { w: 1.8, d: 0.6, h: 0.85, name: 'bangku', cover: 1 },
  buaian:      { w: 2.6, d: 1.4, h: 2.2, name: 'buaian', solid: false },
  tiang:       { w: 0.9, d: 0.9, h: 3.4, name: 'Tiang Ibu' },
};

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
const FRONT = [[0, 1], [1, 0], [0, -1], [-1, 0]];

function mapSizeLabel(theme, size) {
  if (theme === 'maze' || !THEMES[theme]) return '~' + ((size | 1) * 6 + 3) + 'm';
  if (THEMES[theme].outdoor) { const L = clamp(Math.round(14 + size * 2.2), 20, 80); return '~' + L + 'm'; }
  const div = theme === 'pasar' ? 9 : 5, rs = clamp(Math.round(size / div) + 1, 2, theme === 'pasar' ? 4 : 7);
  return rs + '×' + rs + ' bilik';
}
function makeMap(theme, seed, size) {
  if (theme === 'maze' || !MAP_BY_ID[theme]) return new MazeMap(seed, size);
  return new BlockMap(theme, seed, size);
}

// =====================================================================
//  Asas kongsi
// =====================================================================
class GameMap {
  setup(G, B, wallH) {
    this.G = G; this.B = B; this.wallH = wallH; this.fenceH = 1.2;
    this.blocks = new Uint8Array(G * G).fill(1);
    this.floor = new Int32Array(G * G).fill(-1);  // warna lantai per blok (-1 = asal)
    this.props = []; this.propGrid = new Map(); this.containers = []; this.hideSpots = [];
  }
  bi(bx, bz) { return bz * this.G + bx; }
  blockAt(bx, bz) { if (bx < 0 || bz < 0 || bx >= this.G || bz >= this.G) return 1; return this.blocks[bz * this.G + bx]; }
  isWallBlock(bx, bz) { return this.blockAt(bx, bz) > 0; }

  addProp(type, x, z, rot, extra) {
    const def = PROPDEF[type];
    const p = Object.assign({ type, x, z, rot: rot || 0, w: def.w, d: def.d, h: def.h, y0: 0, solid: def.solid !== false, cont: def.cont || null, open: false, name: def.name, inside: def.inside }, extra || {});
    const sw = (p.rot % 2) === 1;
    p.hx = (sw ? p.d : p.w) / 2; p.hz = (sw ? p.w : p.d) / 2;
    p.fx = FRONT[p.rot][0]; p.fz = FRONT[p.rot][1];
    p.idx = this.props.length;
    this.props.push(p);
    if (p.cont) this.containers.push(p.idx);
    this.indexProp(p);
    return p;
  }
  indexProp(p) {
    const B = this.B;
    const b0x = Math.floor((p.x - p.hx) / B), b1x = Math.floor((p.x + p.hx) / B);
    const b0z = Math.floor((p.z - p.hz) / B), b1z = Math.floor((p.z + p.hz) / B);
    for (let bx = b0x; bx <= b1x; bx++) for (let bz = b0z; bz <= b1z; bz++) {
      const k = this.bi(bx, bz);
      if (!this.propGrid.has(k)) this.propGrid.set(k, []);
      this.propGrid.get(k).push(p.idx);
    }
  }
  removeProp(p) {
    p.removed = true; p.solid = false; p.cont = null;
    this.containers = this.containers.filter(i => i !== p.idx);
    this.hideSpots = this.hideSpots.filter(s => s.prop !== p.idx);
  }
  propsNear(x, z, rad) {
    const out = new Set(), B = this.B, r = Math.ceil((rad || 2.4) / B);
    const bx = Math.floor(x / B), bz = Math.floor(z / B);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const l = this.propGrid.get(this.bi(bx + i, bz + j));
      if (l) for (const k of l) if (!this.props[k].removed) out.add(this.props[k]);
    }
    return out;
  }
  frontPoint(p, extra) { const e = (p.rot % 2 ? p.hx : p.hz) + (extra == null ? 0.55 : extra); return [p.x + p.fx * e, p.z + p.fz * e]; }
  distToProp(p, x, z) { const dx = Math.max(Math.abs(x - p.x) - p.hx, 0), dz = Math.max(Math.abs(z - p.z) - p.hz, 0); return Math.hypot(dx, dz); }

  placeName(x, z) {
    let best = null, bd = 2.2;
    for (const p of this.propsNear(x, z)) { const d = this.distToProp(p, x, z); if (d < bd) { bd = d; best = p; } }
    if (!best) return this.theme === 'maze' ? 'Di lorong' : 'Di tempat terbuka';
    return 'Tepi ' + best.name;
  }

  // ---- perlanggaran ----
  collides(x, z, r) {
    const B = this.B;
    const b0x = Math.floor((x - r) / B), b1x = Math.floor((x + r) / B);
    const b0z = Math.floor((z - r) / B), b1z = Math.floor((z + r) / B);
    for (let bx = b0x; bx <= b1x; bx++) for (let bz = b0z; bz <= b1z; bz++) {
      if (this.blockAt(bx, bz) > 0) {
        if (circleBox(x, z, r, bx * B + B / 2, bz * B + B / 2, B / 2, B / 2)) return true;
      } else {
        const l = this.propGrid.get(this.bi(bx, bz));
        if (l) for (const k of l) { const p = this.props[k]; if (p.solid && circleBox(x, z, r, p.x, p.z, p.hx, p.hz)) return true; }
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

  // ---- garis pandang ----
  los(ax, ay, az, bx, by, bz, ignore) {
    const B = this.B, dx = bx - ax, dz = bz - az, dy = by - ay;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / Math.min(0.25, B / 3)));
    const cand = new Set();
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = ax + dx * t, z = az + dz * t;
      const gx = Math.floor(x / B), gz = Math.floor(z / B);
      const v = this.blockAt(gx, gz);
      if (v === 1) return false;
      if (v === 2 && ay + dy * t < this.fenceH) return false;
      const l = this.propGrid.get(this.bi(gx, gz));
      if (l) for (const k of l) cand.add(k);
    }
    for (const k of cand) {
      if (k === ignore) continue;
      const p = this.props[k];
      if (p.removed || p.nolos || !p.solid) continue;
      if (segBox(ax, ay, az, bx, by, bz, p.x - p.hx, p.y0, p.z - p.hz, p.x + p.hx, p.h, p.z + p.hz)) return false;
    }
    return true;
  }
  rayFree(ax, az, dirx, dirz, maxD) {
    const B = this.B;
    for (let d = 0.2; d <= maxD; d += 0.15) {
      const x = ax + dirx * d, z = az + dirz * d;
      if (this.blockAt(Math.floor(x / B), Math.floor(z / B)) === 1) return Math.max(0.3, d - 0.35);
    }
    return maxD;
  }
  spawnYaw(x, z) {
    let best = 0, bd = -1;
    for (const [dx, dz] of DIRS) { const d = this.rayFree(x, z, dx, dz, 12); if (d > bd) { bd = d; best = Math.atan2(-dx, -dz); } }
    return best;
  }
  // titik bebas terdekat (untuk keluar dari kontena / spawn)
  freeNear(x, z, r) {
    if (!this.collides(x, z, r)) return [x, z];
    for (let d = 0.3; d < 4; d += 0.3) for (let a = 0; a < 16; a++) {
      const px = x + Math.cos(a / 16 * 6.283) * d, pz = z + Math.sin(a / 16 * 6.283) * d;
      if (!this.collides(px, pz, r)) return [px, pz];
    }
    return [x, z];
  }
  addSpotsFor(p) {
    const R = R_PLAYER + 0.04;
    if (p.cont) {
      let [x, z] = this.frontPoint(p);
      if (this.collides(x, z, R)) {
        // cuba sisi lain
        for (const r of [1, 3, 2]) {
          const f = FRONT[(p.rot + r) % 4], e = ((p.rot + r) % 2 ? p.hx : p.hz) + 0.55;
          if (!this.collides(p.x + f[0] * e, p.z + f[1] * e, R)) { x = p.x + f[0] * e; z = p.z + f[1] * e; break; }
        }
      }
      if (!this.collides(x, z, R)) this.hideSpots.push({ x, z, face: Math.atan2(p.fx, p.fz), kind: p.type, good: 3, prop: p.idx, cont: true });
      return;
    }
    if (PROPDEF[p.type] && PROPDEF[p.type].cover) {
      const e = (p.rot % 2 ? p.hx : p.hz) + 0.45;
      const bx = p.x - p.fx * e, bz = p.z - p.fz * e;
      if (!this.collides(bx, bz, R)) this.hideSpots.push({ x: bx, z: bz, face: Math.atan2(p.fx, p.fz), kind: p.type, good: 2, prop: p.idx });
      const rx = p.fz, rz = -p.fx, s = (p.rot % 2 ? p.hz : p.hx) + 0.45;
      for (const sg of [1, -1]) {
        const sx = p.x + rx * s * sg, sz = p.z + rz * s * sg;
        if (!this.collides(sx, sz, R) && Math.random() < 0.5) this.hideSpots.push({ x: sx, z: sz, face: 0, kind: p.type, good: 1, prop: p.idx });
      }
    }
  }
}

// =====================================================================
//  MAZE (asal)
// =====================================================================
class MazeMap extends GameMap {
  constructor(seed, n) {
    super();
    n = Math.max(7, n | 1);            // ganjil supaya ada sel tengah
    this.theme = 'maze'; this.dark = true;
    this.seed = seed; this.n = n; this.rng = mulberry32(seed);
    this.setup(2 * n + 1, BLOCK, WALL_H);
    this.cellSize = 2 * BLOCK;
    this.carve(); this.addLoops();
    const m = this.m = (n - 1) / 2;
    this.makePlaza(m);
    this.ensureCells();
    const corners = [[0, 0], [n - 1, n - 1], [n - 1, 0], [0, n - 1]];
    this.spawnCells = { seeker: [m, m], hiders: corners };
    this.ibu = this.cellCenter(m, m);
    // tiang di tengah plaza (pepejal)
    this.tiang = this.addProp('tiang', this.ibu[0], this.ibu[1], 0);
    this.placeProps();
    this.spawnSeeker = this.ibu;
    this.spawnSeekers = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) this.spawnSeekers.push(this.cellCenter(m + dx, m + dz));
    this.spawnHiders = corners.map(c => this.cellCenter(c[0], c[1]));
    // tengah sisi juga (untuk pasukan besar / bebas semula)
    this.spawnHiders.push(this.cellCenter(m, 0), this.cellCenter(n - 1, m), this.cellCenter(m, n - 1), this.cellCenter(0, m));
    this.exploreTargets = [];
    const spotAt = new Map();
    for (const s of this.hideSpots) { const k = s.cell.join(); if (!spotAt.has(k)) spotAt.set(k, s); }
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      if (this.inPlaza(cx, cz)) continue;
      const [x, z] = this.cellCenter(cx, cz);
      this.exploreTargets.push({ x, z, key: cx + ',' + cz, spot: spotAt.get(cx + ',' + cz) || null });
    }
  }
  inPlaza(cx, cz) { return Math.abs(cx - this.m) <= 1 && Math.abs(cz - this.m) <= 1; }
  // plaza 3x3 sel di tengah, satu pintu di tengah setiap sisi
  makePlaza(m) {
    const a = 2 * (m - 1) + 1, b = 2 * (m + 1) + 1, c = 2 * m + 1;
    for (let z = a; z <= b; z++) for (let x = a; x <= b; x++) this.blocks[this.bi(x, z)] = 0;
    for (let i = a - 1; i <= b + 1; i++) {
      for (const [x, z] of [[i, a - 1], [i, b + 1], [a - 1, i], [b + 1, i]]) this.blocks[this.bi(x, z)] = 1;
    }
    for (const [x, z] of [[c, a - 1], [c, b + 1], [a - 1, c], [b + 1, c]]) this.blocks[this.bi(x, z)] = 0;
    this.plazaBox = [(a) * BLOCK, (a) * BLOCK, (b + 1) * BLOCK, (b + 1) * BLOCK];
  }
  // pastikan semua sel boleh dicapai selepas plaza ditutup
  ensureCells() {
    const n = this.n, rng = this.rng;
    for (let pass = 0; pass < 400; pass++) {
      const { dist } = this.bfsFrom(this.m, this.m);
      const bad = [];
      for (let i = 0; i < n * n; i++) if (dist[i] < 0) bad.push(i);
      if (!bad.length) return;
      // buka dinding antara sel tak tercapai dan jiran tercapai (bukan dinding plaza)
      let opened = false;
      for (const k of bad.sort(() => rng() - 0.5)) {
        const x = k % n, z = (k / n) | 0;
        for (const [dx, dz] of DIRS) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= n || nz >= n || dist[nz * n + nx] < 0) continue;
          if (this.inPlaza(nx, nz) || this.inPlaza(x, z)) continue;
          this.blocks[this.bi(2 * x + 1 + dx, 2 * z + 1 + dz)] = 0; opened = true; break;
        }
        if (opened) break;
      }
      if (!opened) return;
    }
  }
  carve() {
    const n = this.n, rng = this.rng;
    const seen = new Uint8Array(n * n);
    const st = [[Math.floor(rng() * n), Math.floor(rng() * n)]];
    seen[st[0][1] * n + st[0][0]] = 1;
    this.blocks[this.bi(2 * st[0][0] + 1, 2 * st[0][1] + 1)] = 0;
    while (st.length) {
      const [cx, cz] = st[st.length - 1];
      const opts = [];
      for (const [dx, dz] of DIRS) { const nx = cx + dx, nz = cz + dz; if (nx >= 0 && nz >= 0 && nx < n && nz < n && !seen[nz * n + nx]) opts.push([dx, dz]); }
      if (!opts.length) { st.pop(); continue; }
      const [dx, dz] = opts[Math.floor(rng() * opts.length)];
      const nx = cx + dx, nz = cz + dz;
      seen[nz * n + nx] = 1;
      this.blocks[this.bi(2 * cx + 1 + dx, 2 * cz + 1 + dz)] = 0;
      this.blocks[this.bi(2 * nx + 1, 2 * nz + 1)] = 0;
      st.push([nx, nz]);
    }
  }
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
  cellCenter(cx, cz) { return [(2 * cx + 1.5) * BLOCK, (2 * cz + 1.5) * BLOCK]; }
  cellOf(x, z) { return [clamp(Math.floor((x / BLOCK - 1) / 2 + 0.25), 0, this.n - 1), clamp(Math.floor((z / BLOCK - 1) / 2 + 0.25), 0, this.n - 1)]; }
  openDirs(cx, cz) { const out = []; for (const [dx, dz] of DIRS) if (!this.isWallBlock(2 * cx + 1 + dx, 2 * cz + 1 + dz)) out.push([dx, dz]); return out; }
  isSpawnCell(cx, cz) {
    const s = this.spawnCells, n = this.n, m = this.m;
    if (Math.abs(cx - s.seeker[0]) <= 2 && Math.abs(cz - s.seeker[1]) <= 2) return true;   // plaza & pintu masuk
    if ((cx === m && (cz === 0 || cz === n - 1)) || (cz === m && (cx === 0 || cx === n - 1))) return true;
    return s.hiders.some(h => h[0] === cx && h[1] === cz);
  }
  placeProps() {
    const n = this.n, rng = this.rng;
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      if (this.isSpawnCell(cx, cz)) continue;
      const open = this.openDirs(cx, cz);
      const [x, z] = this.cellCenter(cx, cz);
      if (open.length === 1) {
        if (rng() > (n < 8 ? 1 : 0.85)) continue;
        const [dx, dz] = open[0];
        const r = rng();
        const rot = dx === 1 ? 1 : dx === -1 ? 3 : dz === 1 ? 0 : 2; // depan menghadap bukaan
        const type = r < 0.45 ? 'crate' : r < 0.7 ? 'stack' : 'cupboard';
        const p = this.addProp(type, x - dx * 0.1, z - dz * 0.1, type === 'cupboard' ? rot : 0);
        if (type === 'cupboard') { const [fx, fz] = this.frontPoint(p); this.hideSpots.push({ x: fx, z: fz, face: 0, cell: [cx, cz], kind: 'cupboard', good: 3, prop: p.idx, cont: true }); }
        else this.hideSpots.push({ x: x - dx * 1.1, z: z - dz * 1.1, face: Math.atan2(-dx, -dz), cell: [cx, cz], kind: type, good: 3, deadEnd: true });
        continue;
      }
      if (rng() > (n < 8 ? 0.45 : 0.2)) continue;
      const closed = DIRS.filter(([dx, dz]) => !open.some(o => o[0] === dx && o[1] === dz));
      if (!closed.length) continue;
      const [wx, wz] = closed[Math.floor(rng() * closed.length)];
      const side = (rng() - 0.5) * 1.2;
      const tx = -wz, tz = wx;
      const r = rng();
      if (r < 0.45) {
        const p = this.addProp('crate', x + wx * 0.85 + tx * side, z + wz * 0.85 + tz * side, 0);
        const s = side >= 0 ? -1 : 1;
        this.hideSpots.push({ x: p.x + tx * s * 1.0, z: p.z + tz * s * 1.0, face: Math.atan2(wx, wz), cell: [cx, cz], kind: 'crate', good: 1 });
      } else if (r < 0.8) {
        const b = this.addProp('barrel', x + wx * 1.0 + tx * side, z + wz * 1.0 + tz * side, 0);
        const s2 = side >= 0 ? 1 : -1;
        this.hideSpots.push({ x: b.x + tx * s2 * 0.85, z: b.z + tz * s2 * 0.85, face: Math.atan2(wx, wz), cell: [cx, cz], kind: 'barrel', good: 1 });
        if (rng() < 0.6) this.addProp('barrel', x + wx * 1.0 + tx * (side - Math.sign(side || 1) * 0.95), z + wz * 1.0 + tz * (side - Math.sign(side || 1) * 0.95), 0);
      } else {
        // almari berpintu menghadap ke tengah lorong
        const rot = wx === 1 ? 3 : wx === -1 ? 1 : wz === 1 ? 2 : 0;
        const c = this.addProp('cupboard', x + wx * 1.1, z + wz * 1.1, rot);
        const [fx, fz] = this.frontPoint(c);
        this.hideSpots.push({ x: fx, z: fz, face: 0, cell: [cx, cz], kind: 'cupboard', good: 3, prop: c.idx, cont: true });
      }
    }
  }
  // ---- laluan ----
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
  cellPath(from, to) {
    const n = this.n, { prev, dist } = this.bfsFrom(from[0], from[1]);
    let k = to[1] * n + to[0];
    if (dist[k] < 0) return [];
    const out = [];
    while (k >= 0 && k !== from[1] * n + from[0]) { out.push([k % n, (k / n) | 0]); k = prev[k]; }
    return out.reverse();
  }
  distField(x, z) {
    const { dist } = this.bfsFrom(...this.cellOf(x, z)), n = this.n, cs = this.cellSize;
    return (px, pz) => { const [cx, cz] = this.cellOf(px, pz); const d = dist[cz * n + cx]; return d < 0 ? -1 : d * cs; };
  }
  // laluan titik demi titik; untuk lorong buntu, pusing di tepi barang ke belakangnya
  route(fx, fz, target, sg) {
    const from = this.cellOf(fx, fz), to = this.cellOf(target.x, target.z);
    const pts = this.cellPath(from, to).map(c => this.cellCenter(c[0], c[1]));
    const spot = target.spot;
    if (spot && spot.deadEnd) {
      if (pts.length) pts.pop();
      const [cx, cz] = this.cellCenter(to[0], to[1]);
      const od = this.openDirs(to[0], to[1]);
      if (od.length === 1) {
        const [ox, oz] = od[0], qx = -oz * sg, qz = ox * sg;
        if (!(from[0] === to[0] && from[1] === to[1])) pts.push([cx + ox * 0.95 + qx * 1.12, cz + oz * 0.95 + qz * 1.12]);
        pts.push([cx - ox * 0.75 + qx * 1.12, cz - oz * 0.75 + qz * 1.12]);
      }
    } else if (pts.length && spot && spot.cont) pts.pop();
    pts.push([target.x, target.z]);
    return pts;
  }
}

// =====================================================================
//  MAP BILIK & LUAR (blok 1 meter)
// =====================================================================
const FLOORS = {
  kayu: 0xC8925A, jubin: 0xE7E2D6, biru: 0x9EC3E6, hijau: 0xB7D9A8, kelabu: 0xBFC4CC, krim: 0xEED9B0,
  rumput: 0x7CBF5A, pasir: 0xE8D08A, tanah: 0xB08A5A, merah: 0xD9A08C,
};
const THEMES = {
  rumah:   { wallH: 2.8, wall: 0xF3E6CF, roomMin: 6, roomMax: 9, types: ['tamu', 'dapur', 'tidur', 'tidur', 'mandi', 'stor', 'tidur', 'makan', 'tidur'] },
  sekolah: { wallH: 3.0, wall: 0xDDEBD6, roomMin: 8, roomMax: 11, types: ['kelas', 'kelas', 'tandas', 'kantin', 'perpus', 'kelas', 'kelas', 'stor', 'kelas'] },
  pasar:   { wallH: 3.4, wall: 0xE8EEF4, roomMin: 12, roomMax: 15, types: ['jualan', 'jualan', 'stor', 'sejuk', 'jualan', 'jualan'] },
  kampung: { wallH: 2.6, wall: 0x8A5A34, outdoor: true },
  taman:   { wallH: 2.4, wall: 0xA0A0A0, outdoor: true },
};
const ROOM_FLOOR = { tamu: 'kayu', tidur: 'krim', dapur: 'jubin', makan: 'kayu', mandi: 'biru', stor: 'kelabu', kelas: 'krim', tandas: 'biru', kantin: 'jubin', perpus: 'kayu', jualan: 'jubin', sejuk: 'biru', luar: 'rumput', rumahkayu: 'kayu' };
const ROOM_NAME = { tamu: 'Ruang tamu', tidur: 'Bilik tidur', dapur: 'Dapur', makan: 'Ruang makan', mandi: 'Bilik air', stor: 'Stor', kelas: 'Kelas', tandas: 'Tandas', kantin: 'Kantin', perpus: 'Perpustakaan', jualan: 'Bahagian jualan', sejuk: 'Bahagian sejuk beku', luar: 'Kawasan luar', rumahkayu: 'Rumah kayu' };

class BlockMap extends GameMap {
  constructor(theme, seed, size) {
    super();
    this.theme = theme; this.dark = false; this.seed = seed; this.rng = mulberry32(seed);
    const T = this.T = THEMES[theme];
    this.rooms = []; this.doorZones = [];
    if (T.outdoor) this.genOutdoor(size); else this.genRooms(size);
    this.cellSize = 3;
    this.buildNav();
    this.ensureConnected();
    for (const p of this.props) if (!p.removed) this.addSpotsFor(p);
    // sasaran jelajah bot: tengah bilik + depan kontena + tempat sorok
    this.exploreTargets = [];
    for (const r of this.rooms) { const [x, z] = this.freeNear(r.cx, r.cz, R_PLAYER); this.exploreTargets.push({ x, z, key: 'r' + r.id, spot: null }); }
    this.hideSpots.forEach((s, i) => this.exploreTargets.push({ x: s.x, z: s.z, key: 's' + i, spot: s }));
  }

  carve(x0, z0, x1, z1, v) { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x >= 0 && z >= 0 && x < this.G && z < this.G) this.blocks[this.bi(x, z)] = v; }
  paint(x0, z0, x1, z1, col) { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x >= 0 && z >= 0 && x < this.G && z < this.G) this.floor[this.bi(x, z)] = col; }

  // ---------- bilik bersambung (rumah / sekolah / pasar raya) ----------
  genRooms(size) {
    const T = this.T, rng = this.rng;
    const div = this.theme === 'pasar' ? 9 : 5;
    const rs = clamp(Math.round(size / div) + 1, 2, this.theme === 'pasar' ? 4 : 7);
    const ws = [], hs = [];
    for (let i = 0; i < rs; i++) { ws.push(T.roomMin + Math.floor(rng() * (T.roomMax - T.roomMin + 1))); hs.push(T.roomMin + Math.floor(rng() * (T.roomMax - T.roomMin + 1))); }
    const G = Math.max(ws.reduce((a, b) => a + b, 0), hs.reduce((a, b) => a + b, 0)) + rs + 1;
    this.setup(G, 1, T.wallH);
    this.rs = rs;
    const xs = [1], zs = [1];
    for (let i = 1; i < rs; i++) { xs.push(xs[i - 1] + ws[i - 1] + 1); zs.push(zs[i - 1] + hs[i - 1] + 1); }
    // jenis bilik
    let types = T.types.slice();
    while (types.length < rs * rs) types = types.concat(T.types);
    types = types.slice(0, rs * rs);
    for (let i = types.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [types[i], types[j]] = [types[j], types[i]]; }
    const grid = [];
    for (let j = 0; j < rs; j++) for (let i = 0; i < rs; i++) {
      const r = { id: this.rooms.length, i, j, x0: xs[i], z0: zs[j], x1: xs[i] + ws[i] - 1, z1: zs[j] + hs[j] - 1, type: types[j * rs + i] };
      r.cx = (r.x0 + r.x1 + 1) / 2; r.cz = (r.z0 + r.z1 + 1) / 2;
      this.carve(r.x0, r.z0, r.x1, r.z1, 0);
      this.paint(r.x0, r.z0, r.x1, r.z1, FLOORS[ROOM_FLOOR[r.type]] || FLOORS.kayu);
      this.rooms.push(r); grid.push(r);
    }
    // pintu: pokok rentang + sambungan tambahan (bilik bersambung-sambung)
    const at = (i, j) => grid[j * rs + i];
    const linked = new Set();
    const link = (a, b) => {
      const key = Math.min(a.id, b.id) + '-' + Math.max(a.id, b.id);
      if (linked.has(key)) return; linked.add(key);
      const dw = this.theme === 'pasar' ? 3 : 2;
      if (a.j === b.j) {
        const L = a.i < b.i ? a : b, R = a.i < b.i ? b : a, wx = L.x1 + 1;
        const z0 = Math.max(L.z0, R.z0) + 1, z1 = Math.min(L.z1, R.z1) - dw;
        const dz = z0 + Math.floor(rng() * Math.max(1, z1 - z0 + 1));
        this.carve(wx, dz, wx, dz + dw - 1, 0); this.paint(wx, dz, wx, dz + dw - 1, FLOORS.kayu);
        this.doorZones.push([wx - 1.6, dz - 0.3, wx + 2.6, dz + dw + 0.3]);
      } else {
        const T2 = a.j < b.j ? a : b, Bt = a.j < b.j ? b : a, wz = T2.z1 + 1;
        const x0 = Math.max(T2.x0, Bt.x0) + 1, x1 = Math.min(T2.x1, Bt.x1) - dw;
        const dx = x0 + Math.floor(rng() * Math.max(1, x1 - x0 + 1));
        this.carve(dx, wz, dx + dw - 1, wz, 0); this.paint(dx, wz, dx + dw - 1, wz, FLOORS.kayu);
        this.doorZones.push([dx - 0.3, wz - 1.6, dx + dw + 0.3, wz + 2.6]);
      }
    };
    const seen = new Set([0]), st = [grid[0]];
    while (st.length) {
      const r = st[st.length - 1];
      const nb = DIRS.map(([dx, dz]) => [r.i + dx, r.j + dz]).filter(([i, j]) => i >= 0 && j >= 0 && i < rs && j < rs && !seen.has(j * rs + i));
      if (!nb.length) { st.pop(); continue; }
      const [i, j] = nb[Math.floor(rng() * nb.length)];
      const n2 = at(i, j); seen.add(n2.id); link(r, n2); st.push(n2);
    }
    for (const r of grid) for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const i = r.i + dx, j = r.j + dz;
      if (i < rs && j < rs && rng() < 0.4) link(r, at(i, j));
    }
    // spawn
    const mid = at(Math.floor(rs / 2), Math.floor(rs / 2));
    this.spawnSeeker = [mid.cx, mid.cz];
    this.spawnRooms = new Set([mid.id]);
    const corners = [at(0, 0), at(rs - 1, rs - 1), at(rs - 1, 0), at(0, rs - 1)];
    this.spawnHiders = corners.map(r => [r.cx, r.cz]);
    // perabot
    for (const r of this.rooms) this.furnish(r);
  }

  // ---------- kawasan luar (kampung / taman) ----------
  genOutdoor(size) {
    const rng = this.rng;
    const L = clamp(Math.round(14 + size * 2.2), 20, 80);
    const G = L + 2;
    this.setup(G, 1, this.T.wallH);
    this.carve(1, 1, G - 2, G - 2, 0);
    // pagar keliling
    for (let i = 0; i < G; i++) { this.blocks[this.bi(i, 0)] = 2; this.blocks[this.bi(i, G - 1)] = 2; this.blocks[this.bi(0, i)] = 2; this.blocks[this.bi(G - 1, i)] = 2; }
    this.paint(0, 0, G - 1, G - 1, this.theme === 'taman' ? FLOORS.rumput : FLOORS.rumput);
    const area = { id: 0, x0: 1, z0: 1, x1: G - 2, z1: G - 2, type: 'luar', cx: G / 2, cz: G / 2 };
    this.rooms.push(area);
    this.spawnSeeker = [G / 2, G / 2];
    this.spawnHiders = [[3, 3], [G - 3, G - 3], [G - 3, 3], [3, G - 3]];
    this.spawnRooms = new Set();
    // zon spawn: jangan letak barang
    this.doorZones.push([G / 2 - 2, G / 2 - 2, G / 2 + 2, G / 2 + 2]);
    for (const [x, z] of this.spawnHiders) this.doorZones.push([x - 2, z - 2, x + 2, z + 2]);
    if (this.theme === 'kampung') {
      // rumah kayu kecil
      const nh = clamp(Math.round(L / 16), 1, 6);
      for (let h = 0, tries = 0; h < nh && tries < 80; tries++) {
        const w = 7 + Math.floor(rng() * 3), d = 6 + Math.floor(rng() * 2);
        const x0 = 3 + Math.floor(rng() * (G - w - 6)), z0 = 3 + Math.floor(rng() * (G - d - 6));
        if (this.overlapsZone(x0 - 1, z0 - 1, x0 + w + 1, z0 + d + 1) || this.rooms.some(r => r.type === 'rumahkayu' && !(x0 > r.x1 + 3 || x0 + w < r.x0 - 3 || z0 > r.z1 + 3 || z0 + d < r.z0 - 3))) continue;
        this.carve(x0, z0, x0 + w - 1, z0 + d - 1, 1);
        const r = { id: this.rooms.length, x0: x0 + 1, z0: z0 + 1, x1: x0 + w - 2, z1: z0 + d - 2, type: 'rumahkayu' };
        r.cx = (r.x0 + r.x1 + 1) / 2; r.cz = (r.z0 + r.z1 + 1) / 2;
        this.carve(r.x0, r.z0, r.x1, r.z1, 0);
        this.paint(r.x0, r.z0, r.x1, r.z1, FLOORS.kayu);
        // pintu
        const side = Math.floor(rng() * 4);
        if (side < 2) { const dx = r.x0 + 1 + Math.floor(rng() * (r.x1 - r.x0 - 2)); const wz = side ? z0 + d - 1 : z0; this.carve(dx, wz, dx + 1, wz, 0); this.paint(dx, wz, dx + 1, wz, FLOORS.kayu); this.doorZones.push([dx - 0.3, wz - 1.6, dx + 2.3, wz + 2.6]); }
        else { const dz = r.z0 + 1 + Math.floor(rng() * (r.z1 - r.z0 - 2)); const wx = side === 3 ? x0 + w - 1 : x0; this.carve(wx, dz, wx, dz + 1, 0); this.paint(wx, dz, wx, dz + 1, FLOORS.kayu); this.doorZones.push([wx - 1.6, dz - 0.3, wx + 2.6, dz + 2.3]); }
        this.rooms.push(r);
        this.doorZones.push([x0 - 0.8, z0 - 0.8, x0 + w + 0.8, z0 + d + 0.8, 'house', r.id]);
        h++;
      }
      for (const r of this.rooms) if (r.type === 'rumahkayu') this.furnishList(r, [['katil', 1, 'wall'], ['almari', 1, 'wall'], ['meja', 1, 'center'], ['kotakbesar', 1, 'wall']]);
      const n = Math.round(L * L / 45);
      this.scatter(area, [['pokok', 0.3], ['semak', 0.22], ['tongair', 0.12], ['reban', 0.08], ['kereta', 0.06], ['kayu', 0.12], ['crate', 0.1]], n);
    } else {
      // taman permainan: kotak pasir di tengah
      this.paint(Math.floor(G / 2) - 3, Math.floor(G / 2) - 3, Math.floor(G / 2) + 3, Math.floor(G / 2) + 3, FLOORS.pasir);
      const n = Math.round(L * L / 50);
      this.scatter(area, [['pokok', 0.25], ['semak', 0.22], ['gelongsor', 0.1], ['terowong', 0.12], ['rumahmainan', 0.08], ['bangku', 0.13], ['buaian', 0.05], ['tongair', 0.05]], n);
    }
  }
  overlapsZone(x0, z0, x1, z1, ignoreHouse) {
    return this.doorZones.some(zn => !(x1 <= zn[0] || x0 >= zn[2] || z1 <= zn[1] || z0 >= zn[3]) && !(ignoreHouse != null && zn[4] === 'house' && zn[5] === ignoreHouse));
  }
  scatter(area, table, n) {
    const rng = this.rng, total = table.reduce((a, t) => a + t[1], 0);
    for (let i = 0, made = 0; i < n * 6 && made < n; i++) {
      let r = rng() * total, type = table[0][0];
      for (const [t, w] of table) { if ((r -= w) <= 0) { type = t; break; } }
      if (this.tryPlace(area, type, 'free', -1)) made++;
    }
  }

  // ---------- letak perabot ----------
  fits(room, x, z, hx, hz, gap, houseId) {
    if (x - hx < room.x0 - 0.001 || x + hx > room.x1 + 1.001 || z - hz < room.z0 - 0.001 || z + hz > room.z1 + 1.001) return false;
    if (this.overlapsZone(x - hx, z - hz, x + hx, z + hz, houseId)) return false;
    for (const p of this.propsNear(x, z, 5)) {
      if (Math.abs(p.x - x) < p.hx + hx + gap && Math.abs(p.z - z) < p.hz + hz + gap) return false;
    }
    // jangan bertindih dinding
    for (let bz = Math.floor(z - hz); bz <= Math.floor(z + hz - 0.01); bz++) for (let bx = Math.floor(x - hx); bx <= Math.floor(x + hx - 0.01); bx++) if (this.blockAt(bx, bz) !== 0) return false;
    return true;
  }
  tryPlace(room, type, mode, rotWant, gap) {
    const def = PROPDEF[type], rng = this.rng;
    gap = gap == null ? 0.5 : gap;
    const houseId = room.type === 'rumahkayu' ? room.id : null;
    for (let a = 0; a < 30; a++) {
      let rot, x, z;
      if (mode === 'wall') {
        const side = Math.floor(rng() * 4);
        rot = [0, 2, 1, 3][side]; // utara: depan +z, selatan: depan -z, barat: depan +x, timur: depan -x
        const sw = rot % 2, hx = (sw ? def.d : def.w) / 2, hz = (sw ? def.w : def.d) / 2;
        if (side === 0) { z = room.z0 + hz + 0.02; x = room.x0 + hx + rng() * Math.max(0, room.x1 + 1 - room.x0 - 2 * hx); }
        else if (side === 1) { z = room.z1 + 1 - hz - 0.02; x = room.x0 + hx + rng() * Math.max(0, room.x1 + 1 - room.x0 - 2 * hx); }
        else if (side === 2) { x = room.x0 + hx + 0.02; z = room.z0 + hz + rng() * Math.max(0, room.z1 + 1 - room.z0 - 2 * hz); }
        else { x = room.x1 + 1 - hx - 0.02; z = room.z0 + hz + rng() * Math.max(0, room.z1 + 1 - room.z0 - 2 * hz); }
        if (!this.fits(room, x, z, hx, hz, gap, houseId)) continue;
      } else {
        rot = rotWant >= 0 ? rotWant : Math.floor(rng() * 4);
        const sw = rot % 2, hx = (sw ? def.d : def.w) / 2, hz = (sw ? def.w : def.d) / 2;
        const m = mode === 'center' ? 1.3 : 0.6;
        x = room.x0 + m + hx + rng() * Math.max(0, room.x1 + 1 - room.x0 - 2 * (m + hx));
        z = room.z0 + m + hz + rng() * Math.max(0, room.z1 + 1 - room.z0 - 2 * (m + hz));
        if (!this.fits(room, x, z, hx, hz, mode === 'free' ? 1.1 : gap, houseId)) continue;
      }
      const p = this.addProp(type, x, z, rot, { room: room.id });
      if (type === 'pokok') { p.nolos = false; }
      return p;
    }
    return null;
  }
  furnishList(room, list) {
    for (const [type, n, mode, rot, gap] of list) for (let i = 0; i < n; i++) this.tryPlace(room, type, mode, rot == null ? -1 : rot, gap);
  }
  furnish(r) {
    const rng = this.rng, w = r.x1 - r.x0 + 1, d = r.z1 - r.z0 + 1;
    const few = (a, b) => a + Math.floor(rng() * (b - a + 1));
    switch (r.type) {
      case 'tidur': this.furnishList(r, [['katil', 1, 'wall'], ['almari', few(1, 2), 'wall'], ['solek', 1, 'wall'], ['kotakbesar', few(0, 1), 'wall'], ['pasu', 1, 'wall']]); break;
      case 'tamu': this.furnishList(r, [['tv', 1, 'wall'], ['sofa', few(1, 2), 'center'], ['meja', 1, 'center'], ['rak', few(1, 2), 'wall'], ['pasu', 2, 'wall'], ['almari', 1, 'wall']]); break;
      case 'dapur': this.furnishList(r, [['kabinet', few(2, 3), 'wall'], ['peti', 1, 'wall'], ['meja', 1, 'center'], ['tongair', 1, 'wall']]); break;
      case 'makan': this.furnishList(r, [['meja', few(1, 2), 'center'], ['almari', 1, 'wall'], ['rak', 1, 'wall'], ['pasu', 1, 'wall']]); break;
      case 'mandi': this.furnishList(r, [['tab', 1, 'wall'], ['kabinet', 1, 'wall'], ['pasu', 1, 'wall']]); break;
      case 'stor': this.furnishList(r, [['kotakbesar', few(2, 4), 'free'], ['palet', few(1, 2), 'wall'], ['rak', 1, 'wall'], ['crate', few(1, 3), 'free'], ['almari', 1, 'wall']]); break;
      case 'kelas': {
        this.furnishList(r, [['papan', 1, 'wall', -1, 0.2], ['mejaguru', 1, 'center'], ['loker', few(3, 5), 'wall', -1, 0.0]]);
        // meja murid berbaris
        for (let z = r.z0 + 2.2; z < r.z1 - 0.8; z += 1.6) for (let x = r.x0 + 1.8; x < r.x1 - 0.6; x += 1.8) {
          if (rng() < 0.15) continue;
          if (this.fits(r, x, z, 0.35, 0.25, 0.35)) this.addProp('mejamurid', x, z, 0, { room: r.id });
        }
        break;
      }
      case 'tandas': {
        // deretan tandas sepanjang satu dinding
        const n = Math.max(2, Math.floor((w - 1) / 1.2));
        const top = rng() < 0.5;
        for (let i = 0; i < n; i++) {
          const x = r.x0 + 0.6 + i * 1.15, z = top ? r.z0 + 0.67 : r.z1 + 1 - 0.67;
          if (this.fits(r, x, z, 0.55, 0.65, -0.02)) this.addProp('tandas', x, z, top ? 0 : 2, { room: r.id });
        }
        this.furnishList(r, [['loker', 2, 'wall', -1, 0], ['pasu', 1, 'wall']]);
        break;
      }
      case 'kantin': this.furnishList(r, [['kaunter', 1, 'wall'], ['mejapanjang', few(2, 4), 'center', rng() < 0.5 ? 0 : 1], ['tongair', 1, 'wall'], ['peti', 1, 'wall']]); break;
      case 'perpus': this.furnishList(r, [['rak', few(4, 7), 'wall', -1, 0.1], ['rak', few(1, 3), 'center'], ['meja', few(1, 2), 'center'], ['pasu', 1, 'wall']]); break;
      case 'jualan': {
        for (let z = r.z0 + 2.4; z < r.z1 - 1.5; z += 3.4) {
          let x = r.x0 + 2.2;
          while (x + 2 < r.x1 - 1) { if (this.fits(r, x + 2, z, 2, 0.45, 0.2)) this.addProp('rakbarang', x + 2, z, 0, { room: r.id }); x += 4 + (rng() < 0.35 ? 2.2 : 0); }
        }
        this.furnishList(r, [['juruwang', few(1, 2), 'wall'], ['troli', few(2, 4), 'free'], ['palet', 1, 'wall']]);
        break;
      }
      case 'sejuk': this.furnishList(r, [['freezer', few(3, 5), 'center'], ['peti', few(2, 4), 'wall', -1, 0.05], ['troli', 2, 'free'], ['juruwang', 1, 'wall']]); break;
    }
    if (this.theme === 'pasar' && r.type === 'stor') this.furnishList(r, [['palet', few(3, 5), 'free'], ['kotakbesar', few(3, 5), 'free']]);
  }

  // ---------- navigasi (grid blok) ----------
  buildNav() {
    const G = this.G, nav = this.nav = new Uint8Array(G * G);
    for (let bz = 0; bz < G; bz++) for (let bx = 0; bx < G; bx++) {
      if (this.blockAt(bx, bz) > 0) { nav[this.bi(bx, bz)] = 1; continue; }
      if (this.collides(bx + 0.5, bz + 0.5, 0.3)) nav[this.bi(bx, bz)] = 1;
    }
  }
  nodeAt(x, z) {
    const G = this.G;
    let bx = clamp(Math.floor(x), 0, G - 1), bz = clamp(Math.floor(z), 0, G - 1);
    if (!this.nav[this.bi(bx, bz)]) return this.bi(bx, bz);
    for (let r = 1; r < 6; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const x2 = bx + i, z2 = bz + j;
      if (x2 >= 0 && z2 >= 0 && x2 < G && z2 < G && !this.nav[this.bi(x2, z2)]) return this.bi(x2, z2);
    }
    return this.bi(bx, bz);
  }
  bfs(start) {
    const G = this.G, dist = new Int32Array(G * G).fill(-1), prev = new Int32Array(G * G).fill(-1);
    const q = [start]; dist[start] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % G, z = (c / G) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= G || nz >= G) continue;
        const k = nz * G + nx;
        if (dist[k] >= 0 || this.nav[k]) continue;
        if (dx && dz && (this.nav[z * G + nx] || this.nav[nz * G + x])) continue;
        dist[k] = dist[c] + 1; prev[k] = c; q.push(k);
      }
    }
    return { dist, prev };
  }
  ensureConnected() {
    // buang barang yang menyekat bilik sehingga semua bilik boleh dicapai
    for (let pass = 0; pass < 40; pass++) {
      const start = this.nodeAt(this.spawnSeeker[0], this.spawnSeeker[1]);
      const { dist } = this.bfs(start);
      const bad = this.rooms.find(r => dist[this.nodeAt(r.cx, r.cz)] < 0) || null;
      const badSpawn = this.spawnHiders.find(([x, z]) => dist[this.nodeAt(x, z)] < 0);
      if (!bad && !badSpawn) break;
      const room = bad || this.rooms.find(r => badSpawn[0] >= r.x0 && badSpawn[0] <= r.x1 + 1 && badSpawn[1] >= r.z0 && badSpawn[1] <= r.z1 + 1) || this.rooms[0];
      const list = this.props.filter(p => !p.removed && p.room === room.id);
      const victim = list.length ? list[list.length - 1] : this.props.filter(p => !p.removed).pop();
      if (!victim) break;
      this.removeProp(victim);
      this.buildNav();
    }
  }
  distField(x, z) {
    const { dist } = this.bfs(this.nodeAt(x, z)), G = this.G;
    return (px, pz) => { const d = dist[this.nodeAt(px, pz)]; return d < 0 ? -1 : d; };
  }
  route(fx, fz, target) {
    const G = this.G, start = this.nodeAt(fx, fz), goal = this.nodeAt(target.x, target.z);
    const { prev, dist } = this.bfs(start);
    const pts = [];
    if (dist[goal] >= 0) {
      let k = goal; const raw = [];
      while (k >= 0 && k !== start) { raw.push(k); k = prev[k]; }
      raw.reverse();
      // buang titik segaris
      let lastD = null;
      for (let i = 0; i < raw.length; i++) {
        const c = raw[i], nx = i + 1 < raw.length ? raw[i + 1] : -1;
        const d = nx >= 0 ? (nx - c) : null;
        if (d !== null && d === lastD && i !== raw.length - 1) { lastD = d; continue; }
        lastD = d;
        pts.push([c % G + 0.5, ((c / G) | 0) + 0.5]);
      }
    }
    pts.push([target.x, target.z]);
    return pts;
  }
}
