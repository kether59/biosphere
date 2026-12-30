import type { CameraMode, CameraRig } from '../render/cameraRig'
import type { Director } from '../render/director'
import type { Biome } from '../render/landscape'
import type { FollowKind, Species, Tracker } from '../render/tracker'
import { CellType } from '../sim/cell'
import { createCollapsible } from './collapsible'

const WHO: [boolean, string][] = [
  [true, 'Automatique'],
  [false, 'Manuelle']
]
const MODES: [CameraMode, string][] = [
  ['orbit', 'Orbite'],
  ['tour', 'Balade'],
  ['follow', 'Suivi']
]
const TARGETS: [FollowKind, string][] = [
  ['organism', 'Un animal'],
  ['group', 'Un groupe'],
  ['zone', 'Une zone']
]
const SPECIES: [Species, string][] = [
  ['any', 'Toutes les espèces'],
  [CellType.Herbivore, 'Herbivores'],
  [CellType.Omnivore, 'Omnivores'],
  [CellType.Carnivore, 'Carnivores'],
  [CellType.Burrower, 'Fouisseurs']
]
const PLACES: [Biome, string][] = [
  ['lake', 'Lac'],
  ['bank', 'Berge'],
  ['underground', 'Sous-sol']
]

function button(label: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  element.addEventListener('click', onClick)
  return element
}

/** Une rangée de boutons dont un seul est enfoncé. */
function choices<T>(items: [T, string][], onPick: (value: T) => void) {
  const row = document.createElement('div')
  const buttons = items.map(([value, label]) => button(label, () => onPick(value)))
  row.append(...buttons)
  const show = (current: T | null): void =>
    items.forEach(([value], i) => buttons[i].setAttribute('aria-pressed', String(value === current)))
  return { row, show }
}

/** Panneau « Caméra ». Renvoie la fonction qui le remet en accord avec la caméra. */
export function createCameraPanel(
  rig: CameraRig,
  director: Director,
  tracker: Tracker,
  open: boolean
): () => void {
  const host = document.querySelector<HTMLDivElement>('#camera')!
  // Ouvert ou fermé, l'état est retenu à part pour les modes où la caméra est au premier plan.
  const body = createCollapsible(host, 'Caméra', {
    id: open ? 'camera.terrarium' : 'camera',
    defaultOpen: open
  })
  let place: Biome | null = 'lake'

  const act = (action: () => void) => (): void => {
    action()
    refresh()
  }

  const who = choices(WHO, (auto) => act(() => director.setAuto(auto))())
  const autoNote = document.createElement('div')
  autoNote.className = 'pop-note'
  autoNote.textContent = 'La caméra se balade et suit les animaux. Glisse la souris pour prendre la main.'

  const modes = choices(MODES, (mode) => act(() => rig.setMode(mode))())
  const resume = button('', act(rig.resume))
  resume.className = 'camera-resume'

  const orbitBox = document.createElement('div')
  orbitBox.append(button('Vue d’ensemble', act(rig.overview)))

  const tourBox = document.createElement('div')
  tourBox.className = 'pop-note'
  tourBox.textContent = 'ZQSD ou flèches pour avancer, E / A pour monter / descendre, Maj pour aller vite, souris pour regarder.'

  const followBox = document.createElement('div')
  const targets = choices(TARGETS, (kind) =>
    act(() => {
      tracker.setKind(kind)
      rig.resume()
    })()
  )

  const animalBox = document.createElement('div')
  const species = document.createElement('select')
  SPECIES.forEach(([value, label]) => species.add(new Option(label, String(value))))
  species.addEventListener(
    'change',
    act(() => {
      tracker.setSpecies(species.value === 'any' ? 'any' : (Number(species.value) as CellType))
      rig.resume()
    })
  )
  const pick = (near: boolean) =>
    act(() => {
      tracker.pick(near ? rig.lookedAt() : undefined)
      rig.resume()
    })
  animalBox.append(species, button('Au hasard', pick(false)), button('Au centre de la vue', pick(true)))

  const zoneBox = document.createElement('div')
  const places = choices(PLACES, (value) =>
    act(() => {
      place = value
      tracker.setZone(value)
      rig.resume()
    })()
  )
  const mark = button(
    'Marquer le centre de la vue',
    act(() => {
      place = null
      tracker.setZone(rig.lookedAt())
      rig.resume()
    })
  )
  const radiusRow = document.createElement('label')
  const radius = document.createElement('input')
  radius.type = 'range'
  radius.min = '8'
  radius.max = '60'
  radius.value = '24'
  radius.addEventListener('input', act(() => tracker.setZoneRadius(radius.valueAsNumber)))
  radiusRow.append(radius, ' Rayon')
  zoneBox.append(places.row, mark, radiusRow)

  const spinRow = document.createElement('label')
  const spin = document.createElement('input')
  spin.type = 'checkbox'
  spin.checked = rig.spin
  spin.addEventListener('change', () => (rig.spin = spin.checked))
  spinRow.append(spin, ' Tourner lentement autour')

  const info = document.createElement('div')
  info.className = 'camera-info'
  followBox.append(targets.row, animalBox, zoneBox, spinRow, info)
  body.append(who.row, autoNote, modes.row, resume, orbitBox, tourBox, followBox)
  // En automatique, on dit seulement qui est suivi.
  const autoInfo = document.createElement('div')
  autoInfo.className = 'camera-info'
  body.append(autoInfo)

  const refresh = (): void => {
    const { auto } = director
    who.show(auto)
    autoNote.hidden = !auto
    modes.row.hidden = auto
    modes.show(rig.mode)
    targets.show(tracker.kind)
    places.show(place)
    resume.hidden = !rig.paused
    resume.textContent = auto
      ? 'Reprendre la caméra automatique'
      : rig.mode === 'tour' ? 'Reprendre la balade' : 'Reprendre le suivi'
    orbitBox.hidden = auto || rig.mode !== 'orbit'
    tourBox.hidden = rig.mode !== 'tour' || (auto && !rig.paused)
    followBox.hidden = auto || rig.mode !== 'follow'
    animalBox.hidden = tracker.kind === 'zone'
    zoneBox.hidden = tracker.kind !== 'zone'
    spin.checked = rig.spin
    info.textContent = tracker.describe()
    autoInfo.hidden = !auto || rig.mode !== 'follow'
    autoInfo.textContent = info.textContent
  }
  refresh()
  return refresh
}
