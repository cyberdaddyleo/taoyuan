// 几何构建工具：把基础体合并成带顶点色 + aKind 的单一几何体
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _n3 = new THREE.Matrix3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return (s >>> 0) / 4294967296;
  };
}

// 简单 3D 值噪声
function hash3(x, y, z) {
  let h = x * 374761393 + y * 668265263 + z * 1274126177;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 10000) / 10000;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  let r = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
    const wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
    r += wt * hash3(xi + a, yi + b, zi + c);
  }
  return r;
}
export function noise2(x, y) { return noise3(x, y, 0.5); }

const BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const BOXC = new THREE.BoxGeometry(1, 1, 1);
const SPH = {};
function sphGeo(det) {
  if (!SPH[det]) SPH[det] = new THREE.IcosahedronGeometry(1, det);
  return SPH[det];
}

export class Builder {
  constructor(seed) {
    this.P = []; this.N = []; this.C = []; this.K = [];
    this.base = new THREE.Matrix4();
    this.r = rng(seed || 7);
    this.glows = [];
  }
  setRot(a) { this.base.makeRotationY(a); return this; }
  // 核心：推入一个几何体
  push(geo, matrix, color, o) {
    o = o || {};
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position, nor = g.attributes.normal;
    _m.multiplyMatrices(this.base, matrix);
    _n3.getNormalMatrix(_m);
    _c.set(color);
    const kind = (o.kind || 0) + (o.sway || 0);
    const vari = o.vari || 0;
    let f = 1;
    const cf = o.colorFn;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
      this.P.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(nor, i).applyMatrix3(_n3).normalize();
      if (o.flipN) _n.negate();
      this.N.push(_n.x, _n.y, _n.z);
      if (vari && i % 3 === 0) f = 1 + (this.r() - 0.5) * vari;
      if (cf) {
        const cc = cf(_v.x, _v.y, _v.z);
        this.C.push(cc[0] * f, cc[1] * f, cc[2] * f);
      } else this.C.push(_c.r * f, _c.g * f, _c.b * f);
      this.K.push(kind);
    }
    return this;
  }
  mat(x, y, z, sx, sy, sz, rx, ry, rz) {
    _e.set(rx || 0, ry || 0, rz || 0);
    _q.setFromEuler(_e);
    _s.set(sx, sy, sz);
    _p.set(x, y, z);
    return _m2.compose(_p, _q, _s);
  }
  // 盒子：底面在 y
  box(x, y, z, w, h, d, color, o) {
    o = o || {};
    return this.push(BOX, this.mat(x, y, z, w, h, d, o.rx, o.ry, o.rz), color, o);
  }
  // 中心盒子
  boxc(x, y, z, w, h, d, color, o) {
    o = o || {};
    return this.push(BOXC, this.mat(x, y, z, w, h, d, o.rx, o.ry, o.rz), color, o);
  }
  cyl(x, y, z, rt, rb, h, seg, color, o) {
    o = o || {};
    const g = new THREE.CylinderGeometry(rt, rb, h, seg || 8, 1, !!o.open).translate(0, h / 2, 0);
    return this.push(g, this.mat(x, y, z, 1, 1, 1, o.rx, o.ry, o.rz), color, o);
  }
  sph(x, y, z, sx, sy, sz, color, o) {
    o = o || {};
    return this.push(sphGeo(o.det === undefined ? 1 : o.det), this.mat(x, y, z, sx, sy, sz, o.rx, o.ry, o.rz), color, o);
  }
  geo(g, x, y, z, color, o) {
    o = o || {};
    return this.push(g, this.mat(x, y, z, o.sx || 1, o.sy || 1, o.sz || 1, o.rx, o.ry, o.rz), color, o);
  }
  // 连接两点的方柱
  beam(a, b, w, color, o) {
    o = o || {};
    const dir = _v.subVectors(b, a);
    const len = dir.length();
    if (len < 1e-5) return this;
    dir.normalize();
    _q.setFromUnitVectors(UP, dir);
    _s.set(w, len, o.d || w);
    _m2.compose(a.clone(), _q, _s);
    return this.push(BOX, _m2, color, o);
  }
  // 直接加三角形（含法线）
  tri(a, b, c, na, nb, nc, ca, cb, cc, kind) {
    const k = kind || 0;
    const ps = [a, b, c], ns = [na, nb, nc], cs = [ca, cb || ca, cc || ca];
    for (let i = 0; i < 3; i++) {
      _v.copy(ps[i]).applyMatrix4(this.base);
      this.P.push(_v.x, _v.y, _v.z);
      _n3.getNormalMatrix(this.base);
      _n.copy(ns[i]).applyMatrix3(_n3).normalize();
      this.N.push(_n.x, _n.y, _n.z);
      this.C.push(cs[i].r, cs[i].g, cs[i].b);
      this.K.push(k);
    }
  }
  quad(a, b, c, d, n, col, kind) {
    this.tri(a, b, c, n, n, n, col, col, col, kind);
    this.tri(a, c, d, n, n, n, col, col, col, kind);
  }
  glow(x, y, z, s, warm) {
    _v.set(x, y, z).applyMatrix4(this.base);
    this.glows.push([_v.x, _v.y, _v.z, s || 1, warm ? 1 : 0]);
  }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.K, 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

// 噪声扰动（块状石头、山）
export function lumpy(geo, amp, freq, seed, squash) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const p = g.attributes.position;
  const sd = (seed || 1) * 1.37;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = noise3(x * freq + sd, y * freq + sd * 0.7, z * freq - sd) - 0.5;
    const n2 = noise3(x * freq * 2.3 - sd, y * freq * 2.3, z * freq * 2.3 + sd) - 0.5;
    const k = 1 + (n * 2 + n2) * amp;
    p.setXYZ(i, x * k, y * (squash ? 1 + (n * 2 + n2) * amp * 0.4 : k), z * k);
  }
  g.computeVertexNormals();
  return g;
}

const C = (h) => new THREE.Color(h);

// 攒尖/庑殿式曲面屋顶：n 边形，起翘
export function roofPyr(b, o) {
  const n = o.n || 4, R = o.R, H = o.H, y0 = o.y0;
  const rot0 = o.rot0 !== undefined ? o.rot0 : Math.PI / 4;
  const lift = o.lift !== undefined ? o.lift : 0.1;
  const ex = o.ex !== undefined ? o.ex : 0.08;
  const tMax = o.tMax || 1;
  const prof = o.prof || 1.7;
  const ts = o.ts || 6, ss = o.ss || 8;
  const c1 = C(o.color), c2 = C(o.color2 || o.color);
  const kind = o.kind || 0;
  const F = (k, s, t, out) => {
    const a0 = rot0 + k * 2 * Math.PI / n, a1 = a0 + 2 * Math.PI / n;
    const ex0 = Math.cos(a0) * R, ez0 = Math.sin(a0) * R;
    const ex1 = Math.cos(a1) * R, ez1 = Math.sin(a1) * R;
    const cf = Math.pow(Math.abs(2 * s - 1), 4);
    const r = 1 - t;
    const e = 1 + ex * cf * (1 - t) * (1 - t);
    out.set((ex0 + (ex1 - ex0) * s) * r * e, y0 + H * Math.pow(t, prof) + lift * cf * Math.pow(1 - t, 3), (ez0 + (ez1 - ez0) * s) * r * e);
    return out;
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), D = new THREE.Vector3();
  const tA = new THREE.Vector3(), tB = new THREE.Vector3();
  const nrm = (k, s, t) => {
    const e = 0.01;
    F(k, Math.min(1, s + e), t, tA); F(k, Math.max(0, s - e), t, tB);
    const ds = new THREE.Vector3().subVectors(tA, tB);
    F(k, s, Math.min(tMax, t + e), tA); F(k, s, Math.max(0, t - e), tB);
    const dt = new THREE.Vector3().subVectors(tA, tB);
    const nn = new THREE.Vector3().crossVectors(dt, ds).normalize();
    if (nn.y < 0) nn.negate();
    return nn;
  };
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < ss; i++) {
      const s0 = i / ss, s1 = (i + 1) / ss;
      const col = i % 2 ? c1 : c2;
      for (let j = 0; j < ts; j++) {
        const t0 = j / ts * tMax, t1 = (j + 1) / ts * tMax;
        F(k, s0, t0, A); F(k, s1, t0, B); F(k, s1, t1, Cc); F(k, s0, t1, D);
        const nA = nrm(k, s0, t0), nB = nrm(k, s1, t0), nC = nrm(k, s1, t1), nD = nrm(k, s0, t1);
        b.tri(A.clone(), B.clone(), Cc.clone(), nA, nB, nC, col, col, col, kind);
        b.tri(A.clone(), Cc.clone(), D.clone(), nA, nC, nD, col, col, col, kind);
      }
    }
    // 檐口
    if (o.fascia) {
      const fc = C(o.fascia), fh = o.fh || 0.05;
      for (let i = 0; i < ss; i++) {
        F(k, i / ss, 0, A); F(k, (i + 1) / ss, 0, B);
        const a2 = A.clone(), b2 = B.clone();
        a2.y -= fh; b2.y -= fh;
        const nn = new THREE.Vector3((A.x + B.x) / 2, 0, (A.z + B.z) / 2).normalize();
        b.quad(a2, b2, B.clone(), A.clone(), nn, fc, 0);
      }
    }
    // 戗脊 + 翘角
    if (o.ridge) {
      const steps = 6;
      const tEnd = tMax;
      for (let j = 0; j < steps; j++) {
        F(k, 0, j / steps * tEnd, A); F(k, 0, (j + 1) / steps * tEnd, B);
        A.y += 0.012; B.y += 0.012;
        b.beam(A.clone(), B.clone(), o.rw || 0.035, o.ridge);
      }
      F(k, 0, 0, A);
      const out = new THREE.Vector3(A.x, 0, A.z).normalize();
      const tip = A.clone().add(out.multiplyScalar(0.06 * (o.tip || 1))).add(new THREE.Vector3(0, 0.1 * (o.tip || 1), 0));
      b.beam(A.clone(), tip, (o.rw || 0.035) * 0.85, o.ridge);
    }
  }
  // 宝顶
  if (o.finial && tMax >= 1) {
    const fy = y0 + H;
    b.cyl(0, fy - 0.02, 0, 0.03, 0.05, 0.05, 8, o.finial);
    b.sph(0, fy + 0.07, 0, 0.045, 0.06, 0.045, o.finial, { det: 1 });
    b.cyl(0, fy + 0.11, 0, 0.0, 0.02, 0.1, 6, o.finial);
  }
}

// 硬山式双坡屋顶，屋脊沿 x
export function roofGable(b, o) {
  const x0 = o.x0, x1 = o.x1, W = o.W, H = o.H, y0 = o.y0;
  const prof = o.prof || 1.5;
  const segU = o.segU || 4;
  const stripes = Math.max(2, Math.round((x1 - x0) * (o.density || 7)));
  const c1 = C(o.color), c2 = C(o.color2 || o.color);
  const kind = o.kind || 0;
  const zc = o.zc || 0;
  const Y = (u) => y0 + H * Math.pow(1 - u, prof); // u=0 屋脊, 1 檐口
  for (const side of [1, -1]) {
    for (let i = 0; i < stripes; i++) {
      const xa = x0 + (x1 - x0) * i / stripes, xb = x0 + (x1 - x0) * (i + 1) / stripes;
      const col = i % 2 ? c1 : c2;
      for (let j = 0; j < segU; j++) {
        const u0 = j / segU, u1 = (j + 1) / segU;
        const z0 = zc + side * u0 * W / 2, z1 = zc + side * u1 * W / 2;
        const ya = Y(u0), yb = Y(u1);
        const dz = (z1 - z0), dy = (yb - ya);
        const nn = new THREE.Vector3(0, Math.abs(dz), -dy * Math.sign(dz)).normalize();
        if (nn.y < 0) nn.negate();
        const A = new THREE.Vector3(xa, ya, z0), B = new THREE.Vector3(xb, ya, z0), Cc = new THREE.Vector3(xb, yb, z1), D = new THREE.Vector3(xa, yb, z1);
        b.quad(A, B, Cc, D, nn, col, kind);
      }
    }
    if (o.fascia) {
      const ze = zc + side * W / 2, ye = Y(1);
      const fh = o.fh || 0.04;
      b.quad(new THREE.Vector3(x0, ye - fh, ze), new THREE.Vector3(x1, ye - fh, ze), new THREE.Vector3(x1, ye, ze), new THREE.Vector3(x0, ye, ze), new THREE.Vector3(0, 0, side), C(o.fascia), 0);
    }
  }
  if (o.ridge) {
    const rh = o.rh || 0.05;
    b.box((x0 + x1) / 2, y0 + H - 0.01, zc, x1 - x0, rh, o.rwid || 0.07, o.ridge);
    if (o.ends) {
      for (const e of o.ends) {
        const ex = e < 0 ? x0 : x1;
        const a = new THREE.Vector3(ex, y0 + H + rh - 0.01, zc);
        const bb = new THREE.Vector3(ex + e * 0.05, y0 + H + rh + 0.1, zc);
        b.beam(a, bb, 0.045, o.ridge, { d: 0.06 });
      }
    }
  }
  // 山墙封闭三角
  if (o.gable) {
    for (const e of o.gable) {
      const ex = e < 0 ? x0 + 0.03 : x1 - 0.03;
      const gc = C(o.gableColor || '#f2ede1');
      const nn = new THREE.Vector3(e, 0, 0);
      const pts = [];
      for (let j = 0; j <= segU; j++) {
        const u = j / segU;
        pts.push(new THREE.Vector3(ex, Y(u) - 0.02, zc + u * (W / 2 - 0.06)));
      }
      for (let j = 0; j < segU; j++) {
        const a = pts[j], bb = pts[j + 1];
        const a2 = new THREE.Vector3(ex, y0 - 0.01, a.z), b2 = new THREE.Vector3(ex, y0 - 0.01, bb.z);
        b.quad(a2, b2, bb, a, nn, gc, 0);
        const am = a.clone(); am.z = 2 * zc - am.z; const bm = bb.clone(); bm.z = 2 * zc - bm.z;
        const a3 = new THREE.Vector3(ex, y0 - 0.01, am.z), b3 = new THREE.Vector3(ex, y0 - 0.01, bm.z);
        b.quad(a3, b3, bm, am, nn, gc, 0);
      }
    }
  }
}

export { C };
