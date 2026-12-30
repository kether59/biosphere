import { DEFAULT_RULES, type Rules } from '../sim/rules'
import { createCollapsible } from './collapsible'

type Field = {
  key: keyof Rules
  label: string
  min: number
  max: number
  step?: number
}

const FIELDS: { title: string; fields: Field[] }[] = [
  {
    title: 'Plantes',
    fields: [
      { key: 'growthChance', label: 'Pousse (/1000)', min: 0, max: 50 },
      { key: 'seedRain', label: 'Graines au vent', min: 0, max: 50 },
      { key: 'plantInitialEnergy', label: 'Biomasse initiale', min: 1, max: 31 },
      { key: 'plantRegrow', label: 'Photosynthèse', min: 0, max: 200 },
      { key: 'plantBiteLoss', label: 'Perte / bouchée', min: 1, max: 15 },
      { key: 'plantLifespan', label: 'Durée de vie', min: 100, max: 2000, step: 50 },
      { key: 'plantMaxHeight', label: 'Hauteur max', min: 1, max: 40 },
      { key: 'rootDepth', label: 'Racines', min: 0, max: 8 }
    ]
  },
  {
    title: 'Nutriments',
    fields: [
      { key: 'decayTicks', label: 'Décomposition', min: 5, max: 300, step: 5 },
      { key: 'germinationPercent', label: 'Germination (%)', min: 0, max: 100 },
      { key: 'fertility', label: 'Engrais (×)', min: 1, max: 10 }
    ]
  },
  {
    title: 'Tous les animaux',
    fields: [
      { key: 'energyCostPeriod', label: 'Ticks par énergie', min: 1, max: 30 },
      { key: 'vision', label: 'Vue', min: 1, max: 12 },
      { key: 'alertness', label: 'Vigilance (%)', min: 0, max: 100 },
      { key: 'youthPercent', label: 'Enfance (%)', min: 0, max: 60 },
      { key: 'mateRange', label: 'Partenaire (0 : non)', min: 0, max: 24 }
    ]
  },
  {
    title: 'Herbivores',
    fields: [
      { key: 'gainPlant', label: 'Gain (plante)', min: 1, max: 20 },
      { key: 'herbReproThreshold', label: 'Seuil reprod.', min: 5, max: 31 },
      { key: 'herbCrowd', label: 'Voisins max', min: 1, max: 40 },
      { key: 'herbLifespan', label: 'Durée de vie', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Omnivores',
    fields: [
      { key: 'gainNutrient', label: 'Gain (nutriment)', min: 1, max: 15 },
      { key: 'omniReproThreshold', label: 'Seuil reprod.', min: 5, max: 31 },
      { key: 'omniLifespan', label: 'Durée de vie', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Carnivores',
    fields: [
      { key: 'gainPrey', label: 'Gain (proie)', min: 1, max: 31 },
      { key: 'carnReproThreshold', label: 'Seuil reprod.', min: 5, max: 31 },
      { key: 'carnLifespan', label: 'Durée de vie', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Chasse (omnivores, carnivores)',
    fields: [
      { key: 'huntSuccess', label: 'Réussite (%)', min: 0, max: 100 },
      { key: 'hunterCrowd', label: 'Voisins max', min: 1, max: 20 }
    ]
  },
  {
    title: 'Fouisseurs',
    fields: [
      { key: 'gainRoot', label: 'Gain (racine)', min: 1, max: 20 },
      { key: 'burrReproThreshold', label: 'Seuil reprod.', min: 5, max: 31 },
      { key: 'burrCrowd', label: 'Voisins max', min: 1, max: 20 },
      { key: 'burrLifespan', label: 'Durée de vie', min: 100, max: 2000, step: 50 },
      { key: 'digDepth', label: 'Profondeur max', min: 2, max: 16 },
      { key: 'tunnelTicks', label: 'Durée galeries', min: 50, max: 3000, step: 50 }
    ]
  },
  {
    title: 'Groupes et évolution',
    fields: [
      { key: 'herding', label: 'Instinct groupe (%)', min: 0, max: 100 },
      { key: 'packBonus', label: 'Aide en meute (%)', min: 0, max: 30 },
      { key: 'mutationPercent', label: 'Mutations (%)', min: 0, max: 100 }
    ]
  },
  {
    title: 'Terrarium',
    fields: [
      { key: 'gravityChance', label: 'Gravité (/1000)', min: 0, max: 500 },
      { key: 'dayLength', label: 'Cycle jour (ticks)', min: 50, max: 2000 },
      { key: 'dayPercent', label: 'Jour (%)', min: 10, max: 90 },
      { key: 'nightGrowthPercent', label: 'Pousse nuit (%)', min: 0, max: 100 }
    ]
  }
]

/**
 * Panneau de règles en direct. Retourne l'objet Rules muté à chaque changement.
 * `editable` à false : on peut lire les règles, pas les changer.
 */
export function createRulesPanel(onChange: (rules: Rules) => void, editable: boolean): Rules {
  const rules: Rules = { ...DEFAULT_RULES }
  const root = document.querySelector<HTMLDivElement>('#rules')!
  const body = createCollapsible(root, 'Règles', { id: 'rules', defaultOpen: true })

  if (!editable) {
    const note = document.createElement('div')
    note.className = 'pop-note'
    note.textContent = 'Lecture seule. Les règles se modifient dans le Bac à sable.'
    body.append(note)
  }

  for (const section of FIELDS) {
    const heading = document.createElement('div')
    heading.className = 'panel-section'
    heading.textContent = section.title
    body.append(heading)

    for (const field of section.fields) {
      const row = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'range'
      input.min = String(field.min)
      input.max = String(field.max)
      input.step = String(field.step ?? 1)
      input.value = String(rules[field.key])
      input.disabled = !editable

      const value = document.createElement('span')
      value.className = 'rule-value'
      value.textContent = input.value

      input.addEventListener('input', () => {
        rules[field.key] = input.valueAsNumber
        value.textContent = input.value
        onChange(rules)
      })

      row.append(input, ` ${field.label} `, value)
      body.append(row)
    }
  }

  const reset = document.createElement('button')
  reset.textContent = 'Réinitialiser'
  reset.addEventListener('click', () => {
    Object.assign(rules, DEFAULT_RULES)
    body.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((input, i) => {
      const all = FIELDS.flatMap((s) => s.fields)
      const f = all[i]
      if (!f) return
      input.value = String(rules[f.key])
      const span = input.parentElement?.querySelector('.rule-value')
      if (span) span.textContent = input.value
    })
    onChange(rules)
  })
  if (editable) body.append(reset)

  return rules
}
