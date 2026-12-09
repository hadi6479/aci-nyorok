'use strict';
// ---------------- Logik permainan: pergerakan, fasa, tangkap, kuasa, bot, rangkaian, HUD ----------------

const Game = {
  map: null, players: new Map(), order: [], me: 'H', running: false, paused: false,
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
    this.map = makeMap(setup.map || 'maze', setup.seed, setup.size);
    if (!this.worldReady) { World.init($('view')); this.worldReady = true; }
    World.resize();
    World.build(this.map);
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
        caught: false, caughtAt: 0, caughtPlace: '', seenT: 0, hid: -1,
        tx: 0, tz: 0, tyaw: 0, stepT: 0, trail: [], ai: null, kabusUntil: 0, powerCd: 0,
      };
      const sp0 = sp.role === 'seeker' ? this.map.spawnSeeker : this.map.spawnHiders[hiderIdx++ % 4];
      [p.x, p.z] = this.map.freeNear(sp0[0], sp0[1], R_PLAYER);
      p.yaw = this.map.spawnYaw(p.x, p.z);
      p.tx = p.x; p.tz = p.z; p.tyaw = p.yaw;
      // label: Pencari nampak oleh semua; penyorok hanya nampak oleh rakan penyorok
      let label = null, lcol = null;
      if (sp.id !== this.me) {
        if (sp.role === 'seeker') { label = 'PENCARI'; lcol = '#FF5A4A'; }
        else if (meRole === 'hider') { label = sp.name; lcol = c.color; }
      }
      p.model = World.makeChar(c.color, label, lcol);
      if (sp.role === 'seeker') World.addFlashlight(p.model);
      if (p.bot) p.ai = { mode: 'idle', pts: [], wp: null, spot: null, stuckT: 0, lastX: p.x, lastZ: p.z, visited: new Set(), checked: new Map(), jeritT: 15 + Math.random() * 10, scanT: 0, fleeT: 0, powerT: 8, sg: Math.random() < 0.5 ? 1 : -1 };
      this.players.set(sp.id, p);
      this.order.push(sp.id);
    }
    const me = this.players.get(this.me);
    this.look.yaw = me.yaw; this.look.pitch = -0.12;
    this.phase = 'hide'; this.tPhase = hideTimeFor(setup.size); this.seekTime = seekTimeFor(setup.size); this.elapsedSeek = 0;
    this.power = { cd: 0, kind: null, left: 0 }; this.jeritCd = 0; this.stamina = 1;
    this.explored = new Uint8Array(this.map.G * this.map.G);
    this.checkCd = 0;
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
    if (!frozen && me.hid >= 0) {
      // dalam kontena: tolak joystick untuk keluar
      me.moving = false; me.running = false;
      if (Math.hypot(this.input.mx, this.input.mz) > 0.75) this.exitContainer(me);
    } else if (!frozen) this.moveLocal(me, dt);
    else { me.moving = false; me.running = false; }
    this.checkCd = Math.max(0, this.checkCd - dt);
    World.animate(dt);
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
        for (const p of this.players.values()) arr.push([p.id, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2), p.crouch ? 1 : 0, p.moving ? 1 : 0, p.running ? 1 : 0, p.kabus ? 1 : 0, p.caught ? 1 : 0, p.hid]);
        Net.send({ t: 'ws', ph: this.phase, tm: +this.tPhase.toFixed(2), es: +this.elapsedSeek.toFixed(1), p: arr });
      } else if (!me.caught) {
        Net.send({ t: 'st', x: +me.x.toFixed(2), z: +me.z.toFixed(2), y: +me.yaw.toFixed(2), c: me.crouch ? 1 : 0, m: me.moving ? 1 : 0, r: me.running ? 1 : 0, k: me.kabus ? 1 : 0, h: me.hid });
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
      this.map.move(me, vx / l * speed * mag * dt, vz / l * speed * mag * dt, R_PLAYER);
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
    if (h.hid >= 0) {
      // dalam kontena: hanya nampak jika pintu terbuka
      const pr = this.map.props[h.hid];
      if (!pr || pr.cont !== 'door' || !pr.open) return false;
      const e = (pr.rot % 2 ? pr.hx : pr.hz) - 0.25;
      const tx = pr.x + pr.fx * e, tz = pr.z + pr.fz * e;
      const d = Math.hypot(tx - s.x, tz - s.z);
      if (d > VIS_DIST) return false;
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
      if (d > 1.2 && ((tx - s.x) * fx + (tz - s.z) * fz) / d < Math.cos(VIS_HALF_FOV)) return false;
      // mesti di depan almari (bukan di belakangnya)
      if ((s.x - pr.x) * pr.fx + (s.z - pr.z) * pr.fz < 0) return false;
      return this.map.los(s.x, 1.6, s.z, tx, Math.min(1.1, pr.h * 0.5), tz, pr.idx);
    }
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
      if (this.map.los(s.x, ey, s.z, h.x + px * o, y, h.z + pz * o)) return true;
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
    const pr = h.hid >= 0 ? this.map.props[h.hid] : null;
    const place = pr ? pr.inside : this.map.placeName(h.x, h.z);
    const at = this.elapsedSeek;
    this.onCaught(h.id, place, at);
    Net.send({ t: 'caught', id: h.id, place, at });
  },
  onCaught(id, place, at) {
    const h = this.players.get(id);
    if (!h || h.caught) return;
    if (h.hid >= 0) { const pr = this.map.props[h.hid]; if (pr) { const [fx, fz] = this.map.freeNear(...this.map.frontPoint(pr), R_PLAYER); h.x = h.tx = fx; h.z = h.tz = fz; } h.hid = -1; }
    h.caught = true; h.caughtPlace = place; h.caughtAt = at; h.crouch = false;
    this.caughtList.push(id);
    Sound.beep('caught');
    if (id === this.me) { Vib.go(400); this.showToast('ANDA DIJUMPAI!', 2); this.watching = false; this.input.mx = this.input.mz = 0; }
    else this.showToast(h.name.toUpperCase() + ' DIJUMPAI!', 2);
    if (this.meP.role === 'seeker') Vib.go(80);
  },

  // ---------- barang untuk menyorok (almari, katil, meja, loker...) ----------
  nearContainer(p) {
    let best = null, bd = 1.0;
    for (const i of this.map.containers) {
      const pr = this.map.props[i];
      const d = this.map.distToProp(pr, p.x, p.z);
      if (d < bd) { bd = d; best = pr; }
    }
    return best;
  },
  occupant(idx) { for (const p of this.players.values()) if (p.hid === idx && !p.caught) return p; return null; },
  setDoor(idx, open, relay) {
    const pr = this.map.props[idx]; if (!pr || pr.cont !== 'door') return;
    if (pr.open !== open) Sound.door(open);
    pr.open = open; World.setDoor(idx, open);
    if (this.isHost) { if (relay !== false) Net.send({ t: 'door', i: idx, o: open ? 1 : 0 }); }
    else if (relay) Net.send({ t: 'door', i: idx, o: open ? 1 : 0 });
  },
  enterContainer(p, pr) {
    if (this.occupant(pr.idx)) return false;
    p.hid = pr.idx; p.x = pr.x; p.z = pr.z; p.tx = pr.x; p.tz = pr.z; p.crouch = true; p.moving = false; p.running = false;
    p.yaw = Math.atan2(-pr.fx, -pr.fz) + Math.PI;
    return true;
  },
  exitContainer(p) {
    const pr = this.map.props[p.hid];
    p.hid = -1; p.crouch = false;
    if (!pr) return;
    if (pr.cont === 'door' && !pr.open) this.setDoor(pr.idx, true, true);
    const [x, z] = this.map.freeNear(...this.map.frontPoint(pr), R_PLAYER);
    p.x = p.tx = x; p.z = p.tz = z;
  },
  // butang tindakan: label ikut keadaan
  actionFor(me) {
    if (me.caught || this.phase === 'end') return null;
    if (me.role === 'seeker') {
      if (this.phase !== 'seek') return null;
      const pr = this.nearContainer(me); if (!pr) return null;
      return { label: 'PERIKSA', sub: pr.name, run: () => { if (this.checkCd > 0) return; this.checkCd = 0.8; if (this.isHost) this.doCheck(me, pr.idx); else { Net.send({ t: 'check', i: pr.idx }); if (pr.cont === 'door') this.setDoor(pr.idx, true, false); } } };
    }
    if (me.hid >= 0) {
      const pr = this.map.props[me.hid];
      if (pr.cont === 'door') {
        if (pr.open) return { label: 'TUTUP', sub: 'pintu ' + pr.name, run: () => this.setDoor(pr.idx, false, true) };
        return { label: 'KELUAR', sub: 'buka pintu', run: () => this.exitContainer(me) };
      }
      return { label: 'KELUAR', sub: pr.name, run: () => this.exitContainer(me) };
    }
    const pr = this.nearContainer(me); if (!pr) return null;
    const occ = this.occupant(pr.idx);
    if (pr.cont === 'door') {
      if (!pr.open) return { label: 'BUKA', sub: pr.name, run: () => this.setDoor(pr.idx, true, true) };
      if (occ) return { label: 'PENUH', sub: occ.name + ' di dalam', run: () => {}, off: true };
      return { label: 'MASUK', sub: pr.name, run: () => this.enterContainer(me, pr) };
    }
    if (occ) return { label: 'PENUH', sub: occ.name + ' di sini', run: () => {}, off: true };
    return { label: 'SOROK', sub: pr.inside.toLowerCase(), run: () => this.enterContainer(me, pr) };
  },
  pressAction() {
    const me = this.meP, a = this.actionFor(me);
    if (a && !a.off) { a.run(); this.updateHud(); }
  },
  // pencari periksa satu barang (hos sahaja yang tentukan)
  doCheck(s, idx) {
    const pr = this.map.props[idx]; if (!pr) return;
    if (pr.cont === 'door') this.setDoor(idx, true, true);
    const occ = this.occupant(idx);
    if (occ) this.catchHider(occ, s);
    Net.send({ t: 'checked', i: idx, f: occ ? 1 : 0, by: s.id });
    if (s.id === this.me && !occ) this.showToast('Kosong!', 1.2);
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
    cap.innerHTML = '<b>“Di mana korang haaa…?”</b><small>' + (mine ? 'Semua penyorok dengar bergema' : 'Pencari menjerit — bergema satu kawasan') + '</small>';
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
      if (v > 0.01 && !this.map.los(viewer.x, 1.2, viewer.z, p.x, 1.0, p.z)) v *= 0.55;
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
    const m = this.map, G = m.G, B = m.B, r = Math.max(1, Math.ceil(3 / B));
    const bx = Math.floor(me.x / B), bz = Math.floor(me.z / B);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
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
      m.setCrouch(p.crouch || p.hid >= 0);
      m.setGhost(p.caught);
      if (p.hid >= 0) {
        const pr = this.map.props[p.hid];
        m.group.visible = !!(pr && pr.cont === 'door' && pr.open && pr.h > 1.6);
      } else m.group.visible = true;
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
    const hd = this.map.rayFree(focus.x, focus.z, bx, bz, want * cp);
    const camY = clamp(headY + 0.35 - Math.sin(pitch) * want, 0.4, this.map.T && this.map.T.outdoor ? 3.1 : this.map.wallH - 0.15);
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
    $('joy').style.display = me.caught ? 'none' : ''; if (me.caught) $('b-act').style.display = 'none'; document.querySelector('.actions').style.display = me.caught ? 'none' : '';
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
      const hp = me.hid >= 0 ? this.map.props[me.hid] : null;
      if (hp) {
        const exposed = hp.cont === 'door' && hp.open;
        st.textContent = hp.inside + (exposed ? ' · pintu TERBUKA!' : ' · tersorok') + ' (tolak joystick untuk keluar)';
        st.style.background = exposed ? '#FF5A4A' : '#C6F432';
      } else {
        st.textContent = me.crouch ? 'Duduk · kepala tersorok' : 'Berdiri · kepala nampak!';
        st.style.background = me.crouch ? '#C6F432' : '#FF5A4A';
      }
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
    // butang tindakan (sorok / buka / tutup / periksa)
    const act = this.actionFor(me), ab = $('b-act');
    if (act) {
      ab.style.display = 'flex';
      ab.className = 'act ctx' + (act.off ? ' off' : '') + (me.role === 'seeker' ? ' seek' : '');
      $('act-l').textContent = act.label; $('act-s').textContent = act.sub;
    } else ab.style.display = 'none';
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
    const W = cv.width, me = this.meP, map = this.map, G = map.G, B = map.B;
    g.clearRect(0, 0, W, W);
    const full = this.power.kind === 'peta' && this.power.left > 0;
    const span = full ? G : Math.round(45 / B);
    const px = W / span;
    const mbx = me.x / B, mbz = me.z / B;
    const ox = full ? 0 : mbx - span / 2, oz = full ? 0 : mbz - span / 2;
    const toS = (x, z) => [(x / B - ox) * px, (z / B - oz) * px];
    const x0 = Math.max(0, Math.floor(ox)), z0 = Math.max(0, Math.floor(oz));
    const x1 = Math.min(G - 1, Math.ceil(ox + span)), z1 = Math.min(G - 1, Math.ceil(oz + span));
    const seenProps = new Set();
    for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
      const k = bz * G + bx;
      if (!full && !this.explored[k]) continue;
      const v = map.blocks[k];
      g.fillStyle = v === 1 ? (map.dark ? '#4A5AB8' : '#8A93C9') : v === 2 ? '#E8E2D0' : (map.dark ? '#1B2350' : '#2A3468');
      g.fillRect((bx - ox) * px, (bz - oz) * px, px + 0.5, px + 0.5);
      const l = map.propGrid.get(k);
      if (l) for (const i of l) seenProps.add(i);
    }
    for (const i of seenProps) {
      const p = map.props[i]; if (p.removed || !p.solid) continue;
      const [sx, sz] = toS(p.x - p.hx, p.z - p.hz);
      g.fillStyle = p.cont ? '#FFB86B' : '#B07A45';
      g.fillRect(sx, sz, Math.max(3, p.hx * 2 / B * px), Math.max(3, p.hz * 2 / B * px));
    }
    const opp = this.opponents();
    const pk = this.power.left > 0 ? this.power.kind : null;
    const dot = (x, z, col, r) => {
      let [sx, sz] = toS(x, z);
      sx = clamp(sx, 6, W - 6); sz = clamp(sz, 6, W - 6);
      g.fillStyle = col; g.beginPath(); g.arc(sx, sz, r, 0, Math.PI * 2); g.fill();
    };
    if (pk === 'radar') opp.forEach(p => dot(p.x, p.z, p.char.color, 7));
    if (pk === 'gema') opp.filter(p => Math.hypot(p.x - me.x, p.z - me.z) < 10 * this.map.cellSize).forEach(p => dot(p.x, p.z, p.char.color, 7));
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
      return { id, name: p.name, char: p.char.id, role: p.role, caught: p.caught, place: p.caught ? p.caughtPlace : (p.hid >= 0 && this.map.props[p.hid] ? this.map.props[p.hid].inside : this.map.placeName(p.x, p.z)), at: p.caughtAt, bot: p.bot };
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
        p.tx = m.x; p.tz = m.z; p.tyaw = m.y; p.crouch = !!m.c; p.moving = !!m.m; p.running = !!m.r; p.kabus = !!m.k; p.hid = m.h == null ? -1 : m.h;
        p.x = m.x; p.z = m.z; p.yaw = m.y;
      } else if (m.t === 'jerit') {
        const p = this.players.get(from);
        if (p && p.role === 'seeker') { this.doJerit(false); Net.send({ t: 'jerit' }); }
      } else if (m.t === 'door') {
        this.setDoor(m.i, !!m.o, true);
      } else if (m.t === 'check') {
        const p = this.players.get(from);
        if (p && p.role === 'seeker') this.doCheck(p, m.i);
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
        if (a[0] !== this.me) { p.tx = a[1]; p.tz = a[2]; p.tyaw = a[3]; p.crouch = !!a[4]; p.moving = !!a[5]; p.running = !!a[6]; p.kabus = !!a[7]; p.hid = a[9] == null ? -1 : a[9]; }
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
    } else if (m.t === 'door') {
      this.setDoor(m.i, !!m.o, false);
    } else if (m.t === 'checked') {
      if (m.by === this.me && !m.f) this.showToast('Kosong!', 1.2);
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
    this.map.move(p, dx / d * step, dz / d * step, R_PLAYER);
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
          this.map.move(p, Math.cos(a) * 0.4, Math.sin(a) * 0.4, R_PLAYER);
        }
      } else ai.stuckN = 0;
      ai.stuckT = 0; ai.lastX = p.x; ai.lastZ = p.z;
    }
    return false;
  },
  pickSpot(p, avoid) {
    const map = this.map, sk = this.seeker();
    const dB = map.distField(p.x, p.z);
    const dS = sk ? map.distField(sk.x, sk.z) : null;
    const takenProps = new Set(), takenSpots = new Set();
    for (const o of this.players.values()) { if (o === p) continue; if (o.hid >= 0) takenProps.add(o.hid); if (o.ai && o.ai.spot) { takenSpots.add(o.ai.spot); if (o.ai.spot.prop != null) takenProps.add(o.ai.spot.prop); } }
    const reach = this.phase === 'hide' ? Math.max(20, this.tPhase * 4.0) : 30;
    let best = null, bs = -1e9;
    for (const s of map.hideSpots) {
      if (takenSpots.has(s) || (s.prop != null && takenProps.has(s.prop))) continue;
      const dm = dB(s.x, s.z); if (dm < 0) continue;
      let score = s.good * 6 + (s.cont ? 4 : 0) + Math.random() * 10 - Math.max(0, dm - reach) * 0.7;
      if (dS) { const ds = dS(s.x, s.z); score += Math.min(Math.max(ds, 0), 40) * (avoid ? 0.8 : 0.2); if (avoid && ds >= 0 && ds < 12) score -= 40; }
      if (score > bs) { bs = score; best = s; }
    }
    if (!best) {
      let bd = -1;
      for (const t of map.exploreTargets) {
        const ds = dS ? dS(t.x, t.z) : 0;
        const sc = ds + Math.random() * 6;
        if (dB(t.x, t.z) >= 0 && sc > bd) { bd = sc; best = { x: t.x, z: t.z, face: Math.random() * 6.28, kind: 'lorong', good: 0 }; }
      }
    }
    return best;
  },
  route(p, target) {
    p.ai.pts = this.map.route(p.x, p.z, target, p.ai.sg);
    p.ai.wp = null;
  },
  goToSpot(p, spot) {
    const ai = p.ai;
    if (p.hid >= 0) this.exitContainer(p);
    ai.spot = spot;
    this.route(p, { x: spot.x, z: spot.z, spot });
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
      if (done) {
        ai.mode = 'hide'; p.crouch = true; p.moving = false; p.running = false;
        if (ai.spot) {
          p.yaw = ai.spot.face;
          if (ai.spot.cont) {
            const pr = this.map.props[ai.spot.prop];
            if (pr && !this.occupant(pr.idx)) { this.enterContainer(p, pr); if (pr.cont === 'door') this.setDoor(pr.idx, false, true); }
            else { ai.spot = null; ai.mode = 'idle'; }
          }
        }
      }
      return;
    }
    // sedang menyorok
    p.moving = false; p.crouch = true;
    if (p.hid >= 0) { const pr = this.map.props[p.hid]; if (pr && pr.cont === 'door' && pr.open && this.phase !== 'end') { ai.doorT = (ai.doorT || 0) + dt; if (ai.doorT > 0.6) { ai.doorT = 0; this.setDoor(pr.idx, false, true); } } }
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
    const map = this.map;
    // tanda sasaran berdekatan sebagai sudah dilawati
    ai.markT = (ai.markT || 0) - dt;
    if (ai.markT <= 0) {
      ai.markT = 0.3;
      for (const t of map.exploreTargets) if (!ai.visited.has(t.key) && Math.abs(t.x - p.x) < 2.6 && Math.abs(t.z - p.z) < 2.6 && !(t.spot && t.spot.cont)) ai.visited.add(t.key);
      // periksa kontena yang dekat
      const pr = this.nearContainer(p);
      if (pr) {
        const last = ai.checked.get(pr.idx) || -99;
        if (this.elapsedSeek - last > 25 && Math.random() < 0.5) { ai.checked.set(pr.idx, this.elapsedSeek); this.doCheck(p, pr.idx); for (const t of map.exploreTargets) if (t.spot && t.spot.prop === pr.idx) ai.visited.add(t.key); }
      }
    }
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
      let tgt = { x: hint.x, z: hint.z };
      if (hint.hid >= 0) { const pr = map.props[hint.hid]; if (pr) { const [fx, fz] = map.frontPoint(pr); tgt = { x: fx, z: fz }; ai.checked.delete(pr.idx); } }
      this.route(p, tgt); ai.goal = tgt; ai.goalHint = hint.id;
    }
    if (ai.scanT > 0) {
      ai.scanT -= dt; p.moving = false;
      p.yaw += dt * 2.6;
      return;
    }
    if (!ai.goal || ai.repath) {
      ai.repath = false; ai.goalHint = null;
      const dB = map.distField(p.x, p.z);
      let best = null, bs = 1e9;
      for (const t of map.exploreTargets) {
        if (ai.visited.has(t.key)) continue;
        const d = dB(t.x, t.z); if (d < 0) continue;
        const sc = d - (t.spot ? (t.spot.cont ? 8 : 4) : 0) + Math.random() * 3;
        if (sc < bs) { bs = sc; best = t; }
      }
      if (!best) { ai.visited.clear(); ai.checked.clear(); best = map.exploreTargets[Math.floor(Math.random() * map.exploreTargets.length)]; }
      ai.goal = best;
      this.route(p, { x: best.x, z: best.z, spot: best.spot });
      ai.goalKey = best.key;
    }
    const done = this.botFollow(p, dt, 3.1);
    if (done) { if (ai.goalKey) ai.visited.add(ai.goalKey); ai.goal = null; ai.goalKey = null; ai.goalHint = null; ai.scanT = 0.9 + Math.random() * 0.8; }
  },
};
