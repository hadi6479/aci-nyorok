'use strict';
// ---------------- Data karakter & pemalar ----------------

// Rupa karakter (rambut, kulit, baju) untuk model 3D manusia kartun
const CHARS = [
  { id: 'mira',   name: 'Mira',   color: '#FF7A59', power: 'radar',  pname: 'RADAR',  desc: 'Semua lawan di peta 5s',   sp: 90, si: 50,
    look: { skin: '#e9b997', hair: '#2a1a14', hairStyle: 'pony', shirt: '#ff7a59', pants: '#2d3a5a', tie: '#ffd15c', blush: 1, lashes: 1 } },
  { id: 'bayu',   name: 'Bayu',   color: '#6EC8FF', power: 'gema',   pname: 'GEMA',   desc: 'Lawan dalam 10 kotak',     sp: 60, si: 90,
    look: { skin: '#b97a52', hair: '#14110f', hairStyle: 'spiky', shirt: '#6ec8ff', jacket: '#1e5f8c', pants: '#2b2b33' } },
  { id: 'aisyah', name: 'Aisyah', color: '#C79BFF', power: 'peta',   pname: 'PETA',   desc: 'Buka seluruh map 8s',      sp: 50, si: 80,
    look: { skin: '#f0c9a8', hair: '#c7a6ff', hairStyle: 'tudung', shirt: '#7b5cd6', pants: '#3b2f5c', blush: 1, lashes: 1 } },
  { id: 'zek',    name: 'Zek',    color: '#C6F432', power: 'kompas', pname: 'KOMPAS', desc: 'Arah lawan terdekat',      sp: 70, si: 60,
    look: { skin: '#8d5a3b', hair: '#0f0c0a', hairStyle: 'cap', capColor: '#c6f432', shirt: '#2b2d42', stripe: '#c6f432', pants: '#4a4e69', shoe: '#c6f432' } },
  { id: 'lala',   name: 'Lala',   color: '#FFD15C', power: 'jejak',  pname: 'JEJAK',  desc: 'Tapak kaki lawan',         sp: 75, si: 70,
    look: { skin: '#f3d0b5', hair: '#8b4a2b', hairStyle: 'bob', shirt: '#ffd15c', pants: '#355070', blush: 1, lashes: 1 } },
  { id: 'kancil', name: 'Kancil', color: '#7BE0B5', power: 'kabus',  pname: 'KABUS',  desc: 'Hilang dari radar lawan',  sp: 85, si: 55,
    look: { skin: '#d39b72', hair: '#3a2416', hairStyle: 'short', shirt: '#7be0b5', jacket: '#2f6f57', pants: '#22333b' } },
];
const CHAR_BY_ID = Object.fromEntries(CHARS.map(c => [c.id, c]));
CHAR_BY_ID.bot7 = CHARS[2]; // id lama

const POWER_TIME = { radar: 5, gema: 6, kompas: 6, peta: 8, jejak: 6, kabus: 12 };
const POWER_LABEL = {
  radar: 'RADAR aktif', gema: 'GEMA aktif', kompas: 'KOMPAS aktif',
  peta: 'PETA penuh', jejak: 'JEJAK lawan', kabus: 'KABUS: anda halimunan',
};
const POWER_COOLDOWN = 30;
const JERIT_COOLDOWN = 15;

const BLOCK = 3;          // saiz satu blok maze (meter)
const WALL_H = 3.2;       // tinggi dinding
const EYE_STAND = 1.55;
const EYE_CROUCH = 0.85;
const VIS_DIST = 30;      // jarak maksimum pencari boleh nampak
const VIS_HALF_FOV = 42 * Math.PI / 180;
const CATCH_SEEN = 0.3;   // saat dilihat sebelum dikira kalah
const R_PLAYER = 0.34;

const BOT_NAMES = ['Atan', 'Mei', 'Ravi', 'Siti', 'Ah Kau', 'Muthu', 'Ijat', 'Lina', 'Danish', 'Ikhwan', 'Farah', 'Kumar', 'Amir', 'Nurul'];

// ---------- Peraturan 5v5 (boleh dilaras kemudian dari server) ----------
const RULES = {
  hideTime: 30,        // fasa sorok (saat)
  seekTime: 180,       // fasa cari (saat)
  ibuOpenAt: 45,       // Tiang Ibu dibuka selepas (saat fasa cari)
  safeHold: 3,         // tahan SELAMAT (saat)
  ibuRadius: 2.4,      // jarak dari tiang untuk SELAMAT (m)
  catchDist: 0.95,     // jarak sentuh untuk tangkap (m)
  glareRadius: 6,      // Pencari dalam jarak ini dari tiang...
  glareAfter: 8,       // ...selama ini (saat) akan silau
  glareTime: 3,        // tempoh silau (saat)
  interTime: 10,       // keputusan antara pusingan (saat)
  maxPerMatch: 600,    // had poin satu perlawanan
};
const PTS = { survive10: 5, safe: 40, free: 25, escape: 15, catch: 30, catchIbu: 35, catchHidden: 10, topSeeker: 50, teamWin: 30, lastHider: 30, roundWin: 20 };
const TEAM_NAME = { A: 'Pasukan A', B: 'Pasukan B' };
const TEAM_COL = { A: '#2FD3A8', B: '#FF6B8B' };
const MAP_SIZES = [['kecil', 'Kecil', 9], ['sederhana', 'Sederhana', 13], ['besar', 'Besar', 17]];
function safeNeed(n) { return Math.max(1, Math.round(n * 0.6)); }


// Penjana nombor rawak berbiji (sama di semua telefon)
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
function $(id) { return document.getElementById(id); }
