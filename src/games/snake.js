const COLS = 16;
const ROWS = 12;
const CELL = 20;
const MAX_DT = 0.05;
const POINTS_PER_FOOD = 10;
const BASE_TICK = 0.18;
const MIN_TICK = 0.06;
const TICK_PER_FOOD = 0.0045;
const TICK_PER_SECOND = 0.0006;
const MAX_QUEUED_TURNS = 2;

const COLORS = {
  bg: '#000000',
  grid: '#0b1a12',
  body: '#2bff88',
  bodyEdge: '#13b85c',
  head: '#b4ffd6',
  food: '#ff3fb4',
  foodCore: '#ffd1ee',
  text: '#5cf3ff',
  dead: '#ff5a5a',
};

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

let snake;
let dir;
let turnQueue;
let food;
let tickTimer;
let elapsed;
let foodEaten;
let score;
let over;
let prevInput;

function isReverse(a, b) {
  return a.x === -b.x && a.y === -b.y;
}

function tickInterval() {
  return Math.max(MIN_TICK, BASE_TICK - foodEaten * TICK_PER_FOOD - elapsed * TICK_PER_SECOND);
}

function spawnFood() {
  const occupied = new Set(snake.map((s) => s.y * COLS + s.x));
  const empty = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    if (!occupied.has(i)) empty.push(i);
  }
  if (empty.length === 0) return null;
  const idx = empty[Math.floor(Math.random() * empty.length)];
  return { x: idx % COLS, y: Math.floor(idx / COLS) };
}

function queueTurn(name) {
  const next = DIRS[name];
  const last = turnQueue.length ? turnQueue[turnQueue.length - 1] : dir;
  if (turnQueue.length >= MAX_QUEUED_TURNS) return;
  if (next === last || isReverse(next, last)) return;
  turnQueue.push(next);
}

function step() {
  if (turnQueue.length) dir = turnQueue.shift();
  const head = snake[0];
  const nx = head.x + dir.x;
  const ny = head.y + dir.y;

  if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
    over = true;
    return;
  }

  const grows = food && nx === food.x && ny === food.y;
  const bodyToCheck = grows ? snake.length : snake.length - 1;
  for (let i = 0; i < bodyToCheck; i++) {
    if (snake[i].x === nx && snake[i].y === ny) {
      over = true;
      return;
    }
  }

  snake.unshift({ x: nx, y: ny });
  if (grows) {
    foodEaten++;
    score += POINTS_PER_FOOD;
    food = spawnFood();
    if (!food) over = true;
  } else {
    snake.pop();
  }
}

function drawSegment(ctx, seg, color, edge, inset) {
  const x = seg.x * CELL + inset;
  const y = seg.y * CELL + inset;
  const s = CELL - inset * 2;
  ctx.fillStyle = edge;
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = color;
  ctx.fillRect(x + 2, y + 2, s - 4, s - 4);
}

export default {
  id: 'snake',
  title: 'SNAKE',

  init(ctx, w, h) {
    const cx = Math.floor(COLS / 2);
    const cy = Math.floor(ROWS / 2);
    snake = [
      { x: cx, y: cy },
      { x: cx - 1, y: cy },
      { x: cx - 2, y: cy },
    ];
    dir = DIRS.right;
    turnQueue = [];
    tickTimer = 0;
    elapsed = 0;
    foodEaten = 0;
    score = 0;
    over = false;
    prevInput = { up: false, down: false, left: false, right: false, a: false, b: false };
    food = spawnFood();
  },

  update(dt, input) {
    dt = Math.min(Math.max(dt, 0), MAX_DT);
    const cur = input || {};
    for (const name of ['up', 'down', 'left', 'right']) {
      if (cur[name] && !prevInput[name]) queueTurn(name);
    }
    prevInput = {
      up: !!cur.up,
      down: !!cur.down,
      left: !!cur.left,
      right: !!cur.right,
      a: !!cur.a,
      b: !!cur.b,
    };

    if (over) return;

    elapsed += dt;
    tickTimer += dt;
    let interval = tickInterval();
    while (tickTimer >= interval && !over) {
      tickTimer -= interval;
      step();
      interval = tickInterval();
    }
  },

  draw(ctx) {
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, COLS * CELL, ROWS * CELL);

    ctx.fillStyle = COLORS.grid;
    for (let y = 1; y < ROWS; y++) {
      for (let x = 1; x < COLS; x++) {
        ctx.fillRect(x * CELL - 1, y * CELL - 1, 2, 2);
      }
    }

    if (food) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 6);
      const fx = food.x * CELL + CELL / 2;
      const fy = food.y * CELL + CELL / 2;
      ctx.save();
      ctx.shadowColor = COLORS.food;
      ctx.shadowBlur = 6 + pulse * 6;
      ctx.fillStyle = COLORS.food;
      ctx.beginPath();
      ctx.arc(fx, fy, 5.5 + pulse * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = COLORS.foodCore;
      ctx.beginPath();
      ctx.arc(fx - 1.5, fy - 1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.shadowColor = COLORS.body;
    ctx.shadowBlur = 8;
    for (let i = snake.length - 1; i >= 1; i--) {
      drawSegment(ctx, snake[i], COLORS.body, COLORS.bodyEdge, 1);
    }
    const headColor = over ? COLORS.dead : COLORS.head;
    ctx.shadowColor = headColor;
    ctx.shadowBlur = 12;
    drawSegment(ctx, snake[0], headColor, over ? COLORS.dead : COLORS.body, 0);
    ctx.restore();

    const h = snake[0];
    const hx = h.x * CELL + CELL / 2;
    const hy = h.y * CELL + CELL / 2;
    const px = -dir.y;
    const py = dir.x;
    ctx.fillStyle = COLORS.bg;
    for (const side of [-1, 1]) {
      ctx.fillRect(hx + dir.x * 3 + px * 4 * side - 1.5, hy + dir.y * 3 + py * 4 * side - 1.5, 3, 3);
    }

    ctx.save();
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.shadowColor = COLORS.text;
    ctx.shadowBlur = 6;
    ctx.fillStyle = COLORS.text;
    ctx.fillText(`SCORE ${score}`, 4, 4);
    ctx.restore();
  },

  get score() {
    return score | 0;
  },

  get over() {
    return over;
  },
};
