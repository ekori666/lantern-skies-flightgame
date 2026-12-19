export function spawnRingBurst(particles, x, y) {
  for (let i = 0; i < 28; i++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = 1 + Math.random() * 3;
    particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1, decay: 0.018 + Math.random() * 0.02, size: 2 + Math.random() * 3, color: ['#7fd3ff','#ffd38a','#ffffff'][i % 3], screen: true });
  }
}

export function updateParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy;
    p.vy += 0.02;
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

export function spawnConfetti(particles, w, h) {
  for (let i = 0; i < 80; i++) {
    particles.push({ x: Math.random() * w, y: -10 - Math.random() * 40, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 2, life: 1, decay: 0.003, size: 3 + Math.random() * 3, color: ['#ff9ad5','#ffd38a','#7fd3ff','#6fd3ff','#ff5f6d'][i % 5], screen: true });
  }
}