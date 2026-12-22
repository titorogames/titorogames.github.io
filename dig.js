// The mine: a WebGL layer drawn over the page. One world unit is one CSS pixel, so 3D blocks line up
// with the HTML sections beneath them. Scrolling moves the "front"; every row the front passes is smashed.
import * as T from './vendor/three.min.js';

const { PI, sin, cos, abs, min, max, floor, ceil, round, random, hypot, exp } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - exp(-k * dt));
const hash = (r, c, s = 0) => { const v = sin(r * 127.1 + c * 311.7 + s * 74.7) * 43758.5453; return v - floor(v); };

const FOV = 28;
const PAD = 140; // extra canvas above and below the screen, so native scrolling never shows an edge
const INK = 0x3a1a35;
const STRATA = ['#a8653c', '#bd6a42', '#c25a58', '#a84a7c', '#7d48a8', '#5a4bbd', '#4660c4', '#c8603a', '#e08a2c'];
const GEMS = ['#ff6fae', '#a66bff', '#3fe0b0', '#4fc3ff', '#ff5a5f'];

export function startDig({ reducedMotion, onGems }) {
  const html = document.documentElement;
  const page = document.getElementById('page');
  const hero = document.getElementById('top');
  const contact = document.getElementById('contact');
  const footer = page.querySelector('footer');
  const hud = document.getElementById('hud');
  const hudDepth = document.getElementById('hud-depth');
  const hudGems = document.getElementById('hud-gems');
  const hudGem = document.getElementById('hud-gem');

  const canvas = document.createElement('canvas');
  canvas.id = 'dig';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(FOV, 1, 10, 10000);
  scene.add(new T.HemisphereLight('#ffffff', '#c08cc8', 2.1));
  const sun = new T.DirectionalLight('#fff3dc', 2.3);
  sun.position.set(-0.5, 0.9, 1.1);
  scene.add(sun);

  // ---------- shared materials and instanced pools ----------
  const M = new T.Matrix4(), Q = new T.Quaternion(), Eu = new T.Euler(), P = new T.Vector3(), Sc = new T.Vector3(), C = new T.Color();

  function pool(geo, mat, cap) {
    const mesh = new T.InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    let n = 0;
    return {
      begin() { n = 0; },
      put(x, y, z, sx, sy, sz, rx, ry, rz, color) {
        if (n >= cap) return;
        M.compose(P.set(x, y, z), Q.setFromEuler(Eu.set(rx, ry, rz)), Sc.set(sx, sy, sz));
        mesh.setMatrixAt(n, M);
        mesh.setColorAt(n++, color);
      },
      end() {
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      },
    };
  }

  function blockTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(70,20,60,.13)';
    for (const [x, y, w, h] of [[22, 30, 26, 15], [78, 20, 15, 10], [88, 70, 24, 16], [34, 84, 16, 12], [62, 52, 10, 7], [60, 102, 20, 9]]) {
      g.beginPath();
      g.roundRect ? g.roundRect(x, y, w, h, 6) : g.rect(x, y, w, h);
      g.fill();
    }
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(60,15,55,.22)';
    g.strokeRect(0, 0, 128, 128);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  const gemGeo = new T.LatheGeometry([[0, -0.55], [0.5, 0.08], [0.33, 0.34], [0, 0.34]].map(([x, y]) => new T.Vector2(x, y)), 7).toNonIndexed();
  gemGeo.computeVertexNormals();
  const coinGeo = new T.CylinderGeometry(0.42, 0.42, 0.13, 20);
  coinGeo.rotateX(PI / 2);
  const gemMat = new T.MeshPhongMaterial({ flatShading: true, shininess: 90, specular: '#ffffff', emissive: '#40103a' });
  const coinMat = new T.MeshPhongMaterial({ shininess: 80, specular: '#fff0a0', emissive: '#5a2c00' });
  const blockMat = new T.MeshLambertMaterial({ map: blockTexture() });
  const blocks = pool(new T.RoundedBoxGeometry(1, 1, 1, 2, 0.1), blockMat, 1500);
  const grass = pool(new T.RoundedBoxGeometry(1, 1, 1, 2, 0.16), new T.MeshLambertMaterial(), 260);
  const crumbs = pool(new T.RoundedBoxGeometry(1, 1, 1, 1, 0.14), blockMat, 480);
  const puffs = pool(new T.SphereGeometry(0.5, 10, 8), new T.MeshLambertMaterial({ emissive: '#5a4a50', transparent: true, opacity: 0.5, depthWrite: false }), 90);
  const gems = pool(gemGeo, gemMat, 260);
  const coins = pool(coinGeo, coinMat, 200);
  const GEM_C = GEMS.map((c) => new T.Color(c));
  const GOLD = new T.Color('#ffc21f'), GRASS = [new T.Color('#5fc46a'), new T.Color('#74d472'), new T.Color('#4fb766')], DUST = new T.Color('#e3b793');

  const miner = makeMiner();
  scene.add(miner.root);

  // ---------- grid laid over the page ----------
  let W = 0, vh = 0, S = 60, cols = 0, rows = 0, ox = 0, surfaceY = 0, floorY = 0, canvasH = 0;
  let broken = new Uint8Array(0), rowInfo = [], strata = [], sections = [];
  let dpr = 1, dirty = true, front = 0, doneRows = 0, first = true;
  const isBroken = (r, c) => broken[r * cols + c];
  const pageTop = (el) => el.getBoundingClientRect().top - page.getBoundingClientRect().top;

  function layout() {
    const w = page.clientWidth;
    // Phone address bars change innerHeight all the time; only a real resize counts.
    if (w !== W || abs(window.innerHeight - vh) > 130) vh = window.innerHeight;
    W = w;
    S = W < 700 ? round(W / 8.4) : round(clamp(W / 21, 54, 78));
    cols = ceil(W / S) + 1;
    if (cols % 2 === 0) cols++;
    ox = W / 2 - (cols * S) / 2;

    hero.style.minHeight = '';
    hero.style.minHeight = `${ceil(hero.offsetHeight)}px`;
    const els = [...page.querySelectorAll('.gap, .cave')];
    els.forEach((el) => { el.style.minHeight = ''; });
    const heights = els.map((el) => ceil(el.offsetHeight / S - 0.01) * S);
    els.forEach((el, i) => { el.style.minHeight = `${heights[i]}px`; });

    surfaceY = pageTop(els[0]);
    floorY = pageTop(footer);
    rows = round((floorY - surfaceY) / S);
    sections = [];
    rowInfo = [];
    let top = surfaceY;
    let side = 0;
    const small = W < 700;
    const lanes = small ? [0.54, 0.5, 0.76] : W < 1100 ? [0.72, 0.3, 0.84] : [0.72, 0.16, 0.84];
    const laneX = (i) => (floor((W * lanes[i % lanes.length] - ox) / S) + 0.5) * S + ox;
    els.forEach((el, i) => {
      const cave = el.classList.contains('cave');
      const sec = { el, cave, top, bottom: top + heights[i], x0: laneX(side), x1: laneX(side), first: rowInfo.length };
      if (cave) { side++; sec.x1 = el === contact ? W / 2 : laneX(side); }
      for (let k = 0; k < heights[i] / S; k++) rowInfo.push(sec);
      sec.last = rowInfo.length - 1;
      sections.push(sec);
      top += heights[i];
    });
    rows = min(rows, rowInfo.length);

    const base = STRATA.map((c) => new T.Color(c));
    strata = Array.from({ length: rows }, (_, r) => {
      const f = (r / rows) * (base.length - 1);
      const i = min(floor(f), base.length - 2);
      return new T.Color().lerpColors(base[i], base[i + 1], smooth(0.3, 0.7, f - i));
    });
    sections.forEach((s) => {
      if (s.cave) return;
      const c = (r) => `#${C.copy(strata[min(r, rows - 1)]).multiplyScalar(0.3).getHexString()}`;
      s.el.style.background = `linear-gradient(${c(s.first)},${c(s.last)})`;
    });

    canvasH = min(vh + PAD * 2, page.offsetHeight);
    dpr = min(window.devicePixelRatio || 1, W < 700 ? 2 : 1.75);
    sizeCanvas();
    broken = new Uint8Array(rows * cols);
    if (reducedMotion) front = floorY;
    else if (first) front = targetFront();
    front = clamp(front, surfaceY, floorY);
    doneRows = 0;
    breakRows(true);
    first = false;
    dirty = true;
  }

  function sizeCanvas() {
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, canvasH);
    camera.aspect = W / canvasH;
    camera.updateProjectionMatrix();
  }

  const sectionAt = (y) => sections.find((s) => y < s.bottom) || sections[sections.length - 1];
  function minerX(y) {
    const s = sectionAt(y);
    return s.cave ? lerp(s.x0, s.x1, smooth(s.top + (s.bottom - s.top) * 0.45, s.bottom - S * 2, y)) : s.x0;
  }

  // Blocks that stay standing: the walls of a shaft, and the ragged rim of a cave.
  function staysSolid(r, c) {
    const s = rowInfo[r];
    const x = ox + (c + 0.5) * S;
    if (!s.cave) return abs(x - s.x0) > S * 1.6;
    const wall = abs(x - W / 2) > 600 + S * (0.5 + hash(r, c, 3) * 1.5);
    const fromTop = r - s.first, fromBottom = s.last - r;
    const rim = (row, lane) => abs(x - lane) > S * 2 && hash(row, c, 5) > 0.5;
    if (wall || (fromTop === 0 && rim(r, s.x0))) return true;
    if (s.el === contact) return false;
    return fromBottom === 0 && rim(r, s.x1);
  }

  function targetFront() {
    const y = window.scrollY;
    if (y < 8) return surfaceY;
    const bottom = y + vh;
    if (bottom > page.offsetHeight - 160) return floorY;
    // While the reader rests inside a cave the miner clears the rest of the screen.
    const resting = performance.now() - lastScroll > 450 && sectionAt(y + vh * 0.5).cave;
    let t = y + vh * (resting ? 0.985 : 0.84);
    if (resting) t = min(t, sectionAt(y + vh * 0.6).bottom);
    return clamp(t, surfaceY, floorY);
  }

  // ---------- smashing ----------
  const queue = [], bits = [], dust = [], flying = [];
  let gemCount = 0, onScreenTop = 0, onScreenBottom = 0;

  const loot = (r, c) => {
    if (r === 0) return 0;
    const h = hash(r, c, 9);
    return h > 0.93 ? 1 + floor(hash(r, c, 11) * GEMS.length) : h > 0.885 ? 9 : 0;
  };

  function breakRows(silent) {
    while (doneRows < rows && surfaceY + doneRows * S < front - S * 0.35) {
      const r = doneRows++;
      const y = surfaceY + r * S;
      const quiet = silent || y < onScreenTop - S || y > onScreenBottom + S;
      const mx = minerX(y);
      for (let c = 0; c < cols; c++) {
        if (isBroken(r, c) || staysSolid(r, c)) continue;
        if (quiet) broken[r * cols + c] = 1;
        else queue.push({ t: abs(ox + (c + 0.5) * S - mx) / 2600 + random() * 0.05, r, c });
      }
      dirty = true;
    }
  }

  function smash(r, c, power = 1) {
    const i = r * cols + c;
    if (broken[i]) return;
    broken[i] = 1;
    dirty = true;
    const x = ox + (c + 0.5) * S, y = surfaceY + (r + 0.5) * S;
    const col = new T.Color();
    blockColor(r, c, col);
    for (let k = 0; k < 4 && bits.length < 470; k++) {
      const a = random() * PI * 2;
      bits.push({
        x: x + cos(a) * S * 0.2, y: y + sin(a) * S * 0.2, z: -S * 0.3,
        vx: cos(a) * S * (1 + random() * 4) * power, vy: -S * (2 + random() * 7) * power, vz: S * (1 + random() * 7) * power,
        a: random() * 6, b: random() * 6, w: (random() - 0.5) * 14, s: S * (k ? 0.16 + random() * 0.16 : 0.52), life: 1.1 + random() * 0.4, col,
      });
    }
    if (dust.length < 85 && random() < 0.55) dust.push({ x, y, z: S * 0.2, t: 0, s: S * (0.4 + random() * 0.45), vx: (random() - 0.5) * S * 2 });
    const l = loot(r, c);
    if (l) flying.push({ x, y, t: 0, l, spin: random() * 6 });
  }

  document.addEventListener('click', (e) => {
    if (reducedMotion || e.target.closest('a, button, .top')) return;
    const box = page.getBoundingClientRect();
    const c = floor((e.clientX - box.left - ox) / S), r = floor((e.clientY - box.top - surfaceY) / S);
    if (r < 0 || r >= rows || c < 0 || c >= cols) return;
    smash(r, c, 1.5);
    wake();
  });

  // ---------- treasure that rains into the last cave ----------
  let pile = null;
  function dropTreasure() {
    pile = Array.from({ length: W < 700 ? 90 : 190 }, (_, i) => {
      let u = random() * 2 - 1;
      u = (u < 0 ? -1 : 1) * (0.2 + 0.85 * abs(u) ** 0.75);
      const h = S * (0.25 + 2.3 * max(0, abs(u) - 0.2));
      const s = S * (0.42 + random() * 0.4);
      return {
        x: W / 2 + (u * W) / 2, rest: floorY - s * 0.35 - random() * h, y: floorY - vh * (0.75 + random() * 0.5), z: -S * random() * 0.9 + S * 0.1,
        v: 0, s, wait: i * 0.011 + random() * 0.3, l: random() < 0.55 ? 9 : 1 + floor(random() * GEMS.length),
        a: random() * 6, b: (random() - 0.5) * 1.2, c: random() * 6, hits: 0,
      };
    });
  }

  // ---------- drawing the instances ----------
  function blockColor(r, c, out) {
    const wob = round((hash(r, c, 1) - 0.5) * 3);
    out.copy(strata[clamp(r + wob, 0, rows - 1)]);
    return out.multiplyScalar(0.86 + hash(r, c, 2) * 0.3);
  }

  function writeBlocks() {
    blocks.begin();
    grass.begin();
    const r0 = max(0, floor((onScreenTop - surfaceY) / S)), r1 = min(rows - 1, ceil((onScreenBottom - surfaceY) / S));
    for (let r = r0; r <= r1; r++) {
      for (let c = 0; c < cols; c++) {
        if (isBroken(r, c)) continue;
        const x = ox + (c + 0.5) * S, y = -(surfaceY + (r + 0.5) * S);
        const turn = floor(hash(r, c, 4) * 4) * (PI / 2);
        blocks.put(x, y, -S / 2, S, S, S, 0, 0, turn, blockColor(r, c, C));
        if (r === 0) grass.put(x, y + S * 0.4, -S / 2 + 2, S * 1.04, S * (0.36 + hash(c, 1) * 0.2), S * 1.05, 0, 0, 0, GRASS[floor(hash(c, 7) * 3)]);
      }
    }
    if (r0 === 0) {
      for (let k = 1; k < 4; k++) {
        for (let c = -2; c < cols + 2; c++) grass.put(ox + (c + 0.5) * S, -surfaceY - S * 0.1, -S * (k + 0.5), S * 1.04, S * 0.5, S * 1.04, 0, 0, 0, GRASS[floor(hash(c, k + 7) * 3)]);
      }
    }
    blocks.end();
    grass.end();
  }

  function putLoot(l, x, y, z, s, a, b, c) {
    if (l === 9) coins.put(x, y, z, s, s, s, a, b, c, GOLD);
    else gems.put(x, y, z, s, s, s, a, b, c, GEM_C[l - 1]);
  }

  function writeLoot(now, dt, scroll) {
    gems.begin();
    coins.begin();
    const r0 = max(0, floor((onScreenTop - surfaceY) / S)), r1 = min(rows - 1, ceil((onScreenBottom - surfaceY) / S));
    for (let r = r0; r <= r1; r++) {
      for (let c = 0; c < cols; c++) {
        const l = loot(r, c);
        if (l && !isBroken(r, c)) putLoot(l, ox + (c + 0.5) * S, -(surfaceY + (r + 0.5) * S), S * 0.06, S * 0.62, 0.35, 0.3 + sin(now * 1.3 + c + r) * 0.4, (hash(r, c, 6) - 0.5) * 0.9);
      }
    }
    if (scroll < surfaceY) {
      // Treasure floating around the big miner on the title screen.
      const h = heroSize, x0 = minerX(surfaceY), y0 = surfaceY - h * 0.55;
      const lift = scroll * 0.35;
      const p = heroCopy.querySelector('p');
      const copyRight = heroCopy.offsetLeft + p.offsetLeft + p.offsetWidth + 34;
      [[-0.95, -0.38, 1], [0.9, -0.5, 9], [-0.72, 0.16, 9], [1.0, 0.1, 2], [-0.35, -0.8, 3], [0.42, -0.86, 4]].forEach(([u, v, l], i) => {
        const k = 1 + (i % 3) * 0.35;
        const x = x0 + u * h * 0.86 + look.x * 16 * k;
        if (x > W - 14 || x < (W < 700 ? 14 : copyRight)) return;
        putLoot(l, x, -(y0 + v * h * 0.72 + sin(now * 1.2 + i * 1.7) * h * 0.035 - lift * k + look.y * 10 * k), S * 0.4, h * (0.13 + (i % 3) * 0.025), 0.3, now * 0.7 + i, sin(now + i) * 0.25);
      });
    }
    const box = hudGem.getBoundingClientRect(), pg = page.getBoundingClientRect();
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      f.t += dt * 1.15;
      if (f.t >= 1) {
        flying.splice(i, 1);
        gemCount++;
        hudGems.textContent = gemCount;
        hudGem.classList.remove('pop');
        void hudGem.offsetWidth;
        hudGem.classList.add('pop');
        onGems(gemCount);
        continue;
      }
      const k = smooth(0.3, 1, f.t), up = sin(min(1, f.t * 1.6) * PI) * S * 1.4;
      const tx = box.left - pg.left + box.width / 2, ty = box.top - pg.top + box.height / 2;
      putLoot(f.l, lerp(f.x, tx, k), -(lerp(f.y, ty, k) - up), S * 1.5 * (1 - k), S * lerp(0.8, 0.35, k), 0.3, f.spin + f.t * 9, 0);
    }
    if (pile) {
      for (const p of pile) {
        if ((p.wait -= dt) > 0) continue;
        if (p.hits < 3) {
          p.v += S * 38 * dt;
          p.y += p.v * dt;
          p.a += dt * 5;
          if (p.y >= p.rest) { p.y = p.rest; p.v *= -0.32; p.hits++; }
          active = now;
        }
        putLoot(p.l, p.x, -p.y, p.z, p.s, 0.4 + p.b, p.a, p.b);
      }
    }
    gems.end();
    coins.end();
  }

  function writeBits(dt) {
    crumbs.begin();
    puffs.begin();
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.life -= dt;
      if (b.life <= 0) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
      b.vy += S * 32 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.a += b.w * dt; b.b += b.w * 0.7 * dt;
      const s = b.s * min(1, b.life * 3);
      crumbs.put(b.x, -b.y, b.z, s, s, s, b.a, b.b, 0, b.col);
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      const d = dust[i];
      d.t += dt * 2.2;
      if (d.t >= 1) { dust.splice(i, 1); continue; }
      const s = d.s * sin(min(1, d.t * 1.25) * PI * 0.8 + 0.3) * (1 - d.t * 0.6);
      puffs.put(d.x + d.vx * d.t, -(d.y - d.t * S * 0.6), d.z, s, s, s, 0, 0, 0, DUST);
    }
    crumbs.end();
    puffs.end();
  }

  // ---------- the loop ----------
  let last = 0, lastScroll = -1e4, active = 0, raf = 0, frame = 0, heroSize = 200, slow = 0;
  const me = { x: 0, y: 0, vy: 0, swing: 0, size: 100 };
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const heroCopy = hero.querySelector('.hero-copy');

  function wake() {
    active = performance.now() / 1000;
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function tick(ms) {
    raf = 0;
    const now = performance.now() / 1000;
    const dt = clamp((ms - last) / 1000, 0.001, 0.05);
    const gap = ms - last;
    // Nothing going on: half the frame rate is plenty for breathing and blinking.
    if (!reducedMotion && now - active > 2 && frame++ % 2) { raf = requestAnimationFrame(tick); return; }
    last = ms;
    const scroll = clamp(window.scrollY, 0, page.offsetHeight);

    // The canvas rides along with the page and is re-centred on the screen every frame.
    const top = round(clamp(scroll - PAD, 0, max(0, page.offsetHeight - canvasH)));
    canvas.style.transform = `translate3d(0,${top}px,0)`;
    const cy = top + canvasH / 2;
    camera.position.set(W / 2, -cy, canvasH / 2 / Math.tan((FOV * PI) / 360));
    if (abs(top - onScreenTop) > 0) dirty = true;
    onScreenTop = top;
    onScreenBottom = top + canvasH;

    if (!reducedMotion) {
      const goal = max(front, targetFront());
      if (goal - front > vh * 1.5) front = goal - vh * 1.1; // jumped by a link: skip what nobody sees
      if (goal - front > 0.5) { front = min(goal, damp(front, goal, 6, dt) + S * dt); active = now; }
      breakRows(false);
      for (let i = queue.length - 1; i >= 0; i--) {
        if ((queue[i].t -= dt) <= 0) { const q = queue[i]; queue[i] = queue[queue.length - 1]; queue.pop(); smash(q.r, q.c); }
      }
      if (!pile && front > contact.offsetTop + contact.offsetHeight * 0.55) dropTreasure();
    } else if (!pile) {
      dropTreasure();
      pile.forEach((p) => { p.y = p.rest; p.wait = 0; p.hits = 3; });
    }

    updateMiner(now, dt, scroll);
    if (dirty) { writeBlocks(); dirty = false; }
    writeLoot(now, dt, scroll);
    writeBits(dt);
    renderer.render(scene, camera);

    const under = scroll + vh * 0.5 - surfaceY;
    hud.hidden = reducedMotion || scroll < 40;
    hudDepth.textContent = `${max(0, round((me.y - surfaceY) / 22))} m`;
    if (bits.length || dust.length || flying.length || queue.length || under < 0) active = now;

    // Struggling device: trade sharpness for smoothness.
    slow = gap > 26 && gap < 200 && now - active < 1 ? slow + 1 : max(0, slow - 0.5);
    if (slow > 40 && dpr > 1) { dpr = max(1, dpr * 0.75); slow = 0; sizeCanvas(); }

    if (!reducedMotion) raf = requestAnimationFrame(tick);
  }

  function updateMiner(now, dt, scroll) {
    const ground = reducedMotion ? surfaceY : surfaceY + doneRows * S;
    const small = W < 700;
    const room = surfaceY - (heroCopy.offsetTop + heroCopy.offsetHeight) - 6;
    heroSize = small ? clamp(room, 96, 225) : min(vh * 0.5, W * 0.29, 470);
    const foot = min(ground, max(surfaceY, scroll + vh * 0.97));
    const away = reducedMotion ? 0 : smooth(0, vh * 0.32, scroll);
    const atEnd = ground >= floorY - 1 && foot >= floorY - 1;
    me.size = damp(me.size, lerp(heroSize, S * (small ? 1.9 : 1.75) * (atEnd ? 1.5 : 1), away), 10, dt);

    const far = abs(foot - me.y) > vh * 1.2;
    if (far || reducedMotion) { me.y = foot; me.vy = 0; me.x = minerX(foot - 2); me.size = lerp(heroSize, S * 1.75, away); }
    if (foot > me.y) { me.vy += S * 46 * dt; me.y = min(foot, me.y + me.vy * dt); if (me.y === foot) me.vy = 0; } else { me.vy = 0; me.y = damp(me.y, foot, 14, dt); }
    const wantX = minerX(me.y - 2);
    const dx = wantX - me.x;
    me.x = damp(me.x, wantX, 9, dt);

    const hanging = ground - me.y > S * 1.6 && !far;
    const digging = !hanging && !atEnd && !reducedMotion && targetFront() - front > 1;
    me.swing = digging ? me.swing + dt * 15 : 0;
    look.x = damp(look.x, look.tx, 6, dt);
    look.y = damp(look.y, look.ty, 6, dt);

    miner.root.position.set(me.x, -me.y, -S * 0.3 + (small ? 0 : me.size * 0.05));
    miner.root.scale.setScalar(me.size);
    miner.pose({ now, swing: me.swing, digging, hanging, cheer: atEnd, falling: me.vy > S * 3, lean: clamp(dx / S, -1, 1), lookX: look.x, lookY: look.y, still: reducedMotion });
  }

  // ---------- events ----------
  window.addEventListener('scroll', () => { lastScroll = performance.now(); wake(); }, { passive: true });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    look.tx = (e.clientX / window.innerWidth) * 2 - 1;
    look.ty = (e.clientY / window.innerHeight) * 2 - 1;
    wake();
  }, { passive: true });
  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(raf);
    canvas.remove();
    hud.remove();
    html.classList.remove('is3d');
  });

  html.classList.add('is3d');
  page.append(canvas);
  layout();
  me.y = reducedMotion ? surfaceY : min(surfaceY + doneRows * S, max(surfaceY, window.scrollY + vh * 0.97));
  me.x = minerX(me.y - 2);
  let size = '';
  new ResizeObserver(() => {
    const now = `${page.clientWidth}x${page.offsetHeight}x${abs(window.innerHeight - vh) > 130}`;
    if (now === size) return;
    layout();
    size = `${page.clientWidth}x${page.offsetHeight}x${abs(window.innerHeight - vh) > 130}`;
    wake();
  }).observe(page);
  window.addEventListener('resize', () => { if (abs(window.innerHeight - vh) > 130) { layout(); wake(); } });
  // Draw one speck of everything now, so the first smash does not wait for shaders to compile.
  bits.push({ x: 0, y: surfaceY, z: -S * 9, vx: 0, vy: 0, vz: 0, a: 0, b: 0, w: 0, s: 0.01, life: 0.1, col: GOLD });
  dust.push({ x: 0, y: surfaceY, z: -S * 9, t: 0, s: 0.01, vx: 0 });
  wake();
}

// The studio's mascot, built from spheres and tubes to match the logo. One unit tall, feet at the origin.
function makeMiner() {
  const steps = new T.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, T.RedFormat);
  steps.minFilter = steps.magFilter = T.NearestFilter;
  steps.needsUpdate = true;
  const line = new T.MeshBasicMaterial({ color: INK, side: T.BackSide });
  const mats = {};
  const toon = (c) => (mats[c] ||= new T.MeshToonMaterial({ color: c, gradientMap: steps }));

  function add(parent, geo, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], edge = 0.02 } = {}) {
    const g = geo.clone();
    g.scale(...scale);
    g.computeVertexNormals();
    const m = new T.Mesh(g, toon(color));
    m.position.set(...at);
    m.rotation.set(...rot);
    if (edge) {
      const o = g.clone(), p = o.attributes.position, n = o.attributes.normal;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * edge, p.getY(i) + n.getY(i) * edge, p.getZ(i) + n.getZ(i) * edge);
      m.add(new T.Mesh(o, line));
    }
    parent.add(m);
    return m;
  }

  const ball = new T.SphereGeometry(1, 32, 24);
  const root = new T.Group(), body = new T.Group();
  root.add(body);
  const WHITE = '#fff6ea', RED = '#e8393f';

  add(body, ball, WHITE, { at: [0, 0.42, 0], scale: [0.4, 0.37, 0.35], edge: 0.022 });
  add(body, ball, WHITE, { at: [-0.13, 0.79, 0], scale: [0.15, 0.13, 0.14] });
  add(body, ball, WHITE, { at: [0.12, 0.8, -0.02], scale: [0.17, 0.15, 0.14] });
  add(body, ball, WHITE, { at: [0.0, 0.87, 0.02], scale: [0.13, 0.12, 0.13] });
  add(body, ball, WHITE, { at: [0, 0.745, 0.03], scale: [0.25, 0.1, 0.2], edge: 0 });

  const band = new T.TorusGeometry(0.335, 0.05, 14, 48);
  band.rotateX(PI / 2);
  add(body, band, RED, { at: [0, 0.635, 0], scale: [1, 1.15, 0.9], edge: 0.014 });
  add(body, ball, RED, { at: [-0.39, 0.62, 0], scale: [0.055, 0.055, 0.055], edge: 0.014 });
  add(body, ball, RED, { at: [-0.5, 0.67, 0], scale: [0.11, 0.055, 0.04], rot: [0, 0, -0.5], edge: 0.014 });
  add(body, ball, RED, { at: [-0.48, 0.55, 0], scale: [0.1, 0.05, 0.04], rot: [0, 0, 0.6], edge: 0.014 });

  const lamp = new T.Group();
  lamp.position.set(0.02, 0.68, 0.33);
  lamp.rotation.x = -0.2;
  const disc = new T.CylinderGeometry(1, 1, 1, 32);
  disc.rotateX(PI / 2);
  add(lamp, disc, '#f5a81c', { scale: [0.125, 0.125, 0.09], edge: 0.017 });
  add(lamp, disc, '#fff4a6', { at: [0, 0, 0.045], scale: [0.085, 0.085, 0.02], edge: 0 });
  body.add(lamp);

  const eyes = new T.Group();
  eyes.position.set(0, 0.45, 0.335);
  for (const x of [-0.135, 0.135]) {
    add(eyes, ball, '#2c1230', { at: [x, 0, -0.012], scale: [0.042, 0.062, 0.03], edge: 0 });
    add(eyes, ball, '#ffffff', { at: [x + 0.012, 0.026, 0.014], scale: [0.016, 0.018, 0.012], edge: 0 });
  }
  body.add(eyes);
  const smile = new T.CircleGeometry(1, 24, PI, PI);
  const mouth = add(body, smile, '#7c1c36', { at: [0, 0.4, 0.362], scale: [0.075, 0.09, 1], edge: 0 });
  add(mouth, ball, '#ff7f93', { at: [0, -0.052, 0.002], scale: [0.036, 0.02, 0.006], edge: 0 });
  for (const x of [-1, 1]) {
    add(body, ball, '#ff9db4', { at: [x * 0.225, 0.37, 0.265], scale: [0.055, 0.036, 0.03], rot: [0, x * 0.6, 0], edge: 0 });
    add(root, ball, '#8a4a2c', { at: [x * 0.16, 0.055, 0.06], scale: [0.115, 0.07, 0.15] });
  }

  function arm(side) {
    const g = new T.Group();
    g.position.set(side * 0.33, 0.4, 0.1);
    add(g, ball, WHITE, { at: [side * 0.09, 0, 0.03], scale: [0.13, 0.08, 0.08] });
    body.add(g);
    return g;
  }
  const left = arm(-1), right = arm(1);

  const pick = new T.Group();
  pick.position.set(0.18, 0, 0.09);
  add(pick, new T.CylinderGeometry(0.03, 0.036, 0.62, 12), '#c07a3c', { at: [0, 0.14, 0], edge: 0.016 });
  const curve = new T.CatmullRomCurve3([[-0.3, 0.3], [-0.16, 0.415], [0, 0.45], [0.16, 0.415], [0.3, 0.3]].map(([x, y]) => new T.Vector3(x, y, 0)));
  const head = new T.TubeGeometry(curve, 28, 0.05, 10);
  // Taper the tube so both ends come to a point.
  const hp = head.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const u = floor(i / 11) / 28, c = curve.getPointAt(u), k = 0.12 + 0.88 * sin(u * PI) ** 0.6;
    hp.setXYZ(i, c.x + (hp.getX(i) - c.x) * k, c.y + (hp.getY(i) - c.y) * k, hp.getZ(i) * k);
  }
  add(pick, head, '#a9bed0', { edge: 0.016 });
  right.add(pick);

  // The way back up: a balloon that inflates whenever the reader scrolls to a place already dug out.
  const balloon = new T.Group();
  balloon.position.set(-0.16, 0.86, -0.12);
  add(balloon, ball, '#ff6fae', { at: [0, 0.62, 0], scale: [0.25, 0.29, 0.25] });
  add(balloon, ball, '#ffd0e4', { at: [-0.1, 0.74, 0.19], scale: [0.05, 0.075, 0.03], rot: [0, 0, -0.5], edge: 0 });
  add(balloon, new T.ConeGeometry(0.05, 0.07, 12), '#ff6fae', { at: [0, 0.31, 0], edge: 0.014 });
  add(balloon, new T.CylinderGeometry(0.009, 0.009, 0.34, 6), '#3a1a35', { at: [0, 0.12, 0], edge: 0 });
  root.add(balloon);

  let blink = 2, air = 0;
  return {
    root,
    pose({ now, swing, digging, hanging, cheer, falling, lean, lookX, lookY, still }) {
      const t = still ? 0 : now;
      const breathe = sin(t * 2.4);
      air = lerp(air, hanging ? 1 : 0, 0.16);
      balloon.visible = air > 0.02;
      balloon.scale.setScalar(max(0.01, air));
      balloon.rotation.z = sin(t * 1.7) * 0.1;
      root.rotation.set(0, 0, 0);
      body.position.y = 0;
      body.rotation.set(lookY * 0.12, lookX * 0.4 + lean * 0.5, 0);
      body.scale.set(1 - breathe * 0.012, 1 + breathe * 0.018, 1);
      left.rotation.set(0, 0, -0.35 + breathe * 0.08);
      right.rotation.set(0, 0, 0.4 + breathe * 0.05);
      pick.rotation.set(0.1, 0, -0.35);
      if (digging) {
        const k = (sin(swing) + 1) / 2;
        right.rotation.z = lerp(-1.1, 1.15, k);
        pick.rotation.z = lerp(-1.2, -0.1, k);
        left.rotation.z = lerp(0.7, -0.5, k);
        body.rotation.z = lerp(-0.16, 0.1, k);
        body.scale.y = lerp(0.92, 1.05, k);
      } else if (hanging) {
        root.rotation.z = sin(t * 2) * 0.07;
        left.rotation.z = -0.2 + sin(t * 3) * 0.3;
      } else if (cheer) {
        const hop = abs(sin(t * 5));
        body.position.y = hop * 0.14;
        left.rotation.z = -1 - hop * 0.3;
        right.rotation.z = 0.9 + hop * 0.3;
      } else if (falling) {
        left.rotation.z = -1;
        right.rotation.z = 1;
      }
      blink -= still ? 0 : 1 / 60;
      if (blink < -0.12) blink = 1.5 + random() * 3;
      eyes.scale.y = blink < 0 ? 0.12 : 1;
      eyes.position.x = lookX * 0.02;
    },
  };
}
