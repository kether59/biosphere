# Biosphère 3D

A 3D voxel ecosystem simulator inspired by cellular automata and artificial life. Prepare a cubic world, run the simulation, watch populations emerge and collapse, and tweak the rules. There is no win or lose condition — the interest is finding balances and observing emergent behaviour.

**Status:** early prototype (milestones M0–M3 in progress). Offline desktop app for Windows first; Linux and macOS planned.

## Features

- **3D voxel grid** rendered with WebGPU (ray marching / DDA), no Three.js or similar engine
- **Lighting:** sun and moon following the day/night cycle, cast shadows, ambient occlusion, translucent water with waves and reflections. Render shaders are written in TypeScript with [TypeGPU](https://docs.swmansion.com/TypeGPU/)
- **Cell types:** empty, plant, nutrient, herbivore, omnivore, carnivore, burrower
- **Lifelike organisms:** hares, foxes and boars on land, fish in the lake, leafy plants swaying in the wind. Moves are spread between ticks, with walking, turning and feeding motion. One entry per species in `render/shaders/species.ts`
- **Natural terrain:** continuous relief, a lake with sloping banks and islands
- **Rooted plants** that spread along the ground and push roots into the top of the soil
- **Life stages:** young, adult, old, then death, for plants and animals
- **Food chain:** herbivores flee, omnivores scavenge, carnivores hunt; animals see around them and need a partner to reproduce
- **Life underground:** moles dig galleries, gnaw on roots and get dug up by hunters
- **Groups:** herds, shoals and packs that stay together, watch for hunters and hunt as a team
- **Evolution:** eyesight, wariness, herd instinct and speed are inherited with small mutations
- **Plants as biomass:** eating reduces plant energy; the plant disappears only when fully consumed
- **Nutrient lifecycle:** dead matter feeds omnivores, fertilises plants, then decays
- **Orbital camera**, axis cut planes, and per-type visibility filters
- **Playback:** play / pause / step, adjustable tick rate
- Standalone **Electron** app (WebGPU via Chromium)

## Requirements

- A GPU with **WebGPU** support (recent Chrome/Electron is enough)
- Recommended: discrete GPU with ~8 GB VRAM for larger grids
- **Node.js** 20+ (for development)

## Game modes (S0)

On launch, pick a mode:

1. **Nouvelle partie** — a quest to complete, with limited power for the gardener's tools
2. **Bac à sable** — every tool without limit, and the rules of the world to tune
3. **Terrarium** — autonomous vivarium: just watch, with an automatic or manual camera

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
| Mouse drag | Orbit camera (look around in Balade) |
| Right drag | Pan |
| Scroll | Zoom (move forward in Balade) |
| **H**, or the button at the top | Show / hide the panels |
| Click with a gardener's tool | Place it on the ground (**Esc** puts the tool away) |
| Caméra → Automatique / Manuelle | Let the camera wander and follow animals by itself, or take over |
| **☰ Menu** | Leave this world and choose another mode |
| Caméra → Orbite / Balade / Suivi | Orbit, wander through the terrarium, or follow (see below) |
| Vue → Couper le terrain | Slice the cube along each axis |
| Type checkboxes | Show / hide plants, nutrients, herbivores, carnivores, omnivores, burrowers |
| Vue souterraine | Make the soil translucent: roots, galleries and moles show through |
| Couleur par groupe | One colour per animal group |
| Qualité | Render resolution: fast (0.5×), normal (1×), fine (1.5×) |
| **Play / Pause** | Start or stop the simulation |
| **Step** | Advance one tick |
| Speed slider | Ticks per second |
| **Space** | Toggle play / pause |
| Organismes slider | Approximate number of organisms at start |
| Eau slider | Share of the surface under water at start (35% by default) |
| Graine | Seed of the world: the same seed and sliders give the same world again |
| **Nouveau monde** | New random terrain |
| **Relancer ce monde** | Restart with the seed and sliders shown |

Before the first tick, the sliders and the seed apply immediately.

## Game modes

| Mode | Rules | Gardener power | Quest | Camera at start |
|------|-------|----------------|-------|-----------------|
| Nouvelle partie | default | 20 points | yes | manual |
| Bac à sable | editable | unlimited | no | manual |
| Terrarium | default | none | no | automatic; panels hidden, simulation running |

The mode is kept when the page reloads. The quest is a placeholder: keep every species alive and at least 3 herbivore groups for 1000 ticks in a row, before tick 5000.

### Gardener's tools

Pick a tool in the bar at the bottom, then click on the ground. A ring shows the area.

| Tool | Places | Cost |
|------|--------|------|
| Semer | up to 14 plants | 1 |
| Nourrir | up to 12 nutrients | 1 |
| Herbivores | up to 6, one group | 3 |
| Omnivores | up to 4, one group | 4 |
| Carnivores | up to 4, one group | 5 |
| Fouisseurs | up to 5, under dry land | 3 |

Tools only use free cells; when nothing fits, the points are given back. A new world restores the 20 points. Tools are listed in `game/tools.ts`, placed by `garden.wgsl`, and paid through `Power.spend`.

### Rules panel (Bac à sable)

- **Ambiances**: ready-made combinations. "Équilibre" restores the default rules.
- **Réglages**: eight sliders with five named steps, each moving several related rules together (`sim/knobs.ts`).
- **Réglages détaillés**: every single rule, folded by theme. A slider says "personnalisé" once one of its rules has been changed by hand.

## Camera

- **Automatique**: alternates a 40 s guided flight with 25 s following a random animal or group (`render/director.ts`). Dragging the mouse takes over until "Reprendre la caméra automatique".
- **Manuelle**: the three modes below, plus the plain orbit.
- **Balade**: a guided flight over the landscape. ZQSD (WASD) or the arrows, E / A (E / Q) for up and down, or the mouse take over; "Reprendre la balade" gives control back.
- **Suivi**: follows one animal, one group, or a zone (lake, bank, underground, or a marked point). When the animal dies, the camera moves to one of its group, else its species, else any animal. A long drag or a pan pauses it until "Reprendre le suivi". The soil turns translucent while the target is underground.
- The GPU lists the animals at most 5 times per second, only while following (`sim/actors.ts`); the camera glides in between, every frame. The grid stores no identity: an animal is recognised by its species, lineage genes, age and position (`render/tracker.ts`).

## Cell types

| Type | Colour | Behaviour |
|------|--------|-----------|
| Empty | transparent | Can be occupied |
| Plant | green | Grows, seeds, ages; its biomass is depleted by grazing and regrows in daylight |
| Nutrient | brown | Dead matter: eaten by omnivores, fertilises neighbours, then decays and may germinate |
| Herbivore | blue | Eats plants, flees hunters |
| Omnivore | ochre | Eats plants and nutrients; hunts young herbivores and burrowers when hungry |
| Carnivore | red | Hunts herbivores and omnivores, digs up burrowers |
| Burrower | purple | Lives in the soil, eats roots |

## Simulation rules (current)

One **tick** updates the whole grid. Every cell also has a medium: soil, water or air.

### Terrain

- Each launch draws a new random world: a coast, a lake, an island or a flooded valley, with varying relief. The requested share of the surface is always under water, whatever the seed (`sim/terrain.ts`).
- Soil is solid: animals and nutrients stay on top of it. Only plant roots and burrowers can enter it.
- Animals walk on the ground surface (climbing one step up or down) or swim in water.
- Anything left without support in the air falls.

- An animal stays in the medium it was born in: land and lake each have their own food chain.

### Life stages

Plants and animals have an age. They are **young** for the first 18% of their lifespan, then **adult**, then **old** from 75%. Past its lifespan, an organism has a 2% chance of dying each tick, so a generation does not vanish at once.

| | Lifespan (ticks) | Young | Old |
|---|---|---|---|
| Plant | 1200 | does not seed | biomass no longer regrows |
| Herbivore | 700 | slower, easier to catch, no offspring | same |
| Omnivore | 900 | slower, hunts less well, no offspring | same |
| Carnivore | 1200 | slower, hunts less well, no offspring | same |
| Burrower | 800 | slower, no offspring | same |

### Plants

- A stem needs ground or another stem below it; an adult plant spreads sideways along the slope, unless three stems already compete for the light there.
- Seeds carried by the wind also sprout on bare ground, far from any plant.
- Stems are limited in height ("Hauteur max", 8 cells). Water plants stay under water.
- Roots grow down from a plant, up to "Racines" cells deep (3 by default, 0 = surface only). Only burrowers eat them. They let the plant regrow, but wither once the plant above is gone.
- A stem that dies of age or is cut at its base turns into nutrients.

### Animals

Each animal, every tick, does the first of these that applies:

1. **Flee** a hunter within 3 cells, if it notices it (60%).
2. **Eat** what is within reach, only when hungry enough not to waste the meal. A full carnivore ignores its prey. An attack succeeds 50% of the time: more on young or old prey, less for a young or old hunter or against an adult omnivore.
3. **Reproduce**: adult, enough energy, a partner in range, and not too many of its kind in sight. Energy is split with the offspring.
4. **Move** towards food or a partner in sight (8 cells for herbivores, 16 for hunters), keep heading straight if there is none, or rest when full.

Metabolism costs 1 energy every 9 ticks. At energy 0, or of old age, an animal dies and leaves nutrients. Half of the prey caught leave a carcass.

### Burrowers

- They live in the soil, down to 6 cells deep, and never dig next to water.
- Digging takes time (about one cell every two ticks). The gallery left behind can be used freely, then fills in after about 250 ticks.
- They eat roots. A plant whose root is being gnawed also loses biomass above ground.
- Hunters on land can dig one up when it is right under the surface.

### Groups

- Each animal belongs to a group; the young join their mother's.
- With nothing better to do, an animal walks back to its group and heads the same way.
- More eyes: each companion in sight makes it likelier to notice a hunter.
- Packs: each hunting companion nearby adds 4 points to the success of an attack, and companions attacking the same prey get half a meal.
- A lone animal joins the nearest group of its kind. When a place is too crowded, an adult sometimes leaves to found a new group.

### Evolution

Each animal carries four traits from 0 to 15 (8 = the rules as set): eyesight, wariness, herd instinct, speed. A newborn takes each trait from one parent or the other, with a 25% chance of a small mutation. Good eyes and speed cost more energy. Nothing picks the "best" animals: those that survive and breed pass their traits on. The "Groupes et évolution" panel shows the averages, the generation and the number of groups. Animals do not learn during their life.

### Nutrients

- Eaten by omnivores only.
- Plants spread four times faster next to one.
- After 60 ticks they are gone; one in five germinates into a new plant.

### Ecology feedback

Overpopulation → overgrazing → starvation → nutrients → plants regrow. Hunters lag behind their prey, which gives the classic predator–prey waves.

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
  shaders/       WGSL (init, tick, count, garden)
docs/gdd/        Game design document (French)
```

- Grid: `N³` storage buffer, one `u32` per cell  
  - bits 0–2: type  
  - bits 3–7: energy (plant biomass, nutrient freshness)  
  - bits 8–9: medium; 10–11: life stage; 12–22: age in ticks  
  - in empty soil, energy > 0 means an open gallery
  - bits 23–31: facing, last action and previous heading, for the renderer (see `sim/cell.ts`)  
- Second `N³` buffer for the animals' genes: four traits, group, generation (see `sim/genes.ts`)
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

**In progress:** M4 (carnivores and omnivores) implemented.

Later ideas (open): individual learning, Margolus neighbourhood for conflict-free movement, chunked inactive regions, larger grids (up to ~1000³ experimental).

## Performance targets (aspirational)

| Cube size | Display | Simulation |
|-----------|---------|------------|
| 128³ | 60 FPS | 30 ticks/s |
| 256³ | 60 FPS | 10 ticks/s |
| 1000³ | 30 FPS | experimental |

## Design notes

- Each compute invocation writes only its own cell → no write conflicts.
- A tick is four passes: carnivores, omnivores, then prey (herbivores and burrowers) record an intent, then every cell resolves its next state. One winner per destination cell, so no animal is lost or duplicated.
- Movement and reproduction are pure functions of the current state so empty cells can accept incoming animals deterministically.
- Simulation and rendering run at independent rates.
- Full design document (French): [`docs/gdd/GDD - Biosphère 3D.md`](docs/gdd/GDD%20-%20Biosphère%203D.md)

## License

Private / unlicensed for now (`"private": true` in `package.json`). Add a license when you are ready to share.
