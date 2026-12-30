# Credits

Everything not listed here (buildings, street furniture, traffic, textures,
bolt-on car parts, sounds, music, code) is original and made in code.

## Models

| File | Based on | Author | License |
| --- | --- | --- | --- |
| `public/models/car.glb` | [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept), itself made from a CC0 model by Unity Fan | Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

Changes to the car, made by `scripts/build-car.mjs`: all Khronos logos, the
number plate and some hidden parts removed; new materials and colours; seats
rearranged from a diamond to 2+2; steering wheel moved to the left; body
resized; parts merged, simplified and compressed.

## Map data

`src/world/athens/map.json` contains data © OpenStreetMap contributors,
available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/),
obtained through [Overture Maps](https://overturemaps.org) (release 2026-12-16.0).
It was changed by `scripts/fetch-map.py`: cut to the area around Syntagma,
simplified, and given estimated heights and styles where the source has none.
This file is itself available under the ODbL.

## Libraries

| Library | Used for | License |
| --- | --- | --- |
| [Three.js](https://threejs.org) | 3D graphics | MIT |
| [Rapier](https://rapier.rs) | Physics | Apache-2.0 |
| [supabase-js](https://github.com/supabase/supabase-js) | Playing with friends | MIT |

Every third-party asset added later must be listed here with its author, source
and license.
