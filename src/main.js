import './cm.js';
import * as THREE from 'three';
import { U, SEASONS, makeMainMat, setSeason, makeWaterMat, makeBoard, makeScenery, makePost, PSCALE, PPERSP } from './render.js';
import { World, N, HS, WATER_Y, HALF, MAXH } from './world.js';
import { TYPES, getProto, DX, DZ, boatGeo } from './models.js';
import { Life, FX, Rain, Mist } from './life.js';
import { generate } from './gen.js';
import { Audio } from './audio.js';

{
  const $ = (s) => document.querySelector(s);
  const canvas = $('#c');
  const isTouch = matchMedia('(pointer: coarse)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    $('#intro .lead').textContent = '你的浏览器暂不支持 WebGL，无法进入园子。';
    throw e;
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const DPR = Math.min(window.devicePixelRatio || 1, isTouch ? 1.6 : 2);

  const scene = new THREE.Scene();
  const mainMat = makeMainMat();
  const ghostMat = makeMainMat({ transparent: true, opacity: 0.55, depthWrite: false });

  // 灯光
  const hemi = new THREE.HemisphereLight('#fff6e6', '#a6c8b6', 2.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d6', 1.25);
  sun.position.set(-12, 24, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isTouch ? 1536 : 2048, isTouch ? 1536 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 80;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
  scene.add(sun); scene.add(sun.target);

  // 世界
  const world = new World(scene, mainMat);
  const board = makeBoard(HALF, WATER_Y, mainMat);
  scene.add(board.group);
  const water = new THREE.Mesh(board.waterGeo, makeWaterMat(world.shoreTex, HALF));
  water.position.y = WATER_Y;
  water.receiveShadow = false;
  scene.add(water);
  const scenery = makeScenery(HALF);
  scenery.mountains.material = mainMat;
  scene.add(scenery.group);

  const fx = new FX(scene);
  const overlay = new THREE.Scene();
  const rain = new Rain(overlay);
  const mist = new Mist(overlay, HALF);
  const life = new Life(scene, world, mainMat);
  const audio = new Audio();
  let seasonIdx = 0;
  setSeason(0);

  // ---------- 相机 ----------
  const ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 220);
  const persp = new THREE.PerspectiveCamera(52, 1, 0.05, 160);
  let activeCam = ortho;
  const cam = { tx: 0, ty: 0.8, tz: 0, azim: Math.PI / 4, elev: 0.66, view: 30 };
  const camT = Object.assign({}, cam);
  let shake = 0;
  function fitView() {
    const a = innerWidth / innerHeight;
    return a < 0.8 ? Math.min(56, 20.5 / a) : a < 1.2 ? 29 : 25;
  }
  function updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 9);
    for (const key of ['tx', 'ty', 'tz', 'view', 'elev']) cam[key] += (camT[key] - cam[key]) * k;
    let da = camT.azim - cam.azim;
    cam.azim += da * k;
    const a = innerWidth / innerHeight;
    const v = cam.view;
    ortho.left = -v * a / 2; ortho.right = v * a / 2; ortho.top = v / 2; ortho.bottom = -v / 2;
    ortho.updateProjectionMatrix();
    const d = 80;
    let sx = 0, sz = 0, sy = 0;
    if (shake > 0) { shake = Math.max(0, shake - dt); const s = Math.min(1, shake) * 0.35; sx = (Math.random() - 0.5) * s; sz = (Math.random() - 0.5) * s; sy = (Math.random() - 0.5) * s * 0.5; }
    ortho.position.set(cam.tx + sx + Math.sin(cam.azim) * Math.cos(cam.elev) * d, cam.ty + sy + Math.sin(cam.elev) * d, cam.tz + sz + Math.cos(cam.azim) * Math.cos(cam.elev) * d);
    ortho.lookAt(cam.tx + sx, cam.ty + sy, cam.tz + sz);
    ortho.near = 1; ortho.far = 180;
  }
  function clampTarget() {
    const lim = HALF + 2;
    camT.tx = Math.max(-lim, Math.min(lim, camT.tx));
    camT.tz = Math.max(-lim, Math.min(lim, camT.tz));
    camT.view = Math.max(5, Math.min(70, camT.view));
    camT.elev = Math.max(0.3, Math.min(1.3, camT.elev));
  }
  function worldPerPixel() { return camT.view / innerHeight; }
  // 直接操作（拖动/捏合）立即生效，不走缓动，手跟画面不脱节
  function syncCam(keys) { for (const k of keys || ['tx', 'tz', 'view', 'azim', 'elev']) cam[k] = camT[k]; }
  function pan(dx, dy, smooth) {
    const upp = worldPerPixel();
    const ca = Math.cos(camT.azim), sa = Math.sin(camT.azim);
    const ox = camT.tx, oz = camT.tz;
    camT.tx -= ca * dx * upp; camT.tz += sa * dx * upp;
    const f = upp / Math.max(0.3, Math.sin(camT.elev));
    camT.tx -= sa * dy * f; camT.tz -= ca * dy * f;
    clampTarget();
    if (!smooth) { cam.tx += camT.tx - ox; cam.tz += camT.tz - oz; }
  }
  const raycaster = new THREE.Raycaster();
  const tmpCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 180);
  function poseOrtho(c, st) {
    const a = innerWidth / innerHeight, v = st.view, d = 80;
    c.left = -v * a / 2; c.right = v * a / 2; c.top = v / 2; c.bottom = -v / 2;
    c.updateProjectionMatrix();
    c.position.set(st.tx + Math.sin(st.azim) * Math.cos(st.elev) * d, st.ty + Math.sin(st.elev) * d, st.tz + Math.cos(st.azim) * Math.cos(st.elev) * d);
    c.lookAt(st.tx, st.ty, st.tz);
    c.updateMatrixWorld(true);
  }
  function rayAt(cx, cy, c) {
    const ndc = new THREE.Vector2(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, c || ortho);
    return raycaster.ray;
  }
  function groundAtState(st, cx, cy) {
    poseOrtho(tmpCam, st);
    const ray = rayAt(cx, cy, tmpCam);
    const t = (st.ty - ray.origin.y) / ray.direction.y;
    return ray.origin.clone().addScaledVector(ray.direction, t);
  }
  function zoomAt(factor, cx, cy, immediate) {
    const before = groundAtState(camT, cx, cy);
    camT.view *= factor; clampTarget();
    const after = groundAtState(camT, cx, cy);
    camT.tx += before.x - after.x; camT.tz += before.z - after.z;
    clampTarget();
    if (immediate) syncCam(['tx', 'tz', 'view']);
  }
  function rotate(da, de, immediate) {
    camT.azim += da; camT.elev += de; clampTarget();
    if (immediate) syncCam(['azim', 'elev']);
  }

  // ---------- 渲染目标与后期 ----------
  let rt = null;
  const post = makePost();
  function makeRT(w, h) {
    const dt = new THREE.DepthTexture(w, h);
    dt.type = THREE.UnsignedIntType;
    return new THREE.WebGLRenderTarget(w, h, { samples: isTouch ? 2 : 4, depthTexture: dt, depthBuffer: true, type: THREE.UnsignedByteType });
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(DPR);
    renderer.setSize(w, h, false);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    if (rt) rt.dispose();
    rt = makeRT(Math.floor(w * DPR), Math.floor(h * DPR));
    post.mat.uniforms.tColor.value = rt.texture;
    post.mat.uniforms.tDepth.value = rt.depthTexture;
    post.mat.uniforms.uRes.value.set(Math.floor(w * DPR), Math.floor(h * DPR));
    post.mat.uniforms.uPx.value = 1;
    persp.aspect = w / h; persp.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', () => { resize(); });

  // ---------- 图标渲染 ----------
  const iconCache = {};
  function renderIcon(geo, extra, base) {
    const S = 112;
    const irt = makeRT(S, S);
    const out = new THREE.WebGLRenderTarget(S, S);
    const isc = new THREE.Scene();
    isc.add(new THREE.HemisphereLight('#fff6e6', '#a6c8b6', 2.4));
    const dl = new THREE.DirectionalLight('#fff0d6', 1.3); dl.position.set(-5, 10, 4); isc.add(dl);
    const m = new THREE.Mesh(geo, mainMat); isc.add(m);
    if (extra) isc.add(extra);
    if (base === 'land') { const b = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.14, 1.02).translate(0, -0.07, 0), new THREE.MeshLambertMaterial({ color: '#a9cf82' })); isc.add(b); }
    if (base === 'water') { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.05, 24).translate(0, -0.03, 0), new THREE.MeshLambertMaterial({ color: '#8fcfc5' })); isc.add(b); }
    const box = new THREE.Box3().setFromObject(isc);
    const size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    const ext = Math.max(size.x * 0.9, size.y, size.z * 0.9) * 0.62 + 0.05;
    const c = new THREE.OrthographicCamera(-ext, ext, ext, -ext, 0.1, 60);
    c.position.set(ctr.x + 10, ctr.y + 7.5, ctr.z + 10); c.lookAt(ctr);
    renderer.setRenderTarget(irt);
    renderer.setClearColor('#f3ecd9', 1);
    renderer.clear();
    renderer.render(isc, c);
    const u = post.mat.uniforms;
    const saved = [u.tColor.value, u.tDepth.value, u.uRes.value.clone(), u.uNear.value, u.uFar.value];
    u.tColor.value = irt.texture; u.tDepth.value = irt.depthTexture; u.uRes.value.set(S, S); u.uNear.value = 0.1; u.uFar.value = 60; u.uIcon.value = 1;
    renderer.setRenderTarget(out);
    renderer.render(post.scene, post.cam);
    const px = new Uint8Array(S * S * 4);
    renderer.readRenderTargetPixels(out, 0, 0, S, S, px);
    renderer.setRenderTarget(null);
    u.tColor.value = saved[0]; u.tDepth.value = saved[1]; u.uRes.value.copy(saved[2]); u.uNear.value = saved[3]; u.uFar.value = saved[4]; u.uIcon.value = 0;
    irt.dispose(); out.dispose();
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const x2 = cv.getContext('2d');
    const img = x2.createImageData(S, S);
    for (let y = 0; y < S; y++) img.data.set(px.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    x2.putImageData(img, 0, 0);
    return cv.toDataURL();
  }
  const ICON_CTX = {
    house: { seed: 2, rot: 0, floors: 1, conn: [0, 0, 0, 0], path: [0, 1, 0, 0] },
    wall: { seed: 0, rot: 0, conn: [1, 0, 1, 0] },
    moongate: { axisX: true, seed: 0, rot: 0 },
    balus: { seed: 0, rot: 0, conn: [1, 0, 1, 0], lower: [0, 0, 0, 0] },
    stairs: { up: 3, dh: 1, seed: 0, rot: 0 },
    bridge: { axisX: true, arched: true, deck: 0.2, seed: 0, rot: 0 },
    dock: { deck: 0.2, seed: 0, rot: 0 },
    wheel: { wd: 1, waterRel: -0.2, seed: 0, rot: 0 },
  };
  function iconFor(type) {
    if (iconCache[type]) return iconCache[type];
    let url;
    if (type === 'boat') url = renderIcon(boatGeo(3), null, 'water');
    else {
      const ctx = ICON_CTX[type] || { seed: type === 'flowers' ? 1 : 3, rot: 0 };
      const p = getProto(type, ctx, '');
      let extra = null;
      if (p.wheel) { extra = new THREE.Mesh(p.wheel.geo, mainMat); extra.position.set(0, p.wheel.cy, p.wheel.cz); }
      url = renderIcon(p.geo, extra, TYPES[type].on === 'water' ? 'water' : 'land');
    }
    iconCache[type] = url;
    return url;
  }

  // ---------- 工具定义 ----------
  const SVG = {
    raise: '<path d="M3 19h18M5 19c2-6 4-8 7-8s5 2 7 8"/><path d="M12 3v6M9 6l3-3 3 3"/>',
    dig: '<path d="M3 12h5c1 5 2 7 4 7s3-2 4-7h5"/><path d="M12 3v7M9 7l3 3 3-3"/>',
    level: '<path d="M3 17h18"/><path d="M5 13h14"/><path d="M4 8.5l3-2 3 2 4-2 3 2 3-2"/>',
    paving: '<rect x="3" y="5" width="8" height="6" rx="1"/><rect x="13" y="5" width="8" height="6" rx="1"/><rect x="6" y="13" width="8" height="6" rx="1"/><rect x="16" y="13" width="5" height="6" rx="1"/>',
    grass: '<path d="M3 19h18M5 19c0-3 1-6 3-8M9 19c0-4 0-7 1-10M13 19c0-3 1-6 4-8M17 19c0-3 1-5 3-6"/>',
    sand: '<path d="M3 17c3-2 6-2 9 0s6 2 9 0"/><circle cx="7" cy="9" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16" cy="10" r="1"/><circle cx="10" cy="12" r="1"/>',
    view: '<path d="M8 13V6.5a1.5 1.5 0 013 0V12M11 11V5a1.5 1.5 0 013 0v6M14 11V6.5a1.5 1.5 0 013 0V14c0 4-2.5 7-6 7-2.7 0-4.3-1.3-5.8-3.8L3.6 14.6a1.5 1.5 0 012.5-1.6L8 15"/>',
    demolish: '<path d="M14.5 3.5l6 6-2.5 2.5-6-6z"/><path d="M12 6l-9 9 3 3 9-9"/>',
    rotate: '<path d="M20 12a8 8 0 11-2.4-5.7"/><path d="M20 4v5h-5"/>',
    grow: '<path d="M12 21v-9"/><path d="M12 12c0-4 3-7 8-7 0 5-3 7-8 7z"/><path d="M12 14c0-3-2-5-7-5 0 4 3 5 7 5z"/>',
    genesis: '<path d="M2 20l6-9 4 5 3-4 7 8z"/><path d="M18 3v4M16 5h4"/>',
    fly: '<path d="M3 15h18l-3 4H6z"/><path d="M12 15V4l6 8h-6"/>',
    shot: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/>',
    meteor: '<circle cx="15.5" cy="15.5" r="4.5"/><path d="M3 3l8.5 8.5M8 3l5 5M3 8l5 5"/>',
    thunder: '<path d="M13 2L5 14h6l-2 8 9-12h-6z"/>',
    quake: '<path d="M2 12h3l2-5 3 11 3-14 3 10 2-2h4"/>',
  };
  const T = (id, name, kind, hint, extra) => Object.assign({ id, name, kind, hint }, extra || {});
  const TOOLS = {};
  const add = (t) => { TOOLS[t.id] = t; return t.id; };
  const TABS = [
    { id: 'build', name: '营造', items: [
      add(T('house', '民居', 'place', '点按建房，相邻会连成街巷；在民居上再点可加盖一层')),
      add(T('bamboo_house', '竹屋', 'place', '竹篱小屋，再点可转向')),
      add(T('pavilion', '亭', 'place', '临水筑亭；在亭上再点可换样式（方亭 / 六角 / 青瓦 / 黛瓦）')),
      add(T('tower', '楼阁', 'place', '两层楼阁，凭栏远眺')),
      add(T('pagoda', '宝塔', 'place', '宝塔宜置高处，镇住一园风水')),
      add(T('wall', '院墙', 'place', '拖动画院墙，转角自动相接')),
      add(T('moongate', '月洞门', 'place', '放在两段院墙之间，开一扇月洞门')),
      add(T('balus', '栏杆', 'place', '汉白玉栏杆，沿台地边缘拖动会自动靠边')),
      add(T('stairs', '台阶', 'place', '放在高台下方，台阶自动朝高处铺')),
      add(T('bridge', '桥', 'place', '放在水上；单格两岸相接成拱桥，连续铺成平桥')),
      add(T('dock', '码头', 'place', '临水木码头，乡民可走上去看船')),
      add(T('wheel', '水车', 'place', '水车要贴着水边放，会自己转')),
    ] },
    { id: 'ground', name: '地貌', items: [
      add(T('raise', '堆山', 'terrain', '堆土成山：拖动连续抬高，配合笔刷可一次堆一片')),
      add(T('dig', '挖池', 'terrain', '挖地：挖到最低就成了水面')),
      add(T('level', '平整', 'terrain', '以落笔处的高度为准，拖过的地方都整平')),
      add(T('paving', '石径', 'paint', '铺石板路，乡民会沿路散步')),
      add(T('grass', '草地', 'paint', '还原成草地')),
      add(T('sand', '沙洲', 'paint', '铺成沙地')),
    ] },
    { id: 'nature', name: '草木', items: [
      add(T('peach', '桃树', 'place', '桃花开满园；笔刷调大可成片种')),
      add(T('pine', '松', 'place', '迎客松，宜在高处')),
      add(T('willow', '柳', 'place', '垂柳依水')),
      add(T('bamboo', '竹', 'place', '一丛修竹')),
      add(T('maple', '红枫', 'place', '秋天会红透')),
      add(T('banana', '芭蕉', 'place', '窗前芭蕉')),
      add(T('flowers', '花丛', 'place', '点缀花丛，春夏有蝴蝶')),
      add(T('lotus', '荷花', 'place', '种在水面上，会招来锦鲤')),
      add(T('taihu', '太湖石', 'place', '瘦漏透皱的太湖石')),
      add(T('rockery', '假山', 'place', '青绿小山，一步一景')),
    ] },
    { id: 'deco', name: '器物', items: [
      add(T('lantern', '灯笼', 'place', '入夜自会点亮')),
      add(T('slantern', '石灯', 'place', '石灯笼，夜里透出暖光')),
      add(T('table', '石桌', 'place', '石桌石凳')),
      add(T('jar', '水缸', 'place', '水缸养荷')),
      add(T('boat', '小舟', 'boat', '点水面，放一叶乌篷船')),
    ] },
    { id: 'tools', name: '工具', items: [
      add(T('view', '观景', 'view', '拖动模式：单指或左键拖动画面，再点右侧手形按钮回到营造')),
      add(T('demolish', '拆除', 'demolish', '拖动拆除')),
      add(T('rotate', '转向', 'rotate', '点物件转向；草木会换个姿态，亭子会换样式')),
      add(T('grow', '生长', 'toggle', '乡民会自己慢慢把园子建起来')),
      add(T('genesis', '造园', 'cmd', '重新造一座桃源')),
      add(T('fly', '游园', 'cmd', '乘舟游园，从低处看园子')),
      add(T('shot', '留影', 'cmd', '截一幅画')),
    ] },
    { id: 'chaos', name: '天灾', items: [
      add(T('meteor', '天火', 'strike', '点哪儿，天火落哪儿——别担心，乡民们会重建家园')),
      add(T('thunder', '雷劈', 'strike', '一道天雷劈下')),
      add(T('quake', '地动', 'cmd', '地龙翻身，房屋随机震塌')),
    ] },
  ];
  let tab = 'build', tool = 'house', brush = 1, growing = false, prevTool = 'house';

  // ---------- UI ----------
  const tabsEl = $('#tabs'), itemsEl = $('#items'), toastEl = $('#toast');
  let toastT = 0;
  function toast(msg, dur) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    toastT = dur || 3.2;
  }
  function renderTabs() {
    tabsEl.innerHTML = TABS.map((t) => '<button class="tab' + (t.id === tab ? ' on' : '') + (t.id === 'chaos' ? ' chaos' : '') + '" data-tab="' + t.id + '">' + t.name + '</button>').join('');
  }
  function renderItems() {
    const t = TABS.find((x) => x.id === tab);
    itemsEl.innerHTML = t.items.map((id) => {
      const it = TOOLS[id];
      const isObj = TYPES[id] || id === 'boat';
      const ic = isObj ? '<img alt="" draggable="false" src="' + iconFor(id) + '">' : '<svg viewBox="0 0 24 24" aria-hidden="true">' + (SVG[id] || '') + '</svg>';
      const on = id === tool || (id === 'grow' && growing);
      return '<button class="item' + (on ? ' on' : '') + (isObj ? ' obj' : ' sym') + '" data-tool="' + id + '" aria-label="' + it.name + '">' + ic + '<span>' + it.name + '</span></button>';
    }).join('');
    $('#brush').classList.toggle('show', tab === 'ground' || tab === 'nature');
  }
  function selectTool(id, silent) {
    const it = TOOLS[id];
    if (it.kind === 'cmd') { runCmd(id); return; }
    if (it.kind === 'toggle') {
      growing = !growing;
      toast(growing ? '生长已开启：乡民们开始自己营造' : '生长已暂停');
      renderItems();
      return;
    }
    tool = id;
    renderItems();
    const hb = document.querySelector('[data-v=hand]');
    if (hb) hb.classList.toggle('on', id === 'view');
    if (!silent) toast(it.hint);
    canvas.style.cursor = id === 'view' ? 'grab' : 'crosshair';
  }
  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    renderTabs();
    const t = TABS.find((x) => x.id === tab);
    if (!t.items.includes(tool)) {
      const first = t.items.find((i) => TOOLS[i].kind !== 'cmd' && TOOLS[i].kind !== 'toggle');
      if (first) selectTool(first); else renderItems();
    } else renderItems();
    audio.init();
  });
  itemsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tool]');
    if (!b) return;
    audio.init();
    selectTool(b.dataset.tool);
  });
  $('#brush').addEventListener('click', (e) => {
    const b = e.target.closest('[data-b]');
    if (!b) return;
    brush = Math.max(1, Math.min(3, brush + Number(b.dataset.b)));
    $('#brushN').textContent = String(brush);
  });

  // ---------- 全屏 ----------
  let immersive = false;
  const FS_IN = '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const FS_OUT = '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function updateFsBtn() {
    const on = !!fsElement() || immersive;
    const b = document.querySelector('#fsBtn');
    b.innerHTML = on ? FS_OUT : FS_IN;
    b.classList.toggle('on', on);
    b.setAttribute('aria-label', on ? '退出全屏' : '全屏');
  }
  function setImmersive(v) {
    immersive = v;
    document.querySelector('#app').classList.toggle('immersive', v);
    updateFsBtn();
    if (v) toast('这个窗口不支持系统全屏，已收起工具栏；再点右上角按钮恢复', 3.5);
  }
  function toggleFullscreen() {
    if (fsElement()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) ex.call(document); return; }
    if (immersive) { setImmersive(false); return; }
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req || (document.fullscreenEnabled === false && !el.webkitRequestFullscreen)) { setImmersive(true); return; }
    try {
      const pr = req.call(el, { navigationUI: 'hide' });
      if (pr && pr.catch) pr.catch(() => setImmersive(true));
    } catch (e) { setImmersive(true); }
  }
  document.addEventListener('fullscreenchange', () => { updateFsBtn(); resize(); });
  document.addEventListener('webkitfullscreenchange', () => { updateFsBtn(); resize(); });

  // ---------- 保留还是换一座 ----------
  let pristine = true;
  function keepGarden(save) {
    const el = document.querySelector('#choose');
    if (el && el.classList.contains('on')) el.classList.remove('on');
    if (pristine) { pristine = false; if (save) scheduleSave(); }
  }
  function swapGarden() {
    audio.init();
    genesis(true);
    toast('换了一座新园子；不喜欢可以再换，或点撤销找回上一座', 3.2);
  }
  document.querySelector('#chooseSwap').addEventListener('click', swapGarden);
  document.querySelector('#chooseKeep').addEventListener('click', () => { keepGarden(true); toast(TOOLS[tool].hint, 4); });

  // ---------- 撤销 ----------
  const undoStack = [], redoStack = [];
  function pushUndo(s) { undoStack.push(s); if (undoStack.length > 40) undoStack.shift(); redoStack.length = 0; scheduleSave(); }
  function undo() {
    if (!undoStack.length) { toast('没有可撤销的了'); return; }
    redoStack.push(world.snapshot());
    world.restore(undoStack.pop());
    clearDamage();
    audio.knock();
    scheduleSave();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(world.snapshot());
    world.restore(redoStack.pop());
    clearDamage();
    scheduleSave();
  }

  // ---------- 存档 ----------
  const SKEY = 'xiaotaoyuan_v1';
  let saveT = -1;
  function scheduleSave() { saveT = 1.2; }
  function doSave() {
    try {
      const s = world.snapshot();
      localStorage.setItem(SKEY, JSON.stringify({ H: s.H.join(''), G: s.G.join(''), o: s.objs, season: seasonIdx, time: timeIdx, p: pristine, wx: wxIdx }));
    } catch (e) { /* 存储不可用时静默 */ }
  }
  function load() {
    try {
      const raw = localStorage.getItem(SKEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      const H = d.H.split('').map(Number), G = d.G.split('').map(Number);
      if (H.length !== N * N) return false;
      world.restore({ H, G, objs: d.o });
      if (typeof d.season === 'number') { seasonIdx = d.season; setSeason(seasonIdx); }
      pristine = d.p !== false;
      if (typeof d.wx === 'number' && d.wx >= 0 && d.wx < 4) savedWx = d.wx;
      return true;
    } catch (e) { return false; }
  }

  // ---------- 操作 ----------
  let stroke = null;
  function brushTiles(i, j, r) {
    const out = [];
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (world.inb(i + di, j + dj)) out.push([i + di, j + dj]);
    return out;
  }
  function beginStroke(hit) {
    stroke = { tool, visited: new Set(), snap: world.snapshot(), changed: false, level: hit ? world.h(hit.i, hit.j) : 1, first: true, last: null };
  }
  function changed() {
    keepGarden(false);
    if (stroke && !stroke.changed) { stroke.changed = true; pushUndo(stroke.snap); }
    scheduleSave();
  }
  function sizeClass(type) { return TYPES[type] && (TYPES[type].tree || TYPES[type].deco) ? 'small' : (type === 'pagoda' || type === 'tower' ? 'big' : 'mid'); }
  function applyAt(hit) {
    if (!stroke || !hit) return;
    const i = hit.i, j = hit.j, key = i + ',' + j;
    const it = TOOLS[stroke.tool];
    const first = stroke.first;
    stroke.first = false;
    if (it.kind === 'place') {
      const type = stroke.tool;
      const T0 = TYPES[type];
      const r = T0.tree && brush > 1 ? brush - 1 : 0;
      const tiles = r ? brushTiles(i, j, r) : [[i, j]];
      for (const [a, b] of tiles) {
        const k2 = a + ',' + b;
        if (stroke.visited.has(k2)) continue;
        stroke.visited.add(k2);
        if (r && (a !== i || b !== j) && Math.random() < 0.55) continue;
        const ex = world.obj(a, b);
        if (!world.canPlace(type, a, b)) { if (first && !r) toast(T0.on === 'water' ? '要放在水面上' : T0.on === 'shore' ? '要贴着水边的陆地' : '要放在陆地上', 2); continue; }
        if (ex && ex.type === type) {
          if (!first || r) continue;
          if (T0.stack && ex.floors < T0.stack) { ex.floors++; world.markAround(a, b); world.startPop(ex); audio.place('mid'); changed(); continue; }
          ex.rot = (ex.rot + 1) % 4; ex.seed = Math.floor(Math.random() * 100000);
          world.markAround(a, b); world.refreshWheel(ex); audio.place('small'); changed(); continue;
        }
        if (ex && r) continue;
        world.add(type, a, b, { rot: type === 'house' ? houseRotFor(a, b) : 0 });
        fx.dust(world.cx(a), world.baseY(a, b), world.cz(b), 5);
        audio.place(sizeClass(type));
        changed();
      }
    } else if (it.kind === 'boat') {
      if (!first) return;
      if (world.h(i, j) === 0) { life.addBoat(world.cx(i), world.cz(j)); audio.place('small'); } else toast('小舟要放在水面上', 2);
    } else if (it.kind === 'terrain') {
      const tiles = brushTiles(i, j, brush - 1);
      let any = false;
      for (const [a, b] of tiles) {
        const k2 = a + ',' + b;
        if (stroke.visited.has(k2)) continue;
        stroke.visited.add(k2);
        const hh = world.h(a, b);
        let nh = hh;
        if (stroke.tool === 'raise') nh = Math.min(MAXH, hh + 1);
        else if (stroke.tool === 'dig') nh = Math.max(0, hh - 1);
        else nh = stroke.level;
        if (world.setH(a, b, nh)) any = true;
      }
      if (any) { audio.earth(); fx.dust(world.cx(i), world.baseY(i, j), world.cz(j), 6, [0.85, 0.75, 0.6]); changed(); }
    } else if (it.kind === 'paint') {
      const g = stroke.tool === 'paving' ? 1 : stroke.tool === 'sand' ? 2 : 0;
      let any = false;
      for (const [a, b] of brushTiles(i, j, brush - 1)) if (world.setG(a, b, g)) any = true;
      if (any) { if (!stroke.visited.has(key)) audio.place('small'); stroke.visited.add(key); changed(); }
    } else if (it.kind === 'demolish') {
      const o = world.obj(i, j);
      if (o) { world.removeObj(o); fx.dust(world.cx(i), world.baseY(i, j), world.cz(j), 10); audio.knock(); changed(); }
    } else if (it.kind === 'rotate') {
      if (!first) return;
      const o = world.obj(i, j);
      if (o) { o.rot = (o.rot + 1) % 4; if (TYPES[o.type].tree) o.seed = Math.floor(Math.random() * 100000); world.markAround(i, j); world.refreshWheel(o); audio.place('small'); changed(); }
    } else if (it.kind === 'strike') {
      if (!first) return;
      if (stroke.tool === 'meteor') meteor(i, j); else thunder(i, j);
    }
  }
  function houseRotFor(a, b) {
    for (let d = 0; d < 4; d++) { const o = world.obj(a + DX[d], b + DZ[d]); if (o && o.type === 'house') return d % 2 === 0 ? 0 : 1; }
    for (let d = 0; d < 4; d++) if (world.g(a + DX[d], b + DZ[d]) === 1) return d % 2 === 0 ? 1 : 0;
    return 0;
  }
  function endStroke() { stroke = null; }

  // ---------- 天灾与重建 ----------
  const damaged = new Set();
  function clearDamage() { damaged.clear(); }
  function damage(o, delay) {
    if (!o || o.state !== 'ok' || o.type === 'bridge' && false) return;
    world.setState(o, 'ruin');
    o.t = delay;
    damaged.add(o);
  }
  function explosion(x, y, z, big) {
    const R = big ? 1 : 0.5;
    const cols = ['#fff2b0', '#ffc65a', '#ff8a3a', '#e0503a'];
    for (let k = 0; k < (big ? 9 : 4); k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: cols[k % 4] }));
      const off = new THREE.Vector3((Math.random() - 0.5) * 1.6 * R, Math.random() * 0.8 * R, (Math.random() - 0.5) * 1.6 * R);
      m.position.set(x + off.x, y + off.y, z + off.z);
      const s0 = (0.6 + Math.random() * 0.8) * R * (k < 2 ? 1.7 : 1);
      const delay = Math.random() * 0.15;
      fx.anim(m, 0.9 + Math.random() * 0.4, (u, obj) => {
        const v = Math.max(0, u - delay);
        const g = v < 0.25 ? v / 0.25 : 1 - (v - 0.25) / 0.75;
        obj.scale.setScalar(Math.max(0.001, s0 * (0.3 + 0.9 * Math.sin(Math.min(1, v * 1.8) * Math.PI * 0.5)) * Math.max(0, g)));
        obj.position.y += 0.012 * R;
      });
    }
    for (let k = 0; k < (big ? 7 : 3); k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: k % 2 ? '#8b8077' : '#b2a79b' }));
      m.position.set(x + (Math.random() - 0.5) * 2 * R, y + 0.3, z + (Math.random() - 0.5) * 2 * R);
      const s0 = (0.5 + Math.random() * 0.5) * R;
      fx.anim(m, 2.4, (u, obj, dt) => { obj.position.y += dt * 1.2 * R; obj.scale.setScalar(Math.max(0.001, s0 * Math.sin(Math.min(1, u * 2.5) * Math.PI * 0.5) * (1 - u))); });
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff7df', transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.set(x, y + 0.08, z);
    fx.anim(ring, 0.8, (u, obj) => { obj.scale.setScalar(0.3 + u * 4.5 * R); obj.material.opacity = 1 - u; });
    fx.fire(x, y + 0.3, z, big ? 70 : 25, true);
    for (let k = 0; k < (big ? 14 : 6); k++) fx.smoke(x + (Math.random() - 0.5) * 2 * R, y + 0.4, z + (Math.random() - 0.5) * 2 * R, true);
    shake = big ? 1.1 : 0.5;
    post.mat.uniforms.uFlash.value = big ? 0.55 : 0.3;
  }
  function meteor(i, j) {
    const tx = world.cx(i), tz = world.cz(j), ty = world.baseY(i, j);
    const start = new THREE.Vector3(tx - 7 + Math.random() * 3, ty + 16, tz - 5 + Math.random() * 3);
    const end = new THREE.Vector3(tx, ty + 0.2, tz);
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), new THREE.MeshBasicMaterial({ color: '#ffcf6a' }));
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), new THREE.MeshBasicMaterial({ color: '#fff6d0' }));
    m.add(core);
    audio.whoosh();
    toast('天火降世！', 2.2);
    fx.anim(m, 0.85, (u, obj) => {
      obj.position.lerpVectors(start, end, u * u);
      obj.rotation.x += 0.3;
      fx.fire(obj.position.x, obj.position.y, obj.position.z, 3, false);
      fx.smoke(obj.position.x, obj.position.y, obj.position.z, true);
    }, () => {
      explosion(tx, ty, tz, true);
      audio.boom();
      let n = 0;
      for (const o of Array.from(world.objs.values())) {
        const d = Math.hypot(o.i - i, o.j - j);
        if (d <= 2.9 && o.state === 'ok') { damage(o, 3 + d * 1.2 + Math.random() * 4); n++; }
      }
      for (const p of life.people) { const d = Math.hypot(p.x - tx, p.z - tz); if (d < 3) { p.wait = 0; p.speed = 1.1; } }
      if (n) setTimeout(() => toast('乡民们会把它重建起来……', 3), 1400);
      changedWorld();
    });
    m.position.copy(start);
  }
  function thunder(i, j) {
    const tx = world.cx(i), tz = world.cz(j), ty = world.baseY(i, j);
    const o = world.obj(i, j);
    const top = ty + (o && o.h ? o.h : 0.2);
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#fffbe0' });
    let p = new THREE.Vector3(tx + (Math.random() - 0.5) * 3, top + 14, tz + (Math.random() - 0.5) * 3);
    const segs = 9;
    for (let k = 1; k <= segs; k++) {
      const u = k / segs;
      const q = new THREE.Vector3(tx, top, tz).lerp(p.clone(), 0).clone();
      const target = new THREE.Vector3().lerpVectors(p, new THREE.Vector3(tx, top, tz), 1 / (segs - k + 1));
      if (k < segs) { target.x += (Math.random() - 0.5) * 1.1; target.z += (Math.random() - 0.5) * 1.1; }
      const len = target.distanceTo(p);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, len, 0.09).translate(0, len / 2, 0), mat);
      b.position.copy(p);
      b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), target.clone().sub(p).normalize());
      g.add(b);
      p = target;
      void q; void u;
    }
    fx.anim(g, 0.35, (u, obj) => { obj.visible = Math.sin(u * 40) > -0.3; });
    post.mat.uniforms.uFlash.value = 0.7;
    audio.thunder();
    shake = 0.35;
    explosion(tx, ty, tz, false);
    if (o) damage(o, 4 + Math.random() * 3);
    changedWorld();
  }
  function quake() {
    shake = 2.6;
    audio.quake();
    toast('地龙翻身！', 2.5);
    const list = Array.from(world.objs.values()).filter((o) => o.state === 'ok' && TYPES[o.type].build);
    let n = 0;
    for (const o of list) {
      if (Math.random() < 0.28) {
        n++;
        const d = Math.random() * 2.2;
        setTimeout(() => { if (o.state !== 'ok') return; fx.dust(world.cx(o.i), world.baseY(o.i, o.j), world.cz(o.j), 14, [0.8, 0.75, 0.68]); damage(o, 4 + Math.random() * 6); audio.knock(); }, d * 1000);
      }
    }
    if (n) setTimeout(() => toast('乡民们会把它重建起来……', 3), 2600);
  }
  function changedWorld() { scheduleSave(); }
  function updateDamage(dt, t) {
    for (const o of Array.from(damaged)) {
      if (world.objs.get(world.idx(o.i, o.j)) !== o) { damaged.delete(o); continue; }
      o.t -= dt;
      if (o.state === 'ruin') {
        if (Math.random() < dt * 3) fx.smoke(world.cx(o.i), world.baseY(o.i, o.j) + 0.2, world.cz(o.j), Math.random() < 0.5);
        if (Math.random() < dt * 1.5 && o.t > 2) fx.fire(world.cx(o.i), world.baseY(o.i, o.j) + 0.15, world.cz(o.j), 2, false);
        if (o.t <= 0) { world.setState(o, 'build'); o.t = 2.2 + Math.random() * 1.5; fx.dust(world.cx(o.i), world.baseY(o.i, o.j), world.cz(o.j), 6); audio.knock(); }
      } else if (o.state === 'build') {
        if (Math.random() < dt * 4) fx.dust(world.cx(o.i), world.baseY(o.i, o.j) + 0.3, world.cz(o.j), 1);
        if (o.t <= 0) {
          world.setState(o, 'ok');
          world.startPop(o);
          fx.sparkle(world.cx(o.i), world.baseY(o.i, o.j) + 0.5, world.cz(o.j), 10);
          audio.place(sizeClass(o.type));
          damaged.delete(o);
        }
      }
    }
  }

  // ---------- 生长 ----------
  let growT = 0;
  function growStep() {
    keepGarden(false);
    const objs = Array.from(world.objs.values());
    const paving = [];
    const land = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (world.h(i, j) === 0) continue;
      if (world.g(i, j) === 1 && !world.obj(i, j)) paving.push([i, j]);
      else if (!world.obj(i, j)) land.push([i, j]);
    }
    if (!land.length) { growing = false; renderItems(); toast('园子已经满了'); return; }
    const r = Math.random();
    const free = (a, b) => world.inb(a, b) && world.h(a, b) > 0 && !world.obj(a, b) && world.g(a, b) !== 1;
    const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
    if (r < 0.3 || !paving.length) {
      const base = paving.length ? rnd(paving) : rnd(land);
      const d = Math.floor(Math.random() * 4);
      for (let k = 0; k < 3; k++) {
        const a = base[0] + DX[d] * (k + 1), b = base[1] + DZ[d] * (k + 1);
        if (!free(a, b) || Math.abs(world.h(a, b) - world.h(base[0], base[1])) > 0) break;
        world.setG(a, b, 1);
      }
      if (!paving.length) world.setG(base[0], base[1], 1);
    } else if (r < 0.62) {
      for (let tries = 0; tries < 12; tries++) {
        const p = rnd(paving); const d = Math.floor(Math.random() * 4);
        const a = p[0] + DX[d], b = p[1] + DZ[d];
        if (free(a, b)) { world.add('house', a, b, { rot: houseRotFor(a, b), floors: Math.random() < 0.2 ? 2 : 1 }); audio.place('mid'); break; }
      }
    } else if (r < 0.84) {
      const p = rnd(land);
      const near = (t) => { for (let d = 0; d < 4; d++) if (world.g(p[0] + DX[d], p[1] + DZ[d]) === 1) return true; return false; };
      if (!near()) { world.add(rnd(['peach', 'peach', 'bamboo', 'pine', 'flowers', 'willow', 'maple', 'taihu']), p[0], p[1]); audio.place('small'); }
    } else if (r < 0.9 && paving.length) {
      const p = rnd(paving); const d = Math.floor(Math.random() * 4);
      if (free(p[0] + DX[d], p[1] + DZ[d])) { world.add(Math.random() < 0.5 ? 'lantern' : 'slantern', p[0] + DX[d], p[1] + DZ[d]); audio.place('small'); }
    } else if (r < 0.95) {
      for (let tries = 0; tries < 20; tries++) {
        const p = rnd(land);
        if (world.canPlace('wheel', p[0], p[1])) { world.add(Math.random() < 0.7 ? 'pavilion' : 'willow', p[0], p[1], { rot: Math.floor(Math.random() * 4) }); audio.place('mid'); break; }
      }
    } else {
      const hs = objs.filter((o) => o.type === 'house' && o.floors < 2 && o.state === 'ok');
      if (hs.length) { const o = rnd(hs); o.floors++; world.markAround(o.i, o.j); world.startPop(o); audio.place('mid'); }
    }
    scheduleSave();
  }

  // ---------- 一键造园 ----------
  let genQueue = [], genT = 0, genRate = 0;
  function genesis(animate, seed) {
    pristine = true;
    if (animate) pushUndo(world.snapshot());
    clearDamage();
    const list = generate(world, seed || Math.floor(Math.random() * 1e6), false);
    if (animate) {
      genQueue = list; genT = 0; genRate = list.length / 6.5;
      toast('落笔造园……', 3);
    } else {
      for (const o of list) { world.add(o.type, o.i, o.j, { rot: o.rot, floors: o.floors, seed: o.seed, pop: false }); }
    }
    scheduleSave();
  }
  function updateGenesis(dt) {
    if (!genQueue.length) return;
    genT += dt * genRate;
    let n = 0;
    while (genT >= 1 && genQueue.length) {
      genT -= 1;
      const o = genQueue.shift();
      world.add(o.type, o.i, o.j, { rot: o.rot, floors: o.floors, seed: o.seed });
      if (n++ < 1) audio.place(sizeClass(o.type));
    }
    if (!genQueue.length) { toast('一座桃源，造好了', 2.6); scheduleSave(); }
  }

  // ---------- 游园（漫游） ----------
  let fly = null;
  function startFly() {
    const pts = [];
    const n = 14;
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      let r = 12.2 + Math.sin(a * 3) * 1.4;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      let mh = 0;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const [i, j] = world.tileAt(x + di, z + dj); const o = world.obj(i, j); mh = Math.max(mh, world.baseY(i, j) + (o && o.h ? Math.min(o.h, 2.2) : 0)); }
      pts.push(new THREE.Vector3(x, Math.max(2.4, mh + 1.3), z));
    }
    fly = { curve: new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5), t: 0, dur: 70 };
    activeCam = persp;
    PPERSP.value = 1;
    $('#app').classList.add('flying');
    toast('乘舟游园中，点「退出」回到全景', 3);
  }
  function stopFly() {
    fly = null; activeCam = ortho; PPERSP.value = 0;
    $('#app').classList.remove('flying');
  }
  $('#flyExit').addEventListener('click', stopFly);
  function updateFly(dt) {
    fly.t = (fly.t + dt / fly.dur) % 1;
    const p = fly.curve.getPointAt(fly.t);
    const ahead = fly.curve.getPointAt((fly.t + 0.03) % 1);
    const look = ahead.clone().lerp(new THREE.Vector3(0, 0.8, 0), 0.55);
    look.y = Math.min(look.y, p.y) - 0.9;
    persp.position.copy(p);
    persp.lookAt(look);
  }

  // ---------- 留影 ----------
  let wantShot = false;
  function captureShot() {
    const src = renderer.domElement;
    const cv = document.createElement('canvas');
    cv.width = src.width; cv.height = src.height;
    const x = cv.getContext('2d');
    x.drawImage(src, 0, 0);
    const s = Math.max(1, cv.width / 1400);
    const w = 74 * s, h = 74 * s, px = cv.width - w - 28 * s, py = cv.height - h - 28 * s;
    x.fillStyle = '#b8392b';
    x.fillRect(px, py, w, h);
    x.strokeStyle = '#f6e8d8'; x.lineWidth = 3 * s; x.strokeRect(px + 5 * s, py + 5 * s, w - 10 * s, h - 10 * s);
    x.fillStyle = '#f6e8d8';
    x.font = 'bold ' + Math.round(26 * s) + 'px "Ma Shan Zheng", "STKaiti", "KaiTi", serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('桃源', px + w / 2, py + h * 0.36);
    x.fillText('小筑', px + w / 2, py + h * 0.68);
    x.fillStyle = 'rgba(47,58,55,0.75)';
    x.font = Math.round(14 * s) + 'px "ZCOOL XiaoWei", serif';
    x.textAlign = 'right';
    x.fillText('小桃源 · DEVELOPED by @赛博老爸', px - 12 * s, py + h - 6 * s);
    $('#shotImg').src = cv.toDataURL('image/png');
    $('#shot').classList.add('on');
  }
  $('#shotClose').addEventListener('click', () => $('#shot').classList.remove('on'));

  function runCmd(id) {
    audio.init();
    if (id === 'genesis') genesis(true);
    else if (id === 'fly') startFly();
    else if (id === 'shot') wantShot = true;
    else if (id === 'quake') quake();
  }

  // ---------- 昼夜 / 四季 ----------
  const TIMES = [
    { name: '昼', night: 0, sun: '#fff0d6', sunI: 1.25, sky: '#fff6e6', gnd: '#a6c8b6', hI: 2.3, bg: '#efe6d0' },
    { name: '暮', night: 0.3, sun: '#ffbd86', sunI: 1.4, sky: '#fadcbc', gnd: '#9db2ae', hI: 2.15, bg: '#efd8bc' },
    { name: '夜', night: 1, sun: '#9db3ef', sunI: 0.6, sky: '#5068ad', gnd: '#22304a', hI: 1.55, bg: '#1b2337' },
  ];
  let timeIdx = 0;
  const WEATHERS = [
    { id: 'clear', name: '晴', msg: '晴：天朗气清', sun: 1, hemi: 1, tint: '#ffffff', bg: '#efe6d0', bgMix: 0, haze: 0, wet: 0, wind: 1, rain: 0 },
    { id: 'rain', name: '雨', msg: '雨：烟雨江南，乡民撑起了伞', sun: 0.42, hemi: 0.95, tint: '#d4dce3', bg: '#cdd0cb', bgMix: 0.5, haze: 0.18, wet: 1, wind: 1.9, rain: 1 },
    { id: 'snow', name: '雪', msg: '雪：瑞雪纷飞，慢慢积起来', sun: 0.62, hemi: 1.02, tint: '#e6edf5', bg: '#e9ebea', bgMix: 0.45, haze: 0.12, wet: 0.15, wind: 1.2, rain: 0 },
    { id: 'fog', name: '雾', msg: '雾：云雾缭绕，一园朦胧', sun: 0.55, hemi: 1.02, tint: '#f0f1ee', bg: '#ece9e1', bgMix: 0.4, haze: 1, wet: 0.08, wind: 0.6, rain: 0 },
  ];
  let wxIdx = 0;
  const Wl = { sun: 1, hemi: 1, tint: new THREE.Color('#ffffff'), bg: new THREE.Color('#efe6d0'), bgMix: 0, haze: 0, wet: 0, wind: 1, rain: 0 };
  let boltT = 8;
  function setWeather(k, quiet) {
    wxIdx = k;
    const b = document.querySelector('#wxBtn');
    b.textContent = WEATHERS[k].name;
    b.setAttribute('aria-label', '天气：' + WEATHERS[k].name);
    if (!quiet) { toast(WEATHERS[k].msg, 2.4); scheduleSave(); }
  }
  const L = { night: 0, sun: new THREE.Color(TIMES[0].sun), sky: new THREE.Color(TIMES[0].sky), gnd: new THREE.Color(TIMES[0].gnd), bg: new THREE.Color(TIMES[0].bg), sunI: 1.25, hI: 2.3, snow: 0 };
  const timeIcons = {
    0: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    1: '<svg viewBox="0 0 24 24"><path d="M3 18h18M6.5 18a5.5 5.5 0 0111 0M12 6v3M5 10.5l1.6 1.6M19 10.5l-1.6 1.6"/></svg>',
    2: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/></svg>',
  };
  function setTime(k) {
    timeIdx = k;
    $('#timeBtn').innerHTML = timeIcons[k];
    $('#timeBtn').setAttribute('aria-label', '时辰：' + TIMES[k].name);
    scheduleSave();
  }
  function updateLights(dt) {
    const k = 1 - Math.exp(-dt * 2.2);
    const T0 = TIMES[timeIdx];
    L.night += (T0.night - L.night) * k;
    L.sun.lerp(new THREE.Color(T0.sun), k); L.sky.lerp(new THREE.Color(T0.sky), k); L.gnd.lerp(new THREE.Color(T0.gnd), k); L.bg.lerp(new THREE.Color(T0.bg), k);
    L.sunI += (T0.sunI - L.sunI) * k; L.hI += (T0.hI - L.hI) * k;
    const WX = WEATHERS[wxIdx];
    const kw = 1 - Math.exp(-dt * 1.3);
    for (const key of ['sun', 'hemi', 'bgMix', 'haze', 'wet', 'wind', 'rain']) Wl[key] += (WX[key] - Wl[key]) * kw;
    Wl.tint.lerp(new THREE.Color(WX.tint), kw); Wl.bg.lerp(new THREE.Color(WX.bg), kw);
    // 积雪：冬季常驻；下雪天慢慢积起，放晴后慢慢化
    const snowT = Math.max(SEASONS[seasonIdx].snow, WX.id === 'snow' ? 0.8 : 0);
    const ks = 1 - Math.exp(-dt * (WX.id === 'snow' && seasonIdx !== 3 ? 0.22 : snowT < L.snow ? 0.35 : 1.5));
    L.snow += (snowT - L.snow) * ks;
    U.uNight.value = L.night; U.uSnow.value = L.snow; U.uWind.value = Wl.wind; U.uRain.value = Wl.rain;
    sun.color.copy(L.sun).multiply(Wl.tint); sun.intensity = L.sunI * Wl.sun;
    hemi.color.copy(L.sky).multiply(Wl.tint); hemi.groundColor.copy(L.gnd); hemi.intensity = L.hI * Wl.hemi;
    const bg = L.bg.clone().lerp(Wl.bg, Wl.bgMix * (1 - L.night * 0.75));
    renderer.setClearColor(bg, 1);
    post.mat.uniforms.uPaper.value.copy(bg);
    post.mat.uniforms.uHaze.value = Wl.haze * (1 - L.night * 0.5);
    post.mat.uniforms.uWet.value = Wl.wet;
    life.rainy = Wl.rain > 0.3 || WX.id === 'snow';
    document.documentElement.style.setProperty('--night', L.night.toFixed(3));
  }
  function setSeasonIdx(k) {
    seasonIdx = k;
    setSeason(k);
    $('#seasonBtn').textContent = SEASONS[k].name;
    $('#seasonBtn').setAttribute('aria-label', '季节：' + SEASONS[k].name);
    iconsDirty = true;
    scheduleSave();
  }
  let iconsDirty = false;

  // 顶栏
  $('#topbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    audio.init();
    const a = b.dataset.act;
    if (a === 'time') { setTime((timeIdx + 1) % 3); toast(['白昼', '黄昏，灯笼渐亮', '入夜，万家灯火'][timeIdx], 2); }
    else if (a === 'weather') { setWeather((wxIdx + 1) % WEATHERS.length); }
    else if (a === 'season') { setSeasonIdx((seasonIdx + 1) % 4); toast(['春：桃花开了', '夏：满园浓绿', '秋：枫叶红了', '冬：一场好雪'][seasonIdx], 2); }
    else if (a === 'life') { life.enabled = !life.enabled; b.classList.toggle('off', !life.enabled); toast(life.enabled ? '生灵归园' : '生灵暂歇', 2); }
    else if (a === 'music') { audio.music = !audio.music; b.classList.toggle('off', !audio.music); toast(audio.music ? '雅乐：古筝五声' : '雅乐已停', 2); }
    else if (a === 'sound') { audio.on = !audio.on; b.classList.toggle('off', !audio.on); if (!audio.on) audio.music = false; $('[data-act=music]').classList.toggle('off', !audio.music); }
    else if (a === 'regen') swapGarden();
    else if (a === 'fullscreen') toggleFullscreen();
    else if (a === 'undo') undo();
    else if (a === 'redo') redo();
    else if (a === 'menu') $('#menu').classList.toggle('on');
  });
  $('#viewctl').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    const v = b.dataset.v;
    if (v === 'hand') { if (tool === 'view') selectTool(prevTool && prevTool !== 'view' ? prevTool : 'house'); else { prevTool = tool; selectTool('view'); } return; }
    if (v === 'rl') camT.azim -= Math.PI / 4;
    else if (v === 'rr') camT.azim += Math.PI / 4;
    else if (v === 'zi') zoomAt(0.8, innerWidth / 2, innerHeight / 2);
    else if (v === 'zo') zoomAt(1.25, innerWidth / 2, innerHeight / 2);
    else if (v === 'home') { camT.tx = 0; camT.tz = 0; camT.view = fitView(); camT.elev = 0.66; }
  });
  $('#menu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) { if (e.target.id === 'menu') $('#menu').classList.remove('on'); return; }
    const m = b.dataset.m;
    $('#menu').classList.remove('on');
    audio.init();
    if (m === 'genesis') genesis(true);
    else if (m === 'blank') { pushUndo(world.snapshot()); clearDamage(); genQueue = []; generate(world, Math.floor(Math.random() * 1e6), true); toast('一座空岛，任你落笔', 2.5); scheduleSave(); }
    else if (m === 'shot') wantShot = true;
    else if (m === 'fly') startFly();
    else if (m === 'help') $('#help').classList.add('on');
  });
  $('#helpClose').addEventListener('click', () => $('#help').classList.remove('on'));
  $('#sealBtn').addEventListener('click', () => { audio.init(); $('#menu').classList.toggle('on'); });

  // ---------- 指针 ----------
  const pointers = new Map();
  let drag = null, gesture = null, pendingTouch = null, spaceDown = false;
  let hover = null;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  function pickAt(x, y) { return world.pick(rayAt(x, y)); }
  canvas.addEventListener('pointerdown', (e) => {
    audio.init();
    $('#menu').classList.remove('on');
    if (fly) return;
    // 主指针按下时清掉可能残留的旧记录
    if (e.isPrimary && pointers.size) { pointers.clear(); drag = null; gesture = null; pendingTouch = null; endStroke(); }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 某些容器里不支持捕获 */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'touch') {
      if (pointers.size === 2) {
        pendingTouch = null;
        endStroke();
        drag = null;
        const ps = Array.from(pointers.values());
        gesture = { mx: (ps[0].x + ps[1].x) / 2, my: (ps[0].y + ps[1].y) / 2, d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), a: Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x), rotAcc: 0, rotating: false };
        return;
      }
      if (pointers.size === 1) {
        if (tool === 'view') { drag = { mode: 'pan', x: e.clientX, y: e.clientY }; return; }
        pendingTouch = { x: e.clientX, y: e.clientY, t: performance.now() };
      }
      return;
    }
    // 鼠标：左键营造（观景模式或按住空格时平移），右键平移，中键 / Alt+右键 旋转
    if (e.button === 1 || (e.button === 2 && (e.altKey || e.shiftKey))) { drag = { mode: 'rot', x: e.clientX, y: e.clientY }; canvas.style.cursor = 'grabbing'; return; }
    if (e.button === 2 || (e.button === 0 && (spaceDown || tool === 'view'))) { drag = { mode: 'pan', x: e.clientX, y: e.clientY }; canvas.style.cursor = 'grabbing'; return; }
    if (e.button === 0) {
      const hit = pickAt(e.clientX, e.clientY);
      beginStroke(hit);
      applyAt(hit);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (fly) return;
    if (gesture && pointers.size >= 2) {
      const ps = Array.from(pointers.values());
      const mx = (ps[0].x + ps[1].x) / 2, my = (ps[0].y + ps[1].y) / 2;
      const d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      const a = Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x);
      pan(mx - gesture.mx, my - gesture.my);
      if (gesture.d > 10 && d > 10) zoomAt(gesture.d / d, mx, my, true);
      let da = a - gesture.a; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
      // 转动超过一点角度才开始旋转，避免平移时画面乱转
      if (!gesture.rotating) { gesture.rotAcc += da; if (Math.abs(gesture.rotAcc) > 0.18) { gesture.rotating = true; da = gesture.rotAcc; } else da = 0; }
      if (da) rotate(da, 0, true);
      gesture.mx = mx; gesture.my = my; gesture.d = d; gesture.a = a;
      return;
    }
    if (pendingTouch) {
      const moved = Math.hypot(e.clientX - pendingTouch.x, e.clientY - pendingTouch.y);
      if (moved > 8 || performance.now() - pendingTouch.t > 110) {
        const hit0 = pickAt(pendingTouch.x, pendingTouch.y);
        beginStroke(hit0); applyAt(hit0);
        pendingTouch = null;
      } else return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.mode === 'pan') pan(dx, dy);
      else rotate(-dx * 0.008, dy * 0.005, true);
      return;
    }
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      hover = pickAt(e.clientX, e.clientY);
      if (stroke && hover) {
        const k = hover.i + ',' + hover.j;
        if (stroke.last !== k) { stroke.last = k; applyAt(hover); }
      }
    } else if (stroke) {
      const hit = pickAt(e.clientX, e.clientY);
      if (hit) { const k = hit.i + ',' + hit.j; if (stroke.last !== k) { stroke.last = k; applyAt(hit); } }
    }
  });
  function up(e) {
    if (pendingTouch && pointers.size === 1) {
      const hit = pickAt(pendingTouch.x, pendingTouch.y);
      beginStroke(hit); applyAt(hit);
      pendingTouch = null;
    }
    pointers.delete(e.pointerId);
    if (gesture && pointers.size === 1) {
      // 双指松开一指：剩下的手指继续拖动画面，而不是突然开始营造
      gesture = null;
      const rest = Array.from(pointers.values())[0];
      drag = { mode: 'pan', x: rest.x, y: rest.y };
    }
    if (pointers.size < 2) gesture = null;
    if (pointers.size === 0) { drag = null; endStroke(); canvas.style.cursor = tool === 'view' ? 'grab' : 'crosshair'; }
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('lostpointercapture', (e) => { if (pointers.has(e.pointerId)) up(e); });
  // 在画布外松开（例如拖到工具栏上）也要收尾
  addEventListener('pointerup', (e) => { if (e.target !== canvas && pointers.has(e.pointerId)) up(e); }, true);
  addEventListener('pointercancel', (e) => { if (e.target !== canvas && pointers.has(e.pointerId)) up(e); }, true);
  function resetPointers() { pointers.clear(); drag = null; gesture = null; pendingTouch = null; spaceDown = false; endStroke(); hover = null; }
  addEventListener('blur', resetPointers);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetPointers(); });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  // 滚轮：鼠标滚轮缩放；触控板双指滑动平移、捏合缩放
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (fly) return;
    if (e.ctrlKey || e.metaKey) { zoomAt(Math.exp(e.deltaY * 0.012), e.clientX, e.clientY, true); return; }
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const dx = e.deltaX * k, dy = e.deltaY * k;
    let pad;
    if (e.deltaMode !== 0) pad = false;
    else if (dx !== 0) pad = true;
    else if (typeof e.wheelDeltaY === 'number' && e.wheelDeltaY !== 0) pad = Math.abs(e.wheelDeltaY + 3 * e.deltaY) < 1.5;
    else pad = Math.abs(dy) < 40;
    if (e.shiftKey && !pad) { pan(-dy, 0); return; }
    if (pad) pan(-dx, -dy);
    else zoomAt(Math.exp(dy * 0.0016), e.clientX, e.clientY);
  }, { passive: false });
  // Safari 触控板捏合
  let gscale = 1, grot = 0;
  canvas.addEventListener('gesturestart', (e) => { e.preventDefault(); gscale = 1; grot = 0; });
  canvas.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (pointers.size || fly) return;
    zoomAt(gscale / e.scale, e.clientX || innerWidth / 2, e.clientY || innerHeight / 2, true);
    gscale = e.scale;
    if (typeof e.rotation === 'number') { rotate((e.rotation - grot) * Math.PI / 180, 0, true); grot = e.rotation; }
  });
  canvas.addEventListener('gestureend', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
    if (k === ' ') { spaceDown = true; e.preventDefault(); }
    if (k === 'f' && !e.ctrlKey && !e.metaKey) toggleFullscreen();
    if (k === 'q') camT.azim -= Math.PI / 4;
    if (k === 'e') camT.azim += Math.PI / 4;
    if (k === 'w' || k === 'arrowup') pan(0, 60, true);
    if (k === 's' || k === 'arrowdown') pan(0, -60, true);
    if (k === 'a' || k === 'arrowleft') pan(60, 0, true);
    if (k === 'd' || k === 'arrowright') pan(-60, 0, true);
    if (k === '=' || k === '+') zoomAt(0.85, innerWidth / 2, innerHeight / 2);
    if (k === '-') zoomAt(1.18, innerWidth / 2, innerHeight / 2);
    if (k === 'escape') { if (fly) stopFly(); else { $('#menu').classList.remove('on'); $('#help').classList.remove('on'); $('#shot').classList.remove('on'); } }
    if (k >= '1' && k <= '6') { tab = TABS[Number(k) - 1].id; renderTabs(); renderItems(); }
  });
  addEventListener('keyup', (e) => { if (e.key === ' ') spaceDown = false; });

  // ---------- 悬停预览 ----------
  const ghost = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat);
  ghost.visible = false; ghost.renderOrder = 3;
  scene.add(ghost);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#2f8f7f', transparent: true, opacity: 0.85, depthWrite: false });
  const ring = new THREE.Group();
  for (let s = 0; s < 4; s++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.03, 0.06), ringMat);
    ring.add(m);
  }
  ring.visible = false; ring.renderOrder = 4;
  scene.add(ring);
  let ghostKey = '';
  function updateHover() {
    if (!hover || fly || drag || isTouch) { ghost.visible = false; ring.visible = false; return; }
    const it = TOOLS[tool];
    const i = hover.i, j = hover.j;
    const r = (it.kind === 'terrain' || it.kind === 'paint' || (it.kind === 'place' && TYPES[tool] && TYPES[tool].tree)) ? brush - 1 : 0;
    const size = 2 * r + 1;
    const y = world.baseY(i, j) + 0.03;
    ring.position.set(world.cx(i), y, world.cz(j));
    const c = ring.children;
    c[0].position.set(0, 0, -size / 2); c[0].scale.set(size, 1, 1); c[0].rotation.y = 0;
    c[1].position.set(0, 0, size / 2); c[1].scale.set(size, 1, 1); c[1].rotation.y = 0;
    c[2].position.set(-size / 2, 0, 0); c[2].scale.set(size, 1, 1); c[2].rotation.y = Math.PI / 2;
    c[3].position.set(size / 2, 0, 0); c[3].scale.set(size, 1, 1); c[3].rotation.y = Math.PI / 2;
    ring.visible = it.kind !== 'view';
    let ok = true;
    if (it.kind === 'place') ok = world.canPlace(tool, i, j);
    else if (it.kind === 'boat') ok = world.h(i, j) === 0;
    else if (it.kind === 'demolish' || it.kind === 'rotate') ok = !!world.obj(i, j);
    ringMat.color.set(it.kind === 'strike' || it.kind === 'demolish' ? (ok || it.kind === 'strike' ? '#c4442f' : '#9a8f80') : ok ? '#2f8f7f' : '#c4442f');
    if (it.kind === 'place' && ok && !stroke) {
      const ex = world.obj(i, j);
      const fake = { type: tool, i, j, rot: tool === 'house' ? houseRotFor(i, j) : 0, floors: 1, seed: 7, state: 'ok' };
      if (ex && ex.type === tool) { if (TYPES[tool].stack && ex.floors < TYPES[tool].stack) { fake.floors = ex.floors + 1; fake.rot = ex.rot; } else { ghost.visible = false; return; } }
      const ctx = world.ctxFor(fake);
      const key = tool + JSON.stringify(ctx);
      if (key !== ghostKey) { ghost.geometry = getProto(tool, ctx, '').geo; ghostKey = key; }
      ghost.position.set(world.cx(i), world.baseY(i, j) + 0.005, world.cz(j));
      ghost.visible = true;
    } else ghost.visible = false;
  }

  // ---------- 主循环 ----------
  let last = performance.now();
  let introSpin = true;
  let timeScale = 1;
  const center = new THREE.Vector3();
  function groundAt(x, z) { const [i, j] = world.tileAt(x, z); return world.inb(i, j) ? world.baseY(i, j) : WATER_Y; }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000) * timeScale;
    last = now;
    U.uTime.value += dt;
    if (introSpin) camT.azim += dt * 0.05;
    updateCamera(dt);
    updateLights(dt);
    updateGenesis(dt);
    world.updatePops(dt);
    world.rebuildChunks();
    if (world.glowDirty) fx.setGlows(world.collectGlows());
    updateDamage(dt, U.uTime.value);
    if (growing) { growT -= dt; if (growT <= 0) { growT = 0.55; growStep(); } }
    life.update(dt, U.uTime.value, seasonIdx, L.night);
    center.set(cam.tx, 0, cam.tz);
    const span = Math.min(38, cam.view * 1.35);
    fx.weather(dt, seasonIdx, L.night, center, span, life.enabled, WEATHERS[wxIdx].id);
    rain.update(dt, WEATHERS[wxIdx].rain, center, span, groundAt, fx);
    mist.update(dt, U.uTime.value, WEATHERS[wxIdx].id === 'fog' ? 1 : 0);
    audio.setRain(Wl.rain);
    if (WEATHERS[wxIdx].id === 'rain' && Wl.rain > 0.6) {
      boltT -= dt;
      if (boltT <= 0) { boltT = 14 + Math.random() * 16; post.mat.uniforms.uFlash.value = 0.28; setTimeout(() => audio.thunderFar(), 500 + Math.random() * 900); }
    }
    fx.update(dt, U.uTime.value, groundAt);
    for (const o of world.objs.values()) if (o.wheelMesh) o.wheelMesh.rotation.x -= dt * 0.9;
    for (const s of scenery.clouds) { s.userData.a += s.userData.sp * dt * 3; s.position.x = Math.cos(s.userData.a) * s.userData.rad; s.position.z = Math.sin(s.userData.a) * s.userData.rad; s.material.color.setScalar(1 - L.night * 0.6); }
    if (fly) updateFly(dt);
    updateHover();
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on'); }
    if (saveT > 0) { saveT -= dt; if (saveT <= 0) doSave(); }
    post.mat.uniforms.uFlash.value *= Math.exp(-dt * 6);
    audio.tick(dt);
    // 点精灵缩放
    const H = renderer.domElement.height;
    if (fly) PSCALE.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(persp.fov / 2)));
    else PSCALE.value = H / cam.view;
    // 渲染
    const u = post.mat.uniforms;
    u.uOrtho.value = fly ? 0 : 1;
    u.uNear.value = activeCam.near; u.uFar.value = activeCam.far;
    renderer.setRenderTarget(rt);
    renderer.render(scene, activeCam);
    renderer.setRenderTarget(null);
    renderer.render(post.scene, post.cam);
    if (rain.lines.visible || mist.amount > 0.01) { renderer.autoClear = false; renderer.render(overlay, activeCam); renderer.autoClear = true; }
    if (wantShot) { wantShot = false; captureShot(); }
    if (iconsDirty) { iconsDirty = false; for (const k in iconCache) delete iconCache[k]; renderItems(); }
  }

  // ---------- 启动 ----------
  let savedWx = 0;
  const hadSave = load();
  if (!hadSave) genesis(false, 20261203);
  else if (world.objs.size === 0 && world.H.every((v) => v === 0)) genesis(false, 20261203);
  for (let k = 0; k < 3; k++) life.addBoat();
  setTime(0);
  setWeather(savedWx, true);
  $('#seasonBtn').textContent = SEASONS[seasonIdx].name;
  camT.view = cam.view = fitView() * 1.25;
  renderTabs();
  renderItems();
  world.rebuildChunks();
  requestAnimationFrame(frame);
  $('#enter').addEventListener('click', () => {
    audio.init();
    $('#intro').classList.add('gone');
    introSpin = false;
    camT.view = fitView();
    camT.azim = Math.round(camT.azim / (Math.PI / 4)) * (Math.PI / 4);
    audio.pluck(293.66, 0.25); audio.pluck(440, 0.2, 0.15); audio.pluck(587.33, 0.18, 0.3);
    if (pristine) setTimeout(() => $('#choose').classList.add('on'), 600);
    else setTimeout(() => toast(TOOLS[tool].hint, 4), 700);
  });
  window.__taoyuan = { camNow: cam, ortho, groundUnder(x, y) { const r = rayAt(x, y); const t = (cam.ty - r.origin.y) / r.direction.y; return r.origin.clone().addScaledVector(r.direction, t).toArray(); }, project(p) { const v = new THREE.Vector3(p[0], p[1], p[2]).project(ortho); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, setTimeScale(v) { timeScale = v; }, fx, life, world, cam: camT, setTime, setSeasonIdx, genesis, startFly, stopFly, meteor, quake, selectTool, get tool() { return tool; } };
}
