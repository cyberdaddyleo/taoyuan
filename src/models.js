// 中式园林程序化建模
import * as THREE from 'three';
import { Builder, roofPyr, roofGable, lumpy, rng, C } from './geo.js';

export const K = { BROAD: 1, PINE: 2, PEACH: 3, WILLOW: 4, BAMBOO: 5, GRASS: 6, MAPLE: 7, WIN: 8, LANT: 9 };
export const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
export const FACE = [Math.PI / 2, 0, -Math.PI / 2, Math.PI]; // 让本地 +z 朝向方向 d

const WALL = '#f4efe3', WALL2 = '#ede5d3', BASE = '#b9b6aa', DADO = '#cfcbbf';
const TILE = '#435356', TILE2 = '#506165', RIDGE = '#2e3a3d', FASC = '#2b3436';
const RED = '#c24b36', RED2 = '#a53d2c', GOLD = '#d8b465';
const WOOD = '#8c6143', WOODD = '#5f4231', STONE = '#d6d0c1', STONE2 = '#c4bdab', MARBLE = '#f0e9d6';
const GROOF = '#4f9d89', GROOF2 = '#45907c', GRIDGE = '#2f6f61';
const WIN = '#5b4636', LANT = '#d8493a';

function toLocal(th, d) {
  const x = DX[d], z = DZ[d];
  const lx = x * Math.cos(th) - z * Math.sin(th), lz = x * Math.sin(th) + z * Math.cos(th);
  return [Math.round(lx), Math.round(lz)];
}
function localConn(th, conn) {
  const L = { px: false, nx: false, pz: false, nz: false };
  for (let d = 0; d < 4; d++) {
    if (!conn[d]) continue;
    const [lx, lz] = toLocal(th, d);
    if (lx === 1) L.px = true; if (lx === -1) L.nx = true; if (lz === 1) L.pz = true; if (lz === -1) L.nz = true;
  }
  return L;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function lantern(b, x, y, z, s) {
  s = s || 1;
  b.cyl(x, y + 0.075 * s, z, 0.004, 0.004, 0.05 * s, 4, '#3a2a22');
  b.sph(x, y + 0.035 * s, z, 0.048 * s, 0.058 * s, 0.048 * s, LANT, { kind: K.LANT, det: 1 });
  b.cyl(x, y + 0.085 * s, z, 0.025 * s, 0.03 * s, 0.015 * s, 8, GOLD);
  b.cyl(x, y - 0.03 * s, z, 0.03 * s, 0.025 * s, 0.015 * s, 8, GOLD);
  b.glow(x, y + 0.035 * s, z, 1.0 * s, 0);
}

// ---------- 民居（徽派，马头墙）----------
function house(ctx) {
  const b = new Builder(ctx.seed + 11);
  const c = ctx.conn;
  const nx = c[0] || c[2], nz = c[1] || c[3];
  let axisX;
  if (nx && !nz) axisX = true; else if (nz && !nx) axisX = false;
  else if (nx && nz) axisX = (c[0] + c[2]) >= (c[1] + c[3]); else axisX = ctx.rot % 2 === 0;
  let th = axisX ? 0 : Math.PI / 2;
  // 门朝路
  let L = localConn(th, ctx.path);
  if (!L.pz && L.nz) th += Math.PI;
  L = localConn(th, c);
  b.setRot(th);
  const F = ctx.floors || 1;
  const endP = !L.px, endN = !L.nx;
  const xa = endN ? -0.46 : -0.5, xb = endP ? 0.46 : 0.5;
  const cx = (xa + xb) / 2, len = xb - xa;
  const wz = 0.42;
  const wc = ctx.seed % 3 === 0 ? WALL2 : WALL;
  b.box(cx, 0, 0, len + 0.02, 0.07, 0.94, BASE);
  let y = 0.07;
  for (let f = 0; f < F; f++) {
    const h = f === 0 ? 0.7 : 0.58;
    b.box(cx, y, 0, len, h, wz * 2, wc);
    if (f === 0) {
      b.box(cx, y, 0, len + 0.004, 0.12, wz * 2 + 0.008, DADO);
      // 门
      b.box(0, y, wz + 0.004, 0.26, 0.44, 0.02, '#6b4733');
      b.box(0, y + 0.44, wz + 0.006, 0.34, 0.045, 0.03, '#4a3427');
      b.box(0, y + 0.49, wz + 0.01, 0.42, 0.03, 0.12, TILE, { rx: 0.25 });
      for (const sx of [-0.3, 0.3]) {
        b.box(sx, y + 0.27, wz + 0.002, 0.18, 0.2, 0.015, '#a07d5a');
        b.box(sx, y + 0.29, wz + 0.006, 0.13, 0.15, 0.02, WIN, { kind: K.WIN });
      }
      b.box(0, y + 0.3, -wz - 0.006, 0.16, 0.15, 0.02, WIN, { kind: K.WIN });
      if (ctx.seed % 2 === 0) { lantern(b, -0.19, y + 0.36, wz + 0.07, 0.9); lantern(b, 0.19, y + 0.36, wz + 0.07, 0.9); }
    } else {
      for (const sx of [-0.22, 0.22]) {
        b.box(sx, y + 0.17, wz + 0.002, 0.17, 0.2, 0.015, '#a07d5a');
        b.box(sx, y + 0.19, wz + 0.006, 0.12, 0.15, 0.02, WIN, { kind: K.WIN });
        b.box(sx, y + 0.19, -wz - 0.006, 0.12, 0.15, 0.02, WIN, { kind: K.WIN });
      }
    }
    y += h;
    if (f < F - 1) {
      b.box(cx, y - 0.06, wz + 0.02, len, 0.035, 0.2, TILE2, { rx: 0.45 });
      b.box(cx, y - 0.06, -wz - 0.02, len, 0.035, 0.2, TILE2, { rx: -0.45 });
    }
  }
  const ends = [];
  if (endP) ends.push(1); if (endN) ends.push(-1);
  roofGable(b, { x0: endN ? -0.5 : -0.5, x1: 0.5, W: 1.16, H: 0.36, y0: y - 0.03, color: TILE, color2: TILE2, ridge: RIDGE, fascia: FASC, prof: 1.4, density: 8 });
  // 马头墙
  for (const e of ends) {
    const ex = e * 0.455;
    const tiers = [[0.34, 0.6, y + 0.1], [0.17, 0.34, y + 0.27], [0, 0.17, y + 0.47]];
    for (let ti = 0; ti < 3; ti++) {
      const [z0, z1, top] = tiers[ti];
      const zs = ti === 2 ? [0] : [-1, 1];
      for (const sg of zs) {
        const zc = ti === 2 ? 0 : sg * (z0 + z1) / 2;
        const wdt = ti === 2 ? z1 * 2 : z1 - z0;
        b.box(ex, 0.07, zc, 0.1, top - 0.07, wdt, wc);
        b.box(ex, top, zc, 0.17, 0.045, wdt + 0.05, TILE);
        b.box(ex, top + 0.045, zc, 0.07, 0.03, wdt + 0.05, RIDGE);
        if (ti < 2) {
          const zo = sg * (z1 + 0.025);
          b.beam(V(ex, top + 0.05, zo), V(ex, top + 0.13, zo + sg * 0.06), 0.05, RIDGE, { d: 0.06 });
        } else {
          for (const s2 of [-1, 1]) b.beam(V(ex, top + 0.05, s2 * (z1 + 0.025)), V(ex, top + 0.12, s2 * (z1 + 0.07)), 0.05, RIDGE, { d: 0.06 });
        }
      }
    }
  }
  return b;
}

// ---------- 竹屋 ----------
function bambooHouse(ctx) {
  const b = new Builder(ctx.seed + 3);
  b.setRot(FACE[ctx.rot % 4]);
  for (const sx of [-0.4, 0.4]) for (const sz of [-0.4, 0.4]) b.cyl(sx, 0, sz, 0.03, 0.03, 0.16, 6, WOODD);
  b.box(0, 0.14, 0, 0.94, 0.05, 0.94, '#b88d5c');
  for (let i = 0; i < 7; i++) b.box(-0.42 + i * 0.14, 0.19, 0, 0.004, 0.003, 0.92, '#9c7449');
  b.box(0, 0.19, -0.08, 0.72, 0.5, 0.58, '#d9c48b');
  for (let i = 0; i < 9; i++) b.cyl(-0.34 + i * 0.085, 0.19, 0.212, 0.016, 0.016, 0.5, 5, i % 2 ? '#c8ae70' : '#d4bc80');
  b.box(-0.15, 0.3, 0.222, 0.2, 0.2, 0.02, WIN, { kind: K.WIN });
  b.box(0.18, 0.19, 0.222, 0.16, 0.36, 0.02, '#6b4a33');
  for (const sx of [-0.44, 0.44]) b.cyl(sx, 0.19, 0.42, 0.018, 0.018, 0.5, 5, '#b8985c');
  b.beam(V(-0.45, 0.34, 0.42), V(0.45, 0.34, 0.42), 0.025, '#c4a464');
  for (let i = 0; i < 6; i++) b.cyl(-0.36 + i * 0.145, 0.19, 0.42, 0.01, 0.01, 0.15, 4, '#b8985c');
  roofGable(b, { x0: -0.54, x1: 0.54, W: 1.12, H: 0.4, y0: 0.66, color: '#6eae8f', color2: '#62a083', ridge: '#4b8a70', fascia: '#8a6a45', prof: 1.25, density: 9, gable: [1, -1], gableColor: '#d9c48b', ends: [1, -1] });
  lantern(b, 0.42, 0.55, 0.5, 0.9);
  // 鸟笼
  b.cyl(-0.46, 0.5, 0.5, 0.05, 0.05, 0.1, 8, '#c9a65d', { open: true });
  b.sph(-0.46, 0.6, 0.5, 0.05, 0.03, 0.05, '#c9a65d');
  b.sph(-0.46, 0.54, 0.5, 0.02, 0.02, 0.02, '#4a7fb0');
  return b;
}

// ---------- 亭 ----------
function pavilion(ctx) {
  const b = new Builder(ctx.seed + 5);
  const v = ctx.rot % 4;
  const hex = v >= 2, green = v % 2 === 0;
  const rc = green ? GROOF : TILE, rc2 = green ? GROOF2 : TILE2, rr = green ? GRIDGE : RIDGE;
  const pts = [];
  if (hex) {
    b.cyl(0, 0, 0, 0.47, 0.5, 0.1, 6, STONE);
    b.cyl(0, 0.1, 0, 0.44, 0.44, 0.012, 6, STONE2);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; pts.push([Math.cos(a) * 0.38, Math.sin(a) * 0.38]); }
  } else {
    b.box(0, 0, 0, 0.92, 0.1, 0.92, STONE);
    b.box(0, 0.1, 0, 0.86, 0.012, 0.86, STONE2);
    b.box(0, 0, 0.5, 0.34, 0.05, 0.1, STONE2);
    for (const p of [[0.34, 0.34], [-0.34, 0.34], [-0.34, -0.34], [0.34, -0.34]]) pts.push(p);
  }
  const top = 0.8;
  for (const p of pts) b.cyl(p[0], 0.1, p[1], 0.03, 0.034, top - 0.1, 8, RED);
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k], q = pts[(k + 1) % pts.length];
    b.beam(V(p[0], top - 0.03, p[1]), V(q[0], top - 0.03, q[1]), 0.05, RED2, { d: 0.05 });
    b.beam(V(p[0], top - 0.1, p[1]), V(q[0], top - 0.1, q[1]), 0.025, GOLD, { d: 0.02 });
    const front = hex ? k === 0 : k === 0;
    if (!front) {
      b.beam(V(p[0], 0.3, p[1]), V(q[0], 0.3, q[1]), 0.03, RED, { d: 0.03 });
      b.beam(V(p[0] * 0.92, 0.22, p[1] * 0.92), V(q[0] * 0.92, 0.22, q[1] * 0.92), 0.025, '#9b6a45', { d: 0.1 });
    }
  }
  if (hex) roofPyr(b, { n: 6, rot0: 0, R: 0.7, H: 0.58, y0: top + 0.02, lift: 0.13, ex: 0.12, color: rc, color2: rc2, fascia: RED2, ridge: rr, finial: GOLD, ss: 6 });
  else roofPyr(b, { n: 4, rot0: Math.PI / 4, R: 0.84, H: 0.56, y0: top + 0.02, lift: 0.13, ex: 0.1, color: rc, color2: rc2, fascia: RED2, ridge: rr, finial: GOLD, ss: 8 });
  lantern(b, pts[0][0] * 1.05, top - 0.22, pts[0][1] * 1.05, 0.85);
  lantern(b, pts[1][0] * 1.05, top - 0.22, pts[1][1] * 1.05, 0.85);
  // 石桌
  b.cyl(0, 0.11, 0, 0.08, 0.1, 0.16, 10, STONE2);
  b.cyl(0, 0.27, 0, 0.14, 0.14, 0.025, 12, STONE);
  return b;
}

// ---------- 楼阁 ----------
function tower(ctx) {
  const b = new Builder(ctx.seed + 9);
  b.setRot(FACE[ctx.rot % 4]);
  b.box(0, 0, 0, 0.96, 0.08, 0.96, STONE2);
  b.box(0, 0.08, 0, 0.8, 0.6, 0.8, WALL);
  b.box(0, 0.08, 0, 0.804, 0.12, 0.804, DADO);
  for (let s = 0; s < 4; s++) {
    const a = s * Math.PI / 2;
    const sx = Math.sin(a), sz = Math.cos(a);
    b.box(sx * 0.403, 0.32, sz * 0.403, Math.abs(sz) * 0.34 + 0.02, 0.22, Math.abs(sx) * 0.34 + 0.02, '#a07d5a');
    b.box(sx * 0.408, 0.335, sz * 0.408, Math.abs(sz) * 0.28 + 0.02, 0.19, Math.abs(sx) * 0.28 + 0.02, '#7a6a55', { kind: K.WIN });
  }
  b.box(0, 0.08, 0.405, 0.24, 0.2, 0.02, '#6b4733');
  roofPyr(b, { n: 4, rot0: Math.PI / 4, R: 0.8, H: 0.48, y0: 0.68, tMax: 0.42, lift: 0.1, ex: 0.08, color: TILE, color2: TILE2, fascia: FASC, ridge: RIDGE, ss: 8, ts: 3 });
  const fy = 0.68 + 0.48 * Math.pow(0.42, 1.7);
  b.box(0, fy - 0.02, 0, 0.62, 0.05, 0.62, '#9b6a45');
  for (let s = 0; s < 4; s++) {
    const a = s * Math.PI / 2;
    const p = [Math.cos(a) * 0.3 - Math.sin(a) * 0.3, Math.sin(a) * 0.3 + Math.cos(a) * 0.3];
    const q = [Math.cos(a + Math.PI / 2) * 0.3 - Math.sin(a + Math.PI / 2) * 0.3, Math.sin(a + Math.PI / 2) * 0.3 + Math.cos(a + Math.PI / 2) * 0.3];
    b.beam(V(p[0], fy + 0.14, p[1]), V(q[0], fy + 0.14, q[1]), 0.025, RED, { d: 0.025 });
    b.beam(V(p[0], fy + 0.04, p[1]), V(q[0], fy + 0.04, q[1]), 0.018, RED, { d: 0.018 });
    b.cyl(p[0], fy, p[1], 0.026, 0.028, 0.5, 8, RED);
    b.beam(V(p[0], fy + 0.48, p[1]), V(q[0], fy + 0.48, q[1]), 0.04, RED2, { d: 0.04 });
  }
  b.box(0, fy + 0.03, 0, 0.36, 0.45, 0.36, '#e9dfc9');
  for (let s = 0; s < 4; s++) {
    const a = s * Math.PI / 2, sx = Math.sin(a), sz = Math.cos(a);
    b.box(sx * 0.183, fy + 0.12, sz * 0.183, Math.abs(sz) * 0.22 + 0.01, 0.26, Math.abs(sx) * 0.22 + 0.01, '#7a5a42', { kind: K.WIN });
  }
  roofPyr(b, { n: 4, rot0: Math.PI / 4, R: 0.72, H: 0.6, y0: fy + 0.52, lift: 0.14, ex: 0.12, color: TILE, color2: TILE2, fascia: RED2, ridge: RIDGE, finial: GOLD, ss: 8 });
  lantern(b, 0.38, fy + 0.3, 0.38, 0.85);
  lantern(b, -0.38, fy + 0.3, 0.38, 0.85);
  return b;
}

// ---------- 宝塔 ----------
function pagoda(ctx) {
  const b = new Builder(ctx.seed + 13);
  const n = 8, rot0 = Math.PI / 8;
  b.cyl(0, 0, 0, 0.5, 0.54, 0.08, 8, STONE2, { ry: rot0 });
  b.cyl(0, 0.08, 0, 0.44, 0.47, 0.06, 8, STONE, { ry: rot0 });
  let y = 0.14, r = 0.36, h = 0.5;
  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    b.cyl(0, y, 0, r, r, h, 8, t % 2 ? '#efe6d3' : '#f3ebda', { ry: rot0 });
    b.cyl(0, y, 0, r + 0.006, r + 0.006, 0.05, 8, RED2, { ry: rot0 });
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + ((t % 2) ? Math.PI / 4 : 0);
      const dx = Math.cos(a) * (r * 0.93), dz = Math.sin(a) * (r * 0.93);
      b.box(dx, y + h * 0.22, dz, 0.1, h * 0.5, 0.1, '#5d3a2b', { ry: -a + Math.PI / 2, kind: K.WIN });
      b.box(dx * 1.01, y + h * 0.22 + h * 0.5, dz * 1.01, 0.13, 0.03, 0.1, RED, { ry: -a + Math.PI / 2 });
    }
    const R = r + 0.25 - t * 0.012;
    roofPyr(b, { n, rot0, R: R / Math.cos(Math.PI / n), H: 0.34, y0: y + h, tMax: 0.52, lift: 0.08, ex: 0.08, color: TILE, color2: TILE2, fascia: RED2, ridge: RIDGE, ss: 3, ts: 3, rw: 0.03, tip: 0.7 });
    y += h + 0.34 * Math.pow(0.52, 1.7) - 0.02;
    r *= 0.86; h *= 0.9;
  }
  roofPyr(b, { n, rot0, R: (r + 0.2) / Math.cos(Math.PI / n), H: 0.4, y0: y, lift: 0.07, ex: 0.08, color: TILE, color2: TILE2, fascia: RED2, ridge: RIDGE, ss: 3, ts: 5, rw: 0.03, tip: 0.7 });
  const sy = y + 0.38;
  for (let i = 0; i < 5; i++) b.cyl(0, sy + i * 0.07, 0, 0.05 - i * 0.006, 0.055 - i * 0.006, 0.035, 10, GOLD);
  b.sph(0, sy + 0.4, 0, 0.05, 0.06, 0.05, GOLD);
  b.cyl(0, sy + 0.44, 0, 0, 0.015, 0.15, 6, GOLD);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 8;
    lantern(b, Math.cos(a) * 0.55, 0.62, Math.sin(a) * 0.55, 0.7);
  }
  return b;
}

// ---------- 院墙 ----------
function wallArms(ctx) {
  let arms = [];
  for (let d = 0; d < 4; d++) if (ctx.conn[d]) arms.push(d);
  if (arms.length === 0) arms = ctx.rot % 2 ? [1, 3] : [0, 2];
  else if (arms.length === 1) arms.push((arms[0] + 2) % 4);
  return arms;
}
function wallCoping(b, x, y, z, lx, lz, alongX) {
  const w = alongX ? [lx, 0.25] : [0.25, lz];
  b.box(x, y, z, w[0], 0.04, w[1], TILE);
  b.box(x, y + 0.04, z, alongX ? lx : 0.08, 0.035, alongX ? 0.08 : lz, RIDGE);
  for (const s of [-1, 1]) {
    if (alongX) b.box(x, y + 0.005, z + s * 0.095, lx, 0.035, 0.07, TILE2, { rx: s * 0.45 });
    else b.box(x + s * 0.095, y + 0.005, z, 0.07, 0.035, lz, TILE2, { rz: -s * 0.45 });
  }
}
function wall(ctx) {
  const b = new Builder(ctx.seed + 21);
  const arms = wallArms(ctx);
  const h = 0.74, t = 0.14;
  const straight = arms.length === 2 && (arms[0] + 2) % 4 === arms[1];
  for (const d of arms) {
    const ax = DX[d] !== 0;
    const cx = DX[d] * 0.25, cz = DZ[d] * 0.25;
    const lx = ax ? 0.5 + t / 2 : t, lz = ax ? t : 0.5 + t / 2;
    const ox = DX[d] * (t / 4), oz = DZ[d] * (t / 4);
    b.box(cx - ox, 0, cz - oz, lx, h, lz, WALL);
    b.box(cx - ox, 0, cz - oz, lx + (ax ? 0 : 0.012), 0.1, lz + (ax ? 0.012 : 0), DADO);
    wallCoping(b, cx - ox, h, cz - oz, ax ? lx : 0, ax ? 0 : lz, ax);
  }
  if (!straight) {
    b.box(0, 0, 0, t + 0.05, h + 0.04, t + 0.05, WALL);
    b.box(0, h + 0.04, 0, t + 0.12, 0.05, t + 0.12, TILE);
    b.box(0, h + 0.09, 0, 0.08, 0.04, 0.08, RIDGE);
  } else if (ctx.seed % 3 === 0) {
    const ax = DX[arms[0]] !== 0;
    const sx = ax ? 0.32 : t + 0.02, sz = ax ? t + 0.02 : 0.32;
    b.boxc(0, 0.44, 0, sx, 0.28, sz, '#8d9a93');
    b.boxc(0, 0.44, 0, ax ? 0.25 : t + 0.03, 0.21, ax ? t + 0.03 : 0.25, '#55625d');
    b.boxc(0, 0.44, 0, ax ? 0.25 : t + 0.04, 0.02, ax ? t + 0.04 : 0.25, '#8d9a93', { ry: 0 });
    b.boxc(0, 0.44, 0, ax ? 0.02 : t + 0.04, 0.21, ax ? t + 0.04 : 0.02, '#8d9a93');
  }
  return b;
}

// ---------- 月洞门 ----------
let moonGeo = null;
function moongate(ctx) {
  const b = new Builder(ctx.seed + 31);
  b.setRot(ctx.axisX ? 0 : Math.PI / 2);
  if (!moonGeo) {
    const s = new THREE.Shape();
    s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0.5, 0.9); s.lineTo(-0.5, 0.9); s.lineTo(-0.5, 0);
    const hole = new THREE.Path();
    hole.absarc(0, 0.43, 0.34, 0, Math.PI * 2, true);
    s.holes.push(hole);
    moonGeo = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -0.08);
  }
  b.geo(moonGeo, 0, 0, 0, WALL);
  b.box(-0.33, 0, 0, 0.34, 0.1, 0.172, DADO);
  b.box(0.33, 0, 0, 0.34, 0.1, 0.172, DADO);
  const tor = new THREE.TorusGeometry(0.355, 0.024, 6, 32);
  b.geo(tor, 0, 0.43, 0.085, '#b9b8ad');
  b.geo(tor, 0, 0.43, -0.085, '#b9b8ad');
  b.box(0, 0, 0, 0.5, 0.025, 0.2, STONE2);
  wallCoping(b, 0, 0.9, 0, 1.06, 0, true);
  b.box(0, 0.8, 0.084, 0.2, 0.07, 0.012, '#3f5f58');
  b.box(0, 0.8, -0.084, 0.2, 0.07, 0.012, '#3f5f58');
  return b;
}

// ---------- 汉白玉栏杆 ----------
function balustrade(ctx) {
  const b = new Builder(ctx.seed + 41);
  let arms = [];
  for (let d = 0; d < 4; d++) if (ctx.conn[d]) arms.push(d);
  if (arms.length === 0) arms = ctx.rot % 2 ? [1, 3] : [0, 2];
  else if (arms.length === 1) arms.push((arms[0] + 2) % 4);
  const straight = arms.length === 2 && (arms[0] + 2) % 4 === arms[1];
  let ox = 0, oz = 0;
  if (straight) {
    const ax = DX[arms[0]] !== 0;
    if (ax) oz = ctx.lower[1] ? 0.42 : ctx.lower[3] ? -0.42 : 0;
    else ox = ctx.lower[0] ? 0.42 : ctx.lower[2] ? -0.42 : 0;
  }
  const post = (x, z) => {
    b.box(x, 0, z, 0.075, 0.34, 0.075, MARBLE);
    b.sph(x, 0.37, z, 0.042, 0.05, 0.042, MARBLE, { det: 0 });
  };
  post(ox, oz);
  for (const d of arms) {
    const ex = ox + DX[d] * 0.5 - (DX[d] ? 0 : 0), ez = oz + DZ[d] * 0.5;
    const ax2 = DX[d] !== 0 ? ex : ox, az2 = DZ[d] !== 0 ? ez : oz;
    post(ax2 - DX[d] * 0.04, az2 - DZ[d] * 0.04);
    b.beam(V(ox, 0.29, oz), V(ax2, 0.29, az2), 0.04, MARBLE, { d: 0.05 });
    b.beam(V(ox, 0.04, oz), V(ax2, 0.04, az2), 0.05, MARBLE, { d: 0.06 });
    const mx = (ox + ax2) / 2, mz = (oz + az2) / 2;
    b.box(mx, 0.07, mz, DX[d] ? 0.36 : 0.025, 0.2, DZ[d] ? 0.36 : 0.025, '#e3d9c1');
  }
  return b;
}

// ---------- 台阶 ----------
function stairs(ctx) {
  const b = new Builder(ctx.seed + 51);
  const d = ctx.up;
  const th = [-Math.PI / 2, Math.PI, Math.PI / 2, 0][d];
  b.setRot(th);
  const dh = ctx.dh;
  const rise = dh > 0 ? dh * 0.5 : 0.18;
  const n = dh > 0 ? Math.min(10, dh * 4) : 2;
  const run = dh > 0 ? 1 / n : 0.18;
  for (let k = 0; k < n; k++) {
    const top = rise * (k + 1) / n;
    const z1 = dh > 0 ? 0.5 - k * run : 0.3 - k * run;
    b.box(0, 0, z1 - run / 2, 0.76, top, run, k % 2 ? STONE : '#ddd7c8');
    for (const s of [-1, 1]) b.box(s * 0.43, 0, z1 - run / 2, 0.1, top + 0.07, run, STONE2);
  }
  if (dh > 0) for (const s of [-1, 1]) { b.box(s * 0.43, rise + 0.07, -0.45, 0.12, 0.06, 0.1, STONE2); }
  return b;
}

// ---------- 桥 ----------
function bridge(ctx) {
  const b = new Builder(ctx.seed + 61);
  b.setRot(ctx.axisX ? 0 : Math.PI / 2);
  const dy = ctx.deck;
  if (ctx.arched) {
    const yd = (x) => dy + 0.3 * Math.cos(x * Math.PI);
    const seg = 10;
    for (let i = 0; i < seg; i++) {
      const xa = -0.5 + i / seg, xb = xa + 1 / seg, xm = (xa + xb) / 2;
      b.beam(V(xa, yd(xa) - 0.035, 0), V(xb, yd(xb) - 0.035, 0), 0.075, i % 2 ? STONE : '#ddd6c6', { d: 0.5 });
      const ia = Math.abs(xm) < 0.4 ? -0.02 + 0.27 * Math.sqrt(Math.max(0, 1 - (xm / 0.4) * (xm / 0.4))) : -0.3;
      const top = yd(xm) - 0.06;
      if (top > ia) b.box(xm, ia, 0, 1 / seg + 0.002, top - ia, 0.44, STONE2);
    }
    for (const sz of [-0.23, 0.23]) {
      for (let i = 0; i <= 4; i++) {
        const x = -0.42 + i * 0.21;
        b.box(x, yd(x) - 0.02, sz, 0.045, 0.2, 0.045, MARBLE);
        if (i < 4) { const x2 = x + 0.21; b.beam(V(x, yd(x) + 0.15, sz), V(x2, yd(x2) + 0.15, sz), 0.03, MARBLE, { d: 0.035 }); }
      }
    }
    const ring = new THREE.TorusGeometry(0.29, 0.025, 5, 20, Math.PI);
    b.geo(ring, 0, -0.03, 0.225, '#b4ae9f');
    b.geo(ring, 0, -0.03, -0.225, '#b4ae9f');
  } else {
    b.box(0, dy - 0.075, 0, 1.0, 0.075, 0.52, STONE);
    for (let i = 0; i < 3; i++) b.box(-0.333 + i * 0.333, dy - 0.003, 0, 0.004, 0.004, 0.5, '#b2ab99');
    for (const sx of [-0.28, 0.28]) b.box(sx, -0.3, 0, 0.12, dy - 0.075 + 0.3, 0.42, STONE2);
    for (const sz of [-0.235, 0.235]) {
      for (const x of [-0.45, 0, 0.45]) b.box(x, dy, sz, 0.05, 0.18, 0.05, MARBLE);
      b.beam(V(-0.5, dy + 0.14, sz), V(0.5, dy + 0.14, sz), 0.03, MARBLE, { d: 0.035 });
    }
  }
  return b;
}

// ---------- 码头 ----------
function dock(ctx) {
  const b = new Builder(ctx.seed + 71);
  const dy = ctx.deck;
  for (let i = 0; i < 6; i++) b.box(0, dy - 0.05, -0.5 + (i + 0.5) / 6, 1.0, 0.05, 1 / 6 - 0.012, i % 2 ? '#a67950' : '#b48759', { vari: 0.1 });
  b.box(0, dy - 0.09, 0, 0.96, 0.04, 0.96, '#6e4e36');
  for (const sx of [-0.43, 0.43]) for (const sz of [-0.43, 0.43]) b.cyl(sx, -0.35, sz, 0.035, 0.04, dy + 0.42, 6, WOODD);
  b.cyl(0.38, dy, 0.38, 0.03, 0.035, 0.12, 6, '#4b3527');
  b.box(-0.38, dy, -0.38, 0.05, 0.6, 0.05, WOODD);
  b.box(-0.38, dy + 0.58, -0.3, 0.03, 0.03, 0.2, WOODD);
  lantern(b, -0.38, dy + 0.42, -0.22, 0.85);
  return b;
}

// ---------- 水车 ----------
function waterwheel(ctx) {
  const b = new Builder(ctx.seed + 81);
  const th = FACE[ctx.wd];
  b.setRot(th);
  const wr = ctx.waterRel;
  const cy = wr + 0.28, cz = 0.62;
  for (const sx of [-0.17, 0.17]) {
    b.box(sx, wr - 0.2, cz, 0.05, cy - wr + 0.25, 0.05, WOODD);
    b.beam(V(sx, cy + 0.03, cz), V(sx, 0, 0.42), 0.04, WOODD);
  }
  b.box(0, 0, -0.12, 0.56, 0.42, 0.5, '#d1b183');
  b.box(0, 0, -0.12, 0.564, 0.1, 0.504, BASE);
  b.box(0.12, 0.12, 0.13, 0.14, 0.14, 0.01, WIN, { kind: K.WIN });
  roofGable(b, { x0: -0.33, x1: 0.33, W: 0.68, H: 0.26, y0: 0.42, zc: -0.12, color: TILE, color2: TILE2, ridge: RIDGE, fascia: FASC, gable: [1, -1], gableColor: '#d1b183', density: 9 });
  b.beam(V(0, cy + 0.44, cz - 0.05), V(0, 0.46, 0.1), 0.07, '#9c7350', { d: 0.07 });
  // 轮子（单独动画）
  const w = new Builder(ctx.seed + 82);
  const R = 0.42, seg = 16;
  for (const sx of [-0.07, 0.07]) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      w.beam(V(sx, Math.cos(a0) * R, Math.sin(a0) * R), V(sx, Math.cos(a1) * R, Math.sin(a1) * R), 0.03, WOOD, { d: 0.03 });
    }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      w.beam(V(sx, 0, 0), V(sx, Math.cos(a) * R, Math.sin(a) * R), 0.02, '#7a5539', { d: 0.02 });
    }
  }
  for (let i = 0; i < seg; i++) {
    const a = (i + 0.5) / seg * Math.PI * 2;
    w.boxc(0, Math.cos(a) * (R + 0.02), Math.sin(a) * (R + 0.02), 0.18, 0.1, 0.02, '#a87a52', { rx: -a });
  }
  w.cyl(0, 0, 0, 0.035, 0.035, 0.26, 8, WOODD, { rz: Math.PI / 2 });
  return { b, wheel: { geo: w.toGeometry(), th, cy, cz } };
}

// ---------- 灯笼柱 ----------
function lanternPost(ctx) {
  const b = new Builder(ctx.seed + 91);
  b.setRot(FACE[ctx.rot % 4]);
  b.box(0, 0, 0, 0.14, 0.06, 0.14, STONE2);
  b.box(0, 0.06, 0, 0.055, 0.9, 0.055, WOODD);
  b.beam(V(-0.22, 0.9, 0), V(0.22, 0.9, 0), 0.035, WOODD);
  b.beam(V(-0.25, 0.92, 0), V(-0.29, 0.97, 0), 0.03, WOODD);
  b.beam(V(0.25, 0.92, 0), V(0.29, 0.97, 0), 0.03, WOODD);
  lantern(b, -0.17, 0.7, 0, 1.15);
  lantern(b, 0.17, 0.7, 0, 1.15);
  return b;
}
function stoneLantern(ctx) {
  const b = new Builder(ctx.seed + 92);
  b.setRot(FACE[ctx.rot % 4]);
  b.box(0, 0, 0, 0.28, 0.06, 0.28, STONE2);
  b.cyl(0, 0.06, 0, 0.06, 0.08, 0.32, 8, STONE);
  b.box(0, 0.38, 0, 0.24, 0.05, 0.24, STONE2);
  b.box(0, 0.43, 0, 0.17, 0.15, 0.17, '#eadfc4');
  b.box(0, 0.45, 0, 0.18, 0.1, 0.1, '#6a5a44', { kind: K.WIN });
  b.box(0, 0.45, 0, 0.1, 0.1, 0.18, '#6a5a44', { kind: K.WIN });
  roofPyr(b, { n: 4, rot0: Math.PI / 4, R: 0.24, H: 0.14, y0: 0.58, lift: 0.05, ex: 0.1, color: '#b8b2a2', color2: '#aea896', ss: 2, ts: 3 });
  b.sph(0, 0.75, 0, 0.035, 0.045, 0.035, STONE2);
  b.glow(0, 0.5, 0, 1.0, 1);
  return b;
}
function stoneTable(ctx) {
  const b = new Builder(ctx.seed + 93);
  b.cyl(0, 0, 0, 0.17, 0.2, 0.28, 12, STONE);
  b.cyl(0, 0.28, 0, 0.25, 0.25, 0.04, 16, '#e1dccf');
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2 + ctx.rot * 0.3;
    b.cyl(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34, 0.07, 0.085, 0.17, 10, STONE2);
  }
  b.cyl(0.06, 0.32, -0.04, 0.03, 0.025, 0.04, 8, '#6f9f97');
  b.cyl(-0.07, 0.32, 0.05, 0.025, 0.02, 0.03, 8, '#f1ece0');
  return b;
}
let jarGeo = null;
function waterJar(ctx) {
  const b = new Builder(ctx.seed + 94);
  const r = b.r;
  if (!jarGeo) {
    const pts = [[0, 0], [0.1, 0], [0.155, 0.06], [0.175, 0.14], [0.16, 0.22], [0.14, 0.255], [0.15, 0.265]].map((p) => new THREE.Vector2(p[0], p[1]));
    jarGeo = new THREE.LatheGeometry(pts, 14);
  }
  const spots = [[-0.17, -0.12, 1.1], [0.2, 0.16, 0.8]];
  for (const s of spots) {
    b.geo(jarGeo, s[0], 0, s[1], r() < 0.5 ? '#c6a96c' : '#b9a77d', { sx: s[2], sy: s[2], sz: s[2], vari: 0.08 });
    b.cyl(s[0], 0.24 * s[2], s[1], 0.135 * s[2], 0.135 * s[2], 0.01, 12, '#5ea6a2');
    b.cyl(s[0] + 0.04, 0.25 * s[2], s[1], 0.05 * s[2], 0.05 * s[2], 0.008, 8, '#7fb46c', { kind: K.GRASS });
  }
  b.sph(-0.17 + 0.03, 0.34, -0.12, 0.025, 0.035, 0.025, '#f2a3b5');
  b.cyl(-0.17 + 0.03, 0.26, -0.12, 0.005, 0.005, 0.08, 4, '#5f9a5a');
  return b;
}

// ---------- 树木 ----------
function treeBase(ctx) {
  const b = new Builder(ctx.seed * 7 + 1);
  const r = b.r;
  return { b, r, ox: (r() - 0.5) * 0.22, oz: (r() - 0.5) * 0.22, s: 0.85 + r() * 0.35 };
}
function peach(ctx) {
  const { b, r, ox, oz, s } = treeBase(ctx);
  const tc = '#7a5641';
  const p0 = V(ox, 0, oz), p1 = V(ox + (r() - 0.5) * 0.12, 0.42 * s, oz + (r() - 0.5) * 0.12);
  b.beam(p0, p1, 0.075 * s, tc);
  const n = 5 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + r();
    const rad = (0.16 + r() * 0.14) * s;
    const tip = V(p1.x + Math.cos(a) * rad, p1.y + (0.2 + r() * 0.25) * s, p1.z + Math.sin(a) * rad);
    b.beam(p1, tip, 0.04 * s, tc);
    const bs = (0.17 + r() * 0.1) * s;
    b.sph(tip.x, tip.y + 0.04, tip.z, bs * 1.1, bs * 0.85, bs * 1.1, '#ffffff', { kind: K.PEACH, vari: 0.22, sway: 0.3 });
  }
  b.sph(p1.x, p1.y + 0.4 * s, p1.z, 0.22 * s, 0.18 * s, 0.22 * s, '#ffffff', { kind: K.PEACH, vari: 0.22, sway: 0.35 });
  return b;
}
function maple(ctx) {
  const { b, r, ox, oz, s } = treeBase(ctx);
  const p1 = V(ox, 0.5 * s, oz);
  b.beam(V(ox, 0, oz), p1, 0.07 * s, '#6d4b3a');
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + r();
    const tip = V(ox + Math.cos(a) * 0.2 * s, (0.75 + r() * 0.15) * s, oz + Math.sin(a) * 0.2 * s);
    b.beam(p1, tip, 0.035 * s, '#6d4b3a');
    b.sph(tip.x, tip.y, tip.z, 0.24 * s, 0.2 * s, 0.24 * s, '#ffffff', { kind: K.MAPLE, vari: 0.2, sway: 0.3 });
  }
  b.sph(ox, 1.0 * s, oz, 0.22 * s, 0.2 * s, 0.22 * s, '#ffffff', { kind: K.MAPLE, vari: 0.2, sway: 0.35 });
  return b;
}
function pine(ctx) {
  const { b, r, ox, oz, s } = treeBase(ctx);
  const tc = '#6b4a36';
  const pts = [V(ox, 0, oz)];
  let lean = (r() - 0.5) * 0.3;
  for (let i = 1; i <= 4; i++) pts.push(V(ox + Math.sin(i * 1.7 + lean * 5) * 0.08 + lean * i * 0.1, i * 0.3 * s, oz + Math.cos(i * 1.3) * 0.06));
  for (let i = 0; i < 4; i++) b.beam(pts[i], pts[i + 1], (0.085 - i * 0.012) * s, tc);
  for (let i = 1; i <= 4; i++) {
    const a = r() * Math.PI * 2;
    const len = (0.18 + r() * 0.16) * s * (i === 4 ? 0.5 : 1);
    const tip = V(pts[i].x + Math.cos(a) * len, pts[i].y + 0.04, pts[i].z + Math.sin(a) * len);
    b.beam(pts[i], tip, 0.035 * s, tc);
    const ps = (0.22 + r() * 0.08) * s * (i === 4 ? 0.85 : 1);
    b.sph(tip.x, tip.y + 0.02, tip.z, ps * 1.2, 0.075 * s, ps, '#ffffff', { kind: K.PINE, vari: 0.18, sway: 0.15, ry: a });
    b.sph(tip.x, tip.y + 0.06, tip.z, ps * 0.8, 0.06 * s, ps * 0.7, '#ffffff', { kind: K.PINE, vari: 0.18, sway: 0.15, ry: a });
  }
  return b;
}
function willow(ctx) {
  const { b, r, ox, oz, s } = treeBase(ctx);
  const top = V(ox + 0.08, 0.6 * s, oz + 0.04);
  b.beam(V(ox, 0, oz), top, 0.1 * s, '#6e5a45');
  b.sph(top.x, top.y + 0.2 * s, top.z, 0.36 * s, 0.22 * s, 0.36 * s, '#ffffff', { kind: K.WILLOW, vari: 0.15, sway: 0.2 });
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + r() * 0.3;
    const rr = (0.26 + r() * 0.1) * s;
    const len = (0.35 + r() * 0.25) * s;
    const x = top.x + Math.cos(a) * rr, z = top.z + Math.sin(a) * rr;
    b.box(x, top.y + 0.15 * s - len, z, 0.035, len, 0.08, '#ffffff', { kind: K.WILLOW, sway: 0.7, ry: -a, vari: 0.15 });
  }
  return b;
}
function bamboo(ctx) {
  const { b, r, ox, oz, s } = treeBase(ctx);
  const n = 6 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.28;
    const x = ox * 0.5 + Math.cos(a) * rr, z = oz * 0.5 + Math.sin(a) * rr;
    const h = (1.0 + r() * 0.7) * s;
    const tx = Math.cos(a) * 0.08, tz = Math.sin(a) * 0.08;
    b.cyl(x, 0, z, 0.018, 0.026, h, 5, r() < 0.5 ? '#86b46c' : '#79a865', { rz: -tx, rx: tz, sway: 0.25 });
    for (let j = 0; j < 5; j++) {
      const ly = h * (0.55 + j * 0.1);
      const la = r() * Math.PI * 2;
      b.sph(x + tx * ly + Math.cos(la) * 0.08, ly, z - tz * ly * 0 + Math.sin(la) * 0.08, 0.13, 0.03, 0.05, '#ffffff', { kind: K.BAMBOO, ry: la, rz: (r() - 0.5) * 0.8, sway: 0.5, det: 0, vari: 0.2 });
    }
  }
  return b;
}
function banana(ctx) {
  const { b, r, ox, oz, s } = treeBase(ctx);
  b.cyl(ox, 0, oz, 0.04, 0.06, 0.4 * s, 7, '#7d9a5a');
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + r() * 0.5;
    const t = 0.7 + r() * 0.4;
    b.sph(ox + Math.cos(a) * 0.2 * s, 0.55 * s, oz + Math.sin(a) * 0.2 * s, 0.05 * s, 0.34 * s, 0.14 * s, '#ffffff', { kind: K.BROAD, rz: -Math.cos(a) * t, rx: Math.sin(a) * t, ry: 0, vari: 0.15, sway: 0.45 });
  }
  return b;
}
function flowers(ctx) {
  const { b, r, ox, oz } = treeBase(ctx);
  const pal = [['#fbf8ef', '#f6f1e2'], ['#f4a9ba', '#f7c4cf'], ['#f2d36b', '#f6e39b'], ['#c9a3dc', '#e2c8ee']][ctx.seed % 4];
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI * 2, rr = r() * 0.25;
    b.sph(ox + Math.cos(a) * rr, 0.06, oz + Math.sin(a) * rr, 0.16 + r() * 0.06, 0.12, 0.16 + r() * 0.06, '#ffffff', { kind: K.GRASS, vari: 0.2, sway: 0.15 });
  }
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2, rr = r() * 0.36;
    b.sph(ox + Math.cos(a) * rr, 0.13 + r() * 0.08, oz + Math.sin(a) * rr, 0.035, 0.028, 0.035, pal[i % 2], { det: 0, sway: 0.2 });
  }
  return b;
}
function lotus(ctx) {
  const b = new Builder(ctx.seed * 5 + 2);
  const r = b.r;
  for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2, rr = 0.1 + r() * 0.28;
    const pr = 0.09 + r() * 0.08;
    b.cyl(Math.cos(a) * rr, 0.005, Math.sin(a) * rr, pr, pr, 0.012, 12, r() < 0.5 ? '#7fb36a' : '#6aa462', { vari: 0.1 });
  }
  const fl = 1 + Math.floor(r() * 2);
  for (let i = 0; i < fl; i++) {
    const x = (r() - 0.5) * 0.4, z = (r() - 0.5) * 0.4;
    b.cyl(x, 0, z, 0.007, 0.009, 0.2, 4, '#5f9a5a');
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      b.sph(x + Math.cos(a) * 0.035, 0.24, z + Math.sin(a) * 0.035, 0.026, 0.06, 0.022, k % 2 ? '#f3a6b6' : '#f7c3cd', { rz: -Math.cos(a) * 0.6, rx: Math.sin(a) * 0.6, det: 0 });
    }
    b.sph(x, 0.23, z, 0.022, 0.018, 0.022, '#f2cf5a', { det: 0 });
  }
  const bx = (r() - 0.5) * 0.5, bz = (r() - 0.5) * 0.5;
  b.cyl(bx, 0, bz, 0.006, 0.006, 0.16, 4, '#5f9a5a');
  b.sph(bx, 0.19, bz, 0.025, 0.045, 0.025, '#ef98ab', { det: 0 });
  return b;
}
function taihu(ctx) {
  const b = new Builder(ctx.seed * 3 + 7);
  const r = b.r;
  let y = 0;
  const n = 2 + Math.floor(r() * 2);
  let x = (r() - 0.5) * 0.1, z = (r() - 0.5) * 0.1;
  for (let i = 0; i < n; i++) {
    const g = lumpy(new THREE.IcosahedronGeometry(1, 1), 0.4, 1.6, ctx.seed + i * 5);
    const sx = (0.24 - i * 0.03) * (0.9 + r() * 0.3), sy = 0.2 + r() * 0.12, sz = (0.2 - i * 0.02) * (0.9 + r() * 0.3);
    const yc = y + sy * 0.8;
    b.geo(g, x, yc, z, i % 2 ? '#a9b4b8' : '#b6bfc1', { sx, sy, sz, vari: 0.14 });
    for (let k = 0; k < 2; k++) {
      const a = r() * Math.PI * 2;
      b.sph(x + Math.cos(a) * sx * 0.82, yc + (r() - 0.5) * sy * 0.6, z + Math.sin(a) * sz * 0.82, 0.045, 0.06, 0.045, '#56636a', { det: 0 });
    }
    y = yc + sy * 0.55;
    x += (r() - 0.5) * 0.14; z += (r() - 0.5) * 0.14;
  }
  b.sph(0.18, 0.04, 0.15, 0.1, 0.06, 0.08, '#ffffff', { kind: K.GRASS, vari: 0.2 });
  return b;
}

export function peakColor(yTop, yBot) {
  const och = new THREE.Color('#c79a67'), och2 = new THREE.Color('#b88457'), jade = new THREE.Color('#5c9f86'), azure = new THREE.Color('#3f828e');
  const tmp = new THREE.Color();
  return function (x, y, z) {
    const t = Math.min(1, Math.max(0, (y - yBot) / (yTop - yBot)));
    if (t < 0.35) tmp.copy(och).lerp(och2, t / 0.35);
    else if (t < 0.6) tmp.copy(och2).lerp(jade, (t - 0.35) / 0.25);
    else tmp.copy(jade).lerp(azure, (t - 0.6) / 0.4);
    return [tmp.r, tmp.g, tmp.b];
  };
}
const peakCache = {};
function peakGeo(seed) {
  const k = seed % 12;
  if (peakCache[k]) return peakCache[k];
  const pts = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let r = Math.pow(1 - t, 1.35) * (1 + 0.12 * Math.sin(t * 11 + k));
    if (i === steps) r = 0;
    pts.push(new THREE.Vector2(Math.max(0, r), t));
  }
  const g = lumpy(new THREE.LatheGeometry(pts, 9), 0.16, 2.6, k + 1, true);
  peakCache[k] = g;
  return g;
}
export function peak(b, x, z, rad, ht, seed, y0) {
  y0 = y0 || 0;
  b.geo(peakGeo(seed), x, y0, z, '#ffffff', { sx: rad, sy: ht, sz: rad * (0.8 + (seed % 5) * 0.08), colorFn: peakColor(y0 + ht, y0), vari: 0.08, ry: seed });
}
function rockery(ctx) {
  const b = new Builder(ctx.seed * 13 + 3);
  const r = b.r;
  peak(b, -0.05, -0.05, 0.3, 1.2 + r() * 0.3, ctx.seed);
  peak(b, 0.2, 0.15, 0.22, 0.7 + r() * 0.2, ctx.seed + 3);
  peak(b, -0.22, 0.2, 0.18, 0.5 + r() * 0.2, ctx.seed + 7);
  b.sph(0.26, 0.05, -0.2, 0.12, 0.08, 0.1, '#ffffff', { kind: K.GRASS, vari: 0.2 });
  b.sph(-0.05, 1.05, 0.1, 0.07, 0.03, 0.06, '#ffffff', { kind: K.PINE, vari: 0.2 });
  return b;
}

// ---------- 废墟 / 脚手架 ----------
function ruin(ctx) {
  const b = new Builder(ctx.seed + 101);
  const r = b.r;
  b.cyl(0, 0, 0, 0.44, 0.46, 0.015, 12, '#6f665c');
  if (ctx.small) {
    b.cyl(0, 0, 0, 0.05, 0.07, 0.14, 6, '#3c2f27');
    for (let i = 0; i < 3; i++) b.box((r() - 0.5) * 0.5, 0.01, (r() - 0.5) * 0.5, 0.2, 0.035, 0.035, '#3a302a', { ry: r() * 3 });
    return b;
  }
  for (let i = 0; i < 9; i++) {
    const s = 0.06 + r() * 0.12;
    b.box((r() - 0.5) * 0.7, 0.01, (r() - 0.5) * 0.7, s, s * 0.6, s * 0.8, [STONE, '#ece4d2', '#4a4a46', '#7b7166'][i % 4], { ry: r() * 3, rx: (r() - 0.5) * 0.5 });
  }
  for (let i = 0; i < 3; i++) b.box((r() - 0.5) * 0.5, 0.03, (r() - 0.5) * 0.5, 0.55, 0.04, 0.04, '#3a302a', { ry: r() * 3, rz: (r() - 0.5) * 0.6 });
  b.box(-0.22, 0, -0.2, 0.36, 0.22 + r() * 0.2, 0.1, WALL);
  b.box(-0.22, 0, -0.2, 0.364, 0.08, 0.104, '#55504a');
  b.box(0.2, 0, 0.18, 0.1, 0.18 + r() * 0.15, 0.3, '#e8e0cc');
  return b;
}
function scaffold(ctx) {
  const b = new Builder(ctx.seed + 111);
  const h = Math.max(0.5, Math.min(2.2, ctx.h * 0.85));
  b.box(0, 0, 0, 0.8, h * 0.45, 0.8, '#efe7d4');
  for (const sx of [-0.42, 0.42]) for (const sz of [-0.42, 0.42]) b.cyl(sx, 0, sz, 0.016, 0.016, h, 5, '#c9ad6e');
  for (const yy of [h * 0.4, h * 0.8]) {
    for (const s of [-0.42, 0.42]) {
      b.beam(V(-0.44, yy, s), V(0.44, yy, s), 0.02, '#b89c5f');
      b.beam(V(s, yy, -0.44), V(s, yy, 0.44), 0.02, '#b89c5f');
    }
    b.box(0, yy, 0.42, 0.8, 0.02, 0.1, '#a57c50');
  }
  b.beam(V(-0.42, 0, 0.42), V(0.42, h * 0.8, 0.42), 0.015, '#b89c5f');
  return b;
}

export const TYPES = {
  house: { name: '民居', on: 'land', fn: house, stack: 3, build: true },
  bamboo_house: { name: '竹屋', on: 'land', fn: bambooHouse, build: true },
  pavilion: { name: '亭', on: 'land', fn: pavilion, build: true, walk: true },
  tower: { name: '楼阁', on: 'land', fn: tower, build: true },
  pagoda: { name: '宝塔', on: 'land', fn: pagoda, build: true },
  wall: { name: '院墙', on: 'land', fn: wall, build: true },
  moongate: { name: '月洞门', on: 'land', fn: moongate, build: true, walk: true },
  balus: { name: '栏杆', on: 'land', fn: balustrade, build: true },
  stairs: { name: '台阶', on: 'land', fn: stairs, build: true, walk: true },
  bridge: { name: '桥', on: 'water', fn: bridge, build: true, walk: true },
  dock: { name: '码头', on: 'water', fn: dock, build: true, walk: true },
  wheel: { name: '水车', on: 'shore', fn: waterwheel, build: true },
  lantern: { name: '灯笼', on: 'land', fn: lanternPost, deco: true },
  slantern: { name: '石灯', on: 'land', fn: stoneLantern, deco: true },
  table: { name: '石桌', on: 'land', fn: stoneTable, deco: true },
  jar: { name: '水缸', on: 'land', fn: waterJar, deco: true },
  peach: { name: '桃树', on: 'land', fn: peach, tree: true },
  pine: { name: '松', on: 'land', fn: pine, tree: true },
  willow: { name: '柳', on: 'land', fn: willow, tree: true },
  bamboo: { name: '竹', on: 'land', fn: bamboo, tree: true },
  maple: { name: '红枫', on: 'land', fn: maple, tree: true },
  banana: { name: '芭蕉', on: 'land', fn: banana, tree: true },
  flowers: { name: '花丛', on: 'land', fn: flowers, tree: true },
  lotus: { name: '荷花', on: 'water', fn: lotus, tree: true },
  taihu: { name: '太湖石', on: 'land', fn: taihu, deco: true },
  rockery: { name: '假山', on: 'land', fn: rockery, deco: true },
};
export const RUIN = ruin, SCAFFOLD = scaffold;

const cache = new Map();
export function getProto(type, ctx, state) {
  const key = type + '|' + (state || '') + '|' + JSON.stringify(ctx);
  let p = cache.get(key);
  if (p) return p;
  let res;
  if (state === 'ruin') res = ruin(ctx);
  else if (state === 'build') res = scaffold(ctx);
  else res = TYPES[type].fn(ctx);
  let b = res, wheel = null;
  if (res.b) { b = res.b; wheel = res.wheel; }
  const geo = b.toGeometry();
  p = { geo, glows: b.glows, wheel, h: geo.boundingBox.max.y };
  cache.set(key, p);
  if (cache.size > 2500) { const k0 = cache.keys().next().value; cache.delete(k0); }
  return p;
}

// 船、人物等动态物件
export function boatGeo(seed) {
  const b = new Builder(seed);
  b.box(0, -0.04, 0, 0.62, 0.09, 0.2, '#6b4a34');
  b.box(0, 0.05, 0, 0.62, 0.025, 0.22, '#8a6344');
  for (const s of [-1, 1]) {
    b.box(s * 0.36, -0.03, 0, 0.18, 0.07, 0.16, '#6b4a34', { rz: s * 0.35 });
    b.box(s * 0.44, 0.03, 0, 0.1, 0.03, 0.1, '#8a6344', { rz: s * 0.5 });
  }
  const half = new THREE.CylinderGeometry(0.13, 0.13, 0.3, 10, 1, true, 0, Math.PI);
  b.geo(half, 0, 0.06, 0, '#2f3537', { rz: Math.PI / 2, ry: 0, rx: 0 });
  b.cyl(-0.33, 0.06, 0, 0.03, 0.035, 0.13, 6, '#4a6f8a');
  b.sph(-0.33, 0.21, 0, 0.03, 0.03, 0.03, '#f0d6bf', { det: 0 });
  b.cyl(-0.33, 0.215, 0, 0.0, 0.075, 0.04, 10, '#d8c38c');
  b.beam(V(-0.3, 0.05, 0.06), V(-0.12, 0.42, -0.02), 0.012, '#9c7a52');
  return b.toGeometry();
}

export function villagerGeos() {
  const body = new Builder(3);
  body.cyl(0, 0, 0, 0.035, 0.07, 0.17, 8, '#ffffff');
  body.cyl(0, 0.13, 0, 0.04, 0.04, 0.04, 8, '#ffffff');
  body.box(0, 0.125, 0, 0.13, 0.035, 0.05, '#ffffff');
  const head = new Builder(4);
  head.sph(0, 0.205, 0, 0.042, 0.045, 0.042, '#f1d7c0', { det: 1 });
  head.sph(0, 0.235, -0.012, 0.035, 0.022, 0.035, '#2a2624', { det: 1 });
  head.sph(0, 0.26, -0.015, 0.018, 0.018, 0.018, '#2a2624', { det: 0 });
  head.box(0, 0.165, 0, 0.05, 0.01, 0.05, '#efe8dc');
  const um = new Builder(5);
  um.cyl(0, 0.33, 0, 0.0, 0.13, 0.06, 12, '#ffffff');
  um.cyl(0, 0.13, 0.03, 0.005, 0.005, 0.22, 4, '#7a5a3a');
  return { body: body.toGeometry(), head: head.toGeometry(), umb: um.toGeometry() };
}

export function craneGeos() {
  const body = new Builder(8);
  body.sph(0, 0, 0, 0.07, 0.055, 0.16, '#fbfaf5', { det: 1 });
  body.beam(V(0, 0.02, 0.12), V(0, 0.07, 0.3), 0.025, '#fbfaf5');
  body.beam(V(0, 0.07, 0.3), V(0, 0.08, 0.38), 0.02, '#2b2b2b');
  body.sph(0, 0.09, 0.4, 0.03, 0.03, 0.035, '#fbfaf5', { det: 0 });
  body.sph(0, 0.115, 0.4, 0.015, 0.01, 0.015, '#d8402f', { det: 0 });
  body.beam(V(0, 0.08, 0.43), V(0, 0.07, 0.52), 0.012, '#c9a65d');
  body.beam(V(0, -0.02, -0.12), V(0, -0.03, -0.36), 0.01, '#2b2b2b');
  body.box(0, -0.02, -0.18, 0.08, 0.03, 0.08, '#2b2b2b');
  const wing = new Builder(9);
  wing.box(0.17, -0.01, 0, 0.34, 0.015, 0.13, '#fbfaf5');
  wing.box(0.38, -0.01, -0.01, 0.12, 0.012, 0.11, '#2b2b2b');
  return { body: body.toGeometry(), wing: wing.toGeometry() };
}
