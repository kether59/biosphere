import { createRenderer } from './render/renderer'
import { createGrid, randomWorld, readGrid } from './sim/grid'
import { countTypes } from './sim/stats'
import { initGpu, maxStorageCells } from './gpu/device'
import { initialOrbit } from './render/camera'
import { attachControls } from './ui/controls'
import { createPanel } from './ui/panel'
import { createWorldPanel } from './ui/worldPanel'
import { createQuality } from './ui/quality'
import { createRulesPanel } from './ui/rulesPanel'
import { createPopulationsPanel } from './ui/populations'
import { createSimulation } from './sim/simulation'
import { createPlayback } from './ui/playback'
import { showStartMenu } from './ui/menu'
import { MODES, type GameMode } from './game/mode'
import { DEFAULT_RULES, type Rules } from './sim/rules'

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
  const requestDraw = createRenderer(device, canvas, grid)
  let orbit = initialOrbit(grid.dims)
  let rules: Rules = { ...DEFAULT_RULES }
  let tick = 0
  let mode: GameMode | null = null
  let pops: ReturnType<typeof createPopulationsPanel> | null = null

  // Déclarations hoisted logiquement : filter/quality avant redraw
  let filter: ReturnType<typeof createPanel>
  let quality: ReturnType<typeof createQuality>

  const redraw = (): void => requestDraw(orbit, filter, tick, rules, quality.scale)

  attachControls(canvas, grid.dims, orbit, (next) => {
    orbit = next
    redraw()
  })
  window.addEventListener('resize', () => redraw())

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyH') return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (document.body.classList.contains('menu-open')) return
    document.body.classList.toggle('hud-hidden')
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

  const enterMode = (selected: GameMode): void => {
    mode = selected
    const info = MODES[selected]
    document.body.classList.remove('menu-open')

    pops = createPopulationsPanel(device, grid)

    createRulesPanel((next) => {
      rules = next
      sim.setRules(next)
      redraw()
    })

    const rulesEl = document.querySelector<HTMLDivElement>('#rules')
    if (rulesEl && !info.editableRules) {
      rulesEl.style.opacity = '0.55'
      rulesEl.title = 'Règles verrouillées en Nouvelle partie (S0)'
    }

    createWorldPanel(
      world,
      () => tick > 0,
      (next) => {
        grid.generate(next)
        sim.reset(next.seed)
        tick = 0
        pops?.refresh()
        showStatus()
        redraw()
      }
    )

    createPlayback(() => {
      tick = sim.step()
      showStatus()
      redraw()
    })

    showStatus()
    console.info('[mode]', info.id, info)
    console.info('[hud] Touche H pour masquer/afficher les panneaux')
  }

  showStartMenu(enterMode)
}

start().catch((error: Error) => showError(error.message))
