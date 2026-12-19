export const keys = {};
export const mouse = { x: 0, y: 0, down: false, dx: 0, dy: 0 };

export function initInput(canvas) {
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width * 2 - 1;
    const ny = (e.clientY - r.top) / r.height * 2 - 1;
    mouse.dx = nx - mouse.x;
    mouse.dy = ny - mouse.y;
    mouse.x = nx;
    mouse.y = ny;
  });
  canvas.addEventListener('mousedown', () => { mouse.down = true; });
  window.addEventListener('mouseup', () => { mouse.down = false; });
}

export function isDown(code) { return !!keys[code]; }
export function anyKey() { return Object.keys(keys).some(k => keys[k]); }