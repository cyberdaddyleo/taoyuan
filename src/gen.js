// 一键造园：程序化生成一座桃源园林
import { N } from './world.js';
import { DX, DZ } from './models.js';
import { rng, noise2 } from './geo.js';

export function generate(world, seed, blank) {
  const R = rng(seed * 9973 + 17);
  const H = new Uint8Array(N * N), G = new Uint8Array(N * N);
  const objs = new Map();
  const id = (i, j) => j * N + i;
  const inb = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
  const h = (i, j) => (inb(i, j) ? H[id(i, j)] : 0);
  const c = (N - 1) / 2;
  const so = R() * 100;
  // 岛形
  const baseR = 12.4 + R() * 0.8;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = i - c, dz = j - c, a = Math.atan2(dz, dx), d = Math.hypot(dx, dz * 1.05);
    const rr = baseR + (noise2(Math.cos(a) * 1.6 + so, Math.sin(a) * 1.6 + so) - 0.5) * 5.5 + (noise2(i * 0.3 + so, j * 0.3) - 0.5) * 2;
    if (d < rr && i >= 2 && j >= 2 && i < N - 2 && j < N - 2) H[id(i, j)] = 1;
  }
  for (let pass = 0; pass < 2; pass++) {
    const nh = H.slice();
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      let n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && h(i + di, j + dj)) n++;
      if (n >= 6) nh[id(i, j)] = 1; else if (n <= 2) nh[id(i, j)] = 0;
    }
    H.set(nh);
  }
  // 离岸距离
  const distW = () => {
    const D = new Int16Array(N * N).fill(99);
    const q = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (!H[id(i, j)]) { D[id(i, j)] = 0; q.push([i, j]); }
    while (q.length) {
      const [i, j] = q.shift();
      for (let d = 0; d < 4; d++) {
        const a = i + DX[d], b = j + DZ[d];
        if (inb(a, b) && D[id(a, b)] > D[id(i, j)] + 1) { D[id(a, b)] = D[id(i, j)] + 1; q.push([a, b]); }
      }
    }
    return D;
  };
  let D = distW();
  const ci = Math.round(c), cj = Math.round(c);
  // 海岸沙洲
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (H[id(i, j)] && D[id(i, j)] === 1 && R() < 0.7) G[id(i, j)] = 2;
  if (blank) {
    world.restore({ H: Array.from(H), G: Array.from(G), objs: [] });
    return [];
  }
  // 台地（靠后，避免遮挡）
  const plateau = (i0, j0, i1, j1, lv, minD) => {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (inb(i, j) && H[id(i, j)] && D[id(i, j)] >= minD) H[id(i, j)] = Math.max(H[id(i, j)], lv);
  };
  const ax = Math.round(R() * 2), az = Math.round(R() * 2);
  const A = [ci - 9 + ax, cj - 9 + az, ci - 1 + ax, cj - 3 + az];
  plateau(A[0], A[1], A[2], A[3], 2, 2);
  const B = [A[0] + 2, A[1] + 1, A[0] + 5, A[1] + 4];
  plateau(B[0], B[1], B[2], B[3], 3, 3);
  const Cc = [ci + 2, cj - 9 + az, ci + 7, cj - 4 + az];
  plateau(Cc[0], Cc[1], Cc[2], Cc[3], 2, 2);
  // 池塘
  const pond = (i0, j0, w, hh) => {
    const out = [];
    for (let j = j0; j < j0 + hh; j++) for (let i = i0; i < i0 + w; i++) {
      if (!inb(i, j) || H[id(i, j)] !== 1 || D[id(i, j)] < 2) continue;
      const corner = (i === i0 || i === i0 + w - 1) && (j === j0 || j === j0 + hh - 1);
      if (corner && R() < 0.7) continue;
      H[id(i, j)] = 0; out.push([i, j]);
    }
    return out;
  };
  const P1 = [ci + 1, cj + 2, 4, 4];
  const pond1 = pond(P1[0], P1[1], P1[2], P1[3]);
  const P2 = [ci - 8, cj + 2, 4, 3];
  const pond2 = pond(P2[0], P2[1], P2[2], P2[3]);
  // 溪流：从池塘1 向东入海
  const sj = P1[1] + 1;
  for (let i = P1[0] + P1[2]; i < N; i++) { if (!H[id(i, sj)]) break; H[id(i, sj)] = 0; }
  D = distW();

  const put = (type, i, j, o) => {
    if (!inb(i, j) || objs.has(id(i, j))) return false;
    objs.set(id(i, j), Object.assign({ type, i, j, rot: 0, floors: 1, seed: Math.floor(R() * 100000) }, o || {}));
    return true;
  };
  const free = (i, j) => inb(i, j) && H[id(i, j)] > 0 && !objs.has(id(i, j)) && G[id(i, j)] !== 1;
  // 道路
  const pathTile = (i, j) => {
    if (!inb(i, j)) return;
    if (H[id(i, j)] > 0) { G[id(i, j)] = 1; return; }
    if (!objs.has(id(i, j))) put('bridge', i, j);
  };
  const line = (i0, j0, i1, j1) => {
    const pts = [];
    const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0));
    for (let k = 0; k <= n; k++) pts.push([Math.round(i0 + (i1 - i0) * k / n), Math.round(j0 + (j1 - j0) * k / n)]);
    // 裁掉两端海水
    let s = 0, e = pts.length - 1;
    while (s < pts.length && !H[id(pts[s][0], pts[s][1])]) s++;
    while (e > s && !H[id(pts[e][0], pts[e][1])]) e--;
    const seg = pts.slice(s, e + 1);
    for (let k = 0; k < seg.length; k++) {
      const [i, j] = seg[k];
      pathTile(i, j);
      if (k > 0) {
        const [pi, pj] = seg[k - 1];
        const a = H[id(pi, pj)], b = H[id(i, j)];
        if (a > 0 && b > 0 && a !== b) {
          const lo = a < b ? [pi, pj] : [i, j];
          const prevObj = objs.get(id(lo[0], lo[1]));
          if (!prevObj) put('stairs', lo[0], lo[1]);
        }
      }
    }
    return seg;
  };
  const row = cj + Math.round(R() * 2) - 1;
  const col = ci - 1 + Math.round(R() * 2);
  const mainRow = line(0, row, N - 1, row);
  const mainCol = line(col, 0, col, N - 1);
  const backRow = line(A[0], A[1] + 2, Cc[2], A[1] + 2);
  line(B[0] - 1, B[1] - 1, B[0] - 1, A[3] + 1);
  line(Cc[0] + 2, Cc[3] + 1, Cc[0] + 2, row);
  // 池塘环路
  line(P2[0] - 1, P2[1] - 1, P2[0] + P2[2], P2[1] - 1);
  // 码头
  const dockAt = (seg, dir) => {
    if (!seg.length) return;
    const end = dir > 0 ? seg[seg.length - 1] : seg[0];
    const prev = dir > 0 ? seg[seg.length - 2] : seg[1];
    if (!prev) return;
    const di = end[0] - prev[0], dj = end[1] - prev[1];
    for (let k = 1; k <= 2; k++) { const a = end[0] + di * k, b = end[1] + dj * k; if (inb(a, b) && !H[id(a, b)]) put('dock', a, b); }
  };
  dockAt(mainRow, 1); dockAt(mainRow, -1); dockAt(mainCol, 1);

  // 院落：带院墙、月洞门
  const court = (i0, j0, i1, j1, inside) => {
    let gateDone = false, gates = 0;
    const per = [];
    for (let i = i0; i <= i1; i++) { per.push([i, j0, 1]); per.push([i, j1, 1]); }
    for (let j = j0 + 1; j < j1; j++) { per.push([i0, j, 0]); per.push([i1, j, 0]); }
    for (const [i, j, horiz] of per) {
      if (!inb(i, j) || !H[id(i, j)]) continue;
      if (G[id(i, j)] === 1) {
        const ex = objs.get(id(i, j));
        if (ex) continue;
        // 只有垂直穿过院墙的路才开月洞门
        const along = horiz ? (G[id(Math.min(N - 1, i + 1), j)] === 1 || G[id(Math.max(0, i - 1), j)] === 1) : (G[id(i, Math.min(N - 1, j + 1))] === 1 || G[id(i, Math.max(0, j - 1))] === 1);
        if (!along && gates < 2) { put('moongate', i, j); gateDone = true; gates++; }
        continue;
      }
      if (!objs.has(id(i, j))) put('wall', i, j);
    }
    if (!gateDone) {
      const mi = Math.round((i0 + i1) / 2);
      const k = objs.get(id(mi, j1));
      if (k && k.type === 'wall') { objs.delete(id(mi, j1)); put('moongate', mi, j1); G[id(mi, j1)] = 1; if (inb(mi, j1 + 1) && H[id(mi, j1 + 1)]) G[id(mi, j1 + 1)] = 1; }
    }
    if (inside) inside(i0 + 1, j0 + 1, i1 - 1, j1 - 1);
  };
  // 东侧台地院落
  court(Cc[0], Cc[1], Cc[2], Cc[3], (a, b, c2, d) => {
    const mi = Math.round((a + c2) / 2), mj = Math.round((b + d) / 2);
    if (free(mi, mj)) put('tower', mi, mj, { rot: 1 });
    if (free(a, b)) put('rockery', a, b);
    if (free(c2, b)) put('bamboo', c2, b);
    if (free(a, d)) put('table', a, d);
    if (free(c2, d)) put('peach', c2, d);
    for (let j = b; j <= d; j++) for (let i = a; i <= c2; i++) if (free(i, j) && R() < 0.35) put(R() < 0.5 ? 'flowers' : (R() < 0.5 ? 'jar' : 'taihu'), i, j);
  });
  // 池塘院落
  court(P2[0] - 2, P2[1] - 2, P2[0] + P2[2] + 1, P2[1] + P2[3] + 1, null);
  // 主轴两侧民居
  const housesAlong = (seg, horiz) => {
    let k = 1;
    while (k < seg.length - 1) {
      if (R() < 0.45) { k += 1 + Math.floor(R() * 2); continue; }
      const len = 2 + Math.floor(R() * 3);
      const fl = R() < 0.3 ? 2 : 1;
      for (const sd of [-1, 1]) {
        if (R() < 0.35) continue;
        for (let t = 0; t < len && k + t < seg.length; t++) {
          const [i, j] = seg[k + t];
          const a = horiz ? i : i + sd, b = horiz ? j + sd : j;
          if (free(a, b) && D[id(a, b)] >= 2) put('house', a, b, { floors: fl, rot: horiz ? 0 : 1 });
        }
      }
      k += len + 1 + Math.floor(R() * 2);
    }
  };
  housesAlong(mainRow, true);
  housesAlong(mainCol, false);
  housesAlong(backRow, true);
  // 宝塔、楼阁、亭
  const bc = [Math.round((B[0] + B[2]) / 2), Math.round((B[1] + B[3]) / 2)];
  const pagodaSpot = [[bc[0], bc[1]], [bc[0] + 1, bc[1]], [bc[0], bc[1] + 1], [bc[0] - 1, bc[1]]].find((p) => free(p[0], p[1]) && H[id(p[0], p[1])] >= 3);
  if (pagodaSpot) put('pagoda', pagodaSpot[0], pagodaSpot[1]);
  for (const p of [[A[2], A[3]], [A[0], A[3]], [A[2] - 1, A[3]]]) if (free(p[0], p[1]) && H[id(p[0], p[1])] === 2) { put('tower', p[0], p[1]); break; }
  const pondSide = (pd) => {
    const cand = [];
    for (const [i, j] of pd) for (let d = 0; d < 4; d++) { const a = i + DX[d], b = j + DZ[d]; if (free(a, b)) cand.push([a, b]); }
    return cand;
  };
  let pv = 0;
  for (const pd of [pond1, pond2]) {
    const cand = pondSide(pd);
    if (!cand.length) continue;
    const p = cand[Math.floor(R() * cand.length)];
    put('pavilion', p[0], p[1], { rot: pv++ === 0 ? 0 : 2 });
  }
  // 台地上的亭
  for (let tries = 0; tries < 30; tries++) {
    const i = A[0] + Math.floor(R() * (A[2] - A[0] + 1)), j = A[1] + Math.floor(R() * (A[3] - A[1] + 1));
    if (free(i, j) && H[id(i, j)] === 2) { put('pavilion', i, j, { rot: 1 }); break; }
  }
  // 竹屋 靠海
  for (let tries = 0; tries < 60; tries++) {
    const i = Math.floor(R() * N), j = Math.floor(R() * N);
    if (free(i, j) && D[id(i, j)] === 2 && H[id(i, j)] === 1 && i + j > N) { put('bamboo_house', i, j, { rot: R() < 0.5 ? 0 : 1 }); break; }
  }
  // 水车
  for (let i = P1[0] + P1[2]; i < N; i++) {
    for (const sd of [-1, 1]) {
      const j = sj + sd;
      if (free(i, j) && R() < 0.5) { put('wheel', i, j); i = N; break; }
    }
  }
  // 台地边缘栏杆
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const hh = H[id(i, j)];
    if (hh < 2 || !free(i, j)) continue;
    let edge = false;
    for (let d = 0; d < 4; d++) { const nh = h(i + DX[d], j + DZ[d]); if (nh < hh && nh > 0) edge = true; }
    if (edge && R() < 0.8) put('balus', i, j);
  }
  // 路灯
  const all = [mainRow, mainCol, backRow];
  for (const seg of all) {
    for (let k = 2; k < seg.length; k += 3 + Math.floor(R() * 2)) {
      const [i, j] = seg[k];
      const opts = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]].filter((p) => free(p[0], p[1]));
      if (opts.length) { const p = opts[Math.floor(R() * opts.length)]; put(R() < 0.6 ? 'lantern' : 'slantern', p[0], p[1], { rot: R() < 0.5 ? 0 : 1 }); }
    }
  }
  // 荷花
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (H[id(i, j)] || objs.has(id(i, j))) continue;
    if (D[id(i, j)] !== 0) continue;
    let land = 0;
    for (let d = 0; d < 4; d++) if (h(i + DX[d], j + DZ[d])) land++;
    const inland = pond1.some((p) => p[0] === i && p[1] === j) || pond2.some((p) => p[0] === i && p[1] === j);
    if ((inland && R() < 0.6) || (!inland && land >= 2 && R() < 0.3)) put('lotus', i, j);
  }
  // 草木
  const nearWater = (i, j) => { for (let d = 0; d < 4; d++) if (inb(i + DX[d], j + DZ[d]) && !h(i + DX[d], j + DZ[d])) return true; return false; };
  const nearHouse = (i, j) => { for (let d = 0; d < 4; d++) { const o = objs.get(id(i + DX[d], j + DZ[d])); if (o && (o.type === 'house' || o.type === 'wall')) return true; } return false; };
  const pick = (list) => { let t = 0; for (const x of list) t += x[1]; let r = R() * t; for (const x of list) { r -= x[1]; if (r <= 0) return x[0]; } return null; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (!free(i, j)) continue;
    const hh = H[id(i, j)];
    const sand = G[id(i, j)] === 2;
    let t;
    if (sand) t = pick([['pine', 0.12], ['taihu', 0.05], ['flowers', 0.05], [null, 0.78]]);
    else if (nearWater(i, j) && D[id(i, j)] > 0) t = pick([['willow', 0.3], ['taihu', 0.15], ['flowers', 0.12], ['peach', 0.12], [null, 0.31]]);
    else if (hh >= 2) t = pick([['pine', 0.22], ['peach', 0.18], ['bamboo', 0.12], ['maple', 0.1], ['flowers', 0.1], ['rockery', 0.03], [null, 0.25]]);
    else if (nearHouse(i, j)) t = pick([['bamboo', 0.25], ['peach', 0.22], ['banana', 0.12], ['jar', 0.06], ['flowers', 0.1], [null, 0.25]]);
    else t = pick([['peach', 0.32], ['bamboo', 0.08], ['maple', 0.07], ['flowers', 0.14], ['pine', 0.05], ['rockery', 0.02], ['taihu', 0.03], [null, 0.29]]);
    if (t) put(t, i, j);
  }
  world.restore({ H: Array.from(H), G: Array.from(G), objs: [] });
  // 排序：建筑在前，草木在后
  const order = { bridge: 0, stairs: 0, dock: 0, wall: 1, moongate: 1, house: 2, bamboo_house: 2, tower: 3, pagoda: 3, pavilion: 3, wheel: 3, balus: 4, lantern: 5, slantern: 5 };
  const list = Array.from(objs.values());
  list.sort((a, b) => ((order[a.type] !== undefined ? order[a.type] : 6) - (order[b.type] !== undefined ? order[b.type] : 6)) || (a.i + a.j - b.i - b.j));
  return list;
}
