import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  base: './',
  build: {
    target: 'chrome122',
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        newtab: fileURLToPath(new URL('newtab.html', import.meta.url)),
        settings: fileURLToPath(new URL('settings.html', import.meta.url)),
        background: fileURLToPath(new URL('src/background.ts', import.meta.url)),
      },
      output: {
        entryFileNames: ({ name }) =>
          name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
      },
    },
  },
})
