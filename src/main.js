import './styles.css';
import { loadGames } from './cabinet/games.js';
import { createInputManager } from './cabinet/input.js';
import { createScreenController, drawMenuBackdrop } from './cabinet/screens.js';
import {
  initSupabase,
  isOffline,
  getProfile,
  saveProfile,
  fetchLeaderboard,
  fetchTopScoreByGame,
  submitScore,
  subscribeRealtime,
} from './lib/supabase.js';

// Auto-discover all game modules in src/games/*.js
const gameModules = import.meta.glob('./games/*.js', { eager: true });
const games = loadGames(gameModules);

const W = 320;
const H = 240;

const canvas = document.getElementById('crt-canvas');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

const overlayEl = document.getElementById('crt-overlay');
const marqueeToastEl = document.getElementById('marquee-toast');
const onlineStatusEl = document.getElementById('online-status');
const mobileOnlineEl = document.getElementById('mobile-online-status');
const hsGameTitleEl = document.getElementById('hs-game-title');
const hsListEl = document.getElementById('hs-list');
const hsModeBadgeEl = document.getElementById('hs-mode-badge');

const inputMgr = createInputManager();
inputMgr.bindControls(document);

const screens = createScreenController(overlayEl);

let mode = 'attract'; // 'attract' | 'name' | 'select' | 'playing' | 'gameover'
let selectedIdx = 0;
let attractCycleIdx = 0;
let attractTimer = 0;
let activeGame = null;
let gameStartMs = 0;
let topByGame = {};
let sideLeaderboardRows = [];
let gameOverState = null;
let toastTimer = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function showMarqueeToast(payload) {
  if (!payload || !marqueeToastEl) return;
  const flag = payload.country || '🏆';
  const user = payload.username || 'PLAYER';
  const title = (payload.gameTitle || payload.gameId || 'ARCADE').toUpperCase();
  marqueeToastEl.textContent = `🏆 ${flag} ${user} just took #1 in ${title}!`;
  marqueeToastEl.classList.add('is-visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    marqueeToastEl.classList.remove('is-visible');
  }, 6000);
}

function updateOnlineBadge(count) {
  const offline = isOffline();
  const label = offline
    ? 'OFFLINE MODE'
    : `🟢 ${count} ${count === 1 ? 'player' : 'players'} online`;

  if (onlineStatusEl) {
    onlineStatusEl.textContent = label;
    onlineStatusEl.classList.toggle('is-offline', offline);
  }
  if (mobileOnlineEl) {
    mobileOnlineEl.textContent = offline ? 'OFFLINE' : `🟢 ${count}`;
    mobileOnlineEl.classList.toggle('is-offline', offline);
  }
  if (hsModeBadgeEl) {
    hsModeBadgeEl.textContent = offline ? 'OFFLINE MODE' : 'LIVE GLOBAL';
    hsModeBadgeEl.classList.toggle('is-offline', offline);
  }
}

function renderSideLeaderboard() {
  const game = games[selectedIdx];
  if (hsGameTitleEl) {
    hsGameTitleEl.textContent = game ? game.title : 'HIGH SCORES';
  }
  if (!hsListEl) return;

  if (isOffline()) {
    hsListEl.innerHTML = `<div class="hs-empty">OFFLINE MODE</div>`;
    return;
  }

  if (!sideLeaderboardRows.length) {
    hsListEl.innerHTML = `<div class="hs-empty">NO SCORES YET</div>`;
    return;
  }

  const me = getProfile()?.username;
  hsListEl.innerHTML = sideLeaderboardRows
    .slice(0, 10)
    .map((r, i) => {
      const isMe = me && r.username === me;
      return `
        <div class="hs-row${isMe ? ' is-me' : ''}">
          <span class="hs-rank">${String(i + 1).padStart(2, '0')}</span>
          <span class="hs-user">${escapeHtml(r.country || '🌍')} ${escapeHtml(r.username)}</span>
          <span class="hs-score">${r.best}</span>
        </div>
      `;
    })
    .join('');
}

async function refreshSideLeaderboard() {
  const game = games[selectedIdx];
  if (!game) return;
  const res = await fetchLeaderboard(game.id);
  sideLeaderboardRows = res.rows;
  if (res.rows[0]) {
    topByGame[game.id] = res.rows[0];
  }
  renderSideLeaderboard();
  if (mode === 'select') {
    enterGameSelect(false);
  } else if (mode === 'attract') {
    screens.renderAttract({ games, topByGame, cycleIndex: attractCycleIdx });
  }
}

function enterAttract() {
  if (activeGame) {
    activeGame.cleanup();
    activeGame = null;
  }
  mode = 'attract';
  attractTimer = 0;
  screens.renderAttract({ games, topByGame, cycleIndex: attractCycleIdx });
  inputMgr.clearJustPressed();
}

function nameEntryCallbacks() {
  return {
    canCancel: !!getProfile(),
    onCancel: () => enterGameSelect(true),
    onSave: async ({ username, country }) => {
      screens.setNameEntryStatus({ saving: true }, nameEntryCallbacks());
      const res = await saveProfile({ username, country });
      if (!res.ok) {
        screens.setNameEntryStatus({ error: res.error || 'INVALID NAME', saving: false }, nameEntryCallbacks());
        return;
      }
      updateOnlineBadge(isOffline() ? 0 : Math.max(1, Number(onlineStatusEl?.dataset.count || 1)));
      enterGameSelect(true);
    },
  };
}

function enterNameEntry() {
  mode = 'name';
  screens.initNameEntry(getProfile());
  screens.renderNameEntry(nameEntryCallbacks());
  inputMgr.clearJustPressed();
}

function enterGameSelect(shouldRefresh = true) {
  if (activeGame) {
    activeGame.cleanup();
    activeGame = null;
  }
  mode = 'select';
  screens.renderGameSelect({
    games,
    selectedIdx,
    profile: getProfile(),
    topByGame,
    onPick: (idx) => {
      selectedIdx = idx;
      refreshSideLeaderboard();
      startGame(games[selectedIdx]);
    },
  });
  inputMgr.clearJustPressed();
  if (shouldRefresh) {
    refreshSideLeaderboard();
  }
}

function startGame(game) {
  if (!game) return;
  if (activeGame) activeGame.cleanup();
  activeGame = game;
  mode = 'playing';
  screens.hide();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);
  game.init(ctx, W, H);
  gameStartMs = performance.now();
  inputMgr.clearJustPressed();
}

async function enterGameOver(game, finalScore, durationMs) {
  game.cleanup();
  mode = 'gameover';

  gameOverState = {
    game,
    score: Math.max(0, Math.floor(Number(finalScore) || 0)),
    submitting: !isOffline(),
    offline: isOffline(),
    error: '',
    rank: null,
    isNewRecord: false,
    rows: sideLeaderboardRows,
  };

  const renderGO = () => {
    if (mode !== 'gameover' || !gameOverState) return;
    screens.renderGameOver({
      ...gameOverState,
      username: getProfile()?.username,
      onRetry: () => startGame(gameOverState.game),
      onMenu: () => enterGameSelect(true),
    });
  };

  renderGO();
  inputMgr.clearJustPressed();

  if (isOffline()) return;

  const res = await submitScore({
    gameId: game.id,
    gameTitle: game.title,
    score: gameOverState.score,
    durationMs,
  });

  if (mode !== 'gameover') return;
  gameOverState.submitting = false;
  gameOverState.offline = res.offline;
  gameOverState.error = res.error || '';
  gameOverState.rank = res.rank;
  gameOverState.isNewRecord = res.isNewRecord;
  gameOverState.rows = res.rows;
  sideLeaderboardRows = res.rows;
  if (res.rows[0]) {
    topByGame[game.id] = res.rows[0];
  }
  renderSideLeaderboard();
  renderGO();
}

// Click handler for attract screen "PRESS START" button
overlayEl.addEventListener('click', (e) => {
  if (mode === 'attract' && e.target.closest('[data-action="start-attract"]')) {
    if (getProfile()) {
      enterGameSelect(true);
    } else {
      enterNameEntry();
    }
  }
});

// Main animation loop
let lastFrameTime = performance.now();

function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;
  const timeSec = now / 1000;

  inputMgr.step();

  if (mode === 'playing' && activeGame) {
    if (inputMgr.justPressed('select')) {
      enterGameSelect(true);
    } else {
      activeGame.update(dt, inputMgr.input);
      activeGame.draw(ctx);
      if (activeGame.over) {
        const durationMs = performance.now() - gameStartMs;
        const finishedGame = activeGame;
        const finalScore = finishedGame.score;
        activeGame = null;
        enterGameOver(finishedGame, finalScore, durationMs);
      }
    }
  } else {
    drawMenuBackdrop(ctx, W, H, timeSec);

    if (mode === 'attract') {
      attractTimer += dt;
      if (games.length > 1 && attractTimer >= 3.5) {
        attractTimer = 0;
        attractCycleIdx = (attractCycleIdx + 1) % games.length;
        screens.renderAttract({ games, topByGame, cycleIndex: attractCycleIdx });
      }
      if (inputMgr.justPressed('start') || inputMgr.justPressed('a')) {
        if (getProfile()) {
          enterGameSelect(true);
        } else {
          enterNameEntry();
        }
      }
    } else if (mode === 'name') {
      screens.handleNameEntryInput(inputMgr, nameEntryCallbacks());
    } else if (mode === 'select') {
      if (games.length > 0) {
        if (inputMgr.justPressed('up')) {
          selectedIdx = (selectedIdx - 1 + games.length) % games.length;
          enterGameSelect(true);
        } else if (inputMgr.justPressed('down')) {
          selectedIdx = (selectedIdx + 1) % games.length;
          enterGameSelect(true);
        } else if (inputMgr.justPressed('a') || inputMgr.justPressed('start')) {
          startGame(games[selectedIdx]);
        } else if (inputMgr.justPressed('select')) {
          enterNameEntry();
        } else if (inputMgr.justPressed('b')) {
          enterAttract();
        }
      }
    } else if (mode === 'gameover' && gameOverState) {
      if (inputMgr.justPressed('a') || inputMgr.justPressed('start')) {
        startGame(gameOverState.game);
      } else if (inputMgr.justPressed('b') || inputMgr.justPressed('select')) {
        enterGameSelect(true);
      }
    }
  }

  requestAnimationFrame(loop);
}

async function boot() {
  enterAttract();
  updateOnlineBadge(0);
  renderSideLeaderboard();
  requestAnimationFrame(loop);

  await initSupabase();
  updateOnlineBadge(isOffline() ? 0 : 1);

  if (!isOffline()) {
    const gameIds = games.map((g) => g.id);
    const topRes = await fetchTopScoreByGame(gameIds);
    if (!topRes.offline) {
      topByGame = topRes.byGame;
      if (mode === 'attract') {
        screens.renderAttract({ games, topByGame, cycleIndex: attractCycleIdx });
      }
    }

    await refreshSideLeaderboard();

    subscribeRealtime({
      onScoreInsert: (newScore) => {
        const currentGame = games[selectedIdx];
        if (!newScore || !currentGame || newScore.game === currentGame.id) {
          refreshSideLeaderboard();
        }
        fetchTopScoreByGame(gameIds).then((res) => {
          if (!res.offline) {
            topByGame = res.byGame;
          }
        });
      },
      onPresenceChange: (count) => {
        if (onlineStatusEl) onlineStatusEl.dataset.count = String(count);
        updateOnlineBadge(count);
      },
      onNewRecord: (payload) => {
        showMarqueeToast(payload);
        refreshSideLeaderboard();
      },
    });
  }
}

boot();
