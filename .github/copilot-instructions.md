# Biosphère 3D : contexte pour Copilot

Simulateur d'écosystème 3D (voxels) en application autonome : Electron, electron-vite, TypeScript strict, WebGPU, WGSL, Vitest. Aucune bibliothèque 3D (pas de three.js).

## Arborescence
- `src/main`, `src/preload` : Electron (isolation du contexte, sandbox)
- `src/renderer/src` : `gpu/`, `sim/`, `render/`, `ui/`, `main.ts`
- `src/shaders` : fichiers `.wgsl` de la simulation, importés avec `?raw`
- `src/renderer/src/render/shaders` : shaders du rendu, en TypeScript avec TypeGPU (fonctions `'use gpu'`). Doc livrée dans `node_modules/typegpu/skills/typegpu/SKILL.md`
- Apparence des animaux : une entrée par espèce dans `render/shaders/species.ts` (silhouette et robe) ; la posture et l'animation sont dans `creature.ts`, les plantes dans `plant.ts`

## Données
- Grille N³ dans un storage buffer, un `u32` par cellule, index `x + y*N + z*N*N`.
- Bits 0-2 : type. Bits 3-7 : énergie (0 à 31). Bits 8-9 : milieu. Bits 10-11 : stade de vie. Bits 12-22 : âge. Bits 23-31 : orientation et dernière action, pour le rendu.
- Types : 0 vide, 1 plante (vert), 2 nutriment (marron), 3 végétarien (bleu), 4 carnivore (rouge), 5 omnivore (ocre), 6 fouisseur (violet).
- Gènes des animaux : second buffer de N³ `u32` (quatre caractères, groupe, génération), décrit dans `sim/genes.ts`. Les gènes suivent l'animal dans la passe `resolve`.
- `sim/cell.ts` fait référence : les shaders reprennent les mêmes valeurs.

## Façon de travailler
- Un ticket à la fois, sans anticiper les suivants.
- Avant de coder, lire les fichiers concernés et proposer un plan court.
- Je veux apprendre : expliquer les points WebGPU et WGSL non évidents.
- Créer les pipelines et les buffers une seule fois, jamais à chaque image.
- Tester la logique pure avec Vitest.
- Terminer par `npm test` et `npm run build`, puis dire ce que je dois vérifier à l'écran.
- Messages et commentaires en français.
 
