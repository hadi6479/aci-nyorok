'use strict';
// ---------------- Dunia 3D (three.js): map, perabot, pintu, karakter, lampu ----------------

const World = {
  renderer: null, scene: null, camera: null, root: null,
  tex: {}, mats: {}, playerLight: null, darkLights: null, brightLights: null, dark: true,
  doors: new Map(),

  init(container) {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.setClearColor(0x070B1C);
    container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 2, 0.1, 140);
    this.camera.rotation.order = 'YXZ';
    // lampu gelap (maze)
    this.darkLights = new THREE.Group();
    this.darkLights.add(new THREE.HemisphereLight(0xa8b4ff, 0x1a1f40, 0.9), new THREE.AmbientLight(0x404a80, 0.35));
    // lampu cerah (map lain)
    this.brightLights = new THREE.Group();
    const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(30, 60, 18);
    this.brightLights.add(new THREE.HemisphereLight(0xffffff, 0x8a7a64, 1.25), new THREE.AmbientLight(0xffffff, 0.25), sun);
    this.scene.add(this.darkLights, this.brightLights);
    this.playerLight = new THREE.PointLight(0xfff0d0, 1.1, 9, 1.6);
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
    return t;
  },

  makeTextures() {
    this.tex.wall = this.canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#34449A'; g.fillRect(0, 0, w, h);
      for (let row = 0; row < 8; row++) {
        const y = row * 16, off = row % 2 ? 16 : 0;
        for (let x = -32; x < w; x += 32) { g.fillStyle = (row * 7 + x) % 3 ? '#3A4BA6' : '#31409A'; g.fillRect(x + off + 1, y + 1, 30, 14); }
      }
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, h - 10, w, 10);
    });
    this.tex.floor = this.canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#161E46'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#222C5E'; g.lineWidth = 3;
      g.strokeRect(1.5, 1.5, 61, 61); g.strokeRect(65.5, 1.5, 61, 61); g.strokeRect(1.5, 65.5, 61, 61); g.strokeRect(65.5, 65.5, 61, 61);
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
  },

  setTheme(dark, sky) {
    this.dark = dark;
    this.darkLights.visible = dark; this.brightLights.visible = !dark;
    this.playerLight.intensity = dark ? 1.1 : 0;
    if (dark) { this.scene.fog = new THREE.Fog(0x070B1C, 5, 27); this.renderer.setClearColor(0x070B1C); }
    else { this.scene.fog = new THREE.Fog(sky, 40, 120); this.renderer.setClearColor(sky); }
  },

  build(map) {
    this.clear();
    const G = map.G, B = map.B, size = G * B;
    const outdoor = map.T && map.T.outdoor;
    this.setTheme(!!map.dark, outdoor ? 0xA9DBFF : 0xCFE4F5);
    // ---- lantai ----
    let floorMat;
    if (map.dark) {
      const ft = this.tex.floor.clone(); ft.needsUpdate = true; ft.repeat.set(G / 2, G / 2);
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
      mesh.computeBoundingSphere(); this.root.add(mesh);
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
        const [sh, lx, ly, lz, sx, sy, sz, col, rx] = q;
        parts[sh].push({ x: p.x + lx * cs + lz * sn, y: ly, z: p.z - lx * sn + lz * cs, sx, sy, sz, col, th, rx: rx || 0, sh });
      }
      if (door) this.makeDoor(p, door);
    }
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    for (const sh of Object.keys(parts)) {
      const arr = parts[sh];
      if (!arr.length) continue;
      const mesh = new THREE.InstancedMesh(this.unit[sh], sh === 'cz' ? this.mats.instIn : this.mats.inst, arr.length);
      arr.forEach((it, i) => {
        if (sh === 'cx') e.set(it.rx, it.th, Math.PI / 2, 'YXZ');
        else if (sh === 'cz') e.set(Math.PI / 2 + it.rx, it.th, 0, 'YXZ');
        else e.set(it.rx, it.th, 0, 'YXZ');
        q.setFromEuler(e);
        s.set(it.sx, it.sy, it.sz);
        m.compose(v.set(it.x, it.y, it.z), q, s);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHex(it.col));
      });
      mesh.computeBoundingSphere();
      this.root.add(mesh);
    }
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
  },

  // ---- karakter ----
  makeChar(color, label, labelColor) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 1 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 4, 10), mat);
    body.position.y = 0.62;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), mat);
    head.position.y = 1.5;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0F1530 });
    const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
    const e2 = e1.clone();
    e1.position.set(-0.1, 0.04, -0.24); e2.position.set(0.1, 0.04, -0.24);
    head.add(e1, e2);
    g.add(body, head);
    let sprite = null;
    if (label) {
      sprite = this.makeLabel(label, labelColor || '#F4F6FF');
      sprite.position.y = 2.1;
      g.add(sprite);
    }
    this.root.add(g);
    return {
      group: g, body, head, mat, sprite, crouch: false, light: null,
      setCrouch(c) {
        if (c === this.crouch) return;
        this.crouch = c;
        body.scale.y = c ? 0.55 : 1; body.position.y = c ? 0.36 : 0.62;
        head.position.y = c ? 0.86 : 1.5;
        if (sprite) sprite.position.y = c ? 1.4 : 2.1;
      },
      setGhost(on) { mat.opacity = on ? 0.3 : 1; mat.depthWrite = !on; },
      dispose() { g.parent && g.parent.remove(g); },
    };
  },

  addFlashlight(ch) {
    if (!this.dark) return;
    const s = new THREE.SpotLight(0xffe9a8, 2.2, 18, Math.PI / 7, 0.45, 1.2);
    s.position.set(0.25, 1.3, -0.2);
    const tgt = new THREE.Object3D(); tgt.position.set(0.25, 0.9, -6);
    ch.group.add(s, tgt); s.target = tgt;
    ch.light = s;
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
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true }));
    sp.scale.set(1.6, 0.4, 1);
    return sp;
  },

  setCamera(x, y, z, yaw, pitch) {
    this.camera.position.set(x, y, z);
    this.camera.rotation.set(pitch, yaw, 0);
  },

  render() { this.renderer.render(this.scene, this.camera); },
};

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
    default: add('b', 0, h / 2, 0, w, h, d, 0x999999);
  }
  return { list: L, door };
}
