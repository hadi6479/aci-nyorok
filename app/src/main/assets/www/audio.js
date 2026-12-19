'use strict';
// ---------------- Bunyi: muzik suspen, tapak kaki, degupan jantung, jeritan bergema ----------------
// Semua bunyi dijana dengan Web Audio (tiada fail muzik). Suara jeritan datang dari
// Text-to-Speech telefon (AndroidVoice) jika ada; jika tiada, suara sintetik digunakan.

const Sound = {
  ctx: null, master: null, music: null, sfx: null, echoIn: null,
  enabled: localStorage.getItem('an_sound') !== '0',
  noise: null, voiceBuf: null, voiceTried: false,
  musicNodes: null, tension: 0, nextBeat: 0, nextEerie: 0, timer: null,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? 1 : 0; this.master.connect(ctx.destination);
    this.music = ctx.createGain(); this.music.gain.value = 0.9; this.music.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    // gema: delay + suapbalik + penapis
    const delay = ctx.createDelay(2); delay.delayTime.value = 0.32;
    const fb = ctx.createGain(); fb.gain.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.echoIn = ctx.createGain();
    this.echoIn.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(this.sfx);
    // penimbal hingar untuk tapak kaki
    const len = ctx.sampleRate * 0.4;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.loadVoice();
  },

  setEnabled(on) {
    this.enabled = on;
    localStorage.setItem('an_sound', on ? '1' : '0');
    if (this.master) this.master.gain.value = on ? 1 : 0;
  },

  loadVoice() {
    if (this.voiceBuf || !this.ctx || !window.AndroidVoice) return;
    let b64 = '';
    try { b64 = window.AndroidVoice.getVoice(); } catch (e) { b64 = ''; }
    if (!b64) return;
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    this.ctx.decodeAudioData(bytes.buffer).then(buf => { this.voiceBuf = buf; }).catch(() => {});
  },

  // ---- muzik suspen ----
  startMusic() {
    if (!this.ctx || this.musicNodes) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const out = ctx.createGain(); out.gain.value = 0; out.gain.linearRampToValueAtTime(0.11, t + 3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 6;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.6;
    const o3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 82.4;
    const g3 = ctx.createGain(); g3.gain.value = 0.35;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lfoG = ctx.createGain(); lfoG.gain.value = 140;
    lfo.connect(lfoG); lfoG.connect(lp.frequency);
    o1.connect(lp); o2.connect(lp); o3.connect(g3); g3.connect(lp); lp.connect(out); out.connect(this.music);
    [o1, o2, o3, lfo].forEach(o => o.start());
    this.musicNodes = { out, lp, oscs: [o1, o2, o3, lfo] };
    this.nextBeat = t + 1; this.nextEerie = t + 4;
    this.timer = setInterval(() => this.tick(), 100);
  },
  stopMusic() {
    if (!this.musicNodes) return;
    const { out, oscs } = this.musicNodes, t = this.ctx.currentTime;
    out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + 1);
    setTimeout(() => oscs.forEach(o => { try { o.stop(); } catch (e) {} }), 1200);
    this.musicNodes = null;
    clearInterval(this.timer); this.timer = null;
  },
  setTension(v) {
    this.tension = clamp(v, 0, 1);
    if (this.musicNodes) this.musicNodes.lp.frequency.setTargetAtTime(240 + this.tension * 500, this.ctx.currentTime, 0.4);
  },
  tick() {
    const ctx = this.ctx, t = ctx.currentTime;
    if (t >= this.nextBeat) {
      const v = this.tension;
      if (v > 0.05) { this.thump(t, 0.25 + v * 0.55); this.thump(t + 0.24, 0.18 + v * 0.4); }
      this.nextBeat = t + lerp(1.6, 0.48, v);
    }
    if (t >= this.nextEerie) {
      this.eerie(t);
      this.nextEerie = t + 6 + Math.random() * 8;
    }
  },
  thump(t, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.25);
  },
  eerie(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = 520 + Math.random() * 420;
    o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (Math.random() < 0.5 ? 0.82 : 1.12), t + 3.5);
    const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = 6;
    vib.connect(vg); vg.connect(o.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.028, t + 1.4); g.gain.linearRampToValueAtTime(0, t + 3.6);
    o.connect(g); g.connect(this.music); g.connect(this.echoIn);
    o.start(t); vib.start(t); o.stop(t + 3.8); vib.stop(t + 3.8);
  },

  // ---- tapak kaki ----
  footstep(vol, pan) {
    if (!this.ctx || vol <= 0.01) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = 0.8 + Math.random() * 0.3;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 180 + Math.random() * 120; bp.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 1.4, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    let last = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); last = p; }
    src.connect(bp); bp.connect(g); last.connect(this.sfx);
    src.start(t, Math.random() * 0.2, 0.15);
  },

  // ---- jeritan "Di mana korang haaa?" ----
  jerit(vol = 1) {
    if (!this.ctx) return;
    if (!this.voiceBuf) this.loadVoice();
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.gain.value = vol;
    g.connect(this.sfx); g.connect(this.echoIn);
    if (this.voiceBuf) {
      const s = ctx.createBufferSource(); s.buffer = this.voiceBuf; s.playbackRate.value = 0.92;
      s.connect(g); s.start(t);
      return;
    }
    // suara sintetik: "di... ma... na... haaaa"
    const syll = [[0, 0.22, 180, 320], [0.28, 0.22, 170, 700], [0.56, 0.26, 160, 650], [0.95, 1.3, 150, 750]];
    for (const [off, dur, f0, form] of syll) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t + off); o.frequency.linearRampToValueAtTime(f0 * 0.82, t + off + dur);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = form; bp.Q.value = 3;
      const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = form * 1.9; bp2.Q.value = 4;
      const e = ctx.createGain(); e.gain.setValueAtTime(0, t + off); e.gain.linearRampToValueAtTime(0.5, t + off + 0.04); e.gain.setValueAtTime(0.5, t + off + dur - 0.08); e.gain.linearRampToValueAtTime(0, t + off + dur);
      o.connect(bp); o.connect(bp2); bp.connect(e); bp2.connect(e); e.connect(g);
      o.start(t + off); o.stop(t + off + dur + 0.05);
    }
  },

  door(open) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(open ? 500 : 900, t); bp.frequency.linearRampToValueAtTime(open ? 900 : 300, t + 0.25); bp.Q.value = 6;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    src.connect(bp); bp.connect(g); g.connect(this.sfx); src.start(t, 0, 0.32);
    if (!open) { const o = ctx.createOscillator(); o.frequency.value = 90; const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.25, t + 0.26); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.connect(g2); g2.connect(this.sfx); o.start(t + 0.25); o.stop(t + 0.42); }
  },

  // ---- kesan bunyi ringkas ----
  beep(kind) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const seq = {
      caught: [[440, 0, 0.12], [330, 0.12, 0.12], [220, 0.24, 0.3]],
      power: [[660, 0, 0.08], [990, 0.08, 0.14]],
      tick: [[880, 0, 0.05]],
      start: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.22]],
      win: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1046, 0.36, 0.4]],
      safe: [[784, 0, 0.1], [988, 0.1, 0.1], [1175, 0.2, 0.1], [1568, 0.3, 0.35]],
      glare: [[1400, 0, 0.3], [1200, 0.05, 0.3]],
      point: [[988, 0, 0.06], [1319, 0.06, 0.1]],
      open: [[392, 0, 0.15], [523, 0.15, 0.15], [659, 0.3, 0.3]],
    }[kind] || [];
    for (const [f, off, dur] of seq) {
      const o = ctx.createOscillator(); o.type = kind === 'caught' ? 'square' : 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + off); g.gain.exponentialRampToValueAtTime(0.18, t + off + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + off + dur);
      o.connect(g); g.connect(this.sfx); o.start(t + off); o.stop(t + off + dur + 0.02);
    }
  },
};

window.voiceEvent = function (state) { if (state === 'ready') Sound.loadVoice(); };

const Vib = {
  enabled: localStorage.getItem('an_vib') !== '0',
  set(on) { this.enabled = on; localStorage.setItem('an_vib', on ? '1' : '0'); },
  go(ms) {
    if (!this.enabled) return;
    try { if (window.AndroidVoice) window.AndroidVoice.vibrate(ms); else if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  },
};
