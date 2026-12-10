// JUNGLE COMMANDO — 80s arcade side-scrolling run-and-gun.
// Contract: default export { id, title, init(ctx, w, h), update(dt, input), draw(ctx), get score(), get over() }.

const DEFAULT_W = 320;
const DEFAULT_H = 240;

const GROUND_OFFSET = 40; // ground surface is H - 40
const PIXELS_PER_METER = 16;

const PLAYER_W = 14;
const PLAYER_H = 22;
const PLAYER_MOVE_SPEED = 115;
const GRAVITY = 720;
const JUMP_VY = -285;
const COYOTE_TIME = 0.06;

const MAX_PLAYER_BULLETS = 3;
const SHOOT_COOLDOWN = 0.14;
const PLAYER_BULLET_SPEED = 300;

const START_LIVES = 3;
const INVULN_DURATION = 2.0;

const BASE_SCROLL_SPEED = 62;
const MAX_SCROLL_SPEED = 118;
const DIFFICULTY_RAMP_SECONDS = 150;

let W = DEFAULT_W;
let H = DEFAULT_H;
let GROUND_Y = DEFAULT_H - GROUND_OFFSET;

let state = null;

function createInitialState() {
  const groundSegments = [{ x: 0, w: W + 140 }];
  const stars = [];
  for (let i = 0; i < 24; i++) {
    stars.push({
      x: (i * 53 + 17) % W,
      y: 12 + ((i * 31 + 7) % 88),
      bright: i % 3 === 0,
    });
  }

  return {
    elapsed: 0,
    distancePx: 0,
    killScore: 0,
    lives: START_LIVES,
    over: false,
    scrollSpeed: BASE_SCROLL_SPEED,

    prevA: false,
    prevB: false,

    player: {
      x: 56,
      y: GROUND_Y - PLAYER_H,
      vy: 0,
      onGround: true,
      coyoteTimer: 0,
      invulnTimer: 0,
      shootTimer: 0,
      muzzleTimer: 0,
      runPhase: 0,
    },

    ground: groundSegments,
    platforms: [],
    enemies: [],
    playerBullets: [],
    enemyBullets: [],
    particles: [],
    popups: [],

    runnerSpawnTimer: 1.6,
    bgOffsetFar: 0,
    bgOffsetMid: 0,
    bgOffsetNear: 0,
    stars,
  };
}

function getDifficulty() {
  return Math.min(1, state.elapsed / DIFFICULTY_RAMP_SECONDS);
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function spawnParticles(x, y, color, count, speed = 80) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const mag = randRange(speed * 0.3, speed);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag - 20,
      life: randRange(0.18, 0.42),
      maxLife: 0.42,
      size: Math.random() < 0.5 ? 2 : 3,
      color,
    });
  }
}

function spawnPopup(x, y, text, color) {
  state.popups.push({
    x,
    y,
    text,
    color,
    life: 0.65,
  });
}

function hasGroundUnder(x, w) {
  const left = x + 2;
  const right = x + w - 2;
  for (let i = 0; i < state.ground.length; i++) {
    const seg = state.ground[i];
    if (right > seg.x && left < seg.x + seg.w) {
      return true;
    }
  }
  return false;
}

function findSafeRespawnX(preferredX) {
  const dropTime = Math.sqrt((2 * 36) / GRAVITY);
  const scrollMargin = state.scrollSpeed * dropTime + 16;
  let bestX = null;
  let bestDist = Infinity;

  for (let i = 0; i < state.ground.length; i++) {
    const seg = state.ground[i];
    const minX = Math.max(20, seg.x + 8);
    const maxX = Math.min(W - 60, seg.x + seg.w - PLAYER_W - scrollMargin);
    if (minX <= maxX) {
      const clamped = Math.max(minX, Math.min(maxX, preferredX));
      const d = Math.abs(clamped - preferredX);
      if (d < bestDist) {
        bestDist = d;
        bestX = clamped;
      }
    }
  }

  if (bestX !== null) return bestX;

  // Fallback: ensure a solid segment exists with enough runway for the drop
  state.ground.push({ x: 24, w: Math.ceil(120 + scrollMargin) });
  return 56;
}

function damagePlayer(fromFall) {
  const p = state.player;
  if (!fromFall && p.invulnTimer > 0) return;

  state.lives -= 1;
  spawnParticles(p.x + PLAYER_W / 2, Math.min(p.y + PLAYER_H / 2, H - 10), '#33ff66', 12, 110);

  if (state.lives <= 0) {
    state.lives = 0;
    state.over = true;
    return;
  }

  p.invulnTimer = INVULN_DURATION;
  if (fromFall) {
    p.x = findSafeRespawnX(56);
    p.y = GROUND_Y - PLAYER_H - 36;
    p.vy = 0;
    p.onGround = false;
    p.coyoteTimer = 0;
  } else {
    p.vy = Math.min(p.vy, -110);
  }
}

function generateTerrainAhead() {
  const diff = getDifficulty();

  let rightmost = 0;
  for (let i = 0; i < state.ground.length; i++) {
    const end = state.ground[i].x + state.ground[i].w;
    if (end > rightmost) rightmost = end;
  }

  while (rightmost < W + 180) {
    let nextX = rightmost;

    if (state.elapsed > 1.8 && Math.random() < 0.25 + 0.2 * diff) {
      const maxSafeGap = Math.min(64, 42 + 22 * diff);
      const gapW = randRange(34, maxSafeGap);
      nextX += gapW;
    }

    const segW = randRange(115 - 25 * diff, 210 - 35 * diff);
    state.ground.push({ x: nextX, w: segW });

    // Procedurally place raised platforms over this segment
    if (segW >= 95 && Math.random() < 0.72) {
      const platW = randRange(54, Math.min(96, segW - 24));
      const platX = nextX + randRange(10, Math.max(12, segW - platW - 10));
      const platY = GROUND_Y - 46;
      const plat = { x: platX, y: platY, w: platW, h: 7 };
      state.platforms.push(plat);

      // Occasionally place a turret on this raised platform
      if (state.elapsed > 2.0 && Math.random() < 0.45 + 0.38 * diff) {
        state.enemies.push({
          type: 'turret',
          x: platX + platW * 0.5 - 8,
          y: platY - 14,
          w: 16,
          h: 14,
          hp: 2,
          hitFlash: 0,
          fireTimer: randRange(0.7, 1.5),
          chargeTimer: 0,
        });
      }

      // Occasional second higher platform stepped to the right
      if (segW >= 150 && platX + platW + 64 < nextX + segW && Math.random() < 0.35) {
        const hiW = randRange(48, 72);
        const hiX = platX + platW + randRange(10, 22);
        const hiY = GROUND_Y - 84;
        state.platforms.push({ x: hiX, y: hiY, w: hiW, h: 7 });

        if (state.elapsed > 6.0 && Math.random() < 0.45 + 0.3 * diff) {
          state.enemies.push({
            type: 'turret',
            x: hiX + hiW * 0.5 - 8,
            y: hiY - 14,
            w: 16,
            h: 14,
            hp: 2,
            hitFlash: 0,
            fireTimer: randRange(0.9, 1.7),
            chargeTimer: 0,
          });
        }
      }
    }

    rightmost = nextX + segW;
  }
}

function spawnRunner() {
  const diff = getDifficulty();
  const spawnX = W + 12;

  // Only spawn runner if there is ground near the right edge
  if (!hasGroundUnder(spawnX - 24, 36)) return;

  state.enemies.push({
    type: 'runner',
    x: spawnX,
    y: GROUND_Y - 20,
    w: 14,
    h: 20,
    vx: -(46 + 34 * diff + randRange(-6, 10)),
    vy: 0,
    hp: 1,
    hitFlash: 0,
    onGround: true,
    runPhase: Math.random() * Math.PI * 2,
  });
}

function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function updatePlayer(dt, input, aPressed, bPressed) {
  const p = state.player;

  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (p.shootTimer > 0) p.shootTimer = Math.max(0, p.shootTimer - dt);
  if (p.muzzleTimer > 0) p.muzzleTimer = Math.max(0, p.muzzleTimer - dt);

  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  p.x += moveDir * PLAYER_MOVE_SPEED * dt;
  p.x = Math.max(12, Math.min(W - PLAYER_W - 24, p.x));

  if (p.onGround) {
    p.coyoteTimer = COYOTE_TIME;
    p.runPhase += dt * (9 + (state.scrollSpeed - BASE_SCROLL_SPEED) * 0.08 + moveDir * 2.5);
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  // Single jump on B press
  if (bPressed && (p.onGround || p.coyoteTimer > 0)) {
    p.vy = JUMP_VY;
    p.onGround = false;
    p.coyoteTimer = 0;
  }

  // Shoot horizontally forward on A press
  if (aPressed && p.shootTimer <= 0 && state.playerBullets.length < MAX_PLAYER_BULLETS) {
    state.playerBullets.push({
      x: p.x + PLAYER_W - 2,
      y: p.y + 9,
      w: 6,
      h: 2,
      vx: PLAYER_BULLET_SPEED,
    });
    p.shootTimer = SHOOT_COOLDOWN;
    p.muzzleTimer = 0.05;
  }

  const prevBottom = p.y + PLAYER_H;
  p.vy += GRAVITY * dt;
  p.y += p.vy * dt;
  const newBottom = p.y + PLAYER_H;

  let landed = false;

  // Landing on raised one-way platforms
  if (p.vy >= 0) {
    for (let i = 0; i < state.platforms.length; i++) {
      const plat = state.platforms[i];
      if (
        p.x + PLAYER_W - 2 > plat.x &&
        p.x + 2 < plat.x + plat.w &&
        prevBottom <= plat.y + 4 &&
        newBottom >= plat.y
      ) {
        p.y = plat.y - PLAYER_H;
        p.vy = 0;
        landed = true;
        break;
      }
    }
  }

  // Landing on main ground segments
  if (!landed && p.vy >= 0 && prevBottom <= GROUND_Y + 6 && newBottom >= GROUND_Y) {
    if (hasGroundUnder(p.x, PLAYER_W)) {
      p.y = GROUND_Y - PLAYER_H;
      p.vy = 0;
      landed = true;
    }
  }

  p.onGround = landed;

  // Falling into a gap loses a life
  if (p.y > H + 12) {
    damagePlayer(true);
  }
}

function updateEnemies(dt, scrollDx) {
  const diff = getDifficulty();
  const p = state.player;
  const pCx = p.x + PLAYER_W * 0.5;
  const pCy = p.y + PLAYER_H * 0.5;

  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

    if (e.type === 'runner') {
      e.x += e.vx * dt - scrollDx;
      e.runPhase += dt * 12;

      const prevBottom = e.y + e.h;
      e.vy += GRAVITY * dt;
      e.y += e.vy * dt;
      const newBottom = e.y + e.h;

      if (e.vy >= 0 && prevBottom <= GROUND_Y + 6 && newBottom >= GROUND_Y && hasGroundUnder(e.x, e.w)) {
        e.y = GROUND_Y - e.h;
        e.vy = 0;
        e.onGround = true;

        // Jump over upcoming gaps so runners feel active
        if (!hasGroundUnder(e.x - 8, 6) && hasGroundUnder(e.x, e.w)) {
          e.vy = -215;
          e.onGround = false;
        }
      } else {
        e.onGround = false;
      }

      if (e.x + e.w < -24 || e.y > H + 30) {
        state.enemies.splice(i, 1);
        continue;
      }
    } else if (e.type === 'turret') {
      e.x -= scrollDx;
      if (e.x + e.w < -24) {
        state.enemies.splice(i, 1);
        continue;
      }

      // Fire slow bullets when visible and ahead of the player
      if (e.x < W - 10 && e.x > p.x + 8) {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0.35 && e.fireTimer > 0) {
          e.chargeTimer = 0.35 - e.fireTimer;
        } else {
          e.chargeTimer = 0;
        }

        if (e.fireTimer <= 0) {
          const sx = e.x + 2;
          const sy = e.y + 6;
          const dx = pCx - sx;
          const dy = pCy - sy;
          const dist = Math.hypot(dx, dy) || 1;
          const bSpeed = 92 + 38 * diff;
          // Aim mostly left with clamped vertical angle so bullets stay slow and fair
          const vx = (dx / dist) * bSpeed;
          const vy = Math.max(-bSpeed * 0.45, Math.min(bSpeed * 0.55, (dy / dist) * bSpeed));

          state.enemyBullets.push({
            x: sx,
            y: sy,
            vx: Math.min(-bSpeed * 0.75, vx),
            vy,
            r: 3,
          });
          e.fireTimer = Math.max(1.15, 2.15 - 0.95 * diff) + randRange(-0.15, 0.25);
          e.chargeTimer = 0;
        }
      }
    }

    // Player collision with enemy
    if (!state.over && rectsOverlap(p.x + 2, p.y + 2, PLAYER_W - 4, PLAYER_H - 3, e.x + 1, e.y + 1, e.w - 2, e.h - 2)) {
      damagePlayer(false);
    }
  }
}

function updateBullets(dt) {
  const p = state.player;

  // Player bullets
  for (let i = state.playerBullets.length - 1; i >= 0; i--) {
    const b = state.playerBullets[i];
    const prevX = b.x;
    b.x += b.vx * dt;

    if (prevX > W + 8) {
      state.playerBullets.splice(i, 1);
      continue;
    }

    const sweepW = (b.x - prevX) + b.w;
    let hit = false;
    for (let j = state.enemies.length - 1; j >= 0; j--) {
      const e = state.enemies[j];
      if (rectsOverlap(prevX, b.y, sweepW, b.h, e.x, e.y, e.w, e.h)) {
        hit = true;
        e.hp -= 1;
        e.hitFlash = 0.08;
        if (e.hp <= 0) {
          state.killScore += 100;
          const burstColor = e.type === 'turret' ? '#ff6633' : '#ff2a6d';
          spawnParticles(e.x + e.w * 0.5, e.y + e.h * 0.5, burstColor, 10, 95);
          spawnPopup(e.x + e.w * 0.5, e.y - 2, '+100', '#ffee55');
          state.enemies.splice(j, 1);
        } else {
          spawnParticles(b.x, b.y, '#ffee55', 4, 60);
        }
        break;
      }
    }

    if (hit || b.x > W + 8) {
      state.playerBullets.splice(i, 1);
    }
  }

  // Enemy bullets
  for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
    const b = state.enemyBullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (b.x < -10 || b.x > W + 10 || b.y < -10 || b.y > H + 10) {
      state.enemyBullets.splice(i, 1);
      continue;
    }

    if (
      !state.over &&
      rectsOverlap(p.x + 2, p.y + 2, PLAYER_W - 4, PLAYER_H - 3, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2)
    ) {
      state.enemyBullets.splice(i, 1);
      damagePlayer(false);
    }
  }
}

function updateEffects(dt, scrollDx) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    pt.x += pt.vx * dt - scrollDx * 0.35;
    pt.y += pt.vy * dt;
    pt.vy += 240 * dt;
  }

  for (let i = state.popups.length - 1; i >= 0; i--) {
    const pop = state.popups[i];
    pop.life -= dt;
    if (pop.life <= 0) {
      state.popups.splice(i, 1);
      continue;
    }
    pop.y -= 26 * dt;
    pop.x -= scrollDx * 0.25;
  }
}

function drawBackground(ctx) {
  // Pure black retro sky
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);

  // Subtle distant stars / night sky specks
  for (let i = 0; i < state.stars.length; i++) {
    const s = state.stars[i];
    ctx.fillStyle = s.bright ? '#124e4a' : '#092b29';
    ctx.fillRect(s.x, s.y, 1, 1);
  }

  // Far parallax layer: dark teal jungle ridges
  const farSpan = 80;
  const farOff = -(state.bgOffsetFar % farSpan);
  ctx.fillStyle = '#041c1b';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  for (let x = farOff - farSpan; x <= W + farSpan; x += farSpan) {
    ctx.lineTo(x, 128);
    ctx.lineTo(x + 26, 98);
    ctx.lineTo(x + 54, 118);
    ctx.lineTo(x + farSpan, 128);
  }
  ctx.lineTo(W, GROUND_Y);
  ctx.closePath();
  ctx.fill();

  // Mid parallax layer: dark jungle trees & canopies
  const midSpan = 64;
  const midOff = -(state.bgOffsetMid % midSpan);
  for (let x = midOff - midSpan; x <= W + midSpan; x += midSpan) {
    // Trunk
    ctx.fillStyle = '#06261d';
    ctx.fillRect(Math.floor(x + 26), 108, 8, GROUND_Y - 108);
    // Layered canopy shapes
    ctx.fillStyle = '#083326';
    ctx.fillRect(Math.floor(x + 8), 96, 44, 16);
    ctx.fillRect(Math.floor(x + 16), 86, 28, 12);
    // Subtle teal highlight edge
    ctx.fillStyle = '#0d4f3c';
    ctx.fillRect(Math.floor(x + 16), 86, 28, 2);
  }

  // Near parallax layer: darker emerald ferns & hanging vines
  const nearSpan = 48;
  const nearBaseTile = Math.floor(state.bgOffsetNear / nearSpan);
  const nearOff = -(state.bgOffsetNear % nearSpan);
  for (let k = -1; k <= Math.ceil(W / nearSpan) + 1; k++) {
    const tileIdx = nearBaseTile + k;
    const ix = Math.floor(nearOff + k * nearSpan);
    const v1 = 26 + ((Math.abs(tileIdx * 13 + 3)) % 18);
    const v2 = 18 + ((Math.abs(tileIdx * 7 + 11)) % 16);
    ctx.fillStyle = '#0b3d28';
    ctx.fillRect(ix + 10, 0, 2, v1);
    ctx.fillRect(ix + 34, 0, 2, v2);
    // Low fern silhouette
    ctx.fillStyle = '#0a3624';
    ctx.fillRect(ix + 6, GROUND_Y - 14, 16, 14);
    ctx.fillRect(ix + 10, GROUND_Y - 20, 8, 6);
  }
}

function drawTerrain(ctx) {
  // Ground segments
  for (let i = 0; i < state.ground.length; i++) {
    const seg = state.ground[i];
    const sx = Math.floor(seg.x);
    const sw = Math.ceil(seg.w);

    // Earth body
    ctx.fillStyle = '#071a12';
    ctx.fillRect(sx, GROUND_Y, sw, H - GROUND_Y);

    // Subtle retro grid / soil lines
    ctx.fillStyle = '#0d2e20';
    ctx.fillRect(sx, GROUND_Y + 14, sw, 1);
    ctx.fillRect(sx, GROUND_Y + 26, sw, 1);
    for (let gx = sx + 12; gx < sx + sw - 4; gx += 18) {
      ctx.fillRect(gx, GROUND_Y + 6, 2, 8);
      ctx.fillRect(gx + 6, GROUND_Y + 18, 2, 8);
    }

    // Neon green moss/grass surface strip
    ctx.fillStyle = '#11884b';
    ctx.fillRect(sx, GROUND_Y + 2, sw, 4);
    ctx.fillStyle = '#22ff88';
    ctx.fillRect(sx, GROUND_Y, sw, 2);

    // Edge markers so pit boundaries pop
    ctx.fillStyle = '#19aa62';
    ctx.fillRect(sx, GROUND_Y, 2, H - GROUND_Y);
    ctx.fillRect(sx + sw - 2, GROUND_Y, 2, H - GROUND_Y);
  }

  // Raised platforms
  for (let i = 0; i < state.platforms.length; i++) {
    const plat = state.platforms[i];
    const px = Math.floor(plat.x);
    const py = Math.floor(plat.y);
    const pw = Math.ceil(plat.w);

    ctx.fillStyle = '#08292b';
    ctx.fillRect(px, py, pw, plat.h);
    ctx.fillStyle = '#00f0cc';
    ctx.fillRect(px, py, pw, 2);
    ctx.fillStyle = '#0f5c5e';
    for (let rx = px + 6; rx < px + pw - 6; rx += 12) {
      ctx.fillRect(rx, py + 3, 4, 2);
    }
  }
}

function drawPlayer(ctx) {
  const p = state.player;
  if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0) {
    return;
  }

  const x = Math.floor(p.x);
  const y = Math.floor(p.y);

  // Legs (animated running stride or jump tuck)
  const stride = p.onGround ? Math.sin(p.runPhase) * 3 : 2;
  ctx.fillStyle = '#145a38';
  ctx.fillRect(x + 2 + Math.round(stride), y + 15, 4, 6);
  ctx.fillRect(x + 7 - Math.round(stride), y + 15, 4, 6);
  // Boots
  ctx.fillStyle = '#0a291a';
  ctx.fillRect(x + 2 + Math.round(stride), y + 20, 5, 2);
  ctx.fillRect(x + 7 - Math.round(stride), y + 20, 5, 2);

  // Torso (rectangle body)
  ctx.fillStyle = '#1f8f4e';
  ctx.fillRect(x + 2, y + 7, 10, 9);
  // Belt & vest detail
  ctx.fillStyle = '#0c3b22';
  ctx.fillRect(x + 2, y + 13, 10, 2);
  ctx.fillStyle = '#2ecc71';
  ctx.fillRect(x + 4, y + 8, 2, 5);

  // Head
  ctx.fillStyle = '#f2c29b';
  ctx.fillRect(x + 3, y + 1, 8, 6);
  // Eye facing right
  ctx.fillStyle = '#000000';
  ctx.fillRect(x + 9, y + 3, 1, 2);

  // Green bandana + fluttering tail
  ctx.fillStyle = '#33ff66';
  ctx.fillRect(x + 2, y + 1, 9, 2);
  const flutter = Math.sin(state.elapsed * 16) > 0 ? 1 : 0;
  ctx.fillRect(x - 2, y + 1 + flutter, 4, 2);
  ctx.fillRect(x - 4, y + 2 + flutter, 2, 1);

  // Small gun held horizontally forward
  ctx.fillStyle = '#7fbfbf';
  ctx.fillRect(x + 9, y + 9, 8, 3);
  ctx.fillStyle = '#d4ffff';
  ctx.fillRect(x + 12, y + 9, 5, 1);
  ctx.fillStyle = '#3d6666';
  ctx.fillRect(x + 10, y + 11, 2, 2);

  // Muzzle flash
  if (p.muzzleTimer > 0) {
    ctx.fillStyle = '#ffee44';
    ctx.fillRect(x + 17, y + 8, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 18, y + 9, 2, 2);
  }
}

function drawEnemies(ctx) {
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    const x = Math.floor(e.x);
    const y = Math.floor(e.y);
    const flash = e.hitFlash > 0;

    if (e.type === 'runner') {
      const stride = e.onGround ? Math.sin(e.runPhase) * 3 : 2;
      // Legs
      ctx.fillStyle = flash ? '#ffffff' : '#5e1430';
      ctx.fillRect(x + 2 + Math.round(stride), y + 13, 4, 7);
      ctx.fillRect(x + 8 - Math.round(stride), y + 13, 4, 7);
      // Body
      ctx.fillStyle = flash ? '#ffffff' : '#991b48';
      ctx.fillRect(x + 2, y + 6, 10, 8);
      // Head
      ctx.fillStyle = flash ? '#ffffff' : '#d89b9b';
      ctx.fillRect(x + 3, y + 1, 8, 5);
      // Neon magenta visor/headband facing left
      ctx.fillStyle = flash ? '#ffffff' : '#ff2a6d';
      ctx.fillRect(x + 2, y + 2, 7, 2);
      // Forward rifle
      ctx.fillStyle = '#ff6699';
      ctx.fillRect(x - 3, y + 8, 6, 2);
    } else if (e.type === 'turret') {
      // Base mount
      ctx.fillStyle = flash ? '#ffffff' : '#4a1818';
      ctx.fillRect(x + 1, y + 9, 14, 5);
      // Armored dome
      ctx.fillStyle = flash ? '#ffffff' : '#b82d1f';
      ctx.fillRect(x + 3, y + 2, 10, 8);
      ctx.fillStyle = flash ? '#ffffff' : '#ff5533';
      ctx.fillRect(x + 4, y + 2, 8, 2);
      // Cannon barrel pointing left
      ctx.fillStyle = flash ? '#ffffff' : '#ff8844';
      ctx.fillRect(x - 3, y + 5, 7, 3);
      // Sensor eye (brightens when charging a shot)
      ctx.fillStyle = e.chargeTimer > 0 ? '#ffffff' : '#ffee55';
      ctx.fillRect(x + 5, y + 5, 3, 2);
    }
  }
}

function drawBulletsAndEffects(ctx) {
  // Player bullets
  for (let i = 0; i < state.playerBullets.length; i++) {
    const b = state.playerBullets[i];
    ctx.fillStyle = '#ffee44';
    ctx.fillRect(Math.floor(b.x), Math.floor(b.y), b.w, b.h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.floor(b.x + 2), Math.floor(b.y), b.w - 2, 1);
  }

  // Enemy bullets
  for (let i = 0; i < state.enemyBullets.length; i++) {
    const b = state.enemyBullets[i];
    ctx.fillStyle = '#ff5522';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffee88';
    ctx.fillRect(Math.floor(b.x - 1), Math.floor(b.y - 1), 2, 2);
  }

  // Particles
  for (let i = 0; i < state.particles.length; i++) {
    const pt = state.particles[i];
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(Math.floor(pt.x), Math.floor(pt.y), pt.size, pt.size);
  }
  ctx.globalAlpha = 1;

  // Floating score popups
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < state.popups.length; i++) {
    const pop = state.popups[i];
    ctx.globalAlpha = Math.max(0, Math.min(1, pop.life * 2));
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, Math.floor(pop.x), Math.floor(pop.y));
  }
  ctx.globalAlpha = 1;
}

function drawHUD(ctx) {
  // Score top-left in monospace
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#33ff99';
  ctx.fillText(`SCORE ${getTotalScore()}`, 8, 7);

  // Lives top-right (3 small soldier-bandana icons)
  for (let i = 0; i < START_LIVES; i++) {
    const lx = W - 18 - i * 14;
    const ly = 7;
    if (i < state.lives) {
      ctx.fillStyle = '#f2c29b';
      ctx.fillRect(lx + 2, ly + 2, 6, 6);
      ctx.fillStyle = '#33ff66';
      ctx.fillRect(lx + 1, ly + 1, 8, 2);
      ctx.fillRect(lx - 1, ly + 2, 2, 2);
    } else {
      ctx.strokeStyle = '#1b4d36';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 1.5, ly + 1.5, 7, 7);
    }
  }

  // Game Over overlay on canvas
  if (state.over) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ff2a6d';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('GAME OVER', W / 2, H / 2 - 12);

    ctx.fillStyle = '#33ff99';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`SCORE ${getTotalScore()}`, W / 2, H / 2 + 12);
  }
}

function getTotalScore() {
  if (!state) return 0;
  return state.killScore + Math.floor(state.distancePx / PIXELS_PER_METER);
}

const game = {
  id: 'jungle-commando',
  title: 'JUNGLE COMMANDO',

  init(ctx, w, h) {
    W = w || DEFAULT_W;
    H = h || DEFAULT_H;
    GROUND_Y = H - GROUND_OFFSET;
    state = createInitialState();
    generateTerrainAhead();
  },

  update(dt, input) {
    if (!state) {
      this.init(null, DEFAULT_W, DEFAULT_H);
    }

    const inp = input || {};
    const aNow = Boolean(inp.a);
    const bNow = Boolean(inp.b);
    const aPressed = aNow && !state.prevA;
    const bPressed = bNow && !state.prevB;
    state.prevA = aNow;
    state.prevB = bNow;

    if (state.over) return;

    const cdt = Math.min(Math.max(dt || 0, 0), 0.05);
    if (cdt <= 0) return;

    state.elapsed += cdt;
    const diff = getDifficulty();
    state.scrollSpeed = BASE_SCROLL_SPEED + (MAX_SCROLL_SPEED - BASE_SCROLL_SPEED) * diff;

    const scrollDx = state.scrollSpeed * cdt;
    state.distancePx += scrollDx;

    state.bgOffsetFar += scrollDx * 0.15;
    state.bgOffsetMid += scrollDx * 0.35;
    state.bgOffsetNear += scrollDx * 0.6;

    // Scroll ground and prune off-screen segments
    for (let i = state.ground.length - 1; i >= 0; i--) {
      state.ground[i].x -= scrollDx;
      if (state.ground[i].x + state.ground[i].w < -40) {
        state.ground.splice(i, 1);
      }
    }

    // Scroll platforms and prune off-screen platforms
    for (let i = state.platforms.length - 1; i >= 0; i--) {
      state.platforms[i].x -= scrollDx;
      if (state.platforms[i].x + state.platforms[i].w < -40) {
        state.platforms.splice(i, 1);
      }
    }

    generateTerrainAhead();

    // Spawn charging runners from the right
    state.runnerSpawnTimer -= cdt;
    if (state.runnerSpawnTimer <= 0) {
      spawnRunner();
      const baseInterval = Math.max(0.85, 2.3 - 1.45 * diff);
      state.runnerSpawnTimer = baseInterval * randRange(0.75, 1.25);
    }

    updatePlayer(cdt, inp, aPressed, bPressed);
    if (!state.over) {
      updateEnemies(cdt, scrollDx);
    }
    if (!state.over) {
      updateBullets(cdt);
    }
    updateEffects(cdt, scrollDx);
  },

  draw(ctx) {
    if (!state) {
      this.init(ctx, DEFAULT_W, DEFAULT_H);
    }
    drawBackground(ctx);
    drawTerrain(ctx);
    drawEnemies(ctx);
    drawPlayer(ctx);
    drawBulletsAndEffects(ctx);
    drawHUD(ctx);
  },

  get score() {
    return getTotalScore();
  },

  get over() {
    return Boolean(state && state.over);
  },
};

export default game;
