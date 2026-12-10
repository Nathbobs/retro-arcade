const TAGLINES = {
  bounce: 'brick breaker',
  snake: 'classic snake',
  'maze-munch': 'classic maze chase',
  'star-defender': 'alien invasion shooter',
  'jungle-commando': 'run & gun',
};

const PREFERRED_ORDER = [
  'bounce',
  'snake',
  'maze-munch',
  'star-defender',
  'jungle-commando',
];

function wrapCreateContract(mod) {
  const offscreen = document.createElement('canvas');
  offscreen.width = mod.width || 480;
  offscreen.height = mod.height || 360;

  let instance = null;
  let latestInput = { up: false, down: false, left: false, right: false, a: false, b: false };
  let targetW = 320;
  let targetH = 240;

  return {
    id: mod.id,
    title: mod.title || mod.id.toUpperCase(),
    tagline: TAGLINES[mod.id] || 'arcade classic',
    init(ctx, w, h) {
      targetW = w || 320;
      targetH = h || 240;
      if (instance && typeof instance.stop === 'function') {
        instance.stop();
      }
      latestInput = { up: false, down: false, left: false, right: false, a: false, b: false };
      instance = mod.create(offscreen, { input: () => latestInput });
      if (instance && typeof instance.start === 'function') {
        instance.start();
      }
    },
    update(_dt, input) {
      latestInput = {
        up: !!input.up,
        down: !!input.down,
        left: !!input.left,
        right: !!input.right,
        a: !!input.a,
        b: !!input.b,
      };
      if (instance && instance.getState && instance.getState().over) {
        instance.stop();
      }
    },
    draw(ctx) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offscreen, 0, 0, targetW, targetH);
      ctx.restore();
    },
    cleanup() {
      if (instance && typeof instance.stop === 'function') {
        instance.stop();
      }
    },
    get score() {
      return instance && instance.getState ? instance.getState().score : 0;
    },
    get over() {
      return instance && instance.getState ? !!instance.getState().over : false;
    },
  };
}

function wrapStandardContract(mod) {
  return {
    id: mod.id,
    title: mod.title || mod.id.toUpperCase(),
    tagline: TAGLINES[mod.id] || 'arcade classic',
    init(ctx, w, h) {
      mod.init(ctx, w, h);
    },
    update(dt, input) {
      mod.update(dt, input);
    },
    draw(ctx) {
      mod.draw(ctx);
    },
    cleanup() {},
    get score() {
      return Number(mod.score) || 0;
    },
    get over() {
      return !!mod.over;
    },
  };
}

export function loadGames(globModules) {
  const games = [];

  for (const [path, modExport] of Object.entries(globModules || {})) {
    const mod = modExport?.default;
    if (!mod || !mod.id) {
      console.warn(`Skipping invalid game module at ${path}`);
      continue;
    }

    if (typeof mod.init === 'function' && typeof mod.update === 'function' && typeof mod.draw === 'function') {
      games.push(wrapStandardContract(mod));
    } else if (typeof mod.create === 'function') {
      games.push(wrapCreateContract(mod));
    } else {
      console.warn(`Unsupported game contract in ${path}`);
    }
  }

  games.sort((a, b) => {
    const ia = PREFERRED_ORDER.indexOf(a.id);
    const ib = PREFERRED_ORDER.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.id.localeCompare(b.id);
  });

  return games;
}
