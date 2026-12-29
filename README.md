# Biosphère 3D

A 3D voxel ecosystem simulator inspired by cellular automata and artificial life. Prepare a cubic world, run the simulation, watch populations emerge and collapse, and tweak the rules. There is no win or lose condition — the interest is finding balances and observing emergent behaviour.

**Status:** early prototype (milestones M0–M3 in progress). Offline desktop app for Windows first; Linux and macOS planned.

## Features

- **3D voxel grid** rendered with WebGPU (ray marching / DDA), no Three.js or similar engine
- **Lighting:** sun and moon following the day/night cycle, cast shadows, ambient occlusion, translucent water with waves and reflections. Render shaders are written in TypeScript with [TypeGPU](https://docs.swmansion.com/TypeGPU/)
- **Cell types:** empty, plant, nutrient, herbivore, carnivore (passive for now), obstacle
- **Natural terrain:** continuous relief, a lake with sloping banks and islands
- **Rooted plants** that spread along the ground and push roots into the top of the soil
- **Herbivores** with energy, movement, eating, reproduction, and death
- **Plants as biomass:** eating reduces plant energy; the plant disappears only when fully consumed
- **Nutrient lifecycle:** uneaten nutrients age and turn into new plants after 10 ticks
- **Orbital camera**, axis cut planes, and per-type visibility filters
- **Playback:** play / pause / step, adjustable tick rate
- Standalone **Electron** app (WebGPU via Chromium)

## Requirements

- A GPU with **WebGPU** support (recent Chrome/Electron is enough)
- Recommended: discrete GPU with ~8 GB VRAM for larger grids
- **Node.js** 20+ (for development)

## Game modes (S0)

On launch, pick a mode:

1. **Nouvelle partie** — gardener campaign (quests/score come in later milestones)
2. **Bac à sable** — full rule tweaking, free interventions
3. **Terrarium** — autonomous vivarium, observation only

Dev roadmap: [`docs/DEV-ROADMAP.md`](docs/DEV-ROADMAP.md)

## Quick start

```bash
npm install
npm run dev
```

Other scripts:

| Command | Description |
|---------|-------------|
| `npm run dev` | Development mode (Electron + hot reload) |
| `npm run build` | Typecheck + production build |
| `npm start` | Preview the production build |
| `npm test` | Run Vitest unit tests |
| `npm run dist` | Build and package a Windows installer |

## Controls

| Input | Action |
|-------|--------|
| Mouse drag | Orbit camera |
| Scroll | Zoom |
| Cut X / Y / Z sliders | Slice the cube along each axis |
| Type checkboxes | Show / hide plants, nutrients, herbivores, carnivores, obstacles |
| Qualité | Render resolution: fast (0.5×), normal (1×), fine (1.5×) |
| **Play / Pause** | Start or stop the simulation |
| **Step** | Advance one tick |
| Speed slider | Ticks per second |
| **Space** | Toggle play / pause |
| Organismes slider | Approximate number of organisms at start (applies immediately before the first tick) |
| **Relancer le monde** | Regenerate the starting world |

## Cell types

| Type | Colour | Behaviour |
|------|--------|-----------|
| Empty | transparent | Can be occupied |
| Plant | green | Grows into empty neighbours; has biomass energy depleted by grazing |
| Nutrient | brown | Left after death; if uneaten for 10 ticks → becomes a plant |
| Herbivore | blue | Moves, eats plants/nutrients, reproduces, dies when energy hits 0 |
| Carnivore | red | Present in the world; rules not implemented yet |
| Obstacle | grey | Static; blocks growth and movement |

## Simulation rules (current)

One **tick** updates the whole grid. Every cell also has a medium: soil, water or air.

### Terrain

- Soil is solid: animals and nutrients stay on top of it, only plant roots can enter it.
- Animals walk on the ground surface (climbing one step up or down) or swim in water.
- Anything left without support in the air falls.

### Plants

- A stem needs ground or another stem below it; it spreads sideways along the slope (0.6% chance per tick and per side by default).
- Stems are limited in height ("Hauteur max", 8 cells). Water plants stay under water.
- Roots grow down from a plant, up to "Racines" cells deep (3 by default, 0 = surface only). They cannot be eaten and let the plant regrow, but wither once the plant above is gone.
- A stem cut at its base turns into nutrients.
- New plants start with biomass energy **10**.
- When a herbivore eats a plant, the plant loses **2** energy per bite; the herbivore gains **4**.
- Multiple herbivores can bite the same plant in one tick.
- At energy 0 the plant disappears (cell becomes empty).

### Herbivores

| Parameter | Value |
|-----------|--------|
| Energy at birth | 10 |
| Max energy | 31 |
| Cost | −1 every 4 ticks |
| Gain from plant (per bite) | +4 |
| Gain from nutrient | +3 |
| Reproduction threshold | 20 |

- Prefer eating if food is within reach (same step, one up or one down); otherwise move to a random empty neighbour.
- At energy ≥ 20 with an empty neighbour: split energy with offspring.
- At energy 0: become a nutrient; neighbouring empty cells may also receive nutrients.

### Nutrients

- Created on herbivore death (and at world init).
- Consumed in one bite (+3 energy to the herbivore).
- If not eaten for **10 ticks**, become a new plant (biomass 10).

### Ecology feedback

Overpopulation → overgrazing → plants depleted → herbivores starve → nutrients → plants regrow → cycle can restart.

### Carnivores

- Eat a herbivore within reach (one prey feeds a single hunter), otherwise wander; reproduce at energy ≥ 26.
- Below energy 8 with no prey, they turn into herbivores.

## Tech stack

| Layer | Choice |
|-------|--------|
| Language | TypeScript (compiled with `tsover`, a TypeScript fork that types vector operators in shaders) + WGSL |
| Simulation | WebGPU compute shaders (WGSL) |
| Render | WebGPU ray marching, shaders in TypeScript via TypeGPU |
| UI | Plain HTML / CSS (no framework yet) |
| Build | electron-vite, Vite |
| Desktop shell | Electron + electron-builder |
| Tests | Vitest |

Electron ships its own Chromium so WebGPU behaviour is more consistent across machines than relying on the system browser.

## Project layout

```
src/
  main/          Electron main process
  preload/       Context bridge (sandbox, no Node in the renderer)
  renderer/src/
    gpu/         Device init
    sim/         Grid, cells, simulation orchestration, stats
    render/      Camera, day/night lighting, renderer
      shaders/   Render shaders (TypeGPU): bricks, trace, shading, post
    ui/          Controls, panel, playback
    main.ts      Entry point
  shaders/       WGSL (init, tick)
docs/gdd/        Game design document (French)
```

- Grid: `N³` storage buffer, one `u32` per cell  
  - bits 0–2: type  
  - bits 3–7: energy (or nutrient age)  
- Index: `x + y*N + z*N*N`

## Roadmap

| Milestone | Content | Success criterion |
|-----------|---------|-------------------|
| M0 | Vite, Electron, WebGPU | Standalone window uses the GPU |
| M1 | Grid, camera, ray marching | Navigable random 128³ cube |
| M2 | Plants & obstacles | Growth respects obstacles |
| M3 | Herbivores & nutrients | Eat / birth / death cycle works |
| M4 | Carnivores | Three populations coexist over ~5 000 ticks |
| M5 | UI, graphs, save/load | Reloaded world matches exactly |
| M6 | Optimisation & packaging | Measured targets, installers |

**In progress:** M2 complete; M3 largely implemented (herbivores + nutrient→plant). Carnivores still passive.

Later ideas (open): long-range food sensing, heritable mutations, Margolus neighbourhood for conflict-free movement, chunked inactive regions, larger grids (up to ~1000³ experimental).

## Performance targets (aspirational)

| Cube size | Display | Simulation |
|-----------|---------|------------|
| 128³ | 60 FPS | 30 ticks/s |
| 256³ | 60 FPS | 10 ticks/s |
| 1000³ | 30 FPS | experimental |

## Design notes

- Each compute invocation writes only its own cell → no write conflicts.
- A tick is three passes: carnivores then herbivores record an intent, then every cell resolves its next state. One winner per destination cell, so no animal is lost or duplicated.
- Movement and reproduction are pure functions of the current state so empty cells can accept incoming animals deterministically.
- Simulation and rendering run at independent rates.
- Full design document (French): [`docs/gdd/GDD - Biosphère 3D.md`](docs/gdd/GDD%20-%20Biosphère%203D.md)

## License

Private / unlicensed for now (`"private": true` in `package.json`). Add a license when you are ready to share.
