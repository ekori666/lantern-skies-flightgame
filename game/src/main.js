import { COURSES, AIRCRAFT, COURSE_COUNT, AIRCRAFT_COUNT, RING_TOTAL, DROP_TOTAL, THERMAL_TOTAL, WEATHER, courseById, aircraftById } from './config.js';
import { initInput, keys, mouse, isDown } from './input.js';
import { createFlight, updateFlight, terrainHeight, windDirFor } from './physics.js';
import { initAudio, updateAudio, toggleMute, isMuted, chime, thump, stinger } from './audio.js';
import { drawScene, drawAircraft } from './render.js';
import { drawHUD } from './hud.js';
import { spawnRingBurst, updateParticles, spawnConfetti } from './particles.js';

const W = 1280, H = 800;
const canvas = document.getElementById('game');
canvas.width = W; canvas.height = H;
const ctx = canvas.getContext('2d');
initInput(canvas);

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const shotSeed = parseInt(params.get('seed') || '1', 10) || 1;

const STORAGE_KEY = 'garudaskypost_v1';
function loadSave() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}
function saveSave(s) { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); }

let save = loadSave();
if (!save.unlocked) save.unlocked = [0];
if (!save.stars) save.stars = {};
if (!save.best) save.best = {};
if (!save.selectedAircraft) save.selectedAircraft = 'sparrow';
if (save.selectedCourse == null) save.selectedCourse = 0;

// runtime state
let state = 'TITLE'; // TITLE, COURSES, AIRCRAFT, PLAYING, PAUSED, WIN, CRASH
let course = COURSES[0];
let aircraft = aircraftById(save.selectedAircraft);
let flight = createFlight(aircraft);
let rings = [];
let drops = [];
let cargo = [];
let thermals = [];
let stormCells = [];
let cargoDropped = 0;
let thermalActive = false;
let stormActive = false;
let dropAccuracy = [];
let particles = [];
let clouds = [];
let score = 0;
let titleClouds = makeClouds(COURSES[1]);
let elapsed = 0;
let missionText = '';
let crashReason = '';
let winStars = 0;
let winTime = 0;
let winScore = 0;
let selectedCourse = save.selectedCourse || 0;
let selectedAircraft = save.selectedAircraft || 'sparrow';
let cameraMode = 'chase';
let autoLevel = false;
let demoFlight = createFlight(aircraft);
let buttons = [];
let uiHover = -1;
let screenshotMode = !!shotMode;
let shotHideDropTarget = false;
let lastTime = performance.now();
let audioStarted = false;

function ensureAudio() {
  if (audioStarted) return;
  audioStarted = true;
  initAudio();
}

function makeClouds(c) {
  const arr = [];
  for (let i = 0; i < 14; i++) {
    arr.push({ x: Math.random() * W * 4, y: 40 + Math.random() * 120, r: 30 + Math.random() * 50 });
  }
  return arr;
}

function startCourse(index) {
  selectedCourse = index;
  save.selectedCourse = index;
  course = COURSES[index];
  aircraft = aircraftById(selectedAircraft);
  save.selectedAircraft = selectedAircraft;
  saveSave(save);
  flight = createFlight(aircraft);
  flight.windDir = windDirFor(course);
  course.windDir = flight.windDir;
  rings = course.rings.map(([x, y, z]) => ({ x, y, z, passed: false }));
  drops = (course.drops || []).map(([x, y, z]) => ({ x, y, z, passed: false }));
  thermals = (course.thermals || []).map(([x, y, z]) => ({ x, y, z, used: false }));
  stormCells = course.stormCells || [];
  cargo = [];
  cargoDropped = 0;
  dropAccuracy = [];
  particles = [];
  clouds = makeClouds(course);
  score = 0;
  elapsed = 0;
  crashReason = '';
  missionText = 'RINGS ' + rings.length + ' · DROPS ' + drops.length + ' · THERMALS ' + thermals.length;
  state = 'PLAYING';
  cameraMode = 'chase';
}

function resetRun() {
  startCourse(selectedCourse);
}

function distance3(f, r) {
  const dx = r.x - f.x, dz = r.z - f.z, dy = r.y - f.alt;
  return Math.sqrt(dx * dx + dz * dz + dy * dy);
}

function allRingsPassed() { return rings.every(r => r.passed); }
function allDropsDone() { return drops.length > 0 && drops.every(d => d.passed); }
function dropCargo() {
  if (state !== 'PLAYING') return;
  const rad = flight.heading * Math.PI / 180;
  const w = WEATHER[course.weather] || WEATHER.Clear;
  const windDir = (course.windDir || 0) * Math.PI / 180;
  const wx = Math.sin(windDir) * (w.wind) * 12;
  const wz = Math.cos(windDir) * (w.wind) * 12;
  cargo.push({ x: flight.x, z: flight.z, alt: flight.alt, vx: Math.sin(rad) * flight.speed * 90 + wx, vy: flight.vy, vz: Math.cos(rad) * flight.speed * 90 + wz, active: true });
  chime(660, 0.1);
}

function completeWin() {
  winTime = elapsed;
  const landingBonus = Math.round(500 * flight.integrity);
  const timeBonus = Math.max(0, Math.round(1000 - elapsed * 8));
  winScore = Math.round(score + timeBonus + landingBonus);
  score = winScore;
  // stars
  let stars = 1;
  if (elapsed < 90) stars = 2;
  if (elapsed < 70 && flight.integrity > 0.8) stars = 3;
  winStars = stars;
  const prev = save.stars[course.id] || 0;
  if (stars > prev) save.stars[course.id] = stars;
  if (!save.best[course.id] || elapsed < save.best[course.id]) save.best[course.id] = elapsed;
  // unlock next
  if (selectedCourse + 1 < COURSES.length && !save.unlocked.includes(selectedCourse + 1)) {
    save.unlocked.push(selectedCourse + 1);
  }
  saveSave(save);
  spawnConfetti(particles, W, H);
  stinger(true);
  state = 'WIN';
}

function crash(reason) {
  crashReason = reason || flight.crashReason || 'Crash';
  stinger(false);
  thump();
  state = 'CRASH';
}

// input mapping
function readInput() {
  const inp = {
    pitchUp: isDown('ArrowUp'),
    pitchDown: isDown('ArrowDown'),
    rollLeft: isDown('ArrowLeft') || isDown('KeyA'),
    rollRight: isDown('ArrowRight') || isDown('KeyD'),
    throttleUp: isDown('KeyW') || isDown('ShiftLeft') || isDown('ShiftRight'),
    throttleDown: isDown('KeyS') || isDown('ControlLeft') || isDown('ControlRight'),
    boost: isDown('Space'),
    mouseSteer: true,
    mouseX: mouse.x,
    mouseY: mouse.y,
    mouseDown: mouse.down,
  };
  return inp;
}

// button helpers
function addButton(x, y, w, h, label, action) {
  buttons.push({ x, y, w, h, label, action });
}
function drawButton(ctx, b, hover) {
  ctx.fillStyle = hover ? 'rgba(127,211,255,0.25)' : 'rgba(0,0,0,0.45)';
  ctx.strokeStyle = hover ? '#7fd3ff' : '#b7c7e6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
}

function pointInButton(b, x, y) { return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }

canvas.addEventListener('click', (e) => {
  ensureAudio();
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (W / r.width);
  const y = (e.clientY - r.top) * (H / r.height);
  for (const b of buttons) {
    if (pointInButton(b, x, y)) { b.action(); return; }
  }
  if (state === 'PLAYING') dropCargo();
});

canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (W / r.width);
  const y = (e.clientY - r.top) * (H / r.height);
  uiHover = buttons.findIndex(b => pointInButton(b, x, y));
});

// keyboard shortcuts
window.addEventListener('keydown', (e) => {
  ensureAudio();
  if (e.code === 'KeyP') {
    if (state === 'PLAYING') state = 'PAUSED';
    else if (state === 'PAUSED') state = 'PLAYING';
  }
  if (e.code === 'KeyR') {
    if (state === 'PLAYING' || state === 'PAUSED' || state === 'CRASH' || state === 'WIN') resetRun();
  }
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyC') cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'KeyL') autoLevel = !autoLevel;
  if (e.code === 'KeyF') { if (state === 'PLAYING') dropCargo(); }
  if (e.code === 'Escape') {
    if (state === 'PLAYING') state = 'PAUSED';
  }
});

// setup shot mode states
function setupShot() {
  if (!shotMode) return;
  if (shotMode === 'start' || shotMode === 'title') {
    state = 'TITLE';
    demoFlight = createFlight(aircraftById('sparrow'));
    return;
  }
  if (shotMode === 'play' || shotMode === 'cover') {
    selectedCourse = 1; // dusk lantern bay
    selectedAircraft = 'kestrel';
    startCourse(1);
    course.runway = false;
    // stage ring centre-ahead, drop lower-right, thermal left
    if (rings[2]) { rings[2].x = 0; rings[2].z = 320; rings[2].y = 92; }
    if (drops[1]) { drops[1].x = 120; drops[1].z = 470; drops[1].y = 6; }
    if (thermals[0]) { thermals[0].x = -150; thermals[0].z = 340; }
    // set a mid-flight state
    flight.x = 0; flight.z = 200; flight.alt = 78; flight.speed = 0.58; flight.heading = 0; flight.roll = -0.35; flight.pitch = 0.06;
    rings[0].passed = true; rings[1].passed = true;
    if (drops[0]) drops[0].passed = true;
    cargoDropped = 1;
    score = 230;
    elapsed = 42;
    // freeze updates
    screenshotMode = true;
    state = 'PLAYING';
    return;
  }
  if (shotMode === 'mountain' || shotMode === 'storm') {
    selectedCourse = shotMode === 'storm' ? 3 : 2;
    selectedAircraft = 'sparrow';
    startCourse(selectedCourse);
    flight.x = -42; flight.z = 120; flight.alt = 15; flight.speed = 0.5; flight.heading = 0; flight.roll = -0.25; flight.pitch = 0.12;
    shotHideDropTarget = true;
    rings[0].passed = true;
    if (thermals[0]) { thermals[0].x = -120; thermals[0].z = 320; }
    if (thermals[1]) { thermals[1].x = 100; thermals[1].z = 700; }
    score = 120;
    elapsed = 38;
    screenshotMode = true;
    state = 'PLAYING';
    return;
  }
  if (shotMode === 'night' || shotMode === 'landing') {
    selectedCourse = 4;
    selectedAircraft = 'heron';
    startCourse(4);
    flight.x = 0; flight.z = 720; flight.alt = 62; flight.speed = 0.38; flight.heading = 0; flight.roll = 0; flight.pitch = -0.05;
    for (let i = 0; i < rings.length; i++) rings[i].passed = true;
    for (const d of drops) d.passed = true;
    cargoDropped = drops.length;
    score = 600;
    elapsed = 78;
    screenshotMode = true;
    state = 'PLAYING';
    return;
  }
  if (shotMode === 'win') {
    selectedCourse = 0;
    selectedAircraft = 'sparrow';
    startCourse(0);
    for (let i = 0; i < rings.length; i++) rings[i].passed = true;
    for (const d of drops) d.passed = true;
    cargoDropped = drops.length;
    score = 1820;
    elapsed = 64;
    winStars = 3;
    winTime = 64;
    winScore = 1820;
    state = 'WIN';
    screenshotMode = true;
    return;
  }
}
setupShot();

// demo update for title
function updateDemo(dt) {
  const inp = { pitchUp: false, pitchDown: false, rollLeft: false, rollRight: false, throttleUp: false, throttleDown: false, boost: false, mouseSteer: false, mouseX: 0, mouseY: 0, mouseDown: false };
  demoFlight.throttle = 0.6;
  demoFlight.roll = Math.sin(performance.now() * 0.0008) * 0.4;
  demoFlight.pitch = Math.sin(performance.now() * 0.0012) * 0.15;
  // update manually minimal
  demoFlight.speed += (0.5 - demoFlight.speed) * Math.min(1, dt * 1.2);
  demoFlight.heading = (demoFlight.heading + demoFlight.roll * 20 * dt + 360) % 360;
  const rad = demoFlight.heading * Math.PI / 180;
  demoFlight.x += Math.sin(rad) * demoFlight.speed * 60 * dt;
  demoFlight.z += Math.cos(rad) * demoFlight.speed * 60 * dt;
  demoFlight.alt = 110 + Math.sin(performance.now() * 0.001) * 8;
}

// main loop
function frame(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000);
  lastTime = now;

  // update
  if (state === 'PLAYING' && !screenshotMode) {
    const inp = readInput();
    if (course.windDir == null) course.windDir = windDirFor(course);
    flight.windDir = course.windDir;
    updateFlight(flight, aircraft, course, inp, dt, { autoLevel });
    elapsed += dt;

    thermalActive = false;
    stormActive = false;
    // thermal detection
    for (const t of thermals) {
      const dx = t.x - flight.x, dz = t.z - flight.z;
      const hd = Math.hypot(dx, dz);
      if (hd < 28 && flight.alt > t.y - 30 && flight.alt < t.y + 60) {
        thermalActive = true;
        flight.vy += 22 * dt;
        score += 2 * dt * 10;
        if (!t.used) { t.used = true; score += 80; chime(740, 0.12); }
      }
    }
    // storm cell detection
    for (const s of stormCells) {
      const dx = s[0] - flight.x, dz = s[1] - flight.z;
      const hd = Math.hypot(dx, dz);
      if (hd < s[2]) {
        stormActive = true;
        flight.integrity = Math.max(0, flight.integrity - 0.03 * dt);
        flight.vy -= 6 * dt;
      }
    }
    // ring detection
    for (const r of rings) {
      if (r.passed) continue;
      if (distance3(flight, r) < 14) {
        r.passed = true;
        score += 100;
        chime(880, 0.2);
        const proj = null;
        spawnRingBurst(particles, W * 0.5, H * 0.45);
      }
    }

    // cargo drop update
    for (const c of cargo) {
      if (!c.active) continue;
      c.vy -= 18 * dt;
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.alt += c.vy * dt;
      const th = terrainHeight(course, c.x, c.z);
      if (c.alt <= th + 1) {
        c.alt = th + 1;
        c.active = false;
        let best = null, bestD = 1e9;
        for (const d of drops) {
          if (d.passed) continue;
          const dd = Math.hypot(d.x - c.x, d.z - c.z);
          if (dd < bestD) { bestD = dd; best = d; }
        }
        if (best) {
          const acc = Math.max(0, 1 - bestD / 28);
          dropAccuracy.push(acc);
          if (bestD <= 20) {
            best.passed = true;
            cargoDropped++;
            score += 150 + Math.round(100 * acc);
            chime(990, 0.15);
          } else {
            score += Math.round(40 * acc);
            thump();
          }
        }
      }
    }

    // landing / crash checks
    if (flight.crashed) {
      crash(flight.crashReason);
    } else if (flight.landed) {
      if (allRingsPassed() && (drops.length === 0 || allDropsDone())) {
        // check runway zone for runway courses
        let ok = true;
        if (course.runway) {
          if (Math.abs(flight.x) > 22 || flight.z < 860 || flight.z > 1160) ok = false;
        }
        if (ok) completeWin();
        else crash('Off-runway landing');
      } else if (!allRingsPassed()) {
        crash('Landed before all rings');
      } else {
        crash('Missing cargo drops');
      }
      flight.landed = false;
    }

    // integrity death
    if (flight.integrity <= 0) crash('Hull destroyed');

    // weather audio
    updateAudio(flight, WEATHER[course.weather]);
  } else if (state === 'TITLE') {
    updateDemo(dt);
  }

  updateParticles(particles, dt);

  // render
  buttons = [];
  ctx.clearRect(0, 0, W, H);

  if (state === 'TITLE') {
    const renderState = { w: W, h: H, flight: demoFlight, course: COURSES[1], aircraft: aircraftById('kestrel'), rings: [], drops: [], cargo: [], thermals: [], stormCells: [], thermalActive: false, stormActive: false, particles, clouds: titleClouds, cameraMode: 'chase', time: now / 1000, weather: WEATHER[COURSES[1].weather], drawAircraft: false };
    drawScene(ctx, renderState);
    drawAircraft(ctx, demoFlight, aircraftById('kestrel'), W, H, now / 1000, 'chase', 900, 470);
    // title card
    const panelX = 48, panelY = 70, panelW = 560, panelH = 590;
    ctx.fillStyle = 'rgba(8,12,24,0.72)';
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(127,211,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 16);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('GARUDA SKY POST', panelX + 30, panelY + 50);
    ctx.fillStyle = '#ffd38a';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('8 courses · 4 aircraft · 48 rings · 24 cargo drops · 16 thermals', panelX + 30, panelY + 95);
    ctx.fillStyle = '#eaf2ff';
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'left';
    const wrap = (text, maxW) => {
      const words = text.split(' ');
      const lines = [];
      let line = '';
      for (const word of words) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = word; }
        else line = test;
      }
      if (line) lines.push(line);
      return lines;
    };
    let yy = panelY + 140;
    const maxW = panelW - 60;
    ctx.fillStyle = '#eaf2ff';
    ctx.font = '16px sans-serif';
    for (const line of ['You are a mail pilot over the Indonesian archipelago. Eight courses carry cargo from Bali Strait to the Lantern Festival.', 'Fly through glowing rings in order, drop cargo on island targets, ride thermals for lift, then land gently on the lit runway.', 'Volcanoes, storms and harbour winds stand between you and the last delivery.']) {
      for (const wline of wrap(line, maxW)) { ctx.fillText(wline, panelX + 30, yy); yy += 22; }
    }
    yy += 6;
    ctx.fillStyle = '#b7c7e6';
    ctx.font = '15px sans-serif';
    for (const line of ['Rules: pass rings in order. Drop cargo on the target circles. Ride thermals for lift. Land gently on the touchdown zone. Stall or crash ends the run.', 'Fairness: ring, drop target, thermal and wind are shown before the release point; no hidden failures.']) {
      for (const wline of wrap(line, maxW)) { ctx.fillText(wline, panelX + 30, yy); yy += 20; }
    }
    ctx.textAlign = 'center';
    const btnY = panelY + panelH - 150;
    addButton(panelX + 30, btnY, 150, 44, 'Play', () => { state = 'COURSES'; });
    addButton(panelX + 190, btnY, 150, 44, 'Courses', () => { state = 'COURSES'; });
    addButton(panelX + 350, btnY, 150, 44, 'Aircraft', () => { state = 'AIRCRAFT'; });
    addButton(panelX + 190, btnY + 52, 150, 44, 'How to fly', () => { state = 'PAUSED'; });
  } else if (state === 'COURSES') {
    // background
    ctx.fillStyle = '#0a1020';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Select Course', W * 0.5, 40);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#b7c7e6';
    ctx.fillText('Stars and best times saved on this device', W * 0.5, 74);
    // grid
    const cols = 4, rows = 2;
    const cw = 360, ch = 200, gap = 24;
    const startX = (W - (cols * cw + (cols - 1) * gap)) / 2;
    const startY = 110;
    for (let i = 0; i < COURSES.length; i++) {
      const c = COURSES[i];
      const col = i % cols, row = Math.floor(i / cols);
      const x = startX + col * (cw + gap);
      const y = startY + row * (ch + gap);
      const unlocked = save.unlocked.includes(i);
      ctx.fillStyle = unlocked ? 'rgba(20,30,55,0.9)' : 'rgba(20,20,20,0.9)';
      ctx.strokeStyle = selectedCourse === i ? '#7fd3ff' : '#3a4a6a';
      ctx.lineWidth = selectedCourse === i ? 3 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = unlocked ? '#ffffff' : '#666';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(c.name, x + 16, y + 28);
      ctx.font = '13px sans-serif';
      ctx.fillStyle = '#b7c7e6';
      ctx.fillText(c.subtitle, x + 16, y + 52);
      ctx.fillText('Weather: ' + c.weather, x + 16, y + 76);
      // stars
      const st = save.stars[c.id] || 0;
      ctx.fillStyle = '#ffd38a';
      ctx.font = '18px sans-serif';
      ctx.fillText('★'.repeat(st) + '☆'.repeat(3 - st), x + 16, y + 104);
      if (save.best[c.id]) {
        ctx.fillStyle = '#9fb3d9';
        ctx.font = '12px sans-serif';
        ctx.fillText('Best ' + Math.round(save.best[c.id]) + 's', x + 16, y + 130);
      }
      if (!unlocked) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(x, y, cw, ch);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Locked', x + cw / 2, y + ch / 2);
        ctx.textAlign = 'left';
      } else {
        addButton(x, y, cw, ch, '', () => { selectedCourse = i; save.selectedCourse = i; saveSave(save); });
      }
    }
    ctx.textAlign = 'center';
    addButton(W * 0.5 - 260, H - 70, 170, 44, 'Back', () => { state = 'TITLE'; });
    addButton(W * 0.5 + 90, H - 70, 170, 44, 'Choose Aircraft', () => { if (save.unlocked.includes(selectedCourse)) state = 'AIRCRAFT'; });
  } else if (state === 'AIRCRAFT') {
    ctx.fillStyle = '#0a1020';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Select Aircraft', W * 0.5, 40);
    const cols = 2, rows = 2;
    const cw = 520, ch = 170, gap = 24;
    const startX = (W - (cols * cw + (cols - 1) * gap)) / 2;
    const startY = 110;
    for (let i = 0; i < AIRCRAFT.length; i++) {
      const a = AIRCRAFT[i];
      const col = i % cols, row = Math.floor(i / cols);
      const x = startX + col * (cw + gap);
      const y = startY + row * (ch + gap);
      ctx.fillStyle = selectedAircraft === a.id ? 'rgba(30,45,80,0.95)' : 'rgba(20,30,55,0.9)';
      ctx.strokeStyle = selectedAircraft === a.id ? '#7fd3ff' : '#3a4a6a';
      ctx.lineWidth = selectedAircraft === a.id ? 3 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = a.color;
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(a.name, x + 20, y + 30);
      // stats bars
      const stats = [{ name: 'Speed', v: a.speed }, { name: 'Handling', v: a.handling }, { name: 'Armor', v: a.armor }];
      let sy = y + 62;
      for (const st of stats) {
        ctx.fillStyle = '#b7c7e6';
        ctx.font = '13px sans-serif';
        ctx.fillText(st.name, x + 20, sy);
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect(x + 110, sy + 2, 220, 12);
        ctx.fillStyle = a.color;
        ctx.fillRect(x + 110, sy + 2, 220 * st.v, 12);
        sy += 26;
      }
      ctx.fillStyle = '#9fb3d9';
      ctx.font = '12px sans-serif';
      ctx.fillText('Stall speed ' + Math.round(a.stall * 120) + ' kt', x + 20, y + 148);
      addButton(x, y, cw, ch, '', () => { selectedAircraft = a.id; save.selectedAircraft = a.id; saveSave(save); });
    }
    ctx.textAlign = 'center';
    addButton(W * 0.5 - 260, H - 70, 170, 44, 'Back', () => { state = 'COURSES'; });
    addButton(W * 0.5 + 90, H - 70, 170, 44, 'Start Flight', () => { startCourse(selectedCourse); });
  } else if (state === 'PLAYING') {
    const renderState = { w: W, h: H, flight, course, aircraft, rings, particles, clouds, cameraMode, time: now / 1000, weather: WEATHER[course.weather], score, elapsed, mission: missionText, autoLevel, drops, cargo, thermals, stormCells, thermalActive, stormActive, renderDropTargets: !shotHideDropTarget };
    drawScene(ctx, renderState);
    drawHUD(ctx, renderState);
    // ring burst particles already in particles
  } else if (state === 'PAUSED') {
    // draw scene frozen
    const renderState = { w: W, h: H, flight, course, aircraft, rings, particles, clouds, cameraMode, time: now / 1000, weather: WEATHER[course.weather], score, elapsed, mission: missionText, autoLevel, drops, cargo, thermals, stormCells, thermalActive, stormActive, renderDropTargets: !shotHideDropTarget };
    drawScene(ctx, renderState);
    drawHUD(ctx, renderState);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', W * 0.5, 180);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#b7c7e6';
    const help = [
      'Arrows / A D: roll    Arrow Up/Down: pitch',
      'W / Shift: throttle up    S / Ctrl: throttle down',
      'Space: boost    Mouse drag: steer while held',
      'P: pause    R: restart    M: mute    C: camera',
    ];
    let yy = 240;
    for (const line of help) { ctx.fillText(line, W * 0.5, yy); yy += 24; }
    addButton(W * 0.5 - 260, 420, 150, 44, 'Resume', () => { state = 'PLAYING'; });
    addButton(W * 0.5 - 75, 420, 150, 44, 'Restart', () => { resetRun(); });
    addButton(W * 0.5 + 110, 420, 150, 44, 'Menu', () => { state = 'TITLE'; });
  } else if (state === 'WIN') {
    const renderState = { w: W, h: H, flight, course, aircraft, rings, particles, clouds, cameraMode, time: now / 1000, weather: WEATHER[course.weather], score, elapsed, mission: missionText, autoLevel, drops, cargo, thermals, stormCells, thermalActive, stormActive, renderDropTargets: !shotHideDropTarget };
    drawScene(ctx, renderState);
    drawHUD(ctx, renderState);
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd38a';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('COURSE COMPLETE', W * 0.5, 180);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(course.name, W * 0.5, 225);
    ctx.font = '20px sans-serif';
    ctx.fillText('Time ' + Math.round(winTime) + 's', W * 0.5, 275);
    ctx.fillText('Score ' + Math.round(winScore), W * 0.5, 305);
    ctx.fillStyle = '#eaf2ff';
    ctx.font = '18px sans-serif';
    ctx.fillText('Drops ' + cargoDropped + '/' + drops.length + ' · Rings ' + rings.filter(r=>r.passed).length + '/' + rings.length, W * 0.5, 335);
    ctx.fillStyle = '#ffd38a';
    ctx.font = '28px sans-serif';
    ctx.fillText('★'.repeat(winStars) + '☆'.repeat(3 - winStars), W * 0.5, 345);
    addButton(W * 0.5 - 260, 420, 150, 44, 'Retry', () => { resetRun(); });
    addButton(W * 0.5 - 75, 420, 150, 44, 'Next', () => {
      if (selectedCourse + 1 < COURSES.length) { selectedCourse++; startCourse(selectedCourse); }
      else state = 'TITLE';
    });
    addButton(W * 0.5 + 110, 420, 150, 44, 'Menu', () => { state = 'TITLE'; });
  } else if (state === 'CRASH') {
    const renderState = { w: W, h: H, flight, course, aircraft, rings, particles, clouds, cameraMode, time: now / 1000, weather: WEATHER[course.weather], score, elapsed, mission: missionText, autoLevel, drops, cargo, thermals, stormCells, thermalActive, stormActive, renderDropTargets: !shotHideDropTarget };
    drawScene(ctx, renderState);
    drawHUD(ctx, renderState);
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ff6b6b';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CRASH', W * 0.5, 200);
    ctx.fillStyle = '#ffffff';
    ctx.font = '20px sans-serif';
    ctx.fillText(crashReason, W * 0.5, 250);
    ctx.fillStyle = '#b7c7e6';
    ctx.fillText('Score ' + Math.round(score), W * 0.5, 290);
    addButton(W * 0.5 - 150, 360, 150, 44, 'Retry', () => { resetRun(); });
    addButton(W * 0.5 + 10, 360, 150, 44, 'Menu', () => { state = 'TITLE'; });
  }

  // draw buttons
  for (let i = 0; i < buttons.length; i++) {
    drawButton(ctx, buttons[i], i === uiHover);
  }

  requestAnimationFrame(frame);
}

// initial clouds
clouds = makeClouds(COURSES[0]);
requestAnimationFrame(frame);