import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vitest/config'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  // Relative asset paths so the build works under a GitHub Pages subpath.
  base: './',
  plugins: [{
    name: 'apex-offline',
    writeBundle({ dir }) {
      if (!dir) return
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile())
        .map(entry => join(entry.parentPath, entry.name).slice(dir.length + 1).replaceAll('\\', '/'))
        .filter(file => /^(assets\/|audio\/|data\/|icons\/|models\/|textures\/|index.html$|playtest.html$|manifest.webmanifest$)/.test(file))
        .filter(file => !/\.(md|xml|map)$/.test(file))
      const worker = readFileSync(new URL('./src/offline-worker.js', import.meta.url), 'utf8')
      writeFileSync(join(dir, 'offline.js'), `const build = ${Date.now()}, files = ${JSON.stringify(files)}\n${worker}`)
    },
  }],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    // Playtest recorder (src/telemetry): only in builds made with VITE_TELEMETRY=1. Never set it for the live game.
    __TELEMETRY__: JSON.stringify(process.env.VITE_TELEMETRY === '1'),
  },
  build: {
    // three.js plus GLTFLoader for the rider model is about 640 kB minified (165 kB gzipped).
    chunkSizeWarningLimit: 680,
    rollupOptions: {
      input: { main: 'index.html', playtest: 'playtest.html', rider: 'rider.html', signs: 'signs.html', sound: 'sound.html', music: 'music.html' },
      // three.js in its own chunk: it changes rarely, so returning players keep it cached.
      output: { manualChunks: (id) => (id.includes('node_modules/three/') ? 'three' : undefined) },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
