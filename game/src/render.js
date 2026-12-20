import { terrainHeight } from './physics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function project(f, cam, x, z, y, w, h) {
  const H = f.heading * Math.PI / 180;
  const dx = x - f.x;
  const dz = z - f.z;
  const forward = dx * Math.sin(H) + dz * Math.cos(H);
  const right = dx * Math.cos(H) - dz * Math.sin(H);
  const d = forward + cam.back;
  if (d <= 0.5) return null;
  const focal = cam.focal;
  const cx = w * 0.5;
  const cy = h * cam.horizon + f.pitch * cam.pitchShift;
  const sx = cx + (right * focal) / d;
  const sy = cy + ((cam.height - y) * focal) / d;
  const scale = focal / d;
  return { x: sx, y: sy, scale, d, forward, right };
}

export function drawScene(ctx, state) {
  const { w, h, flight: f, course, aircraft, rings, particles, clouds, cameraMode, time, drops, thermals, stormCells } = state;
  const cam = cameraMode === 'cockpit'
    ? { back: 4, focal: 560, height: f.alt + 1.5, horizon: 0.46, pitchShift: 90 }
    : { back: 16, focal: 520, height: f.alt + 11, horizon: 0.40, pitchShift: 105 };

  const p = course.palette;
  // sky
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  grad.addColorStop(0, shade(p.skyTop, -0.35));
  grad.addColorStop(0.28, p.skyTop);
  grad.addColorStop(0.62, mixHex(p.skyTop, p.skyBot, 0.55));
  grad.addColorStop(0.88, p.skyBot);
  grad.addColorStop(1, shade(p.skyBot, -0.12));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // stars / moon for night and festival
  if (course.terrain === 'runway' || course.terrain === 'festival' || course.terrain === 'bay') {
    drawStars(ctx, w, h, course);
  }

  // sun / moon glow
  drawSun(ctx, w, h, p, course);
  drawHorizonSilhouettes(ctx, w, h, course);

  // soft clouds
  for (const c of clouds) {
    drawCloud(ctx, c, f, w, h, course);
  }

  // ground fills the lower frame
  drawGround(ctx, f, course, cam, w, h);
  drawTerrainFeatures(ctx, f, course, cam, w, h, time);
  if (thermals) drawThermals(ctx, f, thermals, cam, w, h, time);
  if (stormCells) drawStormCells(ctx, f, stormCells, cam, w, h, time);

  // rings
  drawRings(ctx, f, rings, cam, w, h, time);
  // cargo drop targets
  if (drops && state.renderDropTargets !== false) drawDropTargets(ctx, f, drops, cam, w, h, time);

  // particles
  if (state.particles) {
    for (const pt of state.particles) {
      if (pt.screen && pt.y < h - 118) {
        ctx.globalAlpha = Math.max(0, pt.life);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // aircraft
  if (state.drawAircraft !== false) drawAircraft(ctx, f, aircraft, w, h, time, cameraMode);

  // speed lines
  if (f.boost > 0.1) drawSpeedLines(ctx, w, h, f.boost);
}

function shade(hex, amt) {
  // simple hex shade
  const c = hex.replace('#', '');
  const num = parseInt(c, 16);
  let r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
  r = clamp(Math.round(r + amt * 255), 0, 255);
  g = clamp(Math.round(g + amt * 255), 0, 255);
  b = clamp(Math.round(b + amt * 255), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawStars(ctx, w, h, course) {
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 40; i++) {
    const x = (i * 137) % w;
    const y = (i * 79) % (h * 0.45);
    const s = (i % 3) + 1;
    ctx.beginPath();
    ctx.arc(x, y, s * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSun(ctx, w, h, p, course) {
  const sx = w * 0.74, sy = h * 0.17;
  const r = course.terrain === 'runway' ? 22 : 38;
  // layered glow
  for (let i = 3; i >= 1; i--) {
    const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, r * (2 + i * 2));
    glow.addColorStop(0, p.sun + '55');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - r * (3 + i * 2), sy - r * (3 + i * 2), r * (6 + i * 4), r * (6 + i * 4));
  }
  // horizontal light band
  const band = ctx.createLinearGradient(0, sy - 2, 0, sy + 2);
  band.addColorStop(0, 'rgba(255,255,255,0)');
  band.addColorStop(0.5, p.sun + '66');
  band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, sy - 2, w, 4);
  ctx.fillStyle = p.sun;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  // bright core
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(sx, sy, r * 0.35, 0, Math.PI * 2);
  ctx.fill();
}

function drawCloud(ctx, c, f, w, h, course) {
  const baseX = ((c.x - f.x * 0.25) % (w * 1.4) + w * 1.4) % (w * 1.4) - w * 0.2;
  const y = c.y;
  const warm = !(course.terrain === 'night' || course.terrain === 'runway' || course.terrain === 'bay');
  const puffCount = 6 + (c.r > 40 ? 4 : 0);
  ctx.save();
  for (let i = 0; i < puffCount; i++) {
    const px = baseX + (i % 3) * (c.r * 0.45) - c.r * 0.45;
    const py = y + Math.floor(i / 3) * (c.r * 0.22) - c.r * 0.22;
    const rr = c.r * (0.5 + (i % 4) * 0.12);
    const grad = ctx.createRadialGradient(px, py, 1, px, py, rr);
    if (warm) {
      grad.addColorStop(0, 'rgba(255,245,230,0.55)');
      grad.addColorStop(0.5, 'rgba(255,210,180,0.35)');
      grad.addColorStop(1, 'rgba(255,180,150,0)');
    } else {
      grad.addColorStop(0, 'rgba(220,230,245,0.5)');
      grad.addColorStop(0.5, 'rgba(180,200,230,0.3)');
      grad.addColorStop(1, 'rgba(150,170,210,0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  // warm underside
  if (warm) {
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = 'rgba(255,170,110,0.6)';
    ctx.beginPath();
    ctx.ellipse(baseX, y + c.r * 0.35, c.r * 1.1, c.r * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHorizonSilhouettes(ctx, w, h, course) {
  const horizon = h * 0.40;
  ctx.save();
  if (course.terrain === 'mountains') {
    // hills behind
    ctx.fillStyle = 'rgba(20,40,30,0.85)';
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let x = 0; x <= w; x += 6) {
      const y = horizon - Math.abs(Math.sin(x * 0.008)) * 45 - Math.abs(Math.sin(x * 0.005)) * 30;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
    // ridge shading bands
    for (let layer = 1; layer <= 3; layer++) {
      ctx.fillStyle = `rgba(30,50,40,${0.3 - layer*0.05})`;
      ctx.beginPath();
      ctx.moveTo(0, horizon);
      for (let x = 0; x <= w; x += 8) {
        const y = horizon - Math.abs(Math.sin(x * 0.008 + layer)) * (40 + layer*8);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, horizon);
      ctx.closePath();
      ctx.fill();
    }
    // speckle
    ctx.fillStyle = 'rgba(10,30,18,0.6)';
    for (let i = 0; i < 60; i++) {
      const x = (i * 37) % w;
      const y = horizon - 5 - (i % 5) * 3;
      ctx.fillRect(x, y, 2, 2);
    }
    // volcano cone (centre-left) in front of hills
    ctx.fillStyle = 'rgba(70,60,55,0.95)';
    ctx.beginPath();
    ctx.moveTo(w * 0.44, horizon);
    ctx.lineTo(w * 0.30, horizon - 160);
    ctx.lineTo(w * 0.36, horizon - 175);
    ctx.lineTo(w * 0.52, horizon);
    ctx.closePath();
    ctx.fill();
    // ash streak
    ctx.fillStyle = 'rgba(90,80,70,0.5)';
    ctx.beginPath();
    ctx.moveTo(w * 0.36, horizon - 175);
    ctx.lineTo(w * 0.34, horizon - 120);
    ctx.lineTo(w * 0.38, horizon - 110);
    ctx.lineTo(w * 0.40, horizon - 170);
    ctx.closePath();
    ctx.fill();
    // ridge shading on cone
    ctx.fillStyle = 'rgba(20,35,25,0.6)';
    ctx.beginPath();
    ctx.moveTo(w * 0.42, horizon);
    ctx.lineTo(w * 0.36, horizon - 145);
    ctx.lineTo(w * 0.40, horizon - 140);
    ctx.lineTo(w * 0.46, horizon);
    ctx.closePath();
    ctx.fill();
    // crater glow
    ctx.fillStyle = 'rgba(255,120,60,0.35)';
    ctx.beginPath();
    ctx.ellipse(w * 0.36, horizon - 175, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // crater
    ctx.fillStyle = 'rgba(60,50,40,0.9)';
    ctx.beginPath();
    ctx.ellipse(w * 0.36, horizon - 175, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // smoke wisp
    ctx.strokeStyle = 'rgba(200,200,210,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.36, horizon - 180);
    ctx.quadraticCurveTo(w * 0.32, horizon - 210, w * 0.36, horizon - 240);
    ctx.stroke();
    // snow cap on high peaks (small)
    ctx.fillStyle = 'rgba(245,248,255,0.8)';
    for (let x = 0; x <= w; x += 60) {
      const ridge = horizon - Math.abs(Math.sin(x * 0.008)) * 40;
      if (ridge < horizon - 25) {
        ctx.beginPath();
        ctx.arc(x, ridge, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    for (let layer = 0; layer < 3; layer++) {
      const alpha = 0.25 + layer * 0.15;
      ctx.fillStyle = `rgba(30,50,40,${alpha})`;
      ctx.beginPath();
      ctx.moveTo(0, horizon + layer * 8);
      for (let x = 0; x <= w; x += 6) {
        const y = horizon + layer * 8 - Math.sin(x * 0.006 + layer) * (22 + layer * 10) - Math.cos(x * 0.013 + layer * 0.5) * 8;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, horizon + 40);
      ctx.lineTo(0, horizon + 40);
      ctx.closePath();
      ctx.fill();
    }
    // speckle
    ctx.fillStyle = 'rgba(20,40,30,0.35)';
    for (let i = 0; i < 80; i++) {
      const x = (i * 53) % w;
      const y = horizon - 2 - (i % 7);
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // birds
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const bx = (i * 190 + 120) % w;
    const by = h * 0.18 + (i % 3) * 12;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - 5, by - 3);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + 5, by - 3);
    ctx.stroke();
  }
  ctx.restore();
}

function islandAt(x, z) {
  // archipelago islands scattered along flight path
  const islands = [
    { cx: -85, cz: 150, rx: 70, rz: 55 },
    { cx: 35, cz: 320, rx: 85, rz: 65 },
    { cx: -55, cz: 520, rx: 60, rz: 50 },
    { cx: 95, cz: 700, rx: 75, rz: 58 },
    { cx: 20, cz: 860, rx: 65, rz: 52 },
  ];
  for (const is of islands) {
    const dx = (x - is.cx) / is.rx;
    const dz = (z - is.cz) / is.rz;
    if (dx * dx + dz * dz < 1) return true;
  }
  return false;
}

function terrainColor(course, x, z, height) {
  const p = course.palette;
  const t = course.terrain;
  if (t === 'mountains') {
    if (height > 42) return '#f2f6ff';
    if (height > 24) return '#9aa8bc';
    if (height > 8) return '#5a6f5a';
    return '#4a5f4a';
  }
  if (t === 'runway') {
    if (Math.abs(x) < 16) return '#2a2f38';
    if (Math.abs(x) < 40) return '#1f3a24';
    return '#1a2a1e';
  }
  // archipelago water
  if (!islandAt(x, z)) return p.water;
  // subtle field patchwork
  const patch = Math.sin(x * 0.09 + z * 0.06) + Math.cos(z * 0.08 - x * 0.05);
  if (t === 'festival') return patch > 0 ? '#6a3a7a' : '#4a2a5a';
  if (patch > 0.6) return '#8ab86a';
  if (patch > 0) return '#6fa36b';
  if (patch > -0.6) return '#5a935a';
  return '#4a7a4a';
}

function hash01(a, b, c) {
  const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return x - Math.floor(x);
}

function groundPalette(course) {
  const t = course.terrain;
  if (t === 'mountains') return ['#4a6a4a','#3d5a3d','#2f4a32','#6a5a3a','#1f3a24','#2a4a3a','#4a7a8a','#7a6a5a','#5a4a3a'];
  if (t === 'runway' || t === 'festival') return ['#1a2a1e','#1f3a24','#2a4a2e','#3a5a3e','#2a2f38','#4a2a5a','#1f3b5c','#7a6a5a','#5a3a6a'];
  return ['#6fa36b','#5a935a','#4a7a4a','#8ab86a','#c9a86a','#2a5a3a','#1f6f9e','#c9b89a','#7a6a5a'];
}

function mixHex(a, b, t) {
  const pa = a.replace('#',''); const pb = b.replace('#','');
  const na = parseInt(pa,16), nb = parseInt(pb,16);
  const ra=(na>>16)&255, ga=(na>>8)&255, ba=na&255;
  const rb=(nb>>16)&255, gb=(nb>>8)&255, bb=nb&255;
  const r=Math.round(ra+(rb-ra)*t), g=Math.round(ga+(gb-ga)*t), bl=Math.round(ba+(bb-ba)*t);
  return `rgb(${r},${g},${bl})`;
}

function vnoise(x, z, seed) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = x - x0, fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const h = (a, b) => {
    const v = Math.sin(a * 12.9898 + b * 78.233 + seed * 0.1) * 43758.5453;
    return v - Math.floor(v);
  };
  const a = h(x0, z0), b = h(x0 + 1, z0), c = h(x0, z0 + 1), d = h(x0 + 1, z0 + 1);
  return a * (1 - sx) * (1 - sz) + b * sx * (1 - sz) + c * (1 - sx) * sz + d * sx * sz;
}

function cellColor(type, n, n2, course) {
  const t = course.terrain;
  const p = course.palette;
  if (type === 'water') return '#3a8fc9';
  if (type === 'river') return '#4a8fc9';
  if (type === 'road') return '#b8a07a';
  if (type === 'sand') return '#c9b89a';
  if (type === 'forest') {
    if (t === 'mountains') return '#1f3a24';
    if (t === 'runway' || t === 'festival') return '#1a2a1e';
    return '#2a5a3a';
  }
  if (type === 'village') {
    if (t === 'festival') return '#5a3a6a';
    return '#6a7a5a';
  }
  // field
  if (t === 'mountains') {
    if (n2 > 0.75) return '#8ab86a';
    if (n2 > 0.5) return '#7a9a6a';
    if (n2 > 0.25) return '#5a7a5a';
    return '#3d5a3d';
  }
  if (t === 'runway' || t === 'festival') {
    if (n2 > 0.6) return '#2a4a2e';
    if (n2 > 0.3) return '#1f3a24';
    return '#2a2f38';
  }
  if (n2 > 0.75) return '#8ab86a';
  if (n2 > 0.5) return '#7ab86a';
  if (n2 > 0.25) return '#6fa36b';
  return '#c9a86a';
}

function drawGround(ctx, f, course, cam, w, h) {
  const horizon = h * 0.40;
  const F = 900, camH = 55;
  const seed = course.id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const baseX = Math.floor(f.x / 60) * 60;
  const baseZ = f.z;
  const rows = 34;
  const cols = 33; // -16..16
  const zScale = 1.15;
  const zStart = 100;
  const hazeColor = course.palette.skyBot;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizon, w, h - horizon);
  ctx.clip();

  for (let i = 0; i < rows; i++) {
    const z0 = zStart * Math.pow(zScale, i);
    const z1 = zStart * Math.pow(zScale, i + 1);
    const scale0 = F / z0, scale1 = F / z1;
    const y0 = horizon + camH * scale0;
    const y1 = horizon + camH * scale1;
    if (y0 > h) continue;
    const y1c = Math.min(y1, h);
    const rowIndex = i + Math.floor(baseZ / 30);
    const riverX = Math.sin((baseZ + z0) * 0.0025) * (course.terrain === 'mountains' ? 60 : 240) + (course.id === 'java-sea-run' || course.id === 'bali-strait' ? 180 : 0);

    for (let ci = -16; ci <= 16; ci++) {
      const worldX0 = baseX + ci * 30;
      const worldX1 = baseX + (ci + 1) * 30;
      const colIndex = ci + Math.floor(baseX / 60);
      const noiseOffsetX = course.terrain === 'mountains' ? 5.0 : ((course.id === 'java-sea-run' || course.id === 'bali-strait') ? 2.5 : 0);
      const n = vnoise((colIndex + noiseOffsetX) / 4, rowIndex / 4, seed);
      const n2 = vnoise(colIndex / 4 + 100, rowIndex / 4 + 100, seed);
      let type = 'field';
      if (Math.abs((worldX0 + 15) - riverX) < 25) type = (course.terrain === 'runway' ? 'road' : 'river');
      if (course.terrain === 'mountains' && type === 'sand') type = 'field';
      else if (n < (course.terrain === 'mountains' ? 0.08 : 0.22)) type = 'water';
      else if (n < (course.terrain === 'mountains' ? 0.12 : 0.27)) type = 'sand';
      else if (n < 0.72) type = 'field';
      else if (n < 0.88) type = 'forest';
      else type = 'village';

      // project corners
      const corners = [
        { x: worldX0 - f.x, z: z0 },
        { x: worldX1 - f.x, z: z0 },
        { x: worldX1 - f.x, z: z1 },
        { x: worldX0 - f.x, z: z1 },
      ].map(c => ({
        sx: w * 0.5 + c.x * (F / c.z),
        sy: horizon + camH * (F / c.z),
      }));
      const color = cellColor(type, n, n2, course);
      const haze = (i / rows) * 0.35;
      const finalColor = mixHex(color, hazeColor, haze);
      ctx.fillStyle = finalColor;
      ctx.beginPath();
      ctx.moveTo(corners[0].sx, corners[0].sy);
      ctx.lineTo(corners[1].sx, corners[1].sy);
      ctx.lineTo(corners[2].sx, corners[2].sy);
      ctx.lineTo(corners[3].sx, corners[3].sy);
      ctx.closePath();
      ctx.fill();

      // no grid lines: painterly fields

      // objects only if cell screen height > 14
      const cellH = Math.abs(y1 - y0);
      if (cellH > 14) {
        const sc = (scale0 + scale1) / 2;
        const cx = (corners[0].sx + corners[1].sx) / 2;
        const cy = (y0 + y1) / 2;
        if (type === 'water' || type === 'river' || type === 'sand') {
          const glitter = Math.abs(cx - w * 0.74) < 120;
          ctx.fillStyle = glitter ? 'rgba(255,230,150,0.7)' : 'rgba(255,255,255,0.5)';
          const nfoam = 1 + Math.floor(vnoise(colIndex + 5, rowIndex + 5, seed) * 2);
          for (let f2 = 0; f2 < nfoam; f2++) {
            const fx = cx + (vnoise(colIndex + f2, rowIndex, seed) - 0.5) * 60 * sc;
            const fy = cy + (vnoise(colIndex, rowIndex + f2, seed) - 0.5) * (y1 - y0) * 0.4;
            ctx.fillRect(fx, fy, 3 * sc, 1.5 * sc);
          }
          // boat (water only): white sail + dark hull line
          if ((type === 'water' || type === 'river') && vnoise(colIndex + 13, rowIndex + 13, seed) > 0.65) {
            ctx.strokeStyle = '#1a1a1a';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(cx - 5 * sc, cy);
            ctx.lineTo(cx + 5 * sc, cy);
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.beginPath();
            ctx.moveTo(cx, cy - 8 * sc);
            ctx.lineTo(cx - 4 * sc, cy);
            ctx.lineTo(cx + 4 * sc, cy);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.4)';
            ctx.stroke();
          }
        }
        if (type === 'forest') {
          const nt = 3 + Math.floor(vnoise(colIndex + 7, rowIndex + 7, seed) * 4);
          for (let t = 0; t < nt; t++) {
            const tx = cx + (vnoise(colIndex + t, rowIndex + 2, seed) - 0.5) * 44 * sc;
            const ty = cy + (vnoise(colIndex + 2, rowIndex + t, seed) - 0.5) * (y1 - y0) * 0.35;
            const ts = (2.5 + vnoise(colIndex + t + 5, rowIndex + t, seed) * 2) * sc;
            // shadow
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.beginPath();
            ctx.ellipse(tx + ts * 0.3, ty + ts * 0.4, ts * 1.1, ts * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            // trunk
            ctx.fillStyle = '#3a2a1e';
            ctx.fillRect(tx - 0.6 * sc, ty, 1.2 * sc, ts * 1.2);
            // canopy layers
            ctx.fillStyle = 'rgba(20,55,30,0.9)';
            ctx.beginPath();
            ctx.arc(tx, ty - ts * 0.6, ts * 1.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(40,80,45,0.85)';
            ctx.beginPath();
            ctx.arc(tx - ts * 0.3, ty - ts * 1.1, ts * 0.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(60,100,55,0.8)';
            ctx.beginPath();
            ctx.arc(tx + ts * 0.35, ty - ts * 1.0, ts * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (type === 'village') {
          const nh = 2 + Math.floor(vnoise(colIndex + 9, rowIndex + 9, seed) * 4);
          for (let hz = 0; hz < nh; hz++) {
            const hx = cx + (vnoise(colIndex + hz, rowIndex + 3, seed) - 0.5) * 24 * sc;
            const hy = cy + (vnoise(colIndex + 3, rowIndex + hz, seed) - 0.5) * (y1 - y0) * 0.2;
            const hs = Math.min(26, 3.0 * sc);
            // shadow
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.beginPath();
            ctx.ellipse(hx, hy + hs * 0.6, hs * 1.2, hs * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            // walls two-tone
            ctx.fillStyle = '#8a7a6a';
            ctx.fillRect(hx - hs, hy - hs * 0.8, hs * 2, hs * 1.2);
            ctx.fillStyle = '#6a5a4a';
            ctx.fillRect(hx - hs, hy - hs * 0.8 + hs * 0.6, hs * 2, hs * 0.6);
            // pitched roof
            ctx.fillStyle = '#4a3a2e';
            ctx.beginPath();
            ctx.moveTo(hx - hs * 1.15, hy - hs * 0.8);
            ctx.lineTo(hx, hy - hs * 2.0);
            ctx.lineTo(hx + hs * 1.15, hy - hs * 0.8);
            ctx.closePath();
            ctx.fill();
            // roof highlight
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.beginPath();
            ctx.moveTo(hx - hs * 0.6, hy - hs * 1.4);
            ctx.lineTo(hx, hy - hs * 2.0);
            ctx.lineTo(hx + hs * 0.3, hy - hs * 1.4);
            ctx.closePath();
            ctx.fill();
            if (course.terrain === 'runway' || course.terrain === 'festival' || course.terrain === 'bay') {
              ctx.fillStyle = 'rgba(255,210,120,0.95)';
              ctx.fillRect(hx - 1.5 * sc, hy - hs * 0.3, 3 * sc, 3 * sc);
            }
          }
        }
        if (type === 'field') {
          // hedgerow speckle
          ctx.fillStyle = 'rgba(30,60,35,0.25)';
          const ns = 8 + Math.floor(vnoise(colIndex + 11, rowIndex + 11, seed) * 6);
          for (let sp = 0; sp < ns; sp++) {
            const sx = cx + (vnoise(colIndex + sp, rowIndex + 7, seed) - 0.5) * 50 * sc;
            const sy = cy + (vnoise(colIndex + 7, rowIndex + sp, seed) - 0.5) * (y1 - y0) * 0.4;
            ctx.fillRect(sx, sy, 1.5 * sc, 1.5 * sc);
          }
          // occasional tree
          if (vnoise(colIndex + 17, rowIndex + 17, seed) > 0.84) {
            const tx = cx + (vnoise(colIndex + 19, rowIndex, seed) - 0.5) * 20 * sc;
            const ty = cy;
            const ts = 2.2 * sc;
            ctx.fillStyle = 'rgba(0,0,0,0.2)';
            ctx.beginPath();
            ctx.ellipse(tx, ty + ts * 0.3, ts * 1.0, ts * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#3a2a1e';
            ctx.fillRect(tx - 0.5 * sc, ty, 1 * sc, ts * 1.0);
            ctx.fillStyle = 'rgba(35,70,40,0.85)';
            ctx.beginPath();
            ctx.arc(tx, ty - ts * 0.5, ts * 0.9, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(60,100,55,0.8)';
            ctx.beginPath();
            ctx.arc(tx - ts * 0.25, ty - ts * 1.0, ts * 0.6, 0, Math.PI * 2);
            ctx.fill();
          }
          // field hue variation: subtle bands
          ctx.strokeStyle = 'rgba(40,70,40,0.15)';
          ctx.lineWidth = 1;
          const nl = 1 + Math.floor(vnoise(colIndex + 11, rowIndex + 11, seed) * 2);
          for (let l = 0; l < nl; l++) {
            const ly = cy - (y1 - y0) * 0.2 + l * ((y1 - y0) * 0.4 / Math.max(1, nl - 1));
            ctx.beginPath();
            ctx.moveTo(cx - 18 * sc, ly);
            ctx.lineTo(cx + 18 * sc, ly);
            ctx.stroke();
          }
        }
      }
    }
  }
  ctx.restore();
}

function toWorld(f, right, forward) {
  const H = f.heading * Math.PI / 180;
  const wx = f.x + right * Math.cos(H) + forward * Math.sin(H);
  const wz = f.z + forward * Math.cos(H) - right * Math.sin(H);
  return { wx, wz };
}

function heightAt(course, f, right, forward) {
  const { wx, wz } = toWorld(f, right, forward);
  return terrainHeight(course, wx, wz);
}

function worldFromRel(f, right, forward, course, r, d) {
  const { wx, wz } = toWorld(f, right, forward);
  return [wx, wz];
}

// remove unused placeholder by not calling above incorrectly; drawGround already uses toWorld via heightAt.

function drawIslandShape(ctx, f, course, cam, w, h) {
  if (course.terrain === 'mountains' || course.terrain === 'runway') return;
  const pts = [
    [120, 260], [260, 230], [420, 280], [560, 360], [620, 500],
    [560, 620], [420, 680], [260, 640], [140, 560], [90, 420],
  ];
  const proj = pts.map(([x, z]) => project(f, cam, x, z, 0, w, h));
  if (proj.some(p => !p)) return;
  const grad = ctx.createLinearGradient(0, h * 0.35, 0, h * 0.85);
  grad.addColorStop(0, '#7ab86a');
  grad.addColorStop(0.5, '#5fa06b');
  grad.addColorStop(1, '#4a7a4a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(proj[0].x, proj[0].y);
  for (let i = 1; i < proj.length; i++) {
    const prev = proj[i - 1];
    const cur = proj[i];
    const cx = (prev.x + cur.x) / 2;
    const cy = (prev.y + cur.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
  }
  ctx.closePath();
  ctx.fill();
  // coastline foam
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(proj[0].x, proj[0].y);
  for (let i = 1; i < proj.length; i++) {
    const prev = proj[i - 1];
    const cur = proj[i];
    const cx = (prev.x + cur.x) / 2;
    const cy = (prev.y + cur.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
  }
  ctx.closePath();
  ctx.stroke();
}

function drawTerrainFeatures(ctx, f, course, cam, w, h, time) {
  if (course.terrain === 'mountains') drawMountainPeaks(ctx, f, course, cam, w, h);
  if (course.runway) { drawRunway(ctx, f, course, cam, w, h, time); drawTownLights(ctx, f, course, cam, w, h, time); }
  drawShoreFoam(ctx, f, course, cam, w, h);
  return;
  if (course.terrain === 'mountains') drawMountainPeaks(ctx, f, course, cam, w, h);
  if (course.terrain !== 'mountains' && course.terrain !== 'runway') drawVillage(ctx, f, course, cam, w, h, time);
  if (course.runway) { drawRunway(ctx, f, course, cam, w, h, time); drawTownLights(ctx, f, course, cam, w, h, time); }
  // lantern strings removed; tiny dots only if needed (none in safe HUD areas)
  drawShoreFoam(ctx, f, course, cam, w, h);
}

function drawMountainPeaks(ctx, f, course, cam, w, h) {
  const horizon = h * 0.40;
  // layered ridge silhouettes
  for (let layer = 0; layer < 3; layer++) {
    const baseY = h * 0.40 + layer * 14;
    const alpha = 0.85 - layer * 0.2;
    ctx.fillStyle = layer === 0 ? `rgba(24,36,30,${alpha})` : `rgba(40,58,48,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    for (let x = 0; x <= w; x += 6) {
      const ridge = h * 0.30 - Math.abs(Math.sin(x * 0.006 + layer * 1.3)) * (30 + layer * 12) - Math.abs(Math.sin(x * 0.014 + layer)) * 20;
      ctx.lineTo(x, ridge);
    }
    ctx.lineTo(w, horizon);
    ctx.closePath();
    ctx.fill();
  }
  // snow on high crests
  ctx.fillStyle = 'rgba(245,248,255,0.85)';
  for (let x = 0; x <= w; x += 40) {
    const ridge = h * 0.40 - Math.abs(Math.sin(x * 0.006)) * 30;
    ctx.beginPath();
    ctx.arc(x, ridge, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // pine clusters
  ctx.fillStyle = 'rgba(16,40,24,0.75)';
  for (let i = 0; i < 40; i++) {
    const x = (i * 37) % w;
    const z = 120 + (i % 8) * 90;
    const pt = project(f, cam, x - 400 + (i % 5) * 200, z, 0, w, h);
    if (!pt) continue;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x - 2 * pt.scale, pt.y + 6 * pt.scale);
    ctx.lineTo(pt.x + 2 * pt.scale, pt.y + 6 * pt.scale);
    ctx.closePath();
    ctx.fill();
  }
  // valley river
  ctx.strokeStyle = 'rgba(90,140,180,0.6)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.3, h * 0.55);
  ctx.quadraticCurveTo(w * 0.5, h * 0.72, w * 0.7, h * 0.6);
  ctx.stroke();
}

function drawVillage(ctx, f, course, cam, w, h, time) {
  const houses = [
    [40,280],[60,300],[80,320],[30,340],[70,360],
    [50,420],[90,440],[60,460],
    [100,560],[120,580],[80,600],
  ];
  for (const [hx, hz] of houses) {
    const base = project(f, cam, hx, hz, 0, w, h);
    const top = project(f, cam, hx, hz, 10, w, h);
    const left = project(f, cam, hx - 4, hz, 0, w, h);
    const right = project(f, cam, hx + 4, hz, 0, w, h);
    if (!base || !top || !left || !right) continue;
    ctx.fillStyle = course.terrain === 'festival' ? '#5a3a6a' : '#3a4a5a';
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(right.x, base.y - Math.min(18, 10 * base.scale));
    ctx.lineTo(left.x, base.y - Math.min(18, 10 * base.scale));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a2f38';
    ctx.beginPath();
    ctx.moveTo(left.x, base.y - Math.min(18, 10 * base.scale));
    ctx.lineTo((left.x + right.x) / 2, base.y - Math.min(24, 16 * base.scale));
    ctx.lineTo(right.x, base.y - Math.min(18, 10 * base.scale));
    ctx.closePath();
    ctx.fill();
    const glow = 0.6 + 0.4 * Math.sin(time * 2 + hx);
    ctx.fillStyle = `rgba(255,200,90,${glow})`;
    ctx.fillRect((left.x + right.x) / 2 - 2, base.y - Math.min(15, 9 * base.scale), 4, 4);
  }
}

function drawShoreFoam(ctx, f, course, cam, w, h) {
  if (course.terrain !== 'coast' && course.terrain !== 'bay' && course.terrain !== 'isles') return;
  const xs = course.terrain === 'coast' ? [-66] : (course.terrain === 'bay' ? [-96, 96] : []);
  for (const x of xs) {
    for (let z = 80; z < 700; z += 22) {
      const pt = project(f, cam, x, z, 0.5, w, h);
      if (!pt) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2 * pt.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRunway(ctx, f, course, cam, w, h, time) {
  const cx = 0, cz = 1360, len = 1000, halfW = 80;
  const corners = [
    [cx - halfW, cz - len / 2],
    [cx + halfW, cz - len / 2],
    [cx + halfW, cz + len / 2],
    [cx - halfW, cz + len / 2],
  ];
  const pts = corners.map(([x, z]) => project(f, cam, x, z, 0, w, h));
  if (pts.some(p => !p)) return;
  ctx.fillStyle = '#1a1f28';
  ctx.beginPath();
  pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.fill();
  // touchdown stripes near threshold
  ctx.fillStyle = '#ffffff';
  const thrZ = cz - len / 2 + 8;
  for (let i = 0; i < 6; i++) {
    const z = thrZ + i * 12;
    const a = project(f, cam, -6, z, 0.1, w, h);
    const b = project(f, cam, 6, z + 8, 0.1, w, h);
    if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + 2, Math.abs(b.y - a.y) + 2);
  }
  // centreline dashes
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 18; i++) {
    const z = thrZ + 20 + i * 46;
    const a = project(f, cam, -1.5, z, 0.1, w, h);
    const b = project(f, cam, 1.5, z + 16, 0.1, w, h);
    if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + 2, Math.abs(b.y - a.y) + 2);
  }
  // approach lights
  for (let i = 0; i < 10; i++) {
    const z = cz - len / 2 - i * 28;
    const intensity = 0.55 + 0.45 * Math.sin(time * 4 + i);
    const lp = project(f, cam, 0, z, 1, w, h);
    if (lp) {
      ctx.fillStyle = `rgba(255,220,120,${intensity})`;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 3.5 * lp.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // edge lights
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const z = cz - len / 2 + i * (len / 13);
      const lp = project(f, cam, side * (halfW - 1), z, 1, w, h);
      if (lp) {
        ctx.fillStyle = side < 0 ? '#ff5555' : '#ffffff';
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, 2.2 * lp.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawTownLights(ctx, f, course, cam, w, h, time) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 18; i++) {
      const z = 760 + i * 34;
      const x = side * (70 + (i % 3) * 12);
      const pt = project(f, cam, x, z, 2, w, h);
      if (!pt) continue;
      const glow = 0.5 + 0.5 * Math.sin(time * 2 + i + side);
      ctx.fillStyle = side < 0 ? `rgba(255,180,90,${0.5 * glow})` : `rgba(120,180,255,${0.5 * glow})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.6 * pt.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawLanterns(ctx, f, course, cam, w, h, time) {
  const spacing = course.terrain === 'bay' ? 52 : 60;
  for (let i = 0; i < 18; i++) {
    const z = 90 + i * spacing;
    const sides = course.terrain === 'bay' ? [-1, 1] : [-1];
    for (const side of sides) {
      const x = side * (course.terrain === 'bay' ? 92 : 62);
      const lp = project(f, cam, x, z, 7, w, h);
      const base = project(f, cam, x, z, 0, w, h);
      if (!lp || !base) continue;
      ctx.strokeStyle = 'rgba(90,60,40,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(lp.x, lp.y);
      ctx.stroke();
      const glow = 0.7 + 0.3 * Math.sin(time * 2 + i + side);
      const g = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, 18 * lp.scale);
      g.addColorStop(0, `rgba(255,200,90,${glow})`);
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 8 * lp.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawDropTargets(ctx, f, drops, cam, w, h, time) {
  const nextDrop = drops.find(d => !d.passed);
  if (!nextDrop) return;
  const d = nextDrop;
  const base = project(f, cam, d.x, d.z, 0, w, h);
  if (!base) return;
  const r = 20 * base.scale;
  // beacon pillar
  const top = project(f, cam, d.x, d.z, 24, w, h);
  if (top) {
    ctx.strokeStyle = 'rgba(127,211,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x, base.y);
    ctx.stroke();
  }
  // bullseye
  const colors = ['rgba(255,210,90,0.95)','rgba(127,211,255,0.85)','rgba(255,210,90,0.95)'];
  for (let i = 2; i >= 0; i--) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,210,90,0.85)' : 'rgba(20,30,50,0.7)';
    ctx.beginPath();
    ctx.arc(base.x, base.y, r * (1 + i * 0.55), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colors[i];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(base.x, base.y, r * (1 + i * 0.55), 0, Math.PI * 2);
    ctx.stroke();
  }
  // label pill above
  const lx = base.x, ly = base.y - r * 2.6;
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.beginPath();
  ctx.roundRect(lx - 26, ly - 8, 52, 16, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,210,90,0.95)';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DROP', lx, ly + 3);
  ctx.textAlign = 'left';
}

function drawThermals(ctx, f, thermals, cam, w, h, time) {
  // nearest thermal for labeling
  let nearestIdx = -1, bestD = 1e9;
  thermals.forEach((t, idx) => {
    const d = Math.hypot(t.x - f.x, t.z - f.z);
    if (d < bestD) { bestD = d; nearestIdx = idx; }
  });
  thermals.forEach((t, idx) => {
    const base = project(f, cam, t.x, t.z, 0, w, h);
    if (!base) return;
    const rise = Math.min(120, 90 * base.scale);
    // ground ellipse
    ctx.fillStyle = 'rgba(180,220,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, 26 * base.scale, 8 * base.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,240,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, 26 * base.scale, 8 * base.scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    // 3 stacked rings rising
    for (let r = 0; r < 3; r++) {
      const y = base.y - (r + 1) * (rise / 3);
      const rr = (20 - r * 4) * base.scale;
      ctx.strokeStyle = `rgba(220,240,255,${0.45 - r * 0.1})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(base.x, y, rr, rr * 0.35, 0, 0, Math.PI * 2);
      ctx.stroke();
      // particles
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (let i = 0; i < 4; i++) {
        const ang = time * 2 + i * 1.6 + r;
        const px = base.x + Math.cos(ang) * (rr * 0.8);
        const py = y + Math.sin(time * 3 + i + r) * 3 * base.scale;
        ctx.beginPath();
        ctx.arc(px, py, 1.5 * base.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // birds circling
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    for (let b = 0; b < 2; b++) {
      const ang = time * 1.5 + b * Math.PI;
      const bx = base.x + Math.cos(ang) * (22 * base.scale);
      const by = base.y - rise * 0.6 + Math.sin(ang) * (6 * base.scale);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - 4, by - 2);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + 4, by - 2);
      ctx.stroke();
    }
    // label pill (nearest only)
    if (idx === nearestIdx) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.beginPath();
      ctx.roundRect(base.x + 28, base.y - 20, 62, 16, 6);
      ctx.fill();
      ctx.fillStyle = '#7fd3ff';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('THERMAL', base.x + 59, base.y - 12);
      ctx.textAlign = 'left';
    }
  });
}

function drawStormCells(ctx, f, cells, cam, w, h, time) {
  for (const s of cells) {
    const base = project(f, cam, s[0], s[1], 0, w, h);
    if (!base) continue;
    const r = s[2] * base.scale;
    const grad = ctx.createRadialGradient(base.x, base.y - 40 * base.scale, 4, base.x, base.y - 40 * base.scale, r);
    grad.addColorStop(0, 'rgba(60,70,90,0.7)');
    grad.addColorStop(1, 'rgba(60,70,90,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(base.x, base.y - 40 * base.scale, r, 0, Math.PI * 2);
    ctx.fill();
    // warning marker
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(base.x - 24, base.y - 80 * base.scale - 12, 48, 14);
    ctx.fillStyle = '#ff6b6b';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STORM', base.x, base.y - 80 * base.scale - 2);
    ctx.textAlign = 'left';
  }
}

function drawRings(ctx, f, rings, cam, w, h, time) {
  if (!rings) return;
  const nextIndex = rings.findIndex(r => !r.passed);
  let passedCount = 0;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    if (r.passed) { passedCount++; continue; }
    const p = project(f, cam, r.x, r.z, r.y, w, h);
    if (!p) continue;
    const isNext = i === nextIndex;
    const pulse = isNext ? (1 + 0.1 * Math.sin(time * 4)) : 1;
    const radius = (isNext ? 46 : 16) * p.scale * pulse;
    // outer glow
    if (isNext) {
      const glow = ctx.createRadialGradient(p.x, p.y, radius * 0.4, p.x, p.y, radius * 2.4);
      glow.addColorStop(0, 'rgba(255,211,138,0.7)');
      glow.addColorStop(1, 'rgba(255,211,138,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // torus
    ctx.strokeStyle = isNext ? '#ffd38a' : 'rgba(127,211,255,0.55)';
    ctx.lineWidth = isNext ? 8 : 3;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius, radius * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();
    // inner
    ctx.strokeStyle = isNext ? 'rgba(255,240,200,0.9)' : 'rgba(127,211,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius * 0.62, radius * 0.58, 0, 0, Math.PI * 2);
    ctx.stroke();
    // small badge for next
    if (isNext) {
      const bx = p.x + radius * 0.75;
      const by = p.y - radius * 0.55;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd38a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffd38a';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(passedCount + 1), bx, by);
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
    }
    passedCount++;
  }
}

export function drawAircraft(ctx, f, aircraft, w, h, time, cameraMode, cxOverride, cyOverride) {
  const scale = (cameraMode === 'cockpit' ? 0.72 : 1.0) * 1.15;
  const cx = (cxOverride != null) ? cxOverride : w * 0.5;
  const cy = (cyOverride != null) ? cyOverride : h * 0.70;
  const pitchShift = f.pitch * 8;
  ctx.save();
  ctx.translate(cx, cy + pitchShift);
  ctx.rotate(f.roll * 0.85);

  // shadow on ground
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath();
  ctx.ellipse(0, 92 * scale, 130 * scale, 22 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const color = aircraft.color;
  const accent = aircraft.accent;

  // main wings: tapered polygons, dihedral tips slightly up
  const wingGrad = ctx.createLinearGradient(-180 * scale, 0, 180 * scale, 0);
  wingGrad.addColorStop(0, shade(color, -0.24));
  wingGrad.addColorStop(0.5, color);
  wingGrad.addColorStop(1, shade(color, -0.24));
  ctx.fillStyle = wingGrad;
  // left wing
  ctx.beginPath();
  ctx.moveTo(-12 * scale, 17 * scale);
  ctx.lineTo(-180 * scale, -11 * scale);
  ctx.lineTo(-180 * scale, -25 * scale);
  ctx.lineTo(-12 * scale, -17 * scale);
  ctx.closePath();
  ctx.fill();
  // right wing
  ctx.beginPath();
  ctx.moveTo(12 * scale, 17 * scale);
  ctx.lineTo(180 * scale, -11 * scale);
  ctx.lineTo(180 * scale, -25 * scale);
  ctx.lineTo(12 * scale, -17 * scale);
  ctx.closePath();
  ctx.fill();
  // wing stripes near tips
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3 * scale;
  ctx.beginPath();
  ctx.moveTo(-150 * scale, -18 * scale);
  ctx.lineTo(-110 * scale, -18 * scale);
  ctx.moveTo(150 * scale, -18 * scale);
  ctx.lineTo(110 * scale, -18 * scale);
  ctx.stroke();
  // nav lights
  const redGlow = ctx.createRadialGradient(-180*scale, -18*scale, 1, -180*scale, -18*scale, 12*scale);
  redGlow.addColorStop(0, 'rgba(255,80,80,0.8)'); redGlow.addColorStop(1, 'rgba(255,80,80,0)');
  ctx.fillStyle = redGlow; ctx.beginPath(); ctx.arc(-180*scale, -18*scale, 12*scale, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#ff3333'; ctx.beginPath(); ctx.arc(-180*scale, -18*scale, 4*scale, 0, Math.PI*2); ctx.fill();
  const grnGlow = ctx.createRadialGradient(180*scale, -18*scale, 1, 180*scale, -18*scale, 12*scale);
  grnGlow.addColorStop(0, 'rgba(80,255,120,0.8)'); grnGlow.addColorStop(1, 'rgba(80,255,120,0)');
  ctx.fillStyle = grnGlow; ctx.beginPath(); ctx.arc(180*scale, -18*scale, 12*scale, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#33ff66'; ctx.beginPath(); ctx.arc(180*scale, -18*scale, 4*scale, 0, Math.PI*2); ctx.fill();

  // horizontal stabilisers at bottom
  ctx.fillStyle = shade(color, -0.08);
  ctx.beginPath();
  ctx.moveTo(-6 * scale, 40 * scale);
  ctx.lineTo(-65 * scale, 30 * scale);
  ctx.lineTo(-60 * scale, 38 * scale);
  ctx.lineTo(-6 * scale, 46 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6 * scale, 40 * scale);
  ctx.lineTo(65 * scale, 30 * scale);
  ctx.lineTo(60 * scale, 38 * scale);
  ctx.lineTo(6 * scale, 46 * scale);
  ctx.closePath();
  ctx.fill();

  // fuselage: short, foreshortened ellipse
  const fusH = 96 * scale;
  const fusGrad = ctx.createLinearGradient(0, -fusH / 2, 0, fusH / 2);
  fusGrad.addColorStop(0, shade(color, 0.24));
  fusGrad.addColorStop(0.45, color);
  fusGrad.addColorStop(1, shade(color, -0.34));
  ctx.fillStyle = fusGrad;
  ctx.beginPath();
  ctx.ellipse(0, 10 * scale, 27 * scale, fusH / 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // canopy on upper fuselage
  const canGrad = ctx.createRadialGradient(-3 * scale, -12 * scale, 2, 0, -8 * scale, 16 * scale);
  canGrad.addColorStop(0, 'rgba(180,230,255,0.95)');
  canGrad.addColorStop(1, 'rgba(60,120,180,0.72)');
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.ellipse(0, -8 * scale, 11 * scale, 17 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-3 * scale, -16 * scale, 3 * scale, 6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // vertical tail fin
  ctx.fillStyle = shade(color, -0.12);
  ctx.beginPath();
  ctx.moveTo(-10 * scale, 42 * scale);
  ctx.lineTo(0, -54 * scale);
  ctx.lineTo(10 * scale, 42 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(-3 * scale, -46 * scale);
  ctx.lineTo(0, -54 * scale);
  ctx.lineTo(3 * scale, -46 * scale);
  ctx.closePath();
  ctx.fill();

  // landing gear
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2 * scale;
  ctx.beginPath();
  ctx.moveTo(-12 * scale, 50 * scale);
  ctx.lineTo(-12 * scale, 72 * scale);
  ctx.moveTo(12 * scale, 50 * scale);
  ctx.lineTo(12 * scale, 72 * scale);
  ctx.stroke();
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(-12 * scale, 74 * scale, 5 * scale, 0, Math.PI * 2);
  ctx.arc(12 * scale, 74 * scale, 5 * scale, 0, Math.PI * 2);
  ctx.fill();

  // prop blur or exhaust (small, peeking above fuselage)
  if (aircraft.id === 'kestrel' || aircraft.id === 'albatross') {
    const g = ctx.createRadialGradient(0, -46 * scale, 2, 0, -52 * scale, 16 * scale);
    g.addColorStop(0, 'rgba(120,200,255,0.85)');
    g.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -48 * scale, 16 * scale, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // prop blur disc
    ctx.save();
    ctx.translate(0, -46 * scale);
    const blur = ctx.createRadialGradient(0, 0, 2, 0, 0, 18 * scale);
    blur.addColorStop(0, 'rgba(230,230,230,0.55)');
    blur.addColorStop(1, 'rgba(230,230,230,0)');
    ctx.fillStyle = blur;
    ctx.beginPath();
    ctx.arc(0, 0, 18 * scale, 0, Math.PI * 2);
    ctx.fill();
    // spinner
    ctx.fillStyle = '#c0c0c0';
    ctx.beginPath();
    ctx.arc(0, 0, 4 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // exhaust/contrail wisps from wing roots
  ctx.fillStyle = 'rgba(220,220,220,0.22)';
  ctx.beginPath();
  ctx.ellipse(-12 * scale, 8 * scale, 8 * scale, 4 * scale, 0, 0, Math.PI * 2);
  ctx.ellipse(12 * scale, 8 * scale, 8 * scale, 4 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // tail light
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 56 * scale, 3 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawSpeedLines(ctx, w, h, boost) {
  ctx.strokeStyle = `rgba(255,255,255,${0.28 * boost})`;
  ctx.lineWidth = 1;
  for (let i = 0; i < 22; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h * 0.7 + h * 0.15;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 24 + boost * 34);
    ctx.stroke();
  }
}

export function drawParticles(ctx, particles) {
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}