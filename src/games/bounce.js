// BOUNCE — a neon brick-breaker.
// Contract: default export { id, title, width, height, create(canvas, { input }) }.
// `input()` returns { left, right, a } booleans; create() returns { start, stop, reset, getState }.

const W = 480;
const H = 360;
const ROWS = 6;
const COLS = 10;
const BRICK_GAP = 4;
const BRICK_TOP = 48;
const BRICK_H = 14;
const SIDE = 12;
const BRICK_W = (W - SIDE * 2 - BRICK_GAP * (COLS - 1)) / COLS;
const PADDLE_W = 64;
const PADDLE_H = 8;
const PADDLE_Y = H - 28;
const PADDLE_SPEED = 300;
const BALL_R = 4;
const BASE_SPEED = 240;
const MAX_BOUNCE = (60 * Math.PI) / 180;
const START_LIVES = 3;
const STEP = 1 / 120;

function rowColor(row) {
  const t = row / (ROWS - 1);
  const hue = 320 - t * 140; // magenta -> cyan
  return `hsl(${hue}, 100%, 60%)`;
}

function rowPoints(row) {
  return (ROWS - row) * 10;
}

function buildWall() {
  const bricks = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      bricks.push({
        x: SIDE + c * (BRICK_W + BRICK_GAP),
        y: BRICK_TOP + r * (BRICK_H + BRICK_GAP),
        row: r,
        alive: true,
      });
    }
  }
  return bricks;
}

function create(canvas, { input } = {}) {
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  const readInput = input || (() => ({ left: false, right: false, a: false }));

  let state;
  let rafId = null;
  let last = 0;
  let acc = 0;
  let prevA = false;
  let pendingA = false;

  function reset() {
    state = {
      score: 0,
      lives: START_LIVES,
      level: 1,
      speed: BASE_SPEED,
      bricks: buildWall(),
      paddleX: (W - PADDLE_W) / 2,
      ball: { x: 0, y: 0, vx: 0, vy: 0, stuck: true },
      over: false,
    };
    stickBall();
  }

  function stickBall() {
    const b = state.ball;
    b.stuck = true;
    b.vx = 0;
    b.vy = 0;
    b.x = state.paddleX + PADDLE_W / 2;
    b.y = PADDLE_Y - BALL_R;
  }

  function launch() {
    const b = state.ball;
    const angle = (Math.random() - 0.5) * (MAX_BOUNCE / 2);
    b.vx = Math.sin(angle) * state.speed;
    b.vy = -Math.cos(angle) * state.speed;
    b.stuck = false;
  }

  function update(dt, keys, aPressed) {
    if (state.over) {
      if (aPressed) reset();
      return;
    }

    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    state.paddleX = Math.max(0, Math.min(W - PADDLE_W, state.paddleX + dir * PADDLE_SPEED * dt));

    const b = state.ball;
    if (b.stuck) {
      b.x = state.paddleX + PADDLE_W / 2;
      b.y = PADDLE_Y - BALL_R;
      if (aPressed) launch();
      return;
    }

    const px = b.x;
    const py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx); }
    if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx); }
    if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy); }

    if (
      b.vy > 0 &&
      b.y + BALL_R >= PADDLE_Y &&
      py + BALL_R <= PADDLE_Y + 1 &&
      b.x >= state.paddleX - BALL_R &&
      b.x <= state.paddleX + PADDLE_W + BALL_R
    ) {
      const hit = (b.x - (state.paddleX + PADDLE_W / 2)) / (PADDLE_W / 2);
      const angle = Math.max(-1, Math.min(1, hit)) * MAX_BOUNCE;
      b.vx = Math.sin(angle) * state.speed;
      b.vy = -Math.cos(angle) * state.speed;
      b.y = PADDLE_Y - BALL_R;
    }

    for (const brick of state.bricks) {
      if (!brick.alive) continue;
      if (
        b.x + BALL_R < brick.x || b.x - BALL_R > brick.x + BRICK_W ||
        b.y + BALL_R < brick.y || b.y - BALL_R > brick.y + BRICK_H
      ) continue;
      brick.alive = false;
      state.score += rowPoints(brick.row);
      const fromSide = px + BALL_R <= brick.x || px - BALL_R >= brick.x + BRICK_W;
      if (fromSide) b.vx = -b.vx; else b.vy = -b.vy;
      b.x = px;
      b.y = py;
      break;
    }

    if (state.bricks.every((br) => !br.alive)) {
      state.level += 1;
      state.speed *= 1.1;
      state.bricks = buildWall();
      stickBall();
      return;
    }

    if (b.y - BALL_R > H) {
      state.lives -= 1;
      if (state.lives <= 0) {
        state.lives = 0;
        state.over = true;
      } else {
        stickBall();
      }
    }
  }

  function render() {
    ctx.fillStyle = '#07050f';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(120, 80, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 24) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 24) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
    }

    for (const brick of state.bricks) {
      if (!brick.alive) continue;
      const color = rowColor(brick.row);
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.fillStyle = color;
      ctx.fillRect(brick.x, brick.y, BRICK_W, BRICK_H);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(brick.x, brick.y, BRICK_W, 3);
    }

    ctx.shadowColor = '#5ff';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#5ff';
    ctx.fillRect(state.paddleX, PADDLE_Y, PADDLE_W, PADDLE_H);

    const b = state.ball;
    ctx.shadowColor = '#fff';
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.font = 'bold 14px monospace';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#f5f';
    ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${state.score}`, 12, 14);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5';
    ctx.fillText(`WALL ${state.level}`, W / 2, 14);

    ctx.fillStyle = '#5ff';
    for (let i = 0; i < state.lives; i++) {
      const cx = W - 18 - i * 18;
      ctx.beginPath();
      ctx.arc(cx, 21, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (state.over) {
      ctx.fillStyle = 'rgba(7, 5, 15, 0.75)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#f5f';
      ctx.font = 'bold 32px monospace';
      ctx.fillText('GAME OVER', W / 2, H / 2 - 12);
      ctx.fillStyle = '#fff';
      ctx.font = '14px monospace';
      ctx.fillText('PRESS A TO PLAY AGAIN', W / 2, H / 2 + 20);
    } else if (b.stuck) {
      ctx.fillStyle = '#fff';
      ctx.font = '14px monospace';
      ctx.fillText('PRESS A TO LAUNCH', W / 2, H / 2 + 40);
    }
  }

  function frame(t) {
    const elapsed = Math.min(0.1, (t - last) / 1000);
    last = t;
    acc += elapsed;
    const keys = readInput() || {};
    if (keys.a && !prevA) pendingA = true;
    prevA = !!keys.a;
    while (acc >= STEP) {
      update(STEP, keys, pendingA);
      pendingA = false;
      acc -= STEP;
    }
    render();
    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (rafId !== null) return;
    last = performance.now();
    acc = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
  }

  reset();
  render();

  return {
    start,
    stop,
    reset,
    getState: () => ({ score: state.score, lives: state.lives, level: state.level, over: state.over }),
  };
}

export default {
  id: 'bounce',
  title: 'BOUNCE',
  width: W,
  height: H,
  create,
};
