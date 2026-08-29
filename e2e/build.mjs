// Bundles the harness app (package sources + React) into a single script so the
// Playwright projects can load it from a plain static server, with no CDN and
// no import-map juggling.
import { build } from 'esbuild'

await build({
  entryPoints: ['e2e/app.tsx'],
  outfile: 'e2e/public/app.js',
  bundle: true,
  format: 'iife',
  target: 'es2020',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
})
