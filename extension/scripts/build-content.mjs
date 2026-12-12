// Content scripts cannot be ES modules, so each is built as its own self-contained IIFE.
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const entries = {
  recorder: 'src/content/recorder.ts',
  'webmcp-hook': 'src/inject/webmcp-hook.ts',
};

for (const [name, entry] of Object.entries(entries)) {
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      copyPublicDir: false,
      minify: true,
      lib: { entry: resolve(root, entry), formats: ['iife'], name: `paritywright_${name.replace(/-/g, '_')}`, fileName: () => `${name}.js` },
    },
  });
  console.log(`built dist/${name}.js`);
}
