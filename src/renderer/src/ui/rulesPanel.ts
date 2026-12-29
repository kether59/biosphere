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
      { key: 'plantRegrow', label: 'Photosynthèse (/1000)', min: 0, max: 200 },
      { key: 'plantBiteLoss', label: 'Perte / bouchée', min: 1, max: 15 },
      { key: 'plantLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 },
      { key: 'plantMaxHeight', label: 'Hauteur max (cases)', min: 1, max: 40 },
      { key: 'rootDepth', label: 'Racines (cases)', min: 0, max: 8 }
    ]
  },
  {
    title: 'Nutriments',
    fields: [
      { key: 'decayTicks', label: 'Décomposition (ticks)', min: 5, max: 300, step: 5 },
      { key: 'germinationPercent', label: 'Germination (%)', min: 0, max: 100 },
      { key: 'fertility', label: 'Engrais (×)', min: 1, max: 10 }
    ]
  },
  {
    title: 'Tous les animaux',
    fields: [
      { key: 'energyCostPeriod', label: 'Coût tous les N ticks', min: 1, max: 30 },
      { key: 'vision', label: 'Vue (cases)', min: 1, max: 12 },
      { key: 'alertness', label: 'Vigilance (%)', min: 0, max: 100 },
      { key: 'youthPercent', label: 'Enfance (% de la vie)', min: 0, max: 60 },
      { key: 'mateRange', label: 'Partenaire (cases, 0 = seul)', min: 0, max: 24 }
    ]
  },
  {
    title: 'Herbivores',
    fields: [
      { key: 'gainPlant', label: 'Gain (plante)', min: 1, max: 20 },
      { key: 'herbReproThreshold', label: 'Seuil reproduction', min: 5, max: 31 },
      { key: 'herbCrowd', label: 'Voisins max', min: 1, max: 40 },
      { key: 'herbLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Omnivores',
    fields: [
      { key: 'gainNutrient', label: 'Gain (nutriment)', min: 1, max: 15 },
      { key: 'omniReproThreshold', label: 'Seuil reproduction', min: 5, max: 31 },
      { key: 'omniLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Carnivores',
    fields: [
      { key: 'gainPrey', label: 'Gain (proie)', min: 1, max: 31 },
      { key: 'carnReproThreshold', label: 'Seuil reproduction', min: 5, max: 31 },
      { key: 'carnLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 }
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
    title: 'Terrarium',
    fields: [
      { key: 'gravityChance', label: 'Gravité (/1000)', min: 0, max: 500 },
      { key: 'dayLength', label: 'Cycle jour (ticks)', min: 50, max: 2000 },
      { key: 'dayPercent', label: 'Jour (%)', min: 10, max: 90 },
      { key: 'nightGrowthPercent', label: 'Pousse nuit (%)', min: 0, max: 100 }
    ]
  }
]

/** Panneau de règles en direct. Retourne l'objet Rules muté à chaque changement. */
export function createRulesPanel(onChange: (rules: Rules) => void): Rules {
  const rules: Rules = { ...DEFAULT_RULES }
  const root = document.querySelector<HTMLDivElement>('#rules')!
  const body = createCollapsible(root, 'Règles', { id: 'rules', defaultOpen: true })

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
  body.append(reset)

  return rules
}
