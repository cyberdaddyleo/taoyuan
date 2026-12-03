// 材质、水面、浮岛底座、云山、工笔描边后期
import * as THREE from 'three';
import { Builder, rng } from './geo.js';
import { peak } from './models.js';

export const U = {
  uTime: { value: 0 },
  uSnow: { value: 0 },
  uNight: { value: 0 },
  uWind: { value: 1 },
  uSeason: { value: [] },
  uRain: { value: 0 },
};
for (let i = 0; i < 8; i++) U.uSeason.value.push(new THREE.Color('#7fbf7a'));

export const SEASONS = [
  // 春
  { name: '春', c: ['#000', '#8fcf7c', '#3f7f6a', '#f4a6b9', '#b5dd7c', '#6fae6a', '#a9d47e', '#9fd27c'], snow: 0, grass: '#a9d47e' },
  // 夏
  { name: '夏', c: ['#000', '#5ea865', '#3a7563', '#71b070', '#86c07a', '#5fa661', '#8cc472', '#6aa860'], snow: 0 },
  // 秋
  { name: '秋', c: ['#000', '#ddb04a', '#3f7563', '#e0954f', '#d6c463', '#7aa760', '#c7b764', '#dd5a3c'], snow: 0 },
  // 冬
  { name: '冬', c: ['#000', '#a8998a', '#3c6c60', '#c2a6a6', '#aca58c', '#6f9f73', '#c9ccbd', '#9b7c6f'], snow: 0.9 },
];

export function makeMainMat(opts) {
  const m = new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true, side: THREE.DoubleSide }, opts || {}));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uSnow = U.uSnow; sh.uniforms.uNight = U.uNight;
    sh.uniforms.uWind = U.uWind; sh.uniforms.uSeason = U.uSeason;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vKind;\nvarying vec3 vWN;\nuniform float uTime;\nuniform float uWind;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vKind = aKind;',
        'vWN = normalize(mat3(modelMatrix) * objectNormal);',
        'float swayK = fract(aKind + 0.0005);',
        'if (swayK > 0.02) {',
        '  vec4 wp0 = modelMatrix * vec4(transformed, 1.0);',
        '  float ph = wp0.x * 0.7 + wp0.z * 0.9;',
        '  transformed.x += sin(uTime * 1.6 + ph) * swayK * 0.05 * uWind;',
        '  transformed.z += cos(uTime * 1.25 + ph * 1.3) * swayK * 0.04 * uWind;',
        '}',
      ].join('\n'));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind;\nvarying vec3 vWN;\nuniform float uSnow;\nuniform float uNight;\nuniform vec3 uSeason[8];')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'float kind = floor(vKind + 0.0005);',
        'if (kind > 0.5 && kind < 7.5) { diffuseColor.rgb = uSeason[int(kind)] * vColor.rgb; }',
        'float upk = clamp((vWN.y - 0.5) / 0.35, 0.0, 1.0);',
        'float snowAmt = upk * uSnow * ((kind > 7.5) ? 0.0 : 1.0);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.96, 0.99), snowAmt);',
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'if (kind > 7.5 && kind < 8.5) { totalEmissiveRadiance += vec3(1.0, 0.74, 0.38) * uNight * 1.7; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0,0.8,0.45), uNight*0.6); }',
        'if (kind > 8.5 && kind < 9.5) { totalEmissiveRadiance += vec3(1.0, 0.42, 0.24) * (0.12 + uNight * 1.25); }',
      ].join('\n'));
  };
  m.customProgramCacheKey = () => 'taoyuanMain' + (opts && opts.transparent ? 't' : '');
  return m;
}

export function setSeason(si) {
  const s = SEASONS[si];
  for (let i = 0; i < 8; i++) U.uSeason.value[i].set(s.c[i]);
}

// ---------- 水面 ----------
export function makeWaterMat(shoreTex, half) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight, uSnow: U.uSnow, uRain: U.uRain, uShore: { value: shoreTex }, uHalf: { value: half } },
    vertexShader: [
      'varying vec3 vW;',
      'void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime; uniform float uNight; uniform float uSnow; uniform float uRain; uniform sampler2D uShore; uniform float uHalf;',
      'varying vec3 vW;',
      'float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
      'float n2(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }',
      'void main(){',
      '  vec2 uv = (vW.xz + uHalf) / (2.0*uHalf);',
      '  float d = texture2D(uShore, uv).r;',
      '  vec3 shallow = vec3(0.74,0.91,0.86);',
      '  vec3 deep = vec3(0.53,0.80,0.80);',
      '  vec3 c = mix(shallow, deep, smoothstep(0.05, 0.9, d));',
      '  float m = n2(vW.xz*0.16 + uTime*0.01);',
      '  c *= 0.97 + m*0.06;',
      '  float n = n2(vW.xz*0.55 + vec2(uTime*0.05, uTime*0.03));',
      '  float n3 = n2(vW.xz*1.7 - vec2(uTime*0.08, 0.0));',
      '  float patchy = smoothstep(0.42, 0.78, n2(vW.xz*0.13 + vec2(uTime*0.015, -uTime*0.01)));',
      '  float L = sin((vW.x*0.9 + vW.z*0.5)*3.0 + n*6.0 + n3*1.4 - uTime*0.7);',
      '  float rip = smoothstep(0.962, 0.993, L) * patchy * smoothstep(0.15, 0.4, d);',
      '  c = mix(c, vec3(0.94,0.985,0.965), rip*0.42);',
      '  float wob = sin(uTime*1.4 + vW.x*2.7 + vW.z*2.1)*0.012 + (n3-0.5)*0.03;',
      '  float foam = 1.0 - smoothstep(0.07, 0.115, d + wob);',
      '  float foam2 = (1.0 - smoothstep(0.0, 0.018, abs(d - 0.2 + wob*1.5))) * 0.45;',
      '  c = mix(c, vec3(0.97,0.99,0.97), clamp(foam*0.7 + foam2*0.45, 0.0, 1.0));',
      '  c = mix(c, vec3(0.82,0.9,0.92), uSnow*0.35);',
      '  if (uRain > 0.01) {',
      '    c = mix(c, c*vec3(0.88,0.93,0.97), uRain*0.4);',
      '    for (int q = 0; q < 2; q++) {',
      '      vec2 g = vW.xz*2.2 + float(q)*7.31; vec2 id = floor(g); vec2 f = fract(g) - 0.5;',
      '      f -= (vec2(h2(id+1.3), h2(id+2.7)) - 0.5)*0.5;',
      '      float ph = fract(uTime*0.9 + h2(id));',
      '      float ring = (1.0 - smoothstep(0.0, 0.035, abs(length(f) - ph*0.42))) * (1.0 - ph);',
      '      c = mix(c, vec3(0.93,0.98,0.97), ring*uRain*0.55);',
      '    }',
      '  }',
      '  vec3 night = c * vec3(0.3,0.42,0.68) + vec3(0.02,0.04,0.1);',
      '  c = mix(c, night, uNight);',
      '  gl_FragColor = vec4(c, 1.0);',
      '}',
    ].join('\n'),
  });
}

// 圆角矩形
function rrPts(half, rad, seg) {
  const pts = [];
  const cs = [[half - rad, half - rad, 0], [-(half - rad), half - rad, Math.PI / 2], [-(half - rad), -(half - rad), Math.PI], [half - rad, -(half - rad), Math.PI * 1.5]];
  for (const c of cs) for (let i = 0; i <= seg; i++) {
    const a = c[2] + i / seg * Math.PI / 2;
    pts.push([c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad]);
  }
  return pts;
}

export function makeBoard(half, waterY, mainMat) {
  const g = new THREE.Group();
  // 水面
  const shape = new THREE.Shape();
  const pts = rrPts(half, 2.2, 8);
  shape.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts) shape.lineTo(p[0], p[1]);
  const wgeo = new THREE.ShapeGeometry(shape, 1).rotateX(-Math.PI / 2);
  // 浮岛侧壁：地层
  const b = new Builder(5);
  const bands = [[waterY + 0.02, waterY - 0.08, '#e9e1cc'], [waterY - 0.08, -0.35, '#9fbfa8'], [-0.35, -0.75, '#c99b6a'], [-0.75, -1.05, '#b7865a'], [-1.05, -1.45, '#cfa577'], [-1.45, -1.75, '#a9774f']];
  const npt = pts.length;
  for (const bd of bands) {
    const col = new THREE.Color(bd[2]);
    for (let i = 0; i < npt; i++) {
      const p = pts[i], q = pts[(i + 1) % npt];
      const nx = (p[0] + q[0]) / 2, nz = (p[1] + q[1]) / 2;
      const nn = new THREE.Vector3(nx, 0, -nz);
      const k = Math.max(Math.abs(nx), Math.abs(nz));
      nn.set(Math.abs(nx) > half - 2.3 ? Math.sign(nx) : 0, 0, Math.abs(nz) > half - 2.3 ? -Math.sign(nz) : 0);
      const a = new THREE.Vector3(p[0], bd[0], -p[1]), b2 = new THREE.Vector3(q[0], bd[0], -q[1]);
      const c = new THREE.Vector3(q[0], bd[1], -q[1]), d = new THREE.Vector3(p[0], bd[1], -p[1]);
      const nrm = new THREE.Vector3((p[0] + q[0]) / 2, 0, -(p[1] + q[1]) / 2);
      nrm.set(nrm.x / half, 0, nrm.z / half).normalize();
      b.quad(a, d, c, b2, nrm, col, 0);
    }
  }
  // 底部收窄成浮岛
  const rnd = rng(77);
  const rings = [[-1.75, 1.0], [-2.6, 0.86], [-3.6, 0.62], [-4.5, 0.3]];
  let prev = pts.map((p) => [p[0], p[1]]);
  let prevY = -1.75;
  const jitter = pts.map(() => 0.85 + rnd() * 0.3);
  for (let r = 1; r < rings.length; r++) {
    const sc = rings[r][1], y = rings[r][0];
    const cur = pts.map((p, i) => [p[0] * sc * (1 + (jitter[(i * 3 + r) % npt] - 1) * 0.4), p[1] * sc * (1 + (jitter[(i * 7 + r) % npt] - 1) * 0.4)]);
    const col = new THREE.Color(r % 2 ? '#b5835a' : '#c99d6d');
    for (let i = 0; i < npt; i++) {
      const p = prev[i], q = prev[(i + 1) % npt], p2 = cur[i], q2 = cur[(i + 1) % npt];
      const a = new THREE.Vector3(p[0], prevY, -p[1]), b2 = new THREE.Vector3(q[0], prevY, -q[1]);
      const c = new THREE.Vector3(q2[0], y, -q2[1]), d = new THREE.Vector3(p2[0], y, -p2[1]);
      const nrm = new THREE.Vector3((p[0] + q[0]), -half * 0.6, -(p[1] + q[1])).normalize();
      b.quad(a, d, c, b2, nrm, col, 0);
    }
    prev = cur; prevY = y;
  }
  const sideGeo = b.toGeometry();
  const side = new THREE.Mesh(sideGeo, mainMat);
  side.receiveShadow = true;
  g.add(side);
  return { group: g, waterGeo: wgeo };
}

// ---------- 云 ----------
function cloudTexture(seed) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const x = cv.getContext('2d');
  const r = rng(seed);
  const circles = [];
  const n = 6 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    circles.push([40 + t * 176 + (r() - 0.5) * 16, 78 - Math.sin(t * Math.PI) * 26 + (r() - 0.5) * 10, 18 + Math.sin(t * Math.PI) * 22 + r() * 8]);
  }
  x.fillStyle = 'rgba(120,150,150,0.85)';
  for (const c of circles) { x.beginPath(); x.arc(c[0], c[1], c[2] + 2.2, 0, Math.PI * 2); x.fill(); }
  x.beginPath(); x.rect(34, 80, 190, 22); x.fillStyle = 'rgba(120,150,150,0.85)'; x.fill();
  const grd = x.createLinearGradient(0, 30, 0, 110);
  grd.addColorStop(0, '#fffdf7'); grd.addColorStop(1, '#e4ece8');
  x.fillStyle = grd;
  for (const c of circles) { x.beginPath(); x.arc(c[0], c[1], c[2], 0, Math.PI * 2); x.fill(); }
  x.fillRect(36, 80, 186, 20);
  const fade = x.createLinearGradient(0, 96, 0, 104);
  x.globalCompositeOperation = 'destination-out';
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = fade; x.fillRect(0, 96, 256, 32);
  const t = new THREE.CanvasTexture(cv);
  return t;
}

export function makeScenery(half) {
  const g = new THREE.Group();
  // 远山
  const b = new Builder(21);
  const r = rng(99);
  const spots = 14;
  for (let i = 0; i < spots; i++) {
    const a = i / spots * Math.PI * 2 + r() * 0.3;
    const rad = half + 3 + r() * 8;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const cnt = 1 + Math.floor(r() * 3);
    for (let k = 0; k < cnt; k++) {
      const ht = 4 + r() * 5;
      peak(b, x + (r() - 0.5) * 4, z + (r() - 0.5) * 4, 1.2 + r() * 1.6, ht, i * 10 + k, -9 - r() * 2);
    }
  }
  const mountains = new THREE.Mesh(b.toGeometry(), null);
  g.add(mountains);
  // 云
  const clouds = [];
  const texs = [cloudTexture(3), cloudTexture(8), cloudTexture(15)];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.SpriteMaterial({ map: texs[i % 3], transparent: true, depthWrite: false, opacity: 0.96 });
    const s = new THREE.Sprite(m);
    const a = i / 18 * Math.PI * 2 + r() * 0.2;
    const rad = half + 1.0 + r() * 6;
    const sc = 4 + r() * 5;
    s.scale.set(sc, sc * 0.5, 1);
    s.position.set(Math.cos(a) * rad, -3.2 - r() * 4.5, Math.sin(a) * rad);
    s.userData = { a, rad, sp: (r() - 0.5) * 0.01, y: s.position.y };
    clouds.push(s);
    g.add(s);
  }
  // 浮岛周边薄雾带
  return { group: g, mountains, clouds };
}

// ---------- 后期：工笔描边 + 宣纸 ----------
export function makePost() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 0.1 }, uFar: { value: 200 }, uOrtho: { value: 1 }, uNight: U.uNight, uTime: U.uTime,
      uPx: { value: 1 }, uFlash: { value: 0 }, uPaper: { value: new THREE.Color('#efe6d0') }, uInk: { value: 1 }, uIcon: { value: 0 }, uHaze: { value: 0 }, uWet: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform float uOrtho;',
      'uniform float uNight; uniform float uTime; uniform float uPx; uniform float uFlash; uniform vec3 uPaper; uniform float uInk; uniform float uIcon; uniform float uHaze; uniform float uWet;',
      'varying vec2 vUv;',
      'float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
      'float n2(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }',
      'float linD(vec2 uv){ float d = texture2D(tDepth, uv).x; if (uOrtho > 0.5) return uNear + d*(uFar-uNear); float z = d*2.0-1.0; return 2.0*uNear*uFar/(uFar+uNear - z*(uFar-uNear)); }',
      'float lum(vec3 c){ return dot(c, vec3(0.3,0.55,0.15)); }',
      'void main(){',
      '  vec2 px = uPx / uRes;',
      '  vec2 uv = vUv;',
      '  vec3 col = texture2D(tColor, uv).rgb;',
      '  float rawD = texture2D(tDepth, uv).x;',
      '  float dc = linD(uv);',
      '  float wob = n2(uv*uRes*0.02) - 0.5;',
      '  vec2 o = px * (1.0 + wob*0.6);',
      '  float dl = linD(uv - vec2(o.x,0.0)), dr = linD(uv + vec2(o.x,0.0)), du = linD(uv + vec2(0.0,o.y)), dd = linD(uv - vec2(0.0,o.y));',
      '  float lap = abs(dl + dr + du + dd - 4.0*dc);',
      '  float scl = uOrtho > 0.5 ? 1.0 : max(0.05, dc*0.035);',
      '  float dEdge = smoothstep(0.06*scl, 0.22*scl, lap);',
      '  vec3 cl = texture2D(tColor, uv - vec2(o.x,0.0)).rgb, cr = texture2D(tColor, uv + vec2(o.x,0.0)).rgb;',
      '  vec3 cu = texture2D(tColor, uv + vec2(0.0,o.y)).rgb, cd = texture2D(tColor, uv - vec2(0.0,o.y)).rgb;',
      '  float ce = abs(lum(cl)-lum(cr)) + abs(lum(cu)-lum(cd)) + 0.5*(length(cl-cr)+length(cu-cd));',
      '  float cEdge = smoothstep(0.13, 0.3, ce);',
      '  float edge = max(dEdge, cEdge*0.75) * uInk;',
      '  vec3 inkC = mix(col*0.42, vec3(0.17,0.22,0.21), 0.45);',
      '  inkC = mix(inkC, vec3(0.05,0.07,0.12), uNight*0.5);',
      '  col = mix(col, inkC, edge*0.82);',
      '  if (uIcon > 0.5) { float bgI = step(0.9999, rawD); gl_FragColor = vec4(col, max(1.0 - bgI, dEdge)); return; }',
      '  col = mix(col, col*vec3(0.82,0.95,1.22), uNight*0.55);',
      '  float lw = lum(col);',
      '  col = mix(col, vec3(lw), uWet*0.18) * (1.0 - uWet*0.05);',
      '  col = mix(col, col*vec3(0.93,0.97,1.04), uWet*0.5);',
      '  col = mix(col, mix(uPaper, vec3(0.94,0.95,0.93), 0.5), uHaze*0.3);',
      '  float lu = lum(col);',
      '  col = mix(vec3(lu), col, 0.94);',
      '  col *= vec3(1.02, 1.0, 0.97);',
      '  // 宣纸纹理',
      '  vec2 pp = uv*uRes/uPx;',
      '  float g1 = n2(pp*0.35); float g2 = n2(pp*0.08 + 3.0); float g3 = h2(floor(pp*0.7));',
      '  float fib = smoothstep(0.55, 0.9, n2(vec2(pp.x*0.02, pp.y*0.6))) * 0.5 + smoothstep(0.6, 0.95, n2(vec2(pp.x*0.5, pp.y*0.03)))*0.5;',
      '  float grain = (g1-0.5)*0.05 + (g2-0.5)*0.05 + (g3-0.5)*0.025 - fib*0.025;',
      '  col *= 1.0 + grain;',
      '  float bg = step(0.9999, rawD);',
      '  vec2 q = uv - 0.5; q.x *= uRes.x/uRes.y;',
      '  float vig = smoothstep(0.45, 1.05, length(q));',
      '  vec3 paper = mix(uPaper, uPaper*vec3(0.25,0.3,0.45), uNight);',
      '  col = mix(col, paper*0.93, vig*0.35);',
      '  col = mix(col, vec3(1.0,0.98,0.92), uFlash);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return { mat, scene, cam };
}

export const PSCALE = { value: 30 };
export const PPERSP = { value: 0 };
// 柔光点（灯笼光晕、萤火）
export function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,240,200,1)');
  g.addColorStop(0.25, 'rgba(255,200,120,0.55)');
  g.addColorStop(1, 'rgba(255,160,80,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
export function softTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

export function makePointsMat(tex, additive) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, uScale: PSCALE, uPersp: PPERSP, uNight: U.uNight, uAlpha: { value: 1 } },
    vertexShader: [
      'attribute float size; attribute vec4 rgba; varying vec4 vC; uniform float uScale; uniform float uPersp;',
      'void main(){ vC = rgba; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale * (uPersp > 0.5 ? 1.0 / max(0.1, -mv.z) : 1.0); gl_Position = projectionMatrix * mv; }',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D map; uniform float uAlpha; varying vec4 vC;',
      'void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb * t.rgb, t.a * vC.a * uAlpha); if (gl_FragColor.a < 0.01) discard; }',
    ].join('\n'),
    transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}
