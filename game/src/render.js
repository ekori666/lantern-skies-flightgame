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
  grad.addColorStop(0, p.skyTop);
  grad.addColorStop(0.55, p.skyBot);
  grad.addColorStop(1, shade(p.skyBot, -0.15));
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
  const r = course.terrain === 'runway' ? 26 : 42;
  const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, r * 4);
  glow.addColorStop(0, p.sun);
  glow.addColorStop(0.35, p.sun + 'aa');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - r * 4, sy - r * 4, r * 8, r * 8);
  ctx.fillStyle = p.sun;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawCloud(ctx, c, f, w, h, course) {
  const baseX = ((c.x - f.x * 0.25) % (w * 1.4) + w * 1.4) % (w * 1.4) - w * 0.2;
  const y = c.y;
  const tint = course.terrain === 'night' || course.terrain === 'runway' ? '40,60,90' : (course.terrain === 'mountains' ? '235,245,255' : '255,200,170');
  ctx.save();
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 3; i++) {
    const rr = c.r * (1.1 - i * 0.22);
    const oy = i * 6;
    ctx.fillStyle = `rgba(${tint},0.4)`;
    ctx.beginPath();
    ctx.ellipse(baseX, y + oy, rr, rr * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // flat bottom
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = `rgba(${tint},0.25)`;
  ctx.fillRect(baseX - c.r * 1.1, y + 2, c.r * 2.2, c.r * 0.25);
  ctx.restore();
}

function drawHorizonSilhouettes(ctx, w, h, course) {
  const baseY = h * 0.40;
  ctx.save();
  if (course.terrain === 'mountains') {
    ctx.fillStyle = 'rgba(20,40,30,0.85)';
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= w; x += 6) {
      const y = baseY - Math.abs(Math.sin(x * 0.012)) * 45 - Math.abs(Math.sin(x * 0.005)) * 30;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  } else {
    // layered hills/islands
    for (let layer = 0; layer < 3; layer++) {
      const alpha = 0.35 + layer * 0.2;
      ctx.fillStyle = `rgba(30,50,40,${alpha})`;
      ctx.beginPath();
      ctx.moveTo(0, baseY + layer * 12);
      for (let x = 0; x <= w; x += 8) {
        const y = baseY + layer * 12 - Math.sin(x * 0.006 + layer) * (18 + layer * 8) - Math.cos(x * 0.013) * 10;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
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
    ctx.lineTo(bx + 6, by - 3);
    ctx.lineTo(bx + 12, by);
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

function drawGround(ctx, f, course, cam, w, h) {
  const rows = 34;
  const cols = 24;
  const dNear = 5;
  const dFar = 400;
  const step = (dFar - dNear) / rows;
  const halfW = 520;

  for (let i = rows - 1; i >= 0; i--) {
    const d0 = dNear + i * step;
    const d1 = d0 + step;
    for (let j = 0; j < cols; j++) {
      const r0 = -halfW + (j / cols) * (halfW * 2);
      const r1 = r0 + (halfW * 2) / cols;
      // compute terrain height at center
      const cf = (d0 + d1) / 2 - cam.back;
      const cr = (r0 + r1) / 2;
      const { wx, wz } = toWorld(f, cr, cf);
      const height = terrainHeight(course, wx, wz);
      const color = terrainColor(course, wx, wz, height);

      // project four corners with height
      const p00 = project(f, cam, ...worldFromRel(f, r0, d0 - cam.back, course, r0, d0), heightAt(course, f, r0, d0 - cam.back), w, h);
      const p10 = project(f, cam, ...worldFromRel(f, r1, d0 - cam.back, course, r1, d0), heightAt(course, f, r1, d0 - cam.back), w, h);
      const p11 = project(f, cam, ...worldFromRel(f, r1, d1 - cam.back, course, r1, d1), heightAt(course, f, r1, d1 - cam.back), w, h);
      const p01 = project(f, cam, ...worldFromRel(f, r0, d1 - cam.back, course, r0, d1), heightAt(course, f, r0, d1 - cam.back), w, h);
      if (!p00 || !p10 || !p11 || !p01) continue;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.lineTo(p01.x, p01.y);
      ctx.closePath();
      ctx.fill();

      // water sparkle
      if (color === course.palette.water && Math.random() < 0.025 && p00.y < h - 120) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(p00.x + 2, p00.y + 2, 2, 2);
      }
    }
  }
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
  // tree clusters
  ctx.fillStyle = 'rgba(20,50,30,0.8)';
  for (let i = 0; i < 120; i++) {
    const x = -200 + (i * 53) % 420;
    const z = 60 + (i * 97) % 860;
    if (course.terrain === 'mountains') continue;
    if (!islandAt(x, z)) continue;
    const pt = project(f, cam, x, z, 1, w, h);
    if (!pt) continue;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1.2, 2.0 * pt.scale), 0, Math.PI * 2);
    ctx.fill();
  }
  // roads: a few lines in world space
  ctx.strokeStyle = 'rgba(90,70,50,0.5)';
  ctx.lineWidth = 2;
  const roads = [[-40,120,60,820],[20,200,90,760]];
  for (const [x1,z1,x2,z2] of roads) {
    const a = project(f, cam, x1, z1, 0.2, w, h);
    const b = project(f, cam, x2, z2, 0.2, w, h);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); }
  }
  if (course.terrain === 'mountains') drawMountainPeaks(ctx, f, course, cam, w, h);
  if (course.terrain !== 'mountains' && course.terrain !== 'runway') drawVillage(ctx, f, course, cam, w, h, time);
  if (course.runway) { drawRunway(ctx, f, course, cam, w, h, time); drawTownLights(ctx, f, course, cam, w, h, time); }
  // lantern strings removed; tiny dots only if needed (none in safe HUD areas)
  drawShoreFoam(ctx, f, course, cam, w, h);
}

function drawMountainPeaks(ctx, f, course, cam, w, h) {
  // layered ridge silhouettes
  for (let layer = 0; layer < 3; layer++) {
    const baseY = h * 0.40 + layer * 14;
    const alpha = 0.85 - layer * 0.2;
    ctx.fillStyle = layer === 0 ? `rgba(24,36,30,${alpha})` : `rgba(40,58,48,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) {
      const ridge = baseY - Math.abs(Math.sin(x * 0.006 + layer * 1.3)) * (26 + layer * 10) - Math.abs(Math.sin(x * 0.014 + layer)) * 18;
      ctx.lineTo(x, ridge);
    }
    ctx.lineTo(w, h);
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
  for (const d of [nextDrop]) {
    if (d.passed) continue;
    const base = project(f, cam, d.x, d.z, 0, w, h);
    if (!base) continue;
    const r = 18 * base.scale;
    // beacon pillar
    const top = project(f, cam, d.x, d.z, 30, w, h);
    if (top) {
      ctx.strokeStyle = 'rgba(127,211,255,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(base.x, base.y);
      ctx.stroke();
    }
    // concentric circles
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 0 ? 'rgba(255,210,90,0.95)' : 'rgba(127,211,255,0.5)';
      ctx.lineWidth = i === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(base.x, base.y, r * (1 + i * 0.7), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(base.x - 22, base.y - r * 2.9, 44, 16);
    ctx.fillStyle = 'rgba(255,210,90,0.95)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DROP', base.x, base.y - r * 2.7);
    ctx.textAlign = 'left';
  }
}

function drawThermals(ctx, f, thermals, cam, w, h, time) {
  for (const t of thermals) {
    const base = project(f, cam, t.x, t.z, 0, w, h);
    if (!base) continue;
    const top = project(f, cam, t.x, t.z, t.y + 80, w, h);
    if (!top) continue;
    // translucent column
    const grad = ctx.createLinearGradient(top.x, top.y, base.x, base.y);
    grad.addColorStop(0, 'rgba(180,220,255,0)');
    grad.addColorStop(0.5, 'rgba(180,220,255,0.18)');
    grad.addColorStop(1, 'rgba(180,220,255,0.32)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, 18 * base.scale, 6 * base.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,240,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, 18 * base.scale, 6 * base.scale, 0, 0, Math.PI * 2);
    ctx.stroke();
    // particles spiral
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 6; i++) {
      const ang = time * 2 + i * 1.05;
      const px = base.x + Math.cos(ang) * (12 * base.scale);
      const py = base.y - (i * 6 * base.scale) - (Math.sin(time * 3 + i) * 4 * base.scale);
      ctx.beginPath();
      ctx.arc(px, py, 1.5 * base.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    // marker
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(base.x - 26, base.y - 30 * base.scale - 12, 52, 14);
    ctx.fillStyle = '#7fd3ff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THERMAL', base.x, base.y - 30 * base.scale - 2);
    ctx.textAlign = 'left';
  }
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
    const radius = (isNext ? 38 : 16) * p.scale * pulse;
    // outer glow
    if (isNext) {
      const glow = ctx.createRadialGradient(p.x, p.y, radius * 0.4, p.x, p.y, radius * 2.4);
      glow.addColorStop(0, 'rgba(255,211,138,0.45)');
      glow.addColorStop(1, 'rgba(255,211,138,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // torus
    ctx.strokeStyle = isNext ? '#ffd38a' : 'rgba(127,211,255,0.55)';
    ctx.lineWidth = isNext ? 6 : 3;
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
  ctx.fillStyle = '#ff3333';
  ctx.beginPath();
  ctx.arc(-180 * scale, -18 * scale, 4 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33ff66';
  ctx.beginPath();
  ctx.arc(180 * scale, -18 * scale, 4 * scale, 0, Math.PI * 2);
  ctx.fill();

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
    ctx.strokeStyle = 'rgba(230,230,230,0.45)';
    ctx.lineWidth = 2.5 * scale;
    const ang = time * 30;
    ctx.save();
    ctx.translate(0, -46 * scale);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-16 * scale, 0);
    ctx.lineTo(16 * scale, 0);
    ctx.moveTo(0, -16 * scale);
    ctx.lineTo(0, 16 * scale);
    ctx.stroke();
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