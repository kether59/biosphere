import { defineConfig } from 'electron-vite'
import typegpu from 'unplugin-typegpu/vite'

export default defineConfig({ main: {}, preload: {}, renderer: { plugins: [typegpu()] } })
