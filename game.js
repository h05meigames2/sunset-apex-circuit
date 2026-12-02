'use strict';
/* ============================================================================
   SUNSET APEX CIRCUIT — an original top-down racing game.
   Vanilla HTML5 canvas + JavaScript. No network requests, no libraries,
   no external assets. Keyboard (arrows / WASD) and mouse.
   ============================================================================ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const debugEl = document.getElementById('debug');
const VW = 1280, VH = 800;
const WORLD_W = 2400, WORLD_H = 1600;
const ROAD_HALF = 62;               // half width of the asphalt in px
const RUNOFF = 150;                 // how far past the edge the car may run

const params = new URLSearchParams(location.search);
const TOTAL_LAPS = Math.max(1, parseInt(params.get('laps') || '3', 10) || 3);
const DEMO = params.get('demo') === '1';
const SCREEN = params.get('screen') || '';   // 'race' | 'finish' | ''

/* ------------------------------------------------------------------ track */
const CTRL = [
  [1200, 233], [1660, 220], [2027, 400], [2140, 740], [1980, 1060],
  [2087, 1333], [1733, 1447], [1407, 1267], [1207, 1367], [860, 1447],
  [513, 1340], [400, 1013], [580, 827], [440, 560], [747, 340]
];

function catmullRomClosed(ctrl, segPer) {
  const n = ctrl.length, pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let j = 0; j < segPer; j++) {
      const t = j / segPer, t2 = t * t, t3 = t2 * t;
      pts.push({
        x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      });
    }
  }
  return pts;
}

const TRACK = (function buildTrack() {
  const pts = catmullRomClosed(CTRL, 26);
  const n = pts.length;
  const cum = new Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum[i] = total;
  }
  // Shift so cum[0] == 0 at the start/finish line.
  const first = cum[0];
  for (let i = 0; i < n; i++) cum[i] -= first;
  const normals = pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    let tx = b.x - a.x, ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    return { x: -ty, y: tx, tx, ty };
  });
  return { pts, cum, total: total - first, normals, n };
})();

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Pre-render the whole circuit once to an offscreen canvas. */
const trackCanvas = (function renderTrack() {
  const c = document.createElement('canvas');
  c.width = WORLD_W; c.height = WORLD_H;
  const g = c.getContext('2d');
  const rnd = mulberry32(20261202);

  // Grass with mow stripes.
  g.fillStyle = '#4f9a44';
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  for (let x = 0; x < WORLD_W; x += 90) {
    if ((x / 90) % 2 === 0) {
      g.fillStyle = '#57a64b';
      g.fillRect(x, 0, 90, WORLD_H);
    }
  }
  // Grass speckle.
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    g.fillRect(rnd() * WORLD_W, rnd() * WORLD_H, 3, 3);
  }

  const path = () => {
    g.beginPath();
    TRACK.pts.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.closePath();
  };
  const edgePath = (side) => {
    g.beginPath();
    TRACK.pts.forEach((p, i) => {
      const nm = TRACK.normals[i];
      const x = p.x + nm.x * side * (ROAD_HALF - 4);
      const y = p.y + nm.y * side * (ROAD_HALF - 4);
      i === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    });
    g.closePath();
  };

  // Gravel traps at the two tight corners (drawn under the asphalt).
  g.strokeStyle = '#c9a86a'; g.lineWidth = ROAD_HALF * 2 + 46;
  g.lineJoin = 'round'; g.lineCap = 'round';
  [[118, 150], [268, 300]].forEach(([a, b]) => {
    g.beginPath();
    for (let i = a; i <= b; i++) {
      const p = TRACK.pts[i % TRACK.n];
      i === a ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y);
    }
    g.stroke();
  });

  // Asphalt.
  path();
  g.strokeStyle = '#3c4148'; g.lineWidth = ROAD_HALF * 2;
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.stroke();
  // Asphalt texture: faint darker patches.
  g.save();
  path(); g.clip();
  for (let i = 0; i < 260; i++) {
    g.fillStyle = 'rgba(0,0,0,0.06)';
    const p = TRACK.pts[Math.floor(rnd() * TRACK.n)];
    g.fillRect(p.x + (rnd() - 0.5) * 110, p.y + (rnd() - 0.5) * 110, 14 + rnd() * 26, 8 + rnd() * 14);
  }
  g.restore();

  // Edge lines + centre dashes.
  edgePath(1); g.strokeStyle = '#f2f2f2'; g.lineWidth = 5; g.stroke();
  edgePath(-1); g.strokeStyle = '#f2f2f2'; g.lineWidth = 5; g.stroke();
  path();
  g.strokeStyle = '#f5c542'; g.lineWidth = 4;
  g.setLineDash([22, 28]); g.stroke(); g.setLineDash([]);

  // Start / finish line: checkered band across the road at sample 0.
  const s0 = TRACK.pts[0], nm0 = TRACK.normals[0];
  const cols = 12, rows = 2, cell = (ROAD_HALF * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      const along = nm0.tx * (r * 11 - 11);
      const across = -ROAD_HALF + cIdx * cell;
      const x = s0.x + nm0.x * across + along;
      const y = s0.y + nm0.y * across + along;
      g.fillStyle = (r + cIdx) % 2 === 0 ? '#111111' : '#ffffff';
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(nm0.ty, nm0.tx));
      g.fillRect(0, 0, 11, cell + 1);
      g.restore();
    }
  }

  // Trees (kept clear of the road).
  function nearRoad(x, y, margin) {
    for (let i = 0; i < TRACK.n; i += 4) {
      const p = TRACK.pts[i];
      if (Math.hypot(p.x - x, p.y - y) < ROAD_HALF + margin) return true;
    }
    return false;
  }
  for (let i = 0; i < 90; i++) {
    const x = 40 + rnd() * (WORLD_W - 80), y = 40 + rnd() * (WORLD_H - 80);
    if (nearRoad(x, y, 55)) continue;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.arc(x + 5, y + 6, 15, 0, Math.PI * 2); g.fill();
    g.fillStyle = i % 3 === 0 ? '#2e7d32' : '#388e3c';
    g.beginPath(); g.arc(x, y, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#66bb6a';
    g.beginPath(); g.arc(x - 4, y - 4, 6, 0, Math.PI * 2); g.fill();
  }

  // Tyre stacks guarding the hairpin.
  [[1960, 1107], [440, 933], [2080, 827]].forEach(([x, y]) => {
    for (let k = 0; k < 3; k++) {
      g.fillStyle = '#1c1c1c';
      g.beginPath(); g.arc(x + k * 4, y + k * 3, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#333333';
      g.beginPath(); g.arc(x + k * 4, y + k * 3, 5, 0, Math.PI * 2); g.fill();
    }
  });

  // Grandstand beside the main straight.
  g.fillStyle = '#5d4037'; g.fillRect(933, 128, 293, 35);
  g.fillStyle = '#ff7043'; g.fillRect(933, 117, 293, 13);
  g.fillStyle = '#ffffff'; g.font = 'bold 13px system-ui, sans-serif';
  g.fillText('GRANDSTAND', 989, 152);

  // Painted circuit name on the grass.
  g.save();
  g.translate(1173, 827); g.rotate(-0.12);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.font = 'bold 44px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('SUNSET APEX', 0, 0);
  g.restore();

  return c;
})();

/* ------------------------------------------------------------------- state */
const car = {
  x: 0, y: 0, angle: 0, speed: 0, steer: 0,
  seg: 0, prog: 0, lat: 0, cp: [false, false, false]
};
let state = 'menu';            // menu | countdown | race | paused | finish
let lap = 1, raceTime = 0, lapStart = 0, countT = 0, goT = 0;
let lapTimes = [], bestLap = null, totalTime = 0;
let banner = '', bannerT = 0;
let cam = { x: 0, y: 0 };
let skids = [];                // {x1,y1,x2,y2,a}
let parts = [];                // {x,y,vx,vy,life,max,size,color}
let drift = false;

const keys = {};
let mouseDown = false, mouseX = 0, mouseY = 0;
let startBtn = { x: 0, y: 0, w: 0, h: 0 };
let restartBtn = { x: 0, y: 0, w: 0, h: 0 };

function placeAtStart() {
  const idx = (TRACK.n - 8 + TRACK.n) % TRACK.n;
  const p = TRACK.pts[idx], nm = TRACK.normals[idx];
  car.x = p.x; car.y = p.y;
  car.angle = Math.atan2(nm.ty, nm.tx);
  car.speed = 0; car.steer = 0; car.seg = idx;
  car.prog = TRACK.cum[idx]; car.lat = 0; car.cp = [false, false, false];
  cam.x = clamp(car.x - VW / 2, 0, WORLD_W - VW);
  cam.y = clamp(car.y - VH / 2, 0, WORLD_H - VH);
}

function resetRace() {
  lap = 1; raceTime = 0; lapStart = 0; lapTimes = [];
  bestLap = null; totalTime = 0;
  skids = []; parts = [];
  placeAtStart();
  state = 'countdown'; countT = 3.0; goT = 0;
  banner = ''; bannerT = 0;
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function fmt(t) {
  if (t == null) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0');
}

/* ------------------------------------------------------------ nearest point */
function updateNearest() {
  let best = car.seg, bestD = Infinity;
  for (let k = -32; k <= 32; k++) {
    const i = (car.seg + k + TRACK.n * 2) % TRACK.n;
    const p = TRACK.pts[i];
    const d = (p.x - car.x) * (p.x - car.x) + (p.y - car.y) * (p.y - car.y);
    if (d < bestD) { bestD = d; best = i; }
  }
  car.seg = best;
  const p = TRACK.pts[best], nm = TRACK.normals[best];
  car.lat = (car.x - p.x) * nm.x + (car.y - p.y) * nm.y;
}

/* ------------------------------------------------------------------- input */
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
  if (e.key === 'Enter') {
    if (state === 'menu' || state === 'finish') resetRace();
  }
  if (e.key.toLowerCase() === 'r' && (state === 'race' || state === 'finish' || state === 'paused')) {
    resetRace();
  }
  if ((e.key.toLowerCase() === 'p' || e.key === 'Escape') && state === 'race') state = 'paused';
  else if ((e.key.toLowerCase() === 'p' || e.key === 'Escape') && state === 'paused') state = 'race';
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (VW / r.width),
    y: (e.clientY - r.top) * (VH / r.height)
  };
}
canvas.addEventListener('mousedown', (e) => {
  const p = canvasPos(e);
  mouseDown = true; mouseX = p.x; mouseY = p.y;
  if (state === 'menu' && inside(p, startBtn)) resetRace();
  else if (state === 'finish' && inside(p, restartBtn)) resetRace();
});
addEventListener('mouseup', () => { mouseDown = false; });
canvas.addEventListener('mousemove', (e) => {
  const p = canvasPos(e);
  mouseX = p.x; mouseY = p.y;
});
function inside(p, b) {
  return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
}

/* ------------------------------------------------------------------ update */
function completeLap() {
  const lt = raceTime - lapStart;
  lapTimes.push(lt);
  if (bestLap == null || lt < bestLap) bestLap = lt;
  lap++;
  if (lap > TOTAL_LAPS) {
    totalTime = raceTime;
    state = 'finish';
    banner = '';
  } else {
    lapStart = raceTime;
    banner = 'LAP ' + lap + ' / ' + TOTAL_LAPS;
    bannerT = 1.4;
  }
}

function update(dt) {
  if (state === 'countdown') {
    countT -= dt;
    if (countT <= 0) { state = 'race'; goT = 0.9; banner = 'GO!'; bannerT = 0.9; }
    return;
  }
  if (state !== 'race') return;

  raceTime += dt;
  if (bannerT > 0) bannerT -= dt;
  if (goT > 0) goT -= dt;

  // --- input: keyboard, mouse steer, or demo autopilot
  let throttle = false, brake = false, steerIn = 0;
  if (DEMO) {
    const ti = (car.seg + 16) % TRACK.n;
    const tp = TRACK.pts[ti];
    const diff = wrapAngle(Math.atan2(tp.y - car.y, tp.x - car.x) - car.angle);
    steerIn = clamp(diff * 2.4, -1, 1);
    throttle = true;
    if (Math.abs(diff) > 1.1 && car.speed > 260) brake = true;
  } else {
    throttle = keys['arrowup'] || keys['w'];
    brake = keys['arrowdown'] || keys['s'];
    if (keys['arrowleft'] || keys['a']) steerIn -= 1;
    if (keys['arrowright'] || keys['d']) steerIn += 1;
    if (mouseDown && steerIn === 0) {
      const wx = mouseX + cam.x, wy = mouseY + cam.y;
      const diff = wrapAngle(Math.atan2(wy - car.y, wx - car.x) - car.angle);
      if (Math.abs(diff) > 0.08) {
        steerIn = clamp(diff * 2.0, -1, 1);
        throttle = true;
      }
    }
  }

  const offRoad = Math.abs(car.lat) > ROAD_HALF;
  const maxSpeed = offRoad ? 205 : 520;

  car.steer += (steerIn - car.steer) * Math.min(1, dt * 10);
  if (throttle) car.speed += 340 * dt;
  if (brake) car.speed -= car.speed > 0 ? 540 * dt : 260 * dt;
  if (!throttle && !brake) car.speed -= car.speed * 0.45 * dt;
  if (offRoad) car.speed -= car.speed * 0.9 * dt;
  car.speed = clamp(car.speed, -130, maxSpeed);

  const spdFactor = clamp(car.speed / 300, -1, 1);
  car.angle += car.steer * 2.5 * spdFactor * dt;

  const prevX = car.x, prevY = car.y;
  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  updateNearest();

  // Soft barrier well past the edge: push the car back, bleed speed.
  if (Math.abs(car.lat) > ROAD_HALF + RUNOFF) {
    const p = TRACK.pts[car.seg], nm = TRACK.normals[car.seg];
    const s = car.lat > 0 ? 1 : -1;
    car.x = p.x + nm.x * s * (ROAD_HALF + RUNOFF);
    car.y = p.y + nm.y * s * (ROAD_HALF + RUNOFF);
    car.speed *= 0.55;
    updateNearest();
  }

  // --- lap / checkpoint logic
  const prevProg = car.prog;
  car.prog = TRACK.cum[car.seg];
  for (let k = 0; k < 3; k++) {
    const f = (k + 1) * 0.25 * TRACK.total;
    if (prevProg < f && car.prog >= f) car.cp[k] = true;
  }
  if (prevProg > TRACK.total * 0.8 && car.prog < TRACK.total * 0.2) {
    if (car.cp[0] && car.cp[1] && car.cp[2]) completeLap();
    car.cp = [false, false, false];
  }

  // --- drift / skid / dust
  drift = Math.abs(car.steer) > 0.75 && Math.abs(car.speed) > 300 && !offRoad;
  if (drift || offRoad) {
    const bx = car.x - Math.cos(car.angle) * 16, by = car.y - Math.sin(car.angle) * 16;
    const px = Math.cos(car.angle + Math.PI / 2), py = Math.sin(car.angle + Math.PI / 2);
    for (const s of [-1, 1]) {
      const wx = bx + px * 11 * s, wy = by + py * 11 * s;
      skids.push({ x1: wx, y1: wy, x2: wx - Math.cos(car.angle) * car.speed * dt * 1.4, y2: wy - Math.sin(car.angle) * car.speed * dt * 1.4, a: 0.55 });
    }
    if (skids.length > 500) skids.splice(0, skids.length - 500);
    parts.push({
      x: bx + (Math.random() - 0.5) * 14, y: by + (Math.random() - 0.5) * 14,
      vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
      life: 0, max: 0.7, size: 5 + Math.random() * 7,
      color: offRoad ? '210,180,120' : '200,200,200'
    });
  }
  for (let i = skids.length - 1; i >= 0; i--) {
    skids[i].a -= dt * 0.12;
    if (skids[i].a <= 0) skids.splice(i, 1);
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const pt = parts[i];
    pt.life += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    if (pt.life >= pt.max) parts.splice(i, 1);
  }

  // --- camera follows the car
  const tx = clamp(car.x - VW / 2, 0, WORLD_W - VW);
  const ty = clamp(car.y - VH / 2, 0, WORLD_H - VH);
  cam.x += (tx - cam.x) * Math.min(1, dt * 5);
  cam.y += (ty - cam.y) * Math.min(1, dt * 5);

  // Keep a machine-readable state snapshot for local verification.
  debugEl.textContent = JSON.stringify({
    state, lap, laps: TOTAL_LAPS, speedKmh: Math.round(Math.abs(car.speed) * 0.52),
    time: +raceTime.toFixed(2), prog: Math.round(car.prog), total: Math.round(TRACK.total),
    lapTimes: lapTimes.map((v) => +v.toFixed(2))
  });
}

/* -------------------------------------------------------------------- draw */
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawCar(g) {
  g.save();
  g.translate(car.x, car.y);
  g.rotate(car.angle);
  // shadow
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath(); g.ellipse(2, 3, 24, 13, 0, 0, Math.PI * 2); g.fill();
  // wheels (front pair steers)
  g.fillStyle = '#161616';
  const fw = car.steer * 0.38;
  [[13, -12, fw], [13, 12, fw], [-13, -12, 0], [-13, 12, 0]].forEach(([wx, wy, wa]) => {
    g.save(); g.translate(wx, wy); g.rotate(wa);
    g.fillRect(-5, -3, 11, 6);
    g.restore();
  });
  // body
  rr(g, -22, -11, 44, 22, 7);
  g.fillStyle = '#e63946'; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#7f1d1d'; g.stroke();
  // nose stripe
  g.fillStyle = '#ffffff';
  g.fillRect(8, -11, 4, 22);
  // windshield + roof + number
  g.fillStyle = '#1d3557';
  rr(g, 2, -8, 9, 16, 3); g.fill();
  g.fillStyle = '#f1faee';
  rr(g, -9, -8, 8, 16, 3); g.fill();
  g.fillStyle = '#e63946';
  g.font = 'bold 9px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('07', -5, 0);
  // spoiler
  g.fillStyle = '#7f1d1d';
  g.fillRect(-24, -13, 4, 26);
  // headlights / taillights
  g.fillStyle = '#ffe66d';
  g.beginPath(); g.arc(21, -7, 2.4, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(21, 7, 2.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ff8080';
  g.fillRect(-22, -8, 2, 4); g.fillRect(-22, 4, 2, 4);
  g.restore();
}

function drawWorld() {
  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));
  ctx.drawImage(trackCanvas, 0, 0);
  // skid marks
  ctx.lineCap = 'round';
  for (const s of skids) {
    ctx.strokeStyle = 'rgba(20,20,20,' + s.a.toFixed(2) + ')';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  }
  // particles
  for (const pt of parts) {
    const a = 1 - pt.life / pt.max;
    ctx.fillStyle = 'rgba(' + pt.color + ',' + (a * 0.55).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size * (1 + pt.life), 0, Math.PI * 2); ctx.fill();
  }
  drawCar(ctx);
  ctx.restore();
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(10,16,10,0.72)';
  rr(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1; ctx.stroke();
}

function drawHUD() {
  ctx.textBaseline = 'alphabetic';
  // Lap / time panel (top-left).
  panel(16, 14, 250, 108);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('LAP ' + Math.min(lap, TOTAL_LAPS) + ' / ' + TOTAL_LAPS, 30, 46);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8c9';
  ctx.fillText('TIME  ' + fmt(raceTime), 30, 76);
  ctx.fillText('BEST  ' + fmt(bestLap), 30, 102);

  // Speed readout (top-right).
  const kmh = Math.round(Math.abs(car.speed) * 0.52);
  panel(VW - 216, 14, 200, 108);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(String(kmh), VW - 40, 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('km/h', VW - 40, 90);
  // speed bar
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(VW - 196, 100, 160, 8);
  ctx.fillStyle = kmh > 200 ? '#e63946' : '#57a64b';
  ctx.fillRect(VW - 196, 100, 160 * clamp(kmh / 270, 0, 1), 8);

  // Controls hint (bottom-left).
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Arrows / WASD drive  •  hold mouse to steer  •  R restart  •  P pause', 18, VH - 16);

  // Minimap (bottom-right).
  const mw = 220, mh = 146, mx = VW - mw - 16, my = VH - mh - 16;
  panel(mx - 8, my - 8, mw + 16, mh + 16);
  const sx = mw / WORLD_W, sy = mh / WORLD_H;
  ctx.strokeStyle = '#dddddd'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  TRACK.pts.forEach((p, i) => {
    const X = mx + p.x * sx, Y = my + p.y * sy;
    i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
  });
  ctx.closePath(); ctx.stroke();
  // start line marker on the minimap
  ctx.fillStyle = '#ffe66d';
  ctx.fillRect(mx + TRACK.pts[0].x * sx - 3, my + TRACK.pts[0].y * sy - 3, 6, 6);
  // car dot
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.arc(mx + car.x * sx, my + car.y * sy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
  // label inside the panel, top-left, with a dark backing so it never
  // collides with the track drawing behind it
  ctx.fillStyle = 'rgba(10,16,10,0.72)';
  ctx.fillRect(mx - 2, my - 2, 92, 20);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('TRACK MAP', mx + 4, my + 13);

  // Centre banners.
  if (state === 'countdown') {
    const n = Math.ceil(countT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe66d';
    ctx.font = 'bold 110px system-ui, sans-serif';
    ctx.fillText(String(n > 0 ? n : ''), VW / 2, VH / 2 - 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('GET READY', VW / 2, VH / 2 + 20);
  } else if (bannerT > 0 && banner) {
    ctx.textAlign = 'center';
    ctx.fillStyle = banner === 'GO!' ? '#7CFC00' : '#ffffff';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(banner, VW / 2, 190);
  }
  if (state === 'paused') {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 0, VW, VH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.fillText('PAUSED', VW / 2, VH / 2);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('Press P to resume  •  R to restart', VW / 2, VH / 2 + 44);
  }
}

function drawMenu() {
  // Track overview behind the menu.
  const s = Math.min(VW / WORLD_W, VH / WORLD_H);
  const dw = WORLD_W * s, dh = WORLD_H * s;
  ctx.drawImage(trackCanvas, (VW - dw) / 2, (VH - dh) / 2, dw, dh);
  ctx.fillStyle = 'rgba(8, 20, 8, 0.62)';
  ctx.fillRect(0, 0, VW, VH);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('★  TOP-DOWN RACING  ★', VW / 2, 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 78px system-ui, sans-serif';
  ctx.fillText('SUNSET APEX', VW / 2, 196);
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillStyle = '#7CFC00';
  ctx.fillText('CIRCUIT', VW / 2, 250);

  ctx.fillStyle = '#e8f5e9';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('3 laps around a 15-corner circuit  •  beat your best time', VW / 2, 306);
  ctx.fillText('Stay on the asphalt — grass is slow, gravel traps are slower.', VW / 2, 336);

  ctx.font = '19px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8c9';
  ctx.fillText('↑ / W  accelerate      ↓ / S  brake & reverse', VW / 2, 408);
  ctx.fillText('← → / A D  steer      hold MOUSE  steer toward cursor', VW / 2, 438);
  ctx.fillText('R  restart      P  pause', VW / 2, 468);

  startBtn = { x: VW / 2 - 160, y: 520, w: 320, h: 64 };
  ctx.fillStyle = '#e63946';
  rr(ctx, startBtn.x, startBtn.y, startBtn.w, startBtn.h, 12); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('START RACE', VW / 2, startBtn.y + 42);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('or press ENTER', VW / 2, startBtn.y + 92);
}

function drawFinish() {
  drawWorld();
  ctx.fillStyle = 'rgba(8, 20, 8, 0.66)';
  ctx.fillRect(0, 0, VW, VH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe66d';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('🏁  RACE COMPLETE  🏁', VW / 2, 130);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText('TOTAL  ' + fmt(totalTime), VW / 2, 196);

  panel(VW / 2 - 260, 240, 520, 60 + lapTimes.length * 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LAP TIMES', VW / 2 - 236, 278);
  ctx.font = '20px system-ui, sans-serif';
  lapTimes.forEach((lt, i) => {
    const y = 312 + i * 34;
    ctx.fillStyle = lt === bestLap ? '#7CFC00' : '#e8f5e9';
    ctx.fillText('Lap ' + (i + 1), VW / 2 - 236, y);
    ctx.textAlign = 'right';
    ctx.fillText(fmt(lt) + (lt === bestLap ? '  ★ best' : ''), VW / 2 + 236, y);
    ctx.textAlign = 'left';
  });

  restartBtn = { x: VW / 2 - 160, y: 330 + lapTimes.length * 34, w: 320, h: 64 };
  ctx.fillStyle = '#e63946';
  rr(ctx, restartBtn.x, restartBtn.y, restartBtn.w, restartBtn.h, 12); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RACE AGAIN', VW / 2, restartBtn.y + 42);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('or press R / ENTER', VW / 2, restartBtn.y + 92);
}

/* -------------------------------------------------------------------- loop */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  update(dt);
  ctx.clearRect(0, 0, VW, VH);
  if (state === 'menu') drawMenu();
  else if (state === 'finish') drawFinish();
  else { drawWorld(); drawHUD(); }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------- boot / URL modes */
placeAtStart();
if (SCREEN === 'finish') {
  lapTimes = [48.214, 46.870, 47.531].slice(0, TOTAL_LAPS);
  bestLap = Math.min.apply(null, lapTimes);
  totalTime = lapTimes.reduce((a, b) => a + b, 0);
  lap = TOTAL_LAPS + 1;
  raceTime = totalTime;
  state = 'finish';
  car.speed = 0;
  debugEl.textContent = JSON.stringify({
    state, lap, laps: TOTAL_LAPS, speedKmh: 0,
    time: +raceTime.toFixed(2), prog: 0, total: Math.round(TRACK.total),
    lapTimes: lapTimes.map((v) => +v.toFixed(2))
  });
} else if (SCREEN === 'race') {
  // Mid-race view: car part-way around lap 1 at speed.
  const idx = 120;
  const p = TRACK.pts[idx], nm = TRACK.normals[idx];
  car.x = p.x; car.y = p.y;
  car.angle = Math.atan2(nm.ty, nm.tx);
  car.seg = idx; car.prog = TRACK.cum[idx];
  car.speed = 380;
  raceTime = 23.41; lapStart = 0;
  cam.x = clamp(car.x - VW / 2, 0, WORLD_W - VW);
  cam.y = clamp(car.y - VH / 2, 0, WORLD_H - VH);
  state = 'race';
} else if (DEMO) {
  resetRace();
}
requestAnimationFrame(frame);
