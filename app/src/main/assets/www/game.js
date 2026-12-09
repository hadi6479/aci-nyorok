'use strict';
// ---------------- Logik permainan: pergerakan, fasa, tangkap, kuasa, bot, rangkaian, HUD ----------------

const Game = {
  maze: null, players: new Map(), order: [], me: 'H', running: false, paused: false,
  phase: 'hide', tPhase: 0, seekTime: 120, elapsedSeek: 0, round: 0, cfg: null,
  input: { mx: 0, mz: 0, run: false },
  look: { yaw: 0, pitch: -0.15 },
  power: { cd: 0, kind: null, left: 0 }, jeritCd: 0,
  explored: null, netT: 0, mmT: 0, hudT: 0, trailT: 0, last: 0, raf: 0, worldReady: false,
  captionT: 0, toastT: 0, stamina: 1, caughtList: [],

  // ---------- mula pusingan ----------
  // setup: { seed, size, round, players:[{id,name,char,role,bot}] }
  start(setup, cfg) {
    this.cfg = cfg;
    this.round = setup.round || 0;
    this.me = Net.kind === 'solo' ? 'H' : Net.myId;
    this.isHost = Net.kind === 'solo' || Net.isHost;
    this.maze = new Maze(setup.seed, setup.size);
    if (!this.worldReady) { World.init($('view')); this.worldReady = true; }
    World.resize();
    World.build(this.maze);
    for (const p of this.players.values()) if (p.model) p.model.dispose();
    this.players.clear();
    this.order = [];
    const meRole = setup.players.find(p => p.id === this.me).role;
    let hiderIdx = 0;
    for (const sp of setup.players) {
      const c = CHAR_BY_ID[sp.char] || CHARS[0];
      const p = {
        id: sp.id, name: sp.name, char: c, role: sp.role, bot: !!sp.bot,
        x: 0, z: 0, yaw: 0, crouch: false, moving: false, running: false, kabus: false,
        caught: false, caughtAt: 0, caughtPlace: '', seenT: 0,
        tx: 0, tz: 0, tyaw: 0, stepT: 0, trail: [], ai: null, kabusUntil: 0, powerCd: 0,
      };
      const cell = sp.role === 'seeker' ? this.maze.spawnCells.seeker : this.maze.spawnCells.hiders[hiderIdx++ % 4];
      [p.x, p.z] = this.maze.cellCenter(cell[0], cell[1]);
      const od = this.maze.openDirs(cell[0], cell[1]);
      const o = od.length ? od[Math.floor(Math.random() * od.length)] : [0, -1];
      p.yaw = Math.atan2(-o[0], -o[1]);
      p.tx = p.x; p.tz = p.z; p.tyaw = p.yaw;
      // label: Pencari nampak oleh semua; penyorok hanya nampak oleh rakan penyorok
      let label = null, lcol = null;
      if (sp.id !== this.me) {
        if (sp.role === 'seeker') { label = 'PENCARI'; lcol = '#FF5A4A'; }
        else if (meRole === 'hider') { label = sp.name; lcol = c.color; }
      }
      p.model = World.makeChar(c.color, label, lcol);
      if (sp.role === 'seeker') World.addFlashlight(p.model);
      if (p.bot) p.ai = { mode: 'idle', pts: [], wp: null, spot: null, stuckT: 0, lastX: p.x, lastZ: p.z, visited: new Set(), jeritT: 15 + Math.random() * 10, scanT: 0, fleeT: 0, powerT: 8 };
      this.players.set(sp.id, p);
      this.order.push(sp.id);
    }
    const me = this.players.get(this.me);
    this.look.yaw = me.yaw; this.look.pitch = -0.12;
    this.phase = 'hide'; this.tPhase = hideTimeFor(setup.size); this.seekTime = seekTimeFor(setup.size); this.elapsedSeek = 0;
    this.power = { cd: 0, kind: null, left: 0 }; this.jeritCd = 0; this.stamina = 1;
    this.explored = new Uint8Array(this.maze.G * this.maze.G);
    this.caughtList = [];
    this.watching = false;
    this.input.mx = this.input.mz = 0; this.input.run = false;
    this.running = true; this.paused = false;
    this.ended = false;
    UI.gameStarted(me);
    Sound.init(); Sound.startMusic(); Sound.beep('start');
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(t => this.frame(t));
  },

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    Sound.stopMusic();
  },

  get meP() { return this.players.get(this.me); },
  seeker() { for (const p of this.players.values()) if (p.role === 'seeker') return p; return null; },
  hiders() { return [...this.players.values()].filter(p => p.role === 'hider'); },

  // ---------- gelung utama ----------
  frame(t) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(tt => this.frame(tt));
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (this.paused && Net.kind === 'solo') { World.render(); return; }
    this.update(dt);
    this.draw(dt);
  },

  update(dt) {
    const me = this.meP;
    // --- kawalan pemain sendiri ---
    const frozen = me.caught || (me.role === 'seeker' && this.phase === 'hide') || this.phase === 'end';
    me.yaw = this.look.yaw;
    if (!frozen) this.moveLocal(me, dt);
    else { me.moving = false; me.running = false; }
    this.power.cd = Math.max(0, this.power.cd - dt);
    this.jeritCd = Math.max(0, this.jeritCd - dt);
    if (this.power.left > 0) { this.power.left -= dt; if (this.power.left <= 0) { this.power.kind = null; } }
    me.kabus = this.power.kind === 'kabus' && this.power.left > 0;

    // --- hos: logik permainan ---
    if (this.isHost && this.phase !== 'end') {
      this.tPhase -= dt;
      if (this.phase === 'hide' && this.tPhase <= 0) this.setPhase('seek');
      else if (this.phase === 'seek') {
        this.elapsedSeek += dt;
        for (const p of this.players.values()) if (p.bot) this.botThink(p, dt);
        this.checkCatches(dt);
        if (this.tPhase <= 0) this.endRound('hiders');
        else if (this.hiders().every(h => h.caught)) this.endRound('seeker');
      } else if (this.phase === 'hide') {
        for (const p of this.players.values()) if (p.bot) this.botThink(p, dt);
      }
    } else if (!this.isHost && this.phase !== 'end') {
      this.tPhase -= dt;
      if (this.phase === 'seek') this.elapsedSeek += dt;
    }

    // --- pemain lain: lancarkan kedudukan (selain bot di hos) ---
    for (const p of this.players.values()) {
      if (p.id === this.me || (this.isHost && p.bot)) continue;
      const k = Math.min(1, dt * 12);
      p.x += (p.tx - p.x) * k; p.z += (p.tz - p.z) * k;
      p.yaw += angDiff(p.yaw, p.tyaw) * k;
    }

    // --- jejak (untuk kuasa JEJAK) ---
    this.trailT += dt;
    if (this.trailT > 0.5) {
      this.trailT = 0;
      for (const p of this.players.values()) { p.trail.push([p.x, p.z]); if (p.trail.length > 24) p.trail.shift(); }
    }

    // --- rangkaian ---
    this.netT += dt;
    if (Net.kind !== 'solo' && this.netT > 1 / 12) {
      this.netT = 0;
      if (this.isHost) {
        const arr = [];
        for (const p of this.players.values()) arr.push([p.id, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2), p.crouch ? 1 : 0, p.moving ? 1 : 0, p.running ? 1 : 0, p.kabus ? 1 : 0, p.caught ? 1 : 0]);
        Net.send({ t: 'ws', ph: this.phase, tm: +this.tPhase.toFixed(2), es: +this.elapsedSeek.toFixed(1), p: arr });
      } else if (!me.caught) {
        Net.send({ t: 'st', x: +me.x.toFixed(2), z: +me.z.toFixed(2), y: +me.yaw.toFixed(2), c: me.crouch ? 1 : 0, m: me.moving ? 1 : 0, r: me.running ? 1 : 0, k: me.kabus ? 1 : 0 });
      }
    }

    this.updateAudio(dt);
    this.markExplored(me);
    if (this.captionT > 0) { this.captionT -= dt; if (this.captionT <= 0) $('h-caption').style.display = 'none'; }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('h-toast').style.display = 'none'; }
  },

  moveLocal(me, dt) {
    const inp = this.input;
    const mag = Math.min(1, Math.hypot(inp.mx, inp.mz));
    const wantRun = inp.run && !me.crouch && mag > 0.2;
    if (wantRun && this.stamina > 0) this.stamina = Math.max(0, this.stamina - dt / 4);
    else this.stamina = Math.min(1, this.stamina + dt / 7);
    const running = wantRun && this.stamina > 0.02;
    const mult = 0.9 + me.char.sp / 600;
    const speed = (me.crouch ? 1.5 : running ? 5.0 : 3.2) * mult * (me.role === 'seeker' ? 1.05 : 1);
    if (mag > 0.08) {
      const y = me.yaw, fx = -Math.sin(y), fz = -Math.cos(y), rx = Math.cos(y), rz = -Math.sin(y);
      const vx = (fx * -inp.mz + rx * inp.mx), vz = (fz * -inp.mz + rz * inp.mx);
      const l = Math.hypot(vx, vz) || 1;
      this.maze.move(me, vx / l * speed * mag * dt, vz / l * speed * mag * dt, R_PLAYER);
      me.moving = true; me.running = running;
    } else { me.moving = false; me.running = false; }
  },

  setPhase(ph) {
    this.phase = ph;
    if (ph === 'seek') {
      this.tPhase = this.seekTime; this.elapsedSeek = 0;
      Sound.beep('start'); Vib.go(120);
      this.showToast(this.meP.role === 'seeker' ? 'CARI MEREKA!' : 'PENCARI DAH MULA CARI!', 2);
      if (this.isHost) Net.send({ t: 'phase', ph });
    }
  },

  // ---------- tangkap: penyorok muncul di skrin pencari ----------
  canSee(s, h) {
    if (h.caught) return false;
    const dx = h.x - s.x, dz = h.z - s.z, d = Math.hypot(dx, dz);
    if (d > VIS_DIST) return false;
    if (d > 1.2) {
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
      const cos = (dx * fx + dz * fz) / d;
      if (cos < Math.cos(VIS_HALF_FOV)) return false;
    }
    const ey = 1.6;
    const px = -dz / (d || 1), pz = dx / (d || 1);
    const pts = h.crouch
      ? [[0, 0.86], [0, 0.45], [0.22, 0.6], [-0.22, 0.6]]
      : [[0, 1.55], [0, 1.0], [0.28, 1.05], [-0.28, 1.05], [0, 0.4]];
    for (const [o, y] of pts) {
      if (this.maze.los(s.x, ey, s.z, h.x + px * o, y, h.z + pz * o)) return true;
    }
    return false;
  },
  checkCatches(dt) {
    const s = this.seeker();
    if (!s) return;
    for (const h of this.hiders()) {
      if (h.caught) continue;
      if (this.canSee(s, h)) { h.seenT += dt; if (h.seenT >= CATCH_SEEN) this.catchHider(h, s); }
      else h.seenT = Math.max(0, h.seenT - dt * 2);
    }
  },
  catchHider(h, s) {
    const place = this.maze.placeName(h.x, h.z);
    const at = this.elapsedSeek;
    this.onCaught(h.id, place, at);
    Net.send({ t: 'caught', id: h.id, place, at });
  },
  onCaught(id, place, at) {
    const h = this.players.get(id);
    if (!h || h.caught) return;
    h.caught = true; h.caughtPlace = place; h.caughtAt = at; h.crouch = false;
    this.caughtList.push(id);
    Sound.beep('caught');
    if (id === this.me) { Vib.go(400); this.showToast('ANDA DIJUMPAI!', 2); this.watching = false; this.input.mx = this.input.mz = 0; }
    else this.showToast(h.name.toUpperCase() + ' DIJUMPAI!', 2);
    if (this.meP.role === 'seeker') Vib.go(80);
  },

  // ---------- jerit ----------
  pressJerit() {
    const me = this.meP;
    if (me.role !== 'seeker' || this.phase !== 'seek' || this.jeritCd > 0) return;
    this.jeritCd = JERIT_COOLDOWN;
    this.doJerit(true);
    Net.send({ t: 'jerit' });
  },
  doJerit(mine) {
    Sound.jerit(1);
    const cap = $('h-caption');
    cap.innerHTML = '<b>“Di mana korang haaa…?”</b><small>' + (mine ? 'Semua penyorok dengar bergema' : 'Pencari menjerit — bergema satu maze') + '</small>';
    cap.style.display = 'block';
    this.captionT = 3.2;
    if (!mine) Vib.go(60);
  },

  // ---------- kuasa khas ----------
  pressPower() {
    const me = this.meP;
    if (this.power.cd > 0 || me.caught || this.phase === 'end') return;
    if (me.role === 'seeker' && this.phase === 'hide') return;
    const k = me.char.power;
    this.power = { cd: POWER_COOLDOWN, kind: k, left: POWER_TIME[k] };
    Sound.beep('power');
  },
  opponents() {
    const me = this.meP;
    return [...this.players.values()].filter(p => p.id !== this.me && !p.caught && p.role !== me.role && !p.kabus);
  },

  // ---------- bunyi ----------
  updateAudio(dt) {
    const me = this.meP;
    const viewer = me.caught ? (this.seeker() || me) : me;
    const y = this.look.yaw, rx = Math.cos(y), rz = -Math.sin(y);
    let seekerD = 99;
    for (const p of this.players.values()) {
      if (p.role === 'seeker' && p.id !== this.me) seekerD = Math.hypot(p.x - me.x, p.z - me.z);
      if (!p.moving) { p.stepT = 0; continue; }
      p.stepT -= dt;
      if (p.stepT > 0) continue;
      p.stepT = p.crouch ? 0.7 : p.running ? 0.32 : 0.5;
      if (p.id === this.me) { Sound.footstep(p.crouch ? 0.04 : 0.12, 0); continue; }
      const dx = p.x - viewer.x, dz = p.z - viewer.z, d = Math.hypot(dx, dz) || 1;
      let base, maxD;
      if (me.role === 'hider' && p.role === 'seeker') { base = 0.9; maxD = 34; }
      else if (me.role === 'seeker') { base = p.crouch ? 0 : p.running ? 0.6 : 0.22; maxD = p.running ? 18 : 9; }
      else { base = p.crouch ? 0.05 : 0.25; maxD = 12; }
      let v = base * Math.pow(clamp(1 - d / maxD, 0, 1), 1.4);
      if (v > 0.01 && !this.maze.los(viewer.x, 1.2, viewer.z, p.x, 1.0, p.z)) v *= 0.55;
      Sound.footstep(v, (dx * rx + dz * rz) / d);
    }
    // ketegangan muzik
    let tension = 0.08;
    if (me.role === 'hider' && !me.caught) tension = this.phase === 'hide' ? 0.25 : clamp(1 - seekerD / 24, 0.1, 1);
    if (this.phase === 'seek' && this.tPhase < 30) tension = Math.max(tension, 0.6);
    Sound.setTension(tension);
    this.seekerDist = seekerD;
  },

  markExplored(me) {
    const G = this.maze.G;
    const bx = Math.floor(me.x / BLOCK), bz = Math.floor(me.z / BLOCK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const x = bx + i, z = bz + j;
      if (x >= 0 && z >= 0 && x < G && z < G) this.explored[z * G + x] = 1;
    }
  },

  // ---------- lukis ----------
  draw(dt) {
    const me = this.meP;
    for (const p of this.players.values()) {
      const m = p.model;
      m.group.position.set(p.x, 0, p.z);
      m.group.rotation.y = p.yaw;
      m.setCrouch(p.crouch);
      m.setGhost(p.caught);
      // pencari tak nampak penyorok yang dah ditangkap? nampak sebagai hantu
      if (p.caught && p.model.sprite && !p.model.caughtLabel) {
        p.model.group.remove(p.model.sprite);
        const sp = World.makeLabel(p.name + ' ✕', '#B9C1E8'); sp.position.y = 2.1; p.model.group.add(sp);
        p.model.sprite = sp; p.model.caughtLabel = true;
      }
    }
    // kamera orang ketiga
    const focus = me.caught ? (this.seeker() || me) : me;
    const yaw = me.caught ? focus.yaw : this.look.yaw;
    const pitch = this.look.pitch;
    const headY = focus.crouch ? 1.05 : 1.6;
    const cp = Math.cos(pitch);
    const bx = Math.sin(yaw), bz = Math.cos(yaw);
    const want = 2.9;
    const hd = this.maze.rayFree(focus.x, focus.z, bx, bz, want * cp);
    const camY = clamp(headY + 0.35 - Math.sin(pitch) * want, 0.4, WALL_H - 0.15);
    World.setCamera(focus.x + bx * hd, camY, focus.z + bz * hd, yaw, pitch);
    // kamera terlalu dekat: jadikan badan sendiri lut sinar
    if (!me.caught) { me.model.mat.opacity = hd < 1.3 ? 0.35 : 1; me.model.mat.depthWrite = hd >= 1.3; }
    World.playerLight.position.set(focus.x, 2.2, focus.z);
    World.render();

    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.1; this.updateHud(); this.drawMinimap(); }
  },

  showToast(text, secs) {
    const t = $('h-toast'); t.textContent = text; t.style.display = 'block'; this.toastT = secs;
  },

  updateHud() {
    const me = this.meP;
    const hiders = this.hiders();
    const caught = hiders.filter(h => h.caught).length;
    // kiraan
    if (me.role === 'seeker') {
      $('h-count-l').innerHTML = 'Penyorok<br>dijumpai'; $('h-count-n').textContent = caught + '/' + hiders.length;
    } else {
      $('h-count-l').innerHTML = me.caught ? 'Anda<br>dijumpai' : 'Penyorok<br>bertahan';
      $('h-count-n').textContent = (hiders.length - caught) + '/' + hiders.length;
    }
    const dots = $('h-dots');
    const want = hiders.map(h => h.char.color + (h.caught ? 'x' : '')).join();
    if (dots.dataset.k !== want) {
      dots.dataset.k = want;
      dots.innerHTML = hiders.map(h => '<i class="' + (h.caught ? 'out' : '') + '" style="background:' + (h.caught ? 'transparent' : h.char.color) + ';border-color:' + h.char.color + '"></i>').join('');
    }
    // pemasa
    const tEl = $('h-timer');
    tEl.textContent = fmtTime(this.tPhase);
    tEl.classList.toggle('hot', this.phase === 'seek' && this.tPhase < 30);
    const role = $('h-role');
    if (this.phase === 'hide') {
      role.textContent = me.role === 'seeker' ? 'PENCARI · TUTUP MATA' : 'CEPAT MENYOROK!';
      role.style.color = me.role === 'seeker' ? '#FF7A59' : '#C6F432';
    } else {
      role.textContent = me.caught ? 'MENONTON PENCARI' : me.role === 'seeker' ? 'ANDA PENCARI' : 'ANDA PENYOROK';
      role.style.color = me.role === 'seeker' ? '#FF7A59' : '#C6F432';
    }
    // tutup mata
    const blind = $('blind');
    if (me.role === 'seeker' && this.phase === 'hide') {
      blind.style.display = 'flex';
      $('blind-t').textContent = 'Anda PENCARI. Tutup mata… penyorok sedang lari menyorok!';
      $('blind-n').textContent = Math.max(1, Math.ceil(this.tPhase));
    } else blind.style.display = 'none';
    // lobi menunggu untuk penyorok yang dah dijumpai
    $('joy').style.display = me.caught ? 'none' : ''; document.querySelector('.actions').style.display = me.caught ? 'none' : '';
    const wl = $('waitlobby'), lb = $('b-waitlobby');
    if (me.caught && this.phase !== 'end') {
      wl.style.display = this.watching ? 'none' : 'flex';
      lb.style.display = this.watching ? 'block' : 'none';
      $('wl-time').textContent = fmtTime(this.tPhase);
      const rows = this.order.map(id => {
        const p = this.players.get(id);
        const st = p.role === 'seeker' ? 'Pencari · sedang mencari' : p.caught ? 'Dijumpai · ' + fmtTime(p.caughtAt) + (p.caughtPlace ? ' · ' + p.caughtPlace : '') : 'Masih menyorok…';
        return '<div class="wl-row"><i style="background:' + p.char.color + '"></i><b>' + esc(p.name) + (id === this.me ? ' (anda)' : '') + '</b><span>' + esc(st) + '</span></div>';
      }).join('');
      if (wl.dataset.k !== rows) { wl.dataset.k = rows; $('wl-list').innerHTML = rows; }
    } else { wl.style.display = 'none'; lb.style.display = 'none'; }
    // status duduk & tapak kaki (penyorok)
    const st = $('h-status'), steps = $('h-steps');
    if (me.role === 'hider' && !me.caught) {
      st.style.display = 'block';
      st.textContent = me.crouch ? 'Duduk · kepala tersorok' : 'Berdiri · kepala nampak!';
      st.style.background = me.crouch ? '#C6F432' : '#FF5A4A';
      steps.style.display = 'flex';
      const s = this.seeker();
      const d = this.seekerDist;
      let lvl = 0;
      if (this.phase === 'seek' && s && s.moving) lvl = d < 6 ? 5 : d < 12 ? 4 : d < 20 ? 3 : d < 30 ? 2 : 1;
      const cols = ['#7BE0B5', '#C6F432', '#FFD15C', '#FF9A59', '#FF5A4A'];
      [...steps.querySelectorAll('.steps-bars i')].forEach((b, i) => { b.style.background = i < lvl ? cols[lvl - 1] : ''; });
      const w = $('h-steps-w');
      w.textContent = lvl === 0 ? 'Senyap' : ['Jauh', 'Jauh', 'Makin dekat', 'Dekat!', 'Sangat dekat!'][lvl - 1];
      w.style.color = lvl ? cols[lvl - 1] : '#B9C1E8';
    } else { st.style.display = 'none'; steps.style.display = 'none'; }
    // butang
    $('run-sub').textContent = Math.round(this.stamina * 100) + '%';
    const a2 = $('b-a2');
    if (me.role === 'seeker') {
      const ready = this.jeritCd <= 0 && this.phase === 'seek';
      a2.className = 'act' + (ready ? ' warn' : '');
      a2.innerHTML = 'JERIT<small>' + (this.phase !== 'seek' ? '—' : ready ? 'Tekan!' : Math.ceil(this.jeritCd) + 's') + '</small>';
    } else {
      a2.className = 'act' + (me.crouch ? ' lit' : '');
      a2.innerHTML = (me.crouch ? 'DUDUK' : 'BERDIRI') + '<small>' + (me.crouch ? 'tekan bangun' : 'tekan duduk') + '</small>';
    }
    const pw = $('b-power');
    const ready = this.power.cd <= 0 && !me.caught && !(me.role === 'seeker' && this.phase === 'hide');
    pw.classList.toggle('ready', ready);
    $('power-name').textContent = me.char.pname;
    $('power-sub').textContent = ready ? 'Tekan!' : this.power.cd > 0 ? Math.ceil(this.power.cd) + 's' : '—';
    $('power-ring').style.strokeDashoffset = String(251.3 * (this.power.cd / POWER_COOLDOWN));
    const lbl = $('mm-label');
    if (this.power.kind && this.power.left > 0) { lbl.textContent = POWER_LABEL[this.power.kind] + ' · ' + Math.ceil(this.power.left) + 's'; lbl.style.color = '#FF7A59'; }
    else { lbl.textContent = 'Peta: hanya anda'; lbl.style.color = ''; }
  },

  drawMinimap() {
    const cv = $('minimap'), g = cv.getContext('2d');
    const W = cv.width, me = this.meP, maze = this.maze, G = maze.G;
    g.clearRect(0, 0, W, W);
    const full = this.power.kind === 'peta' && this.power.left > 0;
    const span = full ? G : 15;
    const px = W / span;
    const mbx = me.x / BLOCK, mbz = me.z / BLOCK;
    const ox = full ? 0 : mbx - span / 2, oz = full ? 0 : mbz - span / 2;
    const toS = (x, z) => [(x / BLOCK - ox) * px, (z / BLOCK - oz) * px];
    const x0 = Math.max(0, Math.floor(ox)), z0 = Math.max(0, Math.floor(oz));
    const x1 = Math.min(G - 1, Math.ceil(ox + span)), z1 = Math.min(G - 1, Math.ceil(oz + span));
    for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
      const k = bz * G + bx;
      if (!full && !this.explored[k]) continue;
      g.fillStyle = maze.blocks[k] ? '#4A5AB8' : '#1B2350';
      g.fillRect((bx - ox) * px, (bz - oz) * px, px + 0.5, px + 0.5);
      if (!full) { const l = maze.propGrid.get(k); if (l) { g.fillStyle = '#B07A45'; for (const i of l) { const p = maze.props[i]; const [sx, sz] = toS(p.x, p.z); g.fillRect(sx - 3, sz - 3, 6, 6); } } }
    }
    const opp = this.opponents();
    const pk = this.power.left > 0 ? this.power.kind : null;
    const dot = (x, z, col, r) => {
      let [sx, sz] = toS(x, z);
      sx = clamp(sx, 6, W - 6); sz = clamp(sz, 6, W - 6);
      g.fillStyle = col; g.beginPath(); g.arc(sx, sz, r, 0, Math.PI * 2); g.fill();
    };
    if (pk === 'radar') opp.forEach(p => dot(p.x, p.z, p.char.color, 7));
    if (pk === 'gema') opp.filter(p => Math.hypot(p.x - me.x, p.z - me.z) < 10 * 2 * BLOCK).forEach(p => dot(p.x, p.z, p.char.color, 7));
    if (pk === 'jejak') opp.forEach(p => { g.fillStyle = p.char.color; p.trail.forEach(([x, z], i) => { const [sx, sz] = toS(x, z); g.globalAlpha = 0.3 + 0.7 * i / p.trail.length; g.fillRect(sx - 3, sz - 3, 6, 6); }); g.globalAlpha = 1; });
    if (pk === 'kompas' && opp.length) {
      let best = opp[0], bd = 1e9;
      opp.forEach(p => { const d = Math.hypot(p.x - me.x, p.z - me.z); if (d < bd) { bd = d; best = p; } });
      const [cx, cz] = toS(me.x, me.z), a = Math.atan2(best.z - me.z, best.x - me.x);
      g.strokeStyle = '#FFD15C'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx, cz); g.lineTo(cx + Math.cos(a) * 70, cz + Math.sin(a) * 70); g.stroke();
      g.fillStyle = '#FFD15C'; g.beginPath(); const tx = cx + Math.cos(a) * 84, tz = cz + Math.sin(a) * 84;
      g.moveTo(tx, tz); g.lineTo(tx - Math.cos(a - 0.5) * 18, tz - Math.sin(a - 0.5) * 18); g.lineTo(tx - Math.cos(a + 0.5) * 18, tz - Math.sin(a + 0.5) * 18); g.fill();
    }
    // diri sendiri
    const [sx, sz] = toS(me.x, me.z);
    const y = this.look.yaw;
    g.fillStyle = me.char.color;
    g.beginPath(); g.arc(sx, sz, full ? 5 : 8, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(sx - Math.sin(y) * 16, sz - Math.cos(y) * 16); g.lineTo(sx - Math.sin(y + 2.4) * 8, sz - Math.cos(y + 2.4) * 8); g.lineTo(sx - Math.sin(y - 2.4) * 8, sz - Math.cos(y - 2.4) * 8); g.fill();
  },

  // ---------- tamat ----------
  endRound(win) {
    if (this.phase === 'end') return;
    const res = this.order.map(id => {
      const p = this.players.get(id);
      return { id, name: p.name, char: p.char.id, role: p.role, caught: p.caught, place: p.caught ? p.caughtPlace : this.maze.placeName(p.x, p.z), at: p.caughtAt, bot: p.bot };
    });
    const data = { win, res, round: this.round };
    Net.send({ t: 'end', data });
    this.onEnd(data);
  },
  onEnd(data) {
    this.phase = 'end';
    setTimeout(() => {
      this.stop();
      UI.showResult(data);
    }, 1600);
    const me = this.meP;
    const iWon = (data.win === 'seeker') === (me.role === 'seeker');
    Sound.beep(iWon ? 'win' : 'caught');
    this.showToast(data.win === 'seeker' ? 'SEMUA DIJUMPAI!' : 'MASA TAMAT!', 2);
  },

  // ---------- mesej rangkaian (dalam permainan) ----------
  onNet(from, m) {
    if (!this.running && m.t !== 'end') return;
    if (this.isHost) {
      if (m.t === 'st') {
        const p = this.players.get(from); if (!p || p.caught) return;
        p.tx = m.x; p.tz = m.z; p.tyaw = m.y; p.crouch = !!m.c; p.moving = !!m.m; p.running = !!m.r; p.kabus = !!m.k;
        p.x = m.x; p.z = m.z; p.yaw = m.y;
      } else if (m.t === 'jerit') {
        const p = this.players.get(from);
        if (p && p.role === 'seeker') { this.doJerit(false); Net.send({ t: 'jerit' }); }
      }
      return;
    }
    // pemain biasa
    if (m.t === 'ws') {
      if (this.phase !== 'end') {
        if (m.ph !== this.phase && m.ph === 'seek') this.setPhase('seek');
        this.phase = m.ph; this.tPhase = m.tm; this.elapsedSeek = m.es;
      }
      for (const a of m.p) {
        const p = this.players.get(a[0]); if (!p) continue;
        if (a[0] !== this.me) { p.tx = a[1]; p.tz = a[2]; p.tyaw = a[3]; p.crouch = !!a[4]; p.moving = !!a[5]; p.running = !!a[6]; p.kabus = !!a[7]; }
        if (a[8] && !p.caught) this.onCaught(p.id, '', this.elapsedSeek);
      }
    } else if (m.t === 'caught') {
      const p = this.players.get(m.id);
      if (p && !p.caught) this.onCaught(m.id, m.place, m.at);
      else if (p) { p.caughtPlace = m.place; p.caughtAt = m.at; }
    } else if (m.t === 'jerit') {
      if (this.meP.role !== 'seeker') this.doJerit(false);
    } else if (m.t === 'phase') {
      if (this.phase !== m.ph) this.setPhase(m.ph);
    } else if (m.t === 'end') {
      this.onEnd(m.data);
    }
  },

  // =====================================================================
  //  BOT
  // =====================================================================
  botThink(p, dt) {
    if (p.caught) { p.moving = false; return; }
    if (p.role === 'hider') this.botHider(p, dt); else this.botSeeker(p, dt);
    p.kabus = p.kabusUntil > this.elapsedSeek;
  },
  botFollow(p, dt, speed) {
    const ai = p.ai;
    if (!ai.wp) {
      if (ai.pts && ai.pts.length) { ai.wp = ai.pts.shift(); ai.wpFinal = ai.pts.length === 0; }
      else { p.moving = false; return true; }
    }
    const dx = ai.wp[0] - p.x, dz = ai.wp[1] - p.z, d = Math.hypot(dx, dz);
    if (d < (ai.wpFinal ? 0.2 : 0.4)) { ai.wp = null; return false; }
    const step = Math.min(d, speed * dt);
    this.maze.move(p, dx / d * step, dz / d * step, R_PLAYER);
    const want = Math.atan2(-dx, -dz);
    p.yaw += angDiff(p.yaw, want) * Math.min(1, dt * 6);
    p.moving = true;
    // tersangkut?
    ai.stuckT += dt;
    if (ai.stuckT > 0.8) {
      if (Math.hypot(p.x - ai.lastX, p.z - ai.lastZ) < 0.25) {
        ai.stuckN = (ai.stuckN || 0) + 1;
        if (ai.wpFinal) { ai.wp = null; ai.stuckN = 0; p.moving = false; return true; }
        ai.wp = null;
        if (ai.stuckN > 3) { ai.pts = []; ai.repath = true; ai.stuckN = 0; }
        else {
          // anjak sedikit ke arah rawak supaya terlepas dari bucu barang
          const a = Math.random() * Math.PI * 2;
          this.maze.move(p, Math.cos(a) * 0.4, Math.sin(a) * 0.4, R_PLAYER);
        }
      } else ai.stuckN = 0;
      ai.stuckT = 0; ai.lastX = p.x; ai.lastZ = p.z;
    }
    return false;
  },
  pickSpot(p, avoid) {
    const maze = this.maze;
    const [cx, cz] = maze.cellOf(p.x, p.z);
    const { dist } = maze.bfsFrom(cx, cz);
    const sk = this.seeker();
    const sd = sk ? maze.bfsFrom(...maze.cellOf(sk.x, sk.z)).dist : null;
    const taken = new Set([...this.players.values()].filter(o => o !== p && o.ai && o.ai.spot).map(o => o.ai.spot));
    let best = null, bs = -1e9;
    for (const s of maze.hideSpots) {
      if (taken.has(s)) continue;
      const k = s.cell[1] * maze.n + s.cell[0];
      const dm = dist[k]; if (dm < 0) continue;
      const reach = avoid ? 14 : 11;
      let score = s.good * 6 + Math.random() * 10 - Math.max(0, dm - reach) * 4;
      if (sd) score += Math.min(sd[k], 14) * (avoid ? 2.5 : 0.6);
      if (avoid && sd && sd[k] < 5) score -= 40;
      if (score > bs) { bs = score; best = s; }
    }
    if (!best) {
      // tiada tempat kosong: cari sudut lorong yang jauh dari pencari
      let bd = -1;
      for (let i = 0; i < 30; i++) {
        const c = [Math.floor(Math.random() * maze.n), Math.floor(Math.random() * maze.n)];
        const k = c[1] * maze.n + c[0];
        const score = (sd ? sd[k] : 0) + Math.random() * 3;
        if (dist[k] >= 0 && score > bd && ![...taken].some(t => t.cell[0] === c[0] && t.cell[1] === c[1])) {
          bd = score; const [x, z] = maze.cellCenter(c[0], c[1]);
          best = { x: x + (Math.random() - 0.5) * 1.6, z: z + (Math.random() - 0.5) * 1.6, face: Math.random() * 6.28, cell: c, kind: 'lorong', good: 0 };
        }
      }
    }
    return best;
  },
  // laluan titik demi titik; untuk lorong buntu, pusing di tepi barang ke belakangnya
  route(p, spot, cellTarget) {
    const m = this.maze;
    const from = m.cellOf(p.x, p.z);
    const to = spot ? spot.cell : cellTarget;
    const cells = m.path(from, to);
    const pts = cells.map(c => m.cellCenter(c[0], c[1]));
    if (spot) {
      if (spot.good === 3) {
        if (pts.length) pts.pop();
        const [cx, cz] = m.cellCenter(spot.cell[0], spot.cell[1]);
        const od = m.openDirs(spot.cell[0], spot.cell[1]);
        if (od.length === 1) {
          const [ox, oz] = od[0], sg = (p.id.charCodeAt(p.id.length - 1) % 2) ? 1 : -1;
          const qx = -oz * sg, qz = ox * sg;
          if (!(from[0] === spot.cell[0] && from[1] === spot.cell[1])) pts.push([cx + ox * 0.95 + qx * 1.12, cz + oz * 0.95 + qz * 1.12]);
          pts.push([cx - ox * 0.75 + qx * 1.12, cz - oz * 0.75 + qz * 1.12]);
        }
      }
      pts.push([spot.x, spot.z]);
    }
    p.ai.pts = pts; p.ai.wp = null;
  },
  goToSpot(p, spot) {
    const ai = p.ai;
    ai.spot = spot;
    this.route(p, spot);
    ai.mode = 'goto';
    p.crouch = false;
  },
  botHider(p, dt) {
    const ai = p.ai;
    if (ai.mode === 'idle') { const s = this.pickSpot(p, false); if (s) this.goToSpot(p, s); else ai.mode = 'hide'; }
    if (ai.mode === 'goto' || ai.mode === 'flee') {
      const fast = this.phase === 'hide' || ai.mode === 'flee';
      p.running = fast;
      const done = this.botFollow(p, dt, fast ? 4.6 : 3.0);
      if (ai.repath) { ai.repath = false; if (ai.spot) this.goToSpot(p, ai.spot); }
      if (done) { ai.mode = 'hide'; p.crouch = true; p.moving = false; p.running = false; if (ai.spot) p.yaw = ai.spot.face; }
      return;
    }
    // sedang menyorok
    p.moving = false; p.crouch = true;
    if (this.phase !== 'seek') return;
    const s = this.seeker(); if (!s) return;
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    ai.fleeT -= dt;
    if (d < 8 && ai.fleeT <= 0) {
      ai.fleeT = 7;
      const towards = Math.cos(Math.atan2(-(p.x - s.x), -(p.z - s.z)) - s.yaw) > 0.5;
      if (towards && Math.random() < 0.3 && p.seenT === 0) {
        const spot = this.pickSpot(p, true);
        if (spot && spot !== ai.spot) { this.goToSpot(p, spot); ai.mode = 'flee'; if (p.char.power === 'kabus') p.kabusUntil = this.elapsedSeek + 12; }
      }
    }
  },
  botSeeker(p, dt) {
    const ai = p.ai;
    if (this.phase !== 'seek') { p.moving = false; return; }
    const maze = this.maze;
    ai.visited.add(maze.cellOf(p.x, p.z).join());
    // jerit sekali-sekala
    ai.jeritT -= dt;
    if (ai.jeritT <= 0) { ai.jeritT = 18 + Math.random() * 14; this.doJerit(false); Net.send({ t: 'jerit' }); }
    // kuasa: tahu arah penyorok
    ai.powerT -= dt;
    let hint = null;
    const alive = this.hiders().filter(h => !h.caught && !h.kabus);
    if (ai.powerT <= 0 && alive.length) { ai.powerT = POWER_COOLDOWN; ai.hintT = POWER_TIME[p.char.power] || 5; }
    if (ai.hintT > 0) {
      ai.hintT -= dt;
      let bd = 1e9; alive.forEach(h => { const d = Math.hypot(h.x - p.x, h.z - p.z); if (d < bd) { bd = d; hint = h; } });
    }
    // dengar penyorok berlari
    for (const h of alive) if (h.running && Math.hypot(h.x - p.x, h.z - p.z) < 16) hint = h;
    ai.retargetT = (ai.retargetT || 0) - dt;
    if (hint && ai.retargetT <= 0) {
      ai.retargetT = 1.5; ai.scanT = 0;
      const c = maze.cellOf(hint.x, hint.z);
      this.route(p, null, c); ai.pts.push([hint.x, hint.z]); ai.goal = c; ai.goalHint = hint.id;
    }
    if (ai.scanT > 0) {
      ai.scanT -= dt; p.moving = false;
      p.yaw += dt * 2.6;
      return;
    }
    if (!ai.goal || ai.repath) {
      ai.repath = false; ai.goalHint = null;
      const [cx, cz] = maze.cellOf(p.x, p.z);
      const { dist } = maze.bfsFrom(cx, cz);
      // sasaran: sel yang belum dilawati paling dekat; tempat sorok diutamakan
      const spotAt = new Map();
      for (const sp of maze.hideSpots) { const key = sp.cell.join(); if (!spotAt.has(key)) spotAt.set(key, sp); }
      let best = null, bestSpot = null, bs = 1e9;
      for (let z = 0; z < maze.n; z++) for (let x = 0; x < maze.n; x++) {
        const key = x + ',' + z;
        if (ai.visited.has(key)) continue;
        const k = z * maze.n + x;
        if (dist[k] <= 0) continue;
        const sp = spotAt.get(key);
        const sc = dist[k] - (sp ? 2.5 : 0) + Math.random() * 2;
        if (sc < bs) { bs = sc; best = [x, z]; bestSpot = sp || null; }
      }
      if (!best) {
        ai.visited.clear();
        const c = [Math.floor(Math.random() * maze.n), Math.floor(Math.random() * maze.n)];
        ai.goal = c; this.route(p, null, c);
      } else if (bestSpot) {
        ai.goal = best; this.route(p, bestSpot);
      } else {
        ai.goal = best; this.route(p, null, best);
      }
    }
    const done = this.botFollow(p, dt, 3.1);
    if (done) { ai.goal = null; ai.goalHint = null; ai.scanT = 1.1 + Math.random() * 0.8; }
  },
};
