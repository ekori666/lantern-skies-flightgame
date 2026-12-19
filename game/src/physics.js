import { WEATHER } from './config.js';

export function createFlight(aircraft) {
  return {
    x: 0, z: 0, alt: 120,
    heading: 0, // degrees, 0 north
    speed: 0.35,
    pitch: 0, roll: 0,
    throttle: 0.55,
    boost: 0,
    vy: 0,
    stall: false,
    integrity: 1,
    windPhase: Math.random() * 10,
    crashReason: '',
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function updateFlight(f, aircraft, course, input, dt, opts = {}) {
  const w = WEATHER[course.weather] || WEATHER.Clear;
  // throttle control
  if (input.throttleUp) f.throttle = clamp(f.throttle + dt * 0.9, 0, 1);
  if (input.throttleDown) f.throttle = clamp(f.throttle - dt * 0.9, 0, 1);
  if (input.boost) f.boost = 0.9;

  const targetSpeed = 0.18 + f.throttle * (0.55 + aircraft.speed * 0.55) + f.boost * 0.35;
  f.speed += (targetSpeed - f.speed) * Math.min(1, dt * (1.2 + aircraft.handling));
  f.boost = Math.max(0, f.boost - dt * 1.6);

  // pitch/roll inputs
  let pitchInput = 0, rollInput = 0;
  if (input.pitchUp) pitchInput += 1;
  if (input.pitchDown) pitchInput -= 1;
  if (input.rollLeft) rollInput -= 1;
  if (input.rollRight) rollInput += 1;
  if (input.mouseSteer && input.mouseDown) {
    rollInput += clamp(input.mouseX * 1.6, -1, 1);
    pitchInput -= clamp(input.mouseY * 1.2, -1, 1);
  }

  const autoLevel = opts.autoLevel;
  if (autoLevel) {
    f.roll += (0 - f.roll) * Math.min(1, dt * 1.4);
    f.pitch += (0 - f.pitch) * Math.min(1, dt * 1.2);
  } else {
    f.roll += (rollInput * aircraft.handling * 1.6 - f.roll) * Math.min(1, dt * 2.2);
    f.pitch += (pitchInput * 1.1 - f.pitch) * Math.min(1, dt * 2.0);
  }
  f.roll = clamp(f.roll, -1, 1);
  f.pitch = clamp(f.pitch, -1, 1);

  // turn rate from roll + speed
  const turnRate = f.roll * (28 + f.speed * 40) * aircraft.handling;
  f.heading = (f.heading + turnRate * dt + 360) % 360;

  // altitude rate from pitch + speed, gravity
  const rad = f.heading * Math.PI / 180;
  const lift = (f.pitch * 0.9 + 0.12) * f.speed * 60;
  const gravity = 18;
  f.vy += (lift - gravity) * dt;
  f.vy *= 0.985;
  f.alt += f.vy * dt;
  if (f.alt < 0) f.alt = 0;

  // wind gust
  f.windPhase += dt * (0.7 + w.gust * 1.3);
  const gust = Math.sin(f.windPhase) * w.gust * 0.6 + Math.sin(f.windPhase * 2.3) * w.gust * 0.25;
  const windDir = (course.windDir || 0) * Math.PI / 180;
  const wx = Math.sin(windDir) * (w.wind + gust) * 12;
  const wz = Math.cos(windDir) * (w.wind + gust) * 12;

  // position
  f.x += (Math.sin(rad) * f.speed * 90 + wx) * dt;
  f.z += (Math.cos(rad) * f.speed * 90 + wz) * dt;

  // stall
  const stallSpeed = aircraft.stall;
  f.stall = f.speed < stallSpeed;
  if (f.stall) {
    f.vy -= 12 * dt;
    f.integrity = Math.max(0, f.integrity - dt * 0.05);
  }

  // terrain height
  const th = terrainHeight(course, f.x, f.z);
  if (f.alt <= th + 2) {
    if (f.vy < -8 || f.speed > 0.55) {
      f.crashReason = 'Hard impact';
      f.crashed = true;
    } else {
      f.landed = true;
    }
    f.alt = th + 2;
    f.vy = 0;
    f.speed *= 0.5;
  }

  // integrity damage from wind turbulence
  if (w.turbulence > 0.5 && Math.random() < w.turbulence * dt * 0.3) {
    f.integrity = Math.max(0, f.integrity - 0.02);
  }

  return f;
}

export function terrainHeight(course, x, z) {
  // simple procedural heights per terrain type
  const t = course.terrain;
  let h = 0;
  const n = (Math.sin(x * 0.012 + z * 0.009) + Math.cos(z * 0.015 - x * 0.007)) * 0.5;
  if (t === 'mountains') h = Math.max(0, n * 60 + 10);
  else if (t === 'isles') h = (Math.sin(x * 0.02) * Math.cos(z * 0.02) > 0.3) ? 6 : 0;
  else if (t === 'coast') h = (x < -80) ? 0 : (x > 60 ? 4 : 0);
  else if (t === 'bay') h = (Math.abs(x) < 90 && z > 0) ? 2 : 0;
  else if (t === 'runway') h = 0;
  else if (t === 'festival') h = (Math.sin(x * 0.03) > 0.6) ? 3 : 0;
  return h;
}

export function windDirFor(course) { return (course.id.length * 37) % 360; }