import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'path';
import { slicerBridgePlugin } from './server/slicerPlugin.ts';

function orcaWorkerManifestPlugin(): Plugin {
  return {
    name: 'orca-worker-manifest',
    writeBundle(outputOptions, bundle) {
      const outDir = outputOptions.dir || path.resolve(import.meta.dirname, '../public/3dsim');
      const assetFile = Object.keys(bundle).find(
        (fileName) => fileName.includes('slicer.worker') && fileName.endsWith('.js')
      );
      let workerUrl = assetFile ? `/3dsim/${assetFile.replace(/^\/+/, '')}` : null;
      if (!workerUrl && fs.existsSync(path.join(outDir, 'assets'))) {
        const found = fs
          .readdirSync(path.join(outDir, 'assets'))
          .find((f) => f.startsWith('slicer.worker') && f.endsWith('.js'));
        if (found) workerUrl = `/3dsim/assets/${found}`;
      }
      if (workerUrl) {
        fs.writeFileSync(
          path.join(outDir, 'orca-worker-manifest.json'),
          JSON.stringify({ workerUrl, generatedAt: new Date().toISOString() }, null, 2),
          'utf8'
        );
      }
    },
  };
}

function capWasmPthreadPoolPlugin(): Plugin {
  const MAX_PTHREADS = 8;
  const patchPthreadCount = (code: string) => {
    if (!code.includes('hardwareConcurrency') || code.includes(`||4,${MAX_PTHREADS})`)) return null;
    let patched = code.replace(
      /typeof navigator\s*!==\s*["']undefined["']\s*&&\s*navigator\.hardwareConcurrency\s*\|\|\s*4/g,
      `Math.min((typeof navigator!=="undefined"&&navigator.hardwareConcurrency)||4,${MAX_PTHREADS})`
    );
    patched = patched.replace(
      /navigator\["hardwareConcurrency"\]/g,
      `Math.min(navigator["hardwareConcurrency"]||4,${MAX_PTHREADS})`
    );
    return patched !== code ? patched : null;
  };
  return {
    name: 'cap-wasm-pthread-pool',
    transform(code, id) {
      if (!id.includes('slicer_core.mt')) return null;
      const patched = patchPthreadCount(code);
      return patched ? { code: patched, map: null } : null;
    },
    renderChunk(code, chunk) {
      if (!chunk.fileName.includes('slicer_core.mt')) return null;
      const patched = patchPthreadCount(code);
      return patched ? { code: patched, map: null } : null;
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  base: '/3dsim/',
  plugins: [react(), tailwindcss(), capWasmPthreadPoolPlugin(), slicerBridgePlugin(), orcaWorkerManifestPlugin()],
  css: {
    postcss: {
      plugins: [],
    },
  },
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      'lucide-react': path.resolve(import.meta.dirname, './src/components/icons/MinimalIcons.tsx'),
    },
  },
  worker: {
    format: 'es',
    plugins: () => [capWasmPthreadPoolPlugin()],
  },
  build: {
    target: 'es2022',
    outDir: process.env.VERCEL ? 'dist' : '../public/3dsim',
    emptyOutDir: true,
  },
  server: {
    port: 3001,
    cors: true,
    proxy: {
      '/api/auth': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/api/wallet': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/api/knowledge': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
    watch: {
      ignored: ['**/temp_**/**', '**/*.gcode', '**/*.3mf', '**/result.json'],
    },
  },
});
