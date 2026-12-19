'use strict';
// ---------------- Online: Geng (party), Cari Lawan (matchmaking) & Leaderboard — Firebase ----------------
// Firebase hanya untuk geng, barisan menunggu & leaderboard. Permainan sendiri guna PeerJS (hos = telefon ketua).

const FB_CONFIG = {
  apiKey: 'AIzaSyDcnG5-IlLo9UJOZqCj1DSOxX4856syH5Y',
  authDomain: 'aci-nyorok.firebaseapp.com',
  databaseURL: 'https://aci-nyorok-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'aci-nyorok',
  storageBucket: 'aci-nyorok.firebasestorage.app',
  messagingSenderId: '844268946197',
  appId: '1:844268946197:web:fa1043189f26477ee99f1c',
};
const MM = { waitSecs: 20, maxAge: 45000, team: 5, total: 10 };

const Online = {
  ok: false, uid: null, db: null, party: null, partyRef: null, partyCode: '', searching: false, matchRef: null, joinedMatch: null,
  _ready: null,

  init() {
    if (this._ready) return this._ready;
    this._ready = new Promise((res, rej) => {
      if (typeof firebase === 'undefined') { rej(new Error('Firebase tidak dimuatkan')); return; }
      try {
        firebase.initializeApp(FB_CONFIG);
        this.db = firebase.database();
        firebase.auth().onAuthStateChanged(u => { if (u) { this.uid = u.uid; this.ok = true; res(u.uid); } });
        firebase.auth().signInAnonymously().catch(e => rej(e));
      } catch (e) { rej(e); }
    });
    this._ready.catch(() => { this._ready = null; });
    return this._ready;
  },
  now() { return Date.now() + (this.skew || 0); },

  // =================== GENG ===================
  randCode() { const L = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; return Array.from({ length: 5 }, () => L[Math.floor(Math.random() * L.length)]).join(''); },
  me() { return { name: App.name, char: App.char, ts: firebase.database.ServerValue.TIMESTAMP }; },
  async createParty() {
    await this.init();
    await this.leaveParty();
    for (let i = 0; i < 5; i++) {
      const code = this.randCode(), ref = this.db.ref('parties/' + code);
      const r = await ref.transaction(cur => cur ? undefined : { leader: this.uid, state: 'lobby', created: firebase.database.ServerValue.TIMESTAMP, members: { [this.uid]: this.me() } });
      if (r.committed) { this.attach(code); return code; }
    }
    throw new Error('Tak dapat cipta geng');
  },
  async joinParty(code) {
    await this.init();
    code = code.toUpperCase();
    if (code === this.partyCode) return code;
    const ref = this.db.ref('parties/' + code);
    const snap = await ref.once('value');
    const p = snap.val();
    if (!p) throw new Error('Geng tidak dijumpai. Semak kod.');
    const n = Object.keys(p.members || {}).length;
    if (n >= MM.team) throw new Error('Geng dah penuh (5 orang).');
    if (p.state !== 'lobby') throw new Error('Geng sedang bermain. Cuba sekejap lagi.');
    await this.leaveParty();
    await ref.child('members/' + this.uid).set(this.me());
    this.attach(code);
    return code;
  },
  attach(code) {
    this.partyCode = code;
    const ref = this.partyRef = this.db.ref('parties/' + code);
    ref.child('members/' + this.uid).onDisconnect().remove();
    ref.on('value', s => this.onParty(s.val()));
  },
  async leaveParty() {
    if (!this.partyRef) return;
    const ref = this.partyRef, code = this.partyCode;
    ref.off();
    this.partyRef = null; this.partyCode = ''; this.party = null;
    this.stopSearch();
    try {
      await ref.child('members/' + this.uid).onDisconnect().cancel();
      await ref.child('members/' + this.uid).remove();
      // ketua keluar: serah kepada ahli lain, atau padam geng kosong
      await ref.transaction(p => {
        if (!p) return p;
        const ids = Object.keys(p.members || {});
        if (!ids.length) return null;
        if (p.leader === this.uid || !p.members[p.leader]) p.leader = ids[0];
        return p;
      });
    } catch (e) {}
    UI.renderGeng && UI.renderGeng();
    return code;
  },
  isLeader() { return this.party && this.party.leader === this.uid; },
  async updateMe() { if (this.partyRef) await this.partyRef.child('members/' + this.uid).update({ name: App.name, char: App.char }); },
  onParty(p) {
    const prev = this.party;
    this.party = p;
    if (!p || !p.members || !p.members[this.uid]) {
      // dibuang / geng hilang
      if (this.partyRef) { this.partyRef.off(); this.partyRef = null; this.partyCode = ''; }
      this.party = null;
      UI.renderGeng();
      return;
    }
    if (p.leader && !p.members[p.leader] && Object.keys(p.members)[0] === this.uid) this.partyRef.child('leader').set(this.uid);
    UI.renderGeng();
    // ketua dah jumpa perlawanan: ahli lain sambung ke hos
    const m = p.match;
    if (p.state === 'match' && m && m.code && (!prev || !prev.match || prev.match.code !== m.code)) this.goMatch(m);
  },
  goMatch(m) {
    if (m.host === this.uid) return;                 // saya hos: dah buka bilik
    if (this.joinedMatch === m.code) return;
    this.joinedMatch = m.code;
    App.mode = 'join'; App.cfg.play = 'rawak'; App.lobby = [];
    $('join-status').textContent = '';
    UI.show('s-lobby');
    $('lobby-status').textContent = 'Menyambung ke perlawanan…';
    Net.joinOnline(m.code);
    clearTimeout(this._joinT);
    this._joinT = setTimeout(() => {
      if (App.screen === 's-lobby' && !Net.connectedOk) { UI.toast('Gagal sambung ke perlawanan. Cuba cari lagi.', 3500); Net.close(); this.backToGeng(true); }
    }, 15000);
  },

  // =================== CARI LAWAN ===================
  async findMatch() {
    await this.init();
    if (!this.isLeader() || this.searching) return;
    const size = Object.keys(this.party.members).length;
    this.searching = true;
    await this.partyRef.update({ state: 'queue', match: null });
    UI.renderGeng();
    try {
      // 1) cuba sertai perlawanan terbuka
      const snap = await this.db.ref('matches').orderByChild('open').equalTo(true).limitToFirst(20).once('value');
      const list = [];
      snap.forEach(c => { list.push([c.key, c.val()]); });
      const now = Date.now();
      list.sort((a, b) => (a[1].created || 0) - (b[1].created || 0));
      for (const [id, mm] of list) {
        if (!this.searching) return;
        if (!mm.created || now - mm.created > MM.maxAge || mm.filled + size > MM.total) continue;
        const r = await this.db.ref('matches/' + id).transaction(cur => {
          if (!cur || !cur.open || cur.filled + size > MM.total) return undefined;
          cur.filled += size; cur.parties = cur.parties || {}; cur.parties[this.partyCode] = size;
          return cur;
        });
        if (r.committed && r.snapshot.val()) {
          const v = r.snapshot.val();
          this.searching = false;
          await this.partyRef.update({ state: 'match', match: { code: v.code, host: v.host, id } });
          return;
        }
      }
      if (!this.searching) return;
      // 2) tiada: saya jadi hos
      await this.hostMatch(size);
    } catch (e) {
      this.searching = false;
      UI.toast('Ralat cari lawan: ' + (e.message || e), 3000);
      if (this.partyRef) this.partyRef.update({ state: 'lobby', match: null });
    }
  },
  hostMatch(size) {
    return new Promise((res) => {
      App.mode = 'host'; App.cfg.play = 'rawak'; App.cfg.conn = 'online'; App.cfg.fill = true;
      App.lobby = [{ id: 'H', name: App.name, char: App.char, pc: this.partyCode }];
      Net.onOpen = async () => {
        Net.onOpen = null;
        const ref = this.matchRef = this.db.ref('matches').push();
        await ref.set({ open: true, code: Net.code, host: this.uid, filled: size, created: firebase.database.ServerValue.TIMESTAMP, parties: { [this.partyCode]: size } });
        ref.onDisconnect().remove();
        this.searching = false;
        await this.partyRef.update({ state: 'match', match: { code: Net.code, host: this.uid, id: ref.key } });
        this.hostWaitStart = Date.now();
        UI.show('s-lobby'); UI.renderLobby();
        this.waitTick();
        res();
      };
      Net.hostOnline(MM.total - 1);
    });
  },
  waitTick() {
    clearTimeout(this._wt);
    if (!this.matchRef || App.screen !== 's-lobby') return;
    const left = Math.max(0, MM.waitSecs - Math.floor((Date.now() - this.hostWaitStart) / 1000));
    const n = App.lobby.length;
    $('lobby-status').textContent = n >= MM.total ? 'Penuh! Bermula…' : 'Mencari pemain rawak… ' + left + 's · tempat kosong diisi bot';
    if (left <= 0 || n >= MM.total) { this.closeMatch(); App.round = 0; startRound(null); return; }
    this._wt = setTimeout(() => this.waitTick(), 1000);
  },
  closeMatch() {
    clearTimeout(this._wt);
    if (this.matchRef) { const r = this.matchRef; this.matchRef = null; r.onDisconnect().cancel(); r.remove().catch(() => {}); }
  },
  stopSearch() { this.searching = false; this.closeMatch(); },
  async cancelSearch() {
    this.stopSearch();
    if (Net.kind !== 'solo') Net.close();
    if (this.partyRef && this.isLeader()) await this.partyRef.update({ state: 'lobby', match: null });
    this.joinedMatch = null;
    UI.renderGeng();
  },
  async backToGeng(reset) {
    this.joinedMatch = null;
    if (this.partyRef && this.isLeader() && (reset || this.party.state !== 'lobby')) await this.partyRef.update({ state: 'lobby', match: null });
    UI.show('s-geng'); UI.renderGeng();
  },

  // =================== LEADERBOARD ===================
  // kunci ikut waktu Malaysia (UTC+8): harian, mingguan (ISO), bulanan
  keys(t) {
    const d = new Date((t || Date.now()) + 8 * 3600e3);
    const Y = d.getUTCFullYear(), M = d.getUTCMonth() + 1, D = d.getUTCDate();
    const p2 = n => String(n).padStart(2, '0');
    const tmp = new Date(Date.UTC(Y, M - 1, D)); const day = tmp.getUTCDay() || 7; tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
    const wy = tmp.getUTCFullYear(), wk = Math.ceil(((tmp - Date.UTC(wy, 0, 1)) / 864e5 + 1) / 7);
    return { d: Y + '-' + p2(M) + '-' + p2(D), w: wy + '-W' + p2(wk), m: Y + '-' + p2(M) };
  },
  async submit(pts) {
    if (!(pts > 0)) return;
    await this.init();
    pts = Math.min(Math.round(pts), 700);
    const k = this.keys();
    await Promise.all(Object.entries(k).map(([per, key]) => this.db.ref(`leaderboard/${per}/${key}/${this.uid}`).transaction(cur => ({ name: App.name.slice(0, 16), pts: ((cur && cur.pts) || 0) + pts }))));
  },
  async top(per) {
    await this.init();
    const key = this.keys()[per];
    const snap = await this.db.ref(`leaderboard/${per}/${key}`).orderByChild('pts').limitToLast(50).once('value');
    const out = [];
    snap.forEach(c => { out.push({ uid: c.key, ...c.val() }); });
    return out.reverse();
  },
  resetIn(per) {
    const now = Date.now(), d = new Date(now + 8 * 3600e3);
    let next;
    if (per === 'd') next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
    else if (per === 'w') { const dow = d.getUTCDay() || 7; next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (8 - dow)); }
    else next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    const s = Math.max(0, (next - 8 * 3600e3 - now) / 1000);
    const dd = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60);
    return (dd ? dd + ' hari ' : '') + hh + ' jam ' + mm + ' min';
  },
};
