import { KNOBS, NORMAL, PRESETS, applyKnob, knobLevel, presetRules, sameRules } from '../sim/knobs'
import { DEFAULT_RULES, type Rules } from '../sim/rules'
import { createCollapsible } from './collapsible'

type Field = {
  key: keyof Rules
  label: string
  min: number
  max: number
  step?: number
}

/** Toutes les règles, pour les réglages détaillés. */
export const FIELDS: { title: string; fields: Field[] }[] = [
  {
    title: 'Plantes',
    fields: [
      { key: 'growthChance', label: 'Vitesse de pousse (/1000)', min: 0, max: 50 },
      { key: 'seedRain', label: 'Graines portées par le vent', min: 0, max: 50 },
      { key: 'plantInitialEnergy', label: 'Énergie d’une jeune pousse', min: 1, max: 31 },
      { key: 'plantRegrow', label: 'Repousse après avoir été mangée', min: 0, max: 200 },
      { key: 'plantBiteLoss', label: 'Perte par bouchée', min: 1, max: 15 },
      { key: 'plantLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 },
      { key: 'plantMaxHeight', label: 'Hauteur maximale (cases)', min: 1, max: 40 },
      { key: 'rootDepth', label: 'Longueur des racines (cases)', min: 0, max: 8 }
    ]
  },
  {
    title: 'Nutriments',
    fields: [
      { key: 'decayTicks', label: 'Durée avant de disparaître (ticks)', min: 5, max: 300, step: 5 },
      { key: 'germinationPercent', label: 'Donnent une plante (%)', min: 0, max: 100 },
      { key: 'fertility', label: 'Effet d’engrais (×)', min: 1, max: 10 }
    ]
  },
  {
    title: 'Tous les animaux',
    fields: [
      { key: 'energyCostPeriod', label: 'Ticks pour perdre 1 énergie', min: 1, max: 30 },
      { key: 'vision', label: 'Distance de vue (cases)', min: 1, max: 12 },
      { key: 'alertness', label: 'Repèrent le danger (%)', min: 0, max: 100 },
      { key: 'youthPercent', label: 'Part de l’enfance (% de la vie)', min: 0, max: 60 },
      { key: 'mateRange', label: 'Distance du partenaire (0 : inutile)', min: 0, max: 24 }
    ]
  },
  {
    title: 'Herbivores',
    fields: [
      { key: 'gainPlant', label: 'Énergie par plante mangée', min: 1, max: 20 },
      { key: 'herbReproThreshold', label: 'Énergie pour se reproduire', min: 5, max: 31 },
      { key: 'herbCrowd', label: 'Voisins tolérés pour se reproduire', min: 1, max: 40 },
      { key: 'herbLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Omnivores',
    fields: [
      { key: 'gainNutrient', label: 'Énergie par nutriment mangé', min: 1, max: 15 },
      { key: 'omniReproThreshold', label: 'Énergie pour se reproduire', min: 5, max: 31 },
      { key: 'omniLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Carnivores',
    fields: [
      { key: 'gainPrey', label: 'Énergie par proie mangée', min: 1, max: 31 },
      { key: 'carnReproThreshold', label: 'Énergie pour se reproduire', min: 5, max: 31 },
      { key: 'carnLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 }
    ]
  },
  {
    title: 'Chasse (omnivores, carnivores)',
    fields: [
      { key: 'huntSuccess', label: 'Attaques réussies (%)', min: 0, max: 100 },
      { key: 'hunterCrowd', label: 'Voisins tolérés pour se reproduire', min: 1, max: 20 }
    ]
  },
  {
    title: 'Fouisseurs',
    fields: [
      { key: 'gainRoot', label: 'Énergie par racine mangée', min: 1, max: 20 },
      { key: 'burrReproThreshold', label: 'Énergie pour se reproduire', min: 5, max: 31 },
      { key: 'burrCrowd', label: 'Voisins tolérés pour se reproduire', min: 1, max: 20 },
      { key: 'burrLifespan', label: 'Durée de vie (ticks)', min: 100, max: 2000, step: 50 },
      { key: 'digDepth', label: 'Profondeur maximale (cases)', min: 2, max: 16 },
      { key: 'tunnelTicks', label: 'Durée des galeries (ticks)', min: 50, max: 3000, step: 50 }
    ]
  },
  {
    title: 'Groupes et évolution',
    fields: [
      { key: 'herding', label: 'Instinct de groupe (%)', min: 0, max: 100 },
      { key: 'packBonus', label: 'Bonus de chasse en meute (%)', min: 0, max: 30 },
      { key: 'mutationPercent', label: 'Mutations à la naissance (%)', min: 0, max: 100 }
    ]
  },
  {
    title: 'Monde',
    fields: [
      { key: 'gravityChance', label: 'Vitesse de chute (/1000)', min: 0, max: 500 },
      { key: 'dayLength', label: 'Durée jour + nuit (ticks)', min: 50, max: 2000 },
      { key: 'dayPercent', label: 'Part du jour (%)', min: 10, max: 90 },
      { key: 'nightGrowthPercent', label: 'Pousse la nuit (%)', min: 0, max: 100 }
    ]
  }
]

interface Row {
  row: HTMLLabelElement
  input: HTMLInputElement
  value: HTMLSpanElement
}

/** Libellé et valeur sur une ligne, curseur dessous. */
function sliderRow(label: string, min: number, max: number, step = 1): Row {
  const row = document.createElement('label')
  row.className = 'rule'
  const head = document.createElement('span')
  head.className = 'rule-head'
  const value = document.createElement('span')
  value.className = 'rule-value'
  head.append(label, value)
  const input = document.createElement('input')
  input.type = 'range'
  input.min = String(min)
  input.max = String(max)
  input.step = String(step)
  row.append(head, input)
  return { row, input, value }
}

/**
 * Panneau de règles en direct : des ambiances, quelques curseurs simples, et le détail de chaque
 * règle dans une partie repliée. Les trois montrent toujours les mêmes règles.
 */
export function createRulesPanel(onChange: (rules: Rules) => void): void {
  let rules: Rules = { ...DEFAULT_RULES }
  const root = document.querySelector<HTMLDivElement>('#rules')!
  const body = createCollapsible(root, 'Règles du monde', { id: 'rules', defaultOpen: true })
  const updates: (() => void)[] = []

  const change = (next: Rules): void => {
    rules = next
    updates.forEach((update) => update())
    onChange(rules)
  }

  const heading = (text: string): void => {
    const element = document.createElement('div')
    element.className = 'panel-section'
    element.textContent = text
    body.append(element)
  }

  heading('Ambiances')
  const presets = document.createElement('div')
  presets.className = 'presets'
  for (const preset of PRESETS) {
    const target = presetRules(preset)
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = preset.label
    button.title = preset.hint
    button.addEventListener('click', () => change({ ...target }))
    updates.push(() => button.setAttribute('aria-pressed', String(sameRules(rules, target))))
    presets.append(button)
  }
  body.append(presets)

  heading('Réglages')
  for (const knob of KNOBS) {
    const { row, input, value } = sliderRow(knob.label, 0, knob.levels.length - 1)
    row.title = knob.hint
    input.addEventListener('input', () => change(applyKnob(rules, knob, input.valueAsNumber)))
    updates.push(() => {
      const level = knobLevel(rules, knob)
      input.value = String(level ?? NORMAL)
      const text = level === null ? 'personnalisé' : knob.levels[level]
      value.textContent = text
      input.setAttribute('aria-valuetext', text)
      row.classList.toggle('is-custom', level === null)
    })
    body.append(row)
  }

  const details = createCollapsible(body, 'Réglages détaillés', {
    id: 'rules.details',
    defaultOpen: false
  })
  for (const section of FIELDS) {
    const box = createCollapsible(details, section.title, {
      id: `rules.details.${section.title}`,
      defaultOpen: false
    })
    for (const { key, label, min, max, step } of section.fields) {
      const { row, input, value } = sliderRow(label, min, max, step)
      input.addEventListener('input', () => change({ ...rules, [key]: input.valueAsNumber }))
      updates.push(() => {
        input.value = String(rules[key])
        value.textContent = String(rules[key])
      })
      box.append(row)
    }
  }

  updates.forEach((update) => update())
}
