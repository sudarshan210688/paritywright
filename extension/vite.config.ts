import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The LiteRT-LM runtime build shipped with the extension (relaxed SIMD + JSPI; Chrome 149+ has both). MV3 forbids loading it from a CDN. */
const WASM_FILES = ['litertlm_wasm_internal.js', 'litertlm_wasm_internal.wasm'];

function liteRtWasm(): Plugin {
  return {
    name: 'paritywright-litert-wasm',
    generateBundle() {
      const dir = resolve(import.meta.dirname, '../node_modules/@litert-lm/core/wasm');
      for (const f of WASM_FILES) this.emitFile({ type: 'asset', fileName: `wasm/${f}`, source: readFileSync(resolve(dir, f)) });
    },
  };
}

/** Copies manifest.json into dist unchanged. */
function manifest(): Plugin {
  return {
    name: 'paritywright-manifest',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: readFileSync(resolve(import.meta.dirname, 'manifest.json'), 'utf8'),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), manifest(), liteRtWasm()],
  worker: { format: 'iife' },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        sidepanel: resolve(import.meta.dirname, 'sidepanel.html'),
        sw: resolve(import.meta.dirname, 'src/background/sw.ts'),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
