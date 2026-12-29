# Biosphère 3D — feuille de route développement

Document de suivi des étapes après le prototype simulateur.  
Dernière mise à jour : 2026-12-29 · S0 + S1 (panneaux / populations).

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
- [x] Panneau **Populations** (plantes, nutriments, herbivores, carnivores, obstacles, vides)
- [x] Raccourci **H** pour masquer / afficher tout le HUD
- [x] Compteurs : lecture périodique (~1,5 s) + sous-échantillon si grille large (S4 = reduce GPU)

**Fichiers :** `collapsible.ts`, `populations.ts`, `stats.ts`, panneaux UI, `main.ts`, `index.html`

**Dépend de :** S0  
**Débloque :** lecture claire de l’état du monde en jeu

---

### S2 — Pouvoir + première action jardinier

**Statut : Prévu**

- [ ] Panneau **Pouvoir** (points restants selon le mode)
- [ ] Raycast clic sur la grille → case cible
- [ ] Outil **Semer une plante** (coût 1)
- [ ] Respect du budget (`campaign` limité, `sandbox` illimité, `terrarium` pas d’outils)

**Dépend de :** S0, idéalement S1  
**Débloque :** boucle d’interaction joueur

---

### S3 — Quête + score

**Statut : Prévu**

- [ ] Panneau **Quête** (objectif + progression)
- [ ] Panneau **Score** dérivé de la quête
- [ ] Au moins 1 quête jouable, ex. : *maintenir N herbivores pendant T ticks*
- [ ] États `playing` / `won` / `lost` + écran de fin
- [ ] Mode **Nouvelle partie** uniquement (bac à sable / terrarium sans pression)

**Dépend de :** S1 (pops), S2 (optionnel pour quêtes purement passives)

---

### S4 — Populations GPU

**Statut : Prévu**

- [ ] Pass reduce compute → 6 compteurs `u32`
- [ ] Lecture asynchrone ~2× / seconde vers le panneau Populations
- [ ] Supprimer le readback grille complète hors debug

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

### Correctifs techniques connus

**Statut : Prévu (à glisser dès que possible)**

| Problème | Impact | Piste |
|----------|--------|--------|
| Densité `organisms` plafonnée (`local ≤ 0.6`) | Curseur peu visible | Formule linéaire + plafond ~0.95 |
| Carnivores incomplets (README) | Quêtes équilibre fragiles | Finir règles M4 |
| `tick.wgsl.bak` dans le repo | Bruit | Supprimer |
| Stats CPU full-grid | Perf | S4 |

---

## Mapping modes ↔ fonctionnalités

| Fonction | Nouvelle partie | Bac à sable | Terrarium |
|----------|-----------------|-------------|-----------|
| Menu S0 | ✓ | ✓ | ✓ |
| Populations (S1) | ✓ | ✓ | ✓ |
| Règles éditables | non (ou limité) | oui | oui |
| Pouvoir / outils (S2) | oui, budget 20 | oui, ∞ | non |
| Quête + score (S3) | oui | non | non |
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
