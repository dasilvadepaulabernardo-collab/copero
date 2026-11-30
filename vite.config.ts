import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import express from 'express';
import { createApiRouter } from './src/server/api.ts';

function mountApiRouter(middlewares: any, runtime: string): void {
  // Use a real Express app wrapper, not a bare Router: Vite's Connect response
  // is a Node ServerResponse and does not implement res.status()/res.json().
  const apiApp = express();
  apiApp.use(createApiRouter(runtime));
  middlewares.use((req: any, res: any, next: any) => {
    if (!req.url?.startsWith('/api/')) return next();
    // API requests must never fall through to Vite's SPA fallback (index.html).
    // If a path is missing, respond with JSON so deployment problems are explicit.
    apiApp(req, res, (error: unknown) => {
      if (res.headersSent) return;
      if (error) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, code: 'API_MIDDLEWARE_ERROR', error: 'Falha interna na rota da API.' }));
        return;
      }
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, code: 'API_ENDPOINT_NOT_FOUND', error: 'Rota de API não encontrada neste servidor.' }));
    });
  });
}

const apiRuntimePlugin = {
  name: 'copeiro-server-api',
  // AI Studio may start Vite directly instead of invoking server.ts. Mounting
  // the API routes here keeps /api/* alive in that preview runtime as well.
  configureServer(server: any) {
    mountApiRouter(server.middlewares, 'vite-dev');
  },
  configurePreviewServer(server: any) {
    mountApiRouter(server.middlewares, 'vite-preview');
  },
};

export default defineConfig(() => {
  const port = Number(process.env.PORT || 3000);
  return {
    plugins: [
      react(),
      tailwindcss(),
      apiRuntimePlugin,
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port,
      strictPort: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: '0.0.0.0',
      port,
      strictPort: true,
    },
  };
});
