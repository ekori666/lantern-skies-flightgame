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
  const { w, h, flight: f, course, aircraft, rings, particles, clouds, cameraMode, time } = state;
  const cam = cameraMode === 'cockpit'
    ? { back: 4, focal: 520, height: f.alt + 1.5, horizon: 0.46, pitchShift: 90 }
    : { back: 18, focal: 480, height: f.alt + 12, horizon: 0.42, pitchShift: 110 };

  // sky
  const p = course.palette;
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.55);
  grad.addColorStop(0, p.skyTop);
  grad.addColorStop(1, p.skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // sun/moon
  const sx = w * 0.72, sy = h * 0.18;
  const sunGrad = ctx.createRadialGradient(sx, sy, 2, sx, sy, 60);
  sunGrad.addColorStop(0, p.sun);
  sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(sx - 80, sy - 80, 160, 160);

  // clouds
  for (const c of clouds) {
    const cx = ((c.x - f.x * 0.3) % w + w) % w;
    const cy = c.y;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, c.r, c.r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // ground grid
  drawGround(ctx, f, course, cam, w, h);

  // mountains as verticals for mountain terrain
  if (course.terrain === 'mountains') drawMountainPeaks(ctx, f, course, cam, w, h);

  // runway
  if (course.runway) drawRunway(ctx, f, course, cam, w, h, time);

  // lantern strings
  if (course.terrain === 'bay' || course.terrain === 'festival' || course.terrain === 'runway') {
    drawLanterns(ctx, f, course, cam, w, h, time);
  }

  // rings
  drawRings(ctx, f, rings, cam, w, h, time);

  // particles (world-space handled as screen-space by caller? draw all)
  if (state.particles) {
    for (const pt of state.particles) {
      if (pt.screen) {
        ctx.globalAlpha = pt.life;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // aircraft
  drawAircraft(ctx, f, aircraft, w, h, time);

  // speed lines at boost
  if (f.boost > 0.1) drawSpeedLines(ctx, w, h, f.boost);
}

function terrainColor(course, x, z, height) {
  const p = course.palette;
  const t = course.terrain;
  if (t === 'coast') {
    if (x < -70) return p.water;
    if (height > 2) return '#7a9a6a';
    return '#8fc07a';
  }
  if (t === 'bay') {
    if (Math.abs(x) > 110) return p.water;
    return height > 1 ? '#4a3a5e' : '#3a2a4e';
  }
  if (t === 'mountains') {
    if (height > 35) return '#dfe6f2';
    if (height > 18) return '#8a96a8';
    return '#5a6f5a';
  }
  if (t === 'isles') {
    const island = Math.sin(x * 0.02) * Math.cos(z * 0.02) > 0.3;
    return island ? '#5fa06a' : p.water;
  }
  if (t === 'runway') {
    return (Math.abs(x) < 12) ? '#2a2f38' : '#1f3a24';
  }
  if (t === 'festival') {
    return (Math.sin(x * 0.05 + z * 0.03) > 0) ? '#5a3a6a' : '#4a2a5a';
  }
  return p.ground;
}

function drawGround(ctx, f, course, cam, w, h) {
  const rows = 28;
  const cols = 22;
  const dNear = 6;
  const dFar = 320;
  const step = (dFar - dNear) / rows;
  const halfW = 130;

  for (let i = rows - 1; i >= 0; i--) {
    const d0 = dNear + i * step;
    const d1 = d0 + step;
    for (let j = 0; j < cols; j++) {
      const r0 = -halfW + (j / cols) * (halfW * 2);
      const r1 = r0 + (halfW * 2) / cols;
      const pts = [
        project(f, cam, ...inv(f, r0, d0), 0, w, h),
      ];
      // project four corners with terrain height
      const c00 = corner(f, cam, r0, d0, course, w, h);
      const c10 = corner(f, cam, r1, d0, course, w, h);
      const c11 = corner(f, cam, r1, d1, course, w, h);
      const c01 = corner(f, cam, r0, d1, course, w, h);
      if (!c00 || !c10 || !c11 || !c01) continue;
      // terrain height at center
      const cf = (d0 + d1) / 2 - cam.back;
      const cr = (r0 + r1) / 2;
      const { wx, wz } = toWorld(f, cr, cf);
      const height = terrainHeight(course, wx, wz);
      const color = terrainColor(course, wx, wz, height);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(c00.x, c00.y);
      ctx.lineTo(c10.x, c10.y);
      ctx.lineTo(c11.x, c11.y);
      ctx.lineTo(c01.x, c01.y);
      ctx.closePath();
      ctx.fill();

      // water sparkle
      if (color === course.palette.water) {
        if (Math.random() < 0.015) {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(c00.x + 2, c00.y + 2, 2, 2);
        }
      }
    }
  }
}

function corner(f, cam, r, d, course, w, h) {
  const forwardWorld = d - cam.back;
  const { wx, wz } = toWorld(f, r, forwardWorld);
  const y = terrainHeight(course, wx, wz);
  const pt = project(f, { ...cam, back: 0 }, f.x + (wx - f.x), f.z + (wz - f.z), y, w, h);
  // project expects world x,z; easier call project with actual world coords:
  return project(f, cam, wx, wz, y, w, h);
}

function toWorld(f, right, forward) {
  const H = f.heading * Math.PI / 180;
  const wx = f.x + right * Math.cos(H) + forward * Math.sin(H);
  const wz = f.z + forward * Math.cos(H) - right * Math.sin(H);
  return { wx, wz };
}

function inv(f, r, d) { return [r, d]; }

function drawMountainPeaks(ctx, f, course, cam, w, h) {
  // draw a few peaks as triangles based on noise
  for (let i = 0; i < 18; i++) {
    const z = 80 + i * 45;
    const x = Math.sin(i * 1.7) * 90;
    const height = 30 + Math.abs(Math.cos(i * 2.3)) * 40;
    const p = project(f, cam, x, z, height, w, h);
    const b = project(f, cam, x, z, 0, w, h);
    if (!p || !b) continue;
    const left = project(f, cam, x - 18, z, 0, w, h);
    const right = project(f, cam, x + 18, z, 0, w, h);
    if (!left || !right) continue;
    ctx.fillStyle = height > 45 ? '#eef4fa' : '#9aa8bc';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRunway(ctx, f, course, cam, w, h, time) {
  const cx = 0, cz = 1000, len = 220, halfW = 12;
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
  // touchdown zone stripes
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) {
    const z = cz - 60 + i * 25;
    const a = project(f, cam, -6, z, 0.1, w, h);
    const b = project(f, cam, 6, z + 8, 0.1, w, h);
    if (a && b) {
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + 2, Math.abs(b.y - a.y) + 2);
    }
  }
  // approach lights blinking
  for (let i = 0; i < 8; i++) {
    const z = cz - len / 2 - i * 30;
    const intensity = 0.6 + 0.4 * Math.sin(time * 4 + i);
    const lp = project(f, cam, 0, z, 1, w, h);
    if (lp) {
      ctx.fillStyle = `rgba(255,220,120,${intensity})`;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 3 * lp.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // runway edge lights
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 12; i++) {
      const z = cz - len / 2 + i * (len / 11);
      const lp = project(f, cam, side * halfW, z, 1, w, h);
      if (lp) {
        ctx.fillStyle = '#ff5555';
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, 2 * lp.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawLanterns(ctx, f, course, cam, w, h, time) {
  for (let i = 0; i < 16; i++) {
    const z = 100 + i * 55;
    for (const side of [-1, 1]) {
      const x = side * (course.terrain === 'bay' ? 105 : 70);
      const lp = project(f, cam, x, z, 6, w, h);
      if (!lp) continue;
      // post
      const base = project(f, cam, x, z, 0, w, h);
      if (base) {
        ctx.strokeStyle = 'rgba(80,60,40,0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(lp.x, lp.y);
        ctx.stroke();
      }
      const glow = 0.7 + 0.3 * Math.sin(time * 2 + i + side);
      const g = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, 16 * lp.scale);
      g.addColorStop(0, `rgba(255,200,90,${glow})`);
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 16 * lp.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRings(ctx, f, rings, cam, w, h, time) {
  if (!rings) return;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    if (r.passed) continue;
    const p = project(f, cam, r.x, r.z, r.y, w, h);
    if (!p) continue;
    const radius = 18 * p.scale;
    const isNext = i === (rings.findIndex(x => !x.passed));
    // glow
    ctx.strokeStyle = isNext ? '#7fd3ff' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = isNext ? 4 : 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius, radius * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();
    // inner
    ctx.strokeStyle = isNext ? 'rgba(127,211,255,0.6)' : 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, radius * 0.6, radius * 0.33, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (isNext) {
      const glow = ctx.createRadialGradient(p.x, p.y, radius * 0.5, p.x, p.y, radius * 2.2);
      glow.addColorStop(0, 'rgba(127,211,255,0.35)');
      glow.addColorStop(1, 'rgba(127,211,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // off-screen arrow for next ring
  const next = rings.find(r => !r.passed);
  if (next) {
    const p = project(f, cam, next.x, next.z, next.y, w, h);
    if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
      // draw arrow at edge
      const ang = Math.atan2((next.z - f.z) * 0 + 0, 0); // placeholder
      const edgeX = clamp(p ? p.x : w * 0.5, 40, w - 40);
      const edgeY = clamp(p ? p.y : h * 0.5, 40, h - 40);
      ctx.fillStyle = '#7fd3ff';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('›', edgeX, edgeY);
    }
  }
}

function drawAircraft(ctx, f, aircraft, w, h, time) {
  const cx = w * 0.5;
  const cy = h * 0.62;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.roll * 0.35);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 18, 46, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // fuselage
  ctx.fillStyle = aircraft.color;
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.lineTo(12, -10);
  ctx.lineTo(10, 34);
  ctx.lineTo(0, 44);
  ctx.lineTo(-10, 34);
  ctx.lineTo(-12, -10);
  ctx.closePath();
  ctx.fill();
  // cockpit
  ctx.fillStyle = aircraft.accent;
  ctx.beginPath();
  ctx.ellipse(0, -18, 6, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  // wings
  ctx.save();
  ctx.rotate(-f.roll * 0.15);
  ctx.fillStyle = aircraft.color;
  ctx.beginPath();
  ctx.moveTo(-12, -5);
  ctx.lineTo(-58, 8);
  ctx.lineTo(-52, 16);
  ctx.lineTo(-10, 12);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(12, -5);
  ctx.lineTo(58, 8);
  ctx.lineTo(52, 16);
  ctx.lineTo(10, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // tail
  ctx.fillStyle = aircraft.color;
  ctx.beginPath();
  ctx.moveTo(-6, 34);
  ctx.lineTo(-22, 46);
  ctx.lineTo(-18, 50);
  ctx.lineTo(0, 40);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6, 34);
  ctx.lineTo(22, 46);
  ctx.lineTo(18, 50);
  ctx.lineTo(0, 40);
  ctx.closePath();
  ctx.fill();
  // prop / jet glow
  if (aircraft.id === 'kestrel' || aircraft.id === 'albatross') {
    const g = ctx.createRadialGradient(0, -56, 2, 0, -60, 18);
    g.addColorStop(0, 'rgba(120,200,255,0.9)');
    g.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -56, 18, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(220,220,220,0.7)';
    ctx.lineWidth = 2;
    const ang = time * 25;
    ctx.save();
    ctx.translate(0, -54);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(-16, 0); ctx.lineTo(16, 0);
    ctx.moveTo(0, -16); ctx.lineTo(0, 16);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawSpeedLines(ctx, w, h, boost) {
  ctx.strokeStyle = `rgba(255,255,255,${0.25 * boost})`;
  ctx.lineWidth = 1;
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h * 0.7 + h * 0.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 20 + boost * 30);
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