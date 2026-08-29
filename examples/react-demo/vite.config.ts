import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Run the demo against the package sources, so local changes show up
      // without a build step. Swap for the published name to test the tarball.
      '@harpinderdev/react-speech-recognition-plus': fileURLToPath(
        new URL('../../src/index.ts', import.meta.url),
      ),
    },
  },
  server: {
    // getUserMedia needs a secure context; `--host` over LAN needs HTTPS, which
    // `vite --host` cannot provide on its own. See the demo README.
    port: 5173,
  },
})
