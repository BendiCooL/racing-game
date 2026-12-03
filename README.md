[![Best Racing Game](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/BendiCooL/racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/BendiCooL/racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Dustline GP

A top-down 2D circuit racer set on a dusty desert canyon track. Four cars,
three laps, one checkered line — brake early for the hairpin or eat the dirt.

Play it: open `game/index.html` in a desktop browser (or serve `game/` with
any static server). No network, no libraries, no build step.

## How to play

- **Arrows / WASD** — drive (up accelerates, down brakes/reverses, left/right steer)
- **Enter** — start the race (or click the canvas)
- **R** — restart the race
- **M** — toggle sound

The HUD shows the lap counter, speed in km/h, race position, race time, best
lap, and a lap-progress bar. Cross the checkered line after three laps to
finish; the results screen shows your place, total time, and best lap.

## What makes it a race

- **Corners reward braking early**: the hairpin and the S-curves punish late
  braking with a trip onto the dirt, where grip and top speed collapse.
- **Cars play differently**: your dart is the fastest in a straight line,
  Vex's GT holds the road, Mira's arrow is nimble, Bram's hauler is a
  battering ram — and each rival runs its own racing line.
- **The field stays close**: rivals rubber-band gently, so a mistake costs
  you places and a clean lap wins them back.
- **Feel**: hard steering at speed breaks the rear loose — drift smoke, skid
  marks, and a scraping hiss tell you without any sound at all; the
  countdown lights and the engine note make the start feel like a start.

## Structure

- `game/track.js` — the canyon loop (Catmull-Rom centerline, gates, on-track tests)
- `game/car.js` — arcade car physics with drift
- `game/ai.js` — rival drivers on the racing line
- `game/audio.js` — synthesized WebAudio sound (engine, skid, beeps)
- `game/render.js` — Canvas 2D drawing: desert, track, cars, HUD
- `game/main.js` — game loop, states, laps, positions
- `main.ts` — entry program: copies `game/` and `screenshots/` to `/output`
  and writes `/output/dossier.json` via `buildDossier`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

Entry for the [Best Racing Game](https://make.fun/bounty/best-racing-game-20261202-2000)
bounty on make.fun.
