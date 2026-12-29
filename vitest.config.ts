import typegpu from 'unplugin-typegpu/vite'
import { defineConfig } from 'vitest/config'

// Le plugin traduit les fonctions 'use gpu' : les tests peuvent ainsi générer le WGSL.
export default defineConfig({ plugins: [typegpu()] })
