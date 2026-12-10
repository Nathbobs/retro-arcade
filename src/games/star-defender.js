const W = 320;
const H = 240;

const ROWS = 5;
const COLS = 8;
const AW = 11;
const AH = 8;
const COL_GAP = 16;
const ROW_GAP = 14;
const MARGIN = 6;
const STEP_DOWN = 6;

const PLAYER_Y = 214;
const PLAYER_W = 13;
const PLAYER_H = 8;
const PLAYER_SPEED = 120;
const BULLET_SPEED = 230;
const MAX_BULLETS = 2;

const SHIELD_Y = 182;
const BLOCK = 2;
const SHIELD_MAP = [
  '...XXXXXX...',
  '..XXXXXXXX..',
  '.XXXXXXXXXX.',
  'XXXXXXXXXXXX',
  'XXXXXXXXXXXX',
  'XXXXXXXXXXXX',
  'XXX......XXX',
  'XX........XX',
];

const ROW_COLORS = ['#ff3df0', '#ffe600', '#00ffd5', '#39ff14', '#ff7b00'];
const ROW_POINTS = [50, 40, 30, 20, 10];

const ALIEN_ART = [
  [
    ['X...X.X...X', '.X.XXXXX.X.', '..XX.X.XX..', '..XXXXXXX..', '...XX.XX...', '....XXX....', '...X...X...', '..X.....X..'],
    ['X...X.X...X', '.X.XXXXX.X.', '..XX.X.XX..', '..XXXXXXX..', '...XX.XX...', '....XXX....', '....X.X....', '...X...X...'],
  ],
  [
    ['...XXXXX...', '..XXXXXXX..', '.XX..X..XX.', '.XXXXXXXXX.', '.X.X.X.X.X.', '.X.X.X.X.X.', 'X..X...X..X', '...X...X...'],
    ['...XXXXX...', '..XXXXXXX..', '.XX..X..XX.', '.XXXXXXXXX.', '.X.X.X.X.X.', '..X.X.X.X..', '..X.X.X.X..', '.X...X...X.'],
  ],
  [
    ['X.........X', '.X..XXX..X.', '..XXXXXXX..', '.XXX.X.XXX.', '.XXXXXXXXX.', '..XX...XX..', '.XX.....XX.', 'XX.......XX'],
    ['X.........X', '.X..XXX..X.', '..XXXXXXX..', '.XXX.X.XXX.', '.XXXXXXXXX.', '..XX...XX..', '..XX...XX..', '...XX.XX...'],
  ],
  [
    ['.....X.....', '....XXX....', '...XX.XX...', '..XXXXXXX..', '.XX.XXX.XX.', 'XXXXXXXXXXX', '..X.X.X.X..', '.X.......X.'],
    ['.....X.....', '....XXX....', '...XX.XX...', '..XXXXXXX..', '.XX.XXX.XX.', 'XXXXXXXXXXX', '..X.X.X.X..', '.X.X...X.X.'],
  ],
  [
    ['...XXXXX...', '.XXXXXXXXX.', 'XX..XXX..XX', 'XXXXXXXXXXX', '.XXX...XXX.', '..XXXXXXX..', '..X..X..X..', '.X...X...X.'],
    ['...XXXXX...', '.XXXXXXXXX.', 'XX..XXX..XX', 'XXXXXXXXXXX', '.XXX...XXX.', '..XXXXXXX..', '..X..X..X..', '...X.X.X...'],
  ],
];

const SHIP_ART = [
  '......X......',
  '.....XXX.....',
  '.....XXX.....',
  '..X.XXXXX.X..',
  '.XXXXXXXXXXX.',
  'XXXXXXXXXXXXX',
  'XXX.XX.XX.XXX',
  'X...........X',
];

const LIFE_ART = ['..X..', '.XXX.', 'XXXXX', 'X...X'];

function toRuns(rows) {
  const runs = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] === 'X') {
        const start = x;
        while (x < row.length && row[x] === 'X') x++;
        runs.push([start, y, x - start]);
      } else {
        x++;
      }
    }
  });
  return runs;
}

const ALIEN_RUNS = ALIEN_ART.map((frames) => frames.map(toRuns));
const SHIP_RUNS = toRuns(SHIP_ART);
const LIFE_RUNS = toRuns(LIFE_ART);

function drawRuns(ctx, runs, x, y, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    ctx.fillRect(x + r[0], y + r[1], r[2], 1);
  }
}

function overlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

const rand = (a, b) => a + Math.random() * (b - a);

let s = null;

function makeShields() {
  const shields = [];
  const sw = SHIELD_MAP[0].length * BLOCK;
  const sh = SHIELD_MAP.length * BLOCK;
  for (let i = 0; i < 3; i++) {
    const cx = (W * (i + 1)) / 4;
    const blocks = [];
    SHIELD_MAP.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        if (row[rx] === 'X') blocks.push({ x: cx - sw / 2 + rx * BLOCK, y: SHIELD_Y + ry * BLOCK, alive: true });
      }
    });
    shields.push({ x: cx - sw / 2, y: SHIELD_Y, w: sw, h: sh, blocks });
  }
  return shields;
}

function makeStars() {
  const stars = [];
  for (let i = 0; i < 70; i++) {
    const layer = i % 3;
    stars.push({ x: Math.random() * W, y: Math.random() * H, layer });
  }
  return stars;
}

function startWave() {
  const formW = (COLS - 1) * COL_GAP + AW;
  s.aliens = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      s.aliens.push({ row: r, col: c, alive: true, diving: null });
    }
  }
  s.ox = (W - formW) / 2;
  s.oy = 30 + Math.min(s.wave - 1, 5) * 4;
  s.dir = 1;
  s.animTimer = 0;
  s.animFrame = 0;
  s.enemyBullets = [];
  s.bullets = [];
  s.fireTimer = 1.5;
  s.diveTimer = rand(5, 8);
  s.shields = makeShields();
  s.banner = 1.6;
  s.waveClearTimer = 0;
}

function slotX(a) {
  return s.ox + a.col * COL_GAP;
}

function slotY(a) {
  return s.oy + a.row * ROW_GAP;
}

function alienPos(a) {
  if (a.diving) return [a.diving.x, a.diving.y];
  return [slotX(a), slotY(a)];
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = rand(20, 90);
    s.particles.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: rand(0.3, 0.8), color });
  }
}

function popText(x, y, text, color) {
  s.texts.push({ x, y, text, color, life: 1 });
}

function damageShields(x, y, w, h, splash) {
  for (const sh of s.shields) {
    if (!overlap(x, y, w, h, sh.x, sh.y, sh.w, sh.h)) continue;
    for (const b of sh.blocks) {
      if (b.alive && overlap(x, y, w, h, b.x, b.y, BLOCK, BLOCK)) {
        b.alive = false;
        if (splash) {
          for (const n of sh.blocks) {
            if (n.alive && Math.abs(n.x - b.x) <= BLOCK && Math.abs(n.y - b.y) <= BLOCK && Math.random() < 0.45) n.alive = false;
          }
          return true;
        }
      }
    }
  }
  return false;
}

function killPlayer() {
  if (s.dead > 0 || s.invuln > 0 || s.lives <= 0) return;
  burst(s.px + PLAYER_W / 2, PLAYER_Y + PLAYER_H / 2, '#00e5ff', 30);
  burst(s.px + PLAYER_W / 2, PLAYER_Y + PLAYER_H / 2, '#ffffff', 12);
  s.lives--;
  s.enemyBullets = [];
  if (s.lives <= 0) {
    s.endTimer = 1.4;
    s.dead = Infinity;
  } else {
    s.dead = 1.4;
  }
}

function difficulty() {
  return 1 + s.time / 90 + (s.wave - 1) * 0.18;
}

function updateFormation(dt) {
  const alive = s.aliens.filter((a) => a.alive);
  const total = ROWS * COLS;
  const killedFrac = 1 - alive.length / total;
  const base = 14 + (s.wave - 1) * 5 + s.time * 0.05;
  let speed = base * (1 + killedFrac * 3);
  if (alive.length <= 3) speed *= 1.5;
  if (alive.length === 1) speed *= 1.4;

  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const a of alive) {
    const x = slotX(a);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x + AW);
    if (!a.diving) maxY = Math.max(maxY, slotY(a) + AH);
  }
  if (!alive.length) return;

  s.ox += s.dir * speed * dt;
  const dx = s.dir > 0 ? maxX + s.dir * speed * dt - (W - MARGIN) : MARGIN - (minX + s.dir * speed * dt);
  if (dx > 0) {
    s.ox -= s.dir * dx;
    s.dir = -s.dir;
    s.oy += STEP_DOWN;
  }

  s.animTimer += dt;
  const animInterval = Math.max(0.12, 0.6 - killedFrac * 0.45);
  if (s.animTimer >= animInterval) {
    s.animTimer = 0;
    s.animFrame ^= 1;
  }

  for (const a of alive) {
    if (a.diving) continue;
    damageShields(slotX(a), slotY(a), AW, AH, false);
  }

  if (maxY >= PLAYER_Y && s.lives > 0) {
    burst(s.px + PLAYER_W / 2, PLAYER_Y + PLAYER_H / 2, '#00e5ff', 30);
    s.lives = 0;
    s.dead = Infinity;
    s.endTimer = 1.4;
  }
}

function enemyFire(dt) {
  const d = difficulty();
  s.fireTimer -= dt;
  if (s.fireTimer > 0) return;
  s.fireTimer = Math.max(0.25, 1.3 / d) * rand(0.6, 1.4);
  if (s.enemyBullets.length >= 2 + s.wave) return;
  const bottom = new Map();
  for (const a of s.aliens) {
    if (!a.alive || a.diving) continue;
    const cur = bottom.get(a.col);
    if (!cur || a.row > cur.row) bottom.set(a.col, a);
  }
  const shooters = [...bottom.values()];
  if (!shooters.length) return;
  let shooter = shooters[Math.floor(Math.random() * shooters.length)];
  if (Math.random() < 0.35) {
    const pcx = s.px + PLAYER_W / 2;
    shooter = shooters.reduce((best, a) =>
      Math.abs(slotX(a) + AW / 2 - pcx) < Math.abs(slotX(best) + AW / 2 - pcx) ? a : best
    );
  }
  spawnEnemyBullet(slotX(shooter) + AW / 2, slotY(shooter) + AH);
}

function spawnEnemyBullet(x, y) {
  s.enemyBullets.push({ x: x - 1, y, vy: Math.min(160, 75 + s.wave * 8 + s.time * 0.2), t: 0 });
}

function updateDivers(dt) {
  const d = difficulty();
  const divers = s.aliens.filter((a) => a.alive && a.diving);
  s.diveTimer -= dt;
  const maxDivers = s.wave >= 3 ? 2 : 1;
  if (s.diveTimer <= 0) {
    s.diveTimer = Math.max(2, 8 / d) * rand(0.7, 1.3);
    const candidates = s.aliens.filter((a) => a.alive && !a.diving);
    if (divers.length < maxDivers && candidates.length > 1 && s.dead <= 0) {
      const a = candidates[Math.floor(Math.random() * candidates.length)];
      a.diving = {
        phase: 'dive',
        x: slotX(a),
        y: slotY(a),
        baseX: slotX(a),
        t: 0,
        amp: rand(28, 50),
        side: Math.random() < 0.5 ? -1 : 1,
        fired: false,
      };
    }
  }

  for (const a of divers) {
    const dv = a.diving;
    dv.t += dt;
    if (dv.phase === 'dive') {
      const target = s.px + PLAYER_W / 2 - AW / 2;
      dv.baseX += Math.sign(target - dv.baseX) * Math.min(Math.abs(target - dv.baseX), 45 * dt);
      const ease = Math.min(1, dv.t * 1.2);
      dv.x = dv.baseX + dv.side * dv.amp * Math.sin(dv.t * 2.4) * ease;
      const rise = dv.t < 0.5 ? -40 * (0.5 - dv.t) : 0;
      dv.y += ((70 + s.wave * 6) * Math.min(1, dv.t * 2) + rise) * dt;
      if (!dv.fired && dv.y > 90 && dv.y < 150 && Math.random() < dt * 2) {
        dv.fired = true;
        spawnEnemyBullet(dv.x + AW / 2, dv.y + AH);
      }
      damageShields(dv.x, dv.y, AW, AH, false);
      if (s.dead <= 0 && s.invuln <= 0 && overlap(dv.x + 1, dv.y + 1, AW - 2, AH - 2, s.px + 1, PLAYER_Y + 2, PLAYER_W - 2, PLAYER_H - 2)) {
        a.alive = false;
        a.diving = null;
        burst(dv.x + AW / 2, dv.y + AH / 2, ROW_COLORS[a.row], 14);
        killPlayer();
        continue;
      }
      if (dv.y > H + 10) {
        dv.phase = 'return';
        dv.y = -12;
        dv.x = slotX(a);
      }
    } else {
      const tx = slotX(a);
      const ty = slotY(a);
      const ddx = tx - dv.x;
      const ddy = ty - dv.y;
      const dist = Math.hypot(ddx, ddy);
      const step = 90 * dt;
      if (dist <= step) {
        a.diving = null;
      } else {
        dv.x += (ddx / dist) * step;
        dv.y += (ddy / dist) * step;
      }
    }
  }
}

function updateBullets(dt, input) {
  const firePressed = input.a && !s.prevA;
  if (firePressed && s.dead <= 0 && s.bullets.length < MAX_BULLETS && s.waveClearTimer <= 0) {
    s.bullets.push({ x: s.px + PLAYER_W / 2 - 1, y: PLAYER_Y - 4 });
  }

  for (let i = s.bullets.length - 1; i >= 0; i--) {
    const b = s.bullets[i];
    b.y -= BULLET_SPEED * dt;
    let hit = b.y < 10;
    if (!hit && damageShields(b.x, b.y, 2, 5, true)) hit = true;
    if (!hit) {
      for (const a of s.aliens) {
        if (!a.alive) continue;
        const [ax, ay] = alienPos(a);
        if (overlap(b.x, b.y, 2, 5, ax, ay, AW, AH)) {
          a.alive = false;
          let pts = ROW_POINTS[a.row];
          if (a.diving && a.diving.phase === 'dive') {
            pts = pts * 2 + 100;
            popText(ax + AW / 2, ay, '+' + pts, '#ffffff');
          }
          a.diving = null;
          s.score += pts;
          burst(ax + AW / 2, ay + AH / 2, ROW_COLORS[a.row], 14);
          hit = true;
          break;
        }
      }
    }
    if (!hit) {
      for (let j = s.enemyBullets.length - 1; j >= 0; j--) {
        const e = s.enemyBullets[j];
        if (overlap(b.x, b.y, 2, 5, e.x, e.y, 2, 6)) {
          s.enemyBullets.splice(j, 1);
          burst(b.x, b.y, '#ffffff', 5);
          hit = true;
          break;
        }
      }
    }
    if (hit) s.bullets.splice(i, 1);
  }

  for (let i = s.enemyBullets.length - 1; i >= 0; i--) {
    const e = s.enemyBullets[i];
    e.y += e.vy * dt;
    e.t += dt;
    let hit = e.y > H;
    if (!hit && damageShields(e.x, e.y, 2, 6, true)) {
      burst(e.x, e.y + 5, '#ff4060', 4);
      hit = true;
    }
    if (!hit && s.dead <= 0 && s.invuln <= 0 && overlap(e.x, e.y, 2, 6, s.px + 1, PLAYER_Y + 1, PLAYER_W - 2, PLAYER_H - 1)) {
      hit = true;
      killPlayer();
      return;
    }
    if (hit) s.enemyBullets.splice(i, 1);
  }
}

export default {
  id: 'star-defender',
  title: 'STAR DEFENDER',

  init() {
    s = {
      score: 0,
      lives: 3,
      wave: 1,
      time: 0,
      px: (W - PLAYER_W) / 2,
      prevA: false,
      dead: 0,
      invuln: 0,
      endTimer: 0,
      over: false,
      particles: [],
      texts: [],
      stars: makeStars(),
    };
    startWave();
  },

  update(dt, input) {
    if (!s) this.init();
    input = input || {};
    dt = Math.min(Math.max(dt || 0, 0), 0.05);

    for (const st of s.stars) {
      st.y += [8, 20, 42][st.layer] * dt;
      if (st.y > H) {
        st.y -= H;
        st.x = Math.random() * W;
      }
    }

    for (let i = s.particles.length - 1; i >= 0; i--) {
      const p = s.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) s.particles.splice(i, 1);
    }
    for (let i = s.texts.length - 1; i >= 0; i--) {
      const t = s.texts[i];
      t.y -= 15 * dt;
      t.life -= dt;
      if (t.life <= 0) s.texts.splice(i, 1);
    }

    if (s.over) return;

    if (s.endTimer > 0) {
      s.endTimer -= dt;
      if (s.endTimer <= 0) s.over = true;
      s.prevA = !!input.a;
      return;
    }

    s.time += dt;
    if (s.banner > 0) s.banner -= dt;

    if (s.dead > 0) {
      s.dead -= dt;
      if (s.dead <= 0) {
        s.dead = 0;
        s.invuln = 1.5;
        s.px = (W - PLAYER_W) / 2;
      }
    } else {
      if (s.invuln > 0) s.invuln -= dt;
      const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      s.px = Math.max(2, Math.min(W - PLAYER_W - 2, s.px + move * PLAYER_SPEED * dt));
    }

    if (s.waveClearTimer > 0) {
      s.waveClearTimer -= dt;
      if (s.waveClearTimer <= 0) {
        s.wave++;
        startWave();
      }
      s.prevA = !!input.a;
      return;
    }

    updateFormation(dt);
    if (s.endTimer > 0) {
      s.prevA = !!input.a;
      return;
    }
    enemyFire(dt);
    updateDivers(dt);
    updateBullets(dt, input);
    s.prevA = !!input.a;

    if (!s.aliens.some((a) => a.alive) && s.lives > 0) {
      s.waveClearTimer = 1.8;
      s.bullets = [];
      s.enemyBullets = [];
    }
  },

  draw(ctx) {
    if (!s) this.init();
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    const starColors = ['#2a2a55', '#5a5a9a', '#c8c8ff'];
    for (const st of s.stars) {
      ctx.fillStyle = starColors[st.layer];
      ctx.fillRect(Math.round(st.x), Math.round(st.y), 1, st.layer === 2 ? 2 : 1);
    }

    for (const sh of s.shields) {
      ctx.fillStyle = '#39ff14';
      for (const b of sh.blocks) if (b.alive) ctx.fillRect(b.x, b.y, BLOCK, BLOCK);
    }

    for (const a of s.aliens) {
      if (!a.alive) continue;
      const [x, y] = alienPos(a);
      const frame = a.diving ? (Math.floor(s.time * 8) & 1) : s.animFrame;
      drawRuns(ctx, ALIEN_RUNS[a.row][frame], Math.round(x), Math.round(y), ROW_COLORS[a.row]);
    }

    ctx.fillStyle = '#ffffff';
    for (const b of s.bullets) {
      ctx.fillRect(Math.round(b.x), Math.round(b.y), 2, 5);
    }
    ctx.fillStyle = '#ff4060';
    for (const e of s.enemyBullets) {
      const wig = Math.floor(e.t * 12) & 1;
      const x = Math.round(e.x);
      const y = Math.round(e.y);
      ctx.fillRect(x + wig, y, 1, 2);
      ctx.fillRect(x + 1 - wig, y + 2, 1, 2);
      ctx.fillRect(x + wig, y + 4, 1, 2);
    }

    const showPlayer = s.dead <= 0 && !(s.invuln > 0 && Math.floor(s.invuln * 10) % 2 === 0);
    if (showPlayer && s.lives > 0) {
      drawRuns(ctx, SHIP_RUNS, Math.round(s.px), PLAYER_Y, '#00e5ff');
      ctx.fillStyle = '#ff3df0';
      ctx.fillRect(Math.round(s.px) + 6, PLAYER_Y + 2, 1, 1);
    }

    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#1a3a6a';
    ctx.fillRect(0, PLAYER_Y + PLAYER_H + 3, W, 1);

    ctx.font = '8px monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    for (const t of s.texts) {
      ctx.globalAlpha = Math.max(0, t.life);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('SCORE ' + String(s.score).padStart(6, '0'), 4, 3);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe600';
    ctx.fillText('WAVE ' + s.wave, W / 2, 3);
    for (let i = 0; i < s.lives; i++) {
      drawRuns(ctx, LIFE_RUNS, W - 10 - i * 8, 4, '#00e5ff');
    }

    if (s.banner > 0 && s.waveClearTimer <= 0) {
      ctx.fillStyle = '#00ffd5';
      ctx.fillText('WAVE ' + s.wave, W / 2, 140);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('GET READY', W / 2, 152);
    }
    if (s.waveClearTimer > 0) {
      ctx.fillStyle = '#ff3df0';
      ctx.fillText('WAVE CLEAR!', W / 2, 120);
    }
    if (s.lives <= 0) {
      ctx.fillStyle = '#000';
      ctx.fillRect(W / 2 - 34, 116, 68, 16);
      ctx.fillStyle = '#ff4060';
      ctx.fillText('GAME OVER', W / 2, 120);
    }
    ctx.restore();
  },

  get score() {
    return s ? Math.floor(s.score) : 0;
  },

  get over() {
    return s ? s.over : false;
  },
};
