# KONTRA

A browser game about reckless co-op driving in a stylized, night-time Athens.

Drift through the real streets around Syntagma, alone or with up to three
friends in the same car.

Play: <https://antwnakys.github.io/kontra/> (works after the first deployment, see below)

## Controls

| Keyboard | Gamepad | Action |
| --- | --- | --- |
| W / S or up / down | Right / left trigger | Throttle / brake, then reverse |
| A / D or left / right | Left stick | Steer |
| Space | A / Cross | Handbrake |
| Shift | B / Circle or right bumper | Nitro (refills while drifting) |
| R | Start | Repair and back onto the road |
| N | | Map; click to set a waypoint |
| B / G | | Radio / horn |
| P | | Friends and seats |
| 1 to 6 | | Emotes (with friends) |
| Esc | | Menu |
| C | | Camera: behind, inside, photo mode (drag to look around) |
| M | | Sound on / off |
| F1 | | Handling sliders |

Phones and tablets show touch controls.

## Playing with friends

One player makes a room and sends the invite link. Everybody sits in the same car:

| Seat | Job |
| --- | --- |
| Driver | Drives |
| Co-driver | Map, waypoints, police positions |
| Rear seats | Nitro, radio, horn |

Jobs of empty seats go to the driver. Click a seat in the friends panel to move,
or to ask its owner to swap. If the driver leaves, whoever has been in the car
longest takes the wheel.

This needs a free [Supabase](https://supabase.com) project, set up once:

1. Create a project. No tables are needed.
2. Under **Project Settings > API Keys**, copy the **publishable** key, and copy
   the project URL. Never use a secret or `service_role` key.
3. Under **Realtime > Settings**, check that public access to channels is allowed.
4. On GitHub, open **Settings > Secrets and variables > Actions > Variables** and
   add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
5. Run the workflow again. For your own computer, copy `.env.example` to `.env`
   and fill in the same two values.

Without these the game works solo. To try rooms without Supabase, open two tabs
with `?net=local`; keep both visible, because browsers pause hidden tabs.

Rooms have no password: whoever has the code can join. The driver sends about
20 messages per second, so a full car comes close to the limit of Supabase's
free plan. Check its current limits before inviting many groups at once.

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
| `src/car/` | `config.ts` (handling numbers), `vehicle.ts` (forces), `drift.ts` (rear grip), `nitro.ts`, `model.ts` (looks), `dents.ts`, `appearance.ts`, bolt-on parts |
| `src/game.ts` | Everything that exists while you drive |
| `src/play/` | The rules while driving, the car state everybody sees, the people in the car |
| `src/net/` | Rooms, seats, messages, Supabase connection |
| `src/traffic/`, `src/police/` | Cars that drive themselves |
| `src/render/` | Tone mapping, bloom, quality levels |
| `src/world/` | Athens (`athens/`), test track, sky, lighting, street furniture |
| `src/camera/` | Chase, cockpit and photo camera |
| `src/input/` | Keyboard, gamepad and touch, smoothed into driver controls |
| `src/effects/` | Tyre smoke and skid marks |
| `src/audio/` | Engine, tyres, siren, horn and radio, generated live |
| `src/score/` | Drift, near misses, jumps and combo |
| `src/ui/` | Greek text, HUD, menus, garage, map, handling sliders, credits |
| `public/models/` | The finished car model |
| `scripts/` | Tools that prepare the car model and the map |
| `tests/` | Automatic checks |

To change how the car feels, start with `src/car/config.ts`.

See [CREDITS.md](CREDITS.md) for libraries and licenses.
