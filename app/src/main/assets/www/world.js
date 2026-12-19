'use strict';
// ---------------- Dunia 3D (three.js): map, perabot, pintu, karakter manusia, Tiang Ibu, lampu ----------------

const GFX = {
  level: localStorage.getItem('an_gfx') || 'sederhana',     // rendah | sederhana | tinggi
  set(v) { this.level = v; localStorage.setItem('an_gfx', v); World.applyGfx(); },
  get ratio() { const d = window.devicePixelRatio || 1; return this.level === 'rendah' ? Math.min(d, 0.75) : this.level === 'tinggi' ? Math.min(d, 1.5) : Math.min(d, 1); },
  get shadows() { return this.level === 'tinggi'; },
  get torches() { return this.level !== 'rendah'; },
  get seg() { return this.level === 'rendah' ? 0.55 : this.level === 'tinggi' ? 1 : 0.75; },
};
const GFX_NAME = { rendah: 'Rendah', sederhana: 'Sederhana', tinggi: 'Tinggi' };

const World = {
  renderer: null, scene: null, camera: null, root: null,
  tex: {}, mats: {}, playerLight: null, darkLights: null, brightLights: null, dark: true,
  doors: new Map(), ibu: null,

  init(container) {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(GFX.ratio);
    r.setClearColor(0x141A36);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 2, 0.1, 140);
    this.camera.rotation.order = 'YXZ';
    // lampu malam (maze): langit biru lembut + cahaya bulan
    this.darkLights = new THREE.Group();
    const moon = this.moon = new THREE.DirectionalLight(0xc9d6ff, 1.0);
    moon.position.set(-20, 40, 12);
    moon.shadow.mapSize.set(1024, 1024); moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03;
    Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
    this.darkLights.add(new THREE.HemisphereLight(0xa9bcff, 0x3a2e24, 1.25), moon, moon.target);
    // lampu cerah (map lain)
    this.brightLights = new THREE.Group();
    const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(30, 60, 18);
    this.brightLights.add(new THREE.HemisphereLight(0xffffff, 0x8a7a64, 1.25), new THREE.AmbientLight(0xffffff, 0.25), sun);
    this.scene.add(this.darkLights, this.brightLights);
    this.playerLight = new THREE.PointLight(0xffe2b8, 2.2, 8, 1.4);
    this.scene.add(this.playerLight);
    this.makeTextures();
    this.unit = {
      b: new THREE.BoxGeometry(1, 1, 1),
      c: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
      s: new THREE.SphereGeometry(0.5, 14, 10),
      cz: new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 1, true),
    };
    this.unit.cx = this.unit.c;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },

  applyGfx() {
    if (!this.renderer) return;
    this.renderer.setPixelRatio(GFX.ratio);
    this.resize();
  },

  resize() {
    if (!this.renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  },

  canvasTex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (rep) t.repeat.set(rep[0], rep[1]);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    return t;
  },

  makeTextures() {
    const rnd = mulberry32(7);
    const noise = (g, w, h, a) => { for (let i = 0; i < w * h / 8; i++) { const v = rnd() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${a * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); } };
    // dinding maze: plaster krim, jalur bawah hijau-biru, garis kuning
    this.tex.wall = this.canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#e9e1d2'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.08);
      g.fillStyle = '#2b8f86'; g.fillRect(0, h * 0.78, w, h * 0.22);
      g.fillStyle = '#f4c95d'; g.fillRect(0, h * 0.75, w, h * 0.03);
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, h * 0.98, w, h * 0.02);
      g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(0, 0, 2, h * 0.75); g.fillRect(w / 2, 0, 2, h * 0.75);
    });
    this.tex.floor = this.canvasTex(256, 256, (g, w, h) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 150 + rnd() * 18; g.fillStyle = `rgb(${v - 8},${v - 14},${v - 26})`; g.fillRect(x * 64, y * 64, 64, 64); }
      noise(g, w, h, 0.08);
      g.strokeStyle = 'rgba(40,30,20,.45)'; g.lineWidth = 3;
      for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    });
    this.tex.plaza = this.canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#c9b48d'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.1);
      g.strokeStyle = 'rgba(90,60,30,.35)'; g.lineWidth = 3;
      for (let r = 30; r < 180; r += 30) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); }
    });
    // dinding rumah: kertas dinding lembut (diwarnakan dengan warna tema)
    this.tex.paper = this.canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.05)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 6, h);
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, h - 10, w, 10);
    });
    this.tex.plank = this.canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.12)'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 2);
    });
    this.tex.picket = this.canvasTex(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = '#ffffff';
      for (let x = 2; x < w; x += 16) g.fillRect(x, 6, 10, h - 6);
      g.fillRect(0, 18, w, 6); g.fillRect(0, 44, w, 6);
    });
    this.mats.wall = new THREE.MeshLambertMaterial({ map: this.tex.wall });
    this.mats.floor = new THREE.MeshLambertMaterial({ map: this.tex.floor });
    this.mats.inst = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mats.instIn = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  },

  clear() {
    if (this.root) {
      this.root.traverse(o => { if (o.geometry && !Object.values(this.unit).includes(o.geometry)) o.geometry.dispose(); });
      this.scene.remove(this.root);
    }
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.doors.clear();
    this.ibu = null;
  },

  setTheme(dark, sky) {
    this.dark = dark;
    this.darkLights.visible = dark; this.brightLights.visible = !dark;
    this.playerLight.intensity = dark ? 2.2 : 0;
    if (dark) { this.scene.fog = new THREE.Fog(0x141A36, 9, 34); this.renderer.setClearColor(0x141A36); }
    else { this.scene.fog = new THREE.Fog(sky, 40, 120); this.renderer.setClearColor(sky); }
  },

  build(map) {
    this.clear();
    const sh = GFX.shadows;
    if (this.renderer.shadowMap.enabled !== sh) { this.renderer.shadowMap.enabled = sh; Object.values(this.mats).forEach(m => m.needsUpdate = true); }
    this.moon.castShadow = sh;
    const G = map.G, B = map.B, size = G * B;
    const outdoor = map.T && map.T.outdoor;
    this.setTheme(!!map.dark, outdoor ? 0xA9DBFF : 0xCFE4F5);
    // ---- lantai ----
    let floorMat;
    if (map.dark) {
      const ft = this.tex.floor.clone(); ft.needsUpdate = true; ft.repeat.set(size / 3, size / 3);
      floorMat = new THREE.MeshLambertMaterial({ map: ft });
    } else {
      const px = 16;
      const tex = this.canvasTex(G * px, G * px, (g) => {
        for (let bz = 0; bz < G; bz++) for (let bx = 0; bx < G; bx++) {
          const c = map.floor[bz * G + bx];
          const col = c >= 0 ? c : 0xCCCCCC;
          g.fillStyle = '#' + col.toString(16).padStart(6, '0');
          g.fillRect(bx * px, bz * px, px, px);
          if (col === FLOORS.rumput || col === FLOORS.pasir) {
            for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,' + (0.04 + Math.random() * 0.06) + ')'; g.fillRect(bx * px + Math.random() * px, bz * px + Math.random() * px, 2, 3); }
          } else if (col === FLOORS.kayu || col === FLOORS.krim) {
            g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(bx * px, bz * px + (bx % 2 ? 7 : 0), px, 1); g.fillRect(bx * px, bz * px, 1, px);
          } else {
            g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(bx * px, bz * px, px, 1); g.fillRect(bx * px, bz * px, 1, px);
          }
        }
      });
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      floorMat = new THREE.MeshLambertMaterial({ map: tex });
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(size / 2, 0, size / 2);
    floor.receiveShadow = true;
    this.root.add(floor);
    if (outdoor) {
      const out = new THREE.Mesh(new THREE.PlaneGeometry(size * 4, size * 4), new THREE.MeshLambertMaterial({ color: 0x6FAF52 }));
      out.rotation.x = -Math.PI / 2; out.position.set(size / 2, -0.02, size / 2);
      this.root.add(out);
    }
    // ---- dinding & pagar ----
    const walls = [], fences = [];
    for (let bz = 0; bz < G; bz++) for (let bx = 0; bx < G; bx++) {
      const v = map.blockAt(bx, bz);
      if (!v) continue;
      let exposed = false;
      for (const [dx, dz] of DIRS) { const x = bx + dx, z = bz + dz; if (x >= 0 && z >= 0 && x < G && z < G && map.blockAt(x, z) === 0) exposed = true; }
      if (!exposed && v === 1) continue;
      (v === 1 ? walls : fences).push([bx, bz]);
    }
    const m = new THREE.Matrix4();
    const wh = map.wallH;
    let wallMat = this.mats.wall;
    if (!map.dark) {
      const t = (map.theme === 'kampung' ? this.tex.plank : this.tex.paper).clone(); t.needsUpdate = true;
      wallMat = new THREE.MeshLambertMaterial({ map: t, color: map.T.wall });
    }
    if (walls.length) {
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(B, wh, B), wallMat, walls.length);
      walls.forEach(([bx, bz], i) => { m.makeTranslation(bx * B + B / 2, wh / 2, bz * B + B / 2); mesh.setMatrixAt(i, m); });
      mesh.computeBoundingSphere(); mesh.castShadow = sh; mesh.receiveShadow = sh; this.root.add(mesh);
      if (map.dark) {
        // bibir atas dinding + lampu dinding
        const capM = new THREE.InstancedMesh(new THREE.BoxGeometry(B + 0.12, 0.12, B + 0.12), new THREE.MeshLambertMaterial({ color: 0xd8cdb8 }), walls.length);
        walls.forEach(([bx, bz], i) => { m.makeTranslation(bx * B + B / 2, wh + 0.06, bz * B + B / 2); capM.setMatrixAt(i, m); });
        capM.computeBoundingSphere(); this.root.add(capM);
        const lamps = [], rl = mulberry32(map.seed + 3);
        for (const [bx, bz] of walls) {
          if (rl() > 0.16) continue;
          for (const [dx, dz] of DIRS) {
            if (map.blockAt(bx + dx, bz + dz) !== 0) continue;
            lamps.push([bx * B + B / 2 + dx * (B / 2 + 0.03), bz * B + B / 2 + dz * (B / 2 + 0.03), dx !== 0]);
            break;
          }
        }
        if (lamps.length) {
          const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), new THREE.MeshBasicMaterial({ color: 0xffd58a }), lamps.length);
          lamps.forEach(([x, z, xs], i) => { m.compose(new THREE.Vector3(x, 2.15, z), new THREE.Quaternion(), new THREE.Vector3(xs ? 0.2 : 1, 1, xs ? 1 : 0.2)); lm.setMatrixAt(i, m); });
          lm.computeBoundingSphere(); this.root.add(lm);
          // cahaya hangat lembut di lantai bawah lampu (tanpa lampu sebenar, murah)
          const glowT = this.glowTex || (this.glowTex = this.canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(255,210,140,.55)'); gr.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }));
          const gm = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), lamps.length);
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
          lamps.forEach(([x, z, xs], i) => { m.compose(new THREE.Vector3(x - (xs ? Math.sign(x - Math.round(x / B) * B) : 0), 0.02, z), q, new THREE.Vector3(1, 1, 1)); gm.setMatrixAt(i, m); });
          gm.computeBoundingSphere(); this.root.add(gm);
        }
      }
    }
    if (fences.length) {
      const fm = new THREE.MeshLambertMaterial({ map: this.tex.picket, transparent: true, alphaTest: 0.5, color: 0xF4F1EA, side: THREE.DoubleSide });
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(B, map.fenceH, B), fm, fences.length);
      fences.forEach(([bx, bz], i) => { m.makeTranslation(bx * B + B / 2, map.fenceH / 2, bz * B + B / 2); mesh.setMatrixAt(i, m); });
      mesh.computeBoundingSphere(); this.root.add(mesh);
    }
    // ---- barang ----
    const parts = { b: [], c: [], s: [], cx: [], cz: [] };
    for (const p of map.props) {
      if (p.removed) continue;
      const { list, door } = propModel(p);
      const th = p.rot * Math.PI / 2, cs = Math.cos(th), sn = Math.sin(th);
      for (const q of list) {
        const [sh2, lx, ly, lz, sx, sy, sz, col, rx] = q;
        parts[sh2].push({ x: p.x + lx * cs + lz * sn, y: ly, z: p.z - lx * sn + lz * cs, sx, sy, sz, col, th, rx: rx || 0, sh: sh2 });
      }
      if (door) this.makeDoor(p, door);
    }
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    for (const sh2 of Object.keys(parts)) {
      const arr = parts[sh2];
      if (!arr.length) continue;
      const mesh = new THREE.InstancedMesh(this.unit[sh2], sh2 === 'cz' ? this.mats.instIn : this.mats.inst, arr.length);
      arr.forEach((it, i) => {
        if (sh2 === 'cx') e.set(it.rx, it.th, Math.PI / 2, 'YXZ');
        else if (sh2 === 'cz') e.set(Math.PI / 2 + it.rx, it.th, 0, 'YXZ');
        else e.set(it.rx, it.th, 0, 'YXZ');
        q.setFromEuler(e);
        s.set(it.sx, it.sy, it.sz);
        m.compose(v.set(it.x, it.y, it.z), q, s);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHex(it.col));
      });
      mesh.computeBoundingSphere(); mesh.castShadow = sh; mesh.receiveShadow = sh;
      this.root.add(mesh);
    }
    if (map.ibu) this.buildIbu(map);
  },

  // ---- Tiang Ibu: tiang emas bercahaya, gelang di lantai, bola di atas ----
  buildIbu(map) {
    const [x, z] = map.ibu, g = new THREE.Group();
    g.position.set(x, 0, z);
    if (map.plazaBox) {
      const [x0, z0, x1, z1] = map.plazaBox;
      const pt = this.tex.plaza.clone(); pt.needsUpdate = true; pt.repeat.set(1, 1);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshLambertMaterial({ map: pt }));
      pl.rotation.x = -Math.PI / 2; pl.position.set((x0 + x1) / 2 - x, 0.01, (z0 + z1) / 2 - z); pl.receiveShadow = true; g.add(pl);
    }
    const gold = new THREE.MeshLambertMaterial({ color: 0xffd166, emissive: 0xb07400, emissiveIntensity: 0.9 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.3, 28), new THREE.MeshLambertMaterial({ color: 0x8a6a3a }));
    base.position.y = 0.15; g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 3.1, 28), gold);
    pole.position.y = 1.85; g.add(pole);
    for (const y of [0.7, 1.6, 2.5]) { const band = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 28), gold); band.rotation.x = Math.PI / 2; band.position.y = y; g.add(band); }
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xff6b6b });
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), orbMat); orb.position.y = 3.75; g.add(orb);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(RULES.ibuRadius, 0.06, 8, 64), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; g.add(ring);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 26, 20, 1, true), beamMat); beam.position.y = 13; g.add(beam);
    const light = new THREE.PointLight(0xff8a8a, 6, 14, 1.4); light.position.y = 3.2; g.add(light);
    this.root.add(g);
    this.ibu = { g, orb, orbMat, ringMat, beamMat, light, open: null, t: 0 };
    this.setIbu(false);
  },
  setIbu(open) {
    const I = this.ibu; if (!I || I.open === open) return;
    I.open = open;
    const c = open ? 0x7ef9ff : 0xff6b6b;
    I.orbMat.color.setHex(c); I.ringMat.color.setHex(c); I.beamMat.color.setHex(c); I.light.color.setHex(open ? 0x8ff8ff : 0xff8a8a);
  },

  // pintu almari/loker/tandas: berengsel di kiri, buka ke luar
  makeDoor(p, dd) {
    const th = p.rot * Math.PI / 2, cs = Math.cos(th), sn = Math.sin(th);
    const hx = -p.w / 2, hz = p.d / 2 + 0.01;
    const pivot = new THREE.Group();
    pivot.position.set(p.x + hx * cs + hz * sn, 0, p.z - hx * sn + hz * cs);
    pivot.rotation.y = th;
    const mat = new THREE.MeshLambertMaterial({ color: dd.color });
    const panel = new THREE.Mesh(this.unit.b, mat);
    panel.scale.set(p.w - 0.04, dd.h, 0.05);
    panel.position.set(p.w / 2, dd.y + dd.h / 2, 0);
    const knob = new THREE.Mesh(this.unit.s, new THREE.MeshLambertMaterial({ color: 0xE8C070 }));
    knob.scale.set(0.08, 0.08, 0.08); knob.position.set(p.w - 0.15, dd.y + dd.h * 0.5, 0.05);
    pivot.add(panel, knob);
    if (dd.vent) { const v2 = new THREE.Mesh(this.unit.b, new THREE.MeshLambertMaterial({ color: 0x222833 })); v2.scale.set(p.w * 0.5, 0.18, 0.06); v2.position.set(p.w / 2, dd.y + dd.h * 0.8, 0.01); pivot.add(v2); }
    this.root.add(pivot);
    this.doors.set(p.idx, { pivot, base: th, ang: 0, target: 0 });
  },
  setDoor(idx, open) { const d = this.doors.get(idx); if (d) d.target = open ? -1.85 : 0; },
  animate(dt) {
    for (const d of this.doors.values()) {
      if (Math.abs(d.ang - d.target) < 0.001) continue;
      d.ang += (d.target - d.ang) * Math.min(1, dt * 10);
      d.pivot.rotation.y = d.base + d.ang;
    }
    const I = this.ibu;
    if (I) { I.t += dt; const k = I.open ? 1 : 0.4; I.orb.scale.setScalar(1 + Math.sin(I.t * 3) * 0.08 * k); I.light.intensity = (I.open ? 8 : 4) + Math.sin(I.t * 3) * 1.5; I.beamMat.opacity = I.open ? 0.16 + Math.sin(I.t * 2) * 0.04 : 0.06; }
  },

  // ---- karakter manusia ----
  // opts: { label, labelColor, seeker }
  makeChar(ch, opts) {
    opts = opts || {};
    const c = buildHuman(ch.look || {}, !!opts.seeker);
    const g = c.root;
    let sprite = null;
    if (opts.label) {
      sprite = this.makeLabel(opts.label, opts.labelColor || '#F4F6FF');
      sprite.position.y = 2.05;
      g.add(sprite);
    }
    this.root.add(g);
    const model = {
      group: g, mat: c.mat, sprite, light: null, rig: c, crouch: false, phase: Math.random() * 6, caughtLabel: false,
      setCrouch(v) { this.crouch = v; if (sprite) sprite.position.y = v ? 1.45 : 2.05; },
      setGhost(on) { const o = on ? 0.3 : 1; if (c.mat.opacity !== o) { c.mat.opacity = o; c.mat.depthWrite = !on; c.glow.opacity = o; } },
      setFade(o) { c.mat.opacity = o; c.mat.depthWrite = o >= 1; c.glow.opacity = o; },
      animate(dt, moving, running, hide) { poseHuman(c, this, dt, moving, running, this.crouch, hide); },
      dispose() { g.parent && g.parent.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); },
    };
    if (opts.seeker && this.dark && GFX.torches) {
      const s = new THREE.SpotLight(0xfff0c8, 14, 17, Math.PI / 6.5, 0.5, 1.3);
      s.position.set(0, 1.45, -0.25);
      const tgt = new THREE.Object3D(); tgt.position.set(0, 0.6, -6);
      g.add(s, tgt); s.target = tgt;
      model.light = s;
    }
    return model;
  },

  makeLabel(text, color) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(250, g.measureText(text).width + 28);
    g.fillStyle = 'rgba(10,15,38,0.8)';
    const x = 128 - w / 2; g.beginPath(); g.roundRect ? g.roundRect(x, 8, w, 48, 14) : g.rect(x, 8, w, 48); g.fill();
    g.fillStyle = color; g.fillText(text, 128, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true, fog: false }));
    sp.scale.set(1.6, 0.4, 1);
    return sp;
  },

  setCamera(x, y, z, yaw, pitch) {
    this.camera.position.set(x, y, z);
    this.camera.rotation.set(pitch, yaw, 0);
  },
  followShadow(x, z) {
    if (!this.moon.castShadow) return;
    this.moon.position.set(x - 20, 40, z + 12); this.moon.target.position.set(x, 0, z); this.moon.target.updateMatrixWorld();
  },

  render() { this.renderer.render(this.scene, this.camera); },
};

// =====================================================================
//  Manusia kartun: dibina dari bentuk asas, kemudian digabung per "tulang"
//  supaya setiap karakter hanya ~14 objek lukis. Menghadap -z (depan permainan).
// =====================================================================
function buildHuman(o, seeker) {
  const SEG = GFX.seg, sg = n => Math.max(6, Math.round(n * SEG));
  const C = hex => new THREE.Color(hex);
  const parts = [];   // { parent, geo, color, glow }
  const add = (parent, geo, color, pos, rot, scl, glow) => {
    const mm = new THREE.Mesh(geo);
    if (pos) mm.position.set(pos[0], pos[1], pos[2]);
    if (rot) mm.rotation.set(rot[0], rot[1], rot[2]);
    if (scl) mm.scale.set(scl[0], scl[1], scl[2]);
    mm.updateMatrix();
    parts.push({ parent, geo: geo.clone().applyMatrix4(mm.matrix), color: C(color), glow });
    return mm;
  };
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, Math.max(2, Math.round(4 * SEG)), sg(14));
  const sph = (r, w, h, ps, pl, ts, tl) => new THREE.SphereGeometry(r, sg(w || 20), sg(h || 14), ps, pl, ts, tl);
  const pivot = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const root = new THREE.Group();
  const body = pivot(root, 0, 0, 0); body.rotation.y = Math.PI;   // model dibina menghadap +z
  const skin = o.skin || '#e0b090', hair = o.hair || '#2a1a14', shirt = o.shirt || '#ff7a59', pants = o.pants || '#2d3a5a', shoe = o.shoe || '#f4f4f4';
  const sleeve = o.jacket || shirt;
  const hips = pivot(body, 0, 0.69, 0);
  add(hips, cap(0.17, 0.04), pants, null, null, [1.12, 1, 0.85]);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const hp = pivot(hips, 0.105 * s, -0.03, 0);
    add(hp, cap(0.088, 0.14), pants, [0, -0.14, 0]);
    const kn = pivot(hp, 0, -0.29, 0);
    add(kn, cap(0.078, 0.14), pants, [0, -0.13, 0]);
    const an = pivot(kn, 0, -0.29, 0);
    add(an, cap(0.085, 0.13), shoe, [0, -0.015, 0.06], [Math.PI / 2, 0, 0], [1.05, 1, 0.82]);
    add(an, new THREE.BoxGeometry(0.17, 0.035, 0.3), '#2a2a2a', [0, -0.085, 0.06]);
    legs.push({ hp, kn, an });
  }
  const spine = pivot(hips, 0, 0.05, 0);
  add(spine, cap(0.195, 0.15), shirt, [0, 0.2, 0], null, [1.1, 1, 0.78]);
  if (o.jacket) {
    add(spine, cap(0.205, 0.12), o.jacket, [0, 0.23, -0.005], null, [1.13, 1, 0.8]);
    add(spine, new THREE.BoxGeometry(0.13, 0.36, 0.02), shirt, [0, 0.21, 0.158]);
  }
  if (o.stripe) add(spine, new THREE.TorusGeometry(0.197, 0.022, 6, sg(32)), o.stripe, [0, 0.24, 0], [Math.PI / 2, 0, 0], [1.11, 0.79, 1]);
  if (seeker) {
    // vest Pencari: oren dengan jalur reflektif bercahaya
    add(spine, cap(0.212, 0.1), '#ff5a3c', [0, 0.22, 0], null, [1.12, 1, 0.82]);
    add(spine, new THREE.TorusGeometry(0.213, 0.018, 6, sg(32)), '#fff3a0', [0, 0.17, 0], [Math.PI / 2, 0, 0], [1.13, 0.83, 1], true);
    add(spine, new THREE.TorusGeometry(0.213, 0.018, 6, sg(32)), '#fff3a0', [0, 0.3, 0], [Math.PI / 2, 0, 0], [1.13, 0.83, 1], true);
  }
  add(spine, new THREE.TorusGeometry(0.085, 0.02, 6, sg(20)), o.jacket ? shirt : shirt, [0, 0.4, 0], [Math.PI / 2, 0, 0]);
  add(spine, cap(0.06, 0.04), skin, [0, 0.43, 0]);
  for (const s of [-1, 1]) {
    const sp = pivot(spine, 0.245 * s, 0.35, 0);
    add(sp, sph(0.085, 14, 10), sleeve, null, null, [1, 0.95, 0.95]);
    add(sp, new THREE.CylinderGeometry(0.078, 0.074, 0.12, sg(16)), sleeve, [0, -0.06, 0]);
    add(sp, cap(0.064, 0.12), o.jacket ? o.jacket : skin, [0, -0.12, 0]);
    const el = pivot(sp, 0, -0.24, 0);
    add(el, cap(0.057, 0.12), skin, [0, -0.1, 0]);
    add(el, sph(0.068, 12, 10), skin, [0, -0.22, 0], null, [0.9, 1.05, 0.75]);
    arms.push({ sp, el, s });
  }
  const head = pivot(spine, 0, 0.67, 0);
  add(head, sph(0.24, 28, 20), skin, null, null, [1, 1.04, 0.97]);
  add(head, sph(0.17, 16, 12), skin, [0, -0.085, 0.05], null, [1, 0.85, 0.9]);
  for (const s of [-1, 1]) add(head, sph(0.055, 10, 8), skin, [0.232 * s, -0.02, -0.01], null, [0.45, 1, 0.75]);
  for (const s of [-1, 1]) {
    add(head, sph(0.05, 14, 10), '#ffffff', [0.088 * s, 0, 0.197], null, [0.95, 1.2, 0.5]);
    add(head, sph(0.034, 12, 10), o.eye || '#4a2a14', [0.088 * s, -0.006, 0.216], null, [1, 1.15, 0.45]);
    add(head, sph(0.018, 8, 6), '#120c08', [0.088 * s, -0.006, 0.226], null, [1, 1.1, 0.4]);
    add(head, sph(0.01, 6, 4), '#ffffff', [0.098 * s, 0.012, 0.232], null, null, true);
    add(head, cap(0.011, 0.06), o.brow || hair, [0.09 * s, 0.088, 0.205], [0, 0, Math.PI / 2 - 0.1 * s]);
    if (o.lashes) add(head, cap(0.008, 0.05), '#1a120c', [0.1 * s, 0.055, 0.212], [0, 0, Math.PI / 2 - 0.25 * s]);
    if (o.blush) add(head, sph(0.035, 8, 6), '#f0a0a0', [0.135 * s, -0.055, 0.165], null, [1, 0.6, 0.3]);
  }
  add(head, sph(0.026, 10, 8), skin, [0, -0.045, 0.228], null, [1, 0.85, 0.75]);
  add(head, new THREE.TorusGeometry(0.038, 0.009, 6, 16, Math.PI * 0.9), '#7a2e2e', [0, -0.095, 0.207], [0, 0, Math.PI * 1.05]);
  // rambut
  const hs = o.hairStyle || 'short', R = 0.246;
  const clump = (theta, phi, r, len, flow, flat, lift) => {
    const n = new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
    const f = new THREE.Vector3(flow[0], flow[1], flow[2]).normalize();
    const t = f.clone().sub(n.clone().multiplyScalar(f.dot(n))).normalize(), x = new THREE.Vector3().crossVectors(t, n).normalize();
    const mtx = new THREE.Matrix4().makeBasis(x, t, n);
    const pos = n.clone().multiplyScalar(R + (lift || 0)).add(t.clone().multiplyScalar(len * 0.35));
    const geo = cap(r, len); geo.scale(1, 1, flat || 0.55); geo.applyMatrix4(mtx); geo.translate(pos.x, pos.y, pos.z);
    parts.push({ parent: head, geo, color: C(hair) });
  };
  const HP = Math.PI / 2;
  if (hs !== 'tudung') {
    add(head, sph(0.252, 28, 16, 0, Math.PI * 2, 0, hs === 'bob' ? 1.05 : 0.98), hair, [0, 0.005, 0], null, [1.01, 1.04, 0.99]);
    const backT = hs === 'bob' ? 2.15 : hs === 'pony' ? 1.85 : 1.9;
    add(head, sph(0.25, 28, 16, HP + 1.25, Math.PI * 2 - 2.5, 0, backT), hair, [0, 0.005, 0], null, [1.02, 1.04, 1]);
  }
  if (hs === 'short') {
    [[-0.56, 0.9, [1, -0.5, 0.4]], [-0.28, 0.82, [1, -0.45, 0.3]], [0, 0.8, [1, -0.4, 0.2]], [0.28, 0.84, [1, -0.3, 0.1]], [0.56, 0.92, [0.6, -0.6, 0]]].forEach(([d, th, f]) => clump(th, HP + d, 0.055, 0.12, f, 0.5, 0.01));
    [[0.4, 0], [0.35, 1.6], [0.42, 3], [0.3, 4.4]].forEach(([th, ph]) => clump(th, ph, 0.06, 0.1, [0, -0.2, -1], 0.5, 0.012));
  } else if (hs === 'spiky') {
    for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; add(head, new THREE.ConeGeometry(0.06, 0.17, 8), hair, [Math.sin(a) * 0.13, 0.2, Math.cos(a) * 0.12], [Math.cos(a) * 0.6 + 0.25, 0, -Math.sin(a) * 0.6]); }
    for (let i = 0; i < 5; i++) add(head, new THREE.ConeGeometry(0.05, 0.14, 8), hair, [-0.12 + i * 0.06, 0.17, 0.18], [1.0, 0, (i - 2) * -0.15]);
  } else if (hs === 'pony') {
    [[-0.6, 0.92, [1, -0.8, 0]], [-0.32, 0.86, [1, -0.6, 0.2]], [-0.05, 0.82, [1, -0.5, 0.2]], [0.22, 0.86, [1, -0.6, 0.1]], [0.48, 0.95, [0.4, -1, 0]]].forEach(([d, th, f]) => clump(th, HP + d, 0.05, 0.13, f, 0.45, 0.01));
    for (const s of [-1, 1]) clump(1.35, HP + 1.12 * s, 0.035, 0.2, [0, -1, 0.15], 0.6, 0.005);
    add(head, new THREE.TorusGeometry(0.04, 0.016, 6, 14), o.tie || '#ff5d8f', [0, 0.2, -0.21], [0.9, 0, 0]);
    add(head, cap(0.075, 0.14), hair, [0, 0.14, -0.3], [-0.9, 0, 0]);
    add(head, cap(0.07, 0.2), hair, [0, -0.02, -0.36], [0.25, 0, 0]);
    add(head, cap(0.05, 0.14), hair, [0, -0.19, -0.33], [-0.35, 0, 0]);
  } else if (hs === 'bob') {
    for (let i = -3; i <= 3; i++) clump(0.82, HP + i * 0.2, 0.045, 0.1, [0, -1, 0.15], 0.45, 0.012);
    for (const s of [-1, 1]) { add(head, cap(0.1, 0.14), hair, [0.205 * s, -0.08, 0], [0, 0, -0.08 * s], [0.7, 1, 1.25]); add(head, sph(0.09, 12, 10), hair, [0.2 * s, -0.19, 0.02], null, [0.75, 0.55, 1.2]); }
    add(head, new THREE.BoxGeometry(0.07, 0.02, 0.03), '#ff7aa8', [0.15, 0.17, 0.16], [0, 0, 0.5]);
  } else if (hs === 'cap') {
    const cc = o.capColor || '#e63946';
    add(head, sph(0.262, 28, 14, 0, Math.PI * 2, 0, 1.2), cc, [0, 0.03, 0]);
    add(head, new THREE.CylinderGeometry(0.2, 0.2, 0.022, sg(28), 1, false, -HP, Math.PI), cc, [0, 0.125, 0.15], [0.14, 0, 0], [1, 1, 1.25]);
    add(head, sph(0.025, 8, 6), cc, [0, 0.29, 0]);
    for (const s of [-1, 1]) clump(1.45, HP + 1.2 * s, 0.04, 0.05, [0, -1, -0.3], 0.5, 0.004);
  } else if (hs === 'tudung') {
    add(head, sph(0.262, 32, 22, HP + 0.82, Math.PI * 2 - 1.64, 0, Math.PI * 0.8), hair, null, null, [1, 1.05, 1.03]);
    add(head, sph(0.258, 24, 12, HP - 0.85, 1.7, 0, 0.7), hair, null, null, [1, 1.05, 1.03]);
    add(head, sph(0.23, 28, 14, HP + 0.62, Math.PI * 2 - 1.24, 1.7, 1.2), hair, [0, -0.08, 0], null, [1.05, 1, 1.05]);
    const pts = [[0.13, 0.04], [0.16, -0.06], [0.24, -0.18], [0.31, -0.3], [0.34, -0.4], [0.33, -0.43]].map(([x, y]) => new THREE.Vector2(x, y));
    const lg = new THREE.LatheGeometry(pts, sg(36)); lg.scale(1, 1, 0.8); lg.translate(0, -0.13, 0);
    // lathe terbuka: lukis dua muka dengan salinan terbalik
    parts.push({ parent: head, geo: lg, color: C(hair) });
    const lg2 = lg.clone(); lg2.scale(0.985, 1, 0.985); const ix = lg2.index; if (ix) { const a = ix.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; } } const nm = lg2.attributes.normal; for (let i = 0; i < nm.count; i++) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i));
    parts.push({ parent: head, geo: lg2, color: C(hair) });
  }
  if (seeker) {
    // lampu kepala
    add(head, new THREE.TorusGeometry(0.255, 0.018, 6, sg(28)), '#333333', [0, 0.06, 0], [Math.PI / 2 - 0.15, 0, 0], [1, 1, 1.0]);
    add(head, sph(0.045, 10, 8), '#fff6d0', [0, 0.1, 0.26], null, [1, 0.8, 0.6], true);
  }
  // gabung per tulang
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 1 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1 });
  const byParent = new Map();
  for (const p of parts) { const k = p.parent.uuid + (p.glow ? 'g' : ''); if (!byParent.has(k)) byParent.set(k, { parent: p.parent, glow: !!p.glow, list: [] }); byParent.get(k).list.push(p); }
  for (const { parent, glow: gl, list } of byParent.values()) {
    const geo = mergeColored(list);
    const mesh = new THREE.Mesh(geo, gl ? glow : mat);
    mesh.castShadow = GFX.shadows; mesh.receiveShadow = false;
    parent.add(mesh);
  }
  return { root, body, hips, spine, head, legs, arms, mat, glow };
}

function mergeColored(list) {
  let n = 0;
  const geos = list.map(p => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo; n += g.attributes.position.count; return [g, p.color]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const [g, c] of geos) {
    const P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++, o++) {
      pos[o * 3] = P.getX(i); pos[o * 3 + 1] = P.getY(i); pos[o * 3 + 2] = P.getZ(i);
      nor[o * 3] = N.getX(i); nor[o * 3 + 1] = N.getY(i); nor[o * 3 + 2] = N.getZ(i);
      col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

// gaya badan: jalan, lari, duduk, menyorok
function poseHuman(c, st, dt, moving, running, crouch, hide) {
  const spd = moving ? (running ? 12 : crouch ? 6 : 8) : 0;
  st.phase += dt * spd;
  st.blend = (st.blend || 0) + ((moving ? 1 : 0) - (st.blend || 0)) * Math.min(1, dt * 8);
  st.cr = (st.cr || 0) + ((crouch ? 1 : 0) - (st.cr || 0)) * Math.min(1, dt * 10);
  const b = st.blend, k = st.cr, ph = st.phase;
  const amp = (running ? 0.85 : 0.55) * (1 - k * 0.5);
  const sw = Math.sin(ph) * amp * b;
  const bob = Math.abs(Math.cos(ph)) * (running ? 0.06 : 0.03) * b;
  c.hips.position.y = 0.69 - k * 0.33 + bob;
  for (let i = 0; i < 2; i++) {
    const L = c.legs[i], s = i ? -1 : 1;
    const a = sw * s - k * (i ? 0.75 : 1.25);
    const kn = Math.max(0, -Math.sin(ph + (i ? Math.PI : 0)) * (running ? 1.2 : 0.7) * b) + k * (i ? 1.55 : 1.9);
    L.hp.rotation.x = a; L.kn.rotation.x = kn; L.an.rotation.x = -(a + kn) * 0.9 + k * 0.1;
  }
  c.spine.rotation.x = k * 0.42 + (running ? 0.18 : 0.04) * b + Math.sin(ph * 2) * 0.01;
  for (let i = 0; i < 2; i++) {
    const A = c.arms[i], s = i ? 1 : -1;
    A.sp.rotation.x = -sw * s * 1.1 - k * 0.6 - (hide ? 0.4 : 0);
    A.sp.rotation.z = 0.16 * A.s;
    A.el.rotation.x = -(running ? 1.3 : 0.35) * (0.4 + b * 0.6) - k * 0.9;
  }
  c.head.rotation.x = -k * 0.25;
}

// =====================================================================
//  Model barang (bentuk ringkas). Setiap bahagian:
//  [bentuk, x, y, z, sx, sy, sz, warna, putarX]  — koordinat tempatan, depan = +z
//  bentuk: b kotak, c silinder tegak, s sfera, cx silinder melintang (paksi x), cz silinder melintang (paksi z, terbuka)
// =====================================================================
function shell(w, d, h, c, inner) {
  return [
    ['b', 0, h / 2, -d / 2 + 0.03, w, h, 0.06, c], ['b', -w / 2 + 0.03, h / 2, 0, 0.06, h, d, c], ['b', w / 2 - 0.03, h / 2, 0, 0.06, h, d, c],
    ['b', 0, h - 0.03, 0, w, 0.06, d, c], ['b', 0, 0.03, 0, w, 0.06, d, c], ['b', 0, h / 2, -d / 2 + 0.07, w - 0.12, h - 0.12, 0.02, inner || 0x2A2A33],
  ];
}
function propModel(p) {
  const w = p.w, d = p.d, h = p.h;
  const L = [];
  let door = null;
  const add = (...a) => L.push(a);
  switch (p.type) {
    case 'crate': add('b', 0, h / 2, 0, w, h, d, 0xB07A45); add('b', 0, h / 2, 0, w + 0.02, 0.12, d + 0.02, 0x6E4522); add('b', 0, h / 2, 0, 0.12, h + 0.01, d + 0.02, 0x6E4522); break;
    case 'stack': add('b', 0, h / 4, 0, w, h / 2, d, 0xB07A45); add('b', 0.04, h * 0.75, -0.03, w * 0.92, h / 2, d * 0.92, 0x9C6735); add('b', 0, h / 4, 0, w + 0.02, 0.1, d + 0.02, 0x6E4522); break;
    case 'barrel': add('c', 0, h / 2, 0, w, h, d, 0x3C4858); add('c', 0, h * 0.25, 0, w + 0.02, 0.06, d + 0.02, 0x2A3340); add('c', 0, h * 0.75, 0, w + 0.02, 0.06, d + 0.02, 0x2A3340); break;
    case 'cupboard': L.push(...shell(w, d, h, 0x7A4A2A)); door = { y: 0.06, h: h - 0.12, color: 0x8E5A34 }; break;
    case 'almari': L.push(...shell(w, d, h, 0x8E5A34)); add('b', 0, h + 0.04, 0, w + 0.06, 0.08, d + 0.06, 0x6E4522); door = { y: 0.06, h: h - 0.12, color: 0xA86F45 }; break;
    case 'loker': L.push(...shell(w, d, h, 0x3E6FB0)); door = { y: 0.06, h: h - 0.12, color: 0x4A7FC1, vent: true }; break;
    case 'tandas': L.push(...shell(w, d, h, 0xB9C4CF, 0xEDEFF2)); add('c', 0, 0.22, -d / 2 + 0.4, 0.4, 0.44, 0.5, 0xFFFFFF); door = { y: 0.15, h: h - 0.3, color: 0xC9D3DD }; break;
    case 'kabinet': L.push(...shell(w, d, h, 0xC9B08A)); add('b', 0, h + 0.03, 0, w + 0.04, 0.06, d + 0.04, 0x7D7F86); door = { y: 0.06, h: h - 0.12, color: 0xD8C3A0 }; break;
    case 'reban': L.push(...shell(w, d, h, 0xA0703C, 0x5A3A1E)); add('b', 0, h + 0.1, 0, w + 0.3, 0.08, d + 0.3, 0x8B2F2A); door = { y: 0.06, h: h - 0.12, color: 0xC9A36B, vent: true }; break;
    case 'rumahmainan': L.push(...shell(w, d, h * 0.75, 0xFF8A65, 0xFFE0D0)); add('b', -w * 0.25, h * 0.85, 0, w * 0.62, 0.08, d + 0.2, 0xE04B3C, 0); add('b', 0, h * 0.82, 0, w + 0.2, 0.16, d + 0.2, 0xE04B3C); door = { y: 0.06, h: h * 0.75 - 0.12, color: 0xFFC857 }; break;
    case 'katil':
      add('b', 0, 0.2, 0, w, 0.4, d, 0x8E5A34); add('b', 0, 0.48, 0.04, w - 0.08, 0.18, d - 0.14, 0xF4F1EA);
      add('b', 0, 0.5, d * 0.18, w - 0.04, 0.2, d * 0.6, 0x6EC8FF); add('b', 0, 0.62, -d / 2 + 0.3, w * 0.7, 0.12, 0.32, 0xFFFFFF);
      add('b', 0, 0.55, -d / 2 + 0.04, w, 1.1, 0.08, 0x6E4522); break;
    case 'meja': case 'mejapanjang': case 'mejaguru': {
      const cloth = p.type === 'meja' ? 0xE86A5A : p.type === 'mejapanjang' ? 0x4FA3D9 : 0x8E5A34;
      add('b', 0, h - 0.03, 0, w, 0.06, d, 0x9C6735);
      add('b', 0, (h - 0.03) / 2, 0, w - 0.02, h - 0.03, d - 0.02, cloth);
      add('b', 0, h + 0.005, 0, w + 0.06, 0.02, d + 0.06, p.type === 'mejaguru' ? 0x6E4522 : 0xF4F1EA);
      if (p.type === 'mejaguru') add('b', 0.3, h + 0.08, 0, 0.3, 0.12, 0.22, 0x3A8FD9);
      if (p.type === 'meja') add('c', 0, h + 0.12, 0, 0.18, 0.2, 0.18, 0xFFD15C);
      break;
    }
    case 'sofa': add('b', 0, 0.25, 0.05, w, 0.5, d - 0.1, 0x5B7BD5); add('b', 0, 0.6, -d / 2 + 0.14, w, 0.75, 0.28, 0x4A66B8); add('b', -w / 2 + 0.12, 0.45, 0.05, 0.24, 0.5, d - 0.1, 0x4A66B8); add('b', w / 2 - 0.12, 0.45, 0.05, 0.24, 0.5, d - 0.1, 0x4A66B8); break;
    case 'tv': add('b', 0, 0.3, 0, w, 0.6, d, 0x6E4522); add('b', 0, 0.98, -0.05, 1.25, 0.72, 0.06, 0x111111); add('b', 0, 0.98, -0.01, 1.15, 0.62, 0.01, 0x2E5D8A); break;
    case 'peti': add('b', 0, h / 2, 0, w, h, d, 0xE9EEF2); add('b', 0, h * 0.62, d / 2, w - 0.02, 0.02, 0.02, 0x9AA3AD); add('b', w / 2 - 0.12, h * 0.75, d / 2 + 0.02, 0.04, 0.3, 0.04, 0x9AA3AD); break;
    case 'tab': add('b', 0, h / 2, 0, w, h, d, 0xFFFFFF); add('b', 0, h - 0.05, 0, w - 0.2, 0.06, d - 0.2, 0x9EC3E6); add('b', -w / 2 + 0.05, 1.1, 0, 0.04, 1.6, d, 0xF7B5C8); break;
    case 'rak': {
      add('b', 0, h / 2, -0.02, w, h, d - 0.04, 0x8E5A34);
      const cols = [0xD9534F, 0x3A8FD9, 0xFFD15C, 0x4FA35A, 0xC79BFF];
      for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) add('b', -w / 2 + 0.18 + i * (w - 0.3) / 4, 0.28 + r * 0.45, d / 2 - 0.06, (w - 0.4) / 4.4, 0.32, 0.08, cols[(r + i) % 5]);
      break;
    }
    case 'pasu': add('c', 0, 0.25, 0, 0.45, 0.5, 0.45, 0xC56A3A); add('s', 0, 0.75, 0, 0.62, 0.62, 0.62, 0x4FA35A); break;
    case 'kotakbesar': add('b', 0, h / 2, 0, w, h, d, 0xC99A5B); add('b', 0, h + 0.002, 0, 0.2, 0.01, d + 0.01, 0xE8D08A); break;
    case 'solek': add('b', 0, 0.4, 0, w, 0.8, d, 0xD8B48A); add('b', 0, 1.15, -d / 2 + 0.05, 0.7, 0.62, 0.04, 0xBFE3F5); break;
    case 'mejamurid': add('b', 0, 0.72, 0, w, 0.05, d, 0xD9B47A); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('b', a * (w / 2 - 0.05), 0.35, b * (d / 2 - 0.05), 0.04, 0.7, 0.04, 0x5B6573); add('b', 0, 0.44, 0.42, 0.4, 0.05, 0.36, 0x3A8FD9); break;
    case 'papan': add('b', 0, 1.45, 0, w, 1.25, d, 0x2E5D3A); add('b', 0, 0.8, 0.04, w, 0.06, 0.1, 0x8E5A34); break;
    case 'kaunter': add('b', 0, 0.5, 0, w, 1.0, d, 0xD9534F); add('b', 0, 1.03, 0, w + 0.05, 0.05, d + 0.05, 0xEEEEEE); break;
    case 'rakbarang': {
      add('b', 0, h / 2, 0, w, h, d * 0.25, 0xBFC4CC);
      for (let r = 0; r < 4; r++) add('b', 0, 0.12 + r * 0.48, 0, w, 0.04, d, 0x9AA3AD);
      const cols = [0xFF7A59, 0x6EC8FF, 0xFFD15C, 0x7BE0B5, 0xC79BFF, 0xFFFFFF];
      for (let r = 0; r < 4; r++) for (let i = 0; i < 8; i++) for (const sd of [-1, 1]) add('b', -w / 2 + 0.25 + i * (w - 0.5) / 7.5, 0.3 + r * 0.48, sd * d * 0.3, 0.36, 0.3, 0.26, cols[(r * 3 + i + (sd > 0 ? 1 : 0)) % 6]);
      break;
    }
    case 'troli': add('b', 0, 0.75, 0, w, 0.45, d - 0.1, 0x9AA3AD); add('b', 0, 1.0, -d / 2 + 0.03, w, 0.05, 0.05, 0xD9534F); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('c', a * 0.25, 0.08, b * 0.4, 0.12, 0.12, 0.12, 0x222222); add('b', 0, 0.4, 0, 0.04, 0.6, 0.04, 0x9AA3AD); break;
    case 'juruwang': add('b', 0, 0.5, 0, w, 1.0, d, 0x3A8FD9); add('b', 0, 1.03, 0, w + 0.05, 0.05, d + 0.05, 0xEEEEEE); add('b', 0.4, 1.18, 0, 0.4, 0.25, 0.35, 0x333333); break;
    case 'freezer': add('b', 0, h / 2, 0, w, h, d, 0xF4F6F8); add('b', 0, h + 0.01, 0, w - 0.1, 0.02, d - 0.1, 0x9EC3E6); break;
    case 'palet': add('b', 0, 0.07, 0, w, 0.14, d, 0xB08A5A); add('b', 0, 0.45, 0, w - 0.05, 0.62, d - 0.05, 0xC99A5B); add('b', 0.03, 1.1, -0.02, w - 0.15, 0.62, d - 0.15, 0xB78A50); break;
    case 'pokok': add('c', 0, 2.0, 0, 0.42, 4.0, 0.42, 0x7A5230); add('s', 0, 4.6, 0, 2.8, 2.2, 2.8, 0x3E9B4F); add('s', 0.6, 4.1, 0.3, 1.6, 1.2, 1.6, 0x4FAF58); break;
    case 'semak': add('s', 0, 0.6, 0, 1.6, 1.3, 1.6, 0x4E9F48); add('s', 0.35, 0.85, 0.2, 0.9, 0.8, 0.9, 0x5DB356); add('s', -0.3, 0.8, -0.25, 0.9, 0.8, 0.9, 0x46913F); break;
    case 'tongair': add('c', 0, h / 2, 0, w, h, d, 0x2F7FD0); add('c', 0, h + 0.03, 0, w + 0.04, 0.06, d + 0.04, 0x1E5FA5); break;
    case 'kereta':
      add('b', 0, 0.55, 0, w, 0.6, d, 0x9C5B4A); add('b', 0, 1.12, -0.2, w - 0.15, 0.58, d * 0.5, 0xB06A58); add('b', 0, 1.12, -0.2, w - 0.12, 0.42, d * 0.48, 0x9FC1DA);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('cx', a * (w / 2 - 0.05), 0.32, b * (d / 2 - 0.7), 0.64, 0.22, 0.64, 0x222222);
      break;
    case 'kayu': for (let i = 0; i < 3; i++) add('cx', 0, 0.2, -0.3 + i * 0.3, 0.4, w, 0.4, 0x8A5A34); for (let i = 0; i < 2; i++) add('cx', 0, 0.55, -0.15 + i * 0.3, 0.4, w * 0.95, 0.4, 0x9C6A40); add('cx', 0, 0.85, 0, 0.36, w * 0.9, 0.36, 0x7A4A2A); break;
    case 'gelongsor':
      add('b', 0, 0.9, -d / 2 + 0.45, w, 1.8, 0.9, 0x3A8FD9); add('b', 0, 1.9, -d / 2 + 0.45, w + 0.1, 0.2, 1.0, 0xFF7A59);
      add('b', 0, 1.0, 0.55, w * 0.85, 0.08, 2.5, 0xFFD15C, 0.68); break;
    case 'terowong': add('cz', 0, 0.6, 0, 1.2, d, 1.2, 0xFF7A59); add('b', 0, 0.02, 0, 1.0, 0.04, d, 0xE8D08A); break;
    case 'bangku': add('b', 0, 0.45, 0.05, w, 0.06, d - 0.1, 0xA86F45); add('b', 0, 0.75, -d / 2 + 0.05, w, 0.3, 0.05, 0xA86F45); add('b', -w / 2 + 0.1, 0.22, 0, 0.06, 0.44, d - 0.1, 0x333333); add('b', w / 2 - 0.1, 0.22, 0, 0.06, 0.44, d - 0.1, 0x333333); break;
    case 'buaian':
      add('c', -w / 2, h / 2, 0, 0.1, h, 0.1, 0xD9534F); add('c', w / 2, h / 2, 0, 0.1, h, 0.1, 0xD9534F); add('cx', 0, h, 0, 0.1, w, 0.1, 0xD9534F);
      add('b', -0.5, 0.5, 0, 0.5, 0.05, 0.3, 0x333333); add('b', 0.5, 0.5, 0, 0.5, 0.05, 0.3, 0x333333);
      add('c', -0.5, 1.35, 0, 0.02, 1.7, 0.02, 0x777777); add('c', 0.5, 1.35, 0, 0.02, 1.7, 0.02, 0x777777); break;
    case 'tiang': break; // dilukis khas oleh World.buildIbu
    default: add('b', 0, h / 2, 0, w, h, d, 0x999999);
  }
  return { list: L, door };
}
