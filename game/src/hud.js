const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function drawHUD(ctx, state) {
  const { w, h, flight: f, course, aircraft, rings, drops, cargo, score, time, elapsed, mission, thermalActive, stormActive } = state;
  ctx.save();
  ctx.textBaseline = 'top';

  // Top bar: course + mission
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = '#eaf2ff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(course.name.toUpperCase(), 18, 10);
  const passed = rings ? rings.filter(r => r.passed).length : 0;
  const total = rings ? rings.length : 6;
  const ddone = drops ? drops.filter(d => d.passed).length : 0;
  const dtotal = drops ? drops.length : 3;
  ctx.font = 'bold 14px sans-serif';
  ctx.fillStyle = '#ffd38a';
  ctx.fillText(`RING ${passed}/${total}  ·  DROP ${ddone}/${dtotal}`, 18, 32);

  // timer & score top center
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd38a';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(formatTime(elapsed), w * 0.5, 10);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('SCORE ' + Math.round(score), w * 0.5, 32);
  ctx.textAlign = 'left';

  // ring counter top right
  const next = rings ? rings.find(r => !r.passed) : null;
  const dist = next ? Math.round(distance3(f, next)) : 0;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#7fd3ff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(`RING ${passed}/${total}`, w - 18, 8);
  ctx.fillStyle = '#eaf2ff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(next ? `NEXT ${dist} m` : 'RUNWAY AHEAD', w - 18, 34);
  ctx.textAlign = 'left';

  // Artificial horizon (left)
  const hx = 110, hy = h * 0.34, hr = 52;
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.beginPath();
  ctx.arc(hx, hy, hr + 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.clip();
  // sky/ground
  const pitchPx = f.pitch * 60;
  const roll = f.roll * 0.9;
  ctx.translate(hx, hy);
  ctx.rotate(roll);
  ctx.fillStyle = '#3a6fa8';
  ctx.fillRect(-hr, -hr + pitchPx, hr * 2, hr);
  ctx.fillStyle = '#5a7a4a';
  ctx.fillRect(-hr, pitchPx, hr * 2, hr);
  ctx.restore();
  ctx.strokeStyle = '#eaf2ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.stroke();
  // aircraft symbol
  ctx.strokeStyle = '#ffd38a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(hx - 22, hy);
  ctx.lineTo(hx - 6, hy);
  ctx.moveTo(hx + 6, hy);
  ctx.lineTo(hx + 22, hy);
  ctx.moveTo(hx, hy - 4);
  ctx.lineTo(hx, hy + 4);
  ctx.stroke();

  // Vertical speed (right of horizon)
  const vx = 210, vy = h * 0.34;
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.fillRect(vx - 12, vy - 70, 24, 140);
  ctx.strokeStyle = '#b7c7e6';
  ctx.strokeRect(vx - 12, vy - 70, 24, 140);
  const vs = f.vy;
  const vpy = vy - clamp(vs * 4, -60, 60);
  ctx.fillStyle = '#ffd38a';
  ctx.beginPath();
  ctx.moveTo(vx - 8, vpy);
  ctx.lineTo(vx + 8, vpy);
  ctx.lineTo(vx, vpy - (vs >= 0 ? 8 : -8));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#b7c7e6';
  ctx.font = '11px sans-serif';
  ctx.fillText('VS', vx - 8, vy + 78);

  // Throttle bar (right side)
  const tx = w - 70, ty = h * 0.28;
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.fillRect(tx - 14, ty, 28, 220);
  ctx.strokeStyle = '#b7c7e6';
  ctx.strokeRect(tx - 14, ty, 28, 220);
  const th = f.throttle * 220;
  const tg = ctx.createLinearGradient(0, ty + 220 - th, 0, ty + 220);
  tg.addColorStop(0, '#7fd3ff');
  tg.addColorStop(1, '#2a6f9e');
  ctx.fillStyle = tg;
  ctx.fillRect(tx - 10, ty + 220 - th, 20, th);
  ctx.fillStyle = '#b7c7e6';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('THR', tx, ty - 14);
  ctx.textAlign = 'left';
  if (f.boost > 0.05) {
    ctx.fillStyle = '#ff9a5a';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('BOOST', tx - 18, ty + 232);
  }

  // wind arrow
  const wdir = (course.windDir || 0) * Math.PI / 180;
  const wx = Math.sin(wdir), wz = Math.cos(wdir);
  const aw = 24, ah = 60;
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.strokeStyle = '#7fd3ff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(aw, ah, 78, 20, 6);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#7fd3ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(aw + 8, ah + 10);
  ctx.lineTo(aw + 8 + wx * 12, ah + 10 - wz * 12);
  ctx.stroke();
  ctx.fillStyle = '#7fd3ff';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('WIND', aw + 24, ah + 4);

  if (state.autoLevel) {
    ctx.fillStyle = 'rgba(127,211,255,0.9)';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('AUTO-LEVEL ON (L)', 18, 52);
  }

  // Huge instruments bottom
  const baseY = h - 92;
  // ALT
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.fillRect(18, baseY - 10, 250, 88);
  ctx.fillStyle = '#7fd3ff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('ALT', 30, baseY);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px monospace';
  ctx.fillText(Math.round(f.alt * 3.28).toLocaleString(), 30, baseY + 18);
  ctx.fillStyle = '#b7c7e6';
  ctx.font = '13px sans-serif';
  ctx.fillText('ft', 230, baseY + 52);

  // SPD
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.fillRect(w * 0.5 - 125, baseY - 10, 250, 88);
  ctx.fillStyle = '#ffd38a';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('SPD', w * 0.5 - 113, baseY);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(Math.round(f.speed * 120).toString(), w * 0.5, baseY + 18);
  ctx.fillStyle = '#b7c7e6';
  ctx.font = '13px sans-serif';
  ctx.fillText('kt', w * 0.5 + 95, baseY + 52);
  ctx.textAlign = 'left';

  // HDG
  ctx.fillStyle = 'rgba(0,0,0,0.92)';
  ctx.fillRect(w - 268, baseY - 10, 250, 88);
  ctx.fillStyle = '#ff9ad5';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('HDG', w - 256, baseY);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px monospace';
  ctx.fillText(String(Math.round(f.heading)).padStart(3, '0') + '°', w - 256, baseY + 18);
  ctx.fillStyle = '#b7c7e6';
  ctx.font = '13px sans-serif';
  ctx.fillText('deg', w - 60, baseY + 52);

  // warnings
  ctx.textAlign = 'center';
  if (f.stall) {
    ctx.fillStyle = 'rgba(255,60,60,0.85)';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('STALL WARNING', w * 0.5, h * 0.22);
  }
  const wthr = state.weather || {};
  if (wthr.turbulence > 0.5) {
    ctx.fillStyle = 'rgba(255,200,90,0.85)';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('TURBULENCE', w * 0.5, h * 0.27);
  }
  if (f.integrity < 0.5) {
    ctx.fillStyle = 'rgba(255,120,120,0.9)';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('HULL DAMAGE', w * 0.5, h * 0.32);
  }
  if (thermalActive) {
    ctx.fillStyle = 'rgba(127,211,255,0.9)';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('THERMAL LIFT', w * 0.5, h * 0.37);
  }
  if (stormActive) {
    ctx.fillStyle = 'rgba(255,120,120,0.9)';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('STORM TURBULENCE', w * 0.5, h * 0.42);
  }
  ctx.textAlign = 'left';

  ctx.restore();
}

function formatTime(s) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

function distance3(f, r) {
  const dx = r.x - f.x, dz = r.z - f.z, dy = r.y - f.alt;
  return Math.sqrt(dx * dx + dz * dz + dy * dy);
}