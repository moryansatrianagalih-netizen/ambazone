// ===== SCENE, MAP, COLLISION =====
// ===== SETUP =====
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setScissorTest(true);
document.body.insertBefore(renderer.domElement, document.body.firstChild);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b6d9);
scene.fog = new THREE.Fog(0x87b6d9, 60, 160);

scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 0.8);
sun.position.set(30, 50, 20);
scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshLambertMaterial({ color: 0x7a8f5a }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const grid = new THREE.GridHelper(120, 24, 0x445533, 0x556644);
grid.position.y = 0.01;
scene.add(grid);

const WIN_KILLS = 10;
const DASH_SPEED = 24;
const DASH_TIME = 0.2;
const DASH_CD = 1.2;


// ===== MAP (seed tetap) =====
const colliders = [];
function addBox(cx, cz, w, d, h, color) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
  mesh.position.set(cx, h / 2, cz);
  scene.add(mesh);
  colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, top: h });
}
addBox(0, -61, 122, 2, 8, 0x665544);
addBox(0, 61, 122, 2, 8, 0x665544);
addBox(-61, 0, 2, 122, 8, 0x665544);
addBox(61, 0, 2, 122, 8, 0x665544);

let seed = 11;
function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
const palette = [0x8a7f6a, 0x6b7a8a, 0x9a6b4f, 0x7d8a5f];
for (let i = 0; i < 20; i++) {
  const w = 2 + rnd() * 4, d = 2 + rnd() * 4, h = 1.5 + rnd() * 2.5;
  const x = -32 + rnd() * 64, z = -45 + rnd() * 90;
  if (Math.abs(x) < 8 && Math.abs(z) < 8) continue;
  addBox(x, z, w, d, h, palette[i % palette.length]);
}

const SPAWNS = [{ x: -40, z: -20 }, { x: -40, z: 20 }, { x: 40, z: -20 }, { x: 40, z: 20 }];

// ===== RAY & COLLISION =====
function rayBox(o, d, b) {
  let tmin = 0, tmax = Infinity;
  const mins = [b.minX, 0, b.minZ], maxs = [b.maxX, b.top, b.maxZ];
  const os = [o.x, o.y, o.z], ds = [d.x, d.y, d.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ds[i]) < 1e-9) {
      if (os[i] < mins[i] || os[i] > maxs[i]) return Infinity;
    } else {
      let t1 = (mins[i] - os[i]) / ds[i];
      let t2 = (maxs[i] - os[i]) / ds[i];
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  return tmin;
}

function traceRay(o, d, target) {
  let best = Infinity;
  for (const c of colliders) {
    const t = rayBox(o, d, c);
    if (t < best) best = t;
  }
  let hit = false, head = false;
  if (!target.dead) {
    const b = { minX: target.pos.x - target.r, maxX: target.pos.x + target.r, minZ: target.pos.z - target.r, maxZ: target.pos.z + target.r, top: target.h };
    const t = rayBox(o, d, b);
    if (t < best) {
      best = t;
      hit = true;
      head = (o.y + d.y * t) > target.pos.y + 1.4;
    }
  }
  return { t: best, hit, head };
}

function blocked(x, y, z, r, h) {
  for (const c of colliders) {
    if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ && y < c.top && y + h > 0) return true;
  }
  return false;
}

function moveWith(e, dx, dz) {
  if (!blocked(e.pos.x + dx, e.pos.y, e.pos.z, e.r, e.h)) e.pos.x += dx;
  if (!blocked(e.pos.x, e.pos.y, e.pos.z + dz, e.r, e.h)) e.pos.z += dz;
}
// ===== SENJATA & MODEL SENJATA =====
// ===== SENJATA =====
const WEAPONS = [
  { name: 'Pistol',  model: 'pistol',  cd: 0.22,  dmg: 25, headMul: 4, pellets: 1, spread: 0,    auto: false, kick: 0.03 },
  { name: 'SMG',     model: 'smg',     cd: 0.085, dmg: 12, headMul: 3, pellets: 1, spread: 0.05, auto: true,  kick: 0.012 },
  { name: 'Shotgun', model: 'shotgun', cd: 0.75,  dmg: 12, headMul: 2, pellets: 7, spread: 0.12, auto: false, kick: 0.07 },
  { name: 'Sniper',  model: 'sniper',  cd: 1.3,   dmg: 90, headMul: 2, pellets: 1, spread: 0,    auto: false, kick: 0.09 }
];
// ===== MODEL SENJATA (per jenis) =====
function makeGun(color, type) {
  const g = new THREE.Group();
  const metal = new THREE.MeshLambertMaterial({ color });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
  const add = (geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    g.add(m);
  };
  const cyl = (r, len) => new THREE.CylinderGeometry(r, r, len, 10);
  let tip;

  if (type === 'pistol') {
    add(new THREE.BoxGeometry(0.12, 0.14, 0.42), metal, 0, 0, -0.2);
    add(cyl(0.025, 0.3), dark, 0, 0.01, -0.45, Math.PI / 2);
    add(new THREE.BoxGeometry(0.07, 0.2, 0.09), dark, 0, -0.15, -0.05, 0.25);
    tip = -0.64;
  } else if (type === 'smg') {
    add(new THREE.BoxGeometry(0.12, 0.14, 0.55), metal, 0, 0, -0.22);
    add(cyl(0.025, 0.35), dark, 0, 0.01, -0.6, Math.PI / 2);
    add(new THREE.BoxGeometry(0.07, 0.2, 0.09), dark, 0, -0.16, -0.02, 0.25);
    add(new THREE.BoxGeometry(0.07, 0.25, 0.1), dark, 0, -0.2, -0.2);
    tip = -0.8;
  } else if (type === 'shotgun') {
    add(new THREE.BoxGeometry(0.13, 0.14, 0.6), metal, 0, 0, -0.25);
    add(cyl(0.04, 0.6), dark, 0, 0.02, -0.75, Math.PI / 2);
    add(new THREE.BoxGeometry(0.1, 0.07, 0.22), dark, 0, -0.07, -0.6);
    add(new THREE.BoxGeometry(0.07, 0.2, 0.09), dark, 0, -0.16, -0.02, 0.25);
    tip = -1.08;
  } else { // sniper
    add(new THREE.BoxGeometry(0.12, 0.14, 0.5), metal, 0, 0, -0.25);
    add(cyl(0.022, 0.95), dark, 0, 0.01, -0.85, Math.PI / 2);
    add(cyl(0.035, 0.28), dark, 0, 0.12, -0.3, Math.PI / 2);
    add(new THREE.BoxGeometry(0.07, 0.2, 0.09), dark, 0, -0.16, -0.02, 0.25);
    tip = -1.33;
  }

  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  flash.position.set(0, 0.01, tip - 0.02);
  flash.visible = false;
  g.add(flash);
  return { group: g, flash };
}
// ===== EFEK SUARA =====
// ===== EFEK SUARA (Web Audio, tanpa file luar) =====
let actx = null;
let muted = false;
function initAudio() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
}
function noiseBuf(dur) {
  const len = Math.floor(actx.sampleRate * dur);
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  return buf;
}
function playNoise(dur, freq, vol, type) {
  if (!actx || muted) return;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf(dur);
  const f = actx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = actx.createGain();
  g.gain.value = vol;
  src.connect(f);
  f.connect(g);
  g.connect(actx.destination);
  src.start();
}
function playTone(freq, freqEnd, dur, vol, type) {
  if (!actx || muted) return;
  const o = actx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, actx.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), actx.currentTime + dur);
  const g = actx.createGain();
  g.gain.setValueAtTime(vol, actx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
  o.connect(g);
  g.connect(actx.destination);
  o.start();
  o.stop(actx.currentTime + dur);
}
const SFX = {
  shot(model) {
    if (model === 'sniper') { playNoise(0.25, 3000, 0.9, 'highpass'); playTone(180, 60, 0.3, 0.25, 'sawtooth'); }
    else if (model === 'shotgun') { playNoise(0.4, 900, 1.0, 'lowpass'); playTone(120, 40, 0.35, 0.3, 'triangle'); }
    else if (model === 'smg') { playNoise(0.06, 2500, 0.5, 'highpass'); playTone(260, 120, 0.05, 0.12, 'square'); }
    else { playNoise(0.1, 2000, 0.6, 'highpass'); playTone(220, 90, 0.08, 0.18, 'square'); }
  },
  hit() { playTone(900, 300, 0.12, 0.25, 'triangle'); },
  headshot() { playTone(1400, 500, 0.18, 0.3, 'sine'); },
  hurt() { playTone(200, 80, 0.2, 0.3, 'sawtooth'); },
  die() { playTone(400, 40, 0.8, 0.4, 'sawtooth'); },
  dash() { playNoise(0.22, 400, 0.5, 'bandpass'); },
  switch() { playTone(1200, 1200, 0.03, 0.12, 'square'); },
  start() { playTone(440, 880, 0.25, 0.2, 'triangle'); }
};

addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !e.repeat) {
    muted = !muted;
    showMsg(muted ? 'Suara: mati' : 'Suara: nyala', 1);
  }
});
// ===== PEMAIN, TEMBAK, UPDATE, HUD =====
// ===== PEMAIN =====
function makePlayer(idx, name, bodyColor) {
  const p = {
    idx, name,
    layerAv: idx + 1,
    layerGun: idx + 3,
    pos: new THREE.Vector3(), r: 0.4, h: 1.7, vy: 0, onGround: true,
    yaw: 0, pitch: 0, kick: 0,
    hp: 100, dead: false, respawn: 0, dyingT: 0,
    moving: false, shootCd: 0, bobT: 0,
    kills: 0, deaths: 0,
    weapon: 0, fireWas: false,
    dashT: 0, dashCd: 0, dashX: 0, dashZ: 0, dashWas: false,
    recoil: 0, flashT: 0, avRecoil: 0, avFlashT: 0, hitT: 0,
    cam: new THREE.PerspectiveCamera(70, (innerWidth / 2) / innerHeight, 0.1, 300),
    av: new THREE.Group(),
    fpGuns: [], enGuns: [],
    base: new THREE.Vector3(0.25, -0.22, -0.5)
  };
  p.cam.rotation.order = 'YXZ';
  p.av.rotation.order = 'YXZ';
  scene.add(p.cam);

  // Avatar yang dilihat lawan
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.4), new THREE.MeshLambertMaterial({ color: bodyColor }));
  body.position.y = 0.85;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshLambertMaterial({ color: 0xffd9b3 }));
  head.position.y = 1.55;
  p.av.add(body, head);

  WEAPONS.forEach(w => {
    const eg = makeGun(0x333333, w.model);
    eg.group.position.set(0.25, 1.0, -0.3);
    eg.group.visible = false;
    p.av.add(eg.group);
    p.enGuns.push(eg);

    const fg = makeGun(0x2b2b2b, w.model);
    fg.group.position.copy(p.base);
    fg.group.visible = false;
    p.cam.add(fg.group);
    p.fpGuns.push(fg);
  });

  scene.add(p.av);
  p.av.traverse(o => o.layers.set(p.layerAv));
  p.fpGuns.forEach(g => g.group.traverse(o => o.layers.set(p.layerGun)));
  p.fpGuns[0].group.visible = true;
  p.enGuns[0].group.visible = true;
  return p;
}

const players = [
  makePlayer(0, 'P1', 0xe67e22),
  makePlayer(1, 'P2', 0x9b59b6)
];
players.forEach((p, i) => {
  const other = players[1 - i];
  p.cam.layers.set(0);
  p.cam.layers.enable(other.layerAv);
  p.cam.layers.enable(p.layerGun);
});

function setWeapon(p, i) {
  p.weapon = i;
  p.fpGuns.forEach((g, k) => g.group.visible = k === i);
  p.enGuns.forEach((g, k) => g.group.visible = k === i);
  p.shootCd = Math.max(p.shootCd, 0.3);
  if (p === players[0] || p === players[1]) SFX.switch();
}

function spawnAt(p, s, faceTarget) {
  p.pos.set(s.x, 0, s.z);
  p.vy = 0;
  p.onGround = true;
  p.hp = 100;
  p.dead = false;
  p.dyingT = 0;
  p.respawn = 0;
  p.dashT = 0;
  if (faceTarget) {
    const dx = faceTarget.pos.x - s.x, dz = faceTarget.pos.z - s.z;
    p.yaw = Math.atan2(-dx, -dz);
  }
}

function respawn(p) {
  const other = players[1 - p.idx];
  const far = SPAWNS.filter(s => Math.hypot(s.x - other.pos.x, s.z - other.pos.z) > 30);
  const pool = far.length ? far : SPAWNS;
  const s = pool[Math.floor(Math.random() * pool.length)];
  spawnAt(p, s, other);
}

spawnAt(players[0], SPAWNS[0], players[1]);
spawnAt(players[1], SPAWNS[3], players[0]);

// ===== EFEK =====
const tracers = [];
function tracer(a, b, color) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
  scene.add(line);
  tracers.push({ line, life: 0.08 });
}
function updateTracers(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    tracers[i].life -= dt;
    if (tracers[i].life <= 0) {
      scene.remove(tracers[i].line);
      tracers[i].line.geometry.dispose();
      tracers.splice(i, 1);
    }
  }
}

const msgEl = document.getElementById('msg');
let msgTimer = 0;
function showMsg(text, dur) { msgEl.textContent = text; msgTimer = dur; }

// Sebar acak untuk peluru (SMG & shotgun)
function spreadDir(dir, s) {
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();
  return dir.clone()
    .addScaledVector(right, (Math.random() - 0.5) * 2 * s)
    .addScaledVector(up, (Math.random() - 0.5) * 2 * s)
    .normalize();
}

// ===== TEMBAK & DAMAGE =====
function shoot(p) {
  const W = WEAPONS[p.weapon];
  if (p.dead || p.shootCd > 0) return;
  p.shootCd = W.cd;
  p.recoil = 1;
  p.flashT = 0.06;
  p.avRecoil = 1;
  p.avFlashT = 0.06;
  p.kick = Math.min(0.12, p.kick + W.kick);
  SFX.shot(W.model);

  const gun = p.fpGuns[p.weapon];
  const origin = new THREE.Vector3(p.pos.x, p.pos.y + 1.6, p.pos.z);
  const dir = new THREE.Vector3();
  p.cam.getWorldDirection(dir);

  const target = players[1 - p.idx];
  for (let i = 0; i < W.pellets; i++) {
    const d = W.spread > 0 ? spreadDir(dir, W.spread) : dir.clone();
    const r = traceRay(origin, d, target);
    tracer(origin.clone().addScaledVector(d, 0.6), origin.clone().addScaledVector(d, Math.min(r.t, 200)), 0xffee88);
    if (r.hit) {
      if (r.head) SFX.headshot(); else SFX.hit();
      hurt(target, r.head ? W.dmg * W.headMul : W.dmg, p);
    }
  }
}

function hurt(t, dmg, attacker) {
  if (t.dead) return;
  t.hp -= dmg;
  attacker.hitT = 0.15;
  if (t.hp > 0) SFX.hurt();
  if (t.hp <= 0) {
    SFX.die();
    t.hp = 0;
    t.dead = true;
    t.dyingT = 0;
    t.respawn = 2.8;
    t.deaths++;
    attacker.kills++;
    showMsg(attacker.name + ' menembak ' + t.name, 1.5);
    if (attacker.kills >= WIN_KILLS) {
      showMsg(attacker.name + ' MENANG!', 4);
      winTimer = 4;
    }
  }
}
let winTimer = 0;

// ===== UPDATE =====
function updatePlayer(p, dt, c) {
  p.shootCd = Math.max(0, p.shootCd - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  if (c.weapon >= 0 && c.weapon !== p.weapon) setWeapon(p, c.weapon);
  if (p.dead) { p.dashWas = c.dash; p.fireWas = c.fire; return; }

  p.yaw -= c.turn * 2.5 * dt;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let mx = fx * c.f + rx * c.s;
  let mz = fz * c.f + rz * c.s;
  const len = Math.hypot(mx, mz);
  p.moving = len > 0;

  // Dash: tekan sekali, meluncur ke arah gerak (atau arah pandang jika diam)
  if (c.dash && !p.dashWas && p.dashCd <= 0) {
    const dx = len > 0 ? mx / len : fx;
    const dz = len > 0 ? mz / len : fz;
    p.dashX = dx * DASH_SPEED;
    p.dashZ = dz * DASH_SPEED;
    p.dashT = DASH_TIME;
    p.dashCd = DASH_CD;
    SFX.dash();
  }
  p.dashWas = c.dash;

  if (p.dashT > 0) {
    p.dashT -= dt;
    mx = p.dashX * dt;
    mz = p.dashZ * dt;
  } else if (len > 0) {
    mx = mx / len * 6 * dt;
    mz = mz / len * 6 * dt;
  } else {
    mx = 0; mz = 0;
  }
  moveWith(p, mx, mz);

  p.vy -= 20 * dt;
  if (c.jump && p.onGround) {
    p.vy = 7;
    p.onGround = false;
  }
  p.pos.y += p.vy * dt;
  if (p.pos.y <= 0) {
    p.pos.y = 0;
    p.vy = 0;
    p.onGround = true;
  }

  // Senjata auto ditembak terus saat ditahan; lainnya sekali per klik
  if (c.fire && (WEAPONS[p.weapon].auto || !p.fireWas)) shoot(p);
  p.fireWas = c.fire;
}

function updateDeath(p, dt) {
  if (p.dead) {
    p.dyingT = Math.min(1, p.dyingT + dt * 1.8);
    p.respawn -= dt;
    if (p.respawn <= 0) respawn(p);
  }
}

function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

function updateAvatar(p) {
  const e = p.dead ? easeOut(p.dyingT) : 0;
  p.av.position.set(p.pos.x, e * 0.25, p.pos.z);
  p.av.rotation.set(-e * Math.PI / 2, p.yaw, 0);
  p.av.visible = !(p.dead && p.dyingT >= 1 && p.respawn < 0.2);
}

function updateGuns(p, dt) {
  p.recoil = Math.max(0, p.recoil - dt * 9);
  p.avRecoil = Math.max(0, p.avRecoil - dt * 9);
  p.flashT = Math.max(0, p.flashT - dt);
  p.avFlashT = Math.max(0, p.avFlashT - dt);
  p.kick = Math.max(0, p.kick - dt * 6);
  p.hitT = Math.max(0, p.hitT - dt);

  if (p.moving && !p.dead) p.bobT += dt * 9;
  const bobY = p.moving && !p.dead ? Math.sin(p.bobT) * 0.012 : 0;
  const bobX = p.moving && !p.dead ? Math.cos(p.bobT * 0.5) * 0.008 : 0;

  p.fpGuns.forEach((g, k) => {
    const cur = k === p.weapon;
    g.flash.visible = cur && p.flashT > 0 && !p.dead;
    if (!cur) return;
    const ads = p.ads || 0;
    g.group.position.set(p.base.x * (1 - 0.9 * ads) + bobX, p.base.y + 0.07 * ads + bobY, p.base.z + p.recoil * 0.06);
    g.group.rotation.x = p.recoil * 0.15;
    if (g.flash.visible) g.flash.scale.setScalar(0.8 + Math.random() * 0.5);
  });

  p.enGuns.forEach((g, k) => {
    const cur = k === p.weapon;
    g.flash.visible = cur && p.avFlashT > 0;
    if (!cur) return;
    g.group.position.set(0.25, 1.0, -0.3 + p.avRecoil * 0.08);
    g.group.rotation.x = p.pitch + p.avRecoil * 0.15;
  });
}

const scopeEl = document.createElement('div');
scopeEl.className = 'scopeov';
document.getElementById('h0').appendChild(scopeEl);

function updateCam(p) {
  const e = p.dead ? easeOut(p.dyingT) : 0;
  p.cam.position.set(p.pos.x, p.pos.y + 1.6 - e * 1.0, p.pos.z);
  const dashRoll = p.dashT > 0 ? 0.06 : 0;
  p.cam.rotation.set(p.pitch + p.kick - e * 0.7, p.yaw, e * 1.0 + dashRoll);

  const scopeOn = p === players[0] && scoping && !p.dead;
  const sniperScope = scopeOn && WEAPONS[p.weapon].model === 'sniper';
  p.ads = (p.ads || 0) + ((scopeOn ? 1 : 0) - (p.ads || 0)) * 0.2;

  const targetFov = sniperScope ? 22 : scopeOn ? 50 : (p.dashT > 0 ? 82 : 70);
  if (p.cam.fov !== targetFov) {
    p.cam.fov = targetFov;
    p.cam.updateProjectionMatrix();
  }

  if (p === players[0]) {
    scopeEl.style.display = sniperScope ? 'block' : 'none';
    document.querySelector('#h0 .cross').style.display = sniperScope ? 'none' : 'block';
  }
  p.fpGuns[p.weapon].group.visible = !sniperScope;
}

function updateHud(p) {
  const el = document.getElementById('h' + p.idx);
  el.querySelector('.k').textContent = p.kills;
  el.querySelector('.d').textContent = p.deaths;
  el.querySelector('.hpf').style.width = p.hp + '%';
  el.querySelector('.wpn').textContent = 'Senjata: ' + WEAPONS[p.weapon].name + ' (' + (p.weapon + 1) + '/4)';
  el.querySelector('.dash').textContent = p.dashCd > 0 ? 'Dash: ' + p.dashCd.toFixed(1) + 's' : 'Dash: siap';
  el.querySelector('.rs').textContent = p.dead ? 'Respawn dalam ' + Math.ceil(Math.max(0, p.respawn)) + ' detik...' : '';
  el.querySelector('.fade').style.opacity = p.dead ? easeOut(p.dyingT) * 0.85 : 0;
  el.querySelector('.cross').classList.toggle('hit', p.hitT > 0);
}
// ===== BOT =====
// ===== BOT (mode 1 pemain) =====
const botState = { strafeT: 0, strafeDir: 1, pulse: 0 };

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function ctrlBot(p, t, dt) {
  const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  const wantYaw = Math.atan2(-dx, -dz);
  const yawDiff = wrapAngle(wantYaw - p.yaw);

  // Arahkan pitch ke badan lawan
  const eyeY = p.pos.y + 1.6;
  const wantPitch = Math.atan2(t.pos.y + 1.2 - eyeY, dist);
  p.pitch += Math.max(-3 * dt, Math.min(3 * dt, wantPitch - p.pitch));

  botState.strafeT -= dt;
  if (botState.strafeT <= 0) {
    botState.strafeDir = -botState.strafeDir;
    botState.strafeT = 0.8 + Math.random() * 1.2;
  }
  botState.pulse += dt;

  // Tembak hanya jika sudah mengarah dan tidak terhalang dinding
  const dir = new THREE.Vector3(
    -Math.sin(p.yaw) * Math.cos(p.pitch),
    Math.sin(p.pitch),
    -Math.cos(p.yaw) * Math.cos(p.pitch)
  );
  const origin = new THREE.Vector3(p.pos.x, eyeY, p.pos.z);
  const los = Math.abs(yawDiff) < 0.15 && !t.dead && traceRay(origin, dir, t).hit;
  const fire = los && Math.floor(botState.pulse * 3) % 2 === 0;

  const close = dist <= 12;
  return {
    f: close ? 0 : 1,
    s: close ? botState.strafeDir : 0,
    turn: Math.max(-1, Math.min(1, -yawDiff * 4)),
    jump: false,
    dash: close && Math.random() < dt * 0.5,
    fire,
    weapon: dist < 12 ? 2 : (dist > 35 ? 3 : 0)
  };
}
// ===== INPUT & MENU =====
// ===== INPUT =====
const keys = {};
let mouseDown = false;
let scoping = false;
let playing = false;
let mode = 'duo';

function ctrlP1() {
  let w = -1;
  for (let i = 0; i < WEAPONS.length; i++) if (keys['Digit' + (i + 1)]) w = i;
  return {
    f: (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0) - touch.my,
    s: (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0) + touch.mx,
    turn: 0,
    jump: !!keys['Space'] || touch.jump,
    dash: !!keys['ShiftLeft'] || touch.dash,
    fire: mouseDown || touch.fire,
    weapon: w
  };
}
function ctrlP2() {
  let w = -1;
  for (let i = 0; i < WEAPONS.length; i++) if (keys['Numpad' + (i + 1)]) w = i;
  return {
    f: (keys['ArrowUp'] ? 1 : 0) - (keys['ArrowDown'] ? 1 : 0),
    s: 0,
    turn: (keys['ArrowRight'] ? 1 : 0) - (keys['ArrowLeft'] ? 1 : 0),
    jump: !!keys['Numpad0'],
    dash: !!keys['ShiftRight'],
    fire: !!(keys['Enter'] || keys['ControlRight']),
    weapon: w
  };
}

const menuEl = document.getElementById('menu');
const menuBtn = document.getElementById('menuBtn');
const mainBtns = document.getElementById('mainBtns');

function lockMouse() {
  if (isTouch || !document.body.requestPointerLock) return;
  const p = document.body.requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}

function startGame(m) {
  mode = m;
  playing = true;
  initAudio();
  SFX.start();
  document.body.classList.add('ingame');
  document.getElementById('howto').style.display = 'none';
  players[1].name = m === 'solo' ? 'BOT' : 'P2';
  const solo = m === 'solo';
  document.getElementById('h0').style.width = solo ? '100%' : '50%';
  document.getElementById('h1').style.display = solo ? 'none' : 'block';
  players[0].cam.aspect = (solo ? innerWidth : innerWidth / 2) / innerHeight;
  players[0].cam.updateProjectionMatrix();
  document.querySelector('#h1 .name').textContent = m === 'solo' ? 'BOT' : 'P2 · Panah + Enter';
  mainBtns.style.display = 'none';
  menuBtn.style.display = 'none';
  menuEl.style.display = 'none';
  lockMouse();
}

let pendingMode = 'duo';
function showHowto(m) {
  pendingMode = m;
  mainBtns.style.display = 'none';
  document.getElementById('howto').style.display = 'flex';
}
document.getElementById('soloBtn').addEventListener('click', () => showHowto('solo'));
document.getElementById('duoBtn').addEventListener('click', () => showHowto('duo'));
document.getElementById('goBtn').addEventListener('click', () => startGame(pendingMode));
document.getElementById('backBtn').addEventListener('click', () => {
  document.getElementById('howto').style.display = 'none';
  mainBtns.style.display = 'flex';
});

menuBtn.addEventListener('click', () => {
  document.body.classList.add('ingame');
  menuEl.style.display = 'none';
  menuBtn.style.display = 'none';
  lockMouse();
});

document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && playing) {
    mainBtns.style.display = 'none';
    menuBtn.style.display = 'block';
    menuEl.style.display = 'flex';
  }
});

document.addEventListener('mousemove', e => {
  if (!document.pointerLockElement) return;
  const p1 = players[0];
  const sens = scoping ? 0.0018 : 0.004;
  p1.yaw -= e.movementX * sens;
  p1.pitch -= e.movementY * sens;
  p1.pitch = Math.max(-1.5, Math.min(1.5, p1.pitch));
});

document.addEventListener('mousedown', e => {
  if (!document.pointerLockElement) return;
  if (e.button === 0) mouseDown = true;
  if (e.button === 2) scoping = true;
});
document.addEventListener('mouseup', e => {
  if (e.button === 0) mouseDown = false;
  if (e.button === 2) scoping = false;
});
document.addEventListener('contextmenu', e => e.preventDefault());

// Scroll mouse untuk ganti senjata P1
addEventListener('wheel', e => {
  if (!playing) return;
  const p = players[0];
  const next = (p.weapon + (e.deltaY > 0 ? 1 : -1) + WEAPONS.length) % WEAPONS.length;
  setWeapon(p, next);
}, { passive: true });

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => keys[e.code] = false);

addEventListener('resize', () => {
  const w = mode === 'solo' ? innerWidth : innerWidth / 2;
  players.forEach(p => { p.cam.aspect = w / innerHeight; p.cam.updateProjectionMatrix(); });
  renderer.setSize(innerWidth, innerHeight);
});
// ===== SENTUH (HP) =====
// ===== KONTROL SENTUH (HP) =====
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const touch = { mx: 0, my: 0, fire: false, jump: false, dash: false };
if (isTouch) {
  document.body.classList.add('touch');
  document.getElementById('touch').style.display = 'block';
  document.getElementById('duoBtn').style.display = 'none';
}

const joy = document.getElementById('joy');
const knob = document.getElementById('knob');
const lookArea = document.getElementById('lookArea');
const JOY_R = 60;
let joyId = null, joyCx = 0, joyCy = 0;
let lookId = null, lookX = 0, lookY = 0;

function moveJoy(t) {
  let dx = t.clientX - joyCx, dy = t.clientY - joyCy;
  const d = Math.hypot(dx, dy);
  if (d > JOY_R) { dx = dx / d * JOY_R; dy = dy / d * JOY_R; }
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  touch.mx = dx / JOY_R;
  touch.my = dy / JOY_R;
}

joy.addEventListener('touchstart', e => {
  e.preventDefault();
  const t = e.changedTouches[0];
  joyId = t.identifier;
  const r = joy.getBoundingClientRect();
  joyCx = r.left + r.width / 2;
  joyCy = r.top + r.height / 2;
  moveJoy(t);
}, { passive: false });

lookArea.addEventListener('touchstart', e => {
  e.preventDefault();
  const t = e.changedTouches[0];
  if (lookId === null) { lookId = t.identifier; lookX = t.clientX; lookY = t.clientY; }
}, { passive: false });

addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) { e.preventDefault(); moveJoy(t); }
    if (t.identifier === lookId) {
      e.preventDefault();
      const p1 = players[0];
      p1.yaw -= (t.clientX - lookX) * 0.006;
      p1.pitch -= (t.clientY - lookY) * 0.006;
      p1.pitch = Math.max(-1.5, Math.min(1.5, p1.pitch));
      lookX = t.clientX;
      lookY = t.clientY;
    }
  }
}, { passive: false });

function endTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) { joyId = null; touch.mx = 0; touch.my = 0; knob.style.transform = ''; }
    if (t.identifier === lookId) lookId = null;
  }
}
addEventListener('touchend', endTouch);
addEventListener('touchcancel', endTouch);

function hold(id, down, up) {
  const el = document.getElementById(id);
  el.addEventListener('touchstart', e => { e.preventDefault(); down(); }, { passive: false });
  el.addEventListener('touchend', e => { e.preventDefault(); up(); }, { passive: false });
  el.addEventListener('touchcancel', () => up());
}
const noop = () => {};
hold('btnFire', () => touch.fire = true, () => touch.fire = false);
hold('btnJump', () => touch.jump = true, () => touch.jump = false);
hold('btnDash', () => touch.dash = true, () => touch.dash = false);
hold('btnScope', () => scoping = true, () => scoping = false);
hold('btnWpn', () => { if (playing) setWeapon(players[0], (players[0].weapon + 1) % WEAPONS.length); }, noop);
hold('btnPause', () => { if (playing) showPause(); }, noop);

function showPause() {
  document.body.classList.remove('ingame');
  mainBtns.style.display = 'none';
  menuBtn.style.display = 'block';
  menuEl.style.display = 'flex';
}
// ===== RENDER & LOOP =====
// ===== RENDER SPLIT SCREEN =====
function render() {
  if (mode === 'solo') {
    renderer.setViewport(0, 0, innerWidth, innerHeight);
    renderer.setScissor(0, 0, innerWidth, innerHeight);
    renderer.render(scene, players[0].cam);
    return;
  }
  const hw = Math.floor(innerWidth / 2);
  const H = innerHeight;
  renderer.setViewport(0, 0, hw, H);
  renderer.setScissor(0, 0, hw, H);
  renderer.render(scene, players[0].cam);

  renderer.setViewport(hw, 0, innerWidth - hw, H);
  renderer.setScissor(hw, 0, innerWidth - hw, H);
  renderer.render(scene, players[1].cam);
}

// ===== LOOP =====
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (playing) {
    if (winTimer > 0) {
      winTimer -= dt;
      if (winTimer <= 0) {
        players.forEach(p => { p.kills = 0; p.deaths = 0; });
      }
    } else {
      updatePlayer(players[0], dt, ctrlP1());
      updatePlayer(players[1], dt, mode === 'solo' ? ctrlBot(players[1], players[0], dt) : ctrlP2());
    }
    players.forEach(p => updateDeath(p, dt));
  }

  players.forEach(p => {
    updateAvatar(p);
    updateGuns(p, dt);
    updateCam(p);
    updateHud(p);
  });
  updateTracers(dt);

  if (msgTimer > 0) {
    msgTimer -= dt;
    if (msgTimer <= 0) msgEl.textContent = '';
  }

  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);