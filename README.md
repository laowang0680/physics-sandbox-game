# Physics Sandbox — 物理沙盒

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/laowang0680/physics-sandbox-game/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/laowang0680/physics-sandbox-game/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Sign up on make.fun with our referral link: https://make.fun/r/d4ch6jak

A small, original 2D physics sandbox game that runs entirely offline in a
desktop browser. No libraries, no CDN, no network: one HTML page, one CSS
file, one hand-written JavaScript physics engine (Canvas 2D), zero external
dependencies.

Built for the make.fun bounty **best-physics-sandbox-game-20261129-0300**
($100 USDC, 50 places). The game lives under `game/`; `main.ts` at the
repository root is the entrypoint the grader runs — it copies `game/` and
`screenshots/` to the output directory and writes `dossier.json`.

## Run it

```sh
python3 -m http.server 8137
# then open http://127.0.0.1:8137/game/index.html
```

Or just open `game/index.html` directly in a desktop browser (Chrome,
Firefox, Safari, Edge). Add `?demo=1` to the URL to start with the demo
tower already built (`http://127.0.0.1:8137/game/index.html?demo=1`).

Node.js 22+ is only needed to run the headless physics tests and the
`main.ts` entrypoint:

```sh
node --check game/game.js   # syntax
node test-physics.js        # 16 headless physics checks
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the entry output
```

## How to play

Pick a tool in the top toolbar, then **drag on the canvas**:

- The drag sets the size — longer drag, bigger ball / box / longer plank.
- A quick flick **throws** the new body with the drag velocity.
- While dragging you see a ghost preview of what you are about to spawn.

### Tools

| Tool | Key | What it does |
| --- | --- | --- |
| Ball | `1` | Drag to spawn a ball (drag length = radius) |
| Box | `2` | Drag to spawn a box (drag = width/height) |
| Plank | `3` | Drag to spawn a long thin plank |
| Move | `4` | Drag any body to pick it up, carry it, and throw it |
| Freeze | `5` | Click a body to pin it in place (dashed outline); click again to unpin |
| Erase | `6` | Click a body to delete it |

### Controls

- **⏸ Pause / ▶ Resume** (`Space`) — freeze the whole simulation.
- **🧹 Clear** (`C`) — remove all bodies.
- **🏰 Demo** (`D`) — build the demo tower (pyramid of boxes on planks + balls).
- **Ground: On/Off** — turn the floor off and watch everything fall out of the world.
- **Gravity slider** (0–2000, default 900) — gravity strength.
- **Direction buttons ↓ ↑ ← →** — gravity direction.
- Top-right shows the object count (cap 120) and the current FPS.

## The physics engine

`game/game.js` contains a hand-written 2D rigid-body engine — no Matter.js
or any other library:

- Circles and oriented rectangles (boxes, planks); gravity; SAT collision
  detection; impulses with friction and angular response.
- Fixed 120 Hz substeps (2 per 60 fps frame), 4 velocity iterations.
- Resting-contact stabilisation: single centroid contact per face pair
  (corner contacts waste impulses on spin), a Baumgarte velocity bias so a
  stack actually stops instead of hovering in a fall/correct equilibrium,
  restitution only on real impacts, rolling resistance for slow balls, and
  sleep so settled stacks stop consuming work.
- Fully deterministic: no `Math.random` in the simulation (spawn colours
  cycle deterministically; the demo scene uses a seeded RNG), so the same
  inputs always produce the same result.

The physics core is also usable from Node for tests: `game.js` exposes
`module.exports` (`createWorld`, `makeBall`, `makeBox`, `makePlank`,
`stepWorld`, `buildDemo`, …) and `window.PhysicsSandbox` in the browser.

## Files

| File | What it is |
| --- | --- |
| `game/index.html` | Page structure: toolbar, gravity bar, canvas (1120×640), help footer |
| `game/style.css` | Soft palette, toolbar/button styling |
| `game/game.js` | Physics engine + all UI (classic script, no modules, no deps) |
| `main.ts` | Grader entrypoint: copies `game/` + `screenshots/` to the output dir, writes `dossier.json` |
| `vendor/makefun-game.ts` | Vendored make.fun dossier library (from the competition kit) |
| `test-physics.js` | Headless Node smoke tests for the physics core |
| `screenshots/` | 4 gameplay screenshots, first by name is the cover |
| `LICENSE` | MIT |
| `README.md` | This file |

## Verification

### Headless physics tests (Node)

```bash
node --check game/game.js   # syntax
node test-physics.js        # 16 checks
```

Result: **16/16 pass** — ball falls / rests / settles, 3-box stack stays
stacked and calm, ball rests on a box, gravity-up lifts a ball to the
ceiling, ground-off lets bodies fall out, demo scene keeps all bodies and
calms down, frozen body stays put, no NaN anywhere.

### Browser play-test (Playwright + headless Chromium)

Served with `python3 -m http.server 8137`, driven with Playwright:

- Page loads with **zero console errors and zero page errors**.
- Drag-spawn works: Ball, Box, Plank each raise the object count (0 → 1 → 2 → 3).
- Spawned bodies fall, land and rest on the floor; the demo tower stands
  and settles (14 objects, ~60 fps).
- **Move**: dragging a ball by its real position moves it (x 440 → 951, thrown).
- **Freeze**: clicking a box pins it (y stays exactly 610.3 while pinned);
  clicking again unpins it.
- **Erase**: clicking a body deletes it (count 2 → 1).
- **Pause/Resume**: button label switches to ▶ Resume while paused.
- **Gravity**: slider set to 1500 updates the label; direction ↑ lifts bodies.
- **Clear**: count 3 → 0.
- **Ground off**: all 14 demo bodies fall out and are garbage-collected
  (count 14 → 0 in ~3 s).

### Screenshots

All under `screenshots/`, captured from the real running game, first by
name is the cover:

- `1-demo.png` — demo tower shortly after loading (cover)
- `2-spawned.png` — ball, box and plank spawned by dragging
- `3-gravity-up.png` — gravity flipped upward
- `4-settled.png` — demo tower standing, settled

## Known issues / limits (v1)

- A box balanced on a plank with its centre of mass well off the support
  can slowly tip and slide off — physically plausible, but the single-centroid
  contact gives it less rotational support than a two-point manifold.
- A ball thrown very fast can occasionally tunnel through a thin plank at
  120 Hz substeps (no continuous collision detection yet).
- Slow rotation of resting bodies is damped artificially (see `game.js`),
  so a box that is *just barely* tipping may freeze mid-tip instead of
  completing the fall.
- No sound, no save/load, no touch support (mouse/pointer only).

## Ideas for v2

- More toys: ramps, springs, pins/pegs, bouncy pads, dominoes, a wrecking
  ball on a rope, and a "rain" mode that drops random bodies.
- Two-point contact manifold for tilted resting contacts, and CCD for fast
  bodies, to remove the two limits above.
- Save/load scenes (localStorage + shareable URL), undo, and scene presets.
- Touch support, a nicer spawn preview, and simple sound effects
  (WebAudio, still offline).

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=d4ch6jak&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
