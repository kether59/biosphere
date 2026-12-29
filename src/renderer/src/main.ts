import { createRenderer } from './render/renderer'
import { createGrid, readGrid } from './sim/grid'
import { countTypes } from './sim/stats'
import { initGpu, maxStorageCells } from './gpu/device'
import { initialOrbit } from './render/camera'
import { attachControls } from './ui/controls'
import { createPanel } from './ui/panel'
import { createWorldPanel } from './ui/worldPanel'
import { createQuality } from './ui/quality'
import { createRulesPanel } from './ui/rulesPanel'
import { createSimulation } from './sim/simulation'
import { createPlayback } from './ui/playback'
import { DEFAULT_RULES, type Rules } from './sim/rules'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLDivElement>('#status')!
const errorBox = document.querySelector<HTMLDivElement>('#error')!

function showError(message: string): void {
  errorBox.textContent = message
  console.error(message)
}

/** Dimensions type aquarium : large × moins haut × profond. */
function terrariumDims(maxCells: number): { x: number; y: number; z: number } {
  // Ratio ~ 2.2 : 1 : 1.4  (largeur : hauteur : profondeur)
  // Cible ~ 320×144×192 ≈ 8.8M cellules (sous 256³ = 16.7M).
  let x = 320
  let y = 144
  let z = 192
  while (x * y * z > maxCells && x > 64) {
    x = Math.floor(x * 0.9)
    y = Math.floor(y * 0.9)
    z = Math.floor(z * 0.9)
  }
  // Align workgroup 4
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
  const grid = createGrid(device, dims, 1234)
  const requestDraw = createRenderer(device, canvas, grid)
  let orbit = initialOrbit(grid.dims)
  let rules: Rules = { ...DEFAULT_RULES }
  let tick = 0

  const filter = createPanel(grid.dims, () => redraw())
  const quality = createQuality(() => redraw())
  const redraw = (): void => requestDraw(orbit, filter, tick, rules, quality.scale)

  attachControls(canvas, grid.dims, orbit, (next) => {
    orbit = next
    redraw()
  })
  window.addEventListener('resize', redraw)
  redraw()
  status.textContent = `WebGPU actif : ${name} | ${dims.x}×${dims.y}×${dims.z} terrarium`
  console.info(status.textContent, `| limite ~${maxCells.toLocaleString()} cellules`)

  if (grid.volume <= 192 ** 3) {
    console.table(countTypes(await readGrid(device, grid)))
  }

  const sim = createSimulation(device, grid, 1234)
  createRulesPanel((next) => {
    rules = next
    sim.setRules(next)
    redraw()
  })

  const showStatus = (): void => {
    const phase = tick % Math.max(rules.dayLength, 1)
    const dayTicks = Math.floor((rules.dayLength * rules.dayPercent) / 100)
    const dayNight = phase < dayTicks ? 'jour' : 'nuit'
    status.textContent = `WebGPU actif : ${name} | ${dims.x}×${dims.y}×${dims.z} | tick ${tick} | ${dayNight}`
  }

  createWorldPanel(
    () => tick > 0,
    (organisms) => {
      grid.generate(organisms)
      sim.reset()
      tick = 0
      showStatus()
      redraw()
    }
  )

  createPlayback(() => {
    tick = sim.step()
    showStatus()
    redraw()
  })
}

start().catch((error: Error) => showError(error.message))
