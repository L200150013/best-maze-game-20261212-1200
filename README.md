# Labyrinth of Ember — a maze game

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![Rank](https://make.fun/badge/best-maze-game-20261212-1200/L200150013/best-maze-game-20261212-1200/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200)
[![Reward](https://make.fun/badge/best-maze-game-20261212-1200/L200150013/best-maze-game-20261212-1200/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200)

A procedural maze game for the [make.fun](https://make.fun) bounty
**“Make the best maze game”** (`best-maze-game-20261212-1200`, $100, 50 places).

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). No build step, no network, no files to download —
the sound is synthesized with WebAudio.

- **Move** with WASD / arrow keys, or **click a cell** to walk there.
- **Find the glowing EXIT** in each of three descents. Each level is bigger,
  darker, and hungrier for torchlight than the last.
- **Minimap (fog of war):** it starts blank and fills in only where you
  have actually walked. The exit appears on it once you have seen it.
- **Brass key** opens the one locked door blocking the short route.
- **Portals** jump you across the maze. **Torches** refill your lamp.
- **Spike traps** hide in dead ends: stepping on one costs +5 seconds.
  Dead ends telegraph themselves — a red wash and a warning warble.
- **Score:** level clear (400) + speed bonus against par − trap penalties.
  Timer, moves, score, key and torch are always in the HUD.

## Files

| File | Job |
|---|---|
| `game/index.html` | Page, HUD, sidebar, minimap canvas |
| `game/src/maze.js` | Seeded maze generation, doors, keys, portals, traps |
| `game/src/player.js` | Movement, lamp fuel, pickups |
| `game/src/minimap.js` | Fog-of-war minimap |
| `game/src/render.js` | Canvas drawing, palettes, confetti |
| `game/src/game.js` | Levels, timer, score, input, overlays |
| `game/src/audio.js` | WebAudio synth sounds |
| `main.ts` | make.fun hand-in (Node 22, stdlib only) |
| `vendor/makefun-game.ts` | Vendored make.fun library (unchanged) |

## Verify locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`out/dossier.json` is byte-identical across runs; the dossier is under
1.5 MiB and every screenshot under 256 KiB.

## License

MIT — see `LICENSE`.
