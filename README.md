# KONTRA

A browser game about reckless co-op driving in a stylized, night-time Athens.

**Status: milestone 3.** Drifting, nitro and score in the real streets around Syntagma.

Play: <https://antwnakys.github.io/kontra/> (works after the first deployment, see below)

## Controls

| Keyboard | Gamepad | Action |
| --- | --- | --- |
| W / S or up / down | Right / left trigger | Throttle / brake, then reverse |
| A / D or left / right | Left stick | Steer |
| Space | A / Cross | Handbrake |
| Shift | B / Circle or right bumper | Nitro (refills while drifting) |
| R | Start | Back onto the road |
| C | | Camera: behind, inside, photo mode (drag to look around) |
| M | | Sound on / off |
| F1 | | Handling sliders |

A keyboard or gamepad is required for now.

## Tuning the handling

Press F1 while driving and move the sliders; changes apply at once. "Αντιγραφή
ρυθμίσεων" copies all values. Paste them over `defaultCarConfig` in
`src/car/config.ts` to keep them, otherwise they are lost on reload.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer. Node runs the developer
tools; `npm` is its package manager, like `pip` for Python.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints (normally <http://localhost:5173/kontra/>). The page
updates by itself when you save a file.

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Finds type mistakes without running the game |
| `npm test` | Drives the car in a simulation, without a browser |
| `npm run build` | Type check, then creates the final site in `dist/` |
| `npm run preview` | Serves `dist/` exactly as it will be published |
| `npm run build:car` | Rebuilds `public/models/car.glb` from its source. Rarely needed |

## Deployment

1. On GitHub, open **Settings > Pages** and set **Source** to **GitHub Actions**.
   This is needed only once.
2. Push or merge to `main`.

`.github/workflows/deploy.yml` tests and builds every push, and publishes the
ones on `main`. If you rename the repository, change `base` in `vite.config.ts`
to match, otherwise the page will load blank.

## The map

`src/world/athens/map.json` is made from OpenStreetMap data by a Python script
and committed, so nobody needs to run it to play. To refresh it:

```bash
pip install pyarrow shapely
```

```bash
python scripts/fetch-map.py
```

It reads OpenStreetMap through Overture Maps, which offers the same data as
plain files. Add `?map=track` to the address for the flat test track.

## How the code is organised

| Folder | Job |
| --- | --- |
| `src/main.ts` | Starts the game |
| `src/physics/` | Rapier setup and the fixed time step |
| `src/car/` | `config.ts` (handling numbers), `vehicle.ts` (forces), `drift.ts` (rear grip), `nitro.ts`, `model.ts` (looks), `lights.ts`, bolt-on parts |
| `src/game.ts` | Everything that exists while you drive |
| `src/render/` | Tone mapping, bloom, quality levels |
| `src/world/` | Athens (`athens/`), test track, sky, lighting, street furniture |
| `src/camera/` | Chase, cockpit and photo camera |
| `src/input/` | Keyboard and gamepad, smoothed into driver controls |
| `src/effects/` | Tyre smoke and skid marks |
| `src/audio/` | Engine, tyre and nitro sound, generated live |
| `src/score/` | Drift score and combo |
| `src/ui/` | Greek text, HUD, handling sliders, credits |
| `public/models/` | The finished car model |
| `scripts/` | Tools that prepare the car model and the map |
| `tests/` | Automatic checks |

To change how the car feels, start with `src/car/config.ts`.

See [CREDITS.md](CREDITS.md) for libraries and licenses.
