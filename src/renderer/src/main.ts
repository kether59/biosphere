import { createRenderer } from './render/renderer'
import { createGrid, randomWorld, readGrid } from './sim/grid'
import { countTypes } from './sim/stats'
import { initGpu, maxStorageCells } from './gpu/device'
import { createCameraRig } from './render/cameraRig'
import { createLandscape } from './render/landscape'
import { createDirector } from './render/director'
import { createTracker } from './render/tracker'
import { createActorScan } from './sim/actors'
import { createCameraPanel } from './ui/cameraPanel'
import { createQuestPanel } from './ui/questPanel'
import { createPower } from './game/power'
import { advanceQuest, newQuest } from './game/quest'
import { attachControls } from './ui/controls'
import { createPanel } from './ui/panel'
import { createWorldPanel } from './ui/worldPanel'
import { createQuality } from './ui/quality'
import { createRulesPanel } from './ui/rulesPanel'
import { createPopulationsPanel } from './ui/populations'
import { createGarden } from './sim/garden'
import { createSimulation } from './sim/simulation'
import { createToolbar, type Toolbar } from './ui/toolbar'
import { createPlayback } from './ui/playback'
import { showStartMenu } from './ui/menu'
import { MODES, saveMode, savedMode, type GameMode } from './game/mode'
import type { Terrain } from './sim/terrain'
import { DEFAULT_RULES, type Rules } from './sim/rules'

/** Écart minimal entre deux relevés des animaux pour la caméra : au plus 5 par seconde. */
const SCAN_MS = 200

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLDivElement>('#status')!
const errorBox = document.querySelector<HTMLDivElement>('#error')!

function showError(message: string): void {
  errorBox.textContent = message
  console.error(message)
}

function terrariumDims(maxCells: number): { x: number; y: number; z: number } {
  let x = 320
  let y = 144
  let z = 192
  while (x * y * z > maxCells && x > 64) {
    x = Math.floor(x * 0.9)
    y = Math.floor(y * 0.9)
    z = Math.floor(z * 0.9)
  }
  x = Math.max(64, Math.floor(x / 4) * 4)
  y = Math.max(48, Math.floor(y / 4) * 4)
  z = Math.max(64, Math.floor(z / 4) * 4)
  return { x, y, z }
}

async function start(): Promise<void> {
  const { device, name, maxStorageBufferBindingSize } = await initGpu()
  device.lost.then((info) => showError(`Carte graphique perdue : ${info.message}`))
  device.addEventListener('uncapturederror', (event) => {
    showError(`Erreur GPU : ${event.error.message}`)
  })

  const maxCells = maxStorageCells(maxStorageBufferBindingSize)
  const dims = terrariumDims(maxCells)
  const world = randomWorld()
  const grid = createGrid(device, dims, world)
  const renderer = createRenderer(device, canvas, grid)
  let landscape = createLandscape(dims, grid.terrain)
  const tracker = createTracker(landscape)
  const rig = createCameraRig(dims, landscape, tracker)
  const director = createDirector(rig, tracker)
  let toolbar: Toolbar | null = null
  let rules: Rules = { ...DEFAULT_RULES }
  let tick = 0
  let mode: GameMode | null = null
  let pops: ReturnType<typeof createPopulationsPanel> | null = null

  // Déclarations hoisted logiquement : filter/quality avant redraw
  let filter: ReturnType<typeof createPanel>
  let quality: ReturnType<typeof createQuality>

  let refreshCamera = (): void => {}

  const redraw = (): void =>
    // Une cible enterrée serait invisible : le sol devient translucide le temps du suivi.
    renderer.draw(rig.orbit, { ...filter, xray: filter.xray || rig.underground }, tick, rules, quality.scale)

  attachControls(canvas, rig, () => refreshCamera())
  window.addEventListener('resize', () => redraw())

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyH') return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (document.body.classList.contains('menu-open')) return
    showHud(document.body.classList.contains('hud-hidden'))
  })
  const hudButton = document.querySelector<HTMLButtonElement>('#hud-button')!
  const showHud = (visible: boolean): void => {
    document.body.classList.toggle('hud-hidden', !visible)
    hudButton.textContent = visible ? 'Masquer les panneaux (H)' : 'Afficher les panneaux (H)'
    // Un outil qu'on ne voit plus ne doit pas rester actif.
    if (!visible) toolbar?.drop()
  }
  hudButton.addEventListener('click', () => {
    showHud(document.body.classList.contains('hud-hidden'))
    // Sinon la barre d'espace appuierait de nouveau sur le bouton.
    hudButton.blur()
  })

  filter = createPanel(grid.dims, () => redraw())
  quality = createQuality(() => redraw())
  redraw()

  status.textContent = `WebGPU actif : ${name} | ${dims.x}×${dims.y}×${dims.z}`
  console.info(status.textContent, `| limite ~${maxCells.toLocaleString()} cellules`)

  if (grid.volume <= 192 ** 3) {
    console.table(countTypes(await readGrid(device, grid)))
  }

  const sim = createSimulation(device, grid, world.seed)

  const showStatus = (): void => {
    const phase = tick % Math.max(rules.dayLength, 1)
    const dayTicks = Math.floor((rules.dayLength * rules.dayPercent) / 100)
    const dayNight = phase < dayTicks ? 'jour' : 'nuit'
    const modeLabel = mode ? MODES[mode].title : '…'
    status.textContent = `WebGPU actif : ${name} | ${dims.x}×${dims.y}×${dims.z} | ${modeLabel} | tick ${tick} | ${dayNight}`
  }

  /**
   * Boucle de la caméra : à chaque image, indépendante du rythme de la simulation.
   * Renvoie la fonction à appeler quand un nouveau monde est créé.
   */
  const startCamera = (): ((terrain: Terrain) => void) => {
    const scan = createActorScan(device, grid)
    let world = 0
    let scanning = false
    let scannedAt = -Infinity
    let scannedTick = -1
    let previous = performance.now()
    let buried = false

    const observe = async (): Promise<void> => {
      const from = world
      scanning = true
      scannedTick = tick
      try {
        const sighting = await scan(tick)
        // Un nouveau monde a pu être créé pendant la lecture.
        if (from !== world) return
        tracker.observe(sighting)
        refreshCamera()
      } finally {
        scanning = false
      }
    }

    const update = (now: number): void => {
      requestAnimationFrame(update)
      // Après une image très lente ou une fenêtre masquée, on reprend sans à-coup.
      const dt = Math.min(Math.max(now - previous, 0) / 1000, 0.1)
      previous = now
      if (rig.mode === 'follow' && !scanning && tick !== scannedTick && now - scannedAt > SCAN_MS) {
        scannedAt = now
        observe().catch((error: unknown) => console.warn('caméra : relevé impossible', error))
      }
      if (director.update(dt)) refreshCamera()
      const moved = rig.update(dt)
      if (moved) toolbar?.track()
      if (rig.underground !== buried) {
        buried = rig.underground
        redraw()
      } else if (moved) {
        renderer.look(rig.orbit)
      }
    }
    requestAnimationFrame(update)

    return (terrain) => {
      world++
      scannedTick = -1
      landscape = createLandscape(dims, terrain)
      rig.setLandscape(landscape)
      refreshCamera()
    }
  }
  const resetCamera = startCamera()

  const enterMode = (selected: GameMode): void => {
    mode = selected
    saveMode(selected)
    const info = MODES[selected]
    document.body.classList.remove('menu-open')
    document.body.classList.toggle('minimal-hud', info.minimalHud)
    showHud(!info.minimalHud)

    director.setAuto(info.autoCamera)
    refreshCamera = createCameraPanel(rig, director, tracker, info.autoCamera)

    const power = createPower(info)
    let quest = newQuest()
    const showQuest = info.quests ? createQuestPanel() : null
    showQuest?.(quest)

    pops = createPopulationsPanel(
      device,
      grid,
      () => tick,
      (census, counted) => {
        // Un comptage du monde précédent peut arriver après un redémarrage.
        if (!showQuest || counted > tick) return
        quest = advanceQuest(quest, counted, census)
        showQuest(quest)
      }
    )

    if (info.gardener) {
      const garden = createGarden(device, grid)
      toolbar = createToolbar({
        canvas,
        power,
        landscape: () => landscape,
        orbit: () => rig.orbit,
        cut: () => filter.cut,
        use: (tool, at) => {
          const placing = garden(tool, at, rules)
          redraw()
          return placing.finally(() => pops?.refresh())
        }
      })
    }

    if (info.editableRules) {
      createRulesPanel((next) => {
        rules = next
        sim.setRules(next)
        redraw()
      })
    }

    createWorldPanel(
      world,
      () => tick > 0,
      (next) => {
        resetCamera(grid.generate(next))
        sim.reset(next.seed)
        tick = 0
        power.reset()
        toolbar?.refresh()
        quest = newQuest()
        showQuest?.(quest)
        pops?.refresh()
        showStatus()
        redraw()
      }
    )

    createPlayback(() => {
      tick = sim.step()
      showStatus()
      redraw()
    }, info.autoplay)

    showStatus()
    console.info('[mode]', info.id, info)
    console.info('[hud] Touche H pour masquer/afficher les panneaux')
  }

  document.querySelector('#menu-button')!.addEventListener('click', () => {
    saveMode(null)
    location.reload()
  })

  const resumed = savedMode()
  if (resumed) enterMode(resumed)
  else showStartMenu(enterMode)
}

start().catch((error: Error) => showError(error.message))
