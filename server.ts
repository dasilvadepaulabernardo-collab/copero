import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'node:path';
import process from 'node:process';
import { createApiRouter } from './src/server/api.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production' || process.argv.includes('--production');

if (isProduction) {
  // Production Express runtime owns the API and serves the compiled frontend.
  app.use(createApiRouter('express-production'));
  const distPath = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
} else {
  // Mount the API directly on Express first. This is the primary dev path when
  // the app is started with `npm run dev`, so it does not depend on Vite hooks.
  app.use(createApiRouter('express-development'));

  // The Vite plugin also mounts API routes for environments that launch Vite
  // directly. This path handles the frontend after Express has handled /api/*.
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Soccer Career Sim disponível na porta ${PORT}`);
  console.log(`Runtime: ${isProduction ? 'Express production' : 'Express + Vite middleware'}`);
  console.log(`Modelo Gemini: ${process.env.GEMINI_MODEL || 'gemini-4-hydrogen'}`);
  if (!process.env.GEMINI_API_KEY && !process.env.API_KEY) {
    console.warn('GEMINI_API_KEY ausente: configure o Secret no AI Studio.');
  }
});
