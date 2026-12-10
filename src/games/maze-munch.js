const W = 320;
const H = 240;
const TILE = 16;
const COLS = 20;
const ROWS = 15;
const TUNNEL_ROW = 7;

const MAX_DT = 0.05;
const START_LIVES = 3;
const PLAYER_SPEED = 72;
const DRONE_BASE_SPEED = 54;
const DRONE_WAVE_BOOST = 6;
const DRONE_TIME_RAMP = 0.1;
const DRONE_MAX_SPEED = 80;
const DRONE_VULN_SPEED = 40;
const DRONE_RETURN_SPEED = 136;
const VULN_DURATION = 6.0;
const VULN_FLASH_WINDOW = 2.0;

const PEN_EXIT_COL = 9;
const PEN_EXIT_ROW = 5;

const MAZE_TEMPLATE = [
  '####################',
  '#O...##......##...O#',
  '#.##.##.####.##.##.#',
  '#..................#',
  '#.##.#.######.#.##.#',
  '#....#........#....#',
  '####.#.##==##.#.####',
  ' ......#DDDD#...... ',
  '####.#.######.#.####',
  '#....#........#....#',
  '#.##.#.######.#.##.#',
  '#........P.........#',
  '#.##.##.####.##.##.#',
  '#O...##......##...O#',
  '####################',
];

const DIRS = [
  { name: 'up', dx: 0, dy: -1 },
  { name: 'down', dx: 0, dy: 1 },
  { name: 'left', dx: -1, dy: 0 },
  { name: 'right', dx: 1, dy: 0 },
];

const DRONE_SPECS = [
  { type: 'chaser', color: '#ff2a55', homeCol: 9, homeRow: 7, delay: 0.6 },
  { type: 'ambusher', color: '#ff9100', homeCol: 10, homeRow: 7, delay: 3.5 },
  { type: 'wanderer', color: '#c44dff', homeCol: 8, homeRow: 7, delay: 6.5 },
];

let width = W;
let height = H;
let grid = [];
let orbsRemaining = 0;
let score = 0;
let lives = START_LIVES;
let wave = 1;
let over = false;
let elapsed = 0;
let stateTimer = 0;
let phase = 'playing'; // 'playing' | 'hit' | 'clear'
let prevInput = { up: false, down: false, left: false, right: false, a: false, b: false };

let player = null;
let drones = [];
let popups = [];
let particles = [];

function tileCenter(col, row) {
  return { x: col * TILE + TILE / 2, y: row * TILE + TILE / 2 };
}

function wrapCol(col) {
  return ((col % COLS) + COLS) % COLS;
}

function tileAt(col, row) {
  if (row < 0 || row >= ROWS) return '#';
  if (row === TUNNEL_ROW) {
    col = wrapCol(col);
  } else if (col < 0 || col >= COLS) {
    return '#';
  }
  return grid[row][col];
}

function isPassableForPlayer(col, row) {
  const ch = tileAt(col, row);
  return ch !== '#' && ch !== '=' && ch !== 'D';
}

function isPassableForDrone(col, row, allowGate) {
  const ch = tileAt(col, row);
  if (ch === '#') return false;
  if (!allowGate && (ch === '=' || ch === 'D')) return false;
  return true;
}

function buildGrid() {
  grid = [];
  orbsRemaining = 0;
  for (let r = 0; r < ROWS; r++) {
    const row = MAZE_TEMPLATE[r].split('');
    for (let c = 0; c < COLS; c++) {
      if (row[c] === '.' || row[c] === 'O') {
        orbsRemaining += 1;
      }
    }
    grid.push(row);
  }
}

function findPlayerSpawn() {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (MAZE_TEMPLATE[r][c] === 'P') return { col: c, row: r };
    }
  }
  return { col: 9, row: 11 };
}

function resetEntities() {
  const spawn = findPlayerSpawn();
  const center = tileCenter(spawn.col, spawn.row);
  player = {
    x: center.x,
    y: center.y,
    dx: 0,
    dy: 0,
    facingDx: 1,
    facingDy: 0,
    bufferedDx: 0,
    bufferedDy: 0,
    moving: false,
  };

  const delayScale = Math.max(0.45, 1 - (wave - 1) * 0.12);
  drones = DRONE_SPECS.map((spec) => {
    const pos = tileCenter(spec.homeCol, spec.homeRow);
    return {
      type: spec.type,
      color: spec.color,
      homeCol: spec.homeCol,
      homeRow: spec.homeRow,
      x: pos.x,
      y: pos.y,
      dx: 0,
      dy: -1,
      mode: 'pen', // 'pen' | 'exiting' | 'active' | 'returning'
      releaseTimer: spec.delay * delayScale,
      vulnTimer: 0,
      bobPhase: spec.homeCol * 1.3,
    };
  });
}

function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const speed = 28 + Math.random() * 64;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      color,
    });
  }
}

function addPopup(x, y, text, color) {
  popups.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
}

function currentDroneSpeed() {
  const base = DRONE_BASE_SPEED + (wave - 1) * DRONE_WAVE_BOOST + elapsed * DRONE_TIME_RAMP;
  return Math.min(DRONE_MAX_SPEED, base);
}

function handleInput(input) {
  const cur = {
    up: Boolean(input && input.up),
    down: Boolean(input && input.down),
    left: Boolean(input && input.left),
    right: Boolean(input && input.right),
    a: Boolean(input && input.a),
    b: Boolean(input && input.b),
  };

  let chosen = null;
  for (const d of DIRS) {
    if (cur[d.name] && !prevInput[d.name]) {
      chosen = d;
      break;
    }
  }
  const bufferedHeld = DIRS.some(
    (d) => d.dx === player.bufferedDx && d.dy === player.bufferedDy && cur[d.name]
  );
  if (!chosen && !bufferedHeld) {
    for (const d of DIRS) {
      if (cur[d.name]) {
        chosen = d;
        break;
      }
    }
  }

  if (chosen) {
    player.bufferedDx = chosen.dx;
    player.bufferedDy = chosen.dy;
  }

  prevInput = cur;
}

function distToNextCenter(pos, dir) {
  const offset = (((pos - TILE / 2) % TILE) + TILE) % TILE;
  if (offset < 1e-4 || TILE - offset < 1e-4) return 0;
  return dir > 0 ? TILE - offset : offset;
}

function snapToCenter(pos) {
  return Math.round((pos - TILE / 2) / TILE) * TILE + TILE / 2;
}

function updatePlayer(dt) {
  // Allow immediate 180-degree reversal between tile centers.
  if (
    (player.dx !== 0 || player.dy !== 0) &&
    player.bufferedDx === -player.dx &&
    player.bufferedDy === -player.dy
  ) {
    player.dx = player.bufferedDx;
    player.dy = player.bufferedDy;
    player.facingDx = player.dx;
    player.facingDy = player.dy;
  }

  let remaining = PLAYER_SPEED * dt;
  player.moving = false;

  for (let iter = 0; iter < 6 && remaining > 1e-4; iter++) {
    const col = wrapCol(Math.floor(player.x / TILE));
    const row = Math.max(0, Math.min(ROWS - 1, Math.floor(player.y / TILE)));

    if (player.dx === 0 && player.dy === 0) {
      player.x = col * TILE + TILE / 2;
      player.y = row * TILE + TILE / 2;
      if (
        (player.bufferedDx !== 0 || player.bufferedDy !== 0) &&
        isPassableForPlayer(col + player.bufferedDx, row + player.bufferedDy)
      ) {
        player.dx = player.bufferedDx;
        player.dy = player.bufferedDy;
        player.facingDx = player.dx;
        player.facingDy = player.dy;
      } else {
        break;
      }
    }

    const pos = player.dx !== 0 ? player.x : player.y;
    const dir = player.dx !== 0 ? player.dx : player.dy;
    const toCenter = distToNextCenter(pos, dir);

    if (toCenter === 0) {
      const cCol = wrapCol(Math.floor(snapToCenter(player.x) / TILE));
      const cRow = Math.max(0, Math.min(ROWS - 1, Math.floor(snapToCenter(player.y) / TILE)));
      player.x = cCol * TILE + TILE / 2;
      player.y = cRow * TILE + TILE / 2;

      if (
        (player.bufferedDx !== 0 || player.bufferedDy !== 0) &&
        isPassableForPlayer(cCol + player.bufferedDx, cRow + player.bufferedDy)
      ) {
        player.dx = player.bufferedDx;
        player.dy = player.bufferedDy;
        player.facingDx = player.dx;
        player.facingDy = player.dy;
      } else if (!isPassableForPlayer(cCol + player.dx, cRow + player.dy)) {
        player.dx = 0;
        player.dy = 0;
        break;
      }

      const step = Math.min(remaining, TILE);
      player.x += player.dx * step;
      player.y += player.dy * step;
      remaining -= step;
      player.moving = true;
    } else {
      const step = Math.min(remaining, toCenter);
      player.x += player.dx * step;
      player.y += player.dy * step;
      remaining -= step;
      player.moving = true;
    }

    if (player.x < 0) player.x += W;
    else if (player.x >= W) player.x -= W;
  }

  // Collect orb or power core at current tile.
  const col = wrapCol(Math.floor(player.x / TILE));
  const row = Math.max(0, Math.min(ROWS - 1, Math.floor(player.y / TILE)));
  const cell = grid[row][col];
  if (cell === '.' || cell === 'O') {
    grid[row][col] = ' ';
    orbsRemaining -= 1;
    if (cell === '.') {
      score += 10;
    } else {
      score += 50;
      const c = tileCenter(col, row);
      spawnParticles(c.x, c.y, '#39ff14', 10);
      activatePowerCore();
    }
  }
}

function activatePowerCore() {
  for (const d of drones) {
    if (d.mode === 'active' || d.mode === 'exiting' || d.mode === 'pen') {
      d.vulnTimer = VULN_DURATION;
      if (d.mode === 'active') {
        d.dx = -d.dx;
        d.dy = -d.dy;
      }
    }
  }
}

function bfsNextStep(startCol, startRow, goalCol, goalRow) {
  if (startCol === goalCol && startRow === goalRow) return null;
  const visited = new Uint8Array(COLS * ROWS);
  const queue = [];
  visited[startRow * COLS + startCol] = 1;

  for (const d of DIRS) {
    let nc = startCol + d.dx;
    const nr = startRow + d.dy;
    if (nr === TUNNEL_ROW) nc = wrapCol(nc);
    if (!isPassableForDrone(nc, nr, false)) continue;
    const idx = nr * COLS + nc;
    if (!visited[idx]) {
      visited[idx] = 1;
      queue.push({ col: nc, row: nr, firstDir: d });
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.col === goalCol && cur.row === goalRow) {
      return cur.firstDir;
    }
    for (const d of DIRS) {
      let nc = cur.col + d.dx;
      const nr = cur.row + d.dy;
      if (nr === TUNNEL_ROW) nc = wrapCol(nc);
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      if (!isPassableForDrone(nc, nr, false)) continue;
      const idx = nr * COLS + nc;
      if (!visited[idx]) {
        visited[idx] = 1;
        queue.push({ col: nc, row: nr, firstDir: cur.firstDir });
      }
    }
  }
  return null;
}

function chooseDroneDir(drone, col, row) {
  const options = [];
  for (const d of DIRS) {
    if (d.dx === -drone.dx && d.dy === -drone.dy) continue;
    if (isPassableForDrone(col + d.dx, row + d.dy, false)) {
      options.push(d);
    }
  }
  if (options.length === 0) {
    for (const d of DIRS) {
      if (isPassableForDrone(col + d.dx, row + d.dy, false)) {
        options.push(d);
      }
    }
  }
  if (options.length === 0) return { dx: 0, dy: 0 };
  if (options.length === 1) return options[0];

  const pCol = wrapCol(Math.floor(player.x / TILE));
  const pRow = Math.max(0, Math.min(ROWS - 1, Math.floor(player.y / TILE)));

  if (drone.vulnTimer > 0) {
    // Flee: maximize distance from player.
    let best = options[0];
    let bestDist = -1;
    for (const d of options) {
      const nc = col + d.dx;
      const nr = row + d.dy;
      const dist = (nc - pCol) ** 2 + (nr - pRow) ** 2;
      if (dist > bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return best;
  }

  if (drone.type === 'wanderer') {
    return options[Math.floor(Math.random() * options.length)];
  }

  let targetCol = pCol;
  let targetRow = pRow;
  if (drone.type === 'ambusher') {
    targetCol = pCol + player.facingDx * 4;
    targetRow = pRow + player.facingDy * 4;
  }

  let best = options[0];
  let bestDist = Infinity;
  for (const d of options) {
    const nc = col + d.dx;
    const nr = row + d.dy;
    const dist = (nc - targetCol) ** 2 + (nr - targetRow) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

function moveDroneAlongGrid(drone, speed, dt, isReturning) {
  let remaining = speed * dt;

  for (let iter = 0; iter < 6 && remaining > 1e-4; iter++) {
    const pos = drone.dx !== 0 ? drone.x : drone.y;
    const dir = drone.dx !== 0 ? drone.dx : drone.dy;
    const toCenter = dir === 0 ? 0 : distToNextCenter(pos, dir);

    if (toCenter === 0) {
      const cCol = wrapCol(Math.floor(snapToCenter(drone.x) / TILE));
      const cRow = Math.max(0, Math.min(ROWS - 1, Math.floor(snapToCenter(drone.y) / TILE)));
      drone.x = cCol * TILE + TILE / 2;
      drone.y = cRow * TILE + TILE / 2;

      if (isReturning) {
        if ((cCol === PEN_EXIT_COL || cCol === PEN_EXIT_COL + 1) && cRow === PEN_EXIT_ROW) {
          drone.mode = 'entering';
          return;
        }
        const next = bfsNextStep(cCol, cRow, PEN_EXIT_COL, PEN_EXIT_ROW);
        if (next) {
          drone.dx = next.dx;
          drone.dy = next.dy;
        } else {
          drone.mode = 'entering';
          return;
        }
      } else {
        const next = chooseDroneDir(drone, cCol, cRow);
        drone.dx = next.dx;
        drone.dy = next.dy;
      }

      if (drone.dx === 0 && drone.dy === 0) break;
      const step = Math.min(remaining, TILE);
      drone.x += drone.dx * step;
      drone.y += drone.dy * step;
      remaining -= step;
    } else {
      const step = Math.min(remaining, toCenter);
      drone.x += drone.dx * step;
      drone.y += drone.dy * step;
      remaining -= step;
    }

    if (drone.x < 0) drone.x += W;
    else if (drone.x >= W) drone.x -= W;
  }
}

function moveTowardPoint(entity, tx, ty, speed, dt) {
  const dx = tx - entity.x;
  const dy = ty - entity.y;
  const dist = Math.hypot(dx, dy);
  const step = speed * dt;
  if (dist <= step || dist < 1e-4) {
    entity.x = tx;
    entity.y = ty;
    return true;
  }
  entity.x += (dx / dist) * step;
  entity.y += (dy / dist) * step;
  return false;
}

function updateDrones(dt) {
  const activeSpeed = currentDroneSpeed();

  for (const d of drones) {
    if (d.vulnTimer > 0) {
      d.vulnTimer = Math.max(0, d.vulnTimer - dt);
    }

    if (d.mode === 'pen') {
      d.bobPhase += dt * 4;
      d.releaseTimer -= dt;
      if (d.releaseTimer <= 0) {
        d.mode = 'exiting';
      }
      continue;
    }

    if (d.mode === 'exiting') {
      const exitX = PEN_EXIT_COL * TILE + TILE / 2;
      const exitY = PEN_EXIT_ROW * TILE + TILE / 2;
      const speed = d.vulnTimer > 0 ? DRONE_VULN_SPEED : activeSpeed * 0.85;
      if (Math.abs(d.x - exitX) > 0.5) {
        moveTowardPoint(d, exitX, d.y, speed, dt);
      } else {
        d.x = exitX;
        if (moveTowardPoint(d, exitX, exitY, speed, dt)) {
          d.mode = 'active';
          d.dx = Math.random() < 0.5 ? -1 : 1;
          d.dy = 0;
        }
      }
      continue;
    }

    if (d.mode === 'entering') {
      const home = tileCenter(d.homeCol, d.homeRow);
      if (Math.abs(d.y - home.y) > 0.5) {
        moveTowardPoint(d, d.x, home.y, DRONE_RETURN_SPEED, dt);
      } else if (moveTowardPoint(d, home.x, home.y, DRONE_RETURN_SPEED, dt)) {
        d.mode = 'pen';
        d.vulnTimer = 0;
        d.releaseTimer = 1.8;
      }
      continue;
    }

    if (d.mode === 'returning') {
      moveDroneAlongGrid(d, DRONE_RETURN_SPEED, dt, true);
      continue;
    }

    const speed = d.vulnTimer > 0 ? DRONE_VULN_SPEED : activeSpeed;
    moveDroneAlongGrid(d, speed, dt, false);
  }
}

function checkDroneCollisions() {
  for (const d of drones) {
    if (d.mode !== 'active') continue;
    const dx = Math.abs(d.x - player.x);
    const wrappedDx = Math.min(dx, W - dx);
    const dy = Math.abs(d.y - player.y);
    if (wrappedDx * wrappedDx + dy * dy < 10 * 10) {
      if (d.vulnTimer > 0) {
        score += 200;
        d.mode = 'returning';
        d.vulnTimer = 0;
        addPopup(d.x, d.y - 6, '+200', '#00f0ff');
        spawnParticles(d.x, d.y, '#1e6cff', 12);
      } else {
        lives -= 1;
        spawnParticles(player.x, player.y, '#00f0ff', 18);
        if (lives <= 0) {
          lives = 0;
          over = true;
        } else {
          phase = 'hit';
          stateTimer = 1.0;
        }
        return;
      }
    }
  }
}

function updateEffects(dt) {
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.y -= 18 * dt;
    p.life -= dt;
    if (p.life <= 0) popups.splice(i, 1);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawMaze(ctx) {
  const pulse = phase === 'clear' && Math.floor(stateTimer * 10) % 2 === 0;
  const wallStroke = pulse ? '#00f0ff' : '#2658ff';
  const wallFill = pulse ? '#122848' : '#080c24';

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = grid[r][c];
      const x = c * TILE;
      const y = r * TILE;

      if (ch === '#') {
        if (r === 0) {
          ctx.fillStyle = '#050712';
          ctx.fillRect(x, y, TILE, TILE);
          if (r + 1 < ROWS && grid[r + 1][c] !== '#') {
            ctx.fillStyle = wallStroke;
            ctx.fillRect(x, y + TILE - 1, TILE, 1);
          }
          continue;
        }

        ctx.fillStyle = wallFill;
        ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);

        ctx.fillStyle = wallStroke;
        if (r > 0 && grid[r - 1][c] !== '#') ctx.fillRect(x, y, TILE, 1.5);
        if (r < ROWS - 1 && grid[r + 1][c] !== '#') ctx.fillRect(x, y + TILE - 1.5, TILE, 1.5);
        if (c > 0 && grid[r][c - 1] !== '#') ctx.fillRect(x, y, 1.5, TILE);
        if (c < COLS - 1 && grid[r][c + 1] !== '#') ctx.fillRect(x + TILE - 1.5, y, 1.5, TILE);
      } else if (ch === '=') {
        ctx.fillStyle = '#ff3ea5';
        ctx.fillRect(x + 1, y + 7, TILE - 2, 2);
      } else if (ch === '.') {
        ctx.fillStyle = '#ffe066';
        ctx.fillRect(x + 7, y + 7, 2, 2);
      } else if (ch === 'O') {
        const beat = 0.5 + 0.5 * Math.sin(elapsed * 7);
        const rad = 3.2 + beat * 1.1;
        ctx.strokeStyle = 'rgba(57, 255, 20, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x + 8, y + 8, rad + 1.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#39ff14';
        ctx.beginPath();
        ctx.arc(x + 8, y + 8, rad, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#d8ffe0';
        ctx.fillRect(x + 7, y + 7, 2, 2);
      }
    }
  }
}

function drawRobot(ctx, x, y, scale, facingDx, facingDy, moving) {
  const s = scale;
  const half = 5 * s;

  // Thruster glow when moving.
  if (moving) {
    const flicker = 0.6 + 0.4 * Math.sin(elapsed * 32);
    ctx.fillStyle = `rgba(0, 240, 255, ${0.45 * flicker})`;
    ctx.fillRect(x - 3 * s, y + half, 6 * s, 2 * s);
  }

  // Antenna stem + glowing tip.
  ctx.strokeStyle = '#7bf6ff';
  ctx.lineWidth = Math.max(1, s);
  ctx.beginPath();
  ctx.moveTo(x, y - half);
  ctx.lineTo(x, y - half - 3 * s);
  ctx.stroke();

  const tipPulse = Math.sin(elapsed * 10) > 0 ? '#ff3ea5' : '#ffffff';
  ctx.fillStyle = tipPulse;
  ctx.fillRect(x - 1 * s, y - half - 4.2 * s, 2 * s, 2 * s);

  // Square cyan body.
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(x - half, y - half, half * 2, half * 2);

  // Inner metallic plate.
  ctx.fillStyle = '#005b73';
  ctx.fillRect(x - half + 1.5 * s, y - half + 1.5 * s, (half - 1.5 * s) * 2, (half - 1.5 * s) * 2);

  // Visor eyes shifted toward facing direction.
  const ex = facingDx * 1.2 * s;
  const ey = facingDy * 1.0 * s;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 2.6 * s + ex, y - 1.6 * s + ey, 1.8 * s, 2.2 * s);
  ctx.fillRect(x + 0.8 * s + ex, y - 1.6 * s + ey, 1.8 * s, 2.2 * s);
}

function drawDrones(ctx) {
  for (const d of drones) {
    const yOff = d.mode === 'pen' ? Math.sin(d.bobPhase) * 1.5 : 0;
    const x = d.x;
    const y = d.y + yOff;
    const r = 6;

    if (d.mode === 'returning' || d.mode === 'entering') {
      ctx.strokeStyle = '#9be8ff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y - r + 1);
      ctx.lineTo(x + r - 1, y);
      ctx.lineTo(x, y + r - 1);
      ctx.lineTo(x - r + 1, y);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 1, y - 1, 2, 2);
      continue;
    }

    let fill = d.color;
    let core = '#14081e';
    if (d.vulnTimer > 0) {
      const flashing = d.vulnTimer <= VULN_FLASH_WINDOW && Math.floor(d.vulnTimer * 8) % 2 === 0;
      fill = flashing ? '#ffffff' : '#1e6cff';
      core = flashing ? '#1e6cff' : '#081b4d';
    }

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.moveTo(x, y - 2.8);
    ctx.lineTo(x + 2.8, y);
    ctx.lineTo(x, y + 2.8);
    ctx.lineTo(x - 2.8, y);
    ctx.closePath();
    ctx.fill();

    // Directional sensor eye.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 1 + d.dx * 1.5, y - 1 + d.dy * 1.5, 2, 2);
  }
}

function drawHud(ctx) {
  ctx.font = 'bold 10px monospace';
  ctx.textBaseline = 'top';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#00f0ff';
  ctx.fillText(`SCORE ${score}`, 4, 3);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff3ea5';
  ctx.fillText(`WAVE ${wave}`, width / 2, 3);

  for (let i = 0; i < lives; i++) {
    const lx = width - 10 - i * 14;
    const ly = 9;
    drawRobot(ctx, lx, ly, 0.55, 0, 0, false);
  }
}

function drawEffects(ctx) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
  }
  ctx.globalAlpha = 1;

  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of popups) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

const game = {
  id: 'maze-munch',
  title: 'MAZE MUNCH',

  init(ctx, w, h) {
    width = w || W;
    height = h || H;
    score = 0;
    lives = START_LIVES;
    wave = 1;
    over = false;
    elapsed = 0;
    stateTimer = 0;
    phase = 'playing';
    popups = [];
    particles = [];
    prevInput = { up: false, down: false, left: false, right: false, a: false, b: false };
    buildGrid();
    resetEntities();
  },

  update(dt, input) {
    const clamped = Math.min(Math.max(Number(dt) || 0, 0), MAX_DT);
    if (over) {
      updateEffects(clamped);
      return;
    }

    elapsed += clamped;
    handleInput(input);
    updateEffects(clamped);

    if (phase === 'hit') {
      stateTimer -= clamped;
      if (stateTimer <= 0) {
        phase = 'playing';
        resetEntities();
      }
      return;
    }

    if (phase === 'clear') {
      stateTimer -= clamped;
      if (stateTimer <= 0) {
        wave += 1;
        phase = 'playing';
        buildGrid();
        resetEntities();
      }
      return;
    }

    updatePlayer(clamped);
    updateDrones(clamped);
    checkDroneCollisions();

    if (!over && phase === 'playing' && orbsRemaining <= 0) {
      phase = 'clear';
      stateTimer = 1.2;
      addPopup(width / 2, height / 2, `WAVE ${wave} CLEAR`, '#39ff14');
    }
  },

  draw(ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    drawMaze(ctx);
    drawDrones(ctx);

    if (phase !== 'hit' || Math.floor(stateTimer * 16) % 2 === 0) {
      if (!over && player) {
        drawRobot(ctx, player.x, player.y, 1, player.facingDx, player.facingDy, player.moving);
      }
    }

    drawEffects(ctx);
    drawHud(ctx);
  },

  get score() {
    return Math.floor(score);
  },

  get over() {
    return over;
  },
};

export default game;
