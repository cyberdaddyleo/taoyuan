// 生灵：乡民、小舟、白鹤、蝴蝶、锦鲤；粒子特效
import * as THREE from 'three';
import { TYPES, DX, DZ, boatGeo, villagerGeos, craneGeos } from './models.js';
import { N, HS, WATER_Y, HALF } from './world.js';
import { makePointsMat, softTexture, glowTexture, U } from './render.js';

const ROBES = ['#c9503d', '#3f8f8a', '#e9dcc0', '#7aa5c9', '#d98fa6', '#6f9a5f', '#f3f0e8', '#b98ad0', '#e3b04b'];
const UMBS = ['#d9573f', '#e6b84d', '#4f9c88', '#e07f97', '#7f9fcf'];

export class Life {
  constructor(scene, world, mainMat) {
    this.scene = scene; this.w = world; this.mainMat = mainMat;
    const g = villagerGeos();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.MAXV = 56;
    this.body = new THREE.InstancedMesh(g.body, mat, this.MAXV);
    this.head = new THREE.InstancedMesh(g.head, mat, this.MAXV);
    this.umb = new THREE.InstancedMesh(g.umb, mat, this.MAXV);
    for (const m of [this.body, this.head, this.umb]) { m.castShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); }
    const white = new THREE.Color(1, 1, 1);
    for (let k = 0; k < this.MAXV; k++) { this.body.setColorAt(k, white); this.umb.setColorAt(k, white); }
    this.people = [];
    this.boats = [];
    this.boatGeo = boatGeo(3);
    this.cranes = [];
    this.craneGeo = craneGeos();
    this.craneMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.craneTimer = 6;
    this.flies = [];
    this.koi = [];
    const fishGeo = new THREE.SphereGeometry(1, 8, 6).scale(0.03, 0.01, 0.075);
    const tail = new THREE.ConeGeometry(0.03, 0.05, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.09).scale(1, 0.3, 1);
    const fg = mergeGeos([fishGeo, tail]);
    this.fish = new THREE.InstancedMesh(fg, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }), 40);
    this.fish.count = 0; this.fish.frustumCulled = false;
    scene.add(this.fish);
    this.fishCols = [new THREE.Color('#f08a3c'), new THREE.Color('#f3efe6'), new THREE.Color('#e8c050'), new THREE.Color('#e05a3a')];
    this.spawnT = 0;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3(1, 1, 1);
    this.enabled = true;
    this.flyGroup = new THREE.Group();
    scene.add(this.flyGroup);
  }
  // 可行走
  walkLevel(i, j) {
    const w = this.w;
    if (!w.inb(i, j)) return -1;
    const h = w.H[j * N + i];
    const o = w.objs.get(j * N + i);
    if (h > 0) {
      if (!o) return h;
      if (o.state !== 'ok') return -1;
      if (TYPES[o.type].walk) return h;
      return -1;
    }
    if (o && o.state === 'ok' && (o.type === 'bridge' || o.type === 'dock')) return 1;
    return -1;
  }
  walkY(i, j) {
    const w = this.w, o = w.obj(i, j), h = w.h(i, j);
    if (h > 0) {
      if (o && o.type === 'stairs') { const c = w.ctxFor(o); return h * HS + (c.dh > 0 ? c.dh * HS * 0.5 : 0.1); }
      if (o && o.type === 'pavilion') return h * HS + 0.11;
      return h * HS;
    }
    if (o) { const c = w.ctxFor(o); return WATER_Y + c.deck + (c.arched ? 0.3 : 0); }
    return WATER_Y;
  }
  canStep(a, b) {
    const la = this.walkLevel(a[0], a[1]), lb = this.walkLevel(b[0], b[1]);
    if (la < 0 || lb < 0) return false;
    if (la === lb) {
      const oa = this.w.obj(a[0], a[1]), ob = this.w.obj(b[0], b[1]);
      // 桥只能沿桥轴走
      for (const [o, p, q] of [[oa, a, b], [ob, b, a]]) {
        if (o && o.type === 'bridge') { const c = this.w.ctxFor(o); const ax = q[0] !== p[0]; if (ax !== c.axisX) return false; }
      }
      return true;
    }
    const oa = this.w.obj(a[0], a[1]), ob = this.w.obj(b[0], b[1]);
    if (oa && oa.type === 'stairs') { const c = this.w.ctxFor(oa); if (c.dh === lb - la && a[0] + DX[c.up] === b[0] && a[1] + DZ[c.up] === b[1]) return true; }
    if (ob && ob.type === 'stairs') { const c = this.w.ctxFor(ob); if (c.dh === la - lb && b[0] + DX[c.up] === a[0] && b[1] + DZ[c.up] === a[1]) return true; }
    return false;
  }
  isPath(i, j) {
    const o = this.w.obj(i, j);
    if (o && TYPES[o.type].walk) return true;
    return this.w.g(i, j) === 1;
  }
  targetCount() {
    let n = 0;
    for (const o of this.w.objs.values()) {
      if (o.state !== 'ok') continue;
      if (o.type === 'house') n += 0.7 + (o.floors - 1) * 0.4;
      else if (o.type === 'bamboo_house' || o.type === 'tower') n += 0.8;
      else if (o.type === 'pavilion' || o.type === 'pagoda') n += 0.4;
    }
    return Math.min(this.MAXV, Math.round(n));
  }
  spawnPerson() {
    const w = this.w;
    const cands = [];
    for (const o of w.objs.values()) {
      if (o.state !== 'ok' || !(o.type === 'house' || o.type === 'bamboo_house' || o.type === 'tower' || o.type === 'pavilion')) continue;
      for (let d = 0; d < 4; d++) { const a = o.i + DX[d], b = o.j + DZ[d]; if (this.walkLevel(a, b) > 0) cands.push([a, b]); }
      if (TYPES[o.type].walk) cands.push([o.i, o.j]);
    }
    if (!cands.length) return;
    const c = cands[Math.floor(Math.random() * cands.length)];
    const p = { from: c, to: c, prev: null, u: 1, speed: 0.4 + Math.random() * 0.25, off: (Math.random() - 0.5) * 0.32, wait: Math.random() * 2, phase: Math.random() * 6, rot: Math.random() * 6, umb: Math.random() < 0.28, ci: this.people.length };
    p.x = w.cx(c[0]); p.z = w.cz(c[1]); p.y = this.walkY(c[0], c[1]);
    p.color = new THREE.Color(ROBES[Math.floor(Math.random() * ROBES.length)]);
    p.ucolor = new THREE.Color(UMBS[Math.floor(Math.random() * UMBS.length)]);
    this.people.push(p);
  }
  nextTile(p) {
    const c = p.to;
    const opts = [];
    let anyPath = false;
    for (let d = 0; d < 4; d++) {
      const n = [c[0] + DX[d], c[1] + DZ[d]];
      if (!this.canStep(c, n)) continue;
      const path = this.isPath(n[0], n[1]);
      if (path) anyPath = true;
      opts.push([n, path]);
    }
    if (!opts.length) return null;
    let tot = 0;
    const ws = opts.map(([n, path]) => {
      let wgt = path ? 6 : (anyPath ? 0.25 : 1);
      if (p.prev && n[0] === p.prev[0] && n[1] === p.prev[1]) wgt *= 0.05;
      tot += wgt; return wgt;
    });
    let r = Math.random() * tot;
    for (let k = 0; k < opts.length; k++) { r -= ws[k]; if (r <= 0) return opts[k][0]; }
    return opts[0][0];
  }
  updatePeople(dt, t) {
    const w = this.w;
    this.spawnT -= dt;
    const target = this.enabled ? this.targetCount() : 0;
    if (this.spawnT <= 0) {
      this.spawnT = 0.3;
      const burst = this.people.length < target * 0.5 ? 6 : 1;
      for (let b = 0; b < burst && this.people.length < target; b++) this.spawnPerson();
      if (this.people.length < target) { /* 继续补齐 */ }
      else if (this.people.length > target) this.people.pop();
    }
    const alive = [];
    for (const p of this.people) {
      if (this.walkLevel(p.to[0], p.to[1]) < 0) continue;
      if (p.wait > 0) { p.wait -= dt; }
      else {
        p.u += dt * p.speed;
        if (p.u >= 1) {
          p.u = 0;
          const nx = this.nextTile(p);
          if (!nx) { p.wait = 1 + Math.random() * 2; p.u = 1; }
          else {
            p.prev = p.from; p.from = p.to; p.to = nx;
            p.y0 = this.walkY(p.from[0], p.from[1]); p.y1 = this.walkY(nx[0], nx[1]);
            if (Math.random() < 0.07) p.wait = 0.8 + Math.random() * 2.5;
          }
        }
      }
      const k = Math.min(1, p.u);
      const fx = w.cx(p.from[0]), fz = w.cz(p.from[1]), tx = w.cx(p.to[0]), tz = w.cz(p.to[1]);
      const dx = tx - fx, dz = tz - fz;
      const len = Math.hypot(dx, dz) || 1;
      const px = -dz / len * p.off, pz = dx / len * p.off;
      p.x = fx + dx * k + px; p.z = fz + dz * k + pz;
      const y0 = p.y0 !== undefined ? p.y0 : this.walkY(p.from[0], p.from[1]);
      const y1 = p.y1 !== undefined ? p.y1 : y0;
      const ss = k * k * (3 - 2 * k);
      p.y = y0 + (y1 - y0) * ss;
      if (len > 0.01 && p.wait <= 0) {
        const tr = Math.atan2(dx, dz);
        let dr = tr - p.rot; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2;
        p.rot += dr * Math.min(1, dt * 8);
      }
      alive.push(p);
    }
    this.people = alive;
    let k = 0;
    for (const p of this.people) {
      const walking = p.wait <= 0 && p.u < 1;
      const bob = walking ? Math.abs(Math.sin(t * 9 + p.phase)) * 0.018 : 0;
      this.e.set(0, p.rot, walking ? Math.sin(t * 9 + p.phase) * 0.06 : 0);
      this.q.setFromEuler(this.e);
      this.v.set(p.x, p.y + bob, p.z);
      this.s.set(1.35, 1.35, 1.35);
      this.m4.compose(this.v, this.q, this.s);
      this.body.setMatrixAt(k, this.m4);
      this.head.setMatrixAt(k, this.m4);
      this.body.setColorAt(k, p.color);
      if ((p.umb && U.uNight.value < 0.5) || this.rainy) { this.umb.setMatrixAt(k, this.m4); this.umb.setColorAt(k, p.ucolor); }
      else { this.s.set(0.0001, 0.0001, 0.0001); this.m4.compose(this.v, this.q, this.s); this.umb.setMatrixAt(k, this.m4); }
      k++;
    }
    for (const m of [this.body, this.head, this.umb]) { m.count = k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  // ---------- 小舟 ----------
  isWaterAt(x, z) {
    if (Math.abs(x) > HALF - 1.2 || Math.abs(z) > HALF - 1.2) return false;
    const [i, j] = this.w.tileAt(x, z);
    if (!this.w.inb(i, j)) return true;
    if (this.w.H[j * N + i] > 0) return false;
    const o = this.w.objs.get(j * N + i);
    return !o || o.type === 'lotus';
  }
  addBoat(x, z) {
    if (this.boats.length >= 10) { const b = this.boats.shift(); this.scene.remove(b.mesh); }
    if (x === undefined) {
      for (let tries = 0; tries < 80; tries++) {
        const a = Math.random() * Math.PI * 2, r = HALF - 2 - Math.random() * 4;
        const xx = Math.cos(a) * r, zz = Math.sin(a) * r;
        if (this.isWaterAt(xx, zz)) { x = xx; z = zz; break; }
      }
      if (x === undefined) return;
    }
    const m = new THREE.Mesh(this.boatGeo, this.mainMat);
    m.castShadow = true;
    m.position.set(x, WATER_Y, z);
    const b = { mesh: m, h: Math.random() * Math.PI * 2, turn: 0, sp: 0.3 + Math.random() * 0.15, ph: Math.random() * 6, stuck: 0 };
    this.boats.push(b);
    this.scene.add(m);
  }
  updateBoats(dt, t) {
    for (const b of this.boats) {
      const p = b.mesh.position;
      const ahead = (ang, d) => this.isWaterAt(p.x + Math.sin(ang) * d, p.z + Math.cos(ang) * d);
      if (!ahead(b.h, 0.75) || !ahead(b.h + 0.4, 0.6) || !ahead(b.h - 0.4, 0.6)) {
        if (!b.turn) b.turn = ahead(b.h + 1.2, 0.8) ? 1 : ahead(b.h - 1.2, 0.8) ? -1 : (Math.random() < 0.5 ? 1 : -1);
        b.h += b.turn * dt * 1.6;
        b.stuck += dt;
      } else {
        b.turn = 0; b.stuck = 0;
        b.h += Math.sin(t * 0.3 + b.ph) * dt * 0.15;
        p.x += Math.sin(b.h) * b.sp * dt;
        p.z += Math.cos(b.h) * b.sp * dt;
      }
      if (b.stuck > 6 || !this.isWaterAt(p.x, p.z)) { b.stuck = 0; const a = Math.random() * 6.28; const r = HALF - 2.2; if (this.isWaterAt(Math.cos(a) * r, Math.sin(a) * r)) { p.x = Math.cos(a) * r; p.z = Math.sin(a) * r; } }
      p.y = WATER_Y + Math.sin(t * 1.5 + b.ph) * 0.012;
      b.mesh.rotation.set(Math.sin(t * 1.2 + b.ph) * 0.04, b.h - Math.PI / 2, Math.sin(t * 1.7 + b.ph) * 0.03);
      b.mesh.visible = this.enabled;
    }
  }

  // ---------- 白鹤 ----------
  spawnCranes() {
    const n = 3 + Math.floor(Math.random() * 3);
    const a = Math.random() * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const start = dir.clone().multiplyScalar(-HALF - 14);
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    start.add(side.clone().multiplyScalar((Math.random() - 0.5) * 12));
    const y = 4.5 + Math.random() * 2;
    for (let k = 0; k < n; k++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.craneGeo.body, this.craneMat);
      const wl = new THREE.Mesh(this.craneGeo.wing, this.craneMat);
      const wr = new THREE.Mesh(this.craneGeo.wing, this.craneMat);
      wr.scale.x = -1;
      g.add(body, wl, wr);
      for (const m of [body, wl, wr]) m.castShadow = true;
      const row = Math.ceil(k / 2), sd = k % 2 ? 1 : -1;
      const pos = start.clone().add(dir.clone().multiplyScalar(-row * 0.7)).add(side.clone().multiplyScalar(sd * row * 0.6));
      pos.y = y + (Math.random() - 0.5) * 0.3;
      g.position.copy(pos);
      g.rotation.y = Math.atan2(dir.x, dir.z);
      g.scale.setScalar(1.3);
      this.scene.add(g);
      this.cranes.push({ g, wl, wr, dir, sp: 1.6, ph: Math.random() * 6, life: 60 });
    }
  }
  updateCranes(dt, t) {
    this.craneTimer -= dt;
    if (this.craneTimer <= 0 && this.enabled) { this.spawnCranes(); this.craneTimer = 28 + Math.random() * 20; }
    this.cranes = this.cranes.filter((c) => {
      c.g.position.addScaledVector(c.dir, c.sp * dt);
      c.g.position.y += Math.sin(t * 0.8 + c.ph) * dt * 0.1;
      const f = Math.sin(t * 5 + c.ph);
      c.wl.rotation.z = f * 0.55;
      c.wr.rotation.z = -f * 0.55;
      c.life -= dt;
      if (c.life <= 0) { this.scene.remove(c.g); return false; }
      return true;
    });
  }
  // ---------- 蝴蝶 ----------
  updateFlies(dt, t, season, night) {
    const want = this.enabled && night < 0.3 && season < 2 ? 8 : 0;
    if (this.flies.length < want) {
      const fl = [];
      for (const o of this.w.objs.values()) if (o.type === 'flowers' || o.type === 'peach') fl.push(o);
      if (fl.length) {
        const o = fl[Math.floor(Math.random() * fl.length)];
        const g = new THREE.Group();
        const col = ['#f7f3e6', '#f2cf63', '#8fb8e8', '#f2a3b5'][Math.floor(Math.random() * 4)];
        const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
        const wg = new THREE.PlaneGeometry(0.07, 0.06).translate(0.035, 0, 0).rotateX(-Math.PI / 2);
        const a = new THREE.Mesh(wg, m), b = new THREE.Mesh(wg, m);
        b.scale.x = -1;
        g.add(a, b);
        this.flyGroup.add(g);
        this.flies.push({ g, a, b, cx: this.w.cx(o.i), cz: this.w.cz(o.j), cy: this.w.baseY(o.i, o.j) + 0.4, ph: Math.random() * 6, r: 0.3 + Math.random() * 0.4 });
      }
    } else if (this.flies.length > want) {
      const f = this.flies.pop(); this.flyGroup.remove(f.g);
    }
    for (const f of this.flies) {
      const tt = t * 0.7 + f.ph;
      const x = f.cx + Math.sin(tt) * f.r + Math.sin(tt * 2.3) * 0.1, z = f.cz + Math.cos(tt * 0.8) * f.r;
      f.g.position.set(x, f.cy + Math.sin(tt * 3.1) * 0.15, z);
      f.g.rotation.y = tt;
      const fl = Math.sin(t * 22 + f.ph) * 0.9;
      f.a.rotation.z = fl; f.b.rotation.z = -fl;
    }
  }
  // ---------- 锦鲤 ----------
  updateKoi(dt, t) {
    if (!this._koiV || this._koiV !== this.w.version) {
      this._koiV = this.w.version;
      const spots = [];
      for (const o of this.w.objs.values()) if (o.type === 'lotus') spots.push(o);
      this.koi = [];
      for (let k = 0; k < Math.min(36, spots.length * 2); k++) {
        const o = spots[k % spots.length];
        this.koi.push({ x: this.w.cx(o.i), z: this.w.cz(o.j), r: 0.18 + Math.random() * 0.3, sp: (0.5 + Math.random() * 0.6) * (Math.random() < 0.5 ? 1 : -1), ph: Math.random() * 6, c: this.fishCols[k % 4] });
      }
    }
    let k = 0;
    for (const f of this.koi) {
      const a = t * f.sp + f.ph;
      this.v.set(f.x + Math.cos(a) * f.r, WATER_Y + 0.006, f.z + Math.sin(a) * f.r);
      this.e.set(0, -a + (f.sp > 0 ? Math.PI : 0) + Math.sin(t * 6 + f.ph) * 0.2, 0);
      this.q.setFromEuler(this.e); this.s.set(1, 1, 1);
      this.m4.compose(this.v, this.q, this.s);
      this.fish.setMatrixAt(k, this.m4);
      this.fish.setColorAt(k, f.c);
      k++;
    }
    this.fish.count = this.enabled ? k : 0;
    this.fish.instanceMatrix.needsUpdate = true;
    if (this.fish.instanceColor) this.fish.instanceColor.needsUpdate = true;
  }
  update(dt, t, season, night) {
    this.updatePeople(dt, t);
    this.updateBoats(dt, t);
    this.updateCranes(dt, t);
    this.updateFlies(dt, t, season, night);
    this.updateKoi(dt, t);
  }
}

function mergeGeos(list) {
  const P = [], Nn = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    P.push(...g.attributes.position.array); Nn.push(...g.attributes.normal.array);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  return g;
}

// ---------- 粒子 ----------
export class FX {
  constructor(scene) {
    this.MAX = 1400;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.MAX * 3);
    this.size = new Float32Array(this.MAX);
    this.rgba = new Float32Array(this.MAX * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('rgba', new THREE.BufferAttribute(this.rgba, 4));
    this.mat = makePointsMat(softTexture(), false);
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.ps = [];
    // 光晕
    const gg = new THREE.BufferGeometry();
    this.gpos = new Float32Array(600 * 3); this.gsize = new Float32Array(600); this.grgba = new Float32Array(600 * 4);
    gg.setAttribute('position', new THREE.BufferAttribute(this.gpos, 3));
    gg.setAttribute('size', new THREE.BufferAttribute(this.gsize, 1));
    gg.setAttribute('rgba', new THREE.BufferAttribute(this.grgba, 4));
    this.gmat = makePointsMat(glowTexture(), true);
    this.glowPts = new THREE.Points(gg, this.gmat);
    this.glowPts.frustumCulled = false;
    this.glowPts.renderOrder = 6;
    scene.add(this.glowPts);
    this.glowList = [];
    this.meshes = [];
    this.scene = scene;
  }
  emit(o) {
    if (this.ps.length >= this.MAX) this.ps.shift();
    this.ps.push(Object.assign({ vx: 0, vy: 0, vz: 0, life: 1, age: 0, s0: 0.1, s1: 0.2, c: [1, 1, 1], a: 1, grav: 0, drag: 0, kind: 0 }, o));
  }
  setGlows(list) { this.glowList = list; }
  smoke(x, y, z, dark) {
    const g = dark ? 0.35 + Math.random() * 0.15 : 0.75 + Math.random() * 0.15;
    this.emit({ x: x + (Math.random() - 0.5) * 0.3, y, z: z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 0.1 + 0.08, vy: 0.45 + Math.random() * 0.3, vz: (Math.random() - 0.5) * 0.1, life: 2.6, s0: 0.15, s1: 0.7, c: [g, g * 1.0, g * 0.97], a: 0.75 });
  }
  dust(x, y, z, n, col) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = 0.4 + Math.random() * 0.8;
      this.emit({ x, y: y + 0.05, z, vx: Math.cos(a) * sp, vy: 0.3 + Math.random() * 0.5, vz: Math.sin(a) * sp, life: 0.7 + Math.random() * 0.4, s0: 0.12, s1: 0.32, c: col || [0.92, 0.88, 0.78], a: 0.8, drag: 3 });
    }
  }
  sparkle(x, y, z, n) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = 0.3 + Math.random() * 0.6;
      this.emit({ x, y: y + Math.random() * 0.5, z, vx: Math.cos(a) * sp, vy: 0.8 + Math.random() * 0.8, vz: Math.sin(a) * sp, life: 0.8 + Math.random() * 0.5, s0: 0.07, s1: 0.0, c: [1, 0.85, 0.5], a: 1, grav: 1.5 });
    }
  }
  fire(x, y, z, n, big) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = (big ? 2.5 : 0.6) * (0.3 + Math.random());
      const hot = Math.random();
      this.emit({ x, y, z, vx: Math.cos(a) * sp, vy: (big ? 2.5 : 0.8) * Math.random() + 0.3, vz: Math.sin(a) * sp, life: 0.5 + Math.random() * 0.6, s0: big ? 0.35 : 0.15, s1: 0.05, c: hot < 0.4 ? [1, 0.92, 0.55] : hot < 0.75 ? [1, 0.6, 0.25] : [0.9, 0.33, 0.2], a: 1, grav: -0.5, drag: 1.5 });
    }
  }
  // 天气粒子
  splash(x, y, z) { this.emit({ x, y: y + 0.02, z, life: 0.3, s0: 0.03, s1: 0.12, c: [0.95, 0.98, 1], a: 0.65 }); }
  weather(dt, season, night, center, span, enabled, wx) {
    if (!enabled) return;
    let rate = 0;
    if (wx === 'snow') { rate = 32; season = 3; }
    else if (wx === 'clear' || wx === 'fog') rate = season === 0 ? 7 : season === 2 ? 6 : 0;
    if (season === 3 && wx !== 'snow') rate = 0;
    this._acc = (this._acc || 0) + dt * rate;
    while (this._acc > 1) {
      this._acc -= 1;
      const x = center.x + (Math.random() - 0.5) * span, z = center.z + (Math.random() - 0.5) * span;
      if (season === 3) this.emit({ x, y: 7, z, vx: 0.15, vy: -0.55 - Math.random() * 0.2, vz: 0.05, life: 14, s0: 0.07, s1: 0.07, c: [1, 1, 1], a: 0.95, kind: 1 });
      else if (season === 0) this.emit({ x, y: 6, z, vx: 0.25, vy: -0.35, vz: 0.1, life: 18, s0: 0.06, s1: 0.06, c: [0.98, 0.7, 0.78], a: 0.95, kind: 1, wob: Math.random() * 6 });
      else if (season === 2) this.emit({ x, y: 6, z, vx: 0.2, vy: -0.4, vz: 0.1, life: 16, s0: 0.07, s1: 0.07, c: Math.random() < 0.5 ? [0.92, 0.55, 0.25] : [0.9, 0.75, 0.3], a: 0.95, kind: 1, wob: Math.random() * 6 });
    }
    if (night > 0.6 && season !== 3 && wx === 'clear') {
      this._ff = (this._ff || 0) + dt * 3;
      while (this._ff > 1) {
        this._ff -= 1;
        const x = center.x + (Math.random() - 0.5) * span * 0.7, z = center.z + (Math.random() - 0.5) * span * 0.7;
        this.emit({ x, y: 0.8 + Math.random() * 1.2, z, vx: (Math.random() - 0.5) * 0.2, vy: (Math.random() - 0.5) * 0.1, vz: (Math.random() - 0.5) * 0.2, life: 5, s0: 0.06, s1: 0.06, c: [0.9, 1, 0.55], a: 1, kind: 2, wob: Math.random() * 6 });
      }
    }
  }
  update(dt, t, groundAt) {
    const keep = [];
    for (const p of this.ps) {
      p.age += dt;
      if (p.age >= p.life) continue;
      if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vz *= f; p.vy *= f; }
      p.vy -= p.grav * dt;
      let wx = 0, wz = 0;
      if (p.wob !== undefined) { wx = Math.sin(t * 2 + p.wob) * 0.3; wz = Math.cos(t * 1.7 + p.wob) * 0.2; }
      p.x += (p.vx + wx) * dt; p.y += p.vy * dt; p.z += (p.vz + wz) * dt;
      if (p.kind === 1 && groundAt && p.y < groundAt(p.x, p.z)) { p.age = p.life - 1.2; p.vy = 0; p.vx = 0; p.vz = 0; p.wob = undefined; }
      keep.push(p);
    }
    this.ps = keep;
    const n = Math.min(this.MAX, keep.length);
    for (let k = 0; k < n; k++) {
      const p = keep[k];
      const u = p.age / p.life;
      this.pos[k * 3] = p.x; this.pos[k * 3 + 1] = p.y; this.pos[k * 3 + 2] = p.z;
      this.size[k] = p.s0 + (p.s1 - p.s0) * u;
      let a = p.a * (u > 0.7 ? (1 - u) / 0.3 : 1) * Math.min(1, p.age * 8);
      if (p.kind === 2) a *= 0.5 + 0.5 * Math.sin(t * 4 + p.wob * 3);
      this.rgba[k * 4] = p.c[0]; this.rgba[k * 4 + 1] = p.c[1]; this.rgba[k * 4 + 2] = p.c[2]; this.rgba[k * 4 + 3] = a;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.rgba.needsUpdate = true;
    // 光晕
    const night = U.uNight.value;
    const gl = this.glowList;
    const m = Math.min(600, gl.length);
    for (let k = 0; k < m; k++) {
      const q = gl[k];
      this.gpos[k * 3] = q[0]; this.gpos[k * 3 + 1] = q[1]; this.gpos[k * 3 + 2] = q[2];
      this.gsize[k] = 0.95 * q[3] * (1 + 0.06 * Math.sin(t * 3 + k));
      const warm = q[4];
      this.grgba[k * 4] = 1; this.grgba[k * 4 + 1] = warm ? 0.85 : 0.6; this.grgba[k * 4 + 2] = warm ? 0.55 : 0.4;
      this.grgba[k * 4 + 3] = Math.max(0, night - 0.15) * 1.1;
    }
    const gg = this.glowPts.geometry;
    gg.setDrawRange(0, night > 0.16 ? m : 0);
    gg.attributes.position.needsUpdate = true; gg.attributes.size.needsUpdate = true; gg.attributes.rgba.needsUpdate = true;
    // 一次性网格动画（回调里新加入的动画先放进新列表，避免被漏掉而永久留在场景里）
    const list = this.meshes;
    this.meshes = [];
    const keepM = [];
    for (const e of list) {
      e.age += dt;
      const u = e.age / e.life;
      if (u >= 1) {
        this.scene.remove(e.obj);
        e.obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        if (e.end) e.end(e.obj);
        continue;
      }
      e.fn(u, e.obj, dt);
      keepM.push(e);
    }
    this.meshes = keepM.concat(this.meshes);
  }
  anim(obj, life, fn, end) { this.scene.add(obj); this.meshes.push({ obj, life, fn, end, age: 0 }); }
  setScale(s) { this.mat.uniforms.uScale.value = s; this.gmat.uniforms.uScale.value = s; }
}

// ---------- 雨 ----------
export class Rain {
  constructor(scene) {
    this.N = 900;
    this.pos = new Float32Array(this.N * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.LineBasicMaterial({ color: '#dbe9ee', transparent: true, opacity: 0, depthWrite: false });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.d = [];
    this.amount = 0;
  }
  spawn(center, span, anyY) {
    return { x: center.x + (Math.random() - 0.5) * span - 1, z: center.z + (Math.random() - 0.5) * span, y: anyY ? Math.random() * 9 : 7 + Math.random() * 3, s: 0.8 + Math.random() * 0.4 };
  }
  update(dt, target, center, span, groundAt, fx) {
    this.amount += (target - this.amount) * (1 - Math.exp(-dt * 1.2));
    const n = Math.floor(this.N * this.amount);
    this.mat.opacity = 0.6 * Math.min(1, this.amount * 2);
    this.lines.visible = n > 0;
    while (this.d.length < n) this.d.push(this.spawn(center, span, true));
    if (this.d.length > n) this.d.length = n;
    const vx = 1.3, vy = -13, len = 0.042;
    const half = span / 2 + 1;
    for (let k = 0; k < this.d.length; k++) {
      const p = this.d[k];
      p.x += vx * dt; p.y += vy * dt * p.s;
      const gy = groundAt(p.x, p.z);
      if (p.y < gy) { if (fx && Math.random() < 0.3) fx.splash(p.x, gy, p.z); Object.assign(p, this.spawn(center, span, false)); }
      else if (Math.abs(p.x - center.x) > half || Math.abs(p.z - center.z) > half) Object.assign(p, this.spawn(center, span, true));
      const o = k * 6;
      this.pos[o] = p.x; this.pos[o + 1] = p.y; this.pos[o + 2] = p.z;
      this.pos[o + 3] = p.x - vx * len; this.pos[o + 4] = p.y - vy * len * p.s; this.pos[o + 5] = p.z;
    }
    const g = this.lines.geometry;
    g.setDrawRange(0, this.d.length * 2);
    g.attributes.position.needsUpdate = true;
  }
}

// ---------- 雾 ----------
export class Mist {
  constructor(scene, half) {
    this.half = half;
    this.tex = softTexture();
    this.list = [];
    for (let k = 0; k < 16; k++) {
      const m = new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0, color: '#f6f4ec' });
      const s = new THREE.Sprite(m);
      const sc = 7 + Math.random() * 7;
      s.scale.set(sc, sc * 0.45, 1);
      s.position.set((Math.random() - 0.5) * half * 2, 0.9 + Math.random() * 2.2, (Math.random() - 0.5) * half * 2);
      s.userData.sp = 0.15 + Math.random() * 0.25;
      s.userData.ph = Math.random() * 6;
      this.list.push(s);
      scene.add(s);
    }
    this.amount = 0;
  }
  update(dt, t, target) {
    this.amount += (target - this.amount) * (1 - Math.exp(-dt * 0.8));
    for (const s of this.list) {
      s.position.x += s.userData.sp * dt;
      if (s.position.x > this.half + 4) s.position.x = -this.half - 4;
      s.material.opacity = this.amount * (0.32 + 0.12 * Math.sin(t * 0.3 + s.userData.ph));
      s.visible = this.amount > 0.01;
    }
  }
}
