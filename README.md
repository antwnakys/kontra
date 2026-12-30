# KONTRA

A browser game about reckless co-op driving in a stylized, night-time Athens.

**Status: milestone 1 plus a detailed car.** One drivable car on a flat test track.

Play: <https://antwnakys.github.io/kontra/> (works after the first deployment, see below)

## Controls

| Key | Action |
| --- | --- |
| W / S or up / down | Throttle / brake, then reverse |
| A / D or left / right | Steer |
| Space | Handbrake |
| R | Back to the start |

A keyboard is required for now.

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

## How the code is organised

| Folder | Job |
| --- | --- |
| `src/main.ts` | Starts everything and runs the game loop |
| `src/physics/` | Rapier setup and the fixed time step |
| `src/car/` | `config.ts` (handling numbers), `vehicle.ts` (forces), `model.ts` (looks), `lights.ts`, bolt-on parts |
| `src/world/` | Test track, lighting and reflections |
| `src/camera/` | Chase camera |
| `src/input/` | Turns key presses into driver controls |
| `src/ui/` | Greek text and speedometer |
| `public/models/` | The finished car model |
| `scripts/` | Tool that prepares the car model |
| `tests/` | Automatic checks |

To change how the car feels, start with `src/car/config.ts`.

See [CREDITS.md](CREDITS.md) for libraries and licenses.
