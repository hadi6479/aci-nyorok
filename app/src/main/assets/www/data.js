'use strict';
// ---------------- Data karakter & pemalar ----------------

const CHARS = [
  { id: 'mira',   name: 'Mira',   color: '#FF7A59', power: 'radar',  pname: 'RADAR',  desc: 'Semua lawan di peta 5s',     sp: 90, si: 50 },
  { id: 'bayu',   name: 'Bayu',   color: '#6EC8FF', power: 'gema',   pname: 'GEMA',   desc: 'Lawan dalam 10 kotak',      sp: 60, si: 90 },
  { id: 'zek',    name: 'Zek',    color: '#C6F432', power: 'kompas', pname: 'KOMPAS', desc: 'Arah lawan terdekat',       sp: 70, si: 60 },
  { id: 'bot7',   name: 'Bot-7',  color: '#C79BFF', power: 'peta',   pname: 'PETA',   desc: 'Buka seluruh map 8s',       sp: 50, si: 80 },
  { id: 'lala',   name: 'Lala',   color: '#FFD15C', power: 'jejak',  pname: 'JEJAK',  desc: 'Tapak kaki lawan',          sp: 75, si: 70 },
  { id: 'kancil', name: 'Kancil', color: '#7BE0B5', power: 'kabus',  pname: 'KABUS',  desc: 'Hilang dari radar lawan',   sp: 85, si: 55 },
];
const CHAR_BY_ID = Object.fromEntries(CHARS.map(c => [c.id, c]));

const POWER_TIME = { radar: 5, gema: 6, kompas: 6, peta: 8, jejak: 6, kabus: 12 };
const POWER_LABEL = {
  radar: 'RADAR aktif', gema: 'GEMA aktif', kompas: 'KOMPAS aktif',
  peta: 'PETA penuh', jejak: 'JEJAK lawan', kabus: 'KABUS: anda halimunan',
};
const POWER_COOLDOWN = 30;
const JERIT_COOLDOWN = 15;

const BLOCK = 3;          // saiz satu blok maze (meter)
const WALL_H = 3.2;       // tinggi dinding
const HIDE_TIME = 20;     // saat pencari tutup mata
const EYE_STAND = 1.55;
const EYE_CROUCH = 0.85;
const VIS_DIST = 30;      // jarak maksimum pencari boleh nampak
const VIS_HALF_FOV = 42 * Math.PI / 180;
const CATCH_SEEN = 0.3;   // saat dilihat sebelum dikira kalah
const R_PLAYER = 0.34;

const BOT_NAMES = ['Atan', 'Mei', 'Ravi', 'Siti', 'Ah Kau', 'Muthu', 'Ijat', 'Lina'];

function seekTimeFor(size) { return Math.round(60 + size * 6); }
function hideTimeFor(size) { return size <= 6 ? 10 : size <= 9 ? 15 : HIDE_TIME; }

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
