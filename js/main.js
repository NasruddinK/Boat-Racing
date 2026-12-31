import * as THREE from 'three';
import { STEP, Q, LOW, TEST } from './config.js';
import { U } from './glsl.js';
import { FIN, cx, dcx, hw, clamp, lerp, ss } from './world.js';
import { boatGeometry } from './geo.js';
import { solid } from './materials.js';
import { buildScene } from './scene.js';
import { waterMesh } from './water.js';
import { Race, CREW } from './race.js';
import { bake } from './textures.js';
import { bakeSky, skyMesh } from './sky.js';
import { Shadows } from './shadow.js';
import { Mirror } from './mirror.js';
import { Spray, TALL } from './spray.js';
import { Wake } from './wake.js';
import { Post } from './post.js';

const $ = i => document.getElementById(i), canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
renderer.autoClear = false; renderer.info.autoReset = false;
canvas.addEventListener('webglcontextrestored', () => location.reload()); // baked textures are gone, so start fresh
addEventListener('hashchange', () => location.reload());
const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = true;
const camera = new THREE.PerspectiveCamera(60, 1, .3, 3200);
const race = new Race(), input = { steer: 0, brake: false, auto: false };
let post;
let world, boats = [], water, wake, shadows, mirror, spray, W = 0, H = 0, scale = 1, time = 0, snap = true;

async function init() {
  const tick = (t, k) => { $('go').textContent = `${t}… ${Math.round(k * 100)}%`; return new Promise(r => setTimeout(r, 16)); };
  await tick('Loading', 0);
  await bake(renderer, tick);
  bakeSky(renderer); if (STEP >= 3) scene.add(skyMesh());
  if (STEP >= 6) shadows = new Shadows(renderer);
  if (STEP >= 7) mirror = new Mirror(renderer);
  if (STEP >= 2) wake = new Wake(renderer);
  world = await buildScene(scene, tick);
  const bm = solid({ side: THREE.DoubleSide, defines: { MASK: '0.', BOAT: 1 } });
  boats = CREW.map(c => { const m = new THREE.Mesh(boatGeometry(c.team, c.dark, c.helmet), bm); m.rotation.order = 'YXZ'; m.userData.cast = m.userData.boat = true; scene.add(m); return m; });
  scene.add(water = waterMesh()); if (STEP >= 9) spray = new Spray(scene);
  post = new Post(renderer); await tick('Casting off', .95); resize(); addEventListener('resize', resize);
}

function resize() {
  const w = innerWidth, h = innerHeight, dpr = TEST ? 1 : Math.min(devicePixelRatio || 1, Q.dpr, Math.sqrt((LOW ? 1.3e6 : 3.2e6) / (w * h))); camera.aspect = w / h;
  W = Math.max(2, Math.round(w * dpr * scale)); H = Math.max(2, Math.round(h * dpr * scale));
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); post.resize(W, H); TALL.value = H; mirror?.resize(W, H);
}

// ---------- Moving things ----------
const cam = { p: new THREE.Vector3(), l: new THREE.Vector3(), yaw: 0, shake: 0 };
function pose(dt) {
  race.boats.forEach((b, i) => {
    const m = boats[i], bob = Math.sin(time * 1.9 + i * 2) * .035 + Math.sin(time * 5.3 + i) * .012 * ss(5, 20, b.v);
    m.position.set(b.x, .06 + bob + .1 * ss(6, 22, b.v), b.z); m.rotation.set(b.pitch + Math.sin(time * 6.1 + i * 3) * .008 * ss(5, 20, b.v), b.yaw, b.roll);
    U.uBoats.value[i].set(b.x, b.z, Math.sin(b.yaw), Math.cos(b.yaw)); U.uBoatV.value.setComponent(i, b.v);
  });
  const b = race.player, tall = clamp(1.25 - camera.aspect, 0, .8);
  if (race.state === 'grid' && !cam.test) {
    const a = time * .06 + .5; cam.p.set(b.x + 1 + Math.sin(a) * 9, 2.1, b.z + 9 + Math.cos(a) * 2); cam.l.set(cx(-40), 2.6, -40); snap = true;
  } else {
    const k = snap ? 1 : 1 - Math.exp(-dt * 4.2); cam.yaw += ((b.yaw * .55 + b.dir * .45) - cam.yaw) * k;
    const back = 8.4 + b.v * .045 + tall * 3, up = 3.05 + tall * 1.2, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
    cam.p.set(b.x + s * back, up, b.z + c * back); cam.l.set(b.x - s * 11, 1.25 + tall * .5, b.z - c * 11);
    cam.shake = Math.max(cam.shake * Math.exp(-dt * 6), race.bump * (cam.still ? 0 : .12)); cam.p.x += Math.sin(time * 47) * cam.shake; cam.p.y += Math.sin(time * 53) * cam.shake * .6;
    if (race.state === 'finish') { cam.end = Math.min(1, (cam.end || 0) + dt * .16); const e = ss(0, 1, cam.end); cam.p.y += e * 2.6; cam.p.x += e * 5; }
    // Keep the lens out of the bridge.
    const u = 1 - ss(4, 13, Math.abs(cam.p.z - FIN)); if (u > 0) cam.p.y = lerp(cam.p.y, Math.min(cam.p.y, 4.2), u);
    snap = false;
  }
  camera.position.copy(cam.p); camera.lookAt(cam.l); camera.rotateZ(-race.player.roll * .12);
  camera.fov = 56 + 9 * ss(8, 27, b.v) + tall * 14; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  U.uFocus.value.copy(camera.position); U.uTime.value = time;
}

let lite = false, odd = false;
function render(dt) {
  renderer.info.reset();
  spray?.flush(); world.foliage.update(camera.position);
  odd = !odd; const half = lite && odd; // on slow machines shadows and reflections refresh every other frame
  if (!half) shadows?.update(scene, camera.position, dir, world.foliage.version);
  if (!half) mirror?.render(scene, camera, [water, ...(spray?.meshes || [])]);
  renderer.setRenderTarget(post.scene); renderer.setClearColor(new THREE.Color(.62, .55, .55), 1); renderer.clear(); renderer.render(scene, camera);
  post.render(camera, dt);
}

// ---------- Screen furniture ----------
const nth = n => n + ['st', 'nd', 'rd', 'th'][Math.min(n, 4) - 1], clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
$('course').innerHTML = CREW.map(c => `<i style="background:#${c.team.toString(16).padStart(6, '0')}"></i>`).join('');
const dots = [...$('course').children]; let last = {};
const put = (id, html) => { if (last[id] !== html) $(id).innerHTML = last[id] = html; };
function hud() {
  const p = race.player; put('place', `${nth(race.place(p))}<small>of 4</small>`); put('clock', `${clock(Math.max(0, p.done ? p.time : race.t))}<small>${Math.round(p.v * 1.94)} knots${p.draft > .5 && !p.done ? ', drafting' : ''}</small>`);
  race.boats.forEach((b, i) => dots[i].style.left = clamp(b.z / FIN) * 100 + '%');
  put('call', race.state === 'race' ? race.t < -3 ? '' : race.t < 0 ? String(Math.ceil(-race.t)) : race.t < .9 ? 'Go' : '' : '');
  if (race.state === 'finish') {
    if (!last.end && race.t > race.player.time + 1.6) { last.end = 1; const n = race.place(p); $('verdict').textContent = ['First under the bridge', 'Second, close behind', 'Third today', 'Fourth, last one home'][n - 1]; $('end').hidden = false; $('hud').classList.remove('on'); $('again').focus({ preventScroll: true }); }
    if (last.end) put('results', [...race.boats].sort((a, b) => race.place(a) - race.place(b)).map((b, i) => `<li class="${b.i ? '' : 'me'}"><span>${i + 1}</span><span>${CREW[b.i].name}</span><span>${b.done ? clock(b.time) : 'still racing'}</span></li>`).join(''));
  }
}
function start() { race.start(); snap = true; cam.end = 0; last = {}; $('menu').hidden = $('end').hidden = true; $('hud').classList.add('on'); document.activeElement?.blur(); }
$('go').onclick = $('again').onclick = start;

const keys = new Set(), touches = new Map();
const steer = () => { let l = keys.has('ArrowLeft') || keys.has('KeyA'), r = keys.has('ArrowRight') || keys.has('KeyD'); for (const x of touches.values()) x < innerWidth / 2 ? l = true : r = true; input.steer = (l ? 1 : 0) - (r ? 1 : 0); input.brake = keys.has('ArrowDown') || keys.has('KeyS'); };
addEventListener('keydown', e => { if (/^Arrow/.test(e.code)) e.preventDefault(); keys.add(e.code); steer(); });
addEventListener('keyup', e => { keys.delete(e.code); steer(); });
addEventListener('pointerdown', e => { if (e.target.closest?.('button')) return; touches.set(e.pointerId, e.clientX); steer(); });
addEventListener('pointermove', e => { if (touches.has(e.pointerId)) { touches.set(e.pointerId, e.clientX); steer(); } });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { touches.delete(e.pointerId); steer(); });
addEventListener('blur', () => { keys.clear(); touches.clear(); steer(); });
addEventListener('contextmenu', e => e.preventDefault());

const dir = new THREE.Vector3();
function step(dt) { time += dt; const n = race.update(dt, input); pose(dt); camera.getWorldDirection(dir).setY(0).normalize(); spray?.update(dt, time, race.boats, camera.position); if (!skip) wake?.step(n, camera.position, dir); }
let skip = false;

if (new URLSearchParams(location.search).has('debug')) window.__dbg = () => ({ x: +race.player.x.toFixed(2), z: +race.player.z.toFixed(1), yaw: +race.player.yaw.toFixed(3), scale: +scale.toFixed(2), lite });
init().then(() => {
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches; cam.still = calm;
  pose(0); render(1 / 60); // compile every shader before the button wakes up
  $('go').disabled = false; $('go').textContent = 'Start race';
  if (TEST) {
    document.head.insertAdjacentHTML('beforeend', '<style>*{transition:none!important}</style>');
    window.__g = { race, input, cam, camera, renderer, get post() { return post; }, U, start, scene, get scale() { return scale; }, fast(s, auto = true) { input.auto = auto; for (let t = 0; t < s; t += 1 / 30) { skip = t < s - 5; step(1 / 30); if (skip) spray?.flush(); } skip = false; hud(); input.auto = false; }, frame(dt = 1 / 30) { step(dt); render(dt); hud(); return renderer.info.render.triangles; } };
    return;
  }
  // Adaptive resolution: drop quickly when frames run long, climb back slowly, and remember what was too much.
  let prev = performance.now(), n = -10, sum = 0, good = 0, cap = 1;
  const adapt = raw => {
    if (raw > 1.5) return; /* tab was hidden */ if (++n <= 0) return; sum += raw; if (n < 30 && sum < .8) return; const avg = sum / n; n = 0; sum = 0;
    if (avg > 1 / 50) { good = 0; if (scale > Q.minScale) { cap = Math.max(Q.minScale, scale * .96); scale = Math.max(Q.minScale, scale * clamp(Math.sqrt(1 / 57 / avg), .7, .92)); resize(); n = -6; } else lite = true; }
    else if (avg < 1 / 56 && scale < cap - .03 && ++good > 12) { good = 0; scale = Math.min(cap, scale * 1.08); resize(); n = -6; }
  };
  renderer.setAnimationLoop(() => { const now = performance.now(), raw = (now - prev) / 1000, dt = clamp(raw, .001, .1); prev = now; step(dt); render(dt); hud(); adapt(raw); });
}).catch(e => { console.error(e); $('go').textContent = 'This browser could not start WebGL 2'; });
