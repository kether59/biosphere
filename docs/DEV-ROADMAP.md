# Biosphère 3D — feuille de route développement

Document de suivi des étapes après le prototype simulateur.  
Dernière mise à jour : 2026-12-30 · outils du jardinier (S2), Terrarium et Chill réunis, réglages simplifiés (S7).

Légende des statuts :

| Statut | Signification |
|--------|----------------|
| **Fait** | Livré et utilisable |
| **En cours** | Travail actif |
| **Prévu** | Spécifié, pas commencé |
| **Plus tard** | Souhaitable, non prioritaire |

---

## Vision produit

Passer d’un **vivarium observé** à un **jeu jardinier** (interventions + quêtes), tout en gardant un mode **terrarium auto** et un **bac à sable** pour expérimenter les règles.

---

## Jalons

### S0 — Menu de démarrage et modes

**Statut : Fait (cette livraison)**

- [x] Types `GameMode` : `campaign` | `sandbox` | `terrarium`
- [x] Écran titre avec 3 entrées :
  1. **Nouvelle partie** (campagne jardinier + quêtes)
  2. **Bac à sable** (règles libres + jardinier)
  3. **Terrarium** (observation pure)
- [x] UI de simulation **masquée** tant qu’aucun mode n’est choisi
- [x] Métadonnées par mode (jardinier, règles éditables, budget pouvoir, quêtes)

**Fichiers :** `src/renderer/src/game/mode.ts`, `src/renderer/src/ui/menu.ts`, `main.ts`, `index.html`

---

### S1 — Panneaux pliables + populations

**Statut : Fait**

- [x] Composant panneau générique (`ui/collapsible.ts`, état dans `localStorage`)
- [x] Panneau **Populations** (plantes, nutriments, herbivores, omnivores, carnivores, vides) avec les stades de vie
- [x] Raccourci **H** pour masquer / afficher tout le HUD
- [x] Compteurs : lecture périodique (~1,5 s), comptés sur le GPU (S4)

**Fichiers :** `collapsible.ts`, `populations.ts`, `stats.ts`, panneaux UI, `main.ts`, `index.html`

**Dépend de :** S0  
**Débloque :** lecture claire de l’état du monde en jeu

---

### S2 — Pouvoir + outils du jardinier

**Statut : Fait** (coûts et budget à équilibrer)

- [x] Budget par mode, avec un point de passage unique pour les outils (`game/power.ts`)
- [x] Barre **Outils du jardinier** avec le pouvoir restant (`ui/toolbar.ts`)
- [x] Clic sur le sol → case cible, avec un repère de la zone touchée
- [x] Outils : semer, nourrir, ajouter herbivores, omnivores, carnivores ou fouisseurs (`game/tools.ts`, `garden.wgsl`)
- [x] Outils soumis au budget via `Power.spend` (`campaign` limité, `sandbox` illimité, `terrarium` pas d’outils)

**Dépend de :** S0, idéalement S1  
**Débloque :** boucle d’interaction joueur

---

### S3 — Quête + score

**Statut : En cours** (une quête provisoire, `game/quest.ts` ; seuils à équilibrer)

- [x] Panneau **Quête** (objectif + progression)
- [x] **Score** dérivé de la quête (dans le même panneau)
- [x] Au moins 1 quête : *toutes les espèces et 3 groupes d'herbivores pendant 1000 ticks*
- [x] États `playing` / `won` / `lost`
- [ ] Écran de fin
- [x] Mode **Nouvelle partie** uniquement (bac à sable / terrarium sans pression)

**Dépend de :** S1 (pops), S2 (optionnel pour quêtes purement passives)

---

### S4 — Populations GPU

**Statut : Fait**

- [x] Passe de comptage (`count.wgsl`, `sim/census.ts`) → un compteur par type et par stade de vie
- [x] Lecture asynchrone toutes les ~1,5 s vers le panneau Populations
- [x] Supprimer le readback grille complète hors debug

**Dépend de :** S1  
**Débloque :** HUD fluide sur grilles larges

---

### S5 — Animations de déplacement

**Statut : Plus tard**

- [ ] Utiliser le buffer `intents` (`ACT_MOVE` + direction)
- [ ] Interpolation de position des animaux entre deux ticks
- [ ] Feedback visuel mange / mort / reproduction (pulse)

**Dépend de :** stabilité gameplay S2–S3  
**Note :** le rendu TypeGPU actuel suffit pour le MVP jeu

---

### S6 — Modes appliqués et caméra

**Statut : Fait**

- [x] Règles modifiables en bac à sable seulement ; mode conservé au rechargement ; bouton Menu
- [x] **Terrarium** (ancien mode Chill inclus) : panneaux masqués, lecture lancée, caméra automatique ou manuelle
- [x] Panneau **Caméra** : Orbite / Balade / Suivi (disponible dans tous les modes)
- [x] Suivi d'un animal, d'un groupe ou d'une zone, avec reprise automatique si la cible meurt
- [x] Bouger la caméra ne relit plus la grille (`Renderer.look`)

**Fichiers :** `render/cameraRig.ts`, `render/tracker.ts`, `render/landscape.ts`, `sim/actors.ts`, `ui/cameraPanel.ts`

---

### S7 — Réglages simplifiés

**Statut : Fait** (ambiances et crans extrêmes à équilibrer)

- [x] Cinq ambiances et huit curseurs à cinq crans (`sim/knobs.ts`)
- [x] Toutes les règles restent accessibles dans « Réglages détaillés »

---

### Correctifs techniques connus

**Statut : Prévu (à glisser dès que possible)**

| Problème | Impact | Piste |
|----------|--------|--------|
| Densité `organisms` plafonnée (`local ≤ 0.6`) | Curseur peu visible | Formule linéaire + plafond ~0.95 |
| `tick.wgsl.bak` dans le repo | Bruit | Supprimer |

---

## Mapping modes ↔ fonctionnalités

| Fonction | Nouvelle partie | Bac à sable | Terrarium |
|----------|-----------------|-------------|-----------|
| Menu S0 | ✓ | ✓ | ✓ |
| Populations (S1) | ✓ | ✓ | masqué au départ (H) |
| Règles | par défaut | modifiables | par défaut |
| Pouvoir / outils (S2) | oui, budget 20 | oui, ∞ | non |
| Quête + score (S3) | oui | non | non |
| Caméra au départ (S6) | manuelle | manuelle | automatique |
| Animations (S5) | oui | oui | oui |

---

## Ordre de travail conseillé

```
S0 (fait) → S1 → S2 → S3 → S4 → S5
         ↘ correctif densité organisms (dès que possible)
```

Ne pas ouvrir S5 (anims) avant d’avoir une action jardinier et au moins une quête testable.

---

## Critères de “MVP jeu”

- [ ] Choisir un mode depuis le menu
- [ ] Voir les populations en direct
- [ ] En Nouvelle partie : dépenser du pouvoir pour semer
- [ ] Réussir ou échouer une quête avec un score affiché
- [ ] Terrarium : lancer et observer sans HUD de quête

Quand ces cases sont cochées, le projet n’est plus seulement un simulateur.
