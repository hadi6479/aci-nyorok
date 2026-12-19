'use strict';
// ---------------- Sambungan: Online (PeerJS / kod bilik) & Bluetooth (Nearby) ----------------
// Bentuk bintang: hos ('H') menerima sehingga 3 pemain. Pemain hantar kepada hos,
// hos sebar kepada semua.

const Net = {
  kind: 'solo', isHost: true, myId: 'H', peer: null, conns: new Map(), hostConn: null, code: '',
  handlers: { msg() {}, peer() {}, left() {}, connected() {}, status() {}, lost() {} },

  on(h) { Object.assign(this.handlers, h); },

  close() {
    try { this.send({ t: 'bye' }); } catch (e) {}
    for (const c of this.conns.values()) { try { c.close(); } catch (e) {} }
    this.conns.clear();
    try { if (this.hostConn) this.hostConn.close(); } catch (e) {}
    try { if (this.peer) this.peer.destroy(); } catch (e) {}
    try { if (this.kind === 'bt' && window.AndroidNearby) window.AndroidNearby.stop(); } catch (e) {}
    this.peer = null; this.hostConn = null; this.kind = 'solo'; this.isHost = true; this.myId = 'H'; this.connectedOk = false; this.onOpen = null;
  },

  // ---------- ONLINE ----------
  hostOnline(maxPeers) {
    if (typeof Peer === 'undefined') { this.handlers.status('Pustaka online tidak dimuatkan. Semak internet.'); return; }
    this.close();
    this.kind = 'online'; this.isHost = true; this.myId = 'H';
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    this.code = Array.from({ length: 5 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
    const peer = this.peer = new Peer('acn-' + this.code, { debug: 0 });
    peer.on('open', () => { this.handlers.status('Bilik dibuka. Beri kod ' + this.code + ' kepada kawan.'); if (this.onOpen) this.onOpen(); });
    peer.on('connection', c => {
      if (this.conns.size >= maxPeers) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); }); return; }
      c.on('open', () => { this.conns.set(c.peer, c); this.handlers.peer(c.peer, ''); });
      c.on('data', d => this.handlers.msg(c.peer, d));
      c.on('close', () => { if (this.conns.delete(c.peer)) this.handlers.left(c.peer); });
      c.on('error', () => { if (this.conns.delete(c.peer)) this.handlers.left(c.peer); });
    });
    peer.on('error', e => this.handlers.status(e.type === 'unavailable-id' ? 'Kod bertembung, cuba lagi.' : 'Ralat sambungan: ' + (e.type || e)));
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
  },

  joinOnline(code) {
    if (typeof Peer === 'undefined') { this.handlers.status('Pustaka online tidak dimuatkan. Semak internet.'); return; }
    this.close();
    this.kind = 'online'; this.isHost = false;
    this.code = code;
    const peer = this.peer = new Peer({ debug: 0 });
    peer.on('open', id => {
      this.myId = id;
      this.handlers.status('Menyambung ke bilik ' + code + '...');
      const c = this.hostConn = peer.connect('acn-' + code, { reliable: true });
      c.on('open', () => { this.connectedOk = true; this.handlers.connected(); });
      c.on('data', d => this.handlers.msg('H', d));
      c.on('close', () => this.handlers.lost());
      c.on('error', () => this.handlers.lost());
    });
    peer.on('error', e => this.handlers.status(e.type === 'peer-unavailable' ? 'Bilik tidak dijumpai. Semak kod.' : 'Ralat sambungan: ' + (e.type || e)));
  },

  // ---------- BLUETOOTH ----------
  btAvailable() { return !!window.AndroidNearby; },
  hostBt(name, maxPeers) {
    this.close();
    this.kind = 'bt'; this.isHost = true; this.myId = 'H'; this.code = '';
    window.AndroidNearby.host(name, maxPeers);
  },
  joinBt(name) {
    this.close();
    this.kind = 'bt'; this.isHost = false; this.myId = 'me';
    window.AndroidNearby.join(name);
  },

  // ---------- hantar ----------
  send(o) {
    if (this.kind === 'solo') return;
    if (this.kind === 'online') {
      if (this.isHost) { for (const c of this.conns.values()) if (c.open) c.send(o); }
      else if (this.hostConn && this.hostConn.open) this.hostConn.send(o);
    } else if (this.kind === 'bt' && window.AndroidNearby) {
      window.AndroidNearby.send(JSON.stringify(o));
    }
  },
  sendTo(id, o) {
    if (this.kind === 'online') { const c = this.conns.get(id); if (c && c.open) c.send(o); }
    else if (this.kind === 'bt' && window.AndroidNearby) window.AndroidNearby.sendTo(id, JSON.stringify(o));
  },
  stopListening() {
    if (this.kind === 'bt' && window.AndroidNearby) { try { window.AndroidNearby.stopAdvertising(); } catch (e) {} }
  },
};

window.nearbyEvent = function (type, data) {
  if (Net.kind !== 'bt') return;
  if (type === 'status' || type === 'error') Net.handlers.status(data);
  else if (type === 'peer') { const o = JSON.parse(data); Net.handlers.peer(o.id, o.name); }
  else if (type === 'left') { if (Net.isHost) Net.handlers.left(data); else Net.handlers.lost(); }
  else if (type === 'connected') Net.handlers.connected();
  else if (type === 'message') {
    const o = JSON.parse(data);
    let d; try { d = JSON.parse(o.d); } catch (e) { return; }
    Net.handlers.msg(Net.isHost ? o.from : 'H', d);
  }
};
