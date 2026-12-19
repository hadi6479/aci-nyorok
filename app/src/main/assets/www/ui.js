'use strict';
// ---------------- Skrin menu, lobi, kawalan sentuh & keputusan ----------------

const App = {
  mode: 'solo',            // solo | host | join  (peranan rangkaian)
  cfg: { play: localStorage.getItem('an_play') || 'solo5', conn: 'online', size: localStorage.getItem('an_size') || 'sederhana', diff: 'sederhana', fill: true },
  name: localStorage.getItem('an_name') || 'Pemain',
  char: CHAR_BY_ID[localStorage.getItem('an_char')] ? CHAR_BY_ID[localStorage.getItem('an_char')].id : 'mira',
  lobby: [],               // [{id,name,char,bot}]
  round: 0, seed: 0, firstHiders: 'A', lastSetup: null,
  screen: 's-home',
};
const PLAYS = [
  ['solo5', 'Solo 5v5', 'Anda + 9 bot · 2 pusingan'],
  ['sorok', 'Sorok dari Bot', 'Anda menyorok · bot mencari'],
  ['kawan', 'Bilik Kawan', 'Kod bilik atau Bluetooth'],
];
function maxHumans() { return App.cfg.play === 'rawak' ? 10 : App.cfg.conn === 'bt' ? 4 : 10; }
// pasukan: ahli geng yang sama sentiasa satu pasukan; selain itu berselang-seli
function assignTeams(list) {
  const out = list.map(p => ({ ...p }));
  if (!out.some(p => p.pc)) { out.forEach((p, i) => { p.team = i % 2 ? 'B' : 'A'; }); return out; }
  const groups = new Map();
  out.forEach((p, i) => { const k = p.pc || '_' + i; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); });
  const n = { A: 0, B: 0 };
  [...groups.values()].sort((a, b) => b.length - a.length).forEach(g => {
    let t = n.A <= n.B ? 'A' : 'B';
    if (n[t] + g.length > 5) t = t === 'A' ? 'B' : 'A';
    g.forEach(p => { if (n[t] >= 5) t = t === 'A' ? 'B' : 'A'; p.team = t; n[t]++; });
  });
  return out;
}
function sizeN() { return (MAP_SIZES.find(m => m[0] === App.cfg.size) || MAP_SIZES[1])[2]; }

const UI = {
  show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
    App.screen = id;
    if (id === 's-char') Preview.start(); else Preview.stop();
  },
  toast(text, ms) {
    const t = $('g-toast'); t.textContent = text; t.style.display = 'block';
    clearTimeout(this._tt); this._tt = setTimeout(() => { t.style.display = 'none'; }, ms || 2500);
  },

  // ---------- SETUP ----------
  renderSetup() {
    const c = App.cfg, kawan = c.play === 'kawan';
    $('modes').innerHTML = PLAYS.map(([k, l, s]) => `<button class="mode ${c.play === k ? 'on' : ''}" data-k="${k}"><b>${l}</b><small>${s}</small></button>`).join('');
    $('conns').className = 'seg two' + (kawan ? '' : ' off');
    $('lbl-conn').style.opacity = kawan ? 1 : 0.35;
    $('conns').innerHTML = [['online', 'Online · 10 orang'], ['bt', 'Bluetooth · 4 telefon']].map(([k, l]) => `<button class="${c.conn === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('');
    $('sizes').innerHTML = MAP_SIZES.map(([k, l, n]) => `<button class="${c.size === k ? 'on' : ''}" data-k="${k}">${l}<small>${n}×${n}</small></button>`).join('');
    $('diffs').innerHTML = [['mudah', 'Mudah'], ['sederhana', 'Sederhana'], ['susah', 'Susah']].map(([k, l]) => `<button class="${c.diff === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('');
    $('rules-card').innerHTML = `<b>Satu perlawanan ≈ 8 minit</b><span>Sorok ${RULES.hideTime}s · Cari ${RULES.seekTime / 60} minit · Tiang Ibu dibuka selepas ${RULES.ibuOpenAt}s</span><span>Tangkap = sentuh · 3 selamat di Tiang Ibu = penyorok menang</span>`;
    const what = c.play === 'solo5' ? 'Anda + 4 bot lawan 5 bot, 2 pusingan' : c.play === 'sorok' ? 'Anda + 4 bot menyorok, 5 bot mencari, 1 pusingan' : 'Sehingga ' + maxHumans() + ' orang (' + (c.conn === 'bt' ? 'Bluetooth' : 'Online') + '), bot boleh isi tempat kosong';
    $('setup-summary').textContent = what + ' · maze ' + MAP_SIZES.find(m => m[0] === c.size)[1].toLowerCase();
  },

  // ---------- KARAKTER ----------
  renderChar() {
    const c = CHAR_BY_ID[App.char] || CHARS[0];
    $('pv-tag').textContent = c.pname + ' · 30s'; $('pv-tag').style.color = c.color;
    $('cname').textContent = c.name; $('cskill').textContent = c.desc;
    $('bar-sp').style.width = c.sp + '%'; $('bar-sp').style.background = c.color;
    $('bar-si').style.width = c.si + '%'; $('bar-si').style.background = c.color;
    $('chars').innerHTML = CHARS.map(ch => `<button class="char" data-id="${ch.id}" style="border-color:${ch.id === App.char ? ch.color : ''}"><i class="cdot" style="background:${ch.look.hair};box-shadow:0 0 0 4px ${ch.look.shirt}"></i>${ch.name}</button>`).join('');
    $('name').value = App.name; $('name-count').textContent = App.name.length + '/12';
    $('b-char-go').textContent = App.mode === 'geng' ? 'SIMPAN' : App.mode === 'solo' ? 'MULA!' : App.mode === 'host' ? 'CIPTA BILIK' : 'SETERUSNYA';
    $('char-step').textContent = App.mode === 'join' ? 'Sertai bilik · pilih karakter' : 'Langkah 2 / 2';
    Preview.set(c);
  },

  // ---------- LOBI ----------
  renderLobby() {
    const host = App.mode === 'host';
    const max = maxHumans();
    $('lobby-kind').textContent = (Net.kind === 'bt' ? 'Bluetooth' : 'Online') + (host ? ' · Anda hos' : ' · Menunggu hos');
    $('lobby-code').textContent = Net.kind === 'online' ? (Net.code || '…') : '';
    $('lobby-code').style.display = Net.kind === 'online' ? 'block' : 'none';
    $('fill-wrap').style.display = host ? 'flex' : 'none';
    $('fill-bots').checked = App.cfg.fill;
    const teams = { A: [], B: [] };
    assignTeams(App.lobby).forEach(p => teams[p.team].push(p));
    const col = t => {
      const rows = [];
      for (let i = 0; i < 5; i++) {
        const p = teams[t][i];
        if (p) { const c = CHAR_BY_ID[p.char] || CHARS[0]; rows.push(`<div class="slot"><div class="av" style="background:${c.color}"></div><div><b>${esc(p.name)}</b><small>${c.name}${p.id === 'H' ? ' · hos' : ''}${p.id === Net.myId ? ' · anda' : ''}</small></div></div>`); }
        else rows.push(`<div class="slot empty">${App.cfg.fill ? 'Bot' : '—'}</div>`);
      }
      return `<div class="team"><div class="team-h" style="color:${TEAM_COL[t]}">${TEAM_NAME[t]}</div>${rows.join('')}</div>`;
    };
    $('slots').innerHTML = col('A') + col('B');
    const humans = App.lobby.length;
    const ok = humans >= 2 || (App.cfg.fill && humans >= 1);
    const rawak = App.cfg.play === 'rawak';
    $('b-start').style.display = host && !rawak ? 'block' : 'none';
    if (rawak) { $('fill-wrap').style.display = 'none'; $('lobby-code').style.display = 'none'; $('lobby-kind').textContent = 'Cari Lawan · ' + (host ? 'telefon anda jadi hos' : 'menunggu hos'); }
    $('b-start').disabled = !ok;
    $('lobby-title').textContent = humans >= max ? 'Bilik penuh!' : (rawak ? 'Mencari pemain (' : 'Menunggu pemain (') + humans + '/' + max + ')';
  },

  // ---------- PERMAINAN ----------
  gameStarted(me) {
    UI.show('s-game');
    $('h-caption').style.display = 'none'; $('h-toast').style.display = 'none'; $('inter').style.display = 'none';
    $('look-hint').style.display = App.round === 0 ? 'block' : 'none';
    setTimeout(() => { $('look-hint').style.display = 'none'; }, 6000);
    $('b-a2').dataset.role = me.role;
    $('pause-note').textContent = Net.kind === 'solo' ? 'Permainan dijeda.' : 'Permainan masih berjalan untuk pemain lain.';
    // kad peranan
    const rc = $('rolecard');
    rc.className = 'rolecard show ' + me.role;
    $('rc-k').textContent = TEAM_NAME[me.team] + ' · Pusingan ' + (Game.round + 1) + '/' + Game.rounds;
    $('rc-t').textContent = me.role === 'seeker' ? 'ANDA PENCARI' : 'ANDA PENYOROK';
    $('rc-s').textContent = me.role === 'seeker' ? 'Tutup mata 30 saat. Kemudian kejar dan sentuh mereka!' : 'Lari dan menyorok! Tiang Ibu di tengah dibuka selepas 45 saat.';
    clearTimeout(this._rc); this._rc = setTimeout(() => { rc.className = 'rolecard'; }, 3200);
  },

  // keputusan antara pusingan
  showInter(data) {
    const me = Game.meP;
    $('inter').style.display = 'flex';
    $('in-k').textContent = 'PUSINGAN ' + (data.round + 1) + ' TAMAT';
    $('in-t').textContent = data.win === 'hiders' ? 'Penyorok menang!' : 'Pencari menang!';
    $('in-s').textContent = TEAM_NAME[data.winTeam] + ' menang pusingan ini' + (data.winTeam === me.team ? ' · pasukan anda!' : '');
    $('in-score').innerHTML = teamScoreHtml(data.match.teamPts) + topList(data, 'A', 3) + topList(data, 'B', 3);
    this.interLeft = RULES.interTime;
    this.interData = data;
    this.tickInter(0);
  },
  tickInter(dt) {
    if (this.interLeft == null) return;
    this.interLeft -= dt;
    $('in-next').textContent = 'Pusingan 2 dalam ' + Math.max(0, Math.ceil(this.interLeft)) + ' saat · peranan bertukar!';
    if (this.interLeft <= 0) {
      this.interLeft = null;
      if (Game.isHost) { App.round = this.interData.round + 1; startRound(Game.match); }
    }
  },

  showResult(data) {
    UI.show('s-result');
    const me = { team: (App.lastSetup.players.find(p => p.id === Game.me) || {}).team || 'A' };
    const tp = data.match.teamPts;
    const win = data.matchWin || (data.rounds === 1 ? data.winTeam : null);
    $('res-kicker').textContent = win ? (win === me.team ? 'PASUKAN ANDA MENANG!' : 'PASUKAN ANDA KALAH') : 'SERI!';
    $('res-kicker').style.color = !win ? '#FFD166' : win === me.team ? '#C6F432' : '#FF7A59';
    $('res-title').textContent = win ? TEAM_NAME[win] + ' menang' : 'Skor sama';
    $('res-sub').textContent = data.rounds === 1 ? (data.win === 'hiders' ? 'Penyorok bertahan!' : 'Pencari jumpa semua!') : 'Selepas 2 pusingan';
    $('res-score').innerHTML = teamScoreHtml(tp);
    $('res-a').innerHTML = teamTable(data, 'A');
    $('res-b').innerHTML = teamTable(data, 'B');
    const myPts = data.match.pts[Game.me] || 0;
    $('res-me').textContent = 'Poin anda: ' + myPts + (data.topSeeker === Game.me ? ' · Pencari terbaik (+' + PTS.topSeeker + ')' : '');
    $('b-again').disabled = false;
    if (data.match && App.lastSetup && App.lastSetup.mode === 'rawak') {
      $('b-again').textContent = 'CARI LAWAN LAGI';
      $('res-status').textContent = 'Menghantar poin ke leaderboard…';
      if (!data._sent) { data._sent = true; Online.submit(myPts).then(() => { $('res-status').textContent = 'Poin masuk leaderboard harian, mingguan dan bulanan.'; }).catch(() => { $('res-status').textContent = 'Gagal hantar poin (semak internet).'; }); }
      Net.close();
      return;
    }
    $('b-again').textContent = 'REMATCH';
    $('res-status').textContent = App.mode === 'solo' ? '' : 'Tekan REMATCH. Perlawanan baru mula bila semua sedia.';
    if (App.mode !== 'solo') renderReady();
  },
};

const MEDAL = ['g', 's', 'b'];
function teamScoreHtml(tp) {
  return `<div class="tscore"><span style="color:${TEAM_COL.A}">${TEAM_NAME.A}</span><b>${tp.A}</b><i>lawan</i><b>${tp.B}</b><span style="color:${TEAM_COL.B}">${TEAM_NAME.B}</span></div>`;
}
function ranked(data, team) {
  return data.res.filter(r => r.team === team).map(r => ({ ...r, pts: data.match.pts[r.id] || 0, st: data.match.stats[r.id] || {} })).sort((a, b) => b.pts - a.pts);
}
function statLine(r) {
  const st = r.st, out = [];
  if (st.c) out.push(st.c + ' tangkapan');
  if (st.f) out.push(st.f + ' bebaskan kawan');
  if (st.s) out.push('selamat ×' + st.s);
  if (st.e) out.push(st.e + ' lepas kejaran');
  return out.join(' · ') || (r.caught ? 'tertangkap' : 'bertahan');
}
function topList(data, team, n) {
  return `<div class="in-team"><b style="color:${TEAM_COL[team]}">${TEAM_NAME[team]}</b>` + ranked(data, team).slice(0, n).map((r, i) => `<div class="in-row"><i class="md ${MEDAL[i]}">${i + 1}</i><span>${esc(r.name)}</span><b>${r.pts}</b></div>`).join('') + '</div>';
}
function teamTable(data, team) {
  return `<div class="team-h" style="color:${TEAM_COL[team]}">${TEAM_NAME[team]} · ${data.match.teamPts[team]} poin</div>` + ranked(data, team).map((r, i) => {
    const c = CHAR_BY_ID[r.char] || CHARS[0];
    return `<div class="rrow ${r.id === Game.me ? 'me' : ''}">${i < 3 ? `<i class="md ${MEDAL[i]}">${i + 1}</i>` : `<i class="md n">${i + 1}</i>`}<i class="av" style="background:${c.color}"></i><div class="rn"><b>${esc(r.name)}${r.id === Game.me ? ' (anda)' : ''}</b><small>${esc(statLine(r))}</small></div><b class="rp">${r.pts}</b></div>`;
  }).join('');
}

// ---------- pratonton karakter 3D ----------
const Preview = {
  r: null, scene: null, cam: null, model: null, raf: 0, on: false, t: 0,
  init() {
    const cv = $('pv-canvas');
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); this.r.setSize(360, 440, false);
    this.r.outputColorSpace = THREE.SRGBColorSpace; this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xd8e4ff, 0x3a3050, 1.6));
    const key = new THREE.DirectionalLight(0xfff3e0, 2.2); key.position.set(2, 4, 5); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x7ef9ff, 1.4); rim.position.set(-3, 3, -4); this.scene.add(rim);
    this.cam = new THREE.PerspectiveCamera(30, 360 / 440, 0.1, 50); this.cam.position.set(0, 1.05, 3.5); this.cam.lookAt(0, 0.88, 0);
  },
  set(c) {
    if (!this.r) this.init();
    if (this.model) { this.scene.remove(this.model.root); this.model.root.traverse(o => o.geometry && o.geometry.dispose()); }
    this.model = buildHuman(c.look, false);
    this.model.body.rotation.y = 0;   // menghadap kamera
    this.model.arms[1].sp.rotation.x = -0.25; this.model.arms[1].sp.rotation.z = 2.45; this.model.arms[1].el.rotation.z = 0.5;
    this.model.arms[0].sp.rotation.z = -0.16; this.model.arms[0].el.rotation.x = -0.25;
    this.scene.add(this.model.root);
    this.draw();
  },
  draw() { if (this.r && this.model) { this.model.root.rotation.y = Math.sin(this.t * 0.8) * 0.5; this.r.render(this.scene, this.cam); } },
  start() { if (this.on) return; this.on = true; const loop = () => { if (!this.on) return; this.t += 0.016; this.draw(); this.raf = requestAnimationFrame(loop); }; loop(); },
  stop() { this.on = false; cancelAnimationFrame(this.raf); },
};

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// =====================================================================
//  Mula permainan (solo / hos)
// =====================================================================
function buildPlayers() {
  const list = assignTeams(App.lobby);
  const used = new Set(list.map(p => p.char));
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  let bi = 0;
  const addBot = team => {
    const free = CHARS.filter(c => !used.has(c.id));
    const ch = (free.length ? free : CHARS)[Math.floor(Math.random() * (free.length || CHARS.length))];
    used.add(ch.id); if (used.size >= CHARS.length) used.clear();
    list.push({ id: 'B' + bi, name: names[bi % names.length], char: ch.id, bot: true, team });
    bi++;
  };
  const solo = App.mode === 'solo';
  if (solo || App.cfg.fill) {
    if (solo) list.forEach(p => { p.team = 'A'; });
    for (const t of ['A', 'B']) while (list.filter(p => p.team === t).length < 5) addBot(t);
  } else if (list.length < 2) addBot('B');
  return list;
}

function startRound(match) {
  App.ready.clear();
  const sorok = App.mode === 'solo' && App.cfg.play === 'sorok';
  if (App.round === 0) { App.seed = (Math.random() * 1e9) | 0; App.firstHiders = sorok ? 'A' : (Math.random() < 0.5 ? 'A' : 'B'); App.players = buildPlayers(); }
  const hidersTeam = App.round === 0 ? App.firstHiders : (App.firstHiders === 'A' ? 'B' : 'A');
  const setup = { seed: App.seed, size: sizeN(), round: App.round, rounds: sorok ? 1 : 2, mode: App.cfg.play, diff: App.cfg.diff, hidersTeam, players: App.players, match: App.round > 0 ? match : null };
  App.lastSetup = setup;
  if (App.mode === 'host') { Net.stopListening(); Net.send({ t: 'start', setup, cfg: App.cfg }); }
  Game.start(setup, App.cfg);
}

// =====================================================================
//  Rangkaian: lobi
// =====================================================================
Net.on({
  status(text) { if (App.screen === 's-join') $('join-status').textContent = text; else $('lobby-status').textContent = text; if (App.screen === 's-lobby') UI.renderLobby(); },
  peer(id) { /* tunggu 'hello' */ },
  left(id) {
    const i = App.lobby.findIndex(p => p.id === id);
    if (i >= 0) {
      const name = App.lobby[i].name;
      App.lobby.splice(i, 1);
      broadcastLobby();
      if (Game.running) Game.takeOver(id);
      if (App.players) { const q = App.players.find(p => p.id === id); if (q) { q.bot = true; q.name += ' (bot)'; } }
      UI.toast(name + ' keluar dari bilik.');
      App.ready.delete(id);
      if (App.screen === 's-result' && Net.isHost) hostCheckReady();
      if (App.screen === 's-lobby') UI.renderLobby();
    }
  },
  connected() {
    $('join-status').textContent = 'Bersambung! Menunggu hos…';
    Net.send({ t: 'hello', name: App.name, char: App.char, pc: App.cfg.play === 'rawak' ? Online.partyCode : '' });
  },
  lost() {
    if (App.mode !== 'join') return;
    Game.stop();
    UI.toast('Sambungan dengan hos terputus.', 3500);
    Net.close();
    if (App.cfg.play === 'rawak' && Online.party) Online.backToGeng(true); else UI.show('s-home');
  },
  msg(from, m) {
    if (!m || typeof m !== 'object') return;
    if (Net.isHost) {
      if (m.t === 'hello') {
        if (App.lobby.length >= maxHumans() || Game.running) { Net.sendTo(from, { t: 'full' }); return; }
        App.lobby = App.lobby.filter(p => p.id !== from);
        App.lobby.push({ id: from, name: String(m.name || 'Pemain').slice(0, 12), char: CHAR_BY_ID[m.char] ? m.char : 'mira', pc: String(m.pc || '').slice(0, 5) });
        Net.sendTo(from, { t: 'you', id: from });
        broadcastLobby();
        UI.renderLobby();
        Sound.init(); Sound.beep('tick');
        if (App.lobby.length >= maxHumans()) Net.stopListening();
        return;
      }
      if (m.t === 'bye') { Net.handlers.left(from); return; }
      if (m.t === 'ready') { App.ready.add(from); hostCheckReady(); return; }
      Game.onNet(from, m);
      return;
    }
    // pemain (bukan hos)
    if (m.t === 'you') { Net.myId = m.id; UI.show('s-lobby'); UI.renderLobby(); return; }
    if (m.t === 'full') { UI.toast('Bilik dah penuh.'); return; }
    if (m.t === 'lobby') { App.lobby = m.players; App.cfg = Object.assign(App.cfg, m.cfg); if (App.screen === 's-join') UI.show('s-lobby'); if (App.screen === 's-lobby') UI.renderLobby(); return; }
    if (m.t === 'ready') { App.ready = new Set(m.ids); renderReady(); return; }
    if (m.t === 'start') { clearTimeout(Online._joinT); App.ready.clear(); App.cfg = Object.assign(App.cfg, m.cfg); App.round = m.setup.round; App.lastSetup = m.setup; Game.start(m.setup, App.cfg); return; }
    if (m.t === 'bye') { Net.handlers.lost(); return; }
    Game.onNet(from, m);
  },
});
function broadcastLobby() { if (Net.isHost && Net.kind !== 'solo') Net.send({ t: 'lobby', players: App.lobby, cfg: App.cfg }); }

// =====================================================================
//  Butang menu
// =====================================================================
function bindTap(id, fn) { $(id).addEventListener('click', e => { Sound.init(); fn(e); }); }

bindTap('b-play', () => { App.mode = 'solo'; if (!PLAYS.some(p => p[0] === App.cfg.play)) App.cfg.play = localStorage.getItem('an_play') || 'solo5'; UI.renderSetup(); UI.show('s-setup'); });
bindTap('b-join', () => { App.mode = 'join'; App.cfg.play = 'kawan'; UI.renderChar(); UI.show('s-char'); });
bindTap('b-help', () => $('m-help').classList.add('show'));
bindTap('b-help-close', () => $('m-help').classList.remove('show'));
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => UI.show(b.dataset.back)));
bindTap('char-back', () => UI.show(App.mode === 'geng' ? 's-geng' : App.mode === 'join' ? 's-home' : 's-setup'));

function soundLabel() { $('b-sound').textContent = 'Bunyi: ' + (Sound.enabled ? 'Hidup' : 'Mati'); $('b-vib').textContent = 'Getaran: ' + (Vib.enabled ? 'Hidup' : 'Mati'); }
bindTap('b-sound', () => { Sound.setEnabled(!Sound.enabled); soundLabel(); });
bindTap('b-vib', () => { Vib.set(!Vib.enabled); soundLabel(); if (Vib.enabled) Vib.go(60); });
soundLabel();

$('modes').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; App.cfg.play = b.dataset.k; localStorage.setItem('an_play', App.cfg.play); UI.renderSetup(); });
$('conns').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  if (b.dataset.k === 'bt' && !Net.btAvailable()) { UI.toast('Bluetooth hanya dalam app Android.'); return; }
  App.cfg.conn = b.dataset.k; UI.renderSetup();
});
$('sizes').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; App.cfg.size = b.dataset.k; localStorage.setItem('an_size', App.cfg.size); UI.renderSetup(); });
$('diffs').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; App.cfg.diff = b.dataset.k; UI.renderSetup(); });
bindTap('b-to-char', () => { App.mode = App.cfg.play === 'kawan' ? 'host' : 'solo'; UI.renderChar(); UI.show('s-char'); });

$('chars').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; App.char = b.dataset.id; localStorage.setItem('an_char', App.char); UI.renderChar(); });
$('name').addEventListener('input', e => { App.name = e.target.value.slice(0, 12); localStorage.setItem('an_name', App.name); $('name-count').textContent = App.name.length + '/12'; });

bindTap('b-char-go', () => {
  App.name = ($('name').value.trim() || 'Pemain').slice(0, 12);
  localStorage.setItem('an_name', App.name);
  App.round = 0;
  if (App.mode === 'geng') { Online.updateMe(); UI.show('s-geng'); UI.renderGeng(); return; }
  if (App.mode === 'solo') {
    Net.close();
    App.lobby = [{ id: 'H', name: App.name, char: App.char }];
    startRound(null);
  } else if (App.mode === 'host') {
    App.lobby = [{ id: 'H', name: App.name, char: App.char }];
    const max = maxHumans() - 1;
    if (App.cfg.conn === 'bt') Net.hostBt(App.name, max); else Net.hostOnline(max);
    $('lobby-status').textContent = 'Membuka bilik…';
    UI.show('s-lobby'); UI.renderLobby();
    setTimeout(() => UI.renderLobby(), 1500);
  } else {
    $('join-status').textContent = '';
    UI.show('s-join');
  }
});

bindTap('b-join-online', () => {
  const code = $('join-code').value.trim().toUpperCase();
  if (code.length !== 5) { $('join-status').textContent = 'Kod bilik ada 5 huruf.'; return; }
  App.lobby = [];
  Net.joinOnline(code);
});
bindTap('b-join-bt', () => {
  if (!Net.btAvailable()) { $('join-status').textContent = 'Bluetooth hanya dalam app Android.'; return; }
  App.lobby = [];
  Net.joinBt(App.name);
});

$('fill-bots').addEventListener('change', e => { App.cfg.fill = e.target.checked; broadcastLobby(); UI.renderLobby(); });
bindTap('b-start', () => { App.round = 0; startRound(null); });
bindTap('lobby-back', () => { if (App.cfg.play === 'rawak' && Online.party) { Online.cancelSearch(); Online.backToGeng(true); return; } Net.close(); UI.show('s-home'); });

// ---------- REMATCH ----------
// Solo: terus mula. Berbilang pemain: setiap orang tekan REMATCH; bila semua sedia, hos mula pusingan baru.
App.ready = new Set();
function humansInRoom() { return App.lobby.filter(p => !p.bot).map(p => p.id); }
function readyStatus() {
  const total = humansInRoom().length;
  const n = humansInRoom().filter(id => App.ready.has(id)).length;
  return [n, total];
}
function renderReady() {
  if (App.screen !== 's-result' || App.mode === 'solo') return;
  const [n, total] = readyStatus();
  const mine = App.ready.has(Net.myId);
  $('b-again').disabled = mine;
  $('b-again').textContent = mine ? 'SEDIA ✓' : 'REMATCH';
  $('res-status').textContent = 'Sedia untuk rematch: ' + n + ' / ' + total + (mine && n < total ? ' · menunggu yang lain…' : '');
}
function hostCheckReady() {
  const [n, total] = readyStatus();
  Net.send({ t: 'ready', ids: [...App.ready] });
  renderReady();
  if (n >= total && total > 0) {
    $('res-status').textContent = 'Semua sedia! Rematch bermula…';
    clearTimeout(App._rm);
    App._rm = setTimeout(() => { if (App.screen === 's-result') { App.round = 0; App.ready.clear(); startRound(null); } }, 1200);
  }
}
bindTap('b-again', () => {
  if (App.lastSetup && App.lastSetup.mode === 'rawak') { Online.backToGeng(true); return; }
  if (App.mode === 'solo') { App.round = 0; startRound(null); return; }
  if (App.mode === 'host') { App.ready.add('H'); hostCheckReady(); }
  else { App.ready.add(Net.myId); Net.send({ t: 'ready' }); renderReady(); }
});
bindTap('b-menu', () => { Game.stop(); Net.close(); if (App.lastSetup && App.lastSetup.mode === 'rawak') Online.backToGeng(true).then(() => { Online.leaveParty(); UI.show('s-home'); }); else UI.show('s-home'); });

bindTap('b-spec', () => { Game.specIdx++; Game.updateHud(); });
function gfxLabel() { $('b-gfx').textContent = 'Grafik: ' + GFX_NAME[GFX.level]; }
bindTap('b-gfx', () => { const L = ['rendah', 'sederhana', 'tinggi']; GFX.set(L[(L.indexOf(GFX.level) + 1) % 3]); gfxLabel(); UI.toast('Grafik ' + GFX_NAME[GFX.level] + (GFX.level === 'tinggi' ? ' · bayang hidup' : GFX.level === 'rendah' ? ' · paling laju' : ''), 1800); });
gfxLabel();
bindTap('b-pause', () => { Game.paused = true; $('m-pause').classList.add('show'); });
bindTap('b-resume', () => { Game.paused = false; $('m-pause').classList.remove('show'); Game.last = performance.now(); });
bindTap('b-quit', () => { $('m-pause').classList.remove('show'); Game.paused = false; Game.stop(); Net.close(); UI.show('s-home'); });

// =====================================================================
//  Geng & Leaderboard
// =====================================================================
UI.renderGeng = function () {
  if (App.screen !== 's-geng') return;
  const p = Online.party, lead = Online.isLeader();
  $('geng-code').textContent = Online.partyCode || '…';
  const mem = p && p.members ? Object.entries(p.members).sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0)) : [];
  const rows = [];
  for (let i = 0; i < 5; i++) {
    const e = mem[i];
    if (e) { const [uid, m] = e; const c = CHAR_BY_ID[m.char] || CHARS[0]; rows.push(`<div class="slot"><div class="av" style="background:${c.color}"></div><div><b>${esc(m.name || 'Pemain')}${p.leader === uid ? '<span class="lead-tag">KETUA</span>' : ''}</b><small>${c.name}${uid === Online.uid ? ' · anda' : ''}</small></div></div>`); }
    else rows.push(`<div class="slot empty">Tempat kosong · jemput kawan</div>`);
  }
  $('geng-members').innerHTML = rows.join('');
  const st = p ? p.state : '';
  const fb = $('b-findmatch');
  if (!p) { fb.textContent = 'MENYAMBUNG…'; fb.disabled = true; }
  else if (st === 'queue' || st === 'match') { fb.textContent = lead ? 'BATAL CARI' : 'KETUA SEDANG CARI LAWAN…'; fb.disabled = !lead; fb.classList.add('searching'); }
  else { fb.textContent = lead ? 'CARI LAWAN (' + mem.length + '/5)' : 'MENUNGGU KETUA TEKAN CARI LAWAN'; fb.disabled = !lead; fb.classList.remove('searching'); }
  $('geng-status').textContent = st === 'queue' ? 'Mencari perlawanan rawak…' : st === 'match' ? 'Perlawanan dijumpai! Menyambung…' : mem.length < 5 ? 'Tempat kosong dalam pasukan akan diisi pemain rawak atau bot.' : 'Geng penuh!';
};
async function openGeng() {
  UI.show('s-geng'); UI.renderGeng();
  $('geng-status').textContent = 'Menyambung ke server…';
  try { if (!Online.partyCode) await Online.createParty(); UI.renderGeng(); }
  catch (e) { $('geng-status').textContent = 'Gagal sambung: ' + (e.message || e) + '. Semak internet.'; }
}
bindTap('b-geng', () => { App.cfg.play = 'rawak'; openGeng(); });
bindTap('geng-back', () => { Online.leaveParty(); UI.show('s-home'); });
bindTap('b-geng-join', async () => {
  const code = $('geng-join-code').value.trim().toUpperCase();
  if (code.length !== 5) { $('geng-status').textContent = 'Kod geng ada 5 huruf.'; return; }
  $('geng-status').textContent = 'Masuk geng ' + code + '…';
  try { await Online.joinParty(code); $('geng-join-code').value = ''; UI.renderGeng(); }
  catch (e) { $('geng-status').textContent = e.message || String(e); }
});
bindTap('b-findmatch', () => {
  const st = Online.party && Online.party.state;
  if (st === 'queue' || st === 'match') Online.cancelSearch(); else Online.findMatch();
});
bindTap('b-geng-char', () => { App.mode = 'geng'; UI.renderChar(); UI.show('s-char'); });

const LB = { per: 'd' };
async function renderLb() {
  $('lb-reset').textContent = 'Reset dalam ' + Online.resetIn(LB.per) + ' (waktu Malaysia)';
  $('lb-list').innerHTML = '<div class="muted center">Memuatkan…</div>';
  try {
    const rows = await Online.top(LB.per);
    $('lb-list').innerHTML = rows.length ? rows.map((r, i) => `<div class="lb-row ${r.uid === Online.uid ? 'me' : ''}"><span class="rk">${i < 3 ? `<i class="md ${MEDAL[i]}">${i + 1}</i>` : i + 1}</span><b>${esc(r.name)}${r.uid === Online.uid ? ' (anda)' : ''}</b><span class="pt">${r.pts}</span></div>`).join('') : '<div class="muted center">Belum ada sesiapa. Jadi yang pertama!</div>';
  } catch (e) { $('lb-list').innerHTML = '<div class="muted center">Gagal memuatkan. Semak internet.</div>'; }
}
bindTap('b-lb', () => { UI.show('s-lb'); renderLb(); });
$('lb-tabs').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; LB.per = b.dataset.p; [...$('lb-tabs').children].forEach(x => x.classList.toggle('on', x === b)); renderLb(); });

window.onAndroidBack = function () {
  if ($('m-help').classList.contains('show')) { $('m-help').classList.remove('show'); return; }
  if ($('m-pause').classList.contains('show')) { $('b-resume').click(); return; }
  switch (App.screen) {
    case 's-game': $('b-pause').click(); break;
    case 's-setup': UI.show('s-home'); break;
    case 's-char': $('char-back').click(); break;
    case 's-join': UI.show('s-char'); break;
    case 's-lobby': $('lobby-back').click(); break;
    case 's-geng': $('geng-back').click(); break;
    case 's-lb': UI.show('s-home'); break;
    case 's-result': $('b-menu').click(); break;
  }
};

// =====================================================================
//  Kawalan sentuh dalam permainan
// =====================================================================
(function controls() {
  const joy = $('joy'), knob = $('knob');
  let joyId = null, jcx = 0, jcy = 0;
  const R = 52;
  joy.addEventListener('pointerdown', e => {
    joyId = e.pointerId; joy.setPointerCapture(e.pointerId);
    const r = joy.getBoundingClientRect(); jcx = r.left + r.width / 2; jcy = r.top + r.height / 2;
    moveJoy(e); Sound.init();
  });
  joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) moveJoy(e); });
  const endJoy = e => { if (e.pointerId !== joyId) return; joyId = null; Game.input.mx = Game.input.mz = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
  function moveJoy(e) {
    let dx = e.clientX - jcx, dy = e.clientY - jcy;
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    Game.input.mx = dx / R; Game.input.mz = dy / R;
  }

  // seret untuk pusing kamera
  const view = $('s-game');
  const looks = new Map();
  view.addEventListener('pointerdown', e => {
    if (e.target.closest('button, .joy, .inter, .sigs')) return;
    looks.set(e.pointerId, [e.clientX, e.clientY]);
    $('look-hint').style.display = 'none';
  });
  view.addEventListener('pointermove', e => {
    const l = looks.get(e.pointerId); if (!l) return;
    const dx = e.clientX - l[0], dy = e.clientY - l[1];
    l[0] = e.clientX; l[1] = e.clientY;
    Game.look.yaw -= dx * 0.0065;
    Game.look.pitch = clamp(Game.look.pitch - dy * 0.004, -0.6, 0.3);
  });
  const endLook = e => looks.delete(e.pointerId);
  view.addEventListener('pointerup', endLook); view.addEventListener('pointercancel', endLook);

  // butang
  const run = $('b-run');
  run.addEventListener('pointerdown', e => { e.preventDefault(); Game.input.run = true; run.classList.add('lit'); });
  const stopRun = () => { Game.input.run = false; run.classList.remove('lit'); };
  run.addEventListener('pointerup', stopRun); run.addEventListener('pointercancel', stopRun); run.addEventListener('pointerleave', stopRun);
  $('b-a2').addEventListener('pointerdown', e => {
    e.preventDefault();
    const me = Game.meP; if (!me || Game.out(me)) return;
    if (me.role === 'seeker') Game.pressJerit();
    else { me.crouch = !me.crouch; Game.updateHud(); }
  });
  $('b-power').addEventListener('pointerdown', e => { e.preventDefault(); Game.pressPower(); });
  $('b-act').addEventListener('pointerdown', e => { e.preventDefault(); Game.pressAction(); });
  const sb = $('b-safe');
  sb.addEventListener('pointerdown', e => { e.preventDefault(); sb.setPointerCapture(e.pointerId); Game.input.hold = true; });
  const stopHold = () => { Game.input.hold = false; };
  sb.addEventListener('pointerup', stopHold); sb.addEventListener('pointercancel', stopHold);
  $('sigs').addEventListener('pointerdown', e => { const b = e.target.closest('[data-sig]'); if (!b) return; e.preventDefault(); Game.sendSignal(b.dataset.sig); });

  // papan kekunci (untuk uji di komputer)
  const keys = {};
  const applyKeys = () => {
    Game.input.mx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    Game.input.mz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    Game.input.run = !!keys.ShiftLeft;
  };
  window.addEventListener('keydown', e => {
    if (App.screen !== 's-game') return;
    keys[e.code] = true; applyKeys();
    if (e.code === 'KeyC' || e.code === 'KeyJ') $('b-a2').dispatchEvent(new Event('pointerdown'));
    if (e.code === 'KeyQ') Game.pressPower();
    if (e.code === 'KeyE') Game.pressAction();
    if (e.code === 'KeyF') Game.input.hold = true;
    if (e.code === 'ArrowLeft') Game.look.yaw += 0.15;
    if (e.code === 'ArrowRight') Game.look.yaw -= 0.15;
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyF') Game.input.hold = false; if (App.screen === 's-game') applyKeys(); });
})();

UI.renderSetup();
