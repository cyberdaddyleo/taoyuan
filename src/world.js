// 世界数据：地形、物件、分块合批
import * as THREE from 'three';
import { noise2 } from './geo.js';
import { TYPES, getProto, DX, DZ, K } from './models.js';

export const N = 32, HS = 0.5, WATER_Y = 0.3, BED_Y = -0.45, MAXH = 7;
export const CH = 8, CN = N / CH;
export const MARGIN = 2.2;
export const HALF = N / 2 + MARGIN;

const GROUND_COLORS = {
  sand: [new THREE.Color('#e8d8ae'), new THREE.Color('#dcc898')],
  mortar: new THREE.Color('#a9a392'),
  slab: [new THREE.Color('#d9d2c1'), new THREE.Color('#cfc7b4'), new THREE.Color('#e2dccd'), new THREE.Color('#c9c2b0')],
  moss: new THREE.Color('#86b089'),
  strata: [new THREE.Color('#c99c6b'), new THREE.Color('#b98a5c'), new THREE.Color('#d3aa7b'), new THREE.Color('#a97a51')],
  bed: new THREE.Color('#6aa39b'),
};

export class World {
  constructor(scene, mat) {
    this.scene = scene;
    this.mat = mat;
    this.H = new Uint8Array(N * N);
    this.G = new Uint8Array(N * N);
    this.objs = new Map();
    this.chunks = [];
    this.dirty = new Set();
    this.pops = [];
    this.group = new THREE.Group();
    scene.add(this.group);
    this.popGroup = new THREE.Group();
    scene.add(this.popGroup);
    this.wheelGroup = new THREE.Group();
    scene.add(this.wheelGroup);
    for (let c = 0; c < CN * CN; c++) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      m.castShadow = true; m.receiveShadow = true;
      m.frustumCulled = false;
      this.chunks.push(m);
      this.group.add(m);
    }
    this.terrain = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.terrain.castShadow = true; this.terrain.receiveShadow = true;
    this.terrain.frustumCulled = false;
    scene.add(this.terrain);
    const TS = 64;
    this.shoreData = new Uint8Array(TS * TS * 4);
    this.shoreTex = new THREE.DataTexture(this.shoreData, TS, TS, THREE.RGBAFormat);
    this.shoreTex.magFilter = THREE.LinearFilter; this.shoreTex.minFilter = THREE.LinearFilter;
    this.TS = TS;
    this.terrainDirty = true;
    this.glowDirty = true;
    this.onChange = null;
    this.version = 0;
  }
  idx(i, j) { return j * N + i; }
  inb(i, j) { return i >= 0 && j >= 0 && i < N && j < N; }
  h(i, j) { return this.inb(i, j) ? this.H[j * N + i] : 0; }
  g(i, j) { return this.inb(i, j) ? this.G[j * N + i] : 0; }
  obj(i, j) { return this.inb(i, j) ? this.objs.get(j * N + i) : undefined; }
  baseY(i, j) { const h = this.h(i, j); return h > 0 ? h * HS : WATER_Y; }
  cx(i) { return i - N / 2 + 0.5; }
  cz(j) { return j - N / 2 + 0.5; }
  tileAt(x, z) { return [Math.floor(x + N / 2), Math.floor(z + N / 2)]; }

  markAround(i, j) {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj;
      if (!this.inb(a, b)) continue;
      this.dirty.add(Math.floor(b / CH) * CN + Math.floor(a / CH));
    }
    this.glowDirty = true;
    this.version++;
  }
  markAll() { for (let c = 0; c < CN * CN; c++) this.dirty.add(c); this.terrainDirty = true; this.glowDirty = true; this.version++; }

  // ---------- 物件上下文 ----------
  ctxFor(o) {
    const i = o.i, j = o.j, t = o.type;
    const ctx = { seed: o.seed, rot: o.rot };
    const nb = (d) => this.obj(i + DX[d], j + DZ[d]);
    const ok = (x) => x && x.state === 'ok';
    if (o.state === 'ruin') { return { seed: o.seed % 7, small: !!(TYPES[t].tree) }; }
    if (o.state === 'build') { const p = getProto(t, this.ctxFor(Object.assign({}, o, { state: 'ok' })), ''); return { seed: o.seed % 5, h: Math.round(p.h * 4) / 4 }; }
    if (t === 'house') {
      ctx.floors = o.floors || 1;
      ctx.seed = o.seed % 12;
      ctx.conn = [0, 1, 2, 3].map((d) => { const x = nb(d); return ok(x) && x.type === 'house' && (x.floors || 1) === ctx.floors ? 1 : 0; });
      ctx.path = [0, 1, 2, 3].map((d) => { const a = i + DX[d], b = j + DZ[d]; const x = nb(d); return (this.g(a, b) === 1 && this.h(a, b) > 0 && !x) || (x && (x.type === 'bridge' || x.type === 'stairs')) ? 1 : 0; });
      ctx.rot = o.rot % 2;
    } else if (t === 'wall') {
      ctx.seed = o.seed % 6;
      ctx.conn = [0, 1, 2, 3].map((d) => { const x = nb(d); return x && (x.type === 'wall' || x.type === 'moongate' || x.type === 'house' || x.type === 'tower') ? 1 : 0; });
      ctx.rot = o.rot % 2;
    } else if (t === 'moongate') {
      const w = (d) => { const x = nb(d); return x && (x.type === 'wall' || x.type === 'moongate' || x.type === 'house'); };
      const ax = w(0) || w(2), az = w(1) || w(3);
      ctx.axisX = ax && !az ? true : az && !ax ? false : o.rot % 2 === 0;
      ctx.seed = 0; ctx.rot = 0;
    } else if (t === 'balus') {
      ctx.seed = 0;
      ctx.conn = [0, 1, 2, 3].map((d) => { const x = nb(d); return x && x.type === 'balus' ? 1 : 0; });
      const hh = this.h(i, j);
      ctx.lower = [0, 1, 2, 3].map((d) => this.h(i + DX[d], j + DZ[d]) < hh ? 1 : 0);
      ctx.rot = o.rot % 2;
    } else if (t === 'stairs') {
      const hh = this.h(i, j);
      let best = -1, dh = 0;
      for (let d = 0; d < 4; d++) {
        const x = this.h(i + DX[d], j + DZ[d]) - hh;
        if (x > dh) { dh = x; best = d; }
      }
      ctx.up = best >= 0 ? best : o.rot % 4;
      ctx.dh = Math.min(3, dh);
      ctx.seed = 0; ctx.rot = 0;
    } else if (t === 'bridge' || t === 'dock') {
      const land = (d) => this.h(i + DX[d], j + DZ[d]) > 0;
      const deck = (d) => { const x = nb(d); return x && (x.type === 'bridge' || x.type === 'dock'); };
      const lx = land(0) || land(2) || deck(0) || deck(2), lz = land(1) || land(3) || deck(1) || deck(3);
      ctx.axisX = lx && !lz ? true : lz && !lx ? false : o.rot % 2 === 0;
      const e1 = ctx.axisX ? 0 : 1, e2 = ctx.axisX ? 2 : 3;
      ctx.arched = t === 'bridge' && land(e1) && land(e2);
      let lv = 1;
      if (land(e1) && land(e2)) lv = Math.max(1, Math.min(this.h(i + DX[e1], j + DZ[e1]), this.h(i + DX[e2], j + DZ[e2])));
      ctx.deck = Math.round((lv * HS - WATER_Y) * 100) / 100;
      ctx.seed = 0; ctx.rot = 0;
      if (t === 'dock') { delete ctx.axisX; delete ctx.arched; }
    } else if (t === 'wheel') {
      let wd = 1;
      for (let d = 0; d < 4; d++) if (this.inb(i + DX[d], j + DZ[d]) && this.h(i + DX[d], j + DZ[d]) === 0 && !nb(d)) { wd = d; break; }
      for (let d = 0; d < 4; d++) if (this.h(i + DX[d], j + DZ[d]) === 0 && (o.rot % 4) === d) wd = d;
      ctx.wd = wd;
      ctx.waterRel = Math.round((WATER_Y - this.baseY(i, j)) * 100) / 100;
      ctx.seed = 0; ctx.rot = 0;
    } else if (t === 'pavilion') {
      ctx.seed = 0; ctx.rot = o.rot % 4;
    } else if (t === 'tower' || t === 'bamboo_house' || t === 'lantern' || t === 'slantern') {
      ctx.seed = 0; ctx.rot = o.rot % 4;
    } else if (t === 'pagoda') {
      ctx.seed = 0; ctx.rot = 0;
    } else if (t === 'table' || t === 'jar') {
      ctx.seed = o.seed % 6; ctx.rot = o.rot % 4;
    } else {
      ctx.seed = o.seed % 997; ctx.rot = 0;
    }
    return ctx;
  }
  protoOf(o) { return getProto(o.type, this.ctxFor(o), o.state === 'ok' ? '' : o.state); }

  // ---------- 放置与移除 ----------
  canPlace(type, i, j) {
    if (!this.inb(i, j)) return false;
    const T = TYPES[type];
    const h = this.h(i, j);
    if (T.on === 'land') return h > 0;
    if (T.on === 'water') return h === 0;
    if (T.on === 'shore') {
      if (h === 0) return false;
      for (let d = 0; d < 4; d++) if (this.inb(i + DX[d], j + DZ[d]) && this.h(i + DX[d], j + DZ[d]) === 0) return true;
      return false;
    }
    return false;
  }
  add(type, i, j, opts) {
    opts = opts || {};
    const id = this.idx(i, j);
    const o = { type, i, j, rot: opts.rot || 0, floors: opts.floors || 1, seed: opts.seed !== undefined ? opts.seed : Math.floor(Math.random() * 100000), state: opts.state || 'ok', t: 0 };
    const old = this.objs.get(id);
    if (old) this.removeObj(old, true);
    this.objs.set(id, o);
    this.markAround(i, j);
    if (opts.pop !== false) this.startPop(o, opts.delay || 0);
    this.refreshWheel(o);
    return o;
  }
  removeObj(o, silent) {
    const id = this.idx(o.i, o.j);
    if (this.objs.get(id) !== o) return;
    this.objs.delete(id);
    if (o.wheelMesh) { this.wheelGroup.remove(o.wheelMesh); o.wheelMesh = null; }
    this.pops = this.pops.filter((p) => { if (p.o === o) { this.popGroup.remove(p.mesh); return false; } return true; });
    this.markAround(o.i, o.j);
  }
  setState(o, st) {
    o.state = st;
    this.markAround(o.i, o.j);
    this.refreshWheel(o);
  }
  refreshWheel(o) {
    if (o.wheelMesh) { this.wheelGroup.remove(o.wheelMesh); o.wheelMesh = null; }
    if (o.type !== 'wheel' || o.state !== 'ok') return;
    const p = this.protoOf(o);
    if (!p.wheel) return;
    const m = new THREE.Mesh(p.wheel.geo, this.mat);
    m.castShadow = true;
    const th = p.wheel.th;
    m.rotation.order = 'YXZ';
    m.rotation.y = th;
    const lx = 0, lz = p.wheel.cz;
    m.position.set(this.cx(o.i) + lx * Math.cos(th) + lz * Math.sin(th), this.baseY(o.i, o.j) + p.wheel.cy, this.cz(o.j) - lx * Math.sin(th) + lz * Math.cos(th));
    o.wheelMesh = m;
    this.wheelGroup.add(m);
  }
  startPop(o, delay) {
    const p = this.protoOf(o);
    const m = new THREE.Mesh(p.geo, this.mat);
    m.castShadow = true;
    m.position.set(this.cx(o.i), this.baseY(o.i, o.j), this.cz(o.j));
    m.scale.setScalar(0.001);
    this.popGroup.add(m);
    this.pops.push({ o, mesh: m, t: -(delay || 0), dur: 0.5 });
    o.popping = true;
  }
  updatePops(dt) {
    if (!this.pops.length) return;
    const keep = [];
    for (const p of this.pops) {
      p.t += dt;
      const k = Math.max(0, Math.min(1, p.t / p.dur));
      if (p.t < 0) { p.mesh.visible = false; keep.push(p); continue; }
      p.mesh.visible = true;
      const c1 = 1.9, c3 = c1 + 1;
      const e = 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
      p.mesh.scale.set(0.6 + 0.4 * e, Math.max(0.001, e), 0.6 + 0.4 * e);
      // 跟随地形变化
      p.mesh.position.y = this.baseY(p.o.i, p.o.j);
      if (k >= 1) {
        this.popGroup.remove(p.mesh);
        p.o.popping = false;
        this.markAround(p.o.i, p.o.j);
      } else keep.push(p);
    }
    this.pops = keep;
  }

  // ---------- 地形 ----------
  setH(i, j, h) {
    if (!this.inb(i, j)) return false;
    h = Math.max(0, Math.min(MAXH, h));
    const id = this.idx(i, j);
    if (this.H[id] === h) return false;
    const was = this.H[id];
    this.H[id] = h;
    const o = this.objs.get(id);
    if (o) {
      const T = TYPES[o.type];
      if ((T.on === 'land' && h === 0) || (T.on === 'water' && h > 0) || (T.on === 'shore' && !this.canPlace(o.type, i, j))) this.removeObj(o);
    }
    if (was === 0 && h > 0 && this.G[id] === 1) this.G[id] = 0;
    this.terrainDirty = true;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) this.markAround(i + di, j + dj);
    return true;
  }
  setG(i, j, g) {
    if (!this.inb(i, j) || this.h(i, j) === 0) return false;
    const id = this.idx(i, j);
    if (this.G[id] === g) return false;
    this.G[id] = g;
    this.terrainDirty = true;
    this.markAround(i, j);
    return true;
  }

  buildTerrain() {
    const P = [], NN = [], C = [], KK = [];
    const push = (a, b, c, n, col, k) => {
      for (const v of [a, b, c]) { P.push(v[0], v[1], v[2]); NN.push(n[0], n[1], n[2]); C.push(col.r, col.g, col.b); KK.push(k); }
    };
    const pushC = (vs, cs, n, k) => {
      for (let q = 0; q < 3; q++) { const v = vs[q], c = cs[q]; P.push(v[0], v[1], v[2]); NN.push(n[0], n[1], n[2]); C.push(c.r, c.g, c.b); KK.push(k); }
    };
    const quad = (a, b, c, d, n, col, k) => { push(a, b, c, n, col, k); push(a, c, d, n, col, k); };
    const tmp = new THREE.Color();
    const grassV = (x, z) => { const v = 0.9 + noise2(x * 0.33 + 10, z * 0.33) * 0.16 + noise2(x * 1.3, z * 1.3) * 0.05; return new THREE.Color(v, v, v * 0.97); };
    const sandV = (x, z) => { const t = noise2(x * 0.5, z * 0.5); return GROUND_COLORS.sand[0].clone().lerp(GROUND_COLORS.sand[1], t); };
    const up = [0, 1, 0];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = this.H[j * N + i];
      const x0 = i - N / 2, z0 = j - N / 2, x1 = x0 + 1, z1 = z0 + 1;
      const y = h > 0 ? h * HS : BED_Y;
      if (h > 0) {
        const g = this.G[j * N + i];
        if (g === 1) {
          quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], up, GROUND_COLORS.mortar, 0);
          const hsh = (i * 73 + j * 151) % 4;
          const slabs = hsh % 2 ? [[0.04, 0.04, 0.96, 0.47], [0.04, 0.53, 0.47, 0.96], [0.53, 0.53, 0.96, 0.96]] : [[0.04, 0.04, 0.47, 0.96], [0.53, 0.04, 0.96, 0.47], [0.53, 0.53, 0.96, 0.96]];
          let k = 0;
          for (const s of slabs) {
            const col = GROUND_COLORS.slab[(hsh + k++) % 4];
            const yy = y + 0.012;
            quad([x0 + s[0], yy, z0 + s[1]], [x0 + s[0], yy, z0 + s[3]], [x0 + s[2], yy, z0 + s[3]], [x0 + s[2], yy, z0 + s[1]], up, col, 0);
          }
        } else if (g === 2) {
          const ca = sandV(x0, z0), cb = sandV(x0, z1), cc = sandV(x1, z1), cd = sandV(x1, z0);
          pushC([[x0, y, z0], [x0, y, z1], [x1, y, z1]], [ca, cb, cc], up, 0);
          pushC([[x0, y, z0], [x1, y, z1], [x1, y, z0]], [ca, cc, cd], up, 0);
        } else {
          const ca = grassV(x0, z0), cb = grassV(x0, z1), cc = grassV(x1, z1), cd = grassV(x1, z0);
          pushC([[x0, y, z0], [x0, y, z1], [x1, y, z1]], [ca, cb, cc], up, K.GRASS);
          pushC([[x0, y, z0], [x1, y, z1], [x1, y, z0]], [ca, cc, cd], up, K.GRASS);
        }
      }
      // 侧壁
      if (h === 0) continue;
      for (let d = 0; d < 4; d++) {
        const ni = i + DX[d], nj = j + DZ[d];
        const nh = this.h(ni, nj);
        const ny = nh > 0 ? nh * HS : BED_Y;
        if (ny >= y) continue;
        let ax, az, bx, bz;
        if (d === 0) { ax = x1; az = z1; bx = x1; bz = z0; }
        else if (d === 1) { ax = x0; az = z1; bx = x1; bz = z1; }
        else if (d === 2) { ax = x0; az = z0; bx = x0; bz = z1; }
        else { ax = x1; az = z0; bx = x0; bz = z0; }
        const n = [DX[d], 0, DZ[d]];
        // 苔边
        const mossB = Math.max(ny, y - 0.07);
        quad([ax, y, az], [ax, mossB, az], [bx, mossB, bz], [bx, y, bz], n, GROUND_COLORS.moss, 0);
        let yt = mossB;
        while (yt > ny + 0.001) {
          const band = Math.floor((yt - 0.001 - BED_Y) / 0.25);
          const yb = Math.max(ny, BED_Y + band * 0.25);
          const col = tmp.copy(GROUND_COLORS.strata[(band + (i * 7 + j * 3) % 2) % 4]);
          if (yt - yb > 0.001) quad([ax, yt, az], [ax, yb, az], [bx, yb, bz], [bx, yt, bz], n, col.clone(), 0);
          yt = yb;
        }
      }
    }
    const g = this.terrain.geometry;
    g.dispose();
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    ng.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3));
    ng.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    ng.setAttribute('aKind', new THREE.Float32BufferAttribute(KK, 1));
    this.terrain.geometry = ng;
    this.buildShore();
    this.terrainDirty = false;
  }
  buildShore() {
    const TS = this.TS;
    const cell = (2 * HALF) / TS; // 世界单位/像素
    const dist = new Float32Array(TS * TS);
    // 每个像素中心是否为陆地
    const INF = 1e9;
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      const wx = -HALF + (x + 0.5) * cell, wz = -HALF + (y + 0.5) * cell;
      const [i, j] = this.tileAt(wx, wz);
      dist[y * TS + x] = this.h(i, j) > 0 ? 0 : INF;
    }
    // 两遍倒角距离
    const D1 = 1, D2 = 1.4142;
    for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
      let v = dist[y * TS + x];
      if (x > 0) v = Math.min(v, dist[y * TS + x - 1] + D1);
      if (y > 0) v = Math.min(v, dist[(y - 1) * TS + x] + D1);
      if (x > 0 && y > 0) v = Math.min(v, dist[(y - 1) * TS + x - 1] + D2);
      if (x < TS - 1 && y > 0) v = Math.min(v, dist[(y - 1) * TS + x + 1] + D2);
      dist[y * TS + x] = v;
    }
    for (let y = TS - 1; y >= 0; y--) for (let x = TS - 1; x >= 0; x--) {
      let v = dist[y * TS + x];
      if (x < TS - 1) v = Math.min(v, dist[y * TS + x + 1] + D1);
      if (y < TS - 1) v = Math.min(v, dist[(y + 1) * TS + x] + D1);
      if (x < TS - 1 && y < TS - 1) v = Math.min(v, dist[(y + 1) * TS + x + 1] + D2);
      if (x > 0 && y < TS - 1) v = Math.min(v, dist[(y + 1) * TS + x - 1] + D2);
      dist[y * TS + x] = v;
    }
    for (let p = 0; p < TS * TS; p++) {
      const wd = dist[p] * cell; // 世界距离
      const v = Math.min(1, wd / 3.2);
      this.shoreData[p * 4] = Math.round(v * 255);
      this.shoreData[p * 4 + 1] = 0; this.shoreData[p * 4 + 2] = 0; this.shoreData[p * 4 + 3] = 255;
    }
    this.shoreTex.needsUpdate = true;
  }

  // ---------- 合批 ----------
  rebuildChunks() {
    if (this.terrainDirty) this.buildTerrain();
    if (!this.dirty.size) return;
    for (const c of this.dirty) this.buildChunk(c);
    this.dirty.clear();
  }
  buildChunk(c) {
    const ci = c % CN, cj = Math.floor(c / CN);
    const list = [];
    let total = 0;
    for (let j = cj * CH; j < cj * CH + CH; j++) for (let i = ci * CH; i < ci * CH + CH; i++) {
      const o = this.objs.get(j * N + i);
      if (!o || o.popping) continue;
      const p = this.protoOf(o);
      o.h = p.h;
      list.push([o, p]);
      total += p.geo.attributes.position.count;
    }
    const P = new Float32Array(total * 3), NN = new Float32Array(total * 3), CC = new Float32Array(total * 3), KK = new Float32Array(total);
    let off = 0;
    for (const [o, p] of list) {
      const g = p.geo;
      const pos = g.attributes.position.array, nor = g.attributes.normal.array, col = g.attributes.color.array, kd = g.attributes.aKind.array;
      const n = g.attributes.position.count;
      const x = this.cx(o.i), y = this.baseY(o.i, o.j), z = this.cz(o.j);
      for (let v = 0; v < n; v++) {
        P[(off + v) * 3] = pos[v * 3] + x;
        P[(off + v) * 3 + 1] = pos[v * 3 + 1] + y;
        P[(off + v) * 3 + 2] = pos[v * 3 + 2] + z;
      }
      NN.set(nor, off * 3); CC.set(col, off * 3); KK.set(kd, off);
      off += n;
    }
    const m = this.chunks[c];
    m.geometry.dispose();
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(P, 3));
    ng.setAttribute('normal', new THREE.BufferAttribute(NN, 3));
    ng.setAttribute('color', new THREE.BufferAttribute(CC, 3));
    ng.setAttribute('aKind', new THREE.BufferAttribute(KK, 1));
    m.geometry = ng;
  }
  collectGlows() {
    const out = [];
    for (const o of this.objs.values()) {
      if (o.state !== 'ok') continue;
      const p = this.protoOf(o);
      if (!p.glows.length) continue;
      const x = this.cx(o.i), y = this.baseY(o.i, o.j), z = this.cz(o.j);
      for (const g of p.glows) out.push([g[0] + x, g[1] + y, g[2] + z, g[3], g[4]]);
    }
    this.glowDirty = false;
    return out;
  }

  // ---------- 存取 ----------
  snapshot() {
    const objs = [];
    for (const o of this.objs.values()) objs.push([o.i, o.j, o.type, o.rot, o.floors, o.seed]);
    return { H: Array.from(this.H), G: Array.from(this.G), objs };
  }
  restore(s) {
    for (const o of Array.from(this.objs.values())) { if (o.wheelMesh) this.wheelGroup.remove(o.wheelMesh); }
    this.objs.clear();
    for (const p of this.pops) this.popGroup.remove(p.mesh);
    this.pops = [];
    this.H.set(s.H); this.G.set(s.G);
    for (const a of s.objs) {
      const o = { i: a[0], j: a[1], type: a[2], rot: a[3] || 0, floors: a[4] || 1, seed: a[5] || 1, state: 'ok', t: 0 };
      if (!TYPES[o.type]) continue;
      this.objs.set(this.idx(o.i, o.j), o);
    }
    for (const o of this.objs.values()) this.refreshWheel(o);
    this.markAll();
  }
  clear() {
    this.restore({ H: new Array(N * N).fill(0), G: new Array(N * N).fill(0), objs: [] });
  }
  // 拾取：沿射线步进
  pick(ray) {
    const o = ray.origin, d = ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    const yTop = MAXH * HS + 4.5;
    let t0 = (yTop - o.y) / d.y, t1 = (BED_Y - o.y) / d.y;
    if (t0 > t1) { const tt = t0; t0 = t1; t1 = tt; }
    t0 = Math.max(t0, 0);
    const step = 0.04;
    const p = new THREE.Vector3();
    for (let t = t0; t <= t1; t += step) {
      p.copy(d).multiplyScalar(t).add(o);
      const [i, j] = this.tileAt(p.x, p.z);
      if (!this.inb(i, j)) { if (p.y < WATER_Y && Math.abs(p.x) < HALF && Math.abs(p.z) < HALF) return null; continue; }
      const h = this.H[j * N + i];
      const gy = h > 0 ? h * HS : WATER_Y;
      const ob = this.objs.get(j * N + i);
      if (ob && ob.h && !TYPES[ob.type].tree) {
        const lx = p.x - this.cx(i), lz = p.z - this.cz(j);
        if (p.y <= gy + ob.h * 0.92 && Math.abs(lx) < 0.46 && Math.abs(lz) < 0.46 && p.y >= gy - 0.05) return { i, j, obj: ob, point: p.clone(), top: false };
      }
      if (p.y <= gy) return { i, j, obj: ob, point: p.clone(), top: true };
    }
    return null;
  }
}
