# GDD : Biosphère 3D (nom provisoire)

Version 0.1, 27 décembre 2026

## 1. Vision

Un simulateur d’écosystème en 3D inspiré du jeu de la vie. Le joueur prépare un monde cubique, lance la simulation, observe les populations et ajuste les règles. Il n’y a ni victoire ni défaite : l’intérêt est de trouver des équilibres et de voir émerger des comportements.

- Genre : simulation « bac à sable », un joueur
- Plateforme : PC en application autonome, hors ligne (Windows d’abord, puis Linux et macOS)
- Cible technique : carte graphique avec 8 Go de VRAM

## 2. Boucle de jeu

1. Choisir la taille du cube, la graine aléatoire et les proportions de départ.
2. Lancer, mettre en pause, avancer pas à pas ou accélérer.
3. Observer avec la caméra, les coupes et les graphiques.
4. Intervenir : peindre ou effacer des cellules, modifier les règles.
5. Sauvegarder le monde ou recommencer.

## 3. Cellules

| Type | Couleur | Comportement |
| --- | --- | --- |
| Vide | transparent | Peut être occupé |
| Plante | vert | Pousse lentement vers les cases voisines |
| Nutriment | marron | Reste après une mort, mangé par les omnivores, fertilise puis se décompose |
| Végétarien | bleu | Se déplace, mange les plantes, fuit les prédateurs, se reproduit |
| Omnivore | ocre | Mange plantes et nutriments, chasse les jeunes végétariens s’il a faim |
| Carnivore | rouge | Se déplace, chasse végétariens et omnivores, se reproduit |

Plantes et animaux ont un âge : jeune, adulte, ancien, puis mort. Les règles à jour sont dans le `README.md`.

## 4. Règles de simulation

Un « tick » est une mise à jour du monde. Voisinage de départ : les 6 faces adjacentes. Toutes les valeurs ci-dessous sont des points de départ à équilibrer.

| Paramètre | Végétarien | Carnivore |
| --- | --- | --- |
| Énergie à la naissance | 10 | 15 |
| Énergie maximale | 31 | 31 |
| Coût par tick | 1 tous les 4 ticks | 1 tous les 4 ticks |
| Gain par repas | plante +6, nutriment +3 | proie +12 |
| Seuil de reproduction | 20 | 26 |

- **Plante** : chaque tick, 2 % de chance de pousser dans une case vide voisine.
- **Déplacement** : manger en priorité si la nourriture est voisine, sinon aller au hasard vers une case vide.
- **Reproduction** : au seuil, avec une case vide voisine, l’énergie est partagée entre parent et enfant.
- **Mort** : à 0 d’énergie, la cellule devient un nutriment, puis 0 à 2 nutriments apparaissent dans les cases vides voisines.
- **Proie mangée** : le carnivore gagne l’énergie et 0 à 2 nutriments peuvent apparaître autour.
- **Décomposition** : un nutriment disparaît après un délai, pour éviter la saturation.

## 5. Interface et contrôles

- Caméra orbitale : rotation, zoom, déplacement.
- Plan de coupe sur les axes X, Y et Z.
- Affichage ou masquage de chaque type de cellule.
- Barre de contrôle : lecture, pause, pas à pas, vitesse.
- Panneau des règles avec curseurs et préréglages.
- Courbe des populations, nombre de ticks par seconde et images par seconde.

## 6. Architecture technique

| Couche | Choix |
| --- | --- |
| Langage | TypeScript et WGSL |
| Calcul et rendu | WebGPU (compute shaders, ray marching) |
| Interface | HTML et CSS, sans framework au départ |
| Build | Vite |
| Application autonome | Electron et electron-builder |
| Tests | Vitest |

Electron embarque son propre Chromium, ce qui rend WebGPU plus prévisible d’une machine à l’autre, au prix d’une application plus lourde. Tauri serait plus léger, mais dépend du moteur web du système. La prise en charge de WebGPU sous Linux est à valider tôt.

```mermaid
flowchart LR
  UI[Interface] --> CTRL[Contrôleur de simulation]
  CTRL --> SIM[Compute shaders]
  SIM --> GRID[(Grille en mémoire GPU)]
  GRID --> REND[Ray marching]
  REND --> ECRAN[Écran]
  SIM --> STATS[Statistiques]
  STATS --> UI
  CTRL --> IO[Sauvegardes sur disque]
```

### Données

- Grille dans des storage buffers, 4 octets par cellule au départ : type (3 bits), énergie (5 bits), âge et drapeaux (le reste).
- Cible ultérieure : 1 octet par cellule, soit environ 1 Go pour 1000³, répartie en plusieurs buffers.

### Mise à jour

- Voisinage de Margolus (blocs 2×2×2 alternés) pour éviter les conflits de déplacement. Un tick enchaîne plusieurs décalages pour couvrir les 6 directions.
- Aléatoire calculé à partir de la graine, de la position et du tick.
- Découpage en chunks de 32³ pour ignorer les zones inactives.
- Simulation et affichage à des cadences indépendantes.
- Compteurs de population calculés sur GPU et relus quelques fois par seconde.

### Organisation du code

```
biosphere3d/
  electron/      processus principal, preload, fichiers
  src/
    sim/         buffers, règles, orchestration
    shaders/     fichiers .wgsl
    render/      caméra, ray marching
    ui/          contrôles, graphiques
    io/          sauvegarde et chargement
  tests/
```

## 7. Application autonome

- Fonctionne sans serveur ni connexion internet, avec tous les fichiers inclus.
- Livrables : installateur et version portable pour Windows, AppImage pour Linux, DMG pour macOS (signature à prévoir).
- Sécurité : isolation du contexte activée, pas d’accès Node depuis l’interface, fichiers gérés via le preload.
- Sauvegarde : un fichier avec l’en-tête (version, taille, graine, tick, règles) et la grille compressée.
- Au démarrage : message clair si WebGPU n’est pas disponible.

## 8. Performances visées

Objectifs à vérifier par des mesures, non garantis.

| Cube | Affichage | Simulation |
| --- | --- | --- |
| 128³ | 60 images/s | 30 ticks/s |
| 256³ | 60 images/s | 10 ticks/s |
| 1000³ | 30 images/s | expérimental |

## 9. Feuille de route

| Jalon | Contenu | Critère de réussite |
| --- | --- | --- |
| M0 | Projet Vite, Electron, WebGPU | Une fenêtre autonome s’ouvre et utilise le GPU |
| M1 | Grille, caméra, ray marching | Un cube 128³ aléatoire est navigable |
| M2 | Plantes et obstacles | La pousse contourne les obstacles |
| M3 | Végétariens et nutriments | Le cycle manger, naître, mourir fonctionne |
| M4 | Carnivores | Les trois populations coexistent sur 5 000 ticks |
| M5 | Interface, graphiques, sauvegarde | Un monde rechargé est identique |
| M6 | Optimisation et packaging | Objectifs mesurés, installateur produit |

## 10. Risques et questions ouvertes

- Extinction rapide : prévoir des préréglages et un balayage automatique des paramètres.
- Lisibilité en 3D : les coupes et filtres sont indispensables.
- Limites de taille des buffers WebGPU : à interroger au démarrage.
- À décider : les animaux doivent-ils détecter la nourriture à distance ?
- À décider : faut-il des mutations héréditaires dans une version ultérieure ?
