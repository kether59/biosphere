import { createCollapsible } from './collapsible'

export function createPlayback(step: () => void): void {
  const panel = document.querySelector<HTMLDivElement>('#panel')!
  const body = createCollapsible(panel, 'Lecture', { id: 'playback', defaultOpen: true })

  const play = document.createElement('button')
  const single = document.createElement('button')
  const speed = document.createElement('input')
  const label = document.createElement('label')
  let timer: number | undefined

  speed.type = 'range'
  speed.min = '1'
  speed.max = '30'
  speed.value = '5'
  single.textContent = 'Un pas'

  const refresh = (): void => {
    window.clearInterval(timer)
    if (timer !== undefined) timer = window.setInterval(step, 1000 / speed.valueAsNumber)
    play.textContent = timer === undefined ? 'Lecture' : 'Pause'
    label.replaceChildren(speed, ` ${speed.value} ticks/s`)
  }

  const toggle = (): void => {
    if (timer === undefined) {
      timer = 0
    } else {
      window.clearInterval(timer)
      timer = undefined
    }
    refresh()
  }

  play.addEventListener('click', toggle)
  single.addEventListener('click', step)
  speed.addEventListener('input', refresh)
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return
    e.preventDefault()
    ;(document.activeElement as HTMLElement | null)?.blur()
    if (!e.repeat) toggle()
  })

  refresh()
  body.append(play, single, label)
}
