# Sunset Apex Circuit — Top-Down Racing

[![Bounty $100](https://img.shields.io/badge/bounty-%24100-brightgreen)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![make.fun](https://img.shields.io/badge/made%20for-make.fun-blue)](https://make.fun)
[![Play now](https://img.shields.io/badge/play-open%20index.html-orange)](https://make.fun/bounty/best-racing-game-20261202-2000)

Entry for the make.fun bounty **[best-racing-game-20261202-2000](https://make.fun/bounty/best-racing-game-20261202-2000)** — build the best racing game. $100 prize pool shared by the top 50 entries.

## The game

**Sunset Apex Circuit** is an original top-down 2D racing game, written from scratch in vanilla HTML5 canvas + JavaScript. No libraries, no CDN, no network requests — open `index.html` in any desktop browser and it just runs.

Race **3 laps** around a 15-corner closed circuit (hairpins, S-curves, a fast main straight). Beat your best lap time.

## Features

- Closed circuit with real corners — hairpin, S-curves, fast sweepers (not a plain oval)
- Car physics: acceleration, braking/reverse, speed-sensitive steering, off-track slowdown on grass, soft barrier past the runoff
- Lap counter (3 laps) with checkpoint validation — cutting the track does not count
- Live speed readout (km/h) with speed bar, race timer, best-lap tracking, lap times table
- Finish line that matters: checkered start/finish line, lap banners, results screen with per-lap times
- Minimap with live car position and start-line marker
- Drift effects: skid marks, tyre smoke, dust on grass
- Start screen with full track overview, countdown, pause, restart
- Keyboard (Arrows / WASD) + mouse steering (hold mouse to steer toward the cursor)

## Controls

| Input | Action |
|---|---|
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Hold mouse | Steer toward cursor |
| R | Restart race |
| P / Esc | Pause |
| Enter | Start / race again |

## Run it

Just open `index.html` in a desktop browser. No build step, no server, no internet needed.

## Files

- `index.html` — page + canvas shell
- `game.js` — the whole game: track generation, physics, rendering, HUD
- `screenshots/` — track overview, gameplay with full HUD, finish screen
- `dossier.json` — entry dossier for the make.fun submission kit
