'use strict';
// ---------------- Dunia 3D (three.js): maze, barang, karakter, lampu ----------------

const World = {
  renderer: null, scene: null, camera: null, root: null, lights: null,
  tex: {}, mats: {}, playerLight: null,

  init(container) {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.setClearColor(0x070B1C);
    container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x070B1C, 5, 27);
    this.camera = new THREE.PerspectiveCamera(62, 2, 0.1, 60);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(new THREE.HemisphereLight(0xa8b4ff, 0x1a1f40, 0.9));
    this.scene.add(new THREE.AmbientLight(0x404a80, 0.35));
    this.playerLight = new THREE.PointLight(0xfff0d0, 1.1, 9, 1.6);
    this.scene.add(this.playerLight);
    this.makeTextures();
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
      g.fillStyle = '#2B3A86';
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
      for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(255,255,255,0.025)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    });
    this.tex.crate = this.canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#9C6735'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#B07A45'; for (let y = 0; y < h; y += 32) g.fillRect(0, y + 2, w, 28);
      g.strokeStyle = '#6E4522'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12);
      g.lineWidth = 10; g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.moveTo(w - 10, 10); g.lineTo(10, h - 10); g.stroke();
    });
    this.tex.cupboard = this.canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = '#7A4A2A'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#8E5A34'; g.fillRect(8, 8, w / 2 - 12, h - 16); g.fillRect(w / 2 + 4, 8, w / 2 - 12, h - 16);
      g.fillStyle = '#E8C070'; g.fillRect(w / 2 - 10, h / 2 - 10, 6, 20); g.fillRect(w / 2 + 4, h / 2 - 10, 6, 20);
    });
    this.tex.barrel = this.canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = '#3C4858'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#4E5C6E'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 8, h);
      g.fillStyle = '#2A3340'; g.fillRect(0, 10, w, 5); g.fillRect(0, h - 15, w, 5);
    });
    const L = (map, extra) => new THREE.MeshLambertMaterial(Object.assign({ map }, extra || {}));
    this.mats.wall = L(this.tex.wall);
    this.mats.floor = L(this.tex.floor);
    this.mats.crate = L(this.tex.crate);
    this.mats.cupboard = L(this.tex.cupboard);
    this.mats.barrel = L(this.tex.barrel);
    this.mats.top = new THREE.MeshLambertMaterial({ color: 0x2E3D8C });
  },

  clear() {
    if (this.root) {
      this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      this.scene.remove(this.root);
    }
    this.root = new THREE.Group();
    this.scene.add(this.root);
  },

  build(maze) {
    this.clear();
    const G = maze.G, size = G * BLOCK;
    // lantai
    const ft = this.tex.floor.clone(); ft.needsUpdate = true; ft.repeat.set(G / 2, G / 2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ map: ft }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(size / 2, 0, size / 2);
    this.root.add(floor);
    // dinding (hanya blok yang bersebelahan dengan laluan)
    const wallList = [];
    for (let bz = 0; bz < G; bz++) for (let bx = 0; bx < G; bx++) {
      if (!maze.isWallBlock(bx, bz)) continue;
      let exposed = false;
      for (const [dx, dz] of DIRS) { const x = bx + dx, z = bz + dz; if (x >= 0 && z >= 0 && x < G && z < G && !maze.isWallBlock(x, z)) exposed = true; }
      if (exposed) wallList.push([bx, bz]);
    }
    const wallGeo = new THREE.BoxGeometry(BLOCK, WALL_H, BLOCK);
    const walls = new THREE.InstancedMesh(wallGeo, this.mats.wall, wallList.length);
    const m = new THREE.Matrix4();
    wallList.forEach(([bx, bz], i) => { m.makeTranslation(bx * BLOCK + BLOCK / 2, WALL_H / 2, bz * BLOCK + BLOCK / 2); walls.setMatrixAt(i, m); });
    walls.computeBoundingSphere();
    this.root.add(walls);
    // barang
    const byType = { crate: [], stack: [], cupboard: [], barrel: [] };
    maze.props.forEach(p => byType[p.type].push(p));
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const addBoxes = (list, mat, fn) => {
      if (!list.length) return;
      const parts = [];
      list.forEach(p => fn(p, parts));
      const mesh = new THREE.InstancedMesh(unit, mat, parts.length);
      parts.forEach((s, i) => {
        m.compose(new THREE.Vector3(s[0], s[1], s[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s[6] || 0, 0)), new THREE.Vector3(s[3], s[4], s[5]));
        mesh.setMatrixAt(i, m);
      });
      mesh.computeBoundingSphere();
      this.root.add(mesh);
    };
    addBoxes(byType.crate, this.mats.crate, (p, out) => out.push([p.x, p.h / 2, p.z, p.hx * 2, p.h, p.hz * 2]));
    addBoxes(byType.stack, this.mats.crate, (p, out) => {
      const s = p.hx * 2, hh = p.h / 2;
      out.push([p.x, hh / 2, p.z, s, hh, s]);
      out.push([p.x + 0.05, hh * 1.5, p.z - 0.04, s * 0.92, hh, s * 0.92, 0.12]);
    });
    addBoxes(byType.cupboard, this.mats.cupboard, (p, out) => out.push([p.x, p.h / 2, p.z, p.hx * 2, p.h, p.hz * 2]));
    if (byType.barrel.length) {
      const bg = new THREE.CylinderGeometry(0.45, 0.45, 1.1, 12);
      const mesh = new THREE.InstancedMesh(bg, this.mats.barrel, byType.barrel.length);
      byType.barrel.forEach((p, i) => { m.makeTranslation(p.x, 0.55, p.z); mesh.setMatrixAt(i, m); });
      mesh.computeBoundingSphere();
      this.root.add(mesh);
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
