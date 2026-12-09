'use strict';
// ---------------- Skrin menu, lobi, kawalan sentuh & keputusan ----------------

const App = {
  mode: 'solo',            // solo | host | join
  cfg: { players: 1, conn: 'online', seeker: 'rawak', size: 8, fill: true, map: localStorage.getItem('an_map') || 'rumah' },
  name: localStorage.getItem('an_name') || 'Pemain',
  char: localStorage.getItem('an_char') || 'mira',
  lobby: [],               // [{id,name,char,bot}]
  round: 0,
  screen: 's-home',
};

const UI = {
  show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id));
    App.screen = id;
  },
  toast(text, ms) {
    const t = $('g-toast'); t.textContent = text; t.style.display = 'block';
    clearTimeout(this._tt); this._tt = setTimeout(() => { t.style.display = 'none'; }, ms || 2500);
  },

  // ---------- SETUP ----------
  renderSetup() {
    const c = App.cfg, solo = c.players === 1;
    const counts = [[1, 'Solo', 'Anda + 3 bot'], [2, '2 Pemain', '1 cari · 1 sorok'], [3, '3 Pemain', '1 cari · 2 sorok'], [4, '4 Pemain', '1 cari · 3 sorok']];
    $('counts').innerHTML = counts.map(([n, l, s]) => `<button class="count ${c.players === n ? 'on' : ''}" data-n="${n}"><b>${n}</b><span>${l}</span><small>${s}</small></button>`).join('');
    $('conns').className = 'seg two' + (solo ? ' off' : '');
    $('lbl-conn').style.opacity = solo ? 0.35 : 1;
    $('conns').innerHTML = [['online', 'Online'], ['bt', 'Bluetooth']].map(([k, l]) => `<button class="${c.conn === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('');
    const roles = solo ? [['rawak', 'Rawak'], ['saya', 'Saya Pencari'], ['sorok', 'Saya Menyorok']] : [['rawak', 'Rawak'], ['saya', 'Saya (hos)'], ['bergilir', 'Bergilir']];
    if (!roles.some(r => r[0] === c.seeker)) c.seeker = 'rawak';
    $('roles').innerHTML = roles.map(([k, l]) => `<button class="${c.seeker === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('');
    $('maps').innerHTML = MAPS.map(m => `<button class="${c.map === m.id ? 'on' : ''}" data-m="${m.id}"><b>${m.name}</b></button>`).join('');
    $('size-val').textContent = c.size + ' × ' + c.size + ' kotak';
    $('sz-range').value = c.size;
    $('size-hint').textContent = (c.size <= 7 ? 'Mini (uji)' : c.size <= 15 ? 'Kecil' : c.size <= 30 ? 'Sederhana' : c.size <= 45 ? 'Besar' : 'Gergasi') + ' · ' + mapSizeLabel(c.map, c.size) + ' · ' + fmtTime(seekTimeFor(c.size)) + ' cari';
    const roleTxt = roles.find(r => r[0] === c.seeker)[1];
    $('setup-summary').textContent = (solo ? 'Solo dengan bot' : c.players + ' pemain · ' + (c.conn === 'bt' ? 'Bluetooth' : 'Online')) + ' · ' + MAP_BY_ID[c.map].name + ' (' + MAP_BY_ID[c.map].desc.toLowerCase() + ') · Pencari: ' + roleTxt;
  },

  // ---------- KARAKTER ----------
  renderChar() {
    const c = CHAR_BY_ID[App.char] || CHARS[0];
    $('pv-body').setAttribute('fill', c.color); $('pv-head').setAttribute('fill', c.color);
    $('pv-tag').textContent = c.pname + ' · 30s'; $('pv-tag').style.color = c.color;
    $('cname').textContent = c.name; $('cskill').textContent = c.desc;
    $('bar-sp').style.width = c.sp + '%'; $('bar-sp').style.background = c.color;
    $('bar-si').style.width = c.si + '%'; $('bar-si').style.background = c.color;
    $('chars').innerHTML = CHARS.map(ch => `<button class="char" data-id="${ch.id}" style="border-color:${ch.id === App.char ? ch.color : ''}"><svg viewBox="0 0 40 44" aria-hidden="true"><rect x="9" y="20" width="22" height="24" rx="10" fill="${ch.color}"/><circle cx="20" cy="15" r="12" fill="${ch.color}"/><circle cx="16" cy="14" r="2.2" fill="#0F1530"/><circle cx="24" cy="14" r="2.2" fill="#0F1530"/></svg>${ch.name}</button>`).join('');
    $('name').value = App.name; $('name-count').textContent = App.name.length + '/12';
    $('b-char-go').textContent = App.mode === 'solo' ? 'MULA!' : App.mode === 'host' ? 'CIPTA BILIK' : 'SETERUSNYA';
    $('char-step').textContent = App.mode === 'join' ? 'Sertai bilik · pilih karakter' : 'Langkah 2 / 2';
  },

  // ---------- LOBI ----------
  renderLobby() {
    const host = App.mode === 'host';
    const max = host ? App.cfg.players : 4;
    $('lobby-kind').textContent = (Net.kind === 'bt' ? 'Bluetooth' : 'Online') + (host ? ' · Anda hos' : ' · Menunggu hos');
    $('lobby-code').textContent = Net.kind === 'online' ? (Net.code || '…') : '';
    $('lobby-code').style.display = Net.kind === 'online' ? 'block' : 'none';
    $('fill-wrap').style.display = host ? 'flex' : 'none';
    $('fill-bots').checked = App.cfg.fill;
    const slots = [];
    for (let i = 0; i < max; i++) {
      const p = App.lobby[i];
      if (p) { const c = CHAR_BY_ID[p.char] || CHARS[0]; slots.push(`<div class="slot"><div class="av" style="background:${c.color}"></div><div><b>${esc(p.name)}</b><small>${c.name}${p.id === 'H' ? ' · hos' : ''}${p.id === Net.myId ? ' · anda' : ''}</small></div></div>`); }
      else slots.push(`<div class="slot empty">${host && App.cfg.fill ? 'Bot akan isi' : 'Menunggu…'}</div>`);
    }
    $('slots').innerHTML = slots.join('');
    const humans = App.lobby.length;
    const ok = humans >= 2 || (App.cfg.fill && humans >= 1);
    $('b-start').style.display = host ? 'block' : 'none';
    $('b-start').disabled = !ok;
    $('lobby-title').textContent = humans >= max ? 'Bilik penuh!' : 'Menunggu pemain (' + humans + '/' + max + ')';
  },

  // ---------- PERMAINAN ----------
  gameStarted(me) {
    UI.show('s-game');
    $('h-caption').style.display = 'none'; $('h-toast').style.display = 'none';
    $('look-hint').style.display = App.round === 0 ? 'block' : 'none';
    setTimeout(() => { $('look-hint').style.display = 'none'; }, 6000);
    $('b-a2').dataset.role = me.role;
    $('pause-note').textContent = Net.kind === 'solo' ? 'Permainan dijeda.' : 'Permainan masih berjalan untuk pemain lain.';
  },

  showResult(data) {
    UI.show('s-result');
    const me = Game.players.get(Game.me) || { role: 'hider' };
    const iWon = (data.win === 'seeker') === (me.role === 'seeker');
    $('res-kicker').textContent = data.win === 'seeker' ? 'PENCARI MENANG!' : 'PENYOROK MENANG!';
    $('res-kicker').style.color = iWon ? '#C6F432' : '#FF7A59';
    $('res-title').innerHTML = data.win === 'seeker' ? 'Semua<br>dijumpai!' : 'Masa<br>tamat!';
    $('res-sub').textContent = iWon ? 'Anda menang pusingan ini. Hebat!' : 'Anda kalah pusingan ini. Cuba lagi!';
    const seeker = data.res.find(r => r.role === 'seeker');
    const hiders = data.res.filter(r => r.role === 'hider');
    const found = hiders.filter(h => h.caught).length;
    let html = `<div class="res-row"><span class="muted">Pencari</span><b style="color:${CHAR_BY_ID[seeker.char].color}">${esc(seeker.name)}</b></div>`;
    html += `<div class="res-row"><span class="muted">Dijumpai</span><b>${found} / ${hiders.length}</b></div><div class="res-sep"></div>`;
    html += '<div class="label" style="margin:0">TEMPAT MENYOROK</div>';
    for (const h of hiders) {
      const c = CHAR_BY_ID[h.char];
      html += `<div class="res-row"><b style="color:${c.color}">${esc(h.name)}${h.id === Game.me ? ' (anda)' : ''}</b><span>${h.caught ? esc(h.place || 'Di lorong') + ' · ' + fmtTime(h.at) : 'Bertahan! (' + esc(h.place) + ')'}</span></div>`;
    }
    $('res-list').innerHTML = html;
    $('b-again').disabled = false;
    $('b-again').textContent = 'REMATCH';
    $('res-status').textContent = App.mode === 'solo' ? '' : 'Tekan REMATCH. Pusingan baru mula bila semua sedia.';
    if (App.mode !== 'solo') renderReady();
  },
};

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// =====================================================================
//  Mula permainan (solo / hos)
// =====================================================================
function buildPlayers() {
  const list = App.lobby.map(p => ({ ...p }));
  const target = App.mode === 'solo' ? 4 : (App.cfg.fill ? App.cfg.players : list.length);
  const used = new Set(list.map(p => p.char));
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  let bi = 0;
  while (list.length < Math.max(2, target)) {
    const free = CHARS.filter(c => !used.has(c.id));
    const ch = (free.length ? free : CHARS)[Math.floor(Math.random() * (free.length || CHARS.length))];
    used.add(ch.id);
    list.push({ id: 'B' + bi, name: names[bi % names.length], char: ch.id, bot: true });
    bi++;
  }
  // tentukan pencari
  let sid;
  const mode = App.cfg.seeker;
  if (mode === 'saya') sid = 'H';
  else if (mode === 'sorok') { const bots = list.filter(p => p.id !== 'H'); sid = bots[Math.floor(Math.random() * bots.length)].id; }
  else if (mode === 'bergilir') sid = list[App.round % list.length].id;
  else sid = list[Math.floor(Math.random() * list.length)].id;
  list.forEach(p => { p.role = p.id === sid ? 'seeker' : 'hider'; });
  // pencari di depan, penyorok ikut giliran
  return list;
}

function startRound() {
  App.ready.clear();
  const setup = { seed: (Math.random() * 1e9) | 0, size: App.cfg.size, map: App.cfg.map, round: App.round, players: buildPlayers() };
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
      if (Game.running) { const p = Game.players.get(id); if (p && !p.caught) { Game.onCaught(id, 'Keluar', Game.elapsedSeek); Net.send({ t: 'caught', id, place: 'Keluar', at: Game.elapsedSeek }); } if (p && p.role === 'seeker') Game.endRound('hiders'); }
      UI.toast(name + ' keluar dari bilik.');
      App.ready.delete(id);
      if (App.screen === 's-result' && Net.isHost) hostCheckReady();
      if (App.screen === 's-lobby') UI.renderLobby();
    }
  },
  connected() {
    $('join-status').textContent = 'Bersambung! Menunggu hos…';
    Net.send({ t: 'hello', name: App.name, char: App.char });
  },
  lost() {
    if (App.mode !== 'join') return;
    Game.stop();
    UI.toast('Sambungan dengan hos terputus.', 3500);
    Net.close(); UI.show('s-home');
  },
  msg(from, m) {
    if (!m || typeof m !== 'object') return;
    if (Net.isHost) {
      if (m.t === 'hello') {
        if (App.lobby.length >= App.cfg.players || Game.running) { Net.sendTo(from, { t: 'full' }); return; }
        App.lobby = App.lobby.filter(p => p.id !== from);
        App.lobby.push({ id: from, name: String(m.name || 'Pemain').slice(0, 12), char: CHAR_BY_ID[m.char] ? m.char : 'mira' });
        Net.sendTo(from, { t: 'you', id: from });
        broadcastLobby();
        UI.renderLobby();
        Sound.init(); Sound.beep('tick');
        if (App.lobby.length >= App.cfg.players) Net.stopListening();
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
    if (m.t === 'start') { App.ready.clear(); App.cfg = Object.assign(App.cfg, m.cfg); App.round = m.setup.round; Game.start(m.setup, App.cfg); return; }
    if (m.t === 'bye') { Net.handlers.lost(); return; }
    Game.onNet(from, m);
  },
});
function broadcastLobby() { if (Net.isHost && Net.kind !== 'solo') Net.send({ t: 'lobby', players: App.lobby, cfg: App.cfg }); }

// =====================================================================
//  Butang menu
// =====================================================================
function bindTap(id, fn) { $(id).addEventListener('click', e => { Sound.init(); fn(e); }); }

bindTap('b-play', () => { App.mode = 'solo'; UI.renderSetup(); UI.show('s-setup'); });
bindTap('b-join', () => { App.mode = 'join'; UI.renderChar(); UI.show('s-char'); });
bindTap('b-help', () => $('m-help').classList.add('show'));
bindTap('b-help-close', () => $('m-help').classList.remove('show'));
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => UI.show(b.dataset.back)));
bindTap('char-back', () => UI.show(App.mode === 'join' ? 's-home' : 's-setup'));

function soundLabel() { $('b-sound').textContent = 'Bunyi: ' + (Sound.enabled ? 'Hidup' : 'Mati'); $('b-vib').textContent = 'Getaran: ' + (Vib.enabled ? 'Hidup' : 'Mati'); }
bindTap('b-sound', () => { Sound.setEnabled(!Sound.enabled); soundLabel(); });
bindTap('b-vib', () => { Vib.set(!Vib.enabled); soundLabel(); if (Vib.enabled) Vib.go(60); });
soundLabel();

$('counts').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; App.cfg.players = +b.dataset.n; UI.renderSetup(); });
$('conns').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  if (b.dataset.k === 'bt' && !Net.btAvailable()) { UI.toast('Bluetooth hanya dalam app Android.'); return; }
  App.cfg.conn = b.dataset.k; UI.renderSetup();
});
$('maps').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; App.cfg.map = b.dataset.m; localStorage.setItem('an_map', App.cfg.map); UI.renderSetup(); });
$('roles').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; App.cfg.seeker = b.dataset.k; UI.renderSetup(); });
bindTap('sz-dec', () => { App.cfg.size = clamp(App.cfg.size <= 10 ? App.cfg.size - 1 : App.cfg.size - 5, 4, 60); UI.renderSetup(); });
bindTap('sz-inc', () => { App.cfg.size = clamp(App.cfg.size < 10 ? App.cfg.size + 1 : App.cfg.size + 5, 4, 60); UI.renderSetup(); });
$('sz-range').addEventListener('input', e => { App.cfg.size = +e.target.value; UI.renderSetup(); });
bindTap('b-to-char', () => { App.mode = App.cfg.players === 1 ? 'solo' : 'host'; UI.renderChar(); UI.show('s-char'); });

$('chars').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; App.char = b.dataset.id; localStorage.setItem('an_char', App.char); UI.renderChar(); });
$('name').addEventListener('input', e => { App.name = e.target.value.slice(0, 12); localStorage.setItem('an_name', App.name); $('name-count').textContent = App.name.length + '/12'; });

bindTap('b-char-go', () => {
  App.name = ($('name').value.trim() || 'Pemain').slice(0, 12);
  localStorage.setItem('an_name', App.name);
  App.round = 0;
  if (App.mode === 'solo') {
    Net.close();
    App.lobby = [{ id: 'H', name: App.name, char: App.char }];
    startRound();
  } else if (App.mode === 'host') {
    App.lobby = [{ id: 'H', name: App.name, char: App.char }];
    const max = App.cfg.players - 1;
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
bindTap('b-start', () => { App.round = 0; startRound(); });
bindTap('lobby-back', () => { Net.close(); UI.show('s-home'); });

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
    App._rm = setTimeout(() => { if (App.screen === 's-result') { App.round++; App.ready.clear(); startRound(); } }, 1200);
  }
}
bindTap('b-again', () => {
  if (App.mode === 'solo') { App.round++; startRound(); return; }
  if (App.mode === 'host') { App.ready.add('H'); hostCheckReady(); }
  else { App.ready.add(Net.myId); Net.send({ t: 'ready' }); renderReady(); }
});
bindTap('b-menu', () => { Game.stop(); Net.close(); UI.show('s-home'); });

bindTap('b-watch', () => { Game.watching = true; Game.updateHud(); });
bindTap('b-waitlobby', () => { Game.watching = false; Game.updateHud(); });
bindTap('b-pause', () => { Game.paused = true; $('m-pause').classList.add('show'); });
bindTap('b-resume', () => { Game.paused = false; $('m-pause').classList.remove('show'); Game.last = performance.now(); });
bindTap('b-quit', () => { $('m-pause').classList.remove('show'); Game.paused = false; Game.stop(); Net.close(); UI.show('s-home'); });

window.onAndroidBack = function () {
  if ($('m-help').classList.contains('show')) { $('m-help').classList.remove('show'); return; }
  if ($('m-pause').classList.contains('show')) { $('b-resume').click(); return; }
  switch (App.screen) {
    case 's-game': $('b-pause').click(); break;
    case 's-setup': UI.show('s-home'); break;
    case 's-char': $('char-back').click(); break;
    case 's-join': UI.show('s-char'); break;
    case 's-lobby': Net.close(); UI.show('s-home'); break;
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
    if (e.target.closest('button, .joy, .waitlobby')) return;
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
    const me = Game.meP; if (!me || me.caught) return;
    if (me.role === 'seeker') Game.pressJerit();
    else { me.crouch = !me.crouch; Game.updateHud(); }
  });
  $('b-power').addEventListener('pointerdown', e => { e.preventDefault(); Game.pressPower(); });
  $('b-act').addEventListener('pointerdown', e => { e.preventDefault(); Game.pressAction(); });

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
    if (e.code === 'ArrowLeft') Game.look.yaw += 0.15;
    if (e.code === 'ArrowRight') Game.look.yaw -= 0.15;
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; if (App.screen === 's-game') applyKeys(); });
})();

UI.renderSetup();
