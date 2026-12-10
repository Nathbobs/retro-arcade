import { createClient } from '@supabase/supabase-js';

const STORAGE_KEY = 'retro_arcade_profile';
const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

let client = null;
let offline = !url || !anonKey;
let currentUserId = null;
let currentProfile = loadLocalProfile();
let arcadeChannel = null;
let onlineCount = 0;

if (!offline) {
  try {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  } catch (err) {
    console.warn('Supabase client init failed, falling back to offline mode:', err);
    offline = true;
  }
}

function codePointLength(str) {
  return [...str].length;
}

function sliceCodePoints(str, max) {
  return [...str].slice(0, max).join('');
}

function loadLocalProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.username === 'string') {
      const clean = sliceCodePoints(parsed.username.trim(), 16);
      if (codePointLength(clean) >= 2) {
        return {
          username: clean,
          country: typeof parsed.country === 'string' ? parsed.country : '🌍',
          pendingSync: !!parsed.pendingSync,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveLocalProfile(profile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function isOffline() {
  return offline;
}

export function getProfile() {
  return currentProfile;
}

export function getOnlineCount() {
  return onlineCount;
}

export async function initSupabase() {
  if (offline || !client) {
    return { offline: true, userId: null, profile: currentProfile };
  }

  try {
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    if (sessionErr) throw sessionErr;

    let session = sessionData?.session;
    if (!session) {
      const { data: anonData, error: anonErr } = await client.auth.signInAnonymously();
      if (anonErr) throw anonErr;
      session = anonData?.session;
    }

    currentUserId = session?.user?.id || null;

    if (currentUserId) {
      const { data: dbProfile, error: profErr } = await client
        .from('profiles')
        .select('username, country')
        .eq('id', currentUserId)
        .maybeSingle();

      if (!profErr && currentProfile?.pendingSync) {
        const { error: syncErr } = await client
          .from('profiles')
          .upsert(
            { id: currentUserId, username: currentProfile.username, country: currentProfile.country },
            { onConflict: 'id' }
          );
        if (!syncErr) {
          currentProfile = {
            username: currentProfile.username,
            country: currentProfile.country,
            pendingSync: false,
          };
          saveLocalProfile(currentProfile);
        } else if (syncErr.code === '23505' || syncErr.code === '23514') {
          currentProfile = dbProfile
            ? { username: dbProfile.username, country: dbProfile.country || '🌍', pendingSync: false }
            : null;
          if (currentProfile) saveLocalProfile(currentProfile);
        }
      } else if (!profErr && dbProfile) {
        currentProfile = {
          username: dbProfile.username,
          country: dbProfile.country || '🌍',
          pendingSync: false,
        };
        saveLocalProfile(currentProfile);
      } else if (!profErr && !dbProfile && currentProfile) {
        // Re-sync locally saved profile if this anonymous session doesn't have one yet
        const { error: upsertErr } = await client
          .from('profiles')
          .upsert({ id: currentUserId, username: currentProfile.username, country: currentProfile.country });
        if (upsertErr && (upsertErr.code === '23505' || upsertErr.code === '23514')) {
          // Local name is taken or invalid; prompt name entry
          currentProfile = null;
        }
      }
    }

    return { offline: false, userId: currentUserId, profile: currentProfile };
  } catch (err) {
    console.warn('Supabase init failed, switching to OFFLINE MODE:', err);
    offline = true;
    return { offline: true, userId: null, profile: currentProfile };
  }
}

export async function saveProfile({ username, country }) {
  const cleanName = sliceCodePoints(String(username || '').trim(), 16);
  const cleanCountry = String(country || '🌍').trim();
  const charLen = codePointLength(cleanName);

  if (charLen < 2 || charLen > 16) {
    return { ok: false, error: '2-16 CHARS REQ' };
  }

  const offlineProfile = { username: cleanName, country: cleanCountry, pendingSync: true };
  const syncedProfile = { username: cleanName, country: cleanCountry, pendingSync: false };

  if (offline || !client || !currentUserId) {
    currentProfile = offlineProfile;
    saveLocalProfile(offlineProfile);
    return { ok: true, offline: true, profile: currentProfile };
  }

  try {
    const { error } = await client
      .from('profiles')
      .upsert(
        { id: currentUserId, username: cleanName, country: cleanCountry },
        { onConflict: 'id' }
      );

    if (error) {
      if (error.code === '23505' || /unique/i.test(error.message || '')) {
        return { ok: false, error: 'NAME TAKEN' };
      }
      if (error.code === '23514' || /check constraint/i.test(error.message || '')) {
        return { ok: false, error: '2-16 CHARS REQ' };
      }
      console.warn('Profile upsert error, saving locally:', error);
      offline = true;
      currentProfile = offlineProfile;
      saveLocalProfile(offlineProfile);
      return { ok: true, offline: true, profile: currentProfile };
    }

    currentProfile = syncedProfile;
    saveLocalProfile(syncedProfile);
    return { ok: true, offline: false, profile: currentProfile };
  } catch (err) {
    console.warn('Profile save failed, continuing offline:', err);
    offline = true;
    currentProfile = offlineProfile;
    saveLocalProfile(offlineProfile);
    return { ok: true, offline: true, profile: currentProfile };
  }
}

export async function fetchLeaderboard(gameId) {
  if (offline || !client) {
    return { rows: [], offline: true };
  }

  try {
    const { data, error } = await client
      .from('leaderboard')
      .select('game, username, country, best')
      .eq('game', gameId)
      .order('best', { ascending: false })
      .limit(10);

    if (error) throw error;
    return { rows: data || [], offline: false };
  } catch (err) {
    console.warn('Leaderboard fetch failed:', err);
    return { rows: [], offline: true };
  }
}

export async function fetchTopScoreByGame(gameIds = []) {
  if (offline || !client) {
    return { byGame: {}, offline: true };
  }

  try {
    const ids = Array.isArray(gameIds) ? gameIds.filter(Boolean) : [];
    if (ids.length === 0) {
      return { byGame: {}, offline: false };
    }

    const results = await Promise.all(
      ids.map((id) =>
        client
          .from('leaderboard')
          .select('game, username, country, best')
          .eq('game', id)
          .order('best', { ascending: false })
          .limit(1)
          .maybeSingle()
      )
    );

    const byGame = {};
    for (const { data, error } of results) {
      if (error) throw error;
      if (data) {
        byGame[data.game] = data;
      }
    }
    return { byGame, offline: false };
  } catch (err) {
    console.warn('Top scores fetch failed:', err);
    return { byGame: {}, offline: true };
  }
}

export async function submitScore({ gameId, gameTitle, score, durationMs }) {
  const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
  const cleanDuration = Math.max(100, Math.floor(Number(durationMs) || 1000));

  if (offline || !client || !currentUserId) {
    return { ok: false, offline: true, rows: [], rank: null, isNewRecord: false };
  }

  try {
    // Capture previous #1 before submitting
    const before = await fetchLeaderboard(gameId);
    const prevTop = before.rows.length > 0 ? before.rows[0].best : null;

    const { error: rpcErr } = await client.rpc('submit_score', {
      p_game: gameId,
      p_score: cleanScore,
      p_duration_ms: cleanDuration,
    });

    if (rpcErr) {
      console.warn('submit_score RPC rejected or failed:', rpcErr);
      const afterErr = await fetchLeaderboard(gameId);
      return {
        ok: false,
        offline: afterErr.offline,
        error: rpcErr.message || 'SCORE REJECTED',
        rows: afterErr.rows,
        rank: findRank(afterErr.rows, currentProfile?.username),
        isNewRecord: false,
      };
    }

    const after = await fetchLeaderboard(gameId);
    const rows = after.rows;
    const rank = findRank(rows, currentProfile?.username);

    const becameNumberOne =
      cleanScore > 0 &&
      rank === 1 &&
      rows[0] &&
      rows[0].best === cleanScore &&
      (prevTop === null || cleanScore > prevTop);

    if (becameNumberOne && arcadeChannel && currentProfile) {
      arcadeChannel.send({
        type: 'broadcast',
        event: 'new_record',
        payload: {
          gameId,
          gameTitle: gameTitle || gameId.toUpperCase(),
          username: currentProfile.username,
          country: currentProfile.country || '🌍',
          score: cleanScore,
        },
      });
    }

    return {
      ok: true,
      offline: false,
      rows,
      rank,
      isNewRecord: becameNumberOne,
    };
  } catch (err) {
    console.warn('submitScore failed:', err);
    return { ok: false, offline: true, rows: [], rank: null, isNewRecord: false };
  }
}

function findRank(rows, username) {
  if (!username || !Array.isArray(rows)) return null;
  const idx = rows.findIndex((r) => r.username === username);
  return idx >= 0 ? idx + 1 : null;
}

export function subscribeRealtime({ onScoreInsert, onPresenceChange, onNewRecord } = {}) {
  if (offline || !client) {
    return () => {};
  }

  if (arcadeChannel) {
    client.removeChannel(arcadeChannel);
    arcadeChannel = null;
  }

  const presenceKey = currentUserId || `guest-${Math.random().toString(36).slice(2, 10)}`;

  arcadeChannel = client.channel('arcade', {
    config: {
      presence: { key: presenceKey },
      broadcast: { self: true },
    },
  });

  arcadeChannel
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'scores' },
      (payload) => {
        if (onScoreInsert) onScoreInsert(payload?.new || null);
      }
    )
    .on('presence', { event: 'sync' }, () => {
      const state = arcadeChannel.presenceState();
      onlineCount = Object.keys(state).length;
      if (onPresenceChange) onPresenceChange(onlineCount);
    })
    .on('broadcast', { event: 'new_record' }, async ({ payload }) => {
      if (!payload || !onNewRecord || !payload.gameId || !payload.username) return;
      const reportedScore = Number(payload.score) || 0;
      if (reportedScore <= 0) return;

      const { data: topRow, error } = await client
        .from('leaderboard')
        .select('game, username, country, best')
        .eq('game', String(payload.gameId))
        .order('best', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (
        error ||
        !topRow ||
        topRow.username !== payload.username ||
        topRow.best < reportedScore
      ) {
        return;
      }

      onNewRecord({
        gameId: topRow.game,
        gameTitle: payload.gameTitle || topRow.game.toUpperCase(),
        username: topRow.username,
        country: topRow.country || '🌍',
        score: topRow.best,
      });
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        try {
          await arcadeChannel.track({
            online_at: new Date().toISOString(),
            user: currentProfile?.username || 'player',
          });
        } catch (err) {
          console.warn('Presence track failed:', err);
        }
      }
    });

  return () => {
    if (arcadeChannel && client) {
      client.removeChannel(arcadeChannel);
      arcadeChannel = null;
    }
  };
}
