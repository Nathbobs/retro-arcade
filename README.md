# RETRO ARCADE

A full-screen browser arcade cabinet shell powered by Vite, vanilla JavaScript, and Supabase. The entire viewport is rendered as an illuminated retro arcade machine with a 320×240 CRT display, tactile on-screen controls (plus keyboard and Gamepad API support), responsive handheld mobile-landscape mode, and live global leaderboards.

**Live Demo:** _Coming soon (add deployment URL here)_

## Games

All five games are auto-discovered from `src/games/*.js` — inspired by arcade classics; all characters, names and art are original:

- **Bounce** — brick breaker
- **Snake** — classic snake
- **Maze Munch** — classic maze chase
- **Star Defender** — alien invasion shooter
- **Jungle Commando** — run & gun

## Controls

| Action | Keyboard | On-Screen / Gamepad |
| --- | --- | --- |
| Move / Navigate | Arrow keys | D-pad / Left stick |
| Button A (Confirm / Action) | `Z` | Red **A** button / Gamepad button 0 |
| Button B (Back / Secondary) | `X` | Blue **B** button / Gamepad button 1–2 |
| Start | `Enter` | **START** button / Gamepad Start |
| Select (Profile / Exit game) | `Shift` / `Esc` | **SELECT** button / Gamepad Select |

## Supabase Features Used

- **Anonymous Auth** — automatically signs visitors in anonymously (`supabase.auth.signInAnonymously()`) and links their player profile (`username` + country flag).
- **Postgres + Row Level Security (RLS)** — `profiles` and `scores` tables with public read access and per-user profile write policies, plus a `leaderboard` view aggregating each player's best score per game. See [`supabase/schema.sql`](supabase/schema.sql).
- **RPC Function for Score Validation** — `submit_score(p_game, p_score, p_duration_ms)` (`SECURITY DEFINER`) validates score rate against elapsed game duration before inserting into `scores`.
- **Realtime Postgres Changes** — subscribes to `INSERT` events on `public.scores` to update the cabinet's LED high-score panel live.
- **Realtime Presence** — tracks active players on channel `arcade` and displays the live `"🟢 N players online"` count.
- **Realtime Broadcast** — broadcasts new #1 global records on channel `arcade` so every connected cabinet displays a marquee toast (`"🏆 <flag> <username> just took #1 in <TITLE>!"`).

If Supabase environment variables are omitted or unreachable, the cabinet gracefully falls back to **OFFLINE MODE** so all games remain playable.

## Run Locally

```bash
npm install
cp .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```
