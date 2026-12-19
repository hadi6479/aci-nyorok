'use strict';
// ---------------- Logik permainan 5v5: pasukan, dua pusingan, kejar & sentuh, Tiang Ibu, poin, bot ----------------

const Game = {
  map: null, players: new Map(), order: [], me: 'H', running: false, paused: false,
  phase: 'hide', tPhase: 0, seekTime: RULES.seekTime, elapsedSeek: 0, round: 0, rounds: 2, setup: null, cfg: null,
  input: { mx: 0, mz: 0, run: false, hold: false },
  look: { yaw: 0, pitch: -0.15 },
  power: { cd: 0, kind: null, left: 0 }, jeritCd: 0,
  explored: null, netT: 0, ptsT: 0, hudT: 0, trailT: 0, last: 0, raf: 0, worldReady: false,
  captionT: 0, toastT: 0, stamina: 1, match: null, signals: [], specIdx: 0, myHold: 0,

  // ---------- mula pusingan ----------
  // setup: { seed, size, round, rounds, mode, diff, hidersTeam, match, players:[{id,name,char,team,bot}] }
  start(setup, cfg) {
    this.cfg = cfg; this.setup = setup;
    this.round = setup.round || 0; this.rounds = setup.rounds || 2;
    this.me = Net.kind === 'solo' ? 'H' : Net.myId;
    this.isHost = Net.kind === 'solo' || Net.isHost;
    if (this.round === 0 || !this.match) this.match = { pts: {}, stats: {}, teamPts: { A: 0, B: 0 } };
    if (setup.match) this.match = JSON.parse(JSON.stringify(setup.match));
    this.map = makeMap('maze', setup.seed, setup.size);
    if (!this.worldReady) { World.init($('view')); this.worldReady = true; }
    World.resize();
    World.build(this.map);
    for (const p of this.players.values()) if (p.model) p.model.dispose();
    this.players.clear();
    this.order = [];
    const meSp = setup.players.find(p => p.id === this.me) || setup.players[0];
    const myTeam = meSp.team;
    const diff = { mudah: 0.85, sederhana: 1, susah: 1.12 }[setup.diff] || 1;
    let hi = 0, si = 0;
    const hSpawns = this.map.spawnHiders.slice(0, 4).sort(() => mulberry32(setup.seed + this.round)() - 0.5);
    for (const sp of setup.players) {
      const c = CHAR_BY_ID[sp.char] || CHARS[0];
      const role = sp.team === setup.hidersTeam ? 'hider' : 'seeker';
      const p = {
        id: sp.id, name: sp.name, char: c, team: sp.team, role, bot: !!sp.bot,
        x: 0, z: 0, yaw: 0, crouch: false, moving: false, running: false, kabus: false,
        caught: false, safe: false, caughtAt: 0, caughtPlace: '', hid: -1, holding: false, holdT: 0,
        glareAcc: 0, glare: 0, surv: 0, chased: false, chaseClear: 0, escapeCd: 0,
        tx: 0, tz: 0, tyaw: 0, stepT: 0, trail: [], ai: null, kabusUntil: 0, skill: diff,
      };
      if (!this.match.pts[sp.id]) this.match.pts[sp.id] = 0;
      if (!this.match.stats[sp.id]) this.match.stats[sp.id] = { c: 0, s: 0, f: 0, e: 0 };
      const sp0 = role === 'seeker' ? this.map.spawnSeekers[si++ % this.map.spawnSeekers.length] : hSpawns[hi++ % hSpawns.length];
      [p.x, p.z] = this.map.freeNear(sp0[0] + (Math.random() - 0.5) * 1.2, sp0[1] + (Math.random() - 0.5) * 1.2, R_PLAYER);
      p.yaw = role === 'seeker' ? Math.atan2(-(p.x - this.map.ibu[0]), -(p.z - this.map.ibu[1])) + Math.PI : this.map.spawnYaw(p.x, p.z);
      p.tx = p.x; p.tz = p.z; p.tyaw = p.yaw;
      // label: kawan sepasukan (hijau) sentiasa; lawan Pencari (merah) nampak oleh penyorok; penyorok lawan tiada label
      let label = null, lcol = null;
      if (sp.id !== this.me) {
        if (sp.team === myTeam) { label = sp.name; lcol = '#7CF5B0'; }
        else if (role === 'seeker') { label = sp.name + ' · PENCARI'; lcol = '#FF6B6B'; }
      }
      p.model = World.makeChar(c, { label, labelColor: lcol, seeker: role === 'seeker' });
      if (p.bot) p.ai = this.newAi(p);
      this.players.set(sp.id, p);
      this.order.push(sp.id);
    }
    const me = this.meP;
    this.look.yaw = me.yaw; this.look.pitch = -0.12;
    this.phase = 'hide'; this.tPhase = RULES.hideTime; this.seekTime = RULES.seekTime; this.elapsedSeek = 0;
    this.power = { cd: 0, kind: null, left: 0 }; this.jeritCd = 0; this.stamina = 1;
    this.explored = new Uint8Array(this.map.G * this.map.G);
    this.teamVisited = new Set();
    this.signals = []; this.specIdx = 0; this.myHold = 0;
    this.checkCd = 0; this.caughtList = []; this.ibuOpen = false; this.ended = false;
    this.input.mx = this.input.mz = 0; this.input.run = false; this.input.hold = false;
    this.running = true; this.paused = false;
    World.setIbu(false);
    UI.gameStarted(me);
    Sound.init(); Sound.startMusic(); Sound.beep('start');
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(t => this.frame(t));
  },
  newAi(p) {
    return { mode: 'idle', pts: [], wp: null, spot: null, stuckT: 0, lastX: p.x, lastZ: p.z, visited: new Set(), checked: new Map(), jeritT: 15 + Math.random() * 10, scanT: 0, fleeT: 0, powerT: 8, sg: Math.random() < 0.5 ? 1 : -1, ibuT: 3 + Math.random() * 6, chaseT: 0, tiredT: 0, guardT: 20 + Math.random() * 20 };
  },

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    Sound.stopMusic();
  },

  get meP() { return this.players.get(this.me); },
  seekers() { return [...this.players.values()].filter(p => p.role === 'seeker'); },
  hiders() { return [...this.players.values()].filter(p => p.role === 'hider'); },
  activeHiders() { return this.hiders().filter(h => !h.caught && !h.safe); },
  nearestSeeker(p, needLos) {
    let best = null, bd = 1e9;
    for (const s of this.players.values()) {
      if (s.role !== 'seeker') continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < bd && (!needLos || this.map.los(s.x, 1.5, s.z, p.x, 1.0, p.z))) { bd = d; best = s; }
    }
    return [best, bd];
  },
  distIbu(p) { return Math.hypot(p.x - this.map.ibu[0], p.z - this.map.ibu[1]); },
  // dalam permainan (bukan tertangkap / selamat)
  out(p) { return p.caught || p.safe; },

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
    const frozen = this.out(me) || (me.role === 'seeker' && this.phase === 'hide') || this.phase === 'end' || me.glare > 0 || this.phase === 'inter';
    me.yaw = this.look.yaw;
    if (!frozen && me.hid >= 0) {
      me.moving = false; me.running = false;
      if (Math.hypot(this.input.mx, this.input.mz) > 0.75) this.exitContainer(me);
    } else if (!frozen) this.moveLocal(me, dt);
    else { me.moving = false; me.running = false; }
    // tahan SELAMAT
    me.holding = !!(this.input.hold && this.canHold(me));
    if (me.holding) { this.myHold += dt; me.moving = false; } else this.myHold = 0;
    this.checkCd = Math.max(0, this.checkCd - dt);
    World.animate(dt);
    this.power.cd = Math.max(0, this.power.cd - dt);
    this.jeritCd = Math.max(0, this.jeritCd - dt);
    if (this.power.left > 0) { this.power.left -= dt; if (this.power.left <= 0) this.power.kind = null; }
    me.kabus = this.power.kind === 'kabus' && this.power.left > 0;

    // --- hos: logik permainan ---
    if (this.phase === 'hide' || this.phase === 'seek') {
      this.tPhase -= dt;
      if (this.phase === 'seek') this.elapsedSeek += dt;
    }
    if (this.isHost && (this.phase === 'hide' || this.phase === 'seek')) {
      for (const p of this.players.values()) if (p.bot) this.botThink(p, dt);
      if (this.phase === 'hide' && this.tPhase <= 0) this.setPhase('seek');
      else if (this.phase === 'seek') this.hostSeek(dt);
    }
    if (!this.ibuOpen && this.phase === 'seek' && this.elapsedSeek >= RULES.ibuOpenAt) this.openIbu();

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
    this.netT += dt; this.ptsT += dt;
    if (Net.kind !== 'solo' && this.netT > 1 / 12 && this.phase !== 'inter') {
      this.netT = 0;
      if (this.isHost) {
        const arr = [];
        for (const p of this.players.values()) arr.push([p.id, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(2), p.crouch ? 1 : 0, p.moving ? 1 : 0, p.running ? 1 : 0, p.kabus ? 1 : 0, p.caught ? 1 : 0, p.hid, p.safe ? 1 : 0, +p.glare.toFixed(1), +p.holdT.toFixed(1)]);
        const msg = { t: 'ws', ph: this.phase, tm: +this.tPhase.toFixed(2), es: +this.elapsedSeek.toFixed(1), p: arr };
        if (this.ptsT > 1) { this.ptsT = 0; msg.pts = this.match.pts; }
        Net.send(msg);
      } else if (!this.out(me)) {
        Net.send({ t: 'st', x: +me.x.toFixed(2), z: +me.z.toFixed(2), y: +me.yaw.toFixed(2), c: me.crouch ? 1 : 0, m: me.moving ? 1 : 0, r: me.running ? 1 : 0, k: me.kabus ? 1 : 0, h: me.hid, hd: me.holding ? 1 : 0 });
      }
    }

    this.updateAudio(dt);
    this.markExplored();
    this.signals = this.signals.filter(s => (s.t -= dt) > 0);
    if (this.captionT > 0) { this.captionT -= dt; if (this.captionT <= 0) $('h-caption').style.display = 'none'; }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('h-toast').style.display = 'none'; }
    if (this.phase === 'inter') UI.tickInter(dt);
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
      this.showToast(this.meP.role === 'seeker' ? 'CARI & TANGKAP MEREKA!' : 'PENCARI DAH MULA CARI!', 2);
      if (this.isHost) Net.send({ t: 'phase', ph });
    }
  },
  openIbu() {
    this.ibuOpen = true; World.setIbu(true); Sound.beep('open');
    const me = this.meP;
    this.showCaption('TIANG IBU DIBUKA!', me.role === 'hider' ? 'Lari ke tengah, tahan SELAMAT 3 saat' : 'Jaga Tiang Ibu, tapi jangan berdiri lama di situ');
  },

  // ---------- hos: fasa cari ----------
  hostSeek(dt) {
    const hiders = this.hiders(), seekers = this.seekers();
    // silau (anti-camping)
    for (const s of seekers) {
      if (s.glare > 0) { s.glare = Math.max(0, s.glare - dt); continue; }
      if (this.ibuOpen && this.distIbu(s) < RULES.glareRadius) {
        s.glareAcc += dt;
        if (s.glareAcc >= RULES.glareAfter) { s.glareAcc = 0; s.glare = RULES.glareTime; this.onGlare(s.id); Net.send({ t: 'glare', id: s.id }); }
      } else s.glareAcc = Math.max(0, s.glareAcc - dt * 0.5);
    }
    // tangkap dengan sentuh
    for (const h of hiders) {
      if (this.out(h) || h.hid >= 0) continue;
      for (const s of seekers) {
        if (s.glare > 0) continue;
        if (Math.hypot(s.x - h.x, s.z - h.z) < RULES.catchDist) { this.catchHider(h, s, false); break; }
      }
    }
    // SELAMAT di Tiang Ibu
    for (const h of hiders) {
      if (this.out(h)) { h.holdT = 0; continue; }
      if (h.holding && this.canHold(h)) { h.holdT += dt; if (h.holdT >= RULES.safeHold) this.makeSafe(h); }
      else h.holdT = 0;
    }
    // poin bertahan & lepas daripada kejaran
    for (const h of hiders) {
      if (this.out(h)) continue;
      h.surv += dt;
      while (h.surv >= 10) { h.surv -= 10; this.addPts(h.id, PTS.survive10, null); }
      h.escapeCd = Math.max(0, h.escapeCd - dt);
      const [s, d] = this.nearestSeeker(h, true);
      if (s && d < 6 && h.hid < 0) { h.chased = true; h.chaseClear = 0; }
      else if (h.chased) {
        const [s2, d2] = this.nearestSeeker(h, false);
        if (!s2 || d2 > 10 || !this.map.los(s2.x, 1.5, s2.z, h.x, 1.0, h.z)) {
          h.chaseClear += dt;
          if (h.chaseClear > 3) { h.chased = false; if (h.escapeCd <= 0) { h.escapeCd = 20; this.match.stats[h.id].e++; this.addPts(h.id, PTS.escape, 'Lepas!'); } }
        } else h.chaseClear = 0;
      }
    }
    // tamat?
    const active = hiders.filter(h => !this.out(h)).length, safe = hiders.filter(h => h.safe).length, need = safeNeed(hiders.length);
    if (safe >= need) this.endRound('hiders');
    else if (active === 0) this.endRound('seekers');
    else if (this.tPhase <= 0) this.endRound('hiders');
  },
  canHold(p) {
    return p.role === 'hider' && !this.out(p) && this.phase === 'seek' && this.ibuOpen && p.hid < 0 && this.distIbu(p) < RULES.ibuRadius + 0.4;
  },
  addPts(id, n, why) {
    const m = this.match; if (!m.pts[id] && m.pts[id] !== 0) m.pts[id] = 0;
    const room = Math.max(0, RULES.maxPerMatch - m.pts[id]);
    n = Math.min(n, room); if (n <= 0) return;
    m.pts[id] += n;
    if (why) { const pl = this.players.get(id); if (id === this.me) this.onPts(n, why); else if (pl && !pl.bot && Net.kind !== 'solo') Net.sendTo(id, { t: 'pt', n, why }); }
  },
  onPts(n, why) {
    const el = $('h-pts'); el.textContent = '+' + n + ' ' + why; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    Sound.beep('point');
  },
  catchHider(h, s, hidden) {
    const pr = h.hid >= 0 ? this.map.props[h.hid] : null;
    const place = pr ? pr.inside : this.map.placeName(h.x, h.z);
    const at = this.elapsedSeek;
    const nearIbu = this.distIbu(h) < 8;
    this.match.stats[s.id].c++;
    this.addPts(s.id, nearIbu ? PTS.catchIbu : PTS.catch, nearIbu ? 'Tangkap dekat Tiang Ibu!' : 'Tangkap!');
    if (hidden) this.addPts(s.id, PTS.catchHidden, 'Jumpa tempat sorok!');
    this.onCaught(h.id, place, at, s.id);
    Net.send({ t: 'caught', id: h.id, place, at, by: s.id });
  },
  onCaught(id, place, at, by) {
    const h = this.players.get(id);
    if (!h || h.caught) return;
    if (h.hid >= 0) { const pr = this.map.props[h.hid]; if (pr) { const [fx, fz] = this.map.freeNear(...this.map.frontPoint(pr), R_PLAYER); h.x = h.tx = fx; h.z = h.tz = fz; } h.hid = -1; }
    h.caught = true; h.caughtPlace = place; h.caughtAt = at; h.crouch = false; h.holdT = 0; h.holding = false; h.chased = false;
    this.caughtList.push(id);
    Sound.beep('caught');
    const by2 = by ? this.players.get(by) : null;
    if (id === this.me) { Vib.go(400); this.showToast('ANDA DITANGKAP!', 2); this.input.mx = this.input.mz = 0; this.input.hold = false; }
    else this.showToast(h.name.toUpperCase() + ' DITANGKAP' + (by2 ? ' OLEH ' + by2.name.toUpperCase() : '') + '!', 1.8);
    if (by === this.me) Vib.go(80);
  },
  makeSafe(h) {
    h.safe = true; h.holdT = 0; h.holding = false;
    this.match.stats[h.id].s++;
    this.addPts(h.id, PTS.safe, 'Selamat di Tiang Ibu!');
    // bebaskan seorang kawan yang tertangkap (paling awal)
    const freedP = this.hiders().filter(x => x.caught).sort((a, b) => a.caughtAt - b.caughtAt)[0];
    let freed = null;
    if (freedP) {
      const sp = this.farSpawn();
      const [fx, fz] = this.map.freeNear(sp[0], sp[1], R_PLAYER);
      freed = { id: freedP.id, x: +fx.toFixed(2), z: +fz.toFixed(2) };
      this.match.stats[h.id].f++;
      this.addPts(h.id, PTS.free, 'Bebaskan ' + freedP.name + '!');
    }
    this.onSafe(h.id, freed);
    Net.send({ t: 'safe', id: h.id, freed });
  },
  farSpawn() {
    let best = this.map.spawnHiders[0], bd = -1;
    for (const sp of this.map.spawnHiders) {
      let md = 1e9; for (const s of this.seekers()) md = Math.min(md, Math.hypot(s.x - sp[0], s.z - sp[1]));
      if (md > bd) { bd = md; best = sp; }
    }
    return best;
  },
  onSafe(id, freed) {
    const h = this.players.get(id); if (!h) return;
    h.safe = true; h.holdT = 0;
    Sound.beep('safe');
    if (id === this.me) { Vib.go(200); this.showToast('ANDA SELAMAT!', 2); this.input.hold = false; }
    else this.showToast(h.name.toUpperCase() + ' SELAMAT!', 1.8);
    if (freed) {
      const f = this.players.get(freed.id);
      if (f) {
        f.caught = false; f.x = f.tx = freed.x; f.z = f.tz = freed.z; f.crouch = false; f.surv = 0;
        if (f.model.caughtLabel) { f.model.group.remove(f.model.sprite); f.model.sprite = null; f.model.caughtLabel = false; if (f.team === this.meP.team && f.id !== this.me) { const sp = World.makeLabel(f.name, '#7CF5B0'); sp.position.y = 2.05; f.model.group.add(sp); f.model.sprite = sp; } }
        if (f.ai) f.ai = this.newAi(f);
        if (freed.id === this.me) { this.look.yaw = this.map.spawnYaw(f.x, f.z); this.showCaption('ANDA DIBEBASKAN!', h.name + ' selamatkan anda. Lari!'); Vib.go(150); }
      }
    }
  },
  onGlare(id) {
    const s = this.players.get(id); if (!s) return;
    s.glare = RULES.glareTime;
    if (id === this.me) { Sound.beep('glare'); Vib.go(200); this.showToast('SILAU! Jangan berkawal lama di Tiang Ibu', 2.2); }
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
  occupant(idx) { for (const p of this.players.values()) if (p.hid === idx && !this.out(p)) return p; return null; },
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
  actionFor(me) {
    if (this.out(me) || this.phase !== 'seek' && this.phase !== 'hide') return null;
    if (me.role === 'seeker') {
      if (this.phase !== 'seek' || me.glare > 0) return null;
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
  doCheck(s, idx) {
    const pr = this.map.props[idx]; if (!pr) return;
    if (pr.cont === 'door') this.setDoor(idx, true, true);
    const occ = this.occupant(idx);
    if (occ && occ.role === 'hider') this.catchHider(occ, s, true);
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
    this.showCaption('“Di mana korang haaa…?”', mine ? 'Semua penyorok dengar bergema' : 'Pencari menjerit, bergema satu kawasan');
    if (!mine) Vib.go(60);
  },
  showCaption(big, small) {
    const cap = $('h-caption');
    cap.innerHTML = '<b>' + esc(big) + '</b><small>' + esc(small) + '</small>';
    cap.style.display = 'block'; this.captionT = 3.2;
  },

  // ---------- isyarat pasukan ----------
  sendSignal(k) {
    const me = this.meP; if (this.out(me) || this.phase === 'end') return;
    const s = { t: 'sig', k, x: +me.x.toFixed(1), z: +me.z.toFixed(1), team: me.team, from: me.name };
    this.onSignal(s);
    Net.send(s);
  },
  onSignal(s) {
    if (s.team !== this.meP.team) return;
    this.signals.push({ k: s.k, x: s.x, z: s.z, t: 6 });
    const word = { sini: 'Sini!', bahaya: 'Bahaya!', lari: 'Lari!' }[s.k] || s.k;
    this.showToast(s.from + ': ' + word, 1.6);
    Sound.beep('tick');
  },

  // ---------- kuasa khas ----------
  pressPower() {
    const me = this.meP;
    if (this.power.cd > 0 || this.out(me) || this.phase === 'end' || this.phase === 'inter') return;
    if (me.role === 'seeker' && this.phase === 'hide') return;
    const k = me.char.power;
    this.power = { cd: POWER_COOLDOWN, kind: k, left: POWER_TIME[k] };
    Sound.beep('power');
  },
  opponents() {
    const me = this.meP;
    return [...this.players.values()].filter(p => p.team !== me.team && !this.out(p) && !p.kabus);
  },

  // ---------- bunyi ----------
  updateAudio(dt) {
    const me = this.meP;
    const viewer = this.focus || me;
    const y = this.look.yaw, rx = Math.cos(y), rz = -Math.sin(y);
    let seekerD = 99;
    for (const p of this.players.values()) {
      if (p.role === 'seeker' && p.id !== this.me) seekerD = Math.min(seekerD, Math.hypot(p.x - me.x, p.z - me.z));
      if (!p.moving || p.safe) { p.stepT = 0; continue; }
      p.stepT -= dt;
      if (p.stepT > 0) continue;
      p.stepT = p.crouch ? 0.7 : p.running ? 0.32 : 0.5;
      if (p.id === this.me) { Sound.footstep(p.crouch ? 0.04 : 0.12, 0); continue; }
      const dx = p.x - viewer.x, dz = p.z - viewer.z, d = Math.hypot(dx, dz) || 1;
      let base, maxD;
      if (p.role === 'seeker') { base = me.role === 'hider' ? 0.9 : 0.35; maxD = me.role === 'hider' ? 30 : 14; }       // but berat
      else if (me.role === 'seeker') { base = p.crouch ? 0 : p.running ? 0.6 : 0.22; maxD = p.running ? 18 : 9; }
      else { base = p.crouch ? 0.05 : 0.22; maxD = 12; }                                                                   // tapak perlahan
      let v = base * Math.pow(clamp(1 - d / maxD, 0, 1), 1.4);
      if (v > 0.01 && !this.map.los(viewer.x, 1.2, viewer.z, p.x, 1.0, p.z)) v *= 0.55;
      Sound.footstep(v, (dx * rx + dz * rz) / d);
    }
    let tension = 0.08;
    if (me.role === 'hider' && !this.out(me)) tension = this.phase === 'hide' ? 0.25 : clamp(1 - seekerD / 24, 0.1, 1);
    if (this.phase === 'seek' && this.tPhase < 30) tension = Math.max(tension, 0.7);
    Sound.setTension(tension);
    this.seekerDist = seekerD;
  },

  // peta kongsi: laluan yang dilalui sesiapa dalam pasukan jadi cerah
  markExplored() {
    const me = this.meP, m = this.map, G = m.G, B = m.B, r = Math.max(1, Math.ceil(3 / B));
    if (me.role === 'seeker' && this.phase === 'hide') return;
    for (const p of this.players.values()) {
      if (p.team !== me.team || this.out(p)) continue;
      const bx = Math.floor(p.x / B), bz = Math.floor(p.z / B);
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        const x = bx + i, z = bz + j;
        if (x >= 0 && z >= 0 && x < G && z < G) this.explored[z * G + x] = 1;
      }
    }
  },

  // ---------- lukis ----------
  spectateTarget() {
    const me = this.meP;
    if (!this.out(me)) return me;
    const mates = this.order.map(id => this.players.get(id)).filter(p => p.team === me.team && !this.out(p) && p.id !== this.me);
    const pool = mates.length ? mates : this.order.map(id => this.players.get(id)).filter(p => !this.out(p));
    if (!pool.length) return me;
    return pool[((this.specIdx % pool.length) + pool.length) % pool.length];
  },
  draw(dt) {
    const me = this.meP;
    for (const p of this.players.values()) {
      const m = p.model;
      m.group.position.set(p.x, 0, p.z);
      m.group.rotation.y = p.yaw;
      m.setCrouch(p.crouch || p.hid >= 0);
      m.setGhost(p.caught);
      m.animate(dt, p.moving, p.running, p.hid >= 0);
      if (p.safe) m.group.visible = false;
      else if (p.hid >= 0) {
        const pr = this.map.props[p.hid];
        m.group.visible = !!(pr && pr.cont === 'door' && pr.open && pr.h > 1.6);
      } else m.group.visible = true;
      if (m.light) m.light.visible = !p.caught && p.glare <= 0;
      if (p.caught && !m.caughtLabel) {
        if (m.sprite) m.group.remove(m.sprite);
        const sp = World.makeLabel(p.name + ' ✕', '#B9C1E8'); sp.position.y = 2.05; m.group.add(sp);
        m.sprite = sp; m.caughtLabel = true;
      }
    }
    // kamera orang ketiga
    const focus = this.focus = this.spectateTarget();
    for (const p of this.players.values()) if (p.model.sprite) p.model.sprite.visible = p !== focus;
    const yaw = focus === me ? this.look.yaw : focus.yaw;
    const pitch = this.look.pitch;
    const headY = focus.crouch ? 1.05 : 1.6;
    const cp = Math.cos(pitch);
    const bx = Math.sin(yaw), bz = Math.cos(yaw);
    const want = 2.9;
    const hd = this.map.rayFree(focus.x, focus.z, bx, bz, want * cp);
    const camY = clamp(headY + 0.35 - Math.sin(pitch) * want, 0.4, this.map.wallH - 0.15);
    World.setCamera(focus.x + bx * hd, camY, focus.z + bz * hd, yaw, pitch);
    if (focus === me && !me.safe) me.model.setFade(hd < 1.3 ? 0.35 : 1);
    World.playerLight.position.set(focus.x, 2.2, focus.z);
    World.followShadow(focus.x, focus.z);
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
    const caught = hiders.filter(h => h.caught).length, safe = hiders.filter(h => h.safe).length, need = safeNeed(hiders.length);
    document.body.classList.toggle('role-seeker', me.role === 'seeker');
    document.body.classList.toggle('role-hider', me.role === 'hider');
    $('h-count-l').innerHTML = 'Selamat<br>di Tiang Ibu';
    $('h-count-n').textContent = safe + '/' + need;
    const dots = $('h-dots');
    const want = hiders.map(h => h.id + (h.caught ? 'x' : h.safe ? 's' : '')).join();
    if (dots.dataset.k !== want) {
      dots.dataset.k = want;
      dots.innerHTML = hiders.map(h => '<i class="' + (h.caught ? 'out' : h.safe ? 'safe' : '') + '" style="background:' + (h.caught ? 'transparent' : h.char.color) + ';border-color:' + h.char.color + '" title="' + esc(h.name) + '"></i>').join('');
    }
    // pemasa
    const tEl = $('h-timer');
    tEl.textContent = fmtTime(this.tPhase);
    tEl.classList.toggle('hot', this.phase === 'seek' && this.tPhase < 30);
    $('s-game').classList.toggle('final30', this.phase === 'seek' && this.tPhase < 30);
    const role = $('h-role');
    const rtxt = 'P' + (this.round + 1) + '/' + this.rounds + ' · ';
    if (this.phase === 'hide') role.textContent = rtxt + (me.role === 'seeker' ? 'PENCARI · TUTUP MATA' : 'CEPAT MENYOROK!');
    else if (me.caught) role.textContent = rtxt + 'DITANGKAP · MENONTON';
    else if (me.safe) role.textContent = rtxt + 'SELAMAT · MENONTON';
    else role.textContent = rtxt + (me.role === 'seeker' ? 'ANDA PENCARI' : 'ANDA PENYOROK');
    // status Tiang Ibu
    const ib = $('h-ibu');
    if (this.phase === 'seek') {
      ib.style.display = 'block';
      ib.textContent = this.ibuOpen ? 'Tiang Ibu DIBUKA' : 'Tiang Ibu dibuka ' + fmtTime(RULES.ibuOpenAt - this.elapsedSeek);
      ib.classList.toggle('open', this.ibuOpen);
    } else ib.style.display = 'none';
    // tutup mata / silau
    const blind = $('blind');
    if (me.role === 'seeker' && this.phase === 'hide') {
      blind.style.display = 'flex'; blind.classList.remove('glare');
      $('blind-t').textContent = 'Anda PENCARI. Tutup mata… penyorok sedang lari menyorok!';
      $('blind-n').textContent = Math.max(1, Math.ceil(this.tPhase));
    } else if (me.glare > 0 && this.phase === 'seek') {
      blind.style.display = 'flex'; blind.classList.add('glare');
      $('blind-t').textContent = 'Jangan berkawal lama dekat Tiang Ibu!';
      $('blind-n').textContent = 'SILAU!';
    } else blind.style.display = 'none';
    // tonton (ditangkap / selamat)
    const out = this.out(me) && this.phase !== 'end' && this.phase !== 'inter';
    $('joy').style.display = out ? 'none' : '';
    document.querySelector('.actions').style.display = out ? 'none' : '';
    $('sigs').style.display = out || this.phase === 'hide' && me.role === 'seeker' ? 'none' : '';
    const sb = $('spec');
    if (out) {
      sb.style.display = 'flex';
      const f = this.focus && this.focus !== me ? this.focus : null;
      $('spec-t').textContent = me.safe ? 'ANDA SELAMAT' : 'ANDA DITANGKAP';
      $('spec-s').textContent = (me.caught ? 'Kawan boleh bebaskan anda di Tiang Ibu. ' : '') + (f ? 'Menonton ' + f.name : '');
    } else sb.style.display = 'none';
    // status duduk & tapak kaki (penyorok)
    const st = $('h-status'), steps = $('h-steps');
    if (me.role === 'hider' && !this.out(me)) {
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
      const d = this.seekerDist;
      let lvl = 0;
      if (this.phase === 'seek') lvl = d < 6 ? 5 : d < 12 ? 4 : d < 20 ? 3 : d < 30 ? 2 : 1;
      const cols = ['#7BE0B5', '#C6F432', '#FFD15C', '#FF9A59', '#FF5A4A'];
      [...steps.querySelectorAll('.steps-bars i')].forEach((b, i) => { b.style.background = i < lvl ? cols[lvl - 1] : ''; });
      const w = $('h-steps-w');
      w.textContent = lvl === 0 ? 'Senyap' : ['Jauh', 'Jauh', 'Makin dekat', 'Dekat!', 'Sangat dekat!'][lvl - 1];
      w.style.color = lvl ? cols[lvl - 1] : '#B9C1E8';
    } else { st.style.display = 'none'; steps.style.display = 'none'; }
    // butang tindakan
    const act = this.actionFor(me), ab = $('b-act');
    if (act) {
      ab.style.display = 'flex';
      ab.className = 'act ctx' + (act.off ? ' off' : '') + (me.role === 'seeker' ? ' seek' : '');
      $('act-l').textContent = act.label; $('act-s').textContent = act.sub;
    } else ab.style.display = 'none';
    // butang SELAMAT (tahan)
    const sbtn = $('b-safe');
    if (this.canHold(me)) {
      sbtn.style.display = 'flex';
      const prog = clamp((this.isHost ? Math.max(me.holdT, this.myHold) : this.myHold) / RULES.safeHold, 0, 1);
      $('safe-ring').style.strokeDashoffset = String(276.5 * (1 - prog));
      $('safe-sub').textContent = me.holding ? Math.max(0, RULES.safeHold - this.myHold).toFixed(1) + 's' : 'tahan 3s';
    } else sbtn.style.display = 'none';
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
    const ready = this.power.cd <= 0 && !this.out(me) && !(me.role === 'seeker' && this.phase === 'hide');
    pw.classList.toggle('ready', ready);
    $('power-name').textContent = me.char.pname;
    $('power-sub').textContent = ready ? 'Tekan!' : this.power.cd > 0 ? Math.ceil(this.power.cd) + 's' : '—';
    $('power-ring').style.strokeDashoffset = String(251.3 * (this.power.cd / POWER_COOLDOWN));
    const lbl = $('mm-label');
    if (this.power.kind && this.power.left > 0) { lbl.textContent = POWER_LABEL[this.power.kind] + ' · ' + Math.ceil(this.power.left) + 's'; lbl.style.color = '#FF7A59'; }
    else { lbl.textContent = 'Peta pasukan'; lbl.style.color = ''; }
    $('h-mypts').textContent = (this.match.pts[this.me] || 0) + ' poin';
  },

  drawMinimap() {
    const cv = $('minimap'), g = cv.getContext('2d');
    const W = cv.width, me = this.meP, map = this.map, G = map.G, B = map.B;
    const focus = this.focus || me;
    g.clearRect(0, 0, W, W);
    const full = this.power.kind === 'peta' && this.power.left > 0;
    const span = full ? G : Math.round(48 / B);
    const px = W / span;
    const ox = full ? 0 : focus.x / B - span / 2, oz = full ? 0 : focus.z / B - span / 2;
    const toS = (x, z) => [(x / B - ox) * px, (z / B - oz) * px];
    const x0 = Math.max(0, Math.floor(ox)), z0 = Math.max(0, Math.floor(oz));
    const x1 = Math.min(G - 1, Math.ceil(ox + span)), z1 = Math.min(G - 1, Math.ceil(oz + span));
    const seenProps = new Set();
    for (let bz = z0; bz <= z1; bz++) for (let bx = x0; bx <= x1; bx++) {
      const k = bz * G + bx;
      if (!full && !this.explored[k]) continue;
      const v = map.blocks[k];
      g.fillStyle = v === 1 ? '#3B4790' : '#E2D8C2';
      g.fillRect((bx - ox) * px, (bz - oz) * px, px + 0.5, px + 0.5);
      const l = map.propGrid.get(k);
      if (l) for (const i of l) seenProps.add(i);
    }
    for (const i of seenProps) {
      const p = map.props[i]; if (p.removed || !p.solid || p.type === 'tiang') continue;
      const [sx, sz] = toS(p.x - p.hx, p.z - p.hz);
      g.fillStyle = p.cont ? '#FFB86B' : '#B07A45';
      g.fillRect(sx, sz, Math.max(3, p.hx * 2 / B * px), Math.max(3, p.hz * 2 / B * px));
    }
    const dot = (x, z, col, r, ring) => {
      let [sx, sz] = toS(x, z);
      sx = clamp(sx, 6, W - 6); sz = clamp(sz, 6, W - 6);
      g.fillStyle = col; g.beginPath(); g.arc(sx, sz, r, 0, Math.PI * 2); g.fill();
      if (ring) { g.strokeStyle = ring; g.lineWidth = 2.5; g.stroke(); }
    };
    // Tiang Ibu (sentiasa tahu arahnya)
    dot(map.ibu[0], map.ibu[1], this.ibuOpen ? '#7EF9FF' : '#FF6B6B', 9, '#FFD166');
    // kawan sepasukan
    for (const p of this.players.values()) if (p.team === me.team && p.id !== this.me && !this.out(p)) dot(p.x, p.z, p.char.color, 6, '#ffffff');
    // isyarat
    for (const s of this.signals) {
      const [sx, sz] = toS(s.x, s.z);
      g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(s.k === 'sini' ? '📍' : s.k === 'bahaya' ? '⚠️' : '🏃', clamp(sx, 12, W - 12), clamp(sz, 12, W - 12));
    }
    const opp = this.opponents();
    const pk = this.power.left > 0 ? this.power.kind : null;
    if (pk === 'radar') opp.forEach(p => dot(p.x, p.z, '#FF4A4A', 7));
    if (pk === 'gema') opp.filter(p => Math.hypot(p.x - me.x, p.z - me.z) < 10 * this.map.cellSize).forEach(p => dot(p.x, p.z, '#FF4A4A', 7));
    if (pk === 'jejak') opp.forEach(p => { g.fillStyle = '#FF4A4A'; p.trail.forEach(([x, z], i) => { const [sx, sz] = toS(x, z); g.globalAlpha = 0.3 + 0.7 * i / p.trail.length; g.fillRect(sx - 3, sz - 3, 6, 6); }); g.globalAlpha = 1; });
    if (pk === 'kompas' && opp.length) {
      let best = opp[0], bd = 1e9;
      opp.forEach(p => { const d = Math.hypot(p.x - me.x, p.z - me.z); if (d < bd) { bd = d; best = p; } });
      const [cx, cz] = toS(me.x, me.z), a = Math.atan2(best.z - me.z, best.x - me.x);
      g.strokeStyle = '#FFD15C'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx, cz); g.lineTo(cx + Math.cos(a) * 70, cz + Math.sin(a) * 70); g.stroke();
    }
    // diri sendiri / sasaran tontonan
    const [sx, sz] = toS(focus.x, focus.z);
    const y = focus === me ? this.look.yaw : focus.yaw;
    g.fillStyle = focus.char.color;
    g.beginPath(); g.arc(sx, sz, full ? 5 : 8, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.moveTo(sx - Math.sin(y) * 16, sz - Math.cos(y) * 16); g.lineTo(sx - Math.sin(y + 2.4) * 8, sz - Math.cos(y + 2.4) * 8); g.lineTo(sx - Math.sin(y - 2.4) * 8, sz - Math.cos(y - 2.4) * 8); g.fill();
  },

  // ---------- tamat pusingan ----------
  endRound(win) {
    if (this.phase === 'end' || this.phase === 'inter') return;
    const hiders = this.hiders();
    const winTeam = win === 'hiders' ? this.setup.hidersTeam : (this.setup.hidersTeam === 'A' ? 'B' : 'A');
    // bonus menang pusingan (+ ikut baki masa jika tamat awal)
    const tb = this.tPhase > 0 ? Math.floor(this.tPhase / 6) : 0;
    for (const p of this.players.values()) if (p.team === winTeam) this.addPts(p.id, PTS.roundWin + tb, null);
    const act = hiders.filter(h => !this.out(h));
    if (act.length === 1) this.addPts(act[0].id, PTS.lastHider, null);
    const final = this.round + 1 >= this.rounds;
    let topSeeker = null;
    if (final) {
      let best = 0;
      for (const id of this.order) { const c = this.match.stats[id].c; if (c > best) { best = c; topSeeker = id; } else if (c === best) topSeeker = null; }
      if (topSeeker) this.addPts(topSeeker, PTS.topSeeker, null);
    }
    const teamPts = { A: 0, B: 0 };
    for (const id of this.order) { const p = this.players.get(id); teamPts[p.team] += this.match.pts[id] || 0; }
    let matchWin = null;
    if (final) {
      matchWin = teamPts.A === teamPts.B ? null : teamPts.A > teamPts.B ? 'A' : 'B';
      if (matchWin) { for (const id of this.order) if (this.players.get(id).team === matchWin) this.addPts(id, PTS.teamWin, null); }
      teamPts.A = teamPts.B = 0;
      for (const id of this.order) { const p = this.players.get(id); teamPts[p.team] += this.match.pts[id] || 0; }
    }
    this.match.teamPts = teamPts;
    const res = this.order.map(id => {
      const p = this.players.get(id);
      return { id, name: p.name, char: p.char.id, team: p.team, role: p.role, caught: p.caught, safe: p.safe, bot: p.bot };
    });
    const data = { win, winTeam, round: this.round, rounds: this.rounds, final, res, match: this.match, matchWin, topSeeker, hidersTeam: this.setup.hidersTeam, left: Math.max(0, Math.round(this.tPhase)) };
    Net.send({ t: 'end', data });
    this.onEnd(data);
  },
  onEnd(data) {
    this.match = data.match;
    const me = this.meP;
    const iWon = data.winTeam === me.team;
    Sound.beep(iWon ? 'win' : 'caught');
    this.showToast(data.win === 'hiders' ? 'PENYOROK MENANG PUSINGAN!' : 'PENCARI MENANG PUSINGAN!', 2);
    if (data.final) {
      this.phase = 'end';
      setTimeout(() => { this.stop(); UI.showResult(data); }, 1800);
    } else {
      this.phase = 'inter';
      setTimeout(() => UI.showInter(data), 1500);
    }
  },

  // ---------- mesej rangkaian (dalam permainan) ----------
  onNet(from, m) {
    if (!this.running && m.t !== 'end') return;
    if (this.isHost) {
      if (m.t === 'st') {
        const p = this.players.get(from); if (!p || this.out(p)) return;
        p.tx = m.x; p.tz = m.z; p.tyaw = m.y; p.crouch = !!m.c; p.moving = !!m.m; p.running = !!m.r; p.kabus = !!m.k; p.hid = m.h == null ? -1 : m.h; p.holding = !!m.hd;
        p.x = m.x; p.z = m.z; p.yaw = m.y;
      } else if (m.t === 'jerit') {
        const p = this.players.get(from);
        if (p && p.role === 'seeker') { this.doJerit(false); Net.send({ t: 'jerit' }); }
      } else if (m.t === 'door') {
        this.setDoor(m.i, !!m.o, true);
      } else if (m.t === 'check') {
        const p = this.players.get(from);
        if (p && p.role === 'seeker') this.doCheck(p, m.i);
      } else if (m.t === 'sig') {
        this.onSignal(m); Net.send(m);
      }
      return;
    }
    // pemain biasa
    if (m.t === 'ws') {
      if (this.phase !== 'end' && this.phase !== 'inter') {
        if (m.ph !== this.phase && m.ph === 'seek') this.setPhase('seek');
        this.phase = m.ph; this.tPhase = m.tm; this.elapsedSeek = m.es;
      }
      if (m.pts) this.match.pts = m.pts;
      for (const a of m.p) {
        const p = this.players.get(a[0]); if (!p) continue;
        if (a[0] !== this.me) { p.tx = a[1]; p.tz = a[2]; p.tyaw = a[3]; p.crouch = !!a[4]; p.moving = !!a[5]; p.running = !!a[6]; p.kabus = !!a[7]; p.hid = a[9] == null ? -1 : a[9]; }
        if (a[8] && !p.caught) this.onCaught(p.id, '', this.elapsedSeek);
        p.safe = !!a[10];
        if (a[11] > 0 && p.glare <= 0) this.onGlare(p.id);
        p.glare = a[11] || 0; p.holdT = a[12] || 0;
      }
    } else if (m.t === 'caught') {
      const p = this.players.get(m.id);
      if (p && !p.caught) this.onCaught(m.id, m.place, m.at, m.by);
    } else if (m.t === 'safe') {
      this.onSafe(m.id, m.freed);
    } else if (m.t === 'glare') {
      this.onGlare(m.id);
    } else if (m.t === 'pt') {
      this.onPts(m.n, m.why);
    } else if (m.t === 'sig') {
      this.onSignal(m);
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
  // pemain keluar semasa permainan: bot ambil alih supaya pasukan kekal
  takeOver(id) {
    const p = this.players.get(id); if (!p || p.bot) return;
    p.bot = true; p.ai = this.newAi(p); p.name = p.name + ' (bot)';
  },

  // =====================================================================
  //  BOT
  // =====================================================================
  botThink(p, dt) {
    if (this.out(p)) { p.moving = false; p.holding = false; return; }
    if (p.glare > 0) { p.moving = false; return; }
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
    ai.stuckT += dt;
    if (ai.stuckT > 0.8) {
      if (Math.hypot(p.x - ai.lastX, p.z - ai.lastZ) < 0.25) {
        ai.stuckN = (ai.stuckN || 0) + 1;
        if (ai.wpFinal) { ai.wp = null; ai.stuckN = 0; p.moving = false; return true; }
        ai.wp = null;
        if (ai.stuckN > 3) { ai.pts = []; ai.repath = true; ai.stuckN = 0; }
        else { const a = Math.random() * Math.PI * 2; this.map.move(p, Math.cos(a) * 0.4, Math.sin(a) * 0.4, R_PLAYER); }
      } else ai.stuckN = 0;
      ai.stuckT = 0; ai.lastX = p.x; ai.lastZ = p.z;
    }
    return false;
  },
  pickSpot(p, avoid) {
    const map = this.map, [sk] = this.nearestSeeker(p, false);
    const dB = map.distField(p.x, p.z);
    const dS = sk && this.phase === 'seek' ? map.distField(sk.x, sk.z) : map.distField(map.ibu[0], map.ibu[1]);
    const takenProps = new Set(), takenSpots = new Set();
    for (const o of this.players.values()) { if (o === p) continue; if (o.hid >= 0) takenProps.add(o.hid); if (o.ai && o.ai.spot) { takenSpots.add(o.ai.spot); if (o.ai.spot.prop != null) takenProps.add(o.ai.spot.prop); } }
    const reach = this.phase === 'hide' ? Math.max(20, this.tPhase * 4.0) : 30;
    let best = null, bs = -1e9;
    for (const s of map.hideSpots) {
      if (takenSpots.has(s) || (s.prop != null && takenProps.has(s.prop))) continue;
      const dm = dB(s.x, s.z); if (dm < 0) continue;
      let score = s.good * 6 + (s.cont ? 4 : 0) + Math.random() * 10 - Math.max(0, dm - reach) * 0.7;
      const ds = dS(s.x, s.z); score += Math.min(Math.max(ds, 0), 40) * (avoid ? 0.8 : 0.25); if (avoid && ds >= 0 && ds < 12) score -= 40;
      if (score > bs) { bs = score; best = s; }
    }
    if (!best) {
      let bd = -1;
      for (const t of map.exploreTargets) {
        const sc = dS(t.x, t.z) + Math.random() * 6;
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
    p.crouch = false; p.holding = false;
  },
  botHider(p, dt) {
    const ai = p.ai;
    const [s, sd] = this.phase === 'seek' ? this.nearestSeeker(p, true) : [null, 99];
    // dikejar: lari!
    if (s && sd < 6 && p.hid < 0 && ai.mode !== 'flee') {
      const spot = this.pickSpot(p, true);
      if (spot) { this.goToSpot(p, spot); ai.mode = 'flee'; ai.fleeT = 6; if (p.char.power === 'kabus') p.kabusUntil = this.elapsedSeek + 12; }
    }
    if (ai.mode === 'idle') { const sp = this.pickSpot(p, false); if (sp) this.goToSpot(p, sp); else ai.mode = 'hide'; }
    if (ai.mode === 'ibu') {
      // ke Tiang Ibu dan tahan SELAMAT
      const [sk, skd] = this.nearestSeeker(p, false);
      const danger = sk && skd < 7;
      if (danger) { p.holding = false; const spot = this.pickSpot(p, true); if (spot) { this.goToSpot(p, spot); ai.mode = 'flee'; } return; }
      if (this.distIbu(p) < RULES.ibuRadius - 0.3) { p.moving = false; p.crouch = false; p.holding = true; return; }
      p.running = true;
      const done = this.botFollow(p, dt, 4.4);
      if (ai.repath || done) { ai.repath = false; this.route(p, this.ibuPoint(p)); }
      return;
    }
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
    p.moving = false; p.crouch = true; p.holding = false;
    if (p.hid >= 0) { const pr = this.map.props[p.hid]; if (pr && pr.cont === 'door' && pr.open) { ai.doorT = (ai.doorT || 0) + dt; if (ai.doorT > 0.6) { ai.doorT = 0; this.setDoor(pr.idx, false, true); } } }
    if (this.phase !== 'seek') return;
    // keputusan ke Tiang Ibu
    ai.ibuT -= dt;
    if (this.ibuOpen && ai.ibuT <= 0) {
      ai.ibuT = 4 + Math.random() * 5;
      const guards = this.seekers().filter(x => this.distIbu(x) < 12).length;
      const caughtMates = this.hiders().filter(x => x.caught).length;
      const dI = this.map.distField(p.x, p.z)(this.map.ibu[0], this.map.ibu[1]);
      const late = this.tPhase < 60 ? 0.25 : 0;
      if (!guards && dI >= 0 && dI < 70 && Math.random() < 0.3 + caughtMates * 0.12 + late) {
        if (p.hid >= 0) this.exitContainer(p);
        ai.mode = 'ibu'; ai.spot = null; this.route(p, this.ibuPoint(p)); p.crouch = false;
      }
    }
  },
  ibuPoint(p) {
    const [ix, iz] = this.map.ibu, a = Math.atan2(p.z - iz, p.x - ix), r = RULES.ibuRadius - 0.9;
    return { x: ix + Math.cos(a) * r, z: iz + Math.sin(a) * r };
  },
  botSeeker(p, dt) {
    const ai = p.ai, map = this.map;
    if (this.phase !== 'seek') { p.moving = false; return; }
    const sk = p.skill || 1;
    // nampak penyorok? kejar!
    let tgt = null, td = 1e9;
    for (const h of this.hiders()) {
      if (this.out(h) || h.hid >= 0 || h.kabus) continue;
      const d = Math.hypot(h.x - p.x, h.z - p.z);
      if (d > 22 * sk || d > td) continue;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const facing = d < 3 || ((h.x - p.x) * fx + (h.z - p.z) * fz) / d > Math.cos(70 * Math.PI / 180);
      const vis = facing && map.los(p.x, 1.5, p.z, h.x, h.crouch ? 0.7 : 1.2, h.z);
      // dengar penyorok berlari berdekatan
      if (vis || (h.running && d < 10)) { tgt = h; td = d; }
    }
    ai.tiredT = Math.max(0, ai.tiredT - dt);
    if (tgt) {
      ai.chaseT += dt;
      if (ai.chaseT > 7) { ai.chaseT = 0; ai.tiredT = 3; }
      ai.retargetT = (ai.retargetT || 0) - dt;
      if (ai.retargetT <= 0 || !ai.pts.length) { ai.retargetT = 0.35; ai.pts = map.route(p.x, p.z, { x: tgt.x, z: tgt.z }, ai.sg); ai.wp = null; ai.goal = { x: tgt.x, z: tgt.z }; ai.goalKey = null; }
      p.running = ai.tiredT <= 0;
      this.botFollow(p, dt, (p.running ? 4.7 : 3.1) * sk);
      return;
    }
    ai.chaseT = Math.max(0, ai.chaseT - dt);
    p.running = false;
    ai.markT = (ai.markT || 0) - dt;
    if (ai.markT <= 0) {
      ai.markT = 0.3;
      for (const t of map.exploreTargets) if (!this.teamVisited.has(t.key) && Math.abs(t.x - p.x) < 2.6 && Math.abs(t.z - p.z) < 2.6 && !(t.spot && t.spot.cont)) this.teamVisited.add(t.key);
      const pr = this.nearContainer(p);
      if (pr) {
        const last = ai.checked.get(pr.idx) || -99;
        if (this.elapsedSeek - last > 25 && Math.random() < 0.55 * sk) { ai.checked.set(pr.idx, this.elapsedSeek); this.doCheck(p, pr.idx); for (const t of map.exploreTargets) if (t.spot && t.spot.prop === pr.idx) this.teamVisited.add(t.key); }
      }
    }
    ai.jeritT -= dt;
    if (ai.jeritT <= 0) { ai.jeritT = 25 + Math.random() * 20; this.doJerit(false); Net.send({ t: 'jerit' }); }
    // kuasa: tahu arah penyorok terdekat sekejap
    ai.powerT -= dt;
    let hint = null;
    const alive = this.activeHiders().filter(h => !h.kabus);
    if (ai.powerT <= 0 && alive.length) { ai.powerT = POWER_COOLDOWN + Math.random() * 10; ai.hintT = (POWER_TIME[p.char.power] || 5) * sk; }
    if (ai.hintT > 0) {
      ai.hintT -= dt;
      let bd = 1e9; alive.forEach(h => { const d = Math.hypot(h.x - p.x, h.z - p.z); if (d < bd) { bd = d; hint = h; } });
    }
    // penjaga: sekali-sekala ronda Tiang Ibu bila penyorok dekat sana
    ai.guardT -= dt;
    if (this.ibuOpen && ai.guardT <= 0) {
      ai.guardT = 18 + Math.random() * 14;
      const near = alive.some(h => this.distIbu(h) < 16);
      const guards = this.seekers().filter(x => x !== p && this.distIbu(x) < 10).length;
      if ((near || Math.random() < 0.35) && !guards) { const pt = this.ibuPoint(p); const a = Math.random() * 6.28; this.route(p, { x: map.ibu[0] + Math.cos(a) * 4.5, z: map.ibu[1] + Math.sin(a) * 4.5 }); ai.goal = pt; ai.goalKey = 'ibu'; }
    }
    ai.retargetT = (ai.retargetT || 0) - dt;
    if (hint && ai.retargetT <= 0) {
      ai.retargetT = 1.5; ai.scanT = 0;
      let g = { x: hint.x, z: hint.z };
      if (hint.hid >= 0) { const pr = map.props[hint.hid]; if (pr) { const [fx, fz] = map.frontPoint(pr); g = { x: fx, z: fz }; ai.checked.delete(pr.idx); } }
      this.route(p, g); ai.goal = g; ai.goalKey = null;
    }
    if (ai.scanT > 0) { ai.scanT -= dt; p.moving = false; p.yaw += dt * 2.6; return; }
    if (!ai.goal || ai.repath) {
      ai.repath = false;
      const dB = map.distField(p.x, p.z);
      const claimed = new Set(this.seekers().filter(x => x !== p && x.ai && x.ai.goalKey).map(x => x.ai.goalKey));
      let best = null, bs = 1e9;
      for (const t of map.exploreTargets) {
        if (this.teamVisited.has(t.key) || claimed.has(t.key)) continue;
        const d = dB(t.x, t.z); if (d < 0) continue;
        // jauhkan dari Pencari lain supaya berpecah
        let crowd = 0; for (const o of this.seekers()) if (o !== p) crowd += Math.max(0, 14 - Math.hypot(o.x - t.x, o.z - t.z));
        const sc = d - (t.spot ? (t.spot.cont ? 8 : 4) : 0) + crowd * 0.8 + Math.random() * 4;
        if (sc < bs) { bs = sc; best = t; }
      }
      if (!best) { this.teamVisited.clear(); best = map.exploreTargets[Math.floor(Math.random() * map.exploreTargets.length)]; }
      ai.goal = best; ai.goalKey = best.key;
      this.route(p, { x: best.x, z: best.z, spot: best.spot });
    }
    const done = this.botFollow(p, dt, 3.1 * sk);
    if (done) { if (ai.goalKey && ai.goalKey !== 'ibu') this.teamVisited.add(ai.goalKey); ai.goal = null; ai.goalKey = null; ai.scanT = 0.7 + Math.random() * 0.8; }
  },
};
