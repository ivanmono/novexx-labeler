import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { mkdirSync, writeFileSync } from 'node:fs';

// Dev only: the touch test (#/touchtest) posts each result here, so a run on the real panel lands in
// touchtest-results/ on the dev machine (start the server with --host to reach it from the board).
const touchTestSink = () => ({
  name: 'touchtest-sink',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__touchtest', (req, res) => {
      if (req.method !== 'POST') return void (res.statusCode = 405, res.end());
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const { part = 'result' } = JSON.parse(body);
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 23);
          mkdirSync('touchtest-results', { recursive: true });
          writeFileSync(`touchtest-results/${stamp}-${String(part).replace(/W/g, '')}.json`, body);
          res.statusCode = 204;
        } catch {
          res.statusCode = 400;
        }
        res.end();
      });
    });
  },
});

// Fields of the generated data that only the data scripts and the documentation use; the app never reads
// them, so they are left out of what the device loads (P4-06). A field needed in the app: remove it here.
const UNUSED = {
  'params.json': ['why', 'rpg', 'textres', 'subindex', 'row', 'color', 'inputType'],
  'options.json': ['textres', 'parent', 'row', 'color'],
  'menu-tree.json': ['src', 'note', 'shared', 'depth', 'machineTypes', 'optionKey'],
};
const slimData = () => ({
  name: 'slim-data',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0].match(/\/src\/data\/([^/]+)$/)?.[1];
    const drop = UNUSED[file];
    if (!drop) return null;
    return { code: JSON.stringify(JSON.parse(code, (key, value) => (drop.includes(key) ? undefined : value))), map: null };
  },
});

export default defineConfig({
  plugins: [slimData(), tailwindcss(), touchTestSink()],
  // Relative base so the built bundle can be opened from any folder on the device.
  base: './',
  build: {
    target: 'chrome111',
    outDir: 'dist',
    // the map holds the whole source: never deploy it; for debugging a build: SOURCEMAP=1 npm run build
    sourcemap: process.env.SOURCEMAP === '1',
  },
  server: { strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.js'],
  },
});
