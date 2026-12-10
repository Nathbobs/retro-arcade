import { COUNTRIES, findCountryIndex } from './countries.js';

const CHAR_GRID = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J',
  'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T',
  'U', 'V', 'W', 'X', 'Y', 'Z', '0', '1', '2', '3',
  '4', '5', '6', '7', '8', '9', '_', '-', 'DEL', 'OK',
];
const GRID_COLS = 10;

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function drawMenuBackdrop(ctx, w, h, timeSec) {
  ctx.fillStyle = '#070412';
  ctx.fillRect(0, 0, w, h);

  // Subtle retro perspective grid at bottom
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
  ctx.lineWidth = 1;
  const horizon = h * 0.62;
  const scroll = (timeSec * 18) % 16;

  for (let i = 0; i < 8; i++) {
    const t = (i * 16 + scroll) / (8 * 16);
    const y = Math.floor(horizon + t * t * (h - horizon)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  for (let c = -6; c <= 6; c++) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + c * 14, horizon);
    ctx.lineTo(w / 2 + c * 62, h);
    ctx.stroke();
  }

  // Twinkling pixel stars
  for (let i = 0; i < 28; i++) {
    const sx = ((i * 73 + 19) % (w - 8)) + 4;
    const sy = ((i * 41 + 11) % Math.floor(horizon - 10)) + 4;
    const blink = Math.sin(timeSec * 2.5 + i * 1.7);
    ctx.fillStyle = blink > 0.3 ? 'rgba(255, 255, 255, 0.7)' : 'rgba(130, 210, 255, 0.25)';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.restore();
}

export function createScreenController(overlayEl) {
  let currentMode = null;

  // Name entry state
  const nameState = {
    username: '',
    countryIdx: 0,
    section: 'grid', // 'grid' | 'country'
    gridIdx: 0,
    error: '',
    saving: false,
  };

  function hide() {
    currentMode = 'playing';
    overlayEl.classList.add('is-hidden');
    overlayEl.innerHTML = '';
  }

  function renderAttract({ games, topByGame, cycleIndex }) {
    currentMode = 'attract';
    overlayEl.classList.remove('is-hidden');

    const game = games[cycleIndex % Math.max(games.length, 1)];
    const top = game ? topByGame[game.id] : null;
    const scoreLine = top
      ? `#1 ${escapeHtml(top.country || '🌍')} ${escapeHtml(top.username)} · ${top.best}`
      : 'NO HIGH SCORE YET';

    overlayEl.innerHTML = `
      <div class="crt-screen-view crt-attract">
        <div class="crt-kicker">INSERT COIN · FREE PLAY</div>
        <div class="crt-logo">RETRO<br/>ARCADE</div>
        ${
          game
            ? `
          <div class="crt-attract-card">
            <div class="crt-attract-label">FEATURED GAME</div>
            <div class="crt-attract-title">${escapeHtml(game.title)}</div>
            <div class="crt-attract-tagline">${escapeHtml(game.tagline)}</div>
            <div class="crt-attract-score">${scoreLine}</div>
          </div>
        `
            : `<div class="crt-attract-card"><div class="crt-attract-title">LOADING GAMES...</div></div>`
        }
        <button type="button" class="crt-press-start" data-action="start-attract">PRESS START</button>
        <div class="crt-hint">ARROWS / D-PAD · Z=A · X=B · ENTER=START</div>
      </div>
    `;
  }

  function initNameEntry(existingProfile) {
    nameState.username = existingProfile?.username || '';
    nameState.countryIdx = findCountryIndex(existingProfile?.country);
    nameState.section = 'grid';
    nameState.gridIdx = 0;
    nameState.error = '';
    nameState.saving = false;
  }

  function renderNameEntry({ onSave, onCancel, canCancel }) {
    currentMode = 'name';
    overlayEl.classList.remove('is-hidden');

    const country = COUNTRIES[nameState.countryIdx] || COUNTRIES[0];
    const gridHtml = CHAR_GRID.map((ch, idx) => {
      const active = nameState.section === 'grid' && nameState.gridIdx === idx;
      const special = ch === 'DEL' || ch === 'OK' ? ' is-special' : '';
      return `<button type="button" class="crt-key${special}${active ? ' is-active' : ''}" data-key-idx="${idx}">${ch}</button>`;
    }).join('');

    const optionsHtml = COUNTRIES.map(
      (c, idx) =>
        `<option value="${idx}"${idx === nameState.countryIdx ? ' selected' : ''}>${c.flag} ${c.code} ${c.name}</option>`
    ).join('');

    overlayEl.innerHTML = `
      <div class="crt-screen-view crt-name-entry">
        <div class="crt-header">PLAYER REGISTRATION</div>
        <div class="crt-name-row">
          <input
            type="text"
            class="crt-text-input"
            maxlength="16"
            minlength="2"
            placeholder="NAME (2-16)"
            value="${escapeHtml(nameState.username)}"
            autocomplete="off"
            spellcheck="false"
            aria-label="Username"
          />
          <select class="crt-country-select" aria-label="Country">
            ${optionsHtml}
          </select>
        </div>
        <div class="crt-country-bar${nameState.section === 'country' ? ' is-active' : ''}" data-action="focus-country">
          <span>COUNTRY:</span>
          <span class="crt-country-val">◀ ${country.flag} ${country.code} ▶</span>
        </div>
        <div class="crt-keygrid">${gridHtml}</div>
        <div class="crt-name-footer">
          <span class="crt-error">${escapeHtml(nameState.error || (nameState.saving ? 'SAVING...' : 'D-PAD + A · OR TYPE'))}</span>
          <div class="crt-name-actions">
            ${canCancel ? '<button type="button" class="crt-mini-btn" data-action="cancel-name">B:BACK</button>' : ''}
            <button type="button" class="crt-mini-btn is-primary" data-action="save-name">OK</button>
          </div>
        </div>
      </div>
    `;

    const inputEl = overlayEl.querySelector('.crt-text-input');
    const selectEl = overlayEl.querySelector('.crt-country-select');

    inputEl?.addEventListener('input', (e) => {
      nameState.username = e.target.value.slice(0, 16);
      nameState.error = '';
    });

    inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onSave({ username: nameState.username, country: COUNTRIES[nameState.countryIdx].flag });
      }
    });

    selectEl?.addEventListener('change', (e) => {
      const idx = Number(e.target.value);
      if (!Number.isNaN(idx) && COUNTRIES[idx]) {
        nameState.countryIdx = idx;
        renderNameEntry({ onSave, onCancel, canCancel });
      }
    });

    overlayEl.querySelectorAll('[data-key-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.keyIdx);
        nameState.section = 'grid';
        nameState.gridIdx = idx;
        applyNameGridChar(CHAR_GRID[idx], onSave, onCancel, canCancel);
      });
    });

    overlayEl.querySelector('[data-action="save-name"]')?.addEventListener('click', () => {
      onSave({ username: nameState.username, country: COUNTRIES[nameState.countryIdx].flag });
    });

    overlayEl.querySelector('[data-action="cancel-name"]')?.addEventListener('click', () => {
      if (onCancel) onCancel();
    });
  }

  function applyNameGridChar(ch, onSave, onCancel, canCancel) {
    nameState.error = '';
    if (ch === 'DEL') {
      nameState.username = nameState.username.slice(0, -1);
      renderNameEntry({ onSave, onCancel, canCancel });
    } else if (ch === 'OK') {
      onSave({ username: nameState.username, country: COUNTRIES[nameState.countryIdx].flag });
    } else if (nameState.username.length < 16) {
      nameState.username += ch;
      renderNameEntry({ onSave, onCancel, canCancel });
    }
  }

  function handleNameEntryInput(inputMgr, { onSave, onCancel, canCancel }) {
    if (nameState.saving) return;

    const up = inputMgr.justPressed('up');
    const down = inputMgr.justPressed('down');
    const left = inputMgr.justPressed('left');
    const right = inputMgr.justPressed('right');
    const a = inputMgr.justPressed('a');
    const b = inputMgr.justPressed('b');
    const start = inputMgr.justPressed('start');

    if (start) {
      onSave({ username: nameState.username, country: COUNTRIES[nameState.countryIdx].flag });
      return;
    }

    if (b) {
      if (nameState.username.length > 0) {
        nameState.username = nameState.username.slice(0, -1);
        renderNameEntry({ onSave, onCancel, canCancel });
      } else if (canCancel && onCancel) {
        onCancel();
      }
      return;
    }

    if (nameState.section === 'country') {
      if (left) {
        nameState.countryIdx = (nameState.countryIdx - 1 + COUNTRIES.length) % COUNTRIES.length;
        renderNameEntry({ onSave, onCancel, canCancel });
      } else if (right) {
        nameState.countryIdx = (nameState.countryIdx + 1) % COUNTRIES.length;
        renderNameEntry({ onSave, onCancel, canCancel });
      } else if (down || a) {
        nameState.section = 'grid';
        renderNameEntry({ onSave, onCancel, canCancel });
      }
      return;
    }

    // section === 'grid'
    const row = Math.floor(nameState.gridIdx / GRID_COLS);
    const col = nameState.gridIdx % GRID_COLS;
    const totalRows = Math.ceil(CHAR_GRID.length / GRID_COLS);

    if (up) {
      if (row === 0) {
        nameState.section = 'country';
      } else {
        nameState.gridIdx = (row - 1) * GRID_COLS + col;
      }
      renderNameEntry({ onSave, onCancel, canCancel });
    } else if (down) {
      if (row + 1 < totalRows) {
        nameState.gridIdx = Math.min(CHAR_GRID.length - 1, (row + 1) * GRID_COLS + col);
      } else {
        nameState.section = 'country';
      }
      renderNameEntry({ onSave, onCancel, canCancel });
    } else if (left) {
      nameState.gridIdx = row * GRID_COLS + ((col - 1 + GRID_COLS) % GRID_COLS);
      renderNameEntry({ onSave, onCancel, canCancel });
    } else if (right) {
      nameState.gridIdx = row * GRID_COLS + ((col + 1) % GRID_COLS);
      renderNameEntry({ onSave, onCancel, canCancel });
    } else if (a) {
      applyNameGridChar(CHAR_GRID[nameState.gridIdx], onSave, onCancel, canCancel);
    }
  }

  function setNameEntryStatus({ error = '', saving = false }, callbacks) {
    nameState.error = error;
    nameState.saving = saving;
    if (currentMode === 'name') {
      renderNameEntry(callbacks);
    }
  }

  function renderGameSelect({ games, selectedIdx, profile, topByGame, onPick }) {
    currentMode = 'select';
    overlayEl.classList.remove('is-hidden');

    const playerBadge = profile
      ? `${escapeHtml(profile.country || '🌍')} ${escapeHtml(profile.username)}`
      : 'GUEST';

    const listHtml = games
      .map((g, idx) => {
        const active = idx === selectedIdx;
        const top = topByGame[g.id];
        const hi = top ? `HI ${top.best}` : 'NEW';
        return `
          <button type="button" class="crt-game-item${active ? ' is-selected' : ''}" data-game-idx="${idx}">
            <span class="crt-cursor">${active ? '▶' : ' '}</span>
            <span class="crt-game-meta">
              <span class="crt-game-title">${escapeHtml(g.title)}</span>
              <span class="crt-game-tag">${escapeHtml(g.tagline)}</span>
            </span>
            <span class="crt-game-hi">${hi}</span>
          </button>
        `;
      })
      .join('');

    overlayEl.innerHTML = `
      <div class="crt-screen-view crt-select">
        <div class="crt-select-top">
          <span class="crt-header">SELECT GAME</span>
          <span class="crt-player-pill">${playerBadge}</span>
        </div>
        <div class="crt-game-list">${listHtml}</div>
        <div class="crt-hint">A: PLAY · SEL: PROFILE · B: TITLE</div>
      </div>
    `;

    overlayEl.querySelectorAll('[data-game-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.gameIdx);
        onPick(idx);
      });
    });
  }

  function renderGameOver({
    game,
    score,
    submitting,
    offline,
    error,
    rank,
    isNewRecord,
    rows,
    username,
    onRetry,
    onMenu,
  }) {
    currentMode = 'gameover';
    overlayEl.classList.remove('is-hidden');

    let statusText = '';
    let statusClass = '';
    if (submitting) {
      statusText = 'SUBMITTING SCORE...';
    } else if (offline) {
      statusText = 'OFFLINE MODE · LOCAL ONLY';
      statusClass = ' is-warn';
    } else if (error) {
      statusText = escapeHtml(error.toUpperCase());
      statusClass = ' is-warn';
    } else if (isNewRecord) {
      statusText = '🏆 NEW #1 GLOBAL RECORD!';
      statusClass = ' is-record';
    } else if (rank) {
      statusText = `GLOBAL RANK #${rank}`;
      statusClass = ' is-good';
    } else {
      statusText = 'SCORE SUBMITTED';
      statusClass = ' is-good';
    }

    const rowsHtml =
      rows && rows.length > 0
        ? rows
            .slice(0, 10)
            .map((r, i) => {
              const isMe = username && r.username === username;
              return `
                <div class="crt-lb-row${isMe ? ' is-me' : ''}">
                  <span class="crt-lb-rank">${String(i + 1).padStart(2, '0')}</span>
                  <span class="crt-lb-name">${escapeHtml(r.country || '🌍')} ${escapeHtml(r.username)}</span>
                  <span class="crt-lb-score">${r.best}</span>
                </div>
              `;
            })
            .join('')
        : `<div class="crt-lb-empty">${offline ? 'OFFLINE MODE' : submitting ? 'LOADING TOP 10...' : 'NO SCORES YET'}</div>`;

    overlayEl.innerHTML = `
      <div class="crt-screen-view crt-gameover">
        <div class="crt-go-title">GAME OVER</div>
        <div class="crt-go-summary">
          <span>${escapeHtml(game.title)}</span>
          <span class="crt-go-score">SCORE ${score}</span>
        </div>
        <div class="crt-go-status${statusClass}">${statusText}</div>
        <div class="crt-lb-box">${rowsHtml}</div>
        <div class="crt-go-actions">
          <button type="button" class="crt-mini-btn is-primary" data-action="retry">A: RETRY</button>
          <button type="button" class="crt-mini-btn" data-action="menu">B: MENU</button>
        </div>
      </div>
    `;

    overlayEl.querySelector('[data-action="retry"]')?.addEventListener('click', onRetry);
    overlayEl.querySelector('[data-action="menu"]')?.addEventListener('click', onMenu);
  }

  return {
    hide,
    renderAttract,
    initNameEntry,
    renderNameEntry,
    handleNameEntryInput,
    setNameEntryStatus,
    renderGameSelect,
    renderGameOver,
  };
}
